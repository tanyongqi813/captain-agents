import { join } from 'node:path';
import { stillRunning } from './platform.ts';
import { withLock, hasCode } from './fsx.ts';
import { projectClaimLease, recoverEndedProjectClaimLocked } from './planning-transaction.ts';
import { rememberSession } from './wake.ts';
import { leftBy, readJob } from './job.ts';
import { loadHandoffFiles, contractMetadata, capsuleFingerprint, parseTaskList, taskHeading } from './task-plan.ts';
import { readSettings } from './settings.ts';
import { checkChoice } from './policy.ts';
import { selection } from './workers.ts';
import { advance, canRetry, dispatchBudget, isEndedState, newToken, readAutopilot, updateAutopilot } from './autopilot.ts';
import type { AutopilotAction, AutopilotRun } from './autopilot.ts';
import { currentLeadCapsule, assertLeadOrigin } from './lead-runtime.ts';
import { assertAutopilotWorktree, captureAutopilotPatch, readAutopilotPatch } from './autopilot-worktree.ts';
import type { AutopilotDeps } from './autopilot-engine-types.ts';
import { selectOf, depsOf } from './autopilot-engine-services.ts';
import { cursorTrialLostNote, inspectJobs } from './autopilot-engine-evidence.ts';
import { ACTION_LOCK_WAIT_MS, exhaust, recordUsage, settle } from './autopilot-engine-actions.ts';
import { withQueueProjectClaim } from './queue-claim.ts';
import { assertQueueActionJobs, assertQueueCorrectionSource, canRetryQueueJob, queueJobStillRunning } from './queue-runtime.ts';

// 只消费显式离线预留。starting无证据不能推断从未启动：保守停止，绝不重发。
export async function startWriterHandoff(run: AutopilotRun, action: AutopilotAction, deps: AutopilotDeps): Promise<'acted' | 'waiting' | 'ended'> {
  if (!run.writerQueue?.configured && (!deps.offlineWriterHandoff || !deps.start || !deps.find)) throw new Error('写手切换缺少显式候选授权。');
  const runner=depsOf(deps);
  const previous = await readJob(action.handoff!.previous);
  if (run.network || previous.network) throw new Error('联网任务的外部副作用无法确认，禁止换人。');
  const h = action.handoff!, capsule = await assertLeadOrigin(run);
  if (capsule.fingerprint !== h.capsule) throw new Error('换人胶囊已变化。');
  let jobs = await runner.find(run, action);
  if (!jobs?.length) {
    if (h.stage !== 'prepared') {
      await updateAutopilot(run.id, r => { if (r.action?.token === action.token) advance(r, { kind: 'owner', code: 'resume_unverified', note: '写手切换启动事实不明，未重复派发。' }); }); return 'ended';
    }
    if (!await endedPlanningProcess(run, h.previous) || await captureAutopilotPatch(run, 'writer') !== h.candidate) throw new Error('原写手退出或空候选证据已变化。');
    const limit = dispatchBudget(run); if (limit) return exhaust(run.id, limit, deps);
    checkChoice((await readSettings()).workers, selection(run.who[0]));
    await updateAutopilot(run.id, async r => { if (r.action?.token !== action.token || !r.action.handoff || isEndedState(r.state)) throw new Error('换人令牌已变化。');
      if (r.network || (await readJob(h.previous)).network) throw new Error('联网任务的外部副作用无法确认，禁止换人。');
      const settings=await readSettings();if(settings.networkAllowed)throw new Error('网络设置已变化，未启动候选写手。');
      checkChoice(settings.workers, selection(r.who[0]));checkChoice(settings.workers,selection(r.flow!.reviewer));r.action.handoff.stage = 'starting'; });
    const started = await runner.start({ run: run.id, token: action.token, project: run.project, taskId: run.taskId, who: run.who,
      ro: run.ro, node: action.node, attempt: action.attempt, mode: 'execute', prompt: capsule.text });
    if (started.refusal) throw new Error('写手切换未获得启动证据。'); jobs = started.jobs;
  }
  const writer = await assertAutopilotWorktree(run, 'writer');
  if (!jobs?.length || jobs.length !== 1 || jobs[0] === h.previous) throw new Error('换人任务证据无效。');
  const job = await readJob(jobs[0]);
  if (job.autopilot?.run !== run.id || job.autopilot.token !== action.token || job.autopilotRole !== 'writer'
    || job.network || job.project !== run.project || job.repo !== run.repo || job.worktree !== writer.worktree || selectOf(job) !== run.who[0]) throw new Error('换人任务归属无效。');
  await updateAutopilot(run.id, r => { if (r.action?.token !== action.token || !r.action.handoff || isEndedState(r.state)) throw new Error('换人登记已变化。');
    r.action.jobs = jobs!; r.action.handoff.stage = 'started'; r.attempts.find(a => a.token === action.token)!.jobs = jobs!; });
  const state = await inspectJobs(jobs);
  if (state === 'running') return 'waiting';
  await settle(run.id, action, jobs, state === 'failed' ? 'failed' : 'done', deps); return 'acted';
}

async function endedPlanningProcess(run: AutopilotRun, id: string): Promise<boolean> {
  const job = await readJob(id);
  return job.autopilot?.run === run.id && job.autopilotRole === 'writer' && job.project === run.project && job.repo === run.repo
    && job.autopilot.token === run.attempts.filter(a => a.jobs?.includes(id)).at(-1)?.token
    && job.state === 'failed' && job.termination === 'process_error' && !job.stopRequested
    && typeof job.exit === 'number' && Number.isInteger(job.exit) && job.exit !== 0 && !!job.ended
    && Number.isInteger(job.pid) && job.pid! > 0
    && !stillRunning(job.pid, job.pidSince, leftBy(job)) && !stillRunning(job.workerPid, job.workerSince, leftBy(job))
    && !stillRunning(job.setupPid, job.setupSince, leftBy(job)) && !stillRunning(job.queuedBy, job.queuedSince, leftBy(job));
}

export async function startPlanningAction(run: AutopilotRun, action: AutopilotAction, deps: AutopilotDeps): Promise<'acted' | 'ended' | 'waiting'> {
  if ((!deps.offlinePlanningStart && !deps.flow?.correction) || !deps.start || !deps.find) throw new Error('规划启动仅接受显式离线替身或完整发布执行适配器，真实启动仍关闭。');
  // 与CLAIMED发布共用项目锁，原action锁已由调用方持有；不创建另一套领取令牌。
  if (run.queue) return withQueueProjectClaim(run.queue.claim, () => startPlanningActionLocked(run, action, deps));
  return withLock(join(run.repo, 'docs'), () => startPlanningActionLocked(run, action, deps), ACTION_LOCK_WAIT_MS);
}

async function startPlanningActionLocked(run: AutopilotRun, action: AutopilotAction, deps: AutopilotDeps): Promise<'acted' | 'ended' | 'waiting'> {
  if ((!deps.offlinePlanningStart && !deps.flow?.correction) || !deps.start || !deps.find) throw new Error('规划启动仅接受显式离线替身或完整发布执行适配器，真实启动仍关闭。');
  const normal = !!deps.flow?.correction;
  const resumeEnabled = normal || !!deps.offlinePlanningResume, fallbackEnabled = normal || !!deps.offlinePlanningFallback;
  const backoffEnabled = normal || !!deps.offlinePlanningBackoff, recoveryEnabled = normal || !!deps.offlinePlanningRecovery;
  const p = action.planning!, current = currentLeadCapsule(run.flow!.lead!);
  const assertSource = async () => {
    const files = await loadHandoffFiles(run.repo), cap = files.capsules.find(c => c.rel === current.rel);
    const task = files.specs.find(s => s.rel === `docs/tasks/${run.taskId}.md`);
    const row = parseTaskList(files.listText ?? '').find(r => r.id === run.taskId);
    const taskMeta = task && contractMetadata(task.text);
    if (!cap || !task || capsuleFingerprint(cap.text) !== p.capsule || contractMetadata(cap.text).dispatch_state !== 'CLAIMED'
      || taskHeading(task.text).id !== run.taskId || taskMeta?.status !== 'IN_PROGRESS' || row?.status !== 'IN_PROGRESS'
      || taskMeta.current_attempt !== current.attempt || row.attempt !== current.attempt) {
      throw new Error('规划启动制品或指针已变化，未启动。');
    }
  };
  await assertSource();
  const found = await deps.find(run, action);
  // find是外部等待，不能将等待前的来源快照当成当前准入。
  await assertSource();
  const owned = await projectClaimLease(run, action, 'read');
  if (normal && !owned) throw new Error('自动修正缺少项目领取，未启动。');
  let jobs = found;
  if (!jobs?.length) {
    if (p.stage !== 'prepared') {
      await updateAutopilot(run.id, r => { if (r.action?.token === action.token) advance(r, { kind: 'owner', code: 'resume_unverified', note: '规划启动事实不明，未重复启动。' }); });
      return 'ended';
    }
    const limit = dispatchBudget(run);
    if (limit) return exhaust(run.id, limit, deps);
    if (p.retry) {
      if (!backoffEnabled) throw new Error('规划退避只接受显式离线适配器。');
      if ((deps.now?.() ?? Date.now()) < Date.parse(p.retry.until)) return 'waiting';
    }
    let rounds: { job: string; round: number }[] | undefined;
    let fallback: string | undefined;
    if (p.restart) {
      if (!recoveryEnabled || !resumeEnabled || !fallbackEnabled) throw new Error('规划恢复只接受显式离线适配器。');
      if ((deps.now?.() ?? Date.now()) < Date.parse(p.restart.until)) return 'waiting';
      if (run.queue) await assertQueueCorrectionSource(run, action, p.restart.job);
      else if (!await endedPlanningProcess(run, p.restart.job)) throw new Error('原进程退出证据已变化，未恢复。');
      await readAutopilotPatch(run, p.candidate);
      if (await captureAutopilotPatch(run, 'writer') !== p.candidate) throw new Error('恢复候选补丁已变化，未恢复。');
      fallback = p.restart.job;
    } else if (resumeEnabled) {
      const prior = run.attempts.filter(a => a.node === action.node && a.attempt < action.attempt).at(-1);
      if (prior?.jobs?.length !== 1) throw new Error('原会话任务证据不完整，未续跑。');
      const job = await readJob(prior.jobs[0]), writer = await assertAutopilotWorktree(run, 'writer');
      // capture会保存同hash快照，必须先核对既存证据，不能用现场重建掩盖损坏。
      if (fallbackEnabled) await readAutopilotPatch(run, p.candidate);
      if (job.autopilot?.run !== run.id || job.autopilot.token !== prior.token || job.autopilotRole !== 'writer'
        || job.repo !== run.repo || job.project !== run.project || job.worktree !== writer.worktree
        || !['done', 'failed'].includes(job.state) || job.stopRequested || !run.queue && job.termination
        || await captureAutopilotPatch(run, 'writer') !== p.candidate) throw new Error('原会话或候选补丁已变化，未续跑。');
      if (run.queue) {
        if (queueJobStillRunning(job)) return 'waiting';
        await assertQueueCorrectionSource(run, action, job.id);
      }
      if (normal && p.fallback) {
        if (p.fallback !== job.id) throw new Error('会话回退来源已变化。');
        fallback = job.id;
      } else {
        const saved = await rememberSession(job);
        // 非队列的手动路径缺会话仍交给主人。队列先照原续接请求走，未启动的结构化拒绝由启动器交回。
        if (!saved.session && !run.queue) {
          if (normal) {
            await updateAutopilot(run.id, r => {
              if (r.action?.token !== action.token) throw new Error('规划启动令牌已变化。');
              advance(r, { kind: 'owner', code: 'resume_unverified', note: '原写手会话缺失，已保留新规划和原副本，请主人接手。' });
            });
            await recoverEndedProjectClaimLocked(await readAutopilot(run.id));
            return 'ended';
          }
          if (!fallbackEnabled) throw new Error('原会话缺失，未续跑。');
          fallback = job.id;
        } else {
          rounds = [{ job: job.id, round: (saved.resume?.round ?? 1) + 1 }];
        }
      }
    }
    try { await projectClaimLease(run, action, 'prepared'); }
    catch (error) {
      if (!hasCode(error, 'PROJECT_CLAIM_START_UNKNOWN')) throw error;
      await updateAutopilot(run.id, r => { if (r.action?.token === action.token) advance(r, { kind: 'owner', code: 'resume_unverified', note: '项目领取已记录启动意图，原任务证据不明；保留归属与预算，未重新启动。' }); });
      return 'ended';
    }
    let admitted = false;
    await updateAutopilot(run.id, async r => {
      await assertSource();
      if (r.action?.token !== action.token || r.action.planning?.stage !== 'prepared' || isEndedState(r.state)) throw new Error('规划启动令牌已变化。');
      if (normal) {
        const limit = dispatchBudget(r);
        if (limit) { advance(r, { kind:'budget', limit }); return; }
        try {
          const policy = (await readSettings()).workers;
          checkChoice(policy, selection(r.who[0])); checkChoice(policy, selection(r.flow!.reviewer));
        } catch {
          advance(r, { kind:'owner', code:'owner_requested', note:'当前选手政策不允许自动修正所需的写手或独立审查者；未启动新任务。' }); return;
        }
      }
      await projectClaimLease(r, r.action, 'starting');
      r.action.planning.stage = 'starting';
      if (rounds) r.action.resume = rounds;
      if (fallback) r.action.planning.fallback = fallback;
      admitted = true;
    });
    if (!admitted) { await recoverEndedProjectClaimLocked(await readAutopilot(run.id)); return 'ended'; }
    const result = await deps.start({ run: run.id, token: action.token, project: run.project, taskId: run.taskId,
      who: run.who, ro: run.ro, node: action.node, attempt: action.attempt, mode: fallback ? 'retry' : 'continue', prompt: current.text,
      ...(rounds ? { previous: rounds.map(r => r.job), rounds } : fallback ? { previous: [fallback] } : {}) });
    if (result.refusal !== undefined) {
      const r = result.refusal;
      if (normal && r.kind === 'session_unavailable') {
        if (result.jobs.length || r.run !== run.id || r.token !== action.token || r.notStarted !== true
          || !rounds || rounds.length !== 1 || fallback || p.fallback) throw new Error('会话拒绝未证明原续接尚未启动，未回退。');
        const refused = await readAutopilot(run.id);
        await projectClaimLease(refused, refused.action!, 'refused', [], r);
        await updateAutopilot(run.id, saved => {
          if (saved.action?.token !== action.token || saved.action.planning?.stage !== 'starting'
            || saved.action.resume?.length !== 1 || saved.action.resume[0].job !== rounds![0].job || isEndedState(saved.state)) throw new Error('会话回退登记已变化。');
          saved.action.planning.stage = 'prepared'; saved.action.planning.fallback = rounds![0].job;
          saved.action.planning.sessionRefusal = {kind:'session_unavailable',job:rounds![0].job,notStarted:true}; delete saved.action.resume;
        });
        return 'waiting';
      }
      if (!backoffEnabled || result.jobs.length || r.run !== run.id || r.token !== action.token
        || r.kind !== 'rate_limited' || r.notStarted !== true) throw new Error('规划启动拒绝证据无效，未重派。');
      const refusedRun = await readAutopilot(run.id);
      await projectClaimLease(refusedRun, refusedRun.action!, 'refused', [], r);
      await updateAutopilot(run.id, saved => {
        if (saved.action?.token !== action.token || saved.action.planning?.stage !== 'starting' || isEndedState(saved.state)) throw new Error('规划退避令牌已变化。');
        if (saved.action.planning.retry) { advance(saved, { kind: 'owner', code: 'owner_requested', note: '离线规划启动再次限流，重试上限已到，未继续派发。' }); return; }
        saved.action.planning.retry = { count: 1, until: new Date((deps.now?.() ?? Date.now()) + 1000).toISOString() };
        saved.action.planning.stage = 'prepared';
        delete saved.action.resume;
      });
      if (p.retry) await recoverEndedProjectClaimLocked(await readAutopilot(run.id));
      return p.retry ? 'ended' : 'waiting';
    }
    jobs = result.jobs;
  }
  if (!jobs?.length || new Set(jobs).size !== jobs.length) throw new Error('规划启动证据缺失。');
  if (run.queue) await assertQueueActionJobs(run, action, jobs);
  for (const id of jobs) {
    const job = await readJob(id);
    if (job.autopilot?.run !== run.id || job.autopilot.token !== action.token || job.autopilotRole !== 'writer'
      || job.project !== run.project || job.repo !== run.repo) throw new Error('规划启动任务归属不符。');
    const stored = (await readAutopilot(run.id)).action, expected = stored?.resume;
    if (stored?.planning?.fallback) {
      const writer = await assertAutopilotWorktree(run, 'writer');
      if (!resumeEnabled || !fallbackEnabled || jobs.length !== 1
        || id === stored.planning.fallback || job.worktree !== writer.worktree || selectOf(job) !== run.who[0]) throw new Error('规划回退任务证据不符。');
    } else if (resumeEnabled && (!expected || expected.length !== 1 || jobs.length !== 1
      || expected[0].job !== id || job.resume?.round !== expected[0].round || !job.session)) throw new Error('原会话续跑轮次证据不符。');
  }
  const claimedRun = await readAutopilot(run.id);
  await projectClaimLease(claimedRun, claimedRun.action!, 'running', jobs);
  await updateAutopilot(run.id, r => {
    if (r.action?.token !== action.token || !r.action.planning || isEndedState(r.state)) throw new Error('规划启动登记已经失效。');
    r.action.jobs = jobs!; r.action.planning.stage = 'started';
    const attempt = r.attempts.find(a => a.token === action.token)!; attempt.jobs = jobs!;
  });
  const state = await inspectJobs(jobs);
  if (state === 'running') return 'waiting';
  if (run.queue && queueJobStillRunning(await readJob(jobs[0]))) return 'waiting';
  const cold = state === 'failed' ? (await Promise.all(jobs.map(readJob))).map(cursorTrialLostNote).find(Boolean) : undefined;
  let patch: string | undefined;
  if (!cold) {
    try { patch = await captureAutopilotPatch(await readAutopilot(run.id), 'writer'); } catch { /* 原成果保留，不能声称已核对 */ }
  }
  const usage = await depsOf(deps).usage(jobs).catch(() => undefined);
  const finished = await readAutopilot(run.id);
  const recover = recoveryEnabled && resumeEnabled && fallbackEnabled
    && state === 'failed' && patch === p.candidate && jobs.length === 1
    && canRetry(finished, action.node) && !dispatchBudget(finished)
    && (run.queue ? await canRetryQueueJob(finished, await readJob(jobs[0]), action) : await endedPlanningProcess(finished, jobs[0]));
  let restarted = false;
  await updateAutopilot(run.id, r => {
    if (isEndedState(r.state) || r.action?.token !== action.token || !r.action.planning) throw new Error('规划收尾令牌已经失效。');
    const attempt = r.attempts.find(a => a.token === action.token)!;
    attempt.jobs = jobs!; attempt.outcome = patch ? state === 'done' ? 'done' : 'failed' : 'blocked';
    if (patch) {
      attempt.patch = patch;
      r.flow!.candidate = { hash: patch, node: action.node, jobs: jobs! };
    }
    recordUsage(r, action, usage);
    const node = r.nodes.find(n => n.id === action.node)!;
    if (cold) {
      attempt.note = cold;
      node.state = 'failed';
      advance(r, { kind: 'blocked', note: cold });
      return;
    }
    if (recover && canRetry(r, action.node) && !dispatchBudget(r)) {
      const at = new Date().toISOString(), token = newToken();
      node.retries++; node.attempts++; node.state = 'running'; r.attemptCount++;
      r.action = { token, node: action.node, attempt: node.attempts, at, phase: 'execute', mode: 'continue', prompt: action.prompt,
        planning: { review: p.review, candidate: p.candidate, capsule: p.capsule, stage: 'prepared',
          restart: { job: jobs![0], until: new Date(Math.max(Date.parse(at), deps.now?.() ?? Date.now()) + 1000).toISOString() } } };
      r.attempts.push({ node: action.node, attempt: node.attempts, token, at }); delete r.flow!.candidate;
      restarted = true;
      return;
    }
    node.state = state === 'done' && patch ? 'running' : 'failed';
    if (normal && state === 'done' && patch) { delete r.action; r.state='reviewing'; return; }
    advance(r, { kind: 'owner', code: 'owner_requested', note: !patch
      ? '离线规划执行已结束，补丁快照无法核对；原任务和报告保留，未启动下一轮。'
      : state === 'done' ? '离线规划执行完成，成果快照与任务记录已保存，尚未接受；未启动下一轮。'
        : '离线规划执行失败，成果快照与任务记录已保存；未重派或启动下一轮。' });
  });
  if (cold) return 'ended';
  await projectClaimLease(run, { ...action, planning: { ...p, stage: 'started' } }, 'ended', jobs);
  return restarted || normal && state === 'done' && !!patch ? 'acted' : 'ended';
}
