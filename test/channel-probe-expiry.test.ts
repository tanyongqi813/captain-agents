import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { mkdtemp, readFile, readdir, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { withLock } from '../src/core/fsx.ts';
import { issueProbeApproval, runApprovedChannelProbe } from '../src/core/channel-probe-consent.ts';
import type { runChannelProbe } from '../src/core/channel-probe.ts';

const input = { command: { file: process.execPath, args: ['-e', 'process.exit(0)'] }, model: null, version: null };
const manual = { actor: 'owner', trigger: 'manual' } as const;
async function context(t: import('node:test').TestContext) {
  const dir = await mkdtemp(join(tmpdir(), 'probe-expiry-'));
  t.after(() => rm(dir, { recursive: true, force: true }));
  const token = await issueProbeApproval(dir, input, manual, 1000);
  const digest = createHash('sha256').update(token).digest('hex');
  return { dir, token, file: join(dir, digest + '.json'), lock: join(dir, digest + '.lock') };
}
test('审批调用时有效，等待真实文件锁后过期：零执行且不重建审批', async t => {
  const c = await context(t); let wall = 1000, calls = 0;
  t.mock.method(Date, 'now', () => wall);
  let release!: () => void, acquired!: () => void;
  const ready = new Promise<void>(r => { acquired = r; });
  const holding = withLock(c.lock, async () => { acquired(); await new Promise<void>(r => { release = r; }); });
  await ready;
  const run: typeof runChannelProbe = async () => { calls++; throw Error('不应启动'); };
  // 即刻捕获拒绝，避免异步锁释放时出现未处理拒绝。
  const rejected = assert.rejects(runApprovedChannelProbe(c.dir, c.token, input, manual, run));
  wall = 301000; release(); await holding; await rejected;
  assert.equal(calls, 0); assert.equal(JSON.parse(await readFile(c.file, 'utf8')).state, 'ready');
});
test('消费落盘后过期/时钟回退：已消费不恢复、零执行', async t => {
  for (const finalWall of [301000, 999]) {
    const c = await context(t); let reads = 0, calls = 0;
    // 生产入口不传时间。入口采样、锁截止、锁内检查仍有效，消费之后才跳变。
    const mocked = t.mock.method(Date, 'now', () => ++reads < 4 ? 1000 : finalWall);
    const run: typeof runChannelProbe = async () => { calls++; throw Error('不应启动'); };
    await assert.rejects(runApprovedChannelProbe(c.dir, c.token, input, manual, run));
    mocked.mock.restore();
    assert.equal(calls, 0); assert.equal(JSON.parse(await readFile(c.file, 'utf8')).state, 'consumed');
  }
});
test('发放时间溢出：零登记文件', async t => {
  const dir = await mkdtemp(join(tmpdir(), 'probe-overflow-'));
  t.after(() => rm(dir, { recursive: true, force: true }));
  await assert.rejects(issueProbeApproval(dir, input, manual, Number.MAX_SAFE_INTEGER));
  assert.deepEqual(await readdir(dir), []);
});
test('生产路径在有效期内时钟回退：真正启动门拒绝，已消费不恢复', async t => {
  const c = await context(t);
  let wall = 10_000;
  t.mock.method(Date, 'now', () => wall);
  let entered = 0, started = 0;
  const run: typeof runChannelProbe = async (_cmd, opts) => {
    entered++;
    wall = 8_000;
    await opts!.authorizeSpawn!(() => { started++; });
    throw new Error('不应启动');
  };
  await assert.rejects(runApprovedChannelProbe(c.dir, c.token, input, manual, run), /没有有效的单次手动审批/);
  assert.equal(entered, 1);
  assert.equal(started, 0);
  assert.equal(JSON.parse(await readFile(c.file, 'utf8')).state, 'consumed');
});
test('生产路径走过有效时限：真正启动门拒绝，已消费不恢复', async t => {
  const c = await context(t);
  t.mock.method(Date, 'now', () => 20_000);
  let mono = 0;
  t.mock.method(performance, 'now', () => mono);
  let started = 0;
  const run: typeof runChannelProbe = async (_cmd, opts) => {
    mono = 300_000;
    await opts!.authorizeSpawn!(() => { started++; });
    throw new Error('不应启动');
  };
  await assert.rejects(runApprovedChannelProbe(c.dir, c.token, input, manual, run), /没有有效的单次手动审批/);
  assert.equal(started, 0);
  assert.equal(JSON.parse(await readFile(c.file, 'utf8')).state, 'consumed');
});
test('生产入口采样后早期墙钟回退：仍在有效期也零执行、未消费', async t => {
  const dir = await mkdtemp(join(tmpdir(), 'probe-early-rollback-'));
  t.after(() => rm(dir, { recursive: true, force: true }));
  const token = await issueProbeApproval(dir, input, manual, 10_000);
  const file = join(dir, createHash('sha256').update(token).digest('hex') + '.json');
  let reads = 0;
  t.mock.method(Date, 'now', () => ++reads === 1 ? 20_000 : 18_000);
  let calls = 0, started = 0;
  const run: typeof runChannelProbe = async (_cmd, opts) => {
    calls++;
    await opts!.authorizeSpawn!(() => { started++; });
    throw new Error('不应启动');
  };
  await assert.rejects(runApprovedChannelProbe(dir, token, input, manual, run), /没有有效的单次手动审批/);
  assert.equal(calls, 0);
  assert.equal(started, 0);
  assert.equal(JSON.parse(await readFile(file, 'utf8')).state, 'ready');
});
test('显式时间与墙钟接近时仍用独立时钟', async t => {
  const c = await context(t);
  let wall = 5_000;
  const mocked = t.mock.method(Date, 'now', () => wall);
  let started = 0;
  const run: typeof runChannelProbe = async (_cmd, opts) => {
    wall = 400_000;
    await opts!.authorizeSpawn!(() => { started++; });
    return { outcome: 'success', startedAt: 't', endedAt: 't', exitCode: 0, firstEventMs: null, toolStartedMs: null, toolCompletedMs: null, resultMs: null, resultVerified: true, bytes: 0, cleanupFailed: false, model: null, version: null, usage: null };
  };
  await runApprovedChannelProbe(c.dir, c.token, input, manual, run, 5_000);
  mocked.mock.restore();
  assert.equal(started, 1);
  assert.equal(JSON.parse(await readFile(c.file, 'utf8')).state, 'consumed');
});
test('显式时间只早 1ms，墙钟落在签发点也拒绝且未消费', async t => {
  const c = await context(t);
  t.mock.method(Date, 'now', () => 1_000);
  let calls = 0;
  const run: typeof runChannelProbe = async () => { calls++; throw new Error('不应启动'); };
  await assert.rejects(runApprovedChannelProbe(c.dir, c.token, input, manual, run, 999), /没有有效的单次手动审批/);
  assert.equal(calls, 0);
  assert.equal(JSON.parse(await readFile(c.file, 'utf8')).state, 'ready');
});
