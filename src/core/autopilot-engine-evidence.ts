import { open, readdir } from 'node:fs/promises';
import { join } from 'node:path';
import { readReport } from './wake.ts';
import { hasCode } from './fsx.ts';
import { readCursorStallRecord, readJob, reconcile } from './job.ts';
import type { Job } from './job.ts';
import { samePath } from './platform.ts';
import { jobDir, paths } from './paths.ts';
import { readTaskPlan } from './task-plan.ts';
import { changedFiles, git } from './worktree.ts';
import {
  aiAttempts, canContinue, canRetry, diagnosesLeft, diagnosesOf, MAX_CONTINUES_PER_NODE, MAX_RETRIES_PER_NODE,
  readAutopilot,
} from './autopilot.ts';
import type { AutopilotAction, AutopilotRun } from './autopilot.ts';
import { quotaSignal } from './autopilot-diagnosis.ts';
import type { DiagnosisCause } from './autopilot-diagnosis.ts';
import { captureAutopilotPatch } from './autopilot-worktree.ts';
import type { AutopilotDeps } from './autopilot-engine-types.ts';

// 诊断证据里的日志尾部按字节读；读不到（被清理、还没生成）就当没有，不让诊断卡住。
const TAIL_BYTES = 8192;

// 认领证据：任务记录里带着同一个令牌的活，就是这一枪派出去的。
export const findInJobs: NonNullable<AutopilotDeps['find']> = async (_run, action) => {
  const names = await readdir(paths().jobs).catch(error => { if (hasCode(error, 'ENOENT')) return []; throw error; });
  const found: string[] = [];
  for (const name of names) {
    if (name.startsWith('.')) continue;
    try {
      const job = await readJob(name);
      if (job.autopilot?.token === action.token) found.push(job.id);
    } catch (error) { if (!hasCode(error, 'ENOENT') && !(error instanceof SyntaxError)) throw error; }
  }
  return found.length ? found.sort() : null;
};

export const inspectJobs: NonNullable<AutopilotDeps['inspect']> = async jobs => {
  let failed = false, running = false;
  for (const id of jobs) {
    let job: Job;
    try {
      job = await readJob(id);
      if (job.id === id) job = await reconcile(job, { cursorTrialOnly: true });
    }
    catch (error) {
      if (!hasCode(error, 'ENOENT') && !(error instanceof SyntaxError)) throw error;
      failed = true;
      continue;
    }
    if (job.state === 'queued' || job.state === 'running') running = true;
    if (job.state !== 'done') failed = true;
  }
  return running ? 'running' : failed ? 'failed' : 'done';
};

export function belongsToAction(job: Job, id: string, run: AutopilotRun, action: AutopilotAction) {
  return job.id === id && job.autopilot?.run === run.id && job.autopilot.token === action.token
    && job.project === run.project && typeof job.repo === 'string' && samePath(job.repo, run.repo);
}

export function cursorTrialLostNote(job: Job) {
  const stop = job.state === 'lost' && readCursorStallRecord(job).stop;
  if (stop) return `Cursor 试行停手：任务 ${job.id} 第 ${stop.round} 轮看管进程失联，请先核对残留进程，再检查日志、报告和副本。`;
}

// 一件活"当前这一轮"的用量。续轮开始时 resumeMember 会清空 job.usage（wake.ts），所以 job.usage 只是这一轮的；
// 归过档的（foldRounds）取轮到的那条记录。两种写法都认，但绝不把上一轮的用量算第二遍（评审第 4 条）。
export function roundUsage(job: Job): { read: number; cached: number; out: number } | undefined {
  const round = job.resume?.round ?? 1;
  const folded = job.rounds?.find(item => item.n === round)?.usage;
  const usage = folded ?? job.usage;
  if (!usage) return undefined;
  return { read: usage.read, cached: usage.cached, out: usage.out };
}

export const usageOfJobs: NonNullable<AutopilotDeps['usage']> = async jobs => {
  let total: { read: number; cached: number; out: number } | undefined;
  for (const id of jobs) {
    try {
      const usage = roundUsage(await readJob(id));
      if (!usage) continue;
      total ??= { read: 0, cached: 0, out: 0 };
      total.read += usage.read; total.cached += usage.cached; total.out += usage.out;
    } catch (error) { if (!hasCode(error, 'ENOENT')) throw error; }
  }
  return total;
};

// 权威核对：这几件活的副本现在还有多少个没被接受的改动（直接看 Git 状态，不信任务记录里可能过期的快照）。
// 任何一件读不到就算确认不了（null）——"确认不了"不等于"干净"，这时平台不许重做（评审第 3 条）。
export const changesIn = async (jobs: string[]): Promise<number | null> => {
  if (!jobs.length) return null;
  let total = 0;
  for (const id of jobs) {
    let job: Job;
    try { job = await readJob(id); }
    catch (error) { if (hasCode(error, 'ENOENT')) return null; throw error; }
    if (!job.worktree || job.worktreeRemoved) return null;
    try {
      if (job.autopilotRole === 'writer' && job.autopilot) {
        const run = await readAutopilot(job.autopilot.run);
        total += await captureAutopilotPatch(run, 'writer') === run.flow?.accepted ? 0 : await changedFiles(job);
      } else total += await changedFiles(job);
    }
    catch { return null; }
  }
  return total;
};

// 文件尾部：诊断只带最近的输出，不把整份日志塞进诊断包。
async function tailOf(file: string): Promise<string> {
  try {
    const handle = await open(file, 'r');
    try {
      const { size } = await handle.stat();
      const start = Math.max(0, size - TAIL_BYTES);
      const buffer = Buffer.alloc(size - start);
      await handle.read(buffer, 0, buffer.length, start);
      return buffer.toString('utf8');
    } finally { await handle.close(); }
  } catch { return ''; }
}

// 证据类别：先看验收结论，再看任务记录里的终止原因，最后看有没有留下改动。
function causeOf(termination: string | undefined, verify: { ok: boolean } | null | undefined, changes: number): DiagnosisCause {
  if (verify && verify.ok === false) return 'verify_failed';
  if (termination === 'stalled') return 'stalled';
  if (termination === 'timed_out') return 'timed_out';
  if (termination === 'process_error') return 'process_error';
  if (changes > 0) return 'changes';
  return 'failed';
}

const emptyTask = (run: AutopilotRun) => ({ id: run.taskId, title: run.taskId, goal: '', acceptance: [] as string[] });

// 任务目标与验收只从项目的任务台账读（TASK-005 的解析），读不到就只写编号；不改任何文件。
async function taskOf(run: AutopilotRun) {
  try {
    const plan = await readTaskPlan({ name: run.project, repo: run.repo });
    const task = plan.tasks.find(item => item.id === run.taskId);
    if (!task) return emptyTask(run);
    return { id: task.id, title: task.title || task.id, goal: task.goal, acceptance: task.acceptance };
  } catch { return emptyTask(run); }
}

// 生产证据：失败那一次的任务记录（终止原因、有没有改动、活动、报告、验收结论）+ 两份日志尾部 + diff 摘要。
// 全部只是资料；整理成诊断包时会再脱敏、按段截断（autopilot-diagnosis.ts）。
export const evidenceOf: NonNullable<AutopilotDeps['evidence']> = async (run, attempt) => {
  const jobs = attempt.jobs ?? [];
  const changes = await changesIn(jobs);
  let termination: string | undefined;
  let worktree = '';
  let activity = '', runLog = '', stderrLog = '', diffStat = '', report = '';
  let verify: { ok: boolean; note: string } | null | undefined;
  for (const id of jobs) {
    let job: Job;
    try { job = await readJob(id); }
    catch (error) { if (hasCode(error, 'ENOENT')) continue; throw error; }
    termination ??= job.termination;
    if (job.worktree) worktree = job.worktree;
    activity += (job.activity ?? []).slice(-8).map(item => `${item.kind} ${item.text}`).join('\n') + '\n';
    runLog += await tailOf(join(jobDir(id), 'run.log'));
    stderrLog += await tailOf(join(jobDir(id), 'stderr.log'));
    diffStat += await git(job.worktree, ['diff', '--stat']).catch(() => '');
    report += await readReport(job).catch(() => '');
    const checked = job.verify as { ok?: unknown; steps?: unknown } | undefined;
    if (checked && typeof checked.ok === 'boolean') {
      const steps = Array.isArray(checked.steps) ? checked.steps as { cmd?: unknown; summary?: unknown }[] : [];
      verify = { ok: checked.ok, note: steps.map(step => `${String(step.cmd ?? '')}：${String(step.summary ?? '')}`).join('；') };
    }
  }
  const node = run.nodes.find(item => item.id === attempt.node);
  const cause = causeOf(termination, verify, changes ?? 0);
  return {
    task: await taskOf(run), node: attempt.node, attempt: attempt.attempt, cause,
    ...(termination ? { termination } : {}),
    unacceptedChanges: changes, activity, runLog, stderrLog, diffStat, report,
    ...(verify !== undefined ? { verify } : {}),
    history: diagnosesOf(run)
      .filter(item => item.action !== undefined || item.code !== undefined)
      .map(item => ({
        fingerprint: item.fingerprint, ...(item.action ? { action: item.action } : {}),
        ...(item.code ? { code: item.code } : {}), ...(item.note ? { note: item.note } : {}),
      })),
    // 一律写"还剩多少"：已用多少对做决定没用，AI 得照着实打实的余量选动作。
    budget: {
      minutesLeft: Math.max(0, Math.floor(run.policy.minutes - run.elapsedSeconds / 60)),
      attemptsLeft: Math.max(0, run.policy.attempts - aiAttempts(run)),
      nodesLeft: Math.max(0, run.policy.nodes - run.nodeCount),
      continuesLeft: canContinue(run, attempt.node) ? MAX_CONTINUES_PER_NODE - (node?.continues ?? 0) : 0,
      retriesLeft: canRetry(run, attempt.node) ? MAX_RETRIES_PER_NODE - (node?.retries ?? 0) : 0,
      diagnosesLeft: diagnosesLeft(run, attempt.node),
    },
    redact: { repo: run.repo, ...(worktree ? { worktree } : {}) },
  };
};

// 诊断的结果：还在跑就等着；跑完了把报告读回来（诊断包和报告都是文字，解析在 autopilot-diagnosis.ts）；
// 没成就按"额度耗尽 / 超时 / 崩溃"分类——分类只看本地记录和日志里的标记，不再调另一个 AI 去猜。
export const diagnoseByJobs: NonNullable<AutopilotDeps['diagnose']> = async jobs => {
  let text = '';
  for (const id of jobs) {
    let job: Job;
    try { job = await readJob(id); }
    catch (error) {
      if (hasCode(error, 'ENOENT')) return { state: 'failed', kind: 'crashed' };
      throw error;
    }
    if (readCursorStallRecord(job).stop) {
      const run = job.autopilot && await readAutopilot(job.autopilot.run).catch(() => null);
      const action = run?.action;
      if (!run || action?.phase !== 'diagnose' || !action.jobs?.includes(id) || !belongsToAction(job, id, run, action)
        || job.mode !== 'read-only' || job.autopilotRole) return { state: 'failed', kind: 'crashed' };
      job = await reconcile(job, { cursorTrialOnly: true });
      if (cursorTrialLostNote(job)) return { state: 'failed', kind: 'crashed' };
    }
    if (job.state === 'queued' || job.state === 'running') return { state: 'running' };
    if (job.state !== 'done') {
      const marker = `${job.error ?? ''}\n${await tailOf(join(jobDir(id), 'stderr.log'))}\n${await tailOf(join(jobDir(id), 'run.log'))}`;
      if (quotaSignal(marker)) return { state: 'failed', kind: 'quota' };
      if (job.termination === 'timed_out' || job.termination === 'stalled') return { state: 'failed', kind: 'timeout' };
      return { state: 'failed', kind: 'crashed' };
    }
    text += `\n${await readReport(job).catch(() => '')}`;
  }
  return { state: 'done', text };
};
