// TASK-026：仅显式离线夹具周期。预留收据永远不是启动许可，不接真实派发。
import { createHash, randomUUID } from 'node:crypto';
import { lstat, mkdir, readdir, realpath } from 'node:fs/promises';
import { join } from 'node:path';
import { paths } from './paths.ts';
import { readJson, withLock, writeJson } from './fsx.ts';
import { readHandoffReport } from './task-plan.ts';
import type { OfflineQueueInput } from './task-plan.ts';
import { findProject } from './project.ts';
import { samePath } from './platform.ts';
import { assertOfflineQueueConsent } from './queue-consent.ts';
import type { QueueConsentRef } from './queue-consent.ts';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const HASH = /^[0-9a-f]{64}$/;
const hash = (value: unknown) => createHash('sha256').update(JSON.stringify(value)).digest('hex');
const validTime = (v: unknown): v is string => typeof v === 'string' && v.length <= 40 && Number.isFinite(Date.parse(v));
export type OfflineEpochRef = { id: string; fingerprint: string };
export type OfflineReservation = { request: string; binding: string; taskId: string; fingerprint: string; seconds: number;
  at: string; token: string; executable: false; runStage?: 'preparing' | 'bound'; run?: string; runBinding?: string; execution?: { token: string; at: string; starting: boolean };
  terminal?: { run: string; token: string; ownerEvent: string; evidence: string; halted: true; outcome: 'done' | 'failed' | 'blocked' } };
type Epoch = { schema: 1; mode: 'offline_fixture'; id: string; repo: string; input: OfflineQueueInput;
  fingerprint: string; lastAt: string; revokedAt?: string; consent?: QueueConsentRef; reservations: OfflineReservation[]; checksum: string };
const scope = (e: Omit<Epoch, 'checksum'>) => ({ id: e.id, repo: e.repo, input: e.input, ...(e.consent ? { consent: e.consent } : {}) });
async function consent(e: Epoch | Omit<Epoch, 'checksum'>, now: string) {
  if (e.consent) await assertOfflineQueueConsent({ mode: 'offline_fixture', ref: e.consent, project: e.input.project, repo: e.repo, grant: e.input.grant!, now });
}
const seal = (e: Omit<Epoch, 'checksum'>): Epoch => ({ ...e, checksum: hash(e) });
const rootPath = () => join(paths().home, 'offline-queue-epochs');
async function root() {
  const dir = rootPath(); await mkdir(dir, { recursive: true });
  const info = await lstat(dir); if (!info.isDirectory() || info.isSymbolicLink()) throw new Error('离线周期目录无效。');
  return dir;
}
function checked(value: unknown, id: string): Epoch {
  const e = value as Epoch;
  if (!e || typeof e !== 'object' || !UUID.test(id) || e.id !== id || e.schema !== 1 || e.mode !== 'offline_fixture'
    || typeof e.repo !== 'string' || !validTime(e.lastAt) || !e.input || e.input.mode !== 'offline_fixture'
    || !validTime(e.input.now) || !e.input.grant || e.input.used.attempts !== 0 || e.input.used.seconds !== 0 || e.input.activeTasks.length
    || !Number.isInteger(e.input.grant.attempts) || e.input.grant.attempts < 1 || e.input.grant.attempts > 100
    || !Number.isInteger(e.input.grant.minutes) || e.input.grant.minutes < 1 || e.input.grant.minutes > 1440
    || !Array.isArray(e.reservations) || e.reservations.length > 100 || !HASH.test(e.fingerprint)) throw new Error('离线周期账本无效。');
  const { checksum, ...body } = e;
  if (hash(body) !== checksum || hash(scope(body)) !== e.fingerprint || Date.parse(e.lastAt) < Date.parse(e.input.now)) throw new Error('离线周期校验失败。');
  if (e.revokedAt !== undefined && (!validTime(e.revokedAt) || Date.parse(e.revokedAt) < Date.parse(e.input.now)
    || Date.parse(e.revokedAt) > Date.parse(e.lastAt))) throw new Error('离线撤销记录无效。');
  if (e.consent !== undefined && (!e.consent || Object.keys(e.consent).length !== 2 || !UUID.test(e.consent.id) || !HASH.test(e.consent.fingerprint))) throw new Error('离线同意来源绑定无效。');
  const requests = new Set<string>();
  for (const r of e.reservations) {
    if (!r || !UUID.test(r.request) || !UUID.test(r.token) || requests.has(r.request) || !/^TASK-\d{1,6}$/.test(r.taskId)
      || !HASH.test(r.fingerprint) || !HASH.test(r.binding) || r.executable !== false || !validTime(r.at)
      || Date.parse(r.at) < Date.parse(e.input.now) || Date.parse(r.at) > Date.parse(e.lastAt)
      || !Number.isInteger(r.seconds) || r.seconds < 1 || r.seconds > 86400) throw new Error('离线预留无效。');
    if (r.runStage !== undefined && (!['preparing', 'bound'].includes(r.runStage) || !r.runBinding || !HASH.test(r.runBinding))
      || r.run !== undefined && (typeof r.run !== 'string' || !/^\d{4}-\d{4}-auto(?:-\d+)?$/.test(r.run) || r.runStage !== 'bound')
      || r.runStage === 'bound' && !r.run) throw new Error('离线运行绑定无效。');
    if (r.execution && (!UUID.test(r.execution.token) || !validTime(r.execution.at) || typeof r.execution.starting !== 'boolean' || r.runStage !== 'bound')) throw new Error('离线执行意图无效。');
    if (r.terminal && (r.runStage !== 'bound' || !r.execution?.starting || r.terminal.run !== r.run
      || r.terminal.token !== r.execution.token || !HASH.test(r.terminal.evidence) || r.terminal.halted !== true
      || typeof r.terminal.ownerEvent !== 'string' || !r.terminal.ownerEvent || !['done', 'failed', 'blocked'].includes(r.terminal.outcome))) throw new Error('离线终态审计无效。');
    requests.add(r.request);
  }
  if (e.reservations.length > e.input.grant.attempts || e.reservations.reduce((n, r) => n + r.seconds, 0) > e.input.grant.minutes * 60) throw new Error('离线预留超预算。');
  return e;
}
async function ledger(dir: string): Promise<Epoch[]> {
  const entries = (await readdir(dir, { withFileTypes: true })).filter(e => !e.name.startsWith('.'));
  if (entries.length > 64) throw new Error('离线周期数量到限。');
  const records: Epoch[] = [];
  for (const entry of entries.sort((a, b) => a.name.localeCompare(b.name))) {
    const id = entry.name.slice(0, -5), path = join(dir, entry.name), info = await lstat(path);
    if (!entry.name.endsWith('.json') || !UUID.test(id) || !info.isFile() || info.isSymbolicLink() || info.size > 256 * 1024) throw new Error('离线周期文件无效。');
    records.push(checked(await readJson(path), id));
  }
  return records;
}
function get(records: Epoch[], ref: OfflineEpochRef) {
  if (!ref || !UUID.test(ref.id) || !HASH.test(ref.fingerprint)) throw new Error('离线周期引用无效。');
  const e = records.find(r => r.id === ref.id);
  if (!e || e.fingerprint !== ref.fingerprint) throw new Error('离线周期来源不符。');
  return e;
}
async function save(dir: string, e: Omit<Epoch, 'checksum'>) {
  const record = seal(e); checked(record, e.id);
  if (Buffer.byteLength(JSON.stringify(record, null, 2) + '\n') > 256 * 1024) throw new Error('离线周期字节到限。');
  await writeJson(join(dir, `${e.id}.json`), record);
}
export async function createOfflineQueueEpoch(input: OfflineQueueInput, source?: QueueConsentRef): Promise<OfflineEpochRef> {
  const frozen = structuredClone(input), binding = source === undefined ? undefined : structuredClone(source);
  if (frozen?.mode !== 'offline_fixture' || frozen.used?.attempts !== 0 || frozen.used?.seconds !== 0 || frozen.activeTasks?.length !== 0) throw new Error('只接受空预算来源的显式离线夹具。');
  const dir = await root();
  return withLock(dir, async () => {
    const all = await ledger(dir);
    const project = await findProject(frozen.project), repo = await realpath(project.repo);
    if (binding !== undefined) {
      await assertOfflineQueueConsent({ mode: 'offline_fixture', ref: binding, project: frozen.project, repo, grant: frozen.grant!, now: frozen.now });
      const prior = all.filter(e => e.consent?.id === binding.id);
      if (prior.length > 1) throw new Error('离线同意周期归属不唯一。');
      if (prior.length) {
        if (prior[0].consent!.fingerprint !== binding.fingerprint || hash(prior[0].input) !== hash(frozen) || !samePath(prior[0].repo, repo)) throw new Error('同一离线同意已绑定其他周期范围。');
        return { id: prior[0].id, fingerprint: prior[0].fingerprint };
      }
    }
    if (all.length >= 64) throw new Error('离线周期数量到限，不删除历史。');
    const report = await readHandoffReport(repo, { offlineQueue: frozen });
    if (report.queuePreview?.reason !== 'candidate') throw new Error('离线周期缺少合法候选或范围。');
    const e: Omit<Epoch, 'checksum'> = { schema: 1, mode: 'offline_fixture', id: randomUUID(), repo,
      input: frozen, fingerprint: '', lastAt: frozen.now, reservations: [], ...(binding !== undefined ? { consent: binding } : {}) };
    e.fingerprint = hash(scope(e)); await save(dir, e);
    return { id: e.id, fingerprint: e.fingerprint };
  });
}
export async function readOfflineQueueEpoch(ref: OfflineEpochRef) {
  const frozen = structuredClone(ref), dir = await root();
  return withLock(dir, async () => structuredClone(get(await ledger(dir), frozen)));
}
export async function reserveOfflineQueue(input: { mode: 'offline_fixture'; epoch: OfflineEpochRef; request: string;
  taskId: string; fingerprint: string; seconds: number; now: string }): Promise<{ kind: 'reserved' | 'replay'; receipt: OfflineReservation }> {
  const frozen = structuredClone(input);
  if (frozen?.mode !== 'offline_fixture' || !UUID.test(frozen.request) || !/^TASK-\d{1,6}$/.test(frozen.taskId)
    || !HASH.test(frozen.fingerprint) || !validTime(frozen.now) || !Number.isInteger(frozen.seconds) || frozen.seconds < 1 || frozen.seconds > 86400) throw new Error('离线预留请求无效。');
  const dir = await root();
  return withLock(dir, async () => {
    const all = await ledger(dir), stored = get(all, frozen.epoch);
    const binding = hash({ taskId: frozen.taskId, fingerprint: frozen.fingerprint, seconds: frozen.seconds });
    const prior = stored.reservations.find(r => r.request === frozen.request);
    if (prior) {
      if (prior.binding !== binding) throw new Error('同一请求内容不同。');
      return { kind: 'replay', receipt: structuredClone(prior) }; // 只读历史，不产生新执行许可。
    }
    await consent(stored, frozen.now);
    if (stored.revokedAt) throw new Error('离线周期已撤销，未新增预留。');
    if (Date.parse(frozen.now) < Date.parse(stored.lastAt) || Date.parse(frozen.now) >= Date.parse(stored.input.grant!.expires)) throw new Error('离线周期时钟或期限无效。');
    if (stored.reservations.length >= stored.input.grant!.attempts
      || stored.reservations.reduce((n, r) => n + r.seconds, 0) + frozen.seconds > stored.input.grant!.minutes * 60) throw new Error('离线周期预算不足。');
    if (all.some(e => e.reservations.some(r => r.terminal?.halted))) throw new Error('离线终态已停派，等待负责人；未释放预扣。');
    if (all.some(e => e.reservations.length)) throw new Error('存在未终结离线预留，保守串行。');
    const project = await findProject(stored.input.project);
    if (!samePath(await realpath(project.repo), stored.repo)) throw new Error('项目仓库已变化。');
    const report = await readHandoffReport(stored.repo, { offlineQueue: { ...stored.input, now: frozen.now } });
    const candidate = report.queuePreview?.candidates.find(c => c.taskId === frozen.taskId && c.fingerprint === frozen.fingerprint);
    if (!candidate) throw new Error('当前候选来源或登记观察已变化。');
    const receipt: OfflineReservation = { request: frozen.request, binding, taskId: frozen.taskId, fingerprint: frozen.fingerprint,
      seconds: frozen.seconds, at: frozen.now, token: randomUUID(), executable: false };
    const { checksum: _checksum, ...e } = stored; e.lastAt = frozen.now; e.reservations.push(receipt);
    await save(dir, e); return { kind: 'reserved', receipt: structuredClone(receipt) };
  });
}

// 仅创建不可执行的离线登记；没有worker入口，未知准备事实不自动重派。
export async function bindOfflineQueueRun(input: { mode: 'offline_fixture'; epoch: OfflineEpochRef; request: string;
  writer: string; reviewer: string; now: string }, boundary?: (run: string) => Promise<void>) {
  const q = structuredClone(input);
  if (q?.mode !== 'offline_fixture' || !UUID.test(q.request) || !validTime(q.now)) throw new Error('离线绑定请求无效。');
  const dir = await root();
  return withLock(dir, async () => {
    const all = await ledger(dir), stored = get(all, q.epoch), r = stored.reservations.find(x => x.request === q.request);
    await consent(stored, q.now);
    if (stored.revokedAt) throw new Error('离线周期已撤销，未绑定运行。');
    if (!r || !stored.input.grant!.writers.includes(q.writer) || !stored.input.grant!.reviewers.includes(q.reviewer)) throw new Error('离线预留或角色范围不符。');
    const binding = hash([q.epoch, q.request, q.writer, q.reviewer]);
    if (r.runBinding && r.runBinding !== binding) throw new Error('离线运行角色绑定已变化。');
    const { createAutopilot, listAutopilots } = await import('./autopilot.ts');
    const listed = await listAutopilots(); if (listed.broken.length) throw new Error('运行登记损坏，不能绑定。');
    const found = listed.runs.filter(run => run.offlineQueue?.epoch === stored.id && run.offlineQueue.request === r.request);
    if (found.length > 1) throw new Error('离线运行归属不唯一。');
    if (found.length) {
      const run = found[0];
      if (!r.runBinding || run.project !== stored.input.project || !samePath(run.repo, stored.repo) || run.taskId !== r.taskId
        || run.offlineQueue!.source !== r.fingerprint || run.who.length !== 1 || run.who[0] !== q.writer || run.flow?.reviewer !== q.reviewer
        || r.run && r.run !== run.id) throw new Error('离线运行来源不符。');
      const { checksum: _checksum, ...e } = stored; r.run = run.id; r.runStage = 'bound'; await save(dir, e);
      return { kind: 'bound' as const, run: run.id, executable: false as const };
    }
    if (r.runStage || r.run) throw new Error('离线运行准备事实不明，未重复创建。');
    if (Date.parse(q.now) < Date.parse(stored.lastAt) || Date.parse(q.now) >= Date.parse(stored.input.grant!.expires)) throw new Error('离线周期时钟或期限无效。');
    const report = await readHandoffReport(stored.repo, { offlineQueue: { ...stored.input, now: q.now } });
    if (!report.queuePreview?.candidates.some(c => c.taskId === r.taskId && c.fingerprint === r.fingerprint)) throw new Error('离线运行候选来源或登记观察已变化。');
    const project = await findProject(stored.input.project);
    if (!samePath(await realpath(project.repo), stored.repo)) throw new Error('项目仓库已变化。');
    const { checksum: _checksum, ...e } = stored; r.runStage = 'preparing'; r.runBinding = binding; e.lastAt = q.now; await save(dir, e);
    const run = await createAutopilot({ project: stored.input.project, taskId: r.taskId, who: [q.writer], reviewer: q.reviewer,
      leadReview: true, expectedNetwork: false, offlineQueue: { mode: 'offline_fixture', epoch: stored.id, request: r.request, source: r.fingerprint } });
    await boundary?.(run.id);
    r.run = run.id; r.runStage = 'bound'; await save(dir, e);
    return { kind: 'bound' as const, run: run.id, executable: false as const };
  });
}

export async function offlineQueuePermit(run: import('./autopilot.ts').AutopilotRun, now: number, starting = false) {
  const dir = await root();
  return withLock(dir, async () => {
    const stored = (await ledger(dir)).find(e => e.id === run.offlineQueue?.epoch);
    const r = stored?.reservations.find(x => x.request === run.offlineQueue?.request);
    if (!stored || stored.revokedAt || !r || r.terminal || r.runStage !== 'bound' || r.run !== run.id || run.network || run.ro
      || stored.input.project !== run.project || !samePath(stored.repo, run.repo) || r.taskId !== run.taskId
      || r.fingerprint !== run.offlineQueue!.source || !stored.input.grant!.writers.includes(run.who[0])
      || !stored.input.grant!.reviewers.includes(run.flow?.reviewer ?? '') || !Number.isFinite(now)) throw new Error('离线执行归属无效。');
    await consent(stored, new Date(now).toISOString());
    if (now < Date.parse(stored.lastAt)) throw new Error('离线执行时钟回退。');
    const { readDispatchCapsule } = await import('./task-plan.ts');
    const { assertCapsuleInStart } = await import('./dispatch.ts');
    const capsule = await readDispatchCapsule(run.repo, run.taskId);
    if (capsule.fingerprint !== r.fingerprint) throw new Error('离线执行来源变化。');
    await assertCapsuleInStart(run.repo, run.base, capsule);
    const { observeQueueRegistry } = await import('./queue-observation.ts');
    if ((await observeQueueRegistry(run.project, run.id)).state !== 'idle') throw new Error('离线执行登记观察无法确认独占。');
    const { checksum: _checksum, ...e } = stored;
    if (!r.execution) r.execution = { token: randomUUID(), at: new Date(now).toISOString(), starting: false };
    const deadline = Math.min(Date.parse(stored.input.grant!.expires), Date.parse(r.execution.at) + r.seconds * 1000);
    if (starting && now < deadline) r.execution.starting = true;
    e.lastAt = new Date(now).toISOString(); await save(dir, e);
    return { ...r.execution, deadline, capsule };
  });
}

// 审计不是释放许可：即使done也仍待负责人，保留全部预扣及全局保守串行。
export async function finalizeOfflineQueueRun(input: { mode: 'offline_fixture'; run: string }) {
  const q = structuredClone(input);
  if (q?.mode !== 'offline_fixture' || typeof q.run !== 'string') throw new Error('离线终态请求无效。');
  const dir = await root();
  return withLock(dir, async () => {
    const { readAutopilot } = await import('./autopilot.ts');
    const { readJob } = await import('./job.ts');
    const { assertAutopilotWorktree, readAutopilotPatch } = await import('./autopilot-worktree.ts');
    const run = await readAutopilot(q.run), all = await ledger(dir);
    const stored = all.find(e => e.id === run.offlineQueue?.epoch);
    const r = stored?.reservations.find(x => x.request === run.offlineQueue?.request);
    const a = run.attempts.filter(a => a.token === r?.execution?.token);
    if (!stored || !r || r.runStage !== 'bound' || r.run !== run.id || !r.execution?.starting
      || run.network || run.ro || run.state !== 'needs_owner' || !run.ended || !run.ownerEvent || run.action
      || stored.input.project !== run.project || !samePath(stored.repo, run.repo) || r.taskId !== run.taskId
      || r.fingerprint !== run.offlineQueue!.source || run.flow?.lead?.origin.fingerprint !== r.fingerprint
      || run.who.length !== 1 || !stored.input.grant!.writers.includes(run.who[0])
      || !stored.input.grant!.reviewers.includes(run.flow?.reviewer ?? '') || a.length !== 1
      || r.runBinding !== hash([{ id: stored.id, fingerprint: stored.fingerprint }, r.request, run.who[0], run.flow?.reviewer])
      || !a[0].outcome || !a[0].usage || a[0].jobs?.length !== 1) throw new Error('离线终态证据不完整。');
    const project = await findProject(run.project);
    if (!samePath(await realpath(project.repo), stored.repo)) throw new Error('离线终态项目已变化。');
    const tree = await assertAutopilotWorktree(run, 'writer'), attempt = a[0];
    const job = await readJob(attempt.jobs![0]);
    if (!job || job.id !== attempt.jobs![0] || job.autopilot?.run !== run.id || job.autopilot.token !== r.execution.token
      || job.autopilotRole !== 'writer' || job.project !== run.project || job.repo !== run.repo || job.worktree !== tree.worktree
      || `${job.who}:${job.effort}${job.fast ? ':fast' : ''}` !== run.who[0] || job.network
      || !['done', 'failed', 'stopped'].includes(job.state) || !validTime(job.ended) || job.resume
      || !job.usage || !(['read', 'cached', 'out'] as const).every(k => Number.isFinite(job.usage![k]) && job.usage![k] >= 0 && job.usage![k] === attempt.usage![k])
      || (attempt.outcome === 'done' && job.state !== 'done')
      || (attempt.outcome !== 'blocked' && !attempt.patch)) throw new Error('离线终态任务归属或状态无效。');
    // 不重新capture来掩盖缺失/损坏的原快照。
    if (attempt.patch) await readAutopilotPatch(run, attempt.patch);
    const evidence = hash({ run, job });
    if (hash({ run: await readAutopilot(q.run), job: await readJob(job.id) }) !== evidence) throw new Error('离线终态证据读取中变化。');
    if (r.terminal) {
      if (r.terminal.evidence !== evidence) throw new Error('离线终态审计来源已变化。');
      return { kind: 'replay' as const, terminal: structuredClone(r.terminal) };
    }
    r.terminal = { run: run.id, token: r.execution.token, ownerEvent: run.ownerEvent, evidence, halted: true, outcome: attempt.outcome! };
    const { checksum: _checksum, ...e } = stored; await save(dir, e);
    return { kind: 'finalized' as const, terminal: structuredClone(r.terminal) };
  });
}

// 只能收窄既有显式离线范围。撤销不清账、不解除历史停派，也不操作进程。
export async function revokeOfflineQueueEpoch(input: { mode: 'offline_fixture'; epoch: OfflineEpochRef; now: string }) {
  const q = structuredClone(input);
  if (q?.mode !== 'offline_fixture' || !validTime(q.now)) throw new Error('离线撤销请求无效。');
  const dir = await root();
  return withLock(dir, async () => {
    const stored = get(await ledger(dir), q.epoch);
    if (stored.revokedAt) return { kind: 'replay' as const, revokedAt: stored.revokedAt };
    if (Date.parse(q.now) < Date.parse(stored.lastAt)) throw new Error('离线撤销时钟回退。');
    const { checksum: _checksum, ...e } = stored;
    e.revokedAt = q.now; e.lastAt = q.now; await save(dir, e);
    return { kind: 'revoked' as const, revokedAt: q.now };
  });
}
