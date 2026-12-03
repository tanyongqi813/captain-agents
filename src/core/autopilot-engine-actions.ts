import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { hasCode } from './fsx.ts';
import { active, readCursorStallRecord, readJob, reconcile } from './job.ts';
import type { Job } from './job.ts';
import { jobDir } from './paths.ts';
import { samePath } from './platform.ts';
import { advance, diagnosesOf, dispatchBudget, exceededBudget, isEndedState, newToken, readAutopilot, updateAutopilot } from './autopilot.ts';
import type { AutopilotAction, AutopilotAttempt, AutopilotRun, BudgetLimit } from './autopilot.ts';
import { redactText } from './autopilot-diagnosis.ts';
import type { OwnerCode } from './autopilot-diagnosis.ts';
import { currentLeadCapsule } from './lead-runtime.ts';
import { captureAutopilotPatch, saveAutopilotPatch } from './autopilot-worktree.ts';
import type { AutopilotDeps } from './autopilot-engine-types.ts';
import { depsOf, selectOf } from './autopilot-engine-services.ts';
import { cursorStallLabel } from './execution-guard-runtime.ts';

// 动作锁等多久：这里等的是"另一个推进器正在派活"，正常最多等一次派活的时间，所以给足两分钟。
export const ACTION_LOCK_WAIT_MS = 120_000;

// 这台执行动过的全部任务号（写手的、诊断的），收尾和预算到线时按它把活停干净。
export const allJobs = (run: AutopilotRun): string[] => [...new Set([
  ...(run.action?.jobs ?? []),
  ...run.attempts.flatMap(item => item.jobs ?? []),
  ...diagnosesOf(run).flatMap(item => item.jobs ?? []),
  ...(run.flow?.reviews.flatMap(item => item.jobs ?? []) ?? []),
])];

async function stopForAutopilot(id: string, stopJob: NonNullable<AutopilotDeps['stopJob']>) {
  const job = await readJob(id).catch(() => null);
  // 已有试行意图的任务由自己的 runner 收尾。失联只对账，不能走按旧进程号停止的命令。
  if (job && readCursorStallRecord(job).stop) {
    if (job.id === id) await reconcile(job, { cursorTrialOnly: true });
    return;
  }
  await stopJob(id);
}

// 认领放在动作锁里，所以不会和正在派活的那一步打对台。
export async function exhaust(id: string, limit: BudgetLimit, deps: AutopilotDeps): Promise<'ended'> {
  const runner = depsOf(deps);
  const run = await readAutopilot(id);
  if(run.splitExecution){const {stopSplitExecutionJobs}=await import('./split-execution.ts');await stopSplitExecutionJobs(run,job => stopForAutopilot(job, runner.stopJob));}
  const jobs = new Set(allJobs(run));
  if (run.action && !run.action.jobs?.length) {
    const found = await runner.find(run, run.action).catch(() => null);
    for (const job of found ?? []) jobs.add(job);
  }
  for (const job of jobs) await stopForAutopilot(job, runner.stopJob).catch(() => {});
  await updateAutopilot(id, current => {
    if (isEndedState(current.state)) return;
    advance(current, { kind: 'budget', limit });
  });
  return 'ended';
}

// 资格复核失败时仍持动作锁。登记的任务号和按令牌找回的任务都要核对归属。
export async function stopIneligibleLead(run: AutopilotRun, authority: string, deps: AutopilotDeps, detail?: string): Promise<'ended'> {
  const runner = depsOf(deps), action = run.action;
  if (run.splitExecution) {
    const { stopSplitExecutionJobs } = await import('./split-execution.ts');
    await stopSplitExecutionJobs(run, job => stopForAutopilot(job, runner.stopJob));
  }
  const attempt = run.attempts.find(entry => entry.token === action?.token);
  const review = run.flow?.reviews.find(entry => entry.token === action?.token);
  const roles = new Map([
    ...run.attempts.map(entry => [entry.token, 'writer'] as const),
    ...(run.flow?.reviews.map(entry => [entry.token, 'reviewer'] as const) ?? []),
  ]);
  const jobs = new Set(allJobs(run));
  if (action && !action.jobs?.length) {
    for (const id of await runner.find(run, action).catch(() => null) ?? []) jobs.add(id);
  }
  const recovered: string[] = [];
  let stopFailed = false;
  for (const id of jobs) {
    const job = await readJob(id).catch(() => null), binding = job?.autopilot;
    if (!job || job.id !== id || binding?.run !== run.id || job.project !== run.project || typeof job.repo !== 'string' || !samePath(job.repo, run.repo)
      || !job.autopilotRole || roles.get(binding.token) !== job.autopilotRole) continue;
    if (job.autopilotRole === 'reviewer' && (job.mode !== 'read-only' || selectOf(job) !== authority)) continue;
    if (binding.token === action?.token) recovered.push(id);
    if (active(job) || job.state === 'lost') {
      try { await stopForAutopilot(id, runner.stopJob); } catch { stopFailed = true; }
    }
  }
  await updateAutopilot(run.id, current => {
    if (isEndedState(current.state)) return;
    if (recovered.length) {
      const entry = attempt ? current.attempts.find(item => item.token === attempt.token)
        : current.flow?.reviews.find(item => item.token === review?.token);
      if (entry && !entry.jobs?.length) entry.jobs = recovered;
    }
    const note = detail ? `队列停止：${redactText(detail, 180)} 任务和副本保留。`
      : `本次自动负责人 ${authority} 已不可用，已停止自动推进，任务和副本保留，请主人接手。`;
    advance(current, { kind: 'blocked', note: stopFailed ? `${note} 有任务未能确认停止，请查看任务状态。` : note });
  });
  return 'ended';
}

// 领一个动作令牌并记下意图。锁里只有一个推进器，令牌复核仍然照做：别的进程可能刚把动作顶掉。
export async function takeAction(id: string, deps: AutopilotDeps): Promise<'acted' | 'idle' | 'ended'> {
  const holder: { action?: AutopilotAction } = {};
  const written = await updateAutopilot(id, run => {
    if (isEndedState(run.state) || run.action) return;
    const node = run.nodes.find(item => (item.state === 'pending' || item.state === 'running' || item.state === 'failed')
      && (!item.task || item.task.deps.every(dep => run.nodes.some(n => n.id === dep && n.state === 'passed'))));
    if (!node) {
      // 所有节点都已有结论，却没有新的事能做：交给主人，不许原地空转。
      advance(run, { kind: 'blocked', note: `没有可继续的节点了（${run.nodes.map(item => `${item.id} ${item.state}`).join('、')}），请主人接手。` });
      return;
    }
    // 诊断说过"补做/重试"时留着一段补充题目：搬到动作里再落盘，写手用不着回去读诊断。
    const carry = run.nextPrompt && run.nextPrompt.node === node.id ? run.nextPrompt : undefined;
    if (carry?.mode === 'retry' && !run.attempts.filter(item => item.node === node.id).at(-1)?.jobs?.length) {
      advance(run, { kind: 'owner', code: 'retry_unverified_changes' });
      return;
    }
    if (carry) delete run.nextPrompt;
    const at = new Date().toISOString();
    const action: AutopilotAction = {
      token: newToken(), node: node.id, attempt: node.attempts + 1, at,
      ...(carry ? { mode: carry.mode, prompt: carry.prompt } : {}),
      ...(carry?.mode === 'retry' ? { retrySource: run.attempts.filter(item => item.node === node.id).at(-1)?.jobs ?? [] } : {}),
    };
    run.action = action;
    node.attempts += 1;
    node.state = 'running';
    run.attemptCount += 1;
    run.attempts.push({ node: action.node, attempt: action.attempt, token: action.token, at });
    if (!advance(run, { kind: 'intent' })) throw new Error(`无人看守 ${id} 在 ${run.state} 状态下不能开新动作。`);
    holder.action = action;
  });
  if (!holder.action) return isEndedState(written.state) ? 'ended' : 'idle';
  return startAction(id, holder.action, deps);
}

// 每一件活接下来叫醒到第几轮：看任务记录里现在叫醒到哪一轮，往后推一轮。记录读不到就不续接（不能猜）。
async function resumeRounds(jobs: string[]): Promise<{ job: string; round: number }[]> {
  const rounds: { job: string; round: number }[] = [];
  for (const id of jobs) {
    let job: Job;
    try { job = await readJob(id); }
    catch (error) {
      if (hasCode(error, 'ENOENT')) throw new Error(`找不到要续接的任务记录 ${id}，不能补做。请主人接手。`);
      throw error;
    }
    rounds.push({ job: id, round: (job.resume?.round ?? 1) + 1 });
  }
  return rounds;
}

// 记完意图才动手。动手之前（仍在动作锁里）再复核一遍：已经收了、令牌被顶掉、时长或用量到线，就一件都不派。
// 派活本身失败（自检、额度、并发、登录）不重试，直接转 needs_owner 写清原因。
export async function startAction(id: string, action: AutopilotAction, deps: AutopilotDeps): Promise<'acted' | 'ended'> {
  const runner = depsOf(deps);
  const run = await readAutopilot(id);
  if (isEndedState(run.state)) return 'ended';
  if (run.action?.token !== action.token) return 'acted';      // 这个动作已经被更晚的一步顶掉了
  const late = dispatchBudget(run);
  if (late) return exhaust(id, late, deps);
  // 补做要叫醒上一轮那件活：它的任务号记在那一次尝试上（副本里的改动就在那里）。
  const previous = action.mode === 'continue'
    ? run.attempts.filter(item => item.node === action.node && item.token !== action.token).at(-1)?.jobs
    : undefined;
  let rounds: { job: string; round: number }[] | undefined;
  try {
  const retry = run.queue?.retry, prior = run.attempts.at(-2);
  if (retry && prior?.token === retry.source) {
    const { canRetryQueueJob } = await import('./queue-runtime.ts');
    const previous = await readJob(prior.jobs![0]);
    if ((deps.now?.() ?? Date.now()) < Date.parse(retry.until)
      || !await canRetryQueueJob(run, previous, { ...prior, phase: 'execute' })
      || await captureAutopilotPatch(run, 'writer') !== run.flow!.accepted) throw new Error('写手退出或副本证据已经变化，未重试。');
  }
  if (action.mode === 'retry') {
    const changes = action.retrySource?.length ? await runner.changes(action.retrySource).catch(() => null) : null;
    if (changes === null || changes > 0) {
      await updateAutopilot(id, current => {
        if (current.action?.token !== action.token) return;
        const attempt = current.attempts.find(item => item.token === action.token);
        if (attempt) attempt.outcome = 'blocked';
        advance(current, { kind: 'owner', code: changes === null ? 'retry_unverified_changes' : 'retry_refused_changes' });
      });
      return 'ended';
    }
  }
  if (action.mode === 'continue' && !previous?.length) throw new Error('找不到续接来源，保留成果并请主人接手。');
  if (previous?.length) {
    // 叫醒到第几轮先落盘：崩在"只预留、没叫醒"和"叫醒了、没记上"之间时，靠它和任务记录里的轮号对账（评审第 5 条）。
    rounds = action.resume?.length ? action.resume : await resumeRounds(previous);
    if (!action.resume?.length) {
      await updateAutopilot(id, current => {
        if (current.action?.token !== action.token) return;
        current.action.resume = rounds;
      });
    }
  }
    const boundedPrompt = run.flow?.lead && action.mode === 'continue' ? currentLeadCapsule(run.flow.lead).text : action.prompt;
    if (run.queue) await (await import('./queue-runtime.ts')).withQueueRun(run, async () => {}, action);
    const { jobs } = await runner.start({
      run: id, token: action.token, project: run.project, taskId: run.taskId, who: run.who, ro: run.ro,
      node: action.node, attempt: action.attempt,
      ...(action.mode ? { mode: action.mode } : {}),
      ...(boundedPrompt ? { prompt: boundedPrompt } : {}),
      ...(previous?.length ? { previous: [...previous] } : {}),
      ...(rounds?.length ? { rounds } : {}),
    });
    if (run.queue) await (await import('./queue-runtime.ts')).assertQueueActionJobs(run, action, jobs);
    await updateAutopilot(id, current => {
      if (current.action?.token !== action.token) return;
      current.action.jobs = jobs;
      advance(current, { kind: 'started' });
    });
    return 'acted';
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    if (run.queue) {
      const found = await runner.find(run, action);
      if (found) {
        await (await import('./queue-runtime.ts')).assertQueueActionJobs(run, action, found);
        await updateAutopilot(id, current => {
          if (current.action?.token === action.token) current.action.jobs = found;
        });
        return 'acted';
      }
    }
    await updateAutopilot(id, current => {
      if (current.action?.token !== action.token) return;
      const attempt = current.attempts.at(-1);
      if (attempt && attempt.token === action.token) { attempt.outcome = 'blocked'; attempt.note = redactText(message, 200); }
      if (action.mode === 'continue') advance(current, { kind: 'owner', code: 'resume_unverified', note: redactText(message, 120) });
      else advance(current, { kind: 'blocked', note: `没能派活：${redactText(message, 200)}` });
    });
    return 'ended';
  }
}

// 续接的崩溃恢复（评审第 5 条）：令牌先后不能当证据——令牌在叫醒前就换掉时，"还没叫醒"和"叫醒了丢了结果"长得一样。
// 所以按登记里"叫醒到第几轮"和任务记录里的轮号对账：
// - 全部叫醒了：认领，按结果走（还在跑就等）；
// - 一件都没叫醒（记录还停在上一轮）：工作从没开始，用同一个令牌照原样再来一次，闸门照旧先过；
// - 只叫醒了一部分、叫醒了但没真正启动、登记里没有轮次：停掉已经叫醒的，交给主人，绝不把旧轮结果认成新轮。
export async function recoverContinue(id: string, action: AutopilotAction, deps: AutopilotDeps): Promise<'ended' | 'waiting' | 'acted' | 'idle'> {
  const runner = depsOf(deps);
  const run = await readAutopilot(id);
  if (run.action?.token !== action.token) return 'idle';
  if (isEndedState(run.state)) return 'ended';
  const entries = action.resume ?? [];
  const giveUp = async (code: OwnerCode, note: string): Promise<'ended'> => {
    await updateAutopilot(id, current => {
      if (current.action?.token !== action.token) return;
      delete current.action;
      advance(current, { kind: 'owner', code, note });
    });
    return 'ended';
  };
  if (!entries.length) return giveUp('resume_unverified', '续接的轮次信息没落下，没法确认上一轮有没有被叫醒，请主人接手。');
  const woke: string[] = [];
  let prepared = false;
  let trial = false;
  let missingAfter: number | undefined;
  for (const entry of entries) {
    let job: Job;
    try { job = await readJob(entry.job); }
    catch {
      missingAfter ??= woke.length;
      continue;
    }
    if ((job.resume?.round ?? 1) < entry.round) continue;   // 还停在上一轮：这件没叫醒
    woke.push(entry.job);
    trial ||= !!trialStopForAction(run, action, entry.job, job);
    // 轮号已经推到目标轮，但看管进程还没起来：准备了，没真正启动。
    if ((job.state === 'queued' || job.state === 'running') && !job.pid) prepared = true;
  }
  if (trial) {
    if (await runner.inspect(woke) === 'running') return 'waiting';
    await settle(id, action, woke, 'failed', deps);
    return 'acted';
  }
  if (missingAfter !== undefined) {
    for (const job of woke.slice(0, missingAfter)) await stopForAutopilot(job, runner.stopJob).catch(() => {});
    return giveUp('resume_unverified', '要续接的任务记录缺失或损坏，没法确认上一轮有没有被叫醒，请主人接手。');
  }
  if (!woke.length) return startAction(id, action, deps);   // 一件都没叫醒：同一个令牌照原样再来一次
  if (woke.length !== entries.length) {
    for (const job of woke) await stopForAutopilot(job, runner.stopJob).catch(() => {});
    return giveUp('resume_unverified', `只叫醒了 ${woke.length} / ${entries.length} 件活，已经停掉叫醒的那几件，请主人接手。`);
  }
  if (prepared) {
    for (const job of woke) await stopForAutopilot(job, runner.stopJob).catch(() => {});
    return giveUp('resume_pending', '补做已经准备好，但没真正启动；副本和上一轮的改动都还在，请主人接手续跑。');
  }
  await updateAutopilot(id, current => { if (current.action?.token === action.token) current.action.jobs = woke; });
  const state = await runner.inspect(woke);
  if (state === 'running') return 'waiting';
  await settle(id, { ...action, jobs: woke }, woke, state === 'failed' ? 'failed' : 'done', deps);
  return 'acted';
}

// 用量按这一次实际花掉的记。job.usage 是"当前这一轮"的（续轮开始时清空），不是累计值，
// 所以这里不再相减——相减会把补做那一轮的用量整段扣掉（评审第 4 条）。
// 同一个令牌只记一次：崩溃重放时这一次尝试已经记过用量就跳过，不重复累加。
export function recordUsage(run: AutopilotRun, action: AutopilotAction, usage: { read: number; cached: number; out: number } | undefined) {
  const attempt = run.attempts.find(item => item.token === action.token);
  if (!attempt || !usage || attempt.usage) return;
  const add = {
    read: Math.max(0, Math.round(usage.read)), cached: Math.max(0, Math.round(usage.cached)), out: Math.max(0, Math.round(usage.out)),
  };
  attempt.usage = add;
  if (!add.read && !add.cached && !add.out) return;
  run.usage ??= { read: 0, cached: 0, out: 0 };
  run.usage.read += add.read; run.usage.cached += add.cached; run.usage.out += add.out;
}

function trialStopForAction(run: AutopilotRun, action: AutopilotAction, id: string, job: Job) {
  const stop = readCursorStallRecord(job).stop;
  const trialState = job.state === 'running' ||
    (job.state === 'stopped' || job.state === 'lost') && Number.isFinite(Date.parse(job.ended ?? ''));
  if (!stop || !trialState || job.id !== id || job.autopilot?.run !== run.id
    || (job.autopilotRole && job.autopilotRole !== 'writer')
    || job.project !== run.project || typeof job.repo !== 'string' || !samePath(job.repo, run.repo)) return null;
  const resumed = action.resume?.find(entry => entry.job === id);
  if (stop.round !== (resumed?.round ?? 1)) return null;
  if (job.autopilot.token === action.token) return stop;
  // 旧令牌只认已预留的目标轮：启动任务后、换令牌前推进器中断时，上一尝试必须确实拥有这个任务。
  const previous = run.attempts.filter(entry => entry.node === action.node && entry.attempt < action.attempt).at(-1);
  return action.mode === 'continue' && resumed && previous?.token === job.autopilot.token && previous.jobs?.includes(id) ? stop : null;
}

// 动作锁由推进器持有。运行锁里重读任务，摘要、补丁引用和交回状态同一次写入。
async function settleCursorTrial(id: string, action: AutopilotAction, jobs: string[], usage: Parameters<typeof recordUsage>[2], deps: AutopilotDeps) {
  let handled = false;
  await updateAutopilot(id, async run => {
    if (run.action?.token !== action.token || isEndedState(run.state)) { handled = true; return; }
    const attempt = run.attempts.find(item => item.token === action.token && item.node === run.action?.node);
    if (!attempt) return;
    const related = [...new Set([...jobs, ...(run.action.jobs ?? []), ...(attempt.jobs ?? [])])];
    const records = await Promise.all(related.map(job => readJob(job).catch(error => {
      if (hasCode(error, 'ENOENT') || error instanceof SyntaxError) return null;
      throw error;
    })));
    const trials = records.flatMap((job, i) => {
      const stop = job && trialStopForAction(run, run.action!, related[i], job);
      return stop && job ? [{ job: related[i], lost: job.state === 'lost', ...stop }] : [];
    });
    if (!trials.length) return;
    handled = true;
    if (records.some(job => job && active(job))) return;
    const lost = trials.find(item => item.lost);
    const first = lost ?? trials.find(item => item.patchArchived) ?? trials[0];
    let patch: string | undefined;
    if (!lost) {
      try {
        if (run.flow && records.every(job => job && job.state !== 'lost'))
          patch = await (deps.flow?.capture ?? captureAutopilotPatch)(run, 'writer');
        else if (first.patchArchived) patch = await saveAutopilotPatch(run, await readFile(join(jobDir(first.job), 'diff.patch'), 'utf8'));
      } catch { /* 仍回交，任务原始归档或副本保留。 */ }
    }
    const more = trials.length > 1 ? `（同一动作共 ${trials.length} 件记录了停手意图）` : '';
    const summary = `Cursor 试行停手：任务 ${first.job} 第 ${first.round} 轮，${cursorStallLabel(first.reason)}${more}。`;
    const note = summary + (lost
      ? '看管进程失联，请先核对残留进程，再检查日志、报告和副本。本轮补丁快照未能核对。'
      : `请查看本轮报告和改动${patch ? '。' : '，补丁快照未能核对。'}`);
    attempt.outcome = 'blocked'; attempt.jobs = related; attempt.note = note;
    if (patch) attempt.patch = patch;
    const node = run.nodes.find(item => item.id === action.node);
    if (node) node.state = 'failed';
    recordUsage(run, action, usage);
    advance(run, { kind: 'blocked', note });
  });
  return handled;
}

// 落盘一步的结果：只有令牌还是当前的那个推进器能写。
// 失败不再自己重试：先转 diagnosing，由只读负责人诊断（TASK-010）决定续做、重试、转验收、细拆还是交给主人。
export async function settle(id: string, action: AutopilotAction, jobs: string[], outcome: 'done' | 'failed', deps: AutopilotDeps): Promise<void> {
  const usage = await depsOf(deps).usage(jobs).catch(() => undefined);
  const before = await readAutopilot(id);
  if (before.action?.token !== action.token || isEndedState(before.state)) return;
  const attemptJobs = before.attempts.find(item => item.token === action.token)?.jobs ?? [];
  const related = [...new Set([...jobs, ...(before.action.jobs ?? []), ...attemptJobs])];
  const records = await Promise.all(related.map(job => readJob(job).catch(() => null)));
  if (records.some((job, i) => job && trialStopForAction(before, before.action!, related[i], job))
    && await settleCursorTrial(id, action, jobs, usage, deps)) return;
  let candidate: string | undefined;
  if (before.flow) {
    try {
      if (records.some(job => job?.state === 'lost' && readCursorStallRecord(job).stop)) throw new Error('有任务失联，未核对副本。');
      candidate = await (deps.flow?.capture ?? captureAutopilotPatch)(before, 'writer');
    }
    catch {
      await updateAutopilot(id, run => {
        if (run.action?.token !== action.token) return;
        const attempt = run.attempts.find(a => a.token === action.token);
        if (attempt) { attempt.outcome = 'blocked'; attempt.jobs = jobs; }
        recordUsage(run, action, usage);
        advance(run, { kind: 'owner', code: 'owner_requested', note: '写手成果或补丁快照无法核对，原成果保留。' });
      });
      return;
    }
  }
  const queueRetry = before.queue && outcome === 'failed' && candidate === before.flow?.accepted
    && records.length === 1 && records[0] !== null
    && (await (await import('./queue-runtime.ts')).canRetryQueueJob(before, records[0]));
  await updateAutopilot(id, run => {
    if (run.action?.token !== action.token) return;
    const attempt: AutopilotAttempt | undefined = run.attempts.find(item => item.token === action.token);
    if (attempt) { attempt.outcome = outcome; attempt.jobs = jobs; if (candidate) attempt.patch = candidate; }
    const node = run.nodes.find(item => item.id === action.node);
    if (node) node.state = outcome === 'done' ? (run.flow ? 'running' : 'passed') : 'failed';
    recordUsage(run, action, usage);
    delete run.action;
    // 等恢复的登记（推进器中途没了）：先把状态接回"在干"，再把这一次的结果记账，否则转移会被状态机拒掉。
    if (run.state === 'recovering') advance(run, { kind: 'resume' });
    if (queueRetry && run.queue && node && node.retries === 0 && !exceededBudget(run)) {
      node.retries++;
      run.queue.retry = { source: action.token, until: new Date(Date.parse(records[0]!.ended!) + 5_000).toISOString() };
      return;
    }
    if (outcome === 'done') {
      // 骨架：这一步做完了，但自动审查与验收还没接（TASK-009/TASK-011 的范围之外），结果交给主人。
      if (!advance(run, { kind: 'done' })) return;
      if (run.flow && candidate) { run.flow.candidate = { hash: candidate, node: action.node, jobs }; return; }
      advance(run, { kind: 'blocked', note: `无人看守这一版还没有自动审查和验收，${action.node} 的这次执行结果请主人接手看。` });
      return;
    }
    if (run.flow?.lead && candidate) {
      run.flow.candidate = { hash: candidate, node: action.node, jobs }; run.state = 'reviewing'; return;
    }
    advance(run, { kind: 'failed', note: `${action.node} 这一次没成（第 ${action.attempt} 次尝试），等待自动故障诊断。` });
  });
}
