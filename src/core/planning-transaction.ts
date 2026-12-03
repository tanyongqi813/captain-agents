import { createHash } from 'node:crypto';
import { lstat, readFile, mkdir, realpath, readdir } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { hasCode, matchesHeldLock, withLock, writeJson, writeAtomic } from './fsx.ts';
import type { AutopilotRun, AutopilotAction } from './autopilot.ts';
import { paths } from './paths.ts';

export type PlanningWrite = { rel: string; before: string | null; after: string };
export type PlanningGuard = { rel: string; text: string };
export type ProjectClaim = { kind?: 'split'; schema: 1; repo: string; registry: string; run: string; created: string; review: string; origin: string; taskId: string; attempt: string; capsule: string };
type ProjectLease = { action: string | null; at: number; until: number; state: 'reserved' | 'prepared' | 'starting' | 'running' | 'ended' | 'cancelled' | 'stopped'; jobs: string[] };
type Journal = { claim?: ProjectClaim; lease?: ProjectLease; schema: 1; id: string; digest: string; state: 'pending' | 'committed'; writes: PlanningWrite[]; guards?: PlanningGuard[] };
const splitContinuation = Symbol('validated split continuation');
const finalClaim = (state: ProjectLease['state']) => ['ended', 'cancelled', 'stopped'].includes(state);
const marker = (repo: string) => join(repo, 'docs', '.planning-transaction.json');
const failure = () => new Error('规划事务未完成、内容冲突或记录无效；保留现场，禁止派发。');
const digest = (writes: PlanningWrite[], guards?: PlanningGuard[], claim?: ProjectClaim) => createHash('sha256').update(JSON.stringify(claim ? { writes, ...(guards ? { guards } : {}), claim } : guards ? { writes, guards } : writes)).digest('hex');
const allowed = (p: string) => p === 'docs/TASK_LIST.md' || /^docs\/tasks\/TASK-\d{1,30}\.md$/.test(p)
  || /^docs\/(execution|reviews)\/TASK-\d{1,30}\/attempt-\d{2,4}\.md$/.test(p);
function validate(value: unknown): Journal {
  const j = value as Journal;
  if (!j || j.schema !== 1 || !/^[a-f0-9]{64}$/.test(j.id) || !['pending', 'committed'].includes(j.state)
    || !Array.isArray(j.writes) || !j.writes.length || j.writes.length > 20) throw failure();
  for (const w of j.writes) if (!w || typeof w.rel !== 'string' || !allowed(w.rel)
    || !(w.before === null || typeof w.before === 'string') || typeof w.after !== 'string'
    || Buffer.byteLength(w.after) > 524288 || w.before !== null && Buffer.byteLength(w.before) > 524288) throw failure();
  if (j.guards !== undefined && (!Array.isArray(j.guards) || !j.guards.length || j.guards.length > 64 || new Set(j.guards.map(g => g?.rel)).size !== j.guards.length || j.guards.some(g => !g
    || typeof g.rel !== 'string' || !allowed(g.rel)
    || typeof g.text !== 'string' || Buffer.byteLength(g.text) > 524288 || j.writes.some(w => w.rel === g.rel)))) throw failure();
  if (new Set(j.writes.map(w => w.rel)).size !== j.writes.length || j.digest !== digest(j.writes, j.guards, j.claim)
    || Buffer.byteLength(JSON.stringify({ ...j, state: 'committed' })) > 9 * 1024 * 1024) throw failure();
  if (j.claim !== undefined) {
    const c = j.claim, l = j.lease;
    if (!c || Object.keys(c).sort().join(',') !== (c.kind === 'split' ? 'attempt,capsule,created,kind,origin,registry,repo,review,run,schema,taskId' : 'attempt,capsule,created,origin,registry,repo,review,run,schema,taskId')
      || c.schema !== 1 || ![c.repo, c.run, c.review].every(v => typeof v === 'string' && v.length > 0 && v.length <= 4096 && !/[\u0000-\u001f]/.test(v))
      || !/^TASK-\d{1,30}$/.test(c.taskId) || !/^\d{2,4}$/.test(c.attempt)
      || ![c.registry,c.origin,c.capsule].every(v => typeof v === 'string' && /^[a-f0-9]{64}$/.test(v))
      || typeof c.created !== 'string' || !Number.isFinite(Date.parse(c.created))
      || !l || Object.keys(l).sort().join(',') !== 'action,at,jobs,state,until'
      || !(l.action === null || typeof l.action === 'string' && l.action.length > 0 && l.action.length <= 200)
      || !Number.isFinite(l.at) || l.at < 0 || !Number.isFinite(l.until) || l.until - l.at !== 30000
      || !['reserved','prepared','starting','running','ended','cancelled','stopped'].includes(l.state)
      || !Array.isArray(l.jobs) || l.jobs.length > 1 || l.jobs.some(v => typeof v !== 'string' || !/^[\p{L}\p{N}_-]+$/u.test(v))
      || l.state === 'reserved' && l.action !== null || l.action === null && !['reserved','cancelled'].includes(l.state)
      || ['running','stopped'].includes(l.state) && l.jobs.length !== 1 || l.state === 'cancelled' && l.jobs.length !== 0) throw failure();
    const target = j.writes.find(w => w.rel === `docs/execution/${c.taskId}/attempt-${c.attempt}.md`);
    if (!target || createHash('sha256').update(target.after.replace(/\r\n?/g, '\n')).digest('hex') !== c.capsule) throw failure();
  } else if (j.lease !== undefined) throw failure();
  return j;
}
async function safePath(repo: string, rel: string) {
  let path = repo;
  for (const part of rel.split('/')) {
    path = join(path, part);
    try { if ((await lstat(path)).isSymbolicLink()) throw failure(); }
    catch (e) { if (!hasCode(e, 'ENOENT')) throw e; }
  }
  return path;
}
async function current(repo: string, rel: string): Promise<string | null> {
  const file = await safePath(repo, rel);
  try {
    const s = await lstat(file);
    if (!s.isFile() || s.size > 524288) throw failure();
    return await readFile(file, 'utf8');
  } catch (e) { if (hasCode(e, 'ENOENT')) return null; throw e; }
}
async function journalText(repo: string): Promise<string | null> {
  const file = await safePath(repo, 'docs/.planning-transaction.json');
  try {
    const s = await lstat(file);
    if (!s.isFile() || s.size > 9 * 1024 * 1024) throw failure();
    return await readFile(file, 'utf8');
  } catch (e) { if (hasCode(e, 'ENOENT')) return null; throw e; }
}
async function parseJournal(repo: string) {
  const text = await journalText(repo);
  if (text === null) return null;
  try { return validate(JSON.parse(text)); } catch { throw failure(); }
}
async function history(repo: string): Promise<Map<string, Journal>> {
  const dir = await safePath(repo, 'docs/.planning-history');
  let names: string[];
  try { names = await readdir(dir); } catch (e) { if (hasCode(e, 'ENOENT')) return new Map(); throw e; }
  if (names.length > 64) throw failure();
  const result = new Map<string, Journal>();
  let bytes = 0;
  for (const name of names) {
    if (!/^[a-f0-9]{64}\.json$/.test(name)) throw failure();
    const file = await safePath(repo, `docs/.planning-history/${name}`), stat = await lstat(file);
    bytes += stat.size;
    if (!stat.isFile() || stat.size > 9 * 1024 * 1024 || bytes > 32 * 1024 * 1024) throw failure();
    let j: Journal;
    try { j = validate(JSON.parse(await readFile(file, 'utf8'))); } catch { throw failure(); }
    if (j.state !== 'committed' || name !== `${j.id}.json`) throw failure();
    result.set(j.id, j);
  }
  return result;
}
async function archive(repo: string, prior: Journal, receipts: Map<string, Journal>) {
  await checkGuards(repo, prior);
  for (const w of prior.writes) if (await current(repo, w.rel) !== w.after) throw failure();
  const found = receipts.get(prior.id);
  if (found) { if (found.digest !== prior.digest) throw failure(); return; }
  const text = JSON.stringify(prior);
  let total = 0;
  for (const id of receipts.keys()) total += (await lstat(await safePath(repo, `docs/.planning-history/${id}.json`))).size;
  if (receipts.size >= 64 || total + Buffer.byteLength(text) > 32 * 1024 * 1024) throw failure();
  const file = await safePath(repo, `docs/.planning-history/${prior.id}.json`);
  await mkdir(dirname(file), { recursive: true });
  await writeAtomic(file, text);
}
async function checkGuards(repo: string, j: Journal) {
  for (const g of j.guards ?? []) if (await current(repo, g.rel) !== g.text) throw failure();
}
// 前后同一提交版本才返回；中途意图出现、提交或被替换均拒绝，避免ABA窗口。
export async function planningSnapshot<T>(repo: string, read: () => Promise<T>): Promise<T> {
  const before = await journalText(repo);
  if (before !== null) {
    let j: Journal;
    try { j = validate(JSON.parse(before)); } catch { throw failure(); }
    if (j.state !== 'committed') throw failure();
  }
  const result = await read();
  if (await journalText(repo) !== before) throw failure();
  return result;
}
async function complete(repo: string, j: Journal, boundary?: (n: number) => Promise<void>) {
  await checkGuards(repo, j);
  // 所有目标先检查，冲突时一个也不覆盖；恢复只接受旧值或本事务新值。
  for (const w of j.writes) {
    const value = await current(repo, w.rel);
    if (value !== w.before && value !== w.after) throw failure();
  }
  for (const [i, w] of j.writes.entries()) {
    const file = await safePath(repo, w.rel);
    const value = await current(repo, w.rel);
    if (value !== w.before && value !== w.after) throw failure();
    await mkdir(dirname(file), { recursive: true });
    await writeAtomic(file, w.after);
    await boundary?.(i + 1);
  }
  for (const w of j.writes) if (await current(repo, w.rel) !== w.after) throw failure();
  await checkGuards(repo, j);
  await writeJson(marker(repo), { ...j, state: 'committed' });
  await boundary?.(j.writes.length + 1);
}
// 发布规划不启动选手。新事务可在项目锁内复核额外前置条件，原文比较与恢复仍由事务负责。
export async function commitPlanningFiles(repoInput: string, id: string, writes: PlanningWrite[], boundary?: (n: number) => Promise<void>, guards?: PlanningGuard[], claim?: ProjectClaim, continuation?: typeof splitContinuation, beforeNewWrite?: () => Promise<void>) {
  const repo = await realpath(repoInput);
  const at = Date.now();
  const j = validate(structuredClone({ schema: 1, id, state: 'pending', writes, digest: digest(writes, guards, claim), ...(guards ? { guards } : {}), ...(claim ? { claim, lease: { action: null, at, until: at + 30000, state: 'reserved', jobs: [] } } : {}) }));
  await safePath(repo, 'docs/.planning-transaction.json');
  return withLock(join(repo, 'docs'), async () => {
    const prior = await parseJournal(repo);
    if (prior?.id === id) {
      if (prior.digest !== j.digest) throw failure();
      await checkGuards(repo, prior);
      if (prior.state === 'pending') await complete(repo, prior, boundary);
      else for (const w of prior.writes) if (await current(repo, w.rel) !== w.after) throw failure();
      return;
    }
    if (prior?.state === 'pending') throw failure();
    if (prior?.claim && !finalClaim(prior.lease!.state)) {
      if (continuation !== splitContinuation || prior.claim.kind !== 'split' || JSON.stringify(prior.claim) !== JSON.stringify(claim)) throw failure();
      await assertSplitOwner(prior.claim);
    }
    const receipts = await history(repo), old = receipts.get(id);
    if (old) {
      if (!prior || old.digest !== j.digest) throw failure();
      return; // 历史结果不是当前制品的重写或启动授权。
    }
    await beforeNewWrite?.();
    for (const w of j.writes) if (await current(repo, w.rel) !== w.before) throw failure();
    await checkGuards(repo, j);
    if (prior) { await archive(repo, prior, receipts); await boundary?.(-1); }
    await writeJson(marker(repo), j);
    await boundary?.(0);
    await complete(repo, j, boundary);
  });
}
export async function recoverPlanningTransaction(repoInput: string) {
  const repo = await realpath(repoInput);
  await safePath(repo, 'docs/.planning-transaction.json');
  if (await journalText(repo) === null) return;
  await withLock(join(repo, 'docs'), async () => {
    const j = await parseJournal(repo);
    if (j?.state === 'pending') await complete(repo, j);
  });
}

// 绑定同一请求才允许接管；在同一锁内恢复并核对最终字节，不能先恢复别人的pending。
export async function replayPlanningFiles(repoInput: string, id: string): Promise<PlanningWrite[] | null> {
  if (!/^[a-f0-9]{64}$/.test(id)) throw failure();
  const repo = await realpath(repoInput);
  const first = await parseJournal(repo);
  if (first === null) return null;
  return withLock(join(repo, 'docs'), async () => {
    const j = await parseJournal(repo);
    if (!j) return null;
    if (j.id !== id) {
      if (j.state === 'pending') throw failure();
      const old = (await history(repo)).get(id);
      return old ? structuredClone(old.writes) : null;
    }
    if (j.state === 'pending') await complete(repo, j);
    await checkGuards(repo, j);
    for (const w of j.writes) if (await current(repo, w.rel) !== w.after) throw failure();
    return structuredClone(j.writes);
  });
}


export async function planningRegistryFingerprint(): Promise<string> {
  return createHash('sha256').update(await realpath(paths().home)).digest('hex');
}

export async function withQueuePlanningLock<T>(repoInput: string, use: (repo: string) => Promise<T>): Promise<T> {
  const repo = await realpath(repoInput);
  await safePath(repo, 'docs/.lock');
  return withLock(join(repo, 'docs'), () => use(repo));
}

export async function assertQueuePlanningLockHeld(repo: string): Promise<void> {
  const rel = 'docs/.lock/owner.json';
  const owner = await current(repo, rel);
  if (owner === null || !matchesHeldLock(join(repo, rel), owner)) throw new Error('当前调用未持有项目规划锁。');
}

// 只查占用，不恢复事务，也不按轮次领取的时限收回项目。
export async function assertQueuePlanningIdleLocked(repo: string): Promise<void> {
  await assertQueuePlanningLockHeld(repo);
  const j = await parseJournal(repo);
  if (j?.state === 'pending' || j?.lease && !finalClaim(j.lease.state)) throw failure();
}

export async function queueProjectClaimPath(repo: string, archiveKey?: string): Promise<string> {
  if (archiveKey === undefined) return safePath(repo, 'docs/.queue-project-claim.json');
  if (!/^[a-f0-9]{64}$/.test(archiveKey)) throw failure();
  return safePath(repo, `docs/.queue-project-claims/${archiveKey}.json`);
}

export async function queueDraftOwnerPath(repo: string): Promise<string> {
  return safePath(repo, 'docs/.queue-draft-owner.json');
}

// 只返回仍与平台已提交事务原文一致的文件。人工编辑过的文件留给原派发保护判断。
export async function verifiedQueuePlanningFiles(repo: string): Promise<string[]> {
  return planningSnapshot(repo, async () => {
    const latest = await parseJournal(repo);
    const ownerPath = 'docs/.lock/owner.json', owner = await current(repo, ownerPath);
    const lockFiles = owner !== null && matchesHeldLock(join(repo, ownerPath), owner) ? [ownerPath] : [];
    if (!latest) return lockFiles;
    const artifacts = new Map<string, string>();
    const receipts = await history(repo);
    for (const receipt of receipts.values()) {
      for (const write of receipt.writes) {
        if (await current(repo, write.rel) === write.after) artifacts.set(write.rel, write.after);
      }
    }
    for (const write of latest.writes) {
      if (await current(repo, write.rel) === write.after) artifacts.set(write.rel, write.after);
      else artifacts.delete(write.rel);
    }
    const files = [...lockFiles, ...artifacts.keys()];
    files.push('docs/.planning-transaction.json');
    for (const id of receipts.keys()) files.push(`docs/.planning-history/${id}.json`);
    return files;
  });
}

export async function queueReviewEvidence(repo: string): Promise<PlanningWrite[]> {
  return planningSnapshot(repo, async () => {
    const latest = await parseJournal(repo), journals = [...(await history(repo)).values()];
    if (latest) journals.push(latest);
    return journals.flatMap(journal => journal.writes.filter(write => write.rel.startsWith('docs/reviews/') && write.before === null));
  });
}

// 正常消费者共用；写操作调用方持有项目docs锁，read仅核对不创造权利。
// 同owner重接不等于跨run抢占，期限到期永不授予重新启动权。
export async function projectClaimLease(run: AutopilotRun, action: AutopilotAction,
  state: 'read' | 'prepared' | 'starting' | 'running' | 'ended' | 'refused', jobs: string[] = [], refusal?: { run: string; token: string; kind: 'rate_limited' | 'session_unavailable'; notStarted: true }): Promise<boolean> {
  const repo = await realpath(run.repo), j = await parseJournal(repo);
  if (!j) throw failure(); // 丢失项目事务不是旧版授权，也不能凭run重建。
  if (j.claim?.kind === 'split') throw failure();
  if (!j.claim) return false; // 历史无claim记录兼容，绝不隐式补授予项目权利。
  const c = j.claim, l = j.lease!, p = action.planning;
  if (j.state !== 'committed' || !p || c.repo !== repo || c.registry !== await planningRegistryFingerprint()
    || c.run !== run.id || c.created !== run.created || c.taskId !== run.taskId || c.review !== p.review || c.capsule !== p.capsule) throw failure();
  const decision = run.flow?.lead?.decisions.find(d => d.token === c.review);
  let bound = decision?.compilation?.source.capsule === c.origin && decision.compilation.capsules[0]?.fingerprint === c.capsule;
  if (!bound && state === 'read' && l.state === 'reserved' && ['stopped','needs_owner'].includes(run.state)
    && run.flow?.lead && run.flow.reviews.some(r=>r.token===c.review && r.jobs?.length)) {
    // 已发布但决定未保存时，只允许核对原review身份后取消，绝不产生新启动权。
    const { currentLeadCapsule } = await import('./lead-runtime.ts');
    bound = currentLeadCapsule(run.flow.lead).fingerprint === c.origin;
  }
  if (!bound) throw failure();
  for (const w of j.writes) if (await current(repo, w.rel) !== w.after) throw new Error('规划启动制品或指针已变化，未启动。');
  if (l.action !== null && l.action !== action.token) {
    const prior = run.attempts.find(a => a.token === l.action);
    if (l.state !== 'ended' || !prior?.outcome || JSON.stringify(prior.jobs ?? []) !== JSON.stringify(l.jobs)) throw failure();
  }
  if (['cancelled','stopped'].includes(l.state) && state !== 'read') throw failure();
  if (state === 'refused') {
    if (refusal?.run !== run.id || refusal.token !== action.token || !['rate_limited','session_unavailable'].includes(refusal.kind) || refusal.notStarted !== true
      || l.action !== action.token || l.state !== 'starting' || l.jobs.length || jobs.length) throw failure();
    j.lease = { ...l, state: 'prepared' }; validate(j); await writeJson(marker(repo), j); return true;
  }
  if (state === 'read') return true;
  const at = Date.now(); if (!Number.isFinite(at) || at < l.at) throw failure();
  if (l.action === action.token && l.state === 'ended') {
    if (state !== 'ended' || JSON.stringify(jobs) !== JSON.stringify(l.jobs)) throw failure();
    return true;
  }
  if (state === 'prepared' && action.planning?.stage !== 'prepared'
    || state === 'starting' && action.planning?.stage !== 'prepared'
    || state === 'running' && !['starting','started'].includes(action.planning?.stage ?? '')
    || state === 'ended' && !['starting','started'].includes(action.planning?.stage ?? '')
    || jobs.length > 1 || (state === 'running' || state === 'ended') && jobs.length !== 1) throw failure();
  if (l.action === action.token && ['starting','running'].includes(l.state) && ['prepared','starting'].includes(state)) {
    throw Object.assign(failure(), { code: 'PROJECT_CLAIM_START_UNKNOWN' });
  }
  if (state === 'running' || state === 'ended') {
    const { readJob } = await import('./job.ts');
    const { assertAutopilotWorktree } = await import('./autopilot-worktree.ts');
    const writer = await assertAutopilotWorktree(run, 'writer'), job = await readJob(jobs[0]);
    if (job.autopilot?.run !== run.id || job.autopilot.token !== action.token || job.autopilotRole !== 'writer'
      || job.repo !== run.repo || job.project !== run.project || job.worktree !== writer.worktree
      || `${job.who}:${job.effort}${job.fast ? ':fast' : ''}` !== run.who[0]) throw failure();
  }
  if (state === 'ended') {
    const { readAutopilot } = await import('./autopilot.ts'), { readJob } = await import('./job.ts');
    const { alive } = await import('./platform.ts');
    const saved = await readAutopilot(run.id), attempt = saved.attempts.find(a => a.token === action.token), job = await readJob(jobs[0]);
    if (saved.created !== run.created || saved.repo !== run.repo || saved.taskId !== run.taskId
      || !attempt?.outcome || JSON.stringify(attempt.jobs) !== JSON.stringify(jobs)
      || job.autopilot?.run !== run.id || job.autopilot.token !== action.token || job.autopilotRole !== 'writer'
      || job.repo !== run.repo || job.project !== run.project || !['done','failed','stopped'].includes(job.state) || !job.ended
      || alive(job.pid, job.pidSince) || alive(job.workerPid, job.workerSince) || alive(job.setupPid, job.setupSince)) return false;
  }

  j.lease = { action: action.token, at, until: at + 30000, state, jobs: [...jobs] };
  validate(j); await writeJson(marker(repo), j); return true;
}


// 正常终态读取补齐run先落盘/项目lease未落盘的窗口，不启动worker、不退款。
export async function recoverEndedProjectClaim(run: AutopilotRun): Promise<boolean> {
  const { isEndedState } = await import('./autopilot.ts');
  if (!isEndedState(run.state)) return false;
  const first = await parseJournal(await realpath(run.repo));
  if (!first?.claim || first.claim.run !== run.id || first.claim.created !== run.created || first.lease && finalClaim(first.lease.state)) return false;
  return withLock(join(run.repo, 'docs'), () => recoverEndedProjectClaimLocked(run));
}


// 内部消费者已持项目docs锁时调用，不重复取锁。
export async function recoverEndedProjectClaimLocked(run: AutopilotRun): Promise<boolean> {
  const { isEndedState } = await import('./autopilot.ts');
  if (!isEndedState(run.state)) return false;
    const repo = await realpath(run.repo), j = await parseJournal(repo);
    if (j?.claim?.kind === 'split') {
      const c=j.claim,{readAutopilot}=await import('./autopilot.ts'),current=await readAutopilot(run.id);
      if(!isEndedState(current.state))return false;
      if(c.run!==current.id||c.created!==current.created||c.repo!==await realpath(current.repo)||c.registry!==await planningRegistryFingerprint()
        ||!current.splitExecution||current.splitExecution.decision.token!==c.review||current.splitExecution.source!==c.capsule)throw failure();
      const {splitJobsTerminal}=await import('./split-execution.ts');if(!await splitJobsTerminal(current))return false;
      if(j.state==='pending')await complete(c.repo,j);
      const at=Date.now();j.lease={action:c.review,at,until:at+30000,state:'ended',jobs:[]};await writeJson(marker(c.repo),validate(j));return true;
    }
    if (!j?.claim || j.claim.run !== run.id || j.claim.created !== run.created || j.lease && finalClaim(j.lease.state)) return false;
    const { readAutopilot } = await import('./autopilot.ts');
    const currentRun = await readAutopilot(run.id);
    if (currentRun.created !== run.created || currentRun.repo !== run.repo || !isEndedState(currentRun.state)) return false;
    if (j.claim.repo !== repo || j.claim.registry !== await planningRegistryFingerprint()) throw failure();
    if (j.state === 'pending') { await complete(repo,j); j.state = 'committed'; }
    const lease = j.lease!, attempt = currentRun.attempts.find(a => a.token === lease.action);
    // stop/owner删除action，但项目lease仍保存启动阶段；只核真实登记，不造outcome或patch。
    if (await closeCancelledClaimLocked(currentRun, j)) return true;

    if (!attempt?.outcome || !attempt.patch || !attempt.jobs || attempt.jobs.length !== 1
      || JSON.stringify(attempt.jobs) !== JSON.stringify(lease.jobs)) return false;
    const { readJob } = await import('./job.ts'), { alive } = await import('./platform.ts');
    const job = await readJob(attempt.jobs[0]);
    if (job.autopilot?.run !== run.id || job.autopilot.token !== attempt.token || job.autopilotRole !== 'writer'
      || job.repo !== run.repo || job.project !== run.project || !['done','failed','stopped'].includes(job.state)
      || !job.ended || alive(job.pid, job.pidSince) || alive(job.workerPid, job.workerSince) || alive(job.setupPid, job.setupSince)) return false;
    const { readAutopilotPatch } = await import('./autopilot-worktree.ts');
    await readAutopilotPatch(run, attempt.patch);
    return projectClaimLease(run, { token: attempt.token, node: attempt.node, attempt: attempt.attempt, at: attempt.at,
      phase: 'execute', planning: { review: j.claim.review, candidate: attempt.patch, capsule: j.claim.capsule, stage: 'started' } }, 'ended', attempt.jobs);
}

// 调用方已持docs锁。两遍完整清单拒绝坏文件/链接/变化，不使用会跳过坏条目的listJobs。
async function closeCancelledClaimLocked(run: AutopilotRun, j: Journal): Promise<boolean> {
  const lease = j.lease!, c = j.claim!;
  if (!['stopped', 'needs_owner'].includes(run.state)) return false;
  const action: AutopilotAction = { token: lease.action ?? c.review, node: run.taskId, attempt: 1, at: run.ended!, phase: 'execute',
    planning: { review: c.review, candidate: c.origin, capsule: c.capsule, stage: 'prepared' } };
  await projectClaimLease(run, action, 'read');
  const { readJob } = await import('./job.ts'), { alive } = await import('./platform.ts');
  const inventory = async () => {
    const root = await lstat(paths().jobs); if (!root.isDirectory() || root.isSymbolicLink()) throw failure();
    const entries = (await readdir(paths().jobs, { withFileTypes: true })).filter(e=>!e.name.startsWith('.')).sort((a,b)=>a.name.localeCompare(b.name));
    if (entries.length > 10000) throw failure();
    const jobs = [];
    for (const entry of entries) {
      if (!entry.isDirectory() || entry.isSymbolicLink()) throw failure();
      const stat = await lstat(join(paths().jobs, entry.name, 'job.json'));
      if (!stat.isFile() || stat.isSymbolicLink() || stat.size > 1024*1024) throw failure();
      const job = await readJob(entry.name);
      if (job.id !== entry.name || typeof job.project !== 'string' || typeof job.repo !== 'string'
        || !['queued','running','done','failed','stopped','lost'].includes(job.state)) throw failure();
      if (job.autopilot?.run === run.id) jobs.push(job);
    }
    return { names: entries.map(e=>e.name), jobs };
  };
  let first, second;
  try { first = await inventory(); second = await inventory(); } catch { return false; }
  if (JSON.stringify(first) !== JSON.stringify(second)) return false;
  for (const job of second.jobs) {
    if (job.project !== run.project || job.repo !== run.repo || !['done','failed','stopped'].includes(job.state)
      || typeof job.ended !== 'string' || !Number.isFinite(Date.parse(job.ended))
      || [job.pid,job.workerPid,job.setupPid].some(pid=>pid !== undefined && (!Number.isInteger(pid) || pid <= 0))
      || alive(job.pid,job.pidSince) || alive(job.workerPid,job.workerSince) || alive(job.setupPid,job.setupSince)) return false;
  }
  const jobs = lease.action === null ? [] : second.jobs.filter(job=>job.autopilot?.token === lease.action);
  let state: 'cancelled' | 'stopped';
  if (['reserved','prepared'].includes(lease.state) && jobs.length === 0) state = 'cancelled';
  else if (run.state === 'stopped' && jobs.length === 1 && ['starting','running'].includes(lease.state)) {
    const job = jobs[0], { assertAutopilotWorktree } = await import('./autopilot-worktree.ts');
    const writer = await assertAutopilotWorktree(run,'writer');
    if (job.autopilotRole !== 'writer' || job.worktree !== writer.worktree
      || `${job.who}:${job.effort}${job.fast ? ':fast' : ''}` !== run.who[0]
      || lease.jobs.length && JSON.stringify(lease.jobs) !== JSON.stringify([job.id])) return false;
    state = 'stopped';
  } else return false; // starting无job仍未知，不能把缺证据当未启动。
  const at = Date.now(); if (at < lease.at) throw failure();
  j.lease = { ...lease, at, until: at+30000, state, jobs: jobs.map(job=>job.id) };
  validate(j); await writeJson(marker(run.repo),j); return true;
}


// 不向普通发布暴露继续凭据：只有本模块验证过的父协调运行可携带原集团持有权。
async function assertSplitOwner(c: ProjectClaim) {
  const { readAutopilot, isActiveState } = await import('./autopilot.ts');
  const { currentLeadCapsule } = await import('./lead-runtime.ts');
  const run = await readAutopilot(c.run);
  if (c.kind !== 'split' || !isActiveState(run.state) || run.created !== c.created || await realpath(run.repo) !== c.repo
    || c.registry !== await planningRegistryFingerprint() || run.taskId !== c.taskId || run.network || run.ro
    || !run.flow?.lead || currentLeadCapsule(run.flow.lead).fingerprint !== c.origin
    || run.action?.phase !== 'review' || run.action.token !== c.review) throw failure();
  return run;
}
export async function readSplitProjectClaim(runId: string) {
  const { readAutopilot } = await import('./autopilot.ts');
  const run = await readAutopilot(runId), repo = await realpath(run.repo), j = await parseJournal(repo);
  if (!j?.claim || j.claim.run !== runId || j.claim.kind !== 'split' || finalClaim(j.lease!.state)) throw failure();
  await assertSplitOwner(j.claim);
  return structuredClone(j.claim);
}
// 受控子Task领取：只改变这一个Task的状态、当前Capsule状态和台账；不创建run或调用选手。
export async function claimSplitChild(runId: string, childId: string) {
  const c = await readSplitProjectClaim(runId), repo = c.repo;
  const id = createHash('sha256').update(JSON.stringify(['split-child',c.run,c.created,c.review,childId])).digest('hex');
  const receipt = await replayPlanningFiles(repo,id);
  const { loadHandoffFiles, contractMetadata, capsuleFingerprint, sourceAnchors } = await import('./task-plan.ts');
  const files = await loadHandoffFiles(repo), parent = files.specs.find(s=>s.rel===`docs/tasks/${c.taskId}.md`);
  if (!parent) throw failure();
  const relation = JSON.parse(contractMetadata(parent.text).split_relation);
  if (!relation || relation.schema !== 1 || relation.parent !== c.taskId || relation.attempt !== c.attempt || relation.capsule !== c.capsule
    || !Array.isArray(relation.children) || !relation.children.some((x: {taskId:string})=>x.taskId===childId)) throw failure();
  const child = files.specs.find(s=>s.rel===`docs/tasks/${childId}.md`);
  if (!child) throw failure();
  const meta = contractMetadata(child.text), rel = `docs/execution/${childId}/attempt-${meta.current_attempt}.md`;
  const cap = files.capsules.find(s=>s.rel===rel), source = files.capsules.find(s=>s.rel===`docs/execution/${c.taskId}/attempt-${c.attempt}.md`);
  if (!cap || !source || capsuleFingerprint(source.text) !== c.capsule || contractMetadata(source.text).dispatch_state !== 'CLOSED'
    || meta.parent_task !== c.taskId || meta.parent_capsule !== c.capsule || meta.current_attempt !== '01') throw failure();
  if (receipt) {
    if (meta.status !== 'IN_PROGRESS' || contractMetadata(cap.text).dispatch_state !== 'CLAIMED' || !receipt.some(w=>w.rel===cap.rel&&w.after===cap.text)) throw failure();
    return {taskId:childId,attempt:meta.current_attempt,rel:cap.rel,text:cap.text,fingerprint:capsuleFingerprint(cap.text),anchors:sourceAnchors(cap.text)};
  }
  const node = relation.children.find((x:{taskId:string})=>x.taskId===childId);
  if (meta.status !== 'DRAFT' || contractMetadata(cap.text).dispatch_state !== 'READY' || !Array.isArray(node.dependsOn)) throw failure();
  const guards:PlanningGuard[]=[{rel:parent.rel,text:parent.text}];
  for (const sibling of relation.children) {
    const spec = files.specs.find(s=>s.rel===`docs/tasks/${sibling.taskId}.md`); if(!spec)throw failure();
    const m = contractMetadata(spec.text);
    if (sibling.taskId!==childId && ['IN_PROGRESS','CHANGES_REQUESTED'].includes(m.status)) throw failure();
    if (node.dependsOn.includes(sibling.taskId) && !['PASSED','PASSED_WITH_NOTES'].includes(m.status)) throw failure();
    if (sibling.taskId!==childId) guards.push({rel:spec.rel,text:spec.text});
  }
  const specAfter=child.text.replace(/^- status:.*$/m,'- status: `IN_PROGRESS`'), capAfter=cap.text.replace(/^- dispatch_state:.*$/m,'- dispatch_state: `CLAIMED`');
  if(specAfter===child.text||capAfter===cap.text)throw failure();
  let found=0;
  const listAfter=files.listText!.split('\n').map(line=>{
    if(!line.includes(`[${childId}](tasks/${childId}.md)`))return line;
    const cells=line.split('|');if(cells.length!==9)throw failure();found++;cells[3]=' IN_PROGRESS ';return cells.join('|');
  }).join('\n');if(found!==1)throw failure();
  await commitPlanningFiles(repo,id,[{rel:child.rel,before:child.text,after:specAfter},{rel:cap.rel,before:cap.text,after:capAfter},
    {rel:'docs/TASK_LIST.md',before:files.listText,after:listAfter},{rel:source.rel,before:source.text,after:source.text}],undefined,guards,c,splitContinuation);
  return {taskId:childId,attempt:meta.current_attempt,rel:cap.rel,text:capAfter,fingerprint:capsuleFingerprint(capAfter),anchors:sourceAnchors(capAfter)};
}

// 子Task成功必须来自正常集团消费者核验过的实际writer/reviewer/合并；失败只保留平台证据，不伪造新执行合同或PASSED。
export async function completeSplitChild(runId:string,childId:string,passed:boolean):Promise<string>{
  const claim=await readSplitProjectClaim(runId),{readAutopilot,autopilotDir,updateAutopilot}=await import('./autopilot.ts');
  const run=await readAutopilot(runId),child=run.splitExecution?.children.find(c=>c.taskId===childId);
  if(!child)throw failure();
  const {validateSplitChildTerminal}=await import('./split-execution.ts'),jobs=await validateSplitChildTerminal(run,child,passed);
  const {capsuleFingerprint,loadHandoffFiles,contractMetadata}=await import('./task-plan.ts');
  if(!passed){
    const proof=JSON.stringify({run:run.id,created:run.created,source:claim.capsule,child:childId,capsule:child.cap.fingerprint,failure:child.failure,
      jobs:jobs.map(j=>({id:j.id,token:j.autopilot!.token,state:j.state,ended:j.ended,...(j.usage?{usage:j.usage}:{})})),...(child.patch?{candidate:child.patch}:{})});
    const path=join(autopilotDir(runId),`split-${childId}-${child.cap.attempt}-failure.json`),old=await readFile(path,'utf8').catch(e=>{if(hasCode(e,'ENOENT'))return null;throw e;});
    if(old!==null&&old!==proof)throw failure();if(old===null)await writeAtomic(path,proof);
    await updateAutopilot(runId,r=>{const c=r.splitExecution!.children.find(x=>x.taskId===childId)!;c.state='failed';c.audit=capsuleFingerprint(proof);});
    return capsuleFingerprint(proof);
  }
  const id=capsuleFingerprint(JSON.stringify(['split-child-pass',run.id,run.created,claim.review,childId,child.cap.fingerprint,child.patch,jobs.map(j=>j.id)]));
  const receipt=await replayPlanningFiles(run.repo,id),reviewRel=`docs/reviews/${childId}/attempt-${child.cap.attempt}.md`;
  if(receipt){const record=receipt.find(w=>w.rel===reviewRel);if(!record)throw failure();return capsuleFingerprint(record.after);}
  const files=await loadHandoffFiles(run.repo),spec=files.specs.find(s=>s.rel===`docs/tasks/${childId}.md`),cap=files.capsules.find(s=>s.rel===child.cap.rel),parent=files.specs.find(s=>s.rel===`docs/tasks/${run.taskId}.md`);
  const source=files.capsules.find(s=>s.rel===`docs/execution/${run.taskId}/attempt-${claim.attempt}.md`);
  if(!spec||!cap||!parent||!source||contractMetadata(spec.text).status!=='IN_PROGRESS'||cap.text!==child.cap.text||files.reviews.some(r=>r.rel===reviewRel))throw failure();
  const specAfter=spec.text.replace(/^- status:.*$/m,'- status: `PASSED`'),capAfter=cap.text.replace(/^- dispatch_state:.*$/m,'- dispatch_state: `CLOSED`');
  const record=`# Review Record — ${childId} / attempt-${child.cap.attempt}\n- handoff_contract: \`1\`\n- task_id: \`${childId}\`\n- attempt: \`${child.cap.attempt}\`\n- capsule: \`${cap.rel}\`\n- reviewed_at: \`${jobs[1].ended!.slice(0,10)}\`\n- verdict: \`PASSED\`\n- reviewer_role: \`lead-ai\`\n\n## 审查范围\n当前子任务，父目标仍需独立汇合。\n## 验证证据\n- writer: ${jobs[0].id}\n- reviewer: ${jobs[1].id}\n- candidate: ${child.patch}\n- read-only accept and exact write-set merge → PASS\n## Findings\nnone\n## 架构与范围结论\n共享父预算与独立Task，未提交部署。\n## 优先级复核\n已复核，无调整。\n## 下一状态\n- task_status: \`PASSED\`\n- next_action: \`none\`\n- next_capsule: \`none\`\n- active_findings_for_next_attempt: \`none\`\n`;
  let count=0;const listAfter=files.listText!.split('\n').map(line=>{if(!line.includes(`[${childId}](tasks/${childId}.md)`))return line;const cells=line.split('|');if(cells.length!==9)throw failure();count++;cells[3]=' PASSED ';return cells.join('|');}).join('\n');if(count!==1)throw failure();
  const guards=[{rel:parent.rel,text:parent.text},...run.splitExecution!.children.filter(c=>c.taskId!==childId).map(c=>{const s=files.specs.find(s=>s.rel===`docs/tasks/${c.taskId}.md`);if(!s)throw failure();return{rel:s.rel,text:s.text};})];
  await commitPlanningFiles(run.repo,id,[{rel:spec.rel,before:spec.text,after:specAfter},{rel:cap.rel,before:cap.text,after:capAfter},{rel:'docs/TASK_LIST.md',before:files.listText,after:listAfter},
    {rel:reviewRel,before:null,after:record},{rel:source.rel,before:source.text,after:source.text}],undefined,guards,claim,splitContinuation);
  return capsuleFingerprint(record);
}

// 实际子correct的同owner事务，复用原编译器；可在事务边界注入中断以验证冷恢复，默认不注入。
export async function correctSplitChild(runId:string,childId:string,boundary?:(n:number)=>Promise<void>){
  const claim=await readSplitProjectClaim(runId),{readAutopilot}=await import('./autopilot.ts'),run=await readAutopilot(runId),child=run.splitExecution?.children.find(c=>c.taskId===childId);
  if(!child)throw failure();const {validateSplitCorrection}=await import('./split-execution.ts'),proof=await validateSplitCorrection(run,child);
  const {capsuleFingerprint,contractMetadata,loadHandoffFiles,sourceAnchors}=await import('./task-plan.ts');
  const nextAttempt=String(Number(child.cap.attempt)+1).padStart(2,'0');if(nextAttempt!=='02')throw failure();
  const nextRel=`docs/execution/${childId}/attempt-${nextAttempt}.md`,reviewRel=`docs/reviews/${childId}/attempt-${child.cap.attempt}.md`,specRel=`docs/tasks/${childId}.md`;
  const id=capsuleFingerprint(JSON.stringify(['split-child-correct',run.id,run.created,claim.review,childId,child.cap.fingerprint,child.patch,proof.reviewer.id,child.correction]));
  const receipt=await replayPlanningFiles(run.repo,id);
  if(receipt){
    const next=receipt.find(w=>w.rel===nextRel),spec=receipt.find(w=>w.rel===specRel),old=receipt.find(w=>w.rel===child.cap.rel),record=receipt.find(w=>w.rel===reviewRel);
    if(!next||!spec||!record||old?.before!==child.cap.text||contractMetadata(next.after).attempt!==nextAttempt||contractMetadata(next.after).dispatch_state!=='CLAIMED')throw failure();
    return{cap:{taskId:childId,attempt:nextAttempt,rel:nextRel,text:next.after,fingerprint:capsuleFingerprint(next.after),anchors:sourceAnchors(next.after)},spec:spec.after.replace(/^- status:.*$/m,'- status: `DRAFT`'),audit:capsuleFingerprint(record.after)};
  }
  const files=await loadHandoffFiles(run.repo),spec=files.specs.find(s=>s.rel===specRel),cap=files.capsules.find(s=>s.rel===child.cap.rel),parent=files.specs.find(s=>s.rel===`docs/tasks/${run.taskId}.md`),source=files.capsules.find(s=>s.rel===`docs/execution/${run.taskId}/attempt-${claim.attempt}.md`);
  if(!spec||!cap||!parent||!source||cap.text!==child.cap.text||contractMetadata(spec.text).status!=='IN_PROGRESS'||files.reviews.some(r=>r.rel===reviewRel)||files.capsules.some(c=>c.rel===nextRel)
    ||capsuleFingerprint(parent.text)!==run.splitExecution!.parentSpec)throw failure();
  const {compileSplitCorrection}=await import('./lead-capsule.ts'),fid=`F-${child.cap.attempt}`;
  const compiled=await compileSplitCorrection(runId,childId);
  if(compiled.action!=='correct'||compiled.capsules.length!==1||compiled.capsules[0].rel!==nextRel)throw failure();
  const next=compiled.capsules[0],nextText=next.text.replace(/^- dispatch_state:.*$/m,'- dispatch_state: `CLAIMED`');
  const specAfter=spec.text.replace(/^- current_attempt:.*$/m,`- current_attempt: \`${nextAttempt}\``),closed=cap.text.replace(/^- dispatch_state:.*$/m,'- dispatch_state: `CLOSED`');
  const record=`# Review Record — ${childId} / attempt-${child.cap.attempt}\n- handoff_contract: \`1\`\n- task_id: \`${childId}\`\n- attempt: \`${child.cap.attempt}\`\n- capsule: \`${cap.rel}\`\n- reviewed_at: \`${proof.reviewer.ended!.slice(0,10)}\`\n- verdict: \`CHANGES_REQUESTED\`\n- reviewer_role: \`lead-ai\`\n\n## 审查范围\n当前独立子任务；不覆盖兄弟成果。\n## 验证证据\n- writer: ${proof.writer.id}\n- reviewer: ${proof.reviewer.id}\n- candidate: ${child.patch}\n- actual bound correct report: ${child.correction}\n## Findings\n- ${fid} — unresolved; severity: blocking; 当前子独立复审要求修正；详细变更见下一Capsule。\n## 架构与范围结论\n共享预算不退款，旧副本与证据保留，下一轮仅本子精确写集。\n## 优先级复核\n已复核，无调整。\n## 下一状态\n- task_status: \`READY_FOR_CORRECTION\`\n- next_action: \`correction\`\n- next_capsule: \`${nextRel}\`\n- active_findings_for_next_attempt: \`${fid}\`\n`;
  let matched=0;const listAfter=files.listText!.split('\n').map(line=>{if(!line.includes(`[${childId}](tasks/${childId}.md)`))return line;const cells=line.split('|');if(cells.length!==9)throw failure();matched++;cells[7]=` attempt-${nextAttempt} `;return cells.join('|');}).join('\n');if(matched!==1)throw failure();
  const guards=[{rel:parent.rel,text:parent.text},...run.splitExecution!.children.filter(c=>c.taskId!==childId).map(c=>{const s=files.specs.find(s=>s.rel===`docs/tasks/${c.taskId}.md`);if(!s)throw failure();return{rel:s.rel,text:s.text};})];
  await commitPlanningFiles(run.repo,id,[{rel:spec.rel,before:spec.text,after:specAfter},{rel:cap.rel,before:cap.text,after:closed},{rel:nextRel,before:null,after:nextText},
    {rel:reviewRel,before:null,after:record},{rel:'docs/TASK_LIST.md',before:files.listText,after:listAfter},{rel:source.rel,before:source.text,after:source.text}],boundary,guards,claim,splitContinuation);
  return{cap:{taskId:childId,attempt:nextAttempt,rel:nextRel,text:nextText,fingerprint:capsuleFingerprint(nextText),anchors:sourceAnchors(nextText)},spec:specAfter.replace(/^- status:.*$/m,'- status: `DRAFT`'),audit:capsuleFingerprint(record)};
}
