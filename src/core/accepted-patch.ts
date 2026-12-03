import { createHash } from 'node:crypto';
import { lstat, mkdir, mkdtemp, readFile, realpath, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { hasCode, removeTree, retryBusy, withLock, writeAtomic } from './fsx.ts';
import { paths } from './paths.ts';
import { samePath } from './platform.ts';
import { diffAcceptedPatchTrees, gitForAcceptedPatch } from './worktree.ts';

const VERSION = 1;
const PATCH_LIMIT = 16 * 1024 * 1024; // 与自治候选补丁同一上限。
const RECORD_LIMIT = 128 * 1024 * 1024;
const HASH = /^[a-f0-9]{64}$/;
const OBJECT = /^[a-f0-9]{40}(?:[a-f0-9]{24})?$/;
const ENTRY = /^[0-7]{6} [a-f0-9]{40}(?:[a-f0-9]{24})?$/;

type Binding = { base: string; taskId: string; attempt: string; inherited: readonly string[] };
export type FreezeAcceptedPatchInput = Binding & { repo: string; startPatch: string; resultPatch: string };
// 路径沿用 Git 的引号格式，内容证据是 Git 树里完整的模式和对象编号。
type Change = [path: string, before: string | null, after: string | null];
type RecordBody = Binding & { version: 1; project: string; patch: string; changes: Change[] };
export type AcceptedPatch = RecordBody & { digest: string };
export type AcceptedPatchPlan = { pending: string[]; integrated: string[]; patch: string };

const isDigest = (value: unknown): value is string => typeof value === 'string' && HASH.test(value);
function checkDigests(digests: readonly string[]) {
  if (!Array.isArray(digests) || !Array.from(digests).every(isDigest) || new Set(digests).size !== digests.length) {
    throw new Error('验收补丁摘要列表无效或包含重复项。');
  }
}
function checkBase(base: string) {
  if (typeof base !== 'string' || !OBJECT.test(base)) throw new Error('验收补丁必须绑定完整的 Git 起点提交。');
}
function checkBinding({ base, taskId, attempt, inherited }: Binding) {
  checkBase(base);
  if (typeof taskId !== 'string' || !/^TASK-\d{1,30}$/.test(taskId)
    || typeof attempt !== 'string' || !/^\d{2,4}$/.test(attempt) || Number(attempt) < 1) {
    throw new Error('验收补丁的任务或轮次无效。');
  }
  checkDigests(inherited);
}
function checkPatch(patch: string) {
  if (typeof patch !== 'string' || Buffer.byteLength(patch, 'utf8') > PATCH_LIMIT) throw new Error('验收补丁格式不对或过大。');
}
function canonicalRecord({ project, base, taskId, attempt, inherited, patch, changes }: RecordBody): RecordBody {
  return { version: VERSION, project, base, taskId, attempt, inherited, patch, changes };
}
const digestOf = (record: RecordBody) => createHash('sha256').update(JSON.stringify(record)).digest('hex');

async function projectRoot(repo: string) {
  const project = await realpath(repo);
  const root = (await gitForAcceptedPatch(project, ['rev-parse', '--show-toplevel'])).replace(/\r?\n$/, '');
  if (!samePath(root, project)) throw new Error('验收补丁必须使用项目仓库根目录。');
  return project;
}

async function snapshotDir(create: boolean) {
  const home = paths().home;
  if (create) await mkdir(home, { recursive: true, mode: 0o700 });
  if (!(await lstat(home)).isDirectory()) throw new Error('验收补丁的状态根目录不是普通目录。');
  const dir = join(await realpath(home), 'accepted-patches');
  if (create) await mkdir(dir, { mode: 0o700 }).catch(error => { if (!hasCode(error, 'EEXIST')) throw error; });
  if (!(await lstat(dir)).isDirectory() || !samePath(await realpath(dir), dir)) {
    throw new Error('验收补丁目录不是状态目录内的普通目录。');
  }
  return dir;
}
async function snapshotBytes(file: string) {
  const info = await lstat(file);
  if (!info.isFile() || info.size > RECORD_LIMIT) throw new Error('验收补丁快照不是普通文件或过大。');
  return retryBusy(() => readFile(file));
}

async function withPatchIndex<T>(project: string, base: string, use: (index: {
  load: (tree: string) => Promise<string>;
  apply: (patch: string) => Promise<string>;
  diff: (before: string, after: string) => Promise<string>;
  changes: (before: string, after: string) => Promise<Change[]>;
  entries: (tree: string) => Promise<Map<string, string | null>>;
}) => Promise<T>) {
  checkBase(base);
  if ((await gitForAcceptedPatch(project, ['rev-parse', '--verify', '--end-of-options', `${base}^{commit}`])).trim() !== base) {
    throw new Error('验收补丁的 Git 起点不是提交。');
  }
  const sourceObjects = (await gitForAcceptedPatch(project, ['rev-parse', '--path-format=absolute', '--git-path', 'objects'])).replace(/\r?\n$/, '');
  const root = await mkdtemp(join(tmpdir(), 'xagents-accepted-patch-'));
  try {
    await mkdir(join(root, 'objects'));
    const scratch = { root, sourceObjects };
    const git = (args: string[]) => gitForAcceptedPatch(project, args, scratch);
    const writeTree = async () => (await git(['write-tree'])).trim();
    return await use({
      async load(tree) {
        await git(['read-tree', '--no-sparse-checkout', tree]);
        return writeTree();
      },
      async apply(patch) {
        if (patch) {
          const file = join(root, 'input.patch');
          await writeFile(file, patch, { mode: 0o600 });
          await git(['apply', '--cached', '--whitespace=nowarn', '--', file]);
        }
        return writeTree();
      },
      diff: (before, after) => diffAcceptedPatchTrees(project, scratch, before, after),
      async changes(before, after) {
        const raw = await git(['diff-tree', '--raw', '--no-abbrev', '--no-relative', '--no-renames', '--ignore-submodules=none',
          '-r', before, after, '--']);
        const changes = raw.split('\n').filter(Boolean).map((line): Change => {
          const [header, path] = line.split('\t');
          const [oldMode, newMode, oldObject, newObject] = header.slice(1).split(' ');
          return [path, oldMode === '000000' ? null : `${oldMode} ${oldObject}`, newMode === '000000' ? null : `${newMode} ${newObject}`];
        });
        return changes.sort(([a], [b]) => a < b ? -1 : a > b ? 1 : 0);
      },
      async entries(tree) {
        const raw = await git(['ls-tree', '-r', '--full-tree', tree]);
        return new Map(raw.split('\n').filter(Boolean).map(line => {
          const [header, path] = line.split('\t');
          const [mode, , object] = header.split(' ');
          return [path, `${mode} ${object}`];
        }));
      },
    });
  } finally { await removeTree(root); }
}

export async function freezeAcceptedPatch(input: FreezeAcceptedPatchInput): Promise<string> {
  checkBinding(input);
  const { repo, base, taskId, attempt, startPatch, resultPatch } = input;
  const inherited = [...input.inherited];
  checkPatch(startPatch);
  checkPatch(resultPatch);
  const project = await projectRoot(repo);
  const body = await withPatchIndex(project, base, async index => {
    await index.load(base);
    const before = await index.apply(startPatch);
    await index.load(base);
    const after = await index.apply(resultPatch);
    const patch = await index.diff(before, after);
    checkPatch(patch);
    await index.load(before);
    if (await index.apply(patch) !== after) throw new Error('冻结后的补丁无法精确重建验收结果。');
    const changes = await index.changes(before, after);
    return canonicalRecord({ version: VERSION, project, base, taskId, attempt, inherited, patch, changes });
  });

  const digest = digestOf(body);
  const contents = Buffer.from(JSON.stringify({ ...body, digest }) + '\n');
  if (contents.length > RECORD_LIMIT) throw new Error('验收补丁快照过大。');
  const dir = await snapshotDir(true);
  const file = join(dir, `${digest}.json`);
  await withLock(dir, async () => {
    const existing = await snapshotBytes(file).catch(error => { if (!hasCode(error, 'ENOENT')) throw error; });
    if (!existing) await writeAtomic(file, contents);
    else if (!existing.equals(contents)) throw new Error('验收补丁快照已存在且内容不同，拒绝覆盖。');
  });
  return digest;
}

export async function compareAcceptedPatchContents(repo: string, base: string, before: string, after: string) {
  checkPatch(before);
  checkPatch(after);
  return withPatchIndex(await projectRoot(repo), base, async index => {
    await index.load(base);
    const first = await index.apply(before);
    await index.load(base);
    const second = await index.apply(after);
    return (await index.changes(first, second)).map(([path]) => path);
  });
}

export async function canonicalAcceptedPatch(repo: string, base: string, patch: string) {
  checkPatch(patch);
  if (!patch) return '';
  return withPatchIndex(await projectRoot(repo), base, async index => {
    const before = await index.load(base);
    return index.diff(before, await index.apply(patch));
  });
}

function isChange(value: unknown): value is Change {
  const entry = (item: unknown) => item === null || typeof item === 'string' && ENTRY.test(item);
  return Array.isArray(value) && value.length === 3 && typeof value[0] === 'string' && !!value[0]
    && entry(value[1]) && entry(value[2]) && value[1] !== value[2];
}
async function readSnapshot(dir: string, project: string, digest: string): Promise<AcceptedPatch> {
  const contents = await snapshotBytes(join(dir, `${digest}.json`));
  let record: AcceptedPatch;
  try { record = JSON.parse(contents.toString('utf8')) as AcceptedPatch; }
  catch { throw new Error('验收补丁快照不是完整的 JSON 文件。'); }
  if (!record || record.version !== VERSION || typeof record.project !== 'string'
    || !Array.isArray(record.changes) || !record.changes.every(isChange) || !!record.patch !== !!record.changes.length) {
    throw new Error('验收补丁快照字段无效。');
  }
  checkBinding(record);
  checkPatch(record.patch);
  const body = canonicalRecord(record);
  if (record.digest !== digest || digestOf(body) !== digest
    || !contents.equals(Buffer.from(JSON.stringify({ ...body, digest }) + '\n'))) {
    throw new Error('验收补丁快照的内容与摘要对不上。');
  }
  if (!samePath(project, record.project)) throw new Error('验收补丁属于另一个项目。');
  return record;
}

export async function readAcceptedPatch(repo: string, digest: string): Promise<AcceptedPatch> {
  if (!isDigest(digest)) throw new Error('验收补丁摘要格式无效。');
  return readSnapshot(await snapshotDir(false), await projectRoot(repo), digest);
}

function findIntegratedChainEnd(
  records: readonly AcceptedPatch[], positions: ReadonlyMap<string, number>, start: number,
  baseEntries: ReadonlyMap<string, string | null>, currentEntries: ReadonlyMap<string, string | null>,
): number | undefined {
  const chain = new Map<string, { before: string | null; after: string | null }>();
  for (let i = start; i < records.length; i++) {
    const { changes, inherited } = records[i];
    // 已从列表移除的依赖可以缺席，仍在列表里的依赖必须保持冻结时的顺序。
    let previous = -1;
    for (const digest of inherited) {
      const position = positions.get(digest);
      if (position === undefined) continue;
      if (position <= previous || position >= i) return;
      previous = position;
    }
    for (const [path, before, after] of changes) {
      const prior = chain.get(path);
      if (prior && prior.after !== before) return;
      chain.set(path, { before: prior ? prior.before : before, after });
    }
    const entries = [...chain];
    if (i > start && entries.every(([path, { after }]) =>
      (baseEntries.get(path) ?? null) === after && (currentEntries.get(path) ?? null) === after)) {
      // 整条链回到原样时，仍走原来的逐份叠加。
      return entries.some(([, { before, after }]) => before !== after) ? i : undefined;
    }
  }
}

export async function planAcceptedPatches(repo: string, base: string, digests: readonly string[]): Promise<AcceptedPatchPlan> {
  checkDigests(digests);
  const ordered = [...digests];
  const project = await projectRoot(repo);
  const dir = ordered.length ? await snapshotDir(false) : '';
  return withPatchIndex(project, base, async index => {
    const baseTree = await index.load(base);
    const pending: string[] = [], integrated: string[] = [];
    if (!ordered.length) return { pending, integrated, patch: '' };
    const records: AcceptedPatch[] = [];
    for (const digest of ordered) records.push(await readSnapshot(dir, project, digest));
    const positions = new Map(ordered.map((digest, i) => [digest, i]));
    const baseEntries = await index.entries(baseTree);
    const currentEntries = new Map(baseEntries);
    let currentTree = baseTree;
    for (let i = 0; i < records.length; i++) {
      const { digest, taskId, changes, patch } = records[i];
      const matchesAfter = (entries: Map<string, string | null>) =>
        changes.every(([path, , after]) => (entries.get(path) ?? null) === after);
      if (matchesAfter(baseEntries) && matchesAfter(currentEntries)) {
        integrated.push(digest);
        continue;
      }
      // 起点也可能含有回到原样的路径，先核对整条链，再决定是否叠加。
      const end = findIntegratedChainEnd(records, positions, i, baseEntries, currentEntries);
      if (end !== undefined) {
        integrated.push(...ordered.slice(i, end + 1));
        i = end;
        continue;
      }
      if (!changes.every(([path, before]) => (currentEntries.get(path) ?? null) === before)) {
        throw new Error(`验收补丁 ${taskId}（${digest}）与起点或前序补丁冲突，或只进入了起点的一部分，已停止重建。`);
      }
      const nextTree = await index.apply(patch).catch((cause: unknown) => {
        const detail = cause instanceof Error ? cause.message : String(cause);
        throw new Error(`验收补丁 ${taskId}（${digest}）无法干净叠加，已停止重建。 ${detail}`, { cause });
      });
      if (JSON.stringify(await index.changes(currentTree, nextTree)) !== JSON.stringify(changes)) {
        throw new Error(`验收补丁 ${taskId}（${digest}）叠加后与冻结的内容不符，已停止重建。`);
      }
      for (const [path, , after] of changes) currentEntries.set(path, after);
      currentTree = nextTree;
      pending.push(digest);
    }
    const patch = await index.diff(baseTree, currentTree);
    checkPatch(patch);
    await index.load(baseTree);
    if (await index.apply(patch) !== currentTree) throw new Error('合成补丁无法精确重建，已停止重建。');
    return { pending, integrated, patch };
  });
}
