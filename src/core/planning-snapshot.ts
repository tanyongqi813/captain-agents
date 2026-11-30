import { createHash } from 'node:crypto';
import { lstat, mkdir, readFile, realpath } from 'node:fs/promises';
import { join } from 'node:path';
import { hasCode, writeAtomic } from './fsx.ts';
import { paths } from './paths.ts';
import { samePath } from './platform.ts';

// 独立不可变规划快照（ADR-004，TASK-028 F-03）。负责人可以在项目 Git 起点之后发布新的 Task Spec、
// Execution Capsule、Review Record 和任务台账；自动提交项目代码会扩大平台权限，还可能夹带主人的其他改动。
// 这里只把"这一轮规划文件的确切内容"写进平台状态目录：引用 = 完整规范记录的摘要，覆盖版本、项目实址、
// 代码起点、事务标识、文件路径和正文。同一组绑定重放返回同一引用；绑定或正文任一变化都是另一份快照，
// 同一引用下任何字节变化、跨项目或换起点重放都拒绝。
// 快照不携带、不覆盖也不修改项目源码：代码起点仍是已选 Git base，源码锚点必须是该 base 里的普通 blob。
export const PLANNING_SNAPSHOT_VERSION = 1;
export const MAX_PLANNING_FILE_BYTES = 512 * 1024;
export const MAX_PLANNING_SNAPSHOT_BYTES = 1024 * 1024;
const DIGEST = /^[0-9a-f]{64}$/;
const COMMIT = /^[0-9a-f]{40}(?:[0-9a-f]{24})?$/;

export type PlanningSnapshot = { version: 1; project: string; base: string; transaction: string; rel: string; digest: string; text: string };
export type PlanningSnapshotInput = { project: string; base: string; transaction: string; rel: string; text: string };
export type PlanningSnapshotRef = { project: string; base: string; transaction: string; rel: string; digest: string };

// 引用摘要覆盖完整规范记录：version、项目实址、base、事务、路径、正文。digest 本身不进入输入。
// 字段按固定顺序做长度前缀，避免拼接边界含糊；同一组输入永远得到同一摘要，任一绑定变化都换引用。
export function planningSnapshotDigest(record: Pick<PlanningSnapshot, 'version' | 'project' | 'base' | 'transaction' | 'rel' | 'text'>): string {
  const fields = [String(record.version), record.project, record.base, record.transaction, record.rel, record.text];
  const payload = Buffer.concat(fields.map(field => {
    const body = Buffer.from(field, 'utf8');
    return Buffer.concat([Buffer.from(`${body.length}:`, 'utf8'), body]);
  }));
  return createHash('sha256').update(payload).digest('hex');
}
export const planningSnapshotDir = () => join(paths().home, 'planning-snapshots');
export const planningSnapshotPath = (digest: string) => join(planningSnapshotDir(), `${digest}.json`);

function safeRel(rel: string) {
  return !!rel && [...rel].length <= 4096 && !rel.startsWith('/') && !rel.includes('\\') && !rel.includes('\0')
    && rel.split('/').every(part => part && part !== '.' && part !== '..');
}
function checkText(text: unknown): asserts text is string {
  if (typeof text !== 'string' || Buffer.byteLength(text, 'utf8') > MAX_PLANNING_FILE_BYTES) throw new Error('规划快照只接受一份不太大的规划文本。');
}
function check(input: PlanningSnapshotInput) {
  if (!safeRel(input.rel)) throw new Error('规划快照的文件路径必须是仓库内的相对路径。');
  if (!COMMIT.test(input.base)) throw new Error('规划快照必须绑定一个完整的 Git 起点提交。');
  if (!input.transaction || [...input.transaction].length > 200 || /[\u0000-\u001f\u007f]/u.test(input.transaction)) throw new Error('规划快照的事务标识无效。');
  checkText(input.text);
}

// 写一次：先确认同一引用下没有别的字节（有就拒绝，绝不覆盖），再用临时文件 + 原子替换落盘。
export async function writePlanningSnapshot(input: PlanningSnapshotInput): Promise<string> {
  check(input);
  const project = await realpath(input.project);
  const digest = planningSnapshotDigest({ version: PLANNING_SNAPSHOT_VERSION, project, base: input.base, transaction: input.transaction, rel: input.rel, text: input.text });
  const snapshot: PlanningSnapshot = { version: PLANNING_SNAPSHOT_VERSION, project, base: input.base, transaction: input.transaction, rel: input.rel, digest, text: input.text };
  const contents = JSON.stringify(snapshot, null, 2) + '\n';
  if (Buffer.byteLength(contents, 'utf8') > MAX_PLANNING_SNAPSHOT_BYTES) throw new Error('规划快照序列化文件过大，未写入。');
  const file = planningSnapshotPath(digest);
  const existing = await readFile(file, 'utf8').catch(error => { if (hasCode(error, 'ENOENT')) return ''; throw error; });
  if (existing) {
    // 内容寻址的写一次语义：同内容重放返回同一引用，同一引用下的不同字节一律拒绝。
    if (existing !== contents) throw new Error(`规划快照引用 ${digest.slice(0, 12)} 已存在且字节不同，拒绝覆盖。`);
    return digest;
  }
  await mkdir(planningSnapshotDir(), { recursive: true });
  await writeAtomic(file, contents);
  return digest;
}

// 重读：每次都从磁盘重算摘要；只认普通文件，符号链接、路径逃逸、跨项目和不同起点全部拒绝。
export async function readPlanningSnapshot(ref: PlanningSnapshotRef): Promise<PlanningSnapshot> {
  if (!DIGEST.test(ref.digest)) throw new Error('规划快照引用格式不对。');
  const file = planningSnapshotPath(ref.digest);
  const stat = await lstat(file).catch(error => { if (hasCode(error, 'ENOENT')) return null; throw error; });
  if (!stat) throw new Error(`规划快照引用 ${ref.digest.slice(0, 12)} 不存在：这一轮规划还没有以不可变快照发布，或快照已被清理。`);
  if (stat.isSymbolicLink() || !stat.isFile()) throw new Error(`规划快照引用 ${ref.digest.slice(0, 12)} 不是普通文件（可能是符号链接），已拒绝。`);
  if (stat.size > MAX_PLANNING_SNAPSHOT_BYTES) throw new Error(`规划快照引用 ${ref.digest.slice(0, 12)} 文件过大，已拒绝。`);
  let record: PlanningSnapshot;
  try { record = JSON.parse(await readFile(file, 'utf8')) as PlanningSnapshot; }
  catch { throw new Error(`规划快照引用 ${ref.digest.slice(0, 12)} 不是完整的快照文件，已拒绝。`); }
  if (!record || record.version !== PLANNING_SNAPSHOT_VERSION || typeof record.text !== 'string' || typeof record.project !== 'string'
    || typeof record.base !== 'string' || typeof record.transaction !== 'string' || typeof record.rel !== 'string'
    || typeof record.digest !== 'string' || !DIGEST.test(record.digest) || !safeRel(record.rel)) {
    throw new Error(`规划快照引用 ${ref.digest.slice(0, 12)} 的字段不完整，已拒绝。`);
  }
  // 重算覆盖项目、起点、事务、路径和正文；调用方即使带上被改过的绑定，旧引用也对不上。
  if (planningSnapshotDigest(record) !== record.digest || record.digest !== ref.digest) {
    throw new Error(`规划快照引用 ${ref.digest.slice(0, 12)} 的内容摘要对不上，快照被改动过，已拒绝。`);
  }
  const project = await realpath(ref.project).catch(() => '');
  if (!project || !samePath(record.project, project)) throw new Error('规划快照属于另一个项目，不能跨项目复用。');
  if (record.base !== ref.base) throw new Error('规划快照绑定的起点和这次派发选的起点不一致，未使用。');
  if (record.transaction !== ref.transaction) throw new Error('规划快照的事务标识和这次派发不一致，未使用。');
  if (record.rel !== ref.rel) throw new Error('规划快照不是这一份规划文件的快照，未使用。');
  return record;
}
