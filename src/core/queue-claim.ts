import { AsyncLocalStorage } from 'node:async_hooks';
import { createHash } from 'node:crypto';
import { lstat, mkdir, readdir, realpath, rename } from 'node:fs/promises';
import { dirname, isAbsolute, join } from 'node:path';
import { autopilotDir } from './autopilot-paths.ts';
import { hasCode, readJson, retryBusy, writeJson } from './fsx.ts';
import { samePath } from './platform.ts';
import {
  assertQueuePlanningIdleLocked, assertQueuePlanningLockHeld, planningRegistryFingerprint,
  queueDraftOwnerPath, queueProjectClaimPath, withQueuePlanningLock,
} from './planning-transaction.ts';
import { withQueueActivation } from './queue-consent.ts';
import type { QueueActivationBinding, QueueConsentRef } from './queue-consent.ts';
import { readNextQueuePlanningCandidate } from './queue-planning.ts';

export type QueueProjectClaimRequest = {
  authorization: QueueConsentRef & { project: string };
  taskId: string;
  attempt: string;
  capsuleFingerprint: string;
  runId: string;
};

export type QueueProjectClaim = Readonly<{
  schema: 1;
  repo: string;
  project: string;
  authorizationId: string;
  authorizationFingerprint: string;
  branch: string;
  base: string;
  taskId: string;
  attempt: string;
  capsuleFingerprint: string;
  registry: string;
  runId: string;
  digest: string;
}>;

// 由上层在登记库内核对落盘的运行终态与已关闭规划后写入。
export type QueueProjectTerminalReceipt = {
  schema: 1;
  claimDigest: string;
  runEndedAt: string;
  planningClosure: string;
};

const hash = (value: unknown) => createHash('sha256').update(JSON.stringify(value)).digest('hex');
const claimDigest = (body: Omit<QueueProjectClaim, 'digest'>) => hash(Object.keys(body).sort().map(key => [key, body[key as keyof typeof body]]));
const hex = (v: unknown): v is string => typeof v === 'string' && /^[a-f0-9]{64}$/.test(v);
const text = (v: unknown, max: number): v is string => typeof v === 'string' && v.length > 0 && v.length <= max && !/[\u0000-\u001f\u007f]/u.test(v);
const validIntent = (v: Pick<QueueProjectClaimRequest, 'taskId' | 'attempt' | 'capsuleFingerprint' | 'runId'>) =>
  typeof v.taskId === 'string' && /^TASK-\d{1,30}$/.test(v.taskId)
  && typeof v.attempt === 'string' && /^\d{2,4}$/.test(v.attempt)
  && hex(v.capsuleFingerprint) && typeof v.runId === 'string' && /^[\p{L}\p{N}_-]{1,128}$/u.test(v.runId);

function invalidClaim() {
  return new Error('队列项目领取记录无效，保留现场。');
}

export function checkedQueueClaim(value: unknown, repo: string): QueueProjectClaim {
  const c = value as QueueProjectClaim;
  if (!c || Object.keys(c).sort().join(',') !== 'attempt,authorizationFingerprint,authorizationId,base,branch,capsuleFingerprint,digest,project,registry,repo,runId,schema,taskId'
    || c.schema !== 1 || !text(c.repo, 4096) || !isAbsolute(c.repo) || !samePath(c.repo, repo)
    || typeof c.project !== 'string' || !/^[\p{L}\p{N}_-]{1,64}$/u.test(c.project)
    || typeof c.authorizationId !== 'string' || !/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/.test(c.authorizationId)
    || !hex(c.authorizationFingerprint) || !text(c.branch, 100) || typeof c.base !== 'string' || !/^[a-f0-9]{40}$/.test(c.base)
    || !validIntent(c) || !hex(c.registry) || !hex(c.digest)) throw invalidClaim();
  const { digest, ...body } = c;
  if (claimDigest(body) !== digest) throw invalidClaim();
  return c;
}

async function readClaim(file: string, repo: string): Promise<QueueProjectClaim | null> {
  try {
    const stat = await retryBusy(() => lstat(file));
    if (!stat.isFile() || stat.size > 32 * 1024) throw invalidClaim();
    return checkedQueueClaim(await readJson(file), repo);
  } catch (error) {
    if (hasCode(error, 'ENOENT')) return null;
    throw error;
  }
}

function archiveKey(claim: QueueProjectClaim): string {
  return hash([claim.registry, claim.runId]);
}

// 冷读只找回落盘证据，撤销或到期的授权也可以用于定位旧领取。
export async function readQueueProjectClaim(repoInput: string): Promise<QueueProjectClaim | null> {
  const repo = await realpath(repoInput);
  return readClaim(await queueProjectClaimPath(repo), repo);
}

export async function verifiedQueueClaimFiles(repo: string): Promise<string[]> {
  const result: string[] = [];
  if (await readClaim(await queueProjectClaimPath(repo), repo)) result.push('docs/.queue-project-claim.json');
  const directory = dirname(await queueProjectClaimPath(repo, '0'.repeat(64)));
  const names = await readdir(directory).catch(error => { if (hasCode(error, 'ENOENT')) return []; throw error; });
  for (const name of names) {
    if (!/^[a-f0-9]{64}\.json$/.test(name)) continue;
    const key = name.slice(0, -5), claim = await readClaim(await queueProjectClaimPath(repo, key), repo);
    if (!claim || archiveKey(claim) !== key) throw invalidClaim();
    result.push(`docs/.queue-project-claims/${name}`);
  }
  return result;
}

// 已持项目规划锁时核对当前本库持有者。许可另走 withQueueProjectClaim。
export async function assertQueueProjectClaimLocked(expected: QueueProjectClaim): Promise<QueueProjectClaim> {
  const proof = structuredClone(expected);
  const repo = await realpath(proof.repo);
  checkedQueueClaim(proof, repo);
  await assertQueuePlanningLockHeld(repo);
  const current = await readClaim(await queueProjectClaimPath(repo), repo);
  if (current?.digest !== proof.digest || current.registry !== await planningRegistryFingerprint()) {
    throw new Error('队列项目领取的证据或登记库归属不符。');
  }
  return current;
}

export async function claimQueueProject(input: QueueProjectClaimRequest): Promise<QueueProjectClaim> {
  const request = structuredClone(input);
  if (!request || !validIntent(request)) throw new Error('队列项目领取请求无效。');
  const { authorization, taskId, attempt, capsuleFingerprint, runId } = request;
  return withQueueActivation(authorization, async readActivation => {
    const first = await readActivation();
    return withQueuePlanningLock(first.repo, async repo => {
      const binding = await readActivation();
      if (!samePath(binding.repo, repo)) throw new Error('队列项目实址已变化。');
      const body = { schema: 1 as const, repo, project: binding.project, authorizationId: binding.id,
        authorizationFingerprint: binding.fingerprint, branch: binding.branch, base: binding.base,
        taskId, attempt, capsuleFingerprint, registry: await planningRegistryFingerprint(), runId };
      const claim = checkedQueueClaim({ ...body, digest: claimDigest(body) }, repo);
      const file = await queueProjectClaimPath(repo);
      const current = await readClaim(file, repo);
      if (current) {
        if (current.digest !== claim.digest) throw new Error('项目已有队列领取，证据或持有人不同。');
        return current;
      }

      await assertQueuePlanningIdleLocked(repo);
      if (await lstat(await queueDraftOwnerPath(repo)).then(() => true, error => { if (hasCode(error, 'ENOENT')) return false; throw error; })) {
        throw new Error('项目首轮草稿规划还没有收尾，不能领取执行。');
      }
      const archived = await queueProjectClaimPath(repo, archiveKey(claim));
      if (await readClaim(archived, repo)) throw new Error('该队列运行的项目领取已经归档。');
      const candidate = await readNextQueuePlanningCandidate(repo, binding.base, binding.allowDraft);
      if (candidate.outcome === 'blocked') throw new Error(`当前项目不可领取：${candidate.reason}`);
      if (candidate.taskId !== taskId || candidate.kind !== 'ready') throw new Error('请求的任务不是当前首位可派发的 READY 项。');
      if (candidate.capsule.attempt !== attempt || candidate.capsule.fingerprint !== capsuleFingerprint) {
        throw new Error('当前胶囊的轮次或指纹已变化。');
      }
      await readActivation();
      await writeJson(await queueProjectClaimPath(repo), claim);
      return claim;
    });
  });
}

type HeldQueueClaim = { digest: string; read: () => Promise<QueueActivationBinding> };
const heldQueueClaim = new AsyncLocalStorage<HeldQueueClaim>();

// 供接续许可使用。登记锁在外，项目锁在内，同一调用链内只复用同一份领取。
export async function withQueueProjectClaim<T>(expected: QueueProjectClaim,
  use: (read: () => Promise<QueueActivationBinding>) => Promise<T>): Promise<T> {
  const proof = structuredClone(expected);
  const held = heldQueueClaim.getStore();
  if (held) {
    checkedQueueClaim(proof, proof.repo);
    if (held.digest !== proof.digest) throw new Error('当前调用持有另一份队列领取。');
    await held.read();
    return use(held.read);
  }
  const { authorizationId: id, authorizationFingerprint: fingerprint, project } = proof;
  return withQueueActivation({ id, fingerprint, project }, async readActivation => {
    const first = await readActivation();
    return withQueuePlanningLock(first.repo, async repo => {
      let active = true;
      const read = async () => {
        if (!active) throw new Error('队列领取锁已释放。');
        const binding = await readActivation();
        if (!samePath(repo, proof.repo) || !samePath(repo, binding.repo) || binding.branch !== proof.branch || binding.base !== proof.base) {
          throw new Error('队列领取的项目或起点绑定已变化。');
        }
        await assertQueueProjectClaimLocked(proof);
        return binding;
      };
      try {
        await read();
        return await heldQueueClaim.run({ digest: proof.digest, read }, () => use(read));
      } finally { active = false; }
    });
  });
}

// 平台终态回执须由接续层写入本库运行目录。授权可失效，持有人仍可收尾。
export async function archiveQueueProjectClaimLocked(expected: QueueProjectClaim): Promise<void> {
  const claim = await assertQueueProjectClaimLocked(expected);
  await assertQueuePlanningIdleLocked(claim.repo);
  const receipt = await readJson<QueueProjectTerminalReceipt>(join(autopilotDir(claim.runId), 'queue-project-terminal.json'));
  if (!receipt || Object.keys(receipt).sort().join(',') !== 'claimDigest,planningClosure,runEndedAt,schema'
    || receipt.schema !== 1 || receipt.claimDigest !== claim.digest || !hex(receipt.planningClosure)
    || !text(receipt.runEndedAt, 40) || !Number.isFinite(Date.parse(receipt.runEndedAt))) {
    throw new Error('该队列领取缺少匹配的运行终态和规划关闭凭证。');
  }
  const destination = await queueProjectClaimPath(claim.repo, archiveKey(claim));
  if (await readClaim(destination, claim.repo)) throw new Error('该队列运行的项目领取已经归档。');
  await mkdir(dirname(destination), { recursive: true });
  const source = await queueProjectClaimPath(claim.repo);
  await retryBusy(() => rename(source, destination));
}
