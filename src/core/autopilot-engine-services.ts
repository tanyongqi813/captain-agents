import { mkdir, rm, lstat, readFile, realpath } from 'node:fs/promises';
import { join } from 'node:path';
import { alive } from './platform.ts';
import { matchesHeldLock, withLock, writeAtomic, hasCode } from './fsx.ts';
import { projectClaimLease } from './planning-transaction.ts';
import { rememberSession, resumeMember, wakeGate } from './wake.ts';
import { finish, leftBy, readJob, readCursorStallRecord, updateJob } from './job.ts';
import type { Job } from './job.ts';
import { paths, safeName } from './paths.ts';
import { stop } from './commands.ts';
import { killGroup } from './runner.ts';
import { planDispatch, preparePlanningSnapshot } from './plan-dispatch.ts';
import { loadHandoffFiles, contractMetadata, capsuleFingerprint, parseTaskList } from './task-plan.ts';
import { git } from './worktree.ts';
import { dispatch, dispatchClaimedQueueWriter } from './dispatch.ts';
import { checkQuota, ensureQuota } from './quota.ts';
import { readSettings } from './settings.ts';
import { selection } from './workers.ts';
import { readAutopilot } from './autopilot.ts';
import type { AutopilotRun } from './autopilot.ts';
import { continueBody, redactText } from './autopilot-diagnosis.ts';
import { startFlowWriter } from './autopilot-flow.ts';
import { currentLeadCapsule } from './lead-runtime.ts';
import { assertAutopilotWorktree, captureAutopilotPatch, readAutopilotPatch } from './autopilot-worktree.ts';
import type { StartIntent, AutopilotDeps } from './autopilot-engine-types.ts';
import { findInJobs, inspectJobs, usageOfJobs, changesIn, evidenceOf, diagnoseByJobs } from './autopilot-engine-evidence.ts';

// 任务记录里的选手还原成派活时的选择串，续接前的闸门拿它做和首次派活一样的检查。
export const selectOf = (job: Pick<Job, 'who' | 'effort' | 'fast'>) => `${job.who}:${job.effort}${job.fast ? ':fast' : ''}`;

// 已经叫醒的当场停掉：记停止记号、结束进程树、把记录写成"被停止"——的做法和 xagents stop 的直停路径一样，
// 只是不等看管进程（它可能刚被叫起来、还没装上信号处理，等也等不到，反而会把记录晾在"排队中"）。
async function abortStarted(ids: string[]) {
  for (const id of ids) {
    try {
      await updateJob(id, current => {
        if ((current.state !== 'queued' && current.state !== 'running') || readCursorStallRecord(current).stop) return;
        current.stopRequested = true;
        current.termination ??= 'manual';
        const until = leftBy(current);
        killGroup(current.setupPid, 'SIGKILL', current.setupSince, undefined, until);
        if (alive(current.pid, current.pidSince)) {
          try { process.kill(current.pid!, 'SIGTERM'); }
          catch (error) { if (!hasCode(error, 'ESRCH')) throw error; }
        }
        killGroup(current.workerPid, 'SIGKILL', current.workerSince, undefined, until);
        finish(current, 'stopped', '续接被拦下，平台当场停掉。');
      });
    } catch { /* 收尾不了就留给主人：记录里还留着停止记号，xagents stop 还能再收一次 */ }
  }
}

// 生产替身：规划派发会重新读规划、走策略/额度/隔离/并发校验，并把这一枪的令牌写进任务记录。
// 诊断说"补做"时改叫醒上一轮那件活：副本里有没被接受的改动，重派一件新的会把这些改动丢掉。
function structuredClaimedFallback(run: AutopilotRun, intent: StartIntent): boolean {
  const planning = run.action?.planning, refused = planning?.sessionRefusal;
  return intent.mode === 'retry' && !!run.flow?.lead && run.action?.token === intent.token && !!planning?.fallback
    && refused?.kind === 'session_unavailable' && refused.notStarted === true && refused.job === planning.fallback;
}

async function dispatchClaimedWriter(run: AutopilotRun, intent: StartIntent): Promise<{ jobs: string[] }> {
  const action = run.action!;
  if (!await projectClaimLease(run, action, 'read')) throw new Error('自动修正缺少项目领取，未启动。');
  const current = currentLeadCapsule(run.flow!.lead!);
  const files = await loadHandoffFiles(run.repo);
  const cap = files.capsules.find(item => item.rel === current.rel);
  const task = files.specs.find(item => item.rel === `docs/tasks/${run.taskId}.md`);
  const row = parseTaskList(files.listText ?? '').find(item => item.id === run.taskId);
  const taskMeta = task && contractMetadata(task.text);
  if (current.fingerprint !== action.planning!.capsule || !cap || capsuleFingerprint(cap.text) !== current.fingerprint
    || contractMetadata(cap.text).dispatch_state !== 'CLAIMED' || taskMeta?.status !== 'IN_PROGRESS' || row?.status !== 'IN_PROGRESS'
    || taskMeta?.current_attempt !== current.attempt) throw new Error('规划启动制品或指针已变化，未启动。');
  const capsule = { ...current, text: cap.text, fingerprint: capsuleFingerprint(cap.text), anchors: [...current.anchors] };
  const snapshot = await preparePlanningSnapshot(run.repo, run.base, capsule);
  const stateFiles = ['docs/.planning-transaction.json', 'docs/.lock/owner.json'];
  let stateEvidence: string | undefined;
  const verifiedPlanningState = async () => {
    const evidence: string[] = [];
    for (const rel of stateFiles) {
      const file = join(run.repo, rel), info = await lstat(file);
      if (!info.isFile() || info.isSymbolicLink() || info.size > 16 * 1024 * 1024
        || await realpath(file) !== file || (await git(run.repo, ['ls-files', '--', rel])).trim()) throw new Error('平台状态文件身份无效，未派发。');
      evidence.push(await readFile(file, 'utf8'));
    }
    if (!matchesHeldLock(join(run.repo, stateFiles[1]), evidence[1])) throw new Error('项目锁持有者不符，未派发。');
    const journal = JSON.parse(evidence[0]);
    if (journal.lease?.action !== action.token || journal.lease?.state !== 'starting'
      || !await projectClaimLease(run, action, 'read')) throw new Error('平台事务领取归属不符，未派发。');
    const candidate = action.planning!.candidate;
    await readAutopilotPatch(run, candidate);
    if (await captureAutopilotPatch(run, 'writer') !== candidate) throw new Error('纠偏候选补丁已变化，未派发。');
    const next = JSON.stringify(evidence);
    if (stateEvidence !== undefined && stateEvidence !== next) throw new Error('平台状态内容已变化，未派发。');
    stateEvidence = next;
    return stateFiles;
  };
  const dir = join(paths().cache, 'plan-prompts');
  await mkdir(dir, { recursive: true });
  const file = join(dir, `${safeName(run.taskId)}-${safeName(intent.token)}.md`);
  try {
    await writeAtomic(file, cap.text);
    // 已读到的运行登记里有队列领取才走队列专用入口；旧手动纠偏继续走原来的派发，锁、证据和脏文件检查仍在上面。
    const jobs = await (run.queue ? dispatchClaimedQueueWriter : dispatch)(file, {
      who: [...run.who], project: run.project, base: run.base, kind: '实现', title: `${run.taskId} 纠偏`,
      summary: '按已经发布的纠偏执行说明继续这一轮。', ro: run.ro, expectedNetwork: run.network,
      dirtyAllow: [capsule.rel], plan: { taskId: run.taskId, spec: run.spec },
      verifiedPlanningState,
      capsule: { rel: capsule.rel, fingerprint: capsule.fingerprint, anchors: capsule.anchors, snapshot },
      autopilot: { run: run.id, token: intent.token }, autopilotRole: 'writer',
    });
    return { jobs: jobs.map(job => job.id) };
  } finally { await rm(file, { force: true }); }
}

//
// 续接和群、小队走同一个共用入口：先过 wakeGate，过了才叫醒；并发额度和叫醒在同一把派活锁里，
// 中间不会被别的派活抢走名额（评审第 1 条）。
// 令牌在真正叫醒之后才写进任务记录：只预留、没叫醒时记录里还是上一轮的令牌，
// 崩溃恢复不会把旧一轮的结果认成新一轮（评审第 5 条）。
export const startByDispatch: NonNullable<AutopilotDeps['start']> = async intent => {
  const run = await readAutopilot(intent.run);
  if (intent.mode === 'continue') {
    if (run.flow) {
      const target = await assertAutopilotWorktree(run, 'writer');
      for (const id of intent.previous ?? []) {
        const job = await readJob(id);
        if (job.autopilot?.run !== run.id || job.autopilotRole !== 'writer' || job.worktree !== target.worktree) throw new Error('续接来源不是本台执行的写手副本。');
      }
    }
    const rounds = (intent.rounds ?? []).filter(item =>
      typeof item?.job === 'string' && item.job.length > 0 && Number.isInteger(item.round) && item.round >= 2);
    if (!rounds.length) throw new Error('上一轮没有可续接的任务记录，不能补做。请主人接手。');
    const body = continueBody({ taskId: intent.taskId, node: intent.node }, intent.prompt ?? '');
    return withLock(join(paths().cache, 'dispatch'), async () => {
      // 一、先把每一件活的闸门都过一遍：主人关掉的选手、额度触顶、项目归档、自检/登录不可用都在这里拦下，
      // 一件活都还没叫醒，不用回头收拾。
      const ready: { job: Job; round: number }[] = [];
      for (const item of rounds) {
        let job: Job;
        try { job = await readJob(item.job); }
        catch (error) {
          if (hasCode(error, 'ENOENT')) throw new Error(`找不到要续接的任务记录 ${item.job}，不能补做。请主人接手。`);
          throw error;
        }
        const blocked = await wakeGate(selection(selectOf(job)), job.project || intent.project);
        if (blocked) throw new Error(`续接被拦下：${blocked.note}`);
        ready.push({ job, round: item.round });
      }
      // 二、再一件件叫醒。并发名额可能刚被别的派活占走，所以每叫一件之前再确认一次；
      // 中途出了岔子（拦截、叫不醒），已经叫醒的当场停掉，绝不留下没人认领的活。
      const started: string[] = [];
      try {
        for (const item of ready) {
          const blocked = await wakeGate(selection(selectOf(item.job)), item.job.project || intent.project);
          if (blocked) throw new Error(`续接被拦下：${blocked.note}`);
          // 会话号从上一轮的日志里取回来（群和小队也是先 rememberSession 再续接）；取不到就明确报错，不猜。
          const saved = await rememberSession(item.job);
          if (!saved.session) {
            const live = await readJob(saved.id);
            const planning = run.action?.planning;
            // 队列纠偏只有在这一枪还没叫醒、原任务也没进入续接轮时，才交回“会话不可用且未启动”。
            // 旧的手动续接仍然直接报错，不从这里造新的启动权。
            if (run.queue && planning?.stage === 'starting' && run.action?.token === intent.token
              && !planning.fallback && !planning.sessionRefusal && started.length === 0
              && !['queued', 'running'].includes(live.state) && live.resume === undefined) {
              return { jobs: [], refusal: { run: intent.run, token: intent.token, kind: 'session_unavailable', notStarted: true } };
            }
            throw new Error(`没有从 ${saved.id} 的日志里找到会话号，没法续接上一轮。请查看 run.log 后决定。`);
          }
          await resumeMember(saved, item.round, body);
          started.push(saved.id);
          await updateJob(saved.id, current => { current.autopilot = { run: intent.run, token: intent.token }; });
        }
      } catch (error) {
        await abortStarted(started);
        throw error;
      }
      return { jobs: ready.map(item => item.job.id) };
    });
  }
  // 只有正常纠偏已经留下项目领取、回退来源和“会话不可续接且尚未启动”的证据时，才派一个新写手。
  // 普通初派、原会话续跑、未知启动状态都不走这里。
  if (structuredClaimedFallback(run, intent)) return dispatchClaimedWriter(run, intent);
  // 走到这里已经排除了 continue（上面整段处理完了），剩下的 flow 运行都交给副本写手。
  if (run.flow) return { jobs: await startFlowWriter(run, run.action!) };
  const jobs = await planDispatch({
    project: intent.project, taskId: intent.taskId, who: intent.who,
    ...(intent.ro ? { ro: true } : {}),
    ...(intent.prompt ? { extra: intent.prompt } : {}),
    autopilot: { run: intent.run, token: intent.token },
  });
  return { jobs: jobs.map(job => job.id) };
};

const stopByCommand: NonNullable<AutopilotDeps['stopJob']> = async job => { await stop(job, { automatic: true }); };

// 生产诊断：先自己查一次额度（拒绝时能给可区分的原因码，不用猜派活的报错文字），
// 再走现有派活入口（策略、额度、隔离、并发、登录检查都在里面），只读、题目就是诊断包。
const startDiagnosisByDispatch: NonNullable<AutopilotDeps['startDiagnosis']> = async intent => {
  try {
    const settings = await readSettings();
    checkQuota(await ensureQuota(), [selection(intent.who)], false, settings.limits.quotaStop);
  } catch (error) {
    return { refused: { kind: 'quota', note: redactText(error instanceof Error ? error.message : String(error), 200) } };
  }
  const dir = join(paths().cache, 'autopilot-diagnosis');
  await mkdir(dir, { recursive: true });
  const file = join(dir, `${safeName(intent.run)}-${safeName(intent.token)}.md`);
  try {
    await writeAtomic(file, intent.packet);
    const jobs = await dispatch(file, {
      who: [intent.who], project: intent.project, ro: true, kind: '审查',
      title: `诊断 ${intent.taskId} 第 ${intent.attempt} 次`,
      summary: '看一份无人看守的诊断包，按协议给出受控的恢复动作。',
      autopilot: { run: intent.run, token: intent.token },
    });
    return { jobs: jobs.map(job => job.id) };
  } catch (error) {
    return { refused: { kind: 'other', note: redactText(error instanceof Error ? error.message : String(error), 200) } };
  } finally {
    await rm(file, { force: true });
  }
};

export const depsOf = (deps: AutopilotDeps) => ({
  writerHandoffReady: true as const,
  ...(deps.flow?.correction && deps.start && deps.find ? { correctionReady: true as const } : {}),
  ...(deps.offlineWriterHandoff && deps.start && deps.find ? { offlineWriterHandoffReady: true as const } : {}),
  ...(deps.offlinePlanningStart && deps.offlinePlanningResume && deps.start && deps.find ? { offlinePlanningResumeReady: true as const } : {}),
  start: deps.start ?? startByDispatch,
  find: deps.find ?? findInJobs,
  inspect: deps.inspect ?? inspectJobs,
  usage: deps.usage ?? usageOfJobs,
  stopJob: deps.stopJob ?? stopByCommand,
  evidence: deps.evidence ?? evidenceOf,
  changes: deps.changes ?? changesIn,
  startDiagnosis: deps.startDiagnosis ?? startDiagnosisByDispatch,
  diagnose: deps.diagnose ?? diagnoseByJobs,
});
