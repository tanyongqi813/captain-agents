import assert from 'node:assert/strict';
import { lstat, mkdir, readFile, readdir, rm, symlink, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { test } from 'node:test';
import type { TestContext } from 'node:test';
import { freezeAcceptedPatch, planAcceptedPatches, readAcceptedPatch } from '../src/core/accepted-patch.ts';
import { isWindows } from '../src/core/platform.ts';
import { diff, git } from '../src/core/worktree.ts';
import { context } from './helpers.ts';

async function fixture(t: TestContext) {
  const c = await context(t);
  const oldHome = process.env.XAGENTS_HOME;
  process.env.XAGENTS_HOME = c.home;
  t.after(() => { if (oldHome === undefined) delete process.env.XAGENTS_HOME; else process.env.XAGENTS_HOME = oldHome; });
  await c.git(['config', 'core.autocrlf', 'false']);
  await c.git(['config', 'core.filemode', 'false']);
  const store = join(c.home, 'accepted-patches');
  return {
    ...c,
    store,
    snapshot: (digest: string) => join(store, `${digest}.json`),
    capture: (base = c.base) => diff({ worktree: c.repo, base }),
    freeze: (resultPatch: string, startPatch = '', inherited: string[] = [], taskId = 'TASK-080') =>
      freezeAcceptedPatch({ repo: c.repo, base: c.base, taskId, attempt: '01', inherited, startPatch, resultPatch }),
  };
}

test('只冻结当次差异，普通 Git apply 可恢复二进制、删除、新增和模式', async t => {
  const c = await fixture(t);
  const modeFile = join(c.repo, 'mode.txt'), binaryFile = join(c.repo, '二进制.bin');
  await writeFile(modeFile, 'mode\n');
  await writeFile(binaryFile, Buffer.from([0, 1, 2, 255]));
  await c.git(['add', 'mode.txt', '二进制.bin']);
  await c.git(['commit', '-m', '补齐测试起点']);
  const base = await c.git(['rev-parse', 'HEAD']);

  await writeFile(join(c.repo, 'inherited.txt'), 'previous\n');
  const startPatch = await c.capture(base);
  await c.git(['update-index', '--chmod=+x', 'mode.txt']);
  await rm(join(c.repo, 'base.txt'));
  const binary = Buffer.from([0, 255, 2, 1, 0, 7, 128]);
  await writeFile(binaryFile, binary);
  await writeFile(join(c.repo, 'new file.txt'), 'new\n');
  const resultPatch = await c.capture(base);
  const input = { repo: c.repo, base, taskId: 'TASK-080', attempt: '01', inherited: ['a'.repeat(64), 'b'.repeat(64)], startPatch, resultPatch };
  const digest = await freezeAcceptedPatch(input);
  const record = await readAcceptedPatch(c.repo, digest);
  assert.deepEqual([record.digest, record.project, record.base, record.taskId, record.attempt, record.inherited],
    [digest, c.repo, base, input.taskId, input.attempt, input.inherited]);
  assert.doesNotMatch(record.patch, /inherited\.txt/);
  assert.match(record.patch, /old mode 100644\nnew mode 100755/);
  assert.match(record.patch, /GIT binary patch/);
  assert.notEqual(await freezeAcceptedPatch({ ...input, inherited: input.inherited.toReversed() }), digest);

  const plan = await planAcceptedPatches(c.repo, base, [digest]);
  assert.deepEqual(plan, { pending: [digest], integrated: [], patch: record.patch });
  const replay = join(c.temp, 'replay'), file = join(c.temp, 'rebuild.patch');
  await c.git(['worktree', 'add', '--detach', replay, base]);
  await writeFile(file, plan.patch);
  await git(replay, ['apply', '--check', '--', file]);
  await git(replay, ['apply', '--', file]);
  assert.deepEqual(await readFile(join(replay, '二进制.bin')), binary);
  assert.equal(await readFile(join(replay, 'new file.txt'), 'utf8'), 'new\n');
  await assert.rejects(lstat(join(replay, 'base.txt')), { code: 'ENOENT' });
  await assert.rejects(lstat(join(replay, 'inherited.txt')), { code: 'ENOENT' });
});

test('快照原子写一次，重复冻结返回原摘要，空补丁无需叠加', async t => {
  const c = await fixture(t);
  const [digest, again] = await Promise.all([c.freeze(''), c.freeze('')]);
  assert.equal(again, digest);
  assert.deepEqual(await readdir(c.store), [`${digest}.json`]);
  const before = await lstat(c.snapshot(digest));
  assert.equal(await c.freeze(''), digest);
  const after = await lstat(c.snapshot(digest));
  assert.deepEqual([after.ino, after.mtimeMs], [before.ino, before.mtimeMs]);
  assert.equal((await readAcceptedPatch(c.repo, digest)).patch, '');
  assert.deepEqual(await planAcceptedPatches(c.repo, c.base, [digest]), { pending: [], integrated: [digest], patch: '' });
  assert.deepEqual(await planAcceptedPatches(c.repo, c.base, []), { pending: [], integrated: [], patch: '' });
});

test('拒绝跨项目、项目子目录、坏摘要、坏文件和状态目录逃逸', async t => {
  const c = await fixture(t);
  const digest = await c.freeze('');
  const file = c.snapshot(digest);
  const other = join(c.temp, 'other'), subdir = join(c.repo, 'subdir');
  await c.git(['worktree', 'add', '--detach', other, c.base]);
  await mkdir(subdir);
  await assert.rejects(readAcceptedPatch(other, digest), /另一个项目/);
  await assert.rejects(readAcceptedPatch(subdir, digest), /根目录/);
  await assert.rejects(readAcceptedPatch(c.repo, '../outside'), /摘要/);
  await assert.rejects(planAcceptedPatches(c.repo, 'HEAD', [digest]), /完整的 Git 起点/);
  await assert.rejects(planAcceptedPatches(c.repo, c.base, [digest, digest]), /重复/);
  const original = await readFile(file, 'utf8');
  const changed = original.replace('"attempt":"01"', '"attempt":"02"');
  await writeFile(file, changed);
  await assert.rejects(readAcceptedPatch(c.repo, digest), /摘要/);
  await assert.rejects(c.freeze(''), /拒绝覆盖/);
  assert.equal(await readFile(file, 'utf8'), changed);
  await rm(file);
  await mkdir(file);
  await assert.rejects(readAcceptedPatch(c.repo, digest), /普通文件/);
  await rm(c.store, { recursive: true });
  const outside = join(c.temp, 'outside');
  await mkdir(outside);
  await writeFile(join(outside, `${digest}.json`), original);
  await symlink(outside, c.store, isWindows ? 'junction' : 'dir');
  await assert.rejects(readAcceptedPatch(c.repo, digest), /普通目录/);
  await assert.rejects(c.freeze(''), /普通目录/);
  assert.deepEqual(await readdir(outside), [`${digest}.json`]);
});

test('快照文件是符号链接时拒绝读取和重写', { skip: isWindows && 'Windows 文件符号链接需要开发者模式或管理员权限' }, async t => {
  const c = await fixture(t);
  const digest = await c.freeze('');
  const file = c.snapshot(digest), outside = join(c.temp, 'outside.json');
  await writeFile(outside, await readFile(file));
  await rm(file);
  await symlink(outside, file);
  await assert.rejects(readAcceptedPatch(c.repo, digest), /普通文件/);
  await assert.rejects(c.freeze(''), /普通文件/);
  assert.ok((await lstat(file)).isSymbolicLink());
});

test('让 Git 拒绝逃出项目的补丁路径，冻结失败不发布快照', async t => {
  const c = await fixture(t);
  for (const path of ['../outside.txt', 'subdir/../../outside.txt', '.git/config']) {
    const bad = `diff --git a/${path} b/${path}\nnew file mode 100644\n--- /dev/null\n+++ b/${path}\n@@ -0,0 +1 @@\n+escape\n`;
    await assert.rejects(c.freeze(bad), /Git 操作失败/);
    await assert.rejects(c.freeze('', bad), /Git 操作失败/);
  }
  await assert.rejects(lstat(c.store), { code: 'ENOENT' });
  await assert.rejects(lstat(join(c.temp, 'outside.txt')), { code: 'ENOENT' });
  assert.equal(await c.git(['status', '--porcelain']), '');
});

test('按顺序叠加同一路径的补丁，分次提交后逐步收缩', async t => {
  const c = await fixture(t);
  const path = join(c.repo, 'base.txt');
  await writeFile(path, 'first\n');
  const firstPatch = await c.capture();
  const first = await c.freeze(firstPatch);
  await writeFile(path, 'second\n');
  const second = await c.freeze(await c.capture(), firstPatch, [first], 'TASK-081');
  await assert.rejects(planAcceptedPatches(c.repo, c.base, [second, first]), /停止重建/);
  const both = await planAcceptedPatches(c.repo, c.base, [first, second]);
  assert.deepEqual(both.pending, [first, second]);
  assert.deepEqual(both.integrated, []);
  assert.match(both.patch, /\+second/);
  assert.doesNotMatch(both.patch, /first/);

  // 后续补丁把前序改动改回原样时，仍要按序应用，合成结果才是空的。
  const revert = await c.freeze('', firstPatch, [first], 'TASK-082');
  assert.deepEqual(await planAcceptedPatches(c.repo, c.base, [first, revert]),
    { pending: [first, revert], integrated: [], patch: '' });
  await writeFile(path, 'first\n');
  await c.git(['add', 'base.txt']);
  await c.git(['commit', '-m', '主人提交第一份内容']);
  const moved = await c.git(['rev-parse', 'HEAD']);
  assert.deepEqual(await planAcceptedPatches(c.repo, moved, [first, second]), {
    pending: [second], integrated: [first], patch: (await readAcceptedPatch(c.repo, second)).patch,
  });
  await writeFile(path, 'second\n');
  await c.git(['add', 'base.txt']);
  await c.git(['commit', '-m', '后续内容覆盖前序内容']);
  const full = await c.git(['rev-parse', 'HEAD']);
  assert.deepEqual(await planAcceptedPatches(c.repo, full, [first, second]),
    { pending: [], integrated: [first, second], patch: '' });
  await assert.rejects(planAcceptedPatches(c.repo, full, [second, first]), /停止重建/);
});

test('一次提交完整链时收缩，只匹配一条路径或中间内容接不上时停止', async t => {
  const c = await fixture(t);
  const shared = join(c.repo, 'base.txt');
  await writeFile(shared, 'first\n');
  await writeFile(join(c.repo, 'added.txt'), 'added\n');
  const firstPatch = await c.capture();
  const first = await c.freeze(firstPatch);
  await writeFile(shared, 'different\n');
  const disconnectedStart = await c.capture();
  await writeFile(shared, 'second\n');
  const result = await c.capture();
  const second = await c.freeze(result, firstPatch, [first], 'TASK-081');
  const disconnected = await c.freeze(result, disconnectedStart, [first], 'TASK-081');

  await c.git(['add', 'base.txt']);
  await c.git(['commit', '-m', '只提交一条路径的最终内容']);
  const partial = await c.git(['rev-parse', 'HEAD']);
  await assert.rejects(planAcceptedPatches(c.repo, partial, [first, second]), /一部分，已停止重建/);

  await c.git(['add', 'added.txt']);
  await c.git(['commit', '--amend', '-m', '在一次提交里包含整条链']);
  const full = await c.git(['rev-parse', 'HEAD']);
  assert.deepEqual(await planAcceptedPatches(c.repo, full, [first, second]),
    { pending: [], integrated: [first, second], patch: '' });
  await assert.rejects(planAcceptedPatches(c.repo, full, [first, disconnected]), /停止重建/);

  const snapshot = c.snapshot(second);
  const original = await readFile(snapshot, 'utf8');
  await writeFile(snapshot, original.replace('"attempt":"01"', '"attempt":"02"'));
  await assert.rejects(planAcceptedPatches(c.repo, full, [first, second]), /内容与摘要对不上/);
});

test('链上一条路径复原且另一条路径有净改动时仍可收缩', async t => {
  const c = await fixture(t);
  const shared = join(c.repo, 'base.txt');
  const original = await readFile(shared);
  await writeFile(shared, 'first\n');
  const firstPatch = await c.capture();
  const first = await c.freeze(firstPatch);
  await writeFile(shared, original);
  await writeFile(join(c.repo, 'added.txt'), 'added\n');
  const second = await c.freeze(await c.capture(), firstPatch, [first], 'TASK-081');

  await c.git(['add', 'added.txt']);
  await c.git(['commit', '-m', '提交整条链的净改动']);
  const full = await c.git(['rev-parse', 'HEAD']);
  assert.deepEqual(await planAcceptedPatches(c.repo, full, [first, second]),
    { pending: [], integrated: [first, second], patch: '' });
});

test('部分提交或同文件内容冲突时停止，保留工作区、实际索引、分支和现有副本', async t => {
  const c = await fixture(t);
  const file = join(c.repo, 'base.txt'), extra = join(c.repo, 'added.txt');
  await writeFile(file, 'accepted\n');
  await writeFile(extra, 'added\n');
  const patch = await c.capture();
  const digest = await c.freeze(patch);
  await c.git(['add', 'base.txt']);
  await c.git(['commit', '-m', '只提交一部分']);
  const partial = await c.git(['rev-parse', 'HEAD']);
  await c.git(['add', 'added.txt']);
  await c.git(['commit', '-m', '提交剩余部分']);
  const full = await c.git(['rev-parse', 'HEAD']);
  assert.deepEqual(await planAcceptedPatches(c.repo, full, [digest]), { pending: [], integrated: [digest], patch: '' });
  await writeFile(file, 'different\n');
  await c.git(['add', 'base.txt']);
  await c.git(['commit', '-m', '同一路径的不同内容']);
  const conflict = await c.git(['rev-parse', 'HEAD']);
  const copy = join(c.temp, 'existing-worktree');
  await c.git(['worktree', 'add', '--detach', copy, c.base]);
  await writeFile(join(copy, 'base.txt'), 'existing worktree\n');

  await writeFile(file, 'staged\n');
  await c.git(['add', 'base.txt']);
  await writeFile(file, 'unstaged\n');
  await writeFile(join(c.repo, 'untracked.txt'), 'untracked\n');
  const refs = await c.git(['show-ref']);
  const status = await c.git(['status', '--porcelain']);
  const indexPath = join(c.repo, '.git', 'index');
  const index = await readFile(indexPath);
  const objects = await c.git(['count-objects', '-v']);
  assert.deepEqual(await planAcceptedPatches(c.repo, c.base, [digest]), { pending: [digest], integrated: [], patch: (await readAcceptedPatch(c.repo, digest)).patch });
  await assert.rejects(planAcceptedPatches(c.repo, partial, [digest]), /一部分，已停止重建/);
  await assert.rejects(planAcceptedPatches(c.repo, conflict, [digest]), /冲突.*已停止重建/);
  await assert.rejects(planAcceptedPatches(c.repo, c.base, [digest, 'f'.repeat(64)]), { code: 'ENOENT' });
  assert.equal(await readFile(file, 'utf8'), 'unstaged\n');
  assert.equal(await readFile(join(c.repo, 'untracked.txt'), 'utf8'), 'untracked\n');
  assert.equal(await readFile(join(copy, 'base.txt'), 'utf8'), 'existing worktree\n');
  assert.deepEqual(await readFile(indexPath), index);
  assert.equal(await c.git(['status', '--porcelain']), status);
  assert.equal(await c.git(['show-ref']), refs);
  assert.equal(await c.git(['count-objects', '-v']), objects);
});

test('同名目录挡住待新增文件时由临时索引报冲突', async t => {
  const c = await fixture(t);
  const path = join(c.repo, 'same');
  await writeFile(path, 'added file\n');
  const digest = await c.freeze(await c.capture());
  await rm(path);
  await mkdir(path);
  await writeFile(join(path, 'child.txt'), 'existing child\n');
  await c.git(['add', 'same']);
  await c.git(['commit', '-m', '起点已有同名目录']);
  await assert.rejects(planAcceptedPatches(c.repo, await c.git(['rev-parse', 'HEAD']), [digest]), /已停止重建/);
  assert.equal(await readFile(join(path, 'child.txt'), 'utf8'), 'existing child\n');
  assert.equal(await c.git(['status', '--porcelain']), '');
});
