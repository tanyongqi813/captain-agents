import { createHash, randomInt } from 'node:crypto';
import { lstat, mkdir, readFile, realpath, rm } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { aiAttempts, createAutopilot, dispatchBudget, isActiveState, listAutopilots, readAutopilot } from './autopilot.ts';
import type { AutopilotAction, AutopilotRun } from './autopilot.ts';
import { engineAlive, launchAutopilotEngine } from './autopilot-engine-process.ts';
import { patchHash, readAutopilotPatch } from './autopilot-worktree.ts';
import { compareAcceptedPatchContents, planAcceptedPatches, readAcceptedPatch } from './accepted-patch.ts';
import type { AcceptedPatchPlan } from './accepted-patch.ts';
import { assertCapsuleInStart } from './dispatch.ts';
import { hasCode, readJson, withLock, writeJson } from './fsx.ts';
import { stamp } from './ids.ts';
import { active, leftBy, listJobs, readJob } from './job.ts';
import type { Job } from './job.ts';
import { checkListed, listedProviders } from './listed.ts';
import { paths } from './paths.ts';
import { samePath, stillRunning } from './platform.ts';
import { assertQueuePlanningIdleLocked, commitPlanningFiles, planningRegistryFingerprint, queueDraftOwnerPath, queueReviewEvidence, replayPlanningFiles, verifiedQueuePlanningFiles } from './planning-transaction.ts';
import { assertProjectCorrectionPermission, findProject } from './project.ts';
import { uncommitted } from './project-check.ts';
import { claimQueueProject, readQueueProjectClaim, verifiedQueueClaimFiles, withQueueProjectClaim } from './queue-claim.ts';
import type { QueueProjectClaim } from './queue-claim.ts';
import { readQueueConsents, withQueueActivation } from './queue-consent.ts';
import type { QueueActivationBinding, QueueConsentRef } from './queue-consent.ts';
import { advanceQueueDraft, bindQueueCapsule, queueDraftUsage, readQueueCapsuleBinding, resumeQueueDraft } from './queue-planner.ts';
import { readNextQueuePlanningCandidate } from './queue-planning.ts';
import type { QueuePlanningResult } from './queue-planning.ts';
import { readSettings } from './settings.ts';
import { assembleHandoff, capsuleFingerprint, contractMetadata, loadHandoffFiles, strictCapsuleAllowlist } from './task-plan.ts';
import { redactText } from './autopilot-diagnosis.ts';
import { currentLeadCapsule, trustedLead } from './lead-runtime.ts';
import { selection } from './workers.ts';

export type QueueAuthorization = QueueConsentRef & { project: string };
type Ready = Extract<QueuePlanningResult, { kind: 'ready' }>;
export const queueDigest = (value: unknown) => createHash('sha256').update(JSON.stringify(value) ?? 'null').digest('hex');
const OBJECT = /^[a-f0-9]{40}(?:[a-f0-9]{24})?$/;
const PATCH_HASH = /^[a-f0-9]{64}$/;
type IncorporatedEntry = { digest: string; base: string };
type IncorporatedCredential = { schema: 1; project: string; entries: IncorporatedEntry[] };

function incorporatedFile(project: string) {
  return join(paths().home, 'queue-incorporated', `${createHash('sha256').update(project).digest('hex')}.json`);
}

function invalidIncorporated(): never {
  throw new Error('已纳入凭证无法核对，队列已停线。');
}

function parseIncorporated(raw: string, project: string): IncorporatedCredential {
  let value: unknown;
  try { value = JSON.parse(raw); } catch { invalidIncorporated(); }
  if (!value || typeof value !== 'object' || Array.isArray(value)) invalidIncorporated();
  const record = value as { schema?: unknown; project?: unknown; entries?: unknown };
  if (record.schema !== 1 || typeof record.project !== 'string' || !samePath(record.project, project) || !Array.isArray(record.entries)) {
    invalidIncorporated();
  }
  const entries: IncorporatedEntry[] = [];
  for (const entry of record.entries) {
    if (!entry || typeof entry !== 'object' || Array.isArray(entry)) invalidIncorporated();
    const item = entry as { digest?: unknown; base?: unknown };
    if (typeof item.digest !== 'string' || !PATCH_HASH.test(item.digest) || typeof item.base !== 'string' || !OBJECT.test(item.base)) {
      invalidIncorporated();
    }
    entries.push({ digest: item.digest, base: item.base });
  }
  if (new Set(entries.map(entry => entry.digest)).size !== entries.length) invalidIncorporated();
  return { schema: 1, project, entries };
}

async function incorporatedProject(repo: string) {
  const project = await realpath(repo);
  return { project, file: incorporatedFile(project) };
}

async function readIncorporated(repo: string): Promise<Set<string>> {
  const { project, file } = await incorporatedProject(repo);
  const raw = await readFile(file, 'utf8').catch(error => { if (hasCode(error, 'ENOENT')) return null; throw error; });
  if (raw === null) return new Set();
  return new Set(parseIncorporated(raw, project).entries.map(entry => entry.digest));
}

// 只在内容核对确认整份补丁已经进入授权起点后留下项目凭证。凭证写在登记目录，不改主人的工作区。
async function rememberIncorporated(repo: string, base: string, digests: readonly string[]) {
  if (!digests.length) return;
  if (!OBJECT.test(base) || digests.some(digest => !PATCH_HASH.test(digest))) throw new Error('授权起点或补丁摘要无效，未记录已纳入补丁。');
  const { project, file } = await incorporatedProject(repo);
  await mkdir(dirname(file), { recursive: true });
  await withLock(dirname(file), async () => {
    const raw = await readFile(file, 'utf8').catch(error => { if (hasCode(error, 'ENOENT')) return null; throw error; });
    const current = raw === null ? { schema: 1 as const, project, entries: [] } : parseIncorporated(raw, project);
    let changed = false;
    for (const digest of digests) {
      if (current.entries.some(entry => entry.digest === digest)) continue;
      current.entries.push({ digest, base });
      changed = true;
    }
    if (changed) await writeJson(file, current);
  });
}

async function carryPlan(repo: string, base: string, digests: readonly string[]) {
  const plan = await planAcceptedPatches(repo, base, digests);
  await rememberIncorporated(repo, base, plan.integrated);
  return plan;
}

function refuseWithdrawn(rows: { snapshot: { digest: string; taskId: string; inherited: readonly string[] }; valid: boolean }[], plan: AcceptedPatchPlan, known: Set<string>) {
  const withdrawn = new Set<string>();
  for (const row of rows) {
    const digest = row.snapshot.digest;
    // 验收记录失效仍停线。先前按内容确认已纳入、现在又能整份叠回去的，视为 Git 撤回，不再叠加。
    if (!row.valid || known.has(digest) && plan.pending.includes(digest)) withdrawn.add(digest);
  }
  if (!withdrawn.size) return;
  const redo: string[] = [];
  for (const row of rows) {
    const digest = row.snapshot.digest;
    if (!plan.pending.includes(digest) || plan.integrated.includes(digest)) continue;
    if (!row.snapshot.inherited.some(item => withdrawn.has(item))) continue;
    withdrawn.add(digest);
    redo.push(row.snapshot.taskId);
  }
  throw new Error(redo.length ? `已有验收被撤回，以下未提交的任务需重做：${redo.join('、')}。` : '已有验收被撤回，队列已停线。');
}

export async function acceptedFor(repo: string, base: string, taskId: string, checkCapacity: boolean) {
  const files = await loadHandoffFiles(repo), report = assembleHandoff(files);
  const tasks = new Map(report.tasks.map(task => [task.id, task]));
  const chain = new Set<string>();
  function visit(id: string) {
    for (const dep of tasks.get(id)?.dependencies ?? []) {
      const parent = tasks.get(dep.id);
      if (!parent || !dep.accepted.includes(parent.status)) throw new Error(`前置 ${dep.id} 的通过状态已变化，需重新核对。`);
      if (!chain.has(dep.id)) { chain.add(dep.id); visit(dep.id); }
    }
  }
  visit(taskId);
  const rows = [], currentReviews = new Map(files.reviews.map(file => [file.rel, file.text]));
  const evidence = (await queueReviewEvidence(repo)).map(write => ({ rel: write.rel, text: write.after }));
  for (const file of evidence) {
    const meta = contractMetadata(file.text), task = tasks.get(meta.task_id);
    if (!meta.accepted_patch && !meta.queue_accepted_at) continue;
    const snapshot = await readAcceptedPatch(repo, meta.accepted_patch ?? '');
    if (meta.task_id !== snapshot.taskId || meta.attempt !== snapshot.attempt
      || file.rel !== `docs/reviews/${snapshot.taskId}/attempt-${snapshot.attempt}.md`
      || !Number.isFinite(Date.parse(meta.queue_accepted_at))) throw new Error('验收记录与补丁快照不符。');
    const actual = contractMetadata(currentReviews.get(file.rel) ?? '');
    const valid = task?.currentAttempt === snapshot.attempt && ['PASSED', 'PASSED_WITH_NOTES'].includes(task.status)
      && actual.verdict === task.status && actual.accepted_patch === snapshot.digest
      && !report.diagnostics.some(d => d.severity === 'error' && d.taskId === task.id);
    rows.push({ snapshot, valid, at: meta.queue_accepted_at });
  }
  rows.sort((a, b) => a.at.localeCompare(b.at) || a.snapshot.taskId.localeCompare(b.snapshot.taskId));
  const known = await readIncorporated(repo);
  if (checkCapacity) {
    const whole = await carryPlan(repo, base, rows.map(row => row.snapshot.digest));
    refuseWithdrawn(rows, whole, known);
    if (whole.pending.length >= 3) throw new Error('等你提交（已叠满 3 件）');
  }
  const ordered = rows.filter(row => chain.has(row.snapshot.taskId) && row.valid).map(row => row.snapshot.digest);
  const plan = await carryPlan(repo, base, ordered);
  refuseWithdrawn(rows, plan, known);
  return plan;
}

export async function queueStartPatch(repo: string, base: string, taskId: string, text: string) {
  const binding = readQueueCapsuleBinding(text);
  const plan = await acceptedFor(repo, base, taskId, false);
  if (!binding || binding.base !== base || JSON.stringify(binding.acceptedPatches) !== JSON.stringify(plan.pending)) {
    throw new Error('胶囊绑定的 Git 起点或前置补丁已变化，原副本保留。');
  }
  return plan.patch;
}

export async function assertQueueWriteSet(run: AutopilotRun, patch: string) {
  const capsule = currentLeadCapsule(run.flow!.lead!);
  const allowed = strictCapsuleAllowlist(capsule.text);
  const changed = await compareAcceptedPatchContents(run.repo, run.base, await readAutopilotPatch(run, run.queue!.start), patch);
  if (!allowed || changed.some(path => !allowed.includes(path))) throw new Error('这次改动超出胶囊白名单，原副本保留。');
}

async function queueUsage(binding: QueueActivationBinding) {
  const { runs, broken } = await listAutopilots();
  if (broken.length) throw new Error('运行登记有损坏，未推进队列。');
  const jobs = await listJobs(false);
  const own = runs.filter(run => run.queue?.claim.authorizationId === binding.id
    && run.queue.claim.authorizationFingerprint === binding.fingerprint);
  const draft = await queueDraftUsage(binding, jobs);
  return { runs, jobs, own, draft, calls: own.reduce((total, run) => total + aiAttempts(run), draft.calls),
    seconds: own.reduce((total, run) => total + Math.max(run.elapsedSeconds,
      (Date.parse(run.ended ?? new Date().toISOString()) - Date.parse(run.created)) / 1000), draft.seconds) };
}

export async function queueMinutesLeft(run: AutopilotRun) {
  const { authorizationId: id, authorizationFingerprint: fingerprint, project } = run.queue!.claim;
  return withQueueActivation({ id, fingerprint, project }, async read => {
    const binding = await read();
    return binding.scope.minutes - (await queueUsage(binding)).seconds / 60;
  });
}

export async function assertQueueCapacity(binding: QueueActivationBinding, run?: AutopilotRun, reserveCalls = 0, draftJob?: string) {
  const { runs, jobs, own, draft, calls, seconds } = await queueUsage(binding);
  if (calls + reserveCalls > binding.scope.attempts || !run && draftJob === undefined && calls === binding.scope.attempts
    || seconds >= binding.scope.minutes * 60) throw new Error('这份队列授权的调用次数或时长已用完。');
  const running = runs.filter(r => isActiveState(r.state) && r.id !== run?.id);
  const working = jobs.filter(job => active(job) && job.id !== draftJob && (!run || job.autopilot?.run !== run.id));
  if (running.some(r => samePath(r.repo, binding.repo)) || working.some(job => samePath(job.repo, binding.repo))) throw new Error('项目已有运行或选手在工作。');
  const settings = await readSettings(), max = Math.min(settings.limits.maxRunning, Number(process.env.XAGENTS_MAX_RUNNING ?? settings.limits.maxRunning));
  if (!Number.isInteger(max) || max < 1) throw new Error('当前派活并发上限无效。');
  if (own.filter(r => isActiveState(r.state) && r.id !== run?.id).length
      + draft.activeJobs.filter(id => id !== draftJob).length >= binding.scope.concurrency
    || new Set([...running.map(r => r.id), ...working.map(job => job.autopilot?.run ?? job.id)]).size >= max) throw new Error('队列并发已到上限。');
}

export async function withQueueRun<T>(run: AutopilotRun, use: () => Promise<T>, action?: AutopilotAction): Promise<T> {
  const queue = run.queue;
  if (!queue) throw new Error('运行缺少队列领取。');
  return withQueueProjectClaim(queue.claim, async read => {
    const binding = await read(), fresh = await readAutopilot(run.id), lead = fresh.flow?.lead;
    if (fresh.queue?.claim.digest !== queue.claim.digest || !isActiveState(fresh.state)
      || !lead || !trustedLead(lead.authority) || !binding.scope.reviewers.includes(lead.authority)
      || fresh.who.some(who => !binding.scope.writers.includes(who)) || fresh.network !== binding.network
      || action && fresh.action?.token !== action.token) throw new Error('队列运行的持有人、选手或动作已变化。');
    await assertQueueCapacity(binding, fresh, !fresh.action && !['verifying', 'recovering'].includes(fresh.state) ? 1 : 0);
    if (action?.planning) {
      if (dispatchBudget(fresh) || aiAttempts(fresh) > fresh.policy.attempts) throw new Error('本次运行的调用预算已用完。');
      await assertProjectCorrectionPermission(fresh.project, fresh.repo);
    }
    if (lead.origin.fingerprint === currentLeadCapsule(lead).fingerprint) {
      const spec = (await loadHandoffFiles(fresh.repo)).specs.find(file => file.rel === fresh.spec);
      if (!spec || capsuleFingerprint(spec.text) !== queue.specFingerprint) throw new Error('领取后的任务说明已变化。');
    }
    await assertCapsuleInStart(fresh.repo, fresh.base, { ...lead.origin, snapshot: queue.snapshot });
    const patch = await queueStartPatch(fresh.repo, fresh.base, fresh.taskId, lead.origin.text);
    if (patchHash(patch) !== queue.start) throw new Error('运行登记与重建的前置补丁不一致。');
    return use();
  });
}

export async function assertQueueActionJobs(run: AutopilotRun, action: AutopilotAction, ids: string[]) {
  if (ids.length !== 1) throw new Error('队列动作没有唯一任务证据。');
  const job = await readJob(ids[0]);
  const role = action.phase === 'review' ? 'reviewer' : 'writer';
  const who = selection(role === 'reviewer' ? run.flow!.reviewer : run.who[0]);
  const { assertAutopilotWorktree } = await import('./autopilot-worktree.ts');
  const target = await assertAutopilotWorktree(run, role);
  if (job.id !== ids[0] || job.autopilot?.run !== run.id || job.autopilot.token !== action.token
    || job.autopilotRole !== role || job.project !== run.project || !samePath(job.repo, run.repo) || job.base !== run.base
    || !samePath(job.worktree, target.worktree) || job.branch !== target.branch || !!job.network !== run.network
    || job.mode !== (role === 'writer' ? 'workspace-write' : 'read-only')
    || job.who !== who.who || job.effort !== who.effort || !!job.fast !== !!who.fast) throw new Error('队列动作和任务证据不符。');
}

export async function canRetryQueueJob(run: AutopilotRun, job: Job, action = run.action!) {
  if (run.network || job.network || job.state !== 'failed' || job.termination && job.termination !== 'process_error'
    || job.stopRequested || !job.started || !job.ended || !Number.isInteger(job.exit) || job.exit === 0
    || !Number.isInteger(job.pid) || job.pid! <= 0 || queueJobStillRunning(job)) return false;
  await assertQueueActionJobs(run, action, [job.id]);
  return true;
}

export async function assertQueueCorrectionSource(run: AutopilotRun, action: AutopilotAction, id: string) {
  const prior = run.attempts.filter(a => a.node === action.node && a.attempt < action.attempt).at(-1);
  const job = await readJob(id);
  if (prior?.jobs?.length !== 1 || prior.jobs[0] !== id || prior.patch !== action.planning?.candidate
    || !job.started || !job.ended || !Number.isInteger(job.pid) || job.pid! <= 0 || job.stopRequested
    || queueJobStillRunning(job) || (job.state === 'done'
      ? prior.outcome !== 'done' || job.exit !== 0 || !!job.termination
      : prior.outcome !== 'failed' || !await canRetryQueueJob(run, job, { ...action, token: prior.token }))) {
    throw new Error('原写手退出证据或候选来源不符，未续跑。');
  }
  await assertQueueActionJobs(run, { ...action, token: prior.token }, [id]);
  return job;
}

export function queueJobStillRunning(job: Job) {
  const end = leftBy(job);
  return stillRunning(job.pid, job.pidSince, end) || stillRunning(job.workerPid, job.workerSince, end)
    || stillRunning(job.setupPid, job.setupSince, end);
}

export async function queuePlanningArtifacts(repo: string) {
  return [...await verifiedQueuePlanningFiles(repo), ...await verifiedQueueClaimFiles(repo)];
}

async function bindReady(authorization: QueueAuthorization, before: Ready): Promise<Ready> {
  return withQueueActivation(authorization, async read => {
    const binding = await read(), { repo, base } = binding;
    const plan = await acceptedFor(repo, base, before.taskId, true);
    const fields = readQueueCapsuleBinding(before.capsule.text);
    if (fields) {
      await queueStartPatch(repo, base, before.taskId, before.capsule.text);
      return before;
    }
    const after = bindQueueCapsule(before.capsule.text, base, plan.pending, true);
    const writes = [{ rel: before.capsule.rel, before: before.capsule.text, after }];
    const id = queueDigest(['bind-ready', authorization, base, writes]);
    await commitPlanningFiles(repo, id, writes, undefined, undefined, undefined, undefined, async () => {
      await assertQueuePlanningIdleLocked(repo);
      if (await readQueueProjectClaim(repo)) throw new Error('项目已被其他队列运行领取。');
      if (await lstat(await queueDraftOwnerPath(repo)).then(() => true, error => { if (hasCode(error, 'ENOENT')) return false; throw error; })) {
        throw new Error('项目首轮草稿规划还没有收尾。');
      }
      const current = await readNextQueuePlanningCandidate(repo, base, binding.allowDraft);
      if (JSON.stringify(current) !== JSON.stringify(before)) throw new Error('队列首位或胶囊已变化。');
      const trusted = new Set(await queuePlanningArtifacts(repo));
      const project = await findProject(binding.project);
      if ((await uncommitted(project)).some(path => !trusted.has(path.replaceAll('\\', '/')))) {
        throw new Error('主工作区有未提交的人工改动，未发布队列绑定。');
      }
      await read();
      await writeJson(readyBindingFile(authorization), id);
    });
    const current = await readNextQueuePlanningCandidate(repo, base, binding.allowDraft);
    if (current.outcome !== 'selected' || current.kind !== 'ready' || current.capsule.text !== after) throw new Error('绑定后胶囊已不在首位可派发名单。');
    await rm(readyBindingFile(authorization));
    return current;
  });
}

type QueueStatus = { project: string; detail: string; run?: string };
type QueueRuntimeDeps = { launch?: (id: string) => Promise<boolean> };
const readyBindingFile = (auth: QueueAuthorization) => join(paths().home, `queue-binding-${queueDigest(auth)}.json`);
const statusFile = () => join(paths().home, 'queue-status.json');

export async function readQueueStatus(): Promise<QueueStatus[]> {
  return readJson<QueueStatus[]>(statusFile()).catch(error => { if (hasCode(error, 'ENOENT')) return []; throw error; });
}

async function resumeClaim(claim: QueueProjectClaim, binding: QueueActivationBinding, deps: QueueRuntimeDeps) {
  if (claim.registry !== await planningRegistryFingerprint()) throw new Error('项目已由另一登记库领取。');
  if (claim.authorizationId !== binding.id || claim.authorizationFingerprint !== binding.fingerprint) throw new Error('已有队列领取使用另一份授权。');
  const { runs, broken } = await listAutopilots();
  if (broken.length && broken.some(id => id !== claim.runId)) throw new Error('运行登记有损坏。');
  const known = runs.find(run => run.id === claim.runId);
  if (known && known.queue?.claim.digest !== claim.digest) throw new Error('已有运行与队列领取不符。');
  if (known?.state === 'completed') {
    await (await import('./queue-acceptance.ts')).closeQueueAcceptance(known);
    return { project: claim.project, detail: '已通过验收', run: known.id };
  }
  if (known && !isActiveState(known.state)) return { project: claim.project, detail: known.reason ?? '队列已停下', run: known.id };
  const reviewer = binding.scope.reviewers.find(trustedLead);
  if (!reviewer) throw new Error('桌面授权缺少受信的只读负责人。');
  const run = known ?? await createAutopilot({
    project: claim.project, taskId: claim.taskId, who: [binding.scope.writers[0]], reviewer,
    expectedNetwork: binding.network, leadReview: true, policy: 'standard',
    ...(!binding.network && binding.scope.writers.length > 1 ? { fallbackWriters: binding.scope.writers.slice(1) } : {}),
  }, new Date(), claim);
  if (!engineAlive(run)) await withQueueRun(run, async () => { await (deps.launch ?? launchAutopilotEngine)(run.id); });
  return { project: claim.project, detail: '已登记队列运行', run: run.id };
}

async function scanProject(authorization: QueueAuthorization, deps: QueueRuntimeDeps): Promise<QueueStatus> {
  const binding = await withQueueActivation(authorization, read => read());
  const claim = await readQueueProjectClaim(binding.repo);
  if (claim) return resumeClaim(claim, binding, deps);
  const draftStatus = await resumeQueueDraft(binding);
  if (draftStatus) return { project: binding.project, detail: draftStatus };
  await withQueueActivation(authorization, async read => {
    const current = await read();
    const file = readyBindingFile(authorization);
    const id = await readJson<string>(file).catch(error => { if (hasCode(error, 'ENOENT')) return null; throw error; });
    if (id !== null) {
      await replayPlanningFiles(current.repo, id);
      await rm(file);
    }
  });
  await assertQueueCapacity(binding);
  const next = await readNextQueuePlanningCandidate(binding.repo, binding.base, binding.allowDraft);
  if (next.outcome === 'blocked') {
    if (next.taskId === null && next.reason === '没有前置已经通过的下一项。') await acceptedFor(binding.repo, binding.base, '', true);
    return { project: binding.project, detail: next.reason };
  }
  if (next.kind === 'draft') return { project: binding.project, detail: await advanceQueueDraft(binding, next.taskId) };
  const reviewer = binding.scope.reviewers.find(trustedLead);
  if (!reviewer) throw new Error('桌面授权缺少受信的只读负责人。');
  checkListed(await listedProviders(), [selection(binding.scope.writers[0]), selection(reviewer)]);
  const ready = await bindReady(authorization, next);
  const owned = await claimQueueProject({ authorization, taskId: ready.taskId,
    attempt: ready.capsule.attempt, capsuleFingerprint: ready.capsule.fingerprint,
    runId: `${stamp()}-auto-${randomInt(1, 2 ** 47 - 1)}` });
  return resumeClaim(owned, binding, deps);
}

export async function scanQueue(deps: QueueRuntimeDeps = {}): Promise<QueueStatus[]> {
  return withLock(join(paths().home, '.queue-scan'), async () => {
    const statuses: QueueStatus[] = [], seen: string[] = [];
    const { records } = await readQueueConsents();
    // 先处理本库已完成的运行。只读旧授权即可收尾，即使原授权已经撤销。
    const { runs } = await listAutopilots();
    for (const run of runs.filter(run => run.queue && run.state === 'completed')) {
      try {
        const claim = await readQueueProjectClaim(run.repo);
        if (claim?.digest !== run.queue!.claim.digest || claim.registry !== await planningRegistryFingerprint()) continue;
        await (await import('./queue-acceptance.ts')).closeQueueAcceptance(run);
      } catch (error) { statuses.push({ project: run.project, run: run.id, detail: redactText((error as Error).message, 300) }); }
    }
    for (const record of [...records].reverse()) {
      if (!record.activation || record.revokedAt || record.pausedAt || Date.parse(record.scope.expires) <= Date.now()) continue;
      for (const item of record.repos) {
        if (seen.some(repo => samePath(repo, item.repo))) continue;
        seen.push(item.repo);
        const project = item.project;
        try { statuses.push(await scanProject({ project, id: record.id, fingerprint: record.fingerprint }, deps)); }
        catch (error) { statuses.push({ project, detail: redactText(error instanceof Error ? error.message : String(error), 300) }); }
      }
    }
    if (JSON.stringify(statuses) !== JSON.stringify(await readQueueStatus())) await writeJson(statusFile(), statuses);
    return statuses;
  });
}
