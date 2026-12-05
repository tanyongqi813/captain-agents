// 队列执行前按项目重读桌面确认的授权。
import { createHash, randomUUID } from 'node:crypto';
import { lstat, realpath } from 'node:fs/promises';
import { join } from 'node:path';
import { paths } from './paths.ts';
import { hasCode, readJson, withLock, writeJson } from './fsx.ts';
import { findProject, listProjects } from './project.ts';
import { readSettings } from './settings.ts';
import { checkChoice } from './policy.ts';
import { selection } from './workers.ts';
import { git } from './worktree.ts';
import { samePath } from './platform.ts';

export type QueueBranchCandidate = { name: string; branch: string; base: string };
export type QueueConsentScope = { projects: string[]; concurrency: number; attempts: number; minutes: number;
  writers: string[]; reviewers: string[]; expires: string; stopOnError: true };
export type QueueActivation = { allowDraft: boolean; network: boolean; projects: { project: string; branch: string; base: string }[] };
export type QueueConsent = { id: string; request: string; at: string; scope: QueueConsentScope;
  repos: { project: string; repo: string }[]; activation?: QueueActivation; fingerprint: string; pausedAt?: string; revokedAt?: string };
export type QueueActivationBinding = { id: string; fingerprint: string; project: string; repo: string; branch: string; base: string;
  allowDraft: boolean; network: boolean; scope: QueueConsentScope };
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
function localBranch(value: string): boolean {
  if (value.length < 1 || value.length > 100 || value === '@' || value.startsWith('-') || value.startsWith('/') || value.endsWith('/') || value.endsWith('.') || value.endsWith('.lock')) return false;
  if (value.includes('..') || value.includes('@{') || value.includes('//') || value.includes('\\') || /[\u0000-\u001f\u007f ~^:?*\[]/u.test(value)) return false;
  return value.split('/').every(part => part.length > 0 && !part.startsWith('.') && !part.endsWith('.lock'));
}
function parseActivation(value: unknown, projects: string[]): QueueActivation {
  if (!keys(value, ['allowDraft', 'network', 'projects'])) throw new Error('激活范围字段不完整。');
  const row = value as { allowDraft: unknown; network: unknown; projects: unknown };
  if (typeof row.allowDraft !== 'boolean' || typeof row.network !== 'boolean' || !Array.isArray(row.projects) || row.projects.length !== projects.length) throw new Error('激活范围无效。');
  const listed = row.projects.map(item => {
    if (!keys(item, ['project', 'branch', 'base']) || typeof item.project !== 'string' || typeof item.branch !== 'string' || typeof item.base !== 'string'
      || !localBranch(item.branch) || !/^[0-9a-f]{40}$/.test(item.base)) throw new Error('激活范围无效。');
    return { project: item.project, branch: item.branch, base: item.base };
  });
  if (listed.some((item, i) => item.project !== projects[i])) throw new Error('激活项目必须与同意范围的顺序一致。');
  return { allowDraft: row.allowDraft, network: row.network, projects: listed };
}
function consentFingerprint(scope: QueueConsentScope, repos: QueueConsent['repos'], activation?: QueueActivation): string {
  return hash(activation ? { scope, repos, activation } : { scope, repos });
}
// 设置页只读候选：项目名、当前本地分支、真实头提交。归档、无分支、读不到的仓库都不出现。
export async function queueConsentCandidates(): Promise<QueueBranchCandidate[]> {
  let projects: { name: string; repo: string }[] = [], archived = new Set<string>();
  try {
    projects = await listProjects();
    archived = new Set((await readSettings()).archivedProjects);
  } catch { return []; }
  const found: QueueBranchCandidate[] = [];
  for (const project of projects) {
    if (archived.has(project.name) || found.some(item => item.name === project.name)) continue;
    let repo = '', branch = '';
    try { repo = await realpath(project.repo); } catch { continue; }
    try { branch = (await git(repo, ['symbolic-ref', '--short', 'HEAD'])).trim(); } catch { continue; }
    if (!localBranch(branch)) continue;
    const base = await branchTip(repo, branch);
    if (!base) continue;
    found.push({ name: project.name, branch, base });
  }
  return found;
}
// 只核对 refs/heads/<branch> 这一条。rev-parse 会退到 refs/tags 下的同名引用。
async function branchTip(repo: string, branch: string): Promise<string> {
  const ref = `refs/heads/${branch}`;
  try {
    await git(repo, ['check-ref-format', ref]);
    const tip = (await git(repo, ['show-ref', '--verify', '--hash', '--', ref])).trim();
    if (!/^[0-9a-f]{40}$/.test(tip)) return '';
    return (await git(repo, ['cat-file', '-t', '--end-of-options', tip])).trim() === 'commit' ? tip : '';
  } catch { return ''; }
}
function checked(raw: unknown): QueueConsent[] {
  if (!keys(raw, ['schema', 'records', 'checksum']) || raw.schema !== 1 || !Array.isArray(raw.records) || raw.records.length > 64
    || hash({ schema: 1, records: raw.records }) !== raw.checksum) throw new Error('队列同意记录损坏，未启用。');
  const ids = new Set(), requests = new Set();
  for (const item of raw.records) {
    const r = item as QueueConsent;
    if (!object(r) || Object.keys(r).some(k => !['id', 'request', 'at', 'scope', 'repos', 'activation', 'fingerprint', 'pausedAt', 'revokedAt'].includes(k))
      || !UUID.test(r.id) || !UUID.test(r.request) || ids.has(r.id) || requests.has(r.request) || !time(r.at)
      || !Array.isArray(r.repos) || r.repos.length !== r.scope?.projects?.length) throw new Error('队列同意记录无效。');
    const s = scope(r.scope);
    const act = r.activation !== undefined ? parseActivation(r.activation, s.projects) : undefined;
    if (Date.parse(s.expires) <= Date.parse(r.at) || r.repos.some((p, i) => !keys(p, ['project', 'repo']) || p.project !== s.projects[i] || typeof p.repo !== 'string' || !p.repo)
      || r.fingerprint !== consentFingerprint(s, r.repos, act)
      || [r.revokedAt, r.pausedAt].some(at => at !== undefined && (!time(at) || Date.parse(at) < Date.parse(r.at)))) throw new Error('队列同意来源校验失败。');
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
  const withActivation = object(value) && Object.hasOwn(value, 'activation');
  if (!keys(value, withActivation ? ['request', 'scope', 'activation'] : ['request', 'scope']) || typeof value.request !== 'string' || !UUID.test(value.request)) throw new Error('队列同意请求无效。');
  const request = value.request, frozen = scope(value.scope);
  const frozenActivation = withActivation ? parseActivation(value.activation, frozen.projects) : undefined;
  return withLock(paths().home, async () => {
    const records = await load();
    const prior = records.find(r => r.request === request);
    if (prior) {
      const priorActivation = prior.activation !== undefined ? parseActivation(prior.activation, scope(prior.scope).projects) : undefined;
      if (hash(prior.scope) !== hash(frozen) || (priorActivation === undefined) !== (frozenActivation === undefined)
        || (priorActivation && frozenActivation && hash(priorActivation) !== hash(frozenActivation))) throw new Error('同一队列同意请求内容不同。');
      return view([prior]); // 历史只读；即使撤销也不生成新许可。
    }
    if (records.length >= 64) throw new Error('队列同意历史到限，不删除历史。');
    const at = new Date().toISOString();
    if (Date.parse(frozen.expires) <= Date.parse(at)) throw new Error('队列同意期限已过。');
    const settings = await readSettings();
    [...frozen.writers, ...frozen.reviewers].forEach(w => checkChoice(settings.workers, selection(w)));
    if (frozenActivation && frozenActivation.network !== settings.networkAllowed) throw new Error('激活联网确认与当前总开关不一致。');
    const repos = await Promise.all(frozen.projects.map(async project => ({ project, repo: await realpath((await findProject(project)).repo) })));
    if (new Set(repos.map(p => p.repo.toLowerCase())).size !== repos.length) throw new Error('同一仓库不能以多个项目名重复同意。');
    if (frozenActivation) {
      for (const item of frozenActivation.projects) {
        if (settings.archivedProjects.includes(item.project)) throw new Error('激活项目已归档。');
        const repo = repos.find(p => p.project === item.project)!.repo;
        if (await branchTip(repo, item.branch) !== item.base) throw new Error('激活分支起点与仓库不符。');
      }
    }
    const fingerprint = consentFingerprint(frozen, repos, frozenActivation);
    const r: QueueConsent = frozenActivation
      ? { id: randomUUID(), request, at, scope: frozen, repos, activation: frozenActivation, fingerprint }
      : { id: randomUUID(), request, at, scope: frozen, repos, fingerprint };
    records.push(r); await save(records); return view([r]);
  });
}
export async function revokeQueueConsent(id: unknown) {
  return endQueueConsent(id, 'revokedAt');
}

export async function pauseQueueConsent(id: unknown) {
  return endQueueConsent(id, 'pausedAt');
}

async function endQueueConsent(id: unknown, field: 'revokedAt' | 'pausedAt') {
  if (typeof id !== 'string' || !UUID.test(id)) throw new Error('队列同意编号无效。');
  return withLock(paths().home, async () => {
    const records = await load(), r = records.find(r => r.id === id);
    if (!r) throw new Error('队列同意记录不存在。');
    if (!r[field]) { r[field] = new Date(Math.max(Date.now(), Date.parse(r.at))).toISOString(); await save(records); }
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
    if (!record || record.fingerprint !== q.ref.fingerprint || record.revokedAt || record.pausedAt
      || Date.parse(q.now) < Date.parse(record.at) || Date.parse(q.now) >= Date.parse(record.scope.expires)
      || hash(record.scope) !== hash(grant)) throw new Error('离线同意范围、期限、撤销或来源已变化。');
    const binding = record.repos.find(p => p.project === q.project);
    if (!binding || !samePath(binding.repo, q.repo) || !samePath(await realpath((await findProject(q.project)).repo), binding.repo)) throw new Error('离线同意项目归属已变化。');
    const workers = (await readSettings()).workers;
    [...record.scope.writers, ...record.scope.reviewers].forEach(w => checkChoice(workers, selection(w)));
    return structuredClone(record);
  });
}

// 按编号、指纹和项目重读激活绑定。时间、登记地址、分支起点、归档、联网和选手策略都由平台现读；不启动。
export async function readQueueActivation(input: unknown): Promise<QueueActivationBinding> {
  return withQueueActivation(input, read => read());
}

// 发布时登记锁在外、项目规划锁在内，重读绑定时不重复取登记锁。
export async function withQueueActivation<T>(input: unknown, use: (read: () => Promise<QueueActivationBinding>) => Promise<T>): Promise<T> {
  if (!keys(input, ['id', 'fingerprint', 'project']) || typeof input.id !== 'string' || !UUID.test(input.id)
    || typeof input.fingerprint !== 'string' || !/^[a-f0-9]{64}$/.test(input.fingerprint)
    || typeof input.project !== 'string' || !/^[\p{L}\p{N}_-]{1,64}$/u.test(input.project)) throw new Error('激活同意绑定请求无效。');
  const id = input.id, fingerprint = input.fingerprint, project = input.project;
  return withLock(paths().home, () => use(async () => {
    const record = (await load()).find(r => r.id === id);
    if (!record || record.fingerprint !== fingerprint) throw new Error('激活同意来源已变化。');
    if (!record.activation) throw new Error('旧队列同意不能作为项目激活。');
    if (record.revokedAt) throw new Error('激活同意已撤销。');
    if (record.pausedAt) throw new Error('激活同意已暂停。');
    const now = Date.now();
    if (now < Date.parse(record.at) || now >= Date.parse(record.scope.expires)) throw new Error('激活同意已到期。');
    const row = record.activation.projects.find(p => p.project === project);
    const stored = record.repos.find(p => p.project === project);
    if (!row || !stored) throw new Error('激活同意不包含该项目。');
    let repo = '';
    try { repo = await realpath((await findProject(project)).repo); }
    catch { throw new Error('激活同意项目地址已变化。'); }
    if (!samePath(repo, stored.repo)) throw new Error('激活同意项目地址已变化。');
    if (await branchTip(repo, row.branch) !== row.base) throw new Error('激活同意分支或起点已变化。');
    const settings = await readSettings();
    if (settings.archivedProjects.includes(project)) throw new Error('激活同意项目已归档。');
    if (settings.networkAllowed !== record.activation.network) throw new Error('激活同意联网确认已变化。');
    [...record.scope.writers, ...record.scope.reviewers].forEach(w => checkChoice(settings.workers, selection(w)));
    return { id: record.id, fingerprint: record.fingerprint, project, repo: stored.repo, branch: row.branch, base: row.base,
      allowDraft: record.activation.allowDraft, network: record.activation.network, scope: structuredClone(record.scope) };
  }));
}
