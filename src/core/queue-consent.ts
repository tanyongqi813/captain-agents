// 同意范围记录不是启动许可；真实队列与正式依赖闸门尚未开放。
import { createHash, randomUUID } from 'node:crypto';
import { lstat, realpath } from 'node:fs/promises';
import { join } from 'node:path';
import { paths } from './paths.ts';
import { hasCode, readJson, withLock, writeJson } from './fsx.ts';
import { findProject } from './project.ts';
import { readSettings } from './settings.ts';
import { checkChoice } from './policy.ts';
import { selection } from './workers.ts';

export type QueueConsentScope = { projects: string[]; concurrency: number; attempts: number; minutes: number;
  writers: string[]; reviewers: string[]; expires: string; stopOnError: true };
export type QueueConsent = { id: string; request: string; at: string; scope: QueueConsentScope;
  repos: { project: string; repo: string }[]; fingerprint: string; revokedAt?: string };
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const hash = (v: unknown) => createHash('sha256').update(JSON.stringify(v)).digest('hex');
const file = () => join(paths().home, 'queue-consents.json');
const object = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object' && !Array.isArray(v);
function keys(v: unknown, expected: string[]): v is Record<string, unknown> {
  return object(v) && Object.keys(v).length === expected.length && Object.keys(v).every(k => expected.includes(k));
}
const time = (v: unknown): v is string => typeof v === 'string' && v.length <= 40 && Number.isFinite(Date.parse(v));
function scope(value: unknown): QueueConsentScope {
  if (!keys(value, ['projects', 'concurrency', 'attempts', 'minutes', 'writers', 'reviewers', 'expires', 'stopOnError'])) throw new Error('队列同意范围字段不完整。');
  const v = value as QueueConsentScope;
  const count = (n: number, max: number) => Number.isInteger(n) && n > 0 && n <= max;
  const names = (a: unknown, max: number): a is string[] => Array.isArray(a) && a.length > 0 && a.length <= max
    && a.every(x => typeof x === 'string' && x.length > 0 && x.length <= 100) && new Set(a).size === a.length;
  if (!names(v.projects, 20) || v.projects.some(p => !/^[\p{L}\p{N}_-]{1,64}$/u.test(p))
    || !count(v.concurrency, 8) || !count(v.attempts, 100) || !count(v.minutes, 1440)
    || !names(v.writers, 6) || !names(v.reviewers, 6) || !time(v.expires) || v.stopOnError !== true) throw new Error('队列同意范围无效。');
  const writers = v.writers.map(selection), reviewers = v.reviewers.map(selection);
  if (writers.some(w => reviewers.some(r => r.who === w.who))) throw new Error('写手和审查者必须独立。');
  return { projects: [...v.projects], concurrency: v.concurrency, attempts: v.attempts, minutes: v.minutes,
    writers: [...v.writers], reviewers: [...v.reviewers], expires: v.expires, stopOnError: true };
}
function checked(raw: unknown): QueueConsent[] {
  if (!keys(raw, ['schema', 'records', 'checksum']) || raw.schema !== 1 || !Array.isArray(raw.records) || raw.records.length > 64
    || hash({ schema: 1, records: raw.records }) !== raw.checksum) throw new Error('队列同意记录损坏，未启用。');
  const ids = new Set(), requests = new Set();
  for (const item of raw.records) {
    const r = item as QueueConsent;
    if (!object(r) || Object.keys(r).some(k => !['id', 'request', 'at', 'scope', 'repos', 'fingerprint', 'revokedAt'].includes(k))
      || !UUID.test(r.id) || !UUID.test(r.request) || ids.has(r.id) || requests.has(r.request) || !time(r.at)
      || !Array.isArray(r.repos) || r.repos.length !== r.scope?.projects?.length) throw new Error('队列同意记录无效。');
    const s = scope(r.scope);
    if (Date.parse(s.expires) <= Date.parse(r.at) || r.repos.some((p, i) => !keys(p, ['project', 'repo']) || p.project !== s.projects[i] || typeof p.repo !== 'string' || !p.repo)
      || r.fingerprint !== hash({ scope: s, repos: r.repos }) || r.revokedAt !== undefined && (!time(r.revokedAt) || Date.parse(r.revokedAt) < Date.parse(r.at))) throw new Error('队列同意来源校验失败。');
    ids.add(r.id); requests.add(r.request);
  }
  return raw.records as QueueConsent[];
}
async function load() {
  try { const info = await lstat(file()); if (!info.isFile() || info.isSymbolicLink() || info.size > 256 * 1024) throw new Error('队列同意文件无效。'); }
  catch (e) { if (hasCode(e, 'ENOENT')) return []; throw e; }
  return checked(await readJson(file()));
}
async function save(records: QueueConsent[]) {
  const body = { schema: 1, records }, value = { ...body, checksum: hash(body) }; checked(value);
  if (Buffer.byteLength(JSON.stringify(value, null, 2) + '\n') > 256 * 1024) throw new Error('队列同意历史字节到限，不删除历史。');
  await writeJson(file(), value);
}
const view = (records: QueueConsent[]) => ({ enabled: false as const, activation: 'blocked' as const, records: structuredClone(records) });
export async function readQueueConsents() {
  return withLock(paths().home, async () => view(await load()));
}
export async function recordQueueConsent(value: unknown) {
  if (!keys(value, ['request', 'scope']) || typeof value.request !== 'string' || !UUID.test(value.request)) throw new Error('队列同意请求无效。');
  const request = value.request, frozen = scope(value.scope);
  return withLock(paths().home, async () => {
    const records = await load();
    const prior = records.find(r => r.request === request);
    if (prior) {
      if (hash(prior.scope) !== hash(frozen)) throw new Error('同一队列同意请求内容不同。');
      return view([prior]); // 历史只读；即使撤销也不生成新许可。
    }
    if (records.length >= 64) throw new Error('队列同意历史到限，不删除历史。');
    const at = new Date().toISOString();
    if (Date.parse(frozen.expires) <= Date.parse(at)) throw new Error('队列同意期限已过。');
    const workers = (await readSettings()).workers;
    [...frozen.writers, ...frozen.reviewers].forEach(w => checkChoice(workers, selection(w)));
    const repos = await Promise.all(frozen.projects.map(async project => ({ project, repo: await realpath((await findProject(project)).repo) })));
    if (new Set(repos.map(p => p.repo.toLowerCase())).size !== repos.length) throw new Error('同一仓库不能以多个项目名重复同意。');
    const r: QueueConsent = { id: randomUUID(), request, at, scope: frozen, repos, fingerprint: hash({ scope: frozen, repos }) };
    records.push(r); await save(records); return view([r]);
  });
}
export async function revokeQueueConsent(id: unknown) {
  if (typeof id !== 'string' || !UUID.test(id)) throw new Error('队列同意编号无效。');
  return withLock(paths().home, async () => {
    const records = await load(), r = records.find(r => r.id === id);
    if (!r) throw new Error('队列同意记录不存在。');
    if (!r.revokedAt) { r.revokedAt = new Date(Math.max(Date.now(), Date.parse(r.at))).toISOString(); await save(records); }
    return view([r]);
  });
}

export type QueueConsentRef = { id: string; fingerprint: string };
// 仅供显式离线整合取证。返回范围不代表生产许可；调用方仍须原fixture模式/注入依赖。
export async function assertOfflineQueueConsent(input: { mode: 'offline_fixture'; ref: QueueConsentRef;
  project: string; repo: string; grant: QueueConsentScope; now: string }) {
  const q = structuredClone(input);
  if (q?.mode !== 'offline_fixture' || !q.ref || !UUID.test(q.ref.id) || !/^[a-f0-9]{64}$/.test(q.ref.fingerprint)
    || !time(q.now)) throw new Error('离线同意绑定请求无效。');
  const grant = scope(q.grant);
  const { samePath } = await import('./platform.ts');
  return withLock(paths().home, async () => {
    const record = (await load()).find(r => r.id === q.ref.id);
    if (!record || record.fingerprint !== q.ref.fingerprint || record.revokedAt
      || Date.parse(q.now) < Date.parse(record.at) || Date.parse(q.now) >= Date.parse(record.scope.expires)
      || hash(record.scope) !== hash(grant)) throw new Error('离线同意范围、期限、撤销或来源已变化。');
    const binding = record.repos.find(p => p.project === q.project);
    if (!binding || !samePath(binding.repo, q.repo) || !samePath(await realpath((await findProject(q.project)).repo), binding.repo)) throw new Error('离线同意项目归属已变化。');
    const workers = (await readSettings()).workers;
    [...record.scope.writers, ...record.scope.reviewers].forEach(w => checkChoice(workers, selection(w)));
    return structuredClone(record);
  });
}
