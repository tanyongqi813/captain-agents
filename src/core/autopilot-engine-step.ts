import { withLock } from './fsx.ts';
import { projectClaimLease, recoverEndedProjectClaim } from './planning-transaction.ts';
import { readJob, reconcile } from './job.ts';
import { readSettings } from './settings.ts';
import { checkChoice } from './policy.ts';
import { selection } from './workers.ts';
import { actionLockDir, advance, exceededBudget, isEndedState, readAutopilot, updateAutopilot } from './autopilot.ts';
import type { AutopilotAction, AutopilotRun } from './autopilot.ts';
import { stepFlowReview, stepFlowVerify } from './autopilot-flow.ts';
import { assertAutopilotWorktree, captureAutopilotPatch, prepareAutopilotWorktree } from './autopilot-worktree.ts';
import type { AutopilotDeps } from './autopilot-engine-types.ts';
import { selectOf, depsOf } from './autopilot-engine-services.ts';
import { usageOfJobs } from './autopilot-engine-evidence.ts';
import { ACTION_LOCK_WAIT_MS, exhaust, stopIneligibleLead, takeAction, startAction, recoverContinue, recordUsage, settle } from './autopilot-engine-actions.ts';
import { startWriterHandoff, startPlanningAction } from './autopilot-engine-planning.ts';
import { diagnose, recoverDiagnosis } from './autopilot-engine-diagnose.ts';
import { assertQueueActionJobs, queueJobStillRunning, withQueueRun } from './queue-runtime.ts';
import { withQueueProjectClaim } from './queue-claim.ts';

// 走一步。返回值：ended 已经停下、waiting 在等外部工作、acted 刚做完一步、idle 没活可干。
//
// 整段"复核 → 查证据 → 动手 → 写回任务号"都在这一台执行的动作锁里做，锁内一律重新读登记：
// 两个推进器（哪怕在两个进程里）不可能同时走进来，后进来的会先看到前一个已经写好的任务号，于是认领而不是重派。
export async function stepAutopilot(id: string, deps: AutopilotDeps = {}): Promise<'ended' | 'waiting' | 'acted' | 'idle'> {
  const first = await readAutopilot(id);
  if (isEndedState(first.state)) {
    if (first.queue && first.state === 'completed') await (await import('./queue-acceptance.ts')).closeQueueAcceptance(first);
    if (first.flow?.lead) {
      await recoverEndedProjectClaim(first);
      const { finalizeSplitParent, prepareSplitJoinReview } = await import('./split-join.ts');
      const joined = await finalizeSplitParent(first.id);
      if (!joined && deps.flow?.splitJoin && await prepareSplitJoinReview(first.id)) return 'acted';
    }
    if (first.offlineQueue && deps.offlineQueueExecution && deps.start && deps.find && deps.stopJob) {
      const { finalizeOfflineQueueRun } = await import('./offline-queue.ts');
      // 未核对证据仍保留未结预留；冷重读只补审计，不启动或释放预算。
      await finalizeOfflineQueueRun({ mode: 'offline_fixture', run: id }).catch(() => undefined);
    }
    return 'ended';
  }
  if (first.offlineQueue && (!deps.offlineQueueExecution || !deps.start || !deps.find || !deps.stopJob)) throw new Error('离线队列登记不能启动执行者；真实队列仍关闭。');
  return withLock(actionLockDir(id), async () => {
    let run = await readAutopilot(id);
    if (isEndedState(run.state)) return 'ended';
    let unavailableLead: string | undefined;
    if (run.flow?.lead) {
      const settings = await readSettings(), authority = run.flow.lead.authority;
      try { checkChoice(settings.workers, selection(authority)); }
      catch { unavailableLead = authority; }
    }
    if (run.offlineQueue) return stepOfflineQueue(run, deps, unavailableLead); // 离线预留用自己的结算入口
    if (run.queue) {
      try { await withQueueRun(run, async () => {}); }
      catch (error) { return stopIneligibleLead(run, run.flow!.reviewer, deps, (error as Error).message); }
    }
    if (unavailableLead) return stopIneligibleLead(run, unavailableLead, deps);
    if (run.action?.planning) await projectClaimLease(run, run.action, 'read');
    if (run.flow && run.state === 'recovering' && !run.action) {
      run = await updateAutopilot(id, current => {
        current.state = current.nextPrompt ? 'executing' : current.flow!.candidate ? 'reviewing' : current.nodes.every(n => n.state === 'passed') ? 'verifying' : 'executing';
        delete current.reason;
      });
    }
    if (isEndedState(run.state)) return 'ended';  // 停下/预算收尾之后，过期动作一个字都不能再动
    const limit = exceededBudget(run);
    // 已经预占的动作要让它走完：尝试次数正好用尽时，最后那一枪已经算进预算里了，卡在这里会把它的结果白丢一次。
    // 下一次进来没有待确认动作，就在上面这行收尾——"最后一次已预占"和"不许再开新的"是两件事（评审第 2 条）。
    if (limit && !(limit === 'nodes' && run.splitExecution) && !(limit === 'attempts' && (run.action || run.flow && run.state === 'verifying'))) return exhaust(id, limit, deps);
    if (run.action) {
      if (run.flow && run.action.phase === 'review') return stepFlowReview(id, depsOf(deps), deps.flow);
      // 待确认的动作分两种：写手在干，或故障诊断 AI 在工作。两者的认领方式一样，收尾方式不同。
      return run.action.phase === 'diagnose' ? recoverDiagnosis(id, deps) : recover(id, deps);
    }
    if (run.queue?.retry?.source === run.attempts.at(-1)?.token && run.queue?.retry
      && (deps.now?.() ?? Date.now()) < Date.parse(run.queue.retry.until)) return 'waiting';
    if (run.state === 'diagnosing') {
      if (run.flow?.lead) {
        await updateAutopilot(id, current => { advance(current, { kind: 'owner', code: 'owner_requested', note: '新负责人协议缺少可复核候选，没有改用旧故障诊断，请主人接手。' }); });
        return 'ended';
      }
      return diagnose(id, deps);
    }
    if (run.flow && run.state === 'reviewing') return stepFlowReview(id, depsOf(deps), deps.flow);
    if (run.state === 'verifying') return run.flow ? stepFlowVerify(id, deps.flow) : endVerify(id);
    return takeAction(id, deps);
  }, ACTION_LOCK_WAIT_MS);
}

// 预算用完：先按令牌把可能已经派出去、只是还没记上号的活认领出来停掉，再转 needs_owner。
// 独立受控离线入口，绝不落到dispatchFlow/生产模型路径。
async function stepOfflineQueue(run: AutopilotRun, deps: AutopilotDeps, unavailableLead?: string): Promise<'acted' | 'waiting' | 'ended'> {
  if (!deps.offlineQueueExecution || !deps.start || !deps.find || !deps.stopJob) throw new Error('离线队列替身依赖不完整。');
  const { offlineQueuePermit } = await import('./offline-queue.ts');
  const end = async (budget: boolean) => {
    const fresh = await readAutopilot(run.id), a = fresh.action;
    const found = a ? await deps.find!(fresh, a).catch(() => null) : null;
    const target = a ? await assertAutopilotWorktree(fresh, 'writer').catch(() => null) : null;
    let unverified = false;
    const verified: string[] = [];
    for (const id of new Set([...(a?.jobs ?? []), ...(found ?? [])])) {
      const job = await readJob(id).catch(() => null);
      if (!a || !target || !job || job.id !== id || job.autopilot?.run !== fresh.id || job.autopilot.token !== a.token
        || job.autopilotRole !== 'writer' || job.project !== fresh.project || job.repo !== fresh.repo
        || job.worktree !== target.worktree || selectOf(job) !== fresh.who[0]) { unverified = true; continue; }
      verified.push(id);
      if (['queued', 'running'].includes(job.state)) {
        try { await deps.stopJob!(id); } catch { unverified = true; }
      }
    }
    const terminal = await Promise.all(verified.map(id => readJob(id).catch(() => null)));
    const settled = terminal.length > 0 && terminal.every(j => j && !['queued', 'running'].includes(j.state));
    let patch: string | undefined;
    if (settled) try { patch = await captureAutopilotPatch(fresh, 'writer'); } catch { /* 原job/report/usage仍保留 */ }
    const usage = await usageOfJobs(verified).catch(() => undefined);
    await updateAutopilot(run.id, r => {
      if (isEndedState(r.state)) return;
      if (a && r.action?.token === a.token) {
        const attempt = r.attempts.find(x => x.token === a.token);
        if (attempt) {
          attempt.jobs = verified;
          attempt.outcome = patch ? terminal.every(j => j?.state === 'done') ? 'done' : 'failed' : 'blocked';
          if (patch) attempt.patch = patch;
        }
        recordUsage(r, a, usage);
      }
      if (budget) advance(r, { kind: 'budget', limit: 'minutes' });
      else if (unavailableLead) advance(r, { kind: 'blocked', note: `本次自动负责人 ${unavailableLead} 已不可用，离线执行已停止推进，请主人接手。` });
      else advance(r, { kind: 'owner', code: 'owner_requested', note: '离线队列执行已结束或准入证据变化；未自动续跑。' });
      if (unverified) r.ownerNote = '收尾仅停止已核对归属的任务；未知或外来记录未停止，请核对登记证据。';
    });
    const { finalizeOfflineQueueRun } = await import('./offline-queue.ts');
    await finalizeOfflineQueueRun({ mode: 'offline_fixture', run: run.id }).catch(() => undefined);
    return 'ended' as const;
  };
  if (unavailableLead) return end(false);
  let permit: Awaited<ReturnType<typeof offlineQueuePermit>>;
  try { permit = await offlineQueuePermit(run, deps.now?.() ?? Date.now()); }
  catch { return end(false); }
  if ((deps.now?.() ?? Date.now()) >= permit.deadline) return end(true);
  checkChoice((await readSettings()).workers, selection(run.who[0]));
  if (!run.action) {
    run = await updateAutopilot(run.id, r => {
      if (r.action || r.attempts.length || r.attemptCount) throw new Error('离线执行尝试已存在。');
      const action: AutopilotAction = { token: permit.token, node: r.taskId, attempt: 1, at: permit.at, phase: 'execute' };
      r.action = action; r.attemptCount = 1; r.nodes[0].attempts = 1; r.nodes[0].state = 'running'; r.state = 'executing';
      r.attempts.push({ token: action.token, node: action.node, attempt: 1, at: action.at });
    });
  }
  const action = run.action!;
  if (action.token !== permit.token) throw new Error('离线执行令牌不一致。');
  let jobs = await deps.find(run, action);
  if (!jobs?.length) {
    if (permit.starting) return end(false);
    await prepareAutopilotWorktree(run, 'writer', run.flow!.accepted);
    run = await readAutopilot(run.id);
    permit = await offlineQueuePermit(run, deps.now?.() ?? Date.now(), true);
    if ((deps.now?.() ?? Date.now()) >= permit.deadline) return end(true);
    checkChoice((await readSettings()).workers, selection(run.who[0]));
    const controller = new AbortController(); let timer: ReturnType<typeof setTimeout> | undefined;
    try {
      const result = await Promise.race([
        deps.start({ run: run.id, token: action.token, project: run.project, taskId: run.taskId, who: run.who,
          ro: false, node: action.node, attempt: 1, mode: 'execute', prompt: permit.capsule.text }, controller.signal),
        new Promise<null>(resolve => { timer = setTimeout(() => { controller.abort(); resolve(null); }, Math.max(1, permit.deadline - (deps.now?.() ?? Date.now()))); }),
      ]);
      if (!result) return end(true);
      if (result.refusal) return end(false);
      jobs = result.jobs;
    } catch (error) {
      if (controller.signal.aborted) return end(true);
      throw error; // 未取消的未知异常仍保留starting，不能猜成从未启动。
    } finally { if (timer) clearTimeout(timer); }
  }
  if (!jobs || jobs.length !== 1) return end(false);
  const target = await assertAutopilotWorktree(run, 'writer'), job = await readJob(jobs[0]);
  if (job.autopilot?.run !== run.id || job.autopilot.token !== action.token || job.autopilotRole !== 'writer'
    || job.project !== run.project || job.repo !== run.repo || job.worktree !== target.worktree || selectOf(job) !== run.who[0]) return end(false);
  await updateAutopilot(run.id, r => { if (r.action?.token !== action.token) throw new Error('离线动作已变化。');
    r.action.jobs = jobs!; r.attempts.find(a => a.token === action.token)!.jobs = jobs!; });
  if (['queued', 'running'].includes(job.state)) return 'waiting';
  return end(false);
}

// 恢复待确认的动作（锁内重读登记）。两个崩溃窗口都在这里分开处理：
// - "记下意图、还没动手就崩了"：查不到证据 → 用同一个令牌补一次（工作从没开始，不算重复派活）。
// - "外面已经派完了、还没落盘就崩了"：找到带同一令牌的任务记录 → 只认领记账，不再派。
async function recover(id: string, deps: AutopilotDeps): Promise<'ended' | 'waiting' | 'acted' | 'idle'> {
  const runner = depsOf(deps);
  const run = await readAutopilot(id);
  const action = run.action;
  if (!action) return 'idle';                                   // 别人刚刚收完尾
  if (isEndedState(run.state)) return 'ended';                  // 收了：过期的动作再也不许派活
  if (action.planning) return startPlanningAction(run, action, deps);
  if (action.handoff) return startWriterHandoff(run, action, deps);
  if (run.queue && action.mode === 'continue') {
    return withQueueProjectClaim(run.queue.claim, () => recoverContinue(id, action, deps));
  }
  if (action.mode === 'continue') return recoverContinue(id, action, deps);
  let jobs = action.jobs?.length ? action.jobs : undefined;
  if (!jobs) {
    const found = await runner.find(run, action);
    if (!found) return startAction(id, action, deps);
    if (run.queue) await assertQueueActionJobs(run, action, found);
    await updateAutopilot(id, current => { if (current.action?.token === action.token) current.action.jobs = found; });
    jobs = found;
  }
  if (run.queue) await assertQueueActionJobs(run, action, jobs);
  if (run.queue) {
    const job = await reconcile(await readJob(jobs[0]));
    if (job.state === 'failed' && queueJobStillRunning(job)) return 'waiting';
  }
  const state = await runner.inspect(jobs);
  if (state === 'running') return 'waiting';
  await settle(id, action, jobs, state === 'failed' ? 'failed' : 'done', deps);
  return 'acted';
}

// 转成"等验收"之后：自动验收还没接到这一版（TASK-011），有界结束，不留推进器空转。
async function endVerify(id: string): Promise<'ended'> {
  await updateAutopilot(id, run => {
    if (isEndedState(run.state) || run.state !== 'verifying') return;
    advance(run, { kind: 'owner', code: 'verify_pending' });
  });
  return 'ended';
}
