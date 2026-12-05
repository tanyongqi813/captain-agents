import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { mkdtemp, readFile, readdir, rm, mkdir, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { channelProbeActions } from '../app/main/channel-probe-bridge.ts';
import { issueProbeApproval, runApprovedChannelProbe } from '../src/core/channel-probe-consent.ts';
import { PROBE_READBACK } from '../src/core/channel-probe.ts';

async function homeOf(t: import('node:test').TestContext) {
  const dir = await mkdtemp(join(tmpdir(), 'probe-desktop-'));
  t.after(() => rm(dir, { recursive: true, force: true }));
  return dir;
}

test('确认参数不是 true 时零签发、零启动', async t => {
  const home = await homeOf(t);
  let issues = 0;
  const actions = channelProbeActions({
    home: () => home,
    issue: async () => { issues++; throw new Error('不应签发'); },
  });
  for (const args of [[], [null], [false], ['true'], [{ confirmed: false }], [{ confirmed: 'true' }], [{ confirmed: true, path: '/tmp/secret' }], [{ confirmed: true }, false]]) {
    await assert.rejects(actions.run(args), /没有确认/);
  }
  assert.equal(issues, 0);
  assert.deepEqual(await readdir(home), []);
});

test('一次确认只签发一次；退出取消未启动的探测并等待收尾', async t => {
  const home = await homeOf(t);
  let issues = 0;
  let release!: () => void;
  const gate = new Promise<void>(resolve => { release = resolve; });
  const actions = channelProbeActions({
    home: () => home,
    issue: async (store, input, decision) => {
      issues++;
      const token = await issueProbeApproval(store, input, decision);
      await gate;
      return token;
    },
  });
  const first = actions.run([{ confirmed: true }]);
  await assert.rejects(actions.run([{ confirmed: true }]), /正在进行/);
  assert.equal(issues, 1);
  actions.stop();
  release();
  await assert.rejects(first, /已取消/);
  await actions.settled();
  assert.equal(issues, 1);
});

test('确认后只启动固定 Node 替身，生产不传时间，结果不含路径、命令或令牌', async t => {
  const home = await homeOf(t);
  const before = (await readdir(tmpdir())).filter(name => name.startsWith('xagents-offline-probe-'));
  let issueArgs = 0, runArgs = 0;
  let command: { file: string; args: string[] } | undefined;
  const actions = channelProbeActions({
    home: () => home,
    issue: async function (store, input, decision) {
      issueArgs = arguments.length;
      return issueProbeApproval(store, input, decision);
    },
    run: async function (store, token, input, action, runner) {
      runArgs = arguments.length;
      return runApprovedChannelProbe(store, token, input, action, (cmd, opts) => {
        command = { file: cmd.file, args: [...cmd.args] };
        return runner(cmd, opts);
      });
    },
  });
  const view = await actions.run([{ confirmed: true }]);
  assert.equal(issueArgs, 3);
  assert.equal(runArgs, 5);
  assert.equal(command?.file, process.execPath);
  assert.deepEqual(command?.args, ['-e', PROBE_READBACK]);
  assert.deepEqual(view, { outcome: 'success', firstEventMs: view.firstEventMs, resultMs: view.resultMs });
  assert.equal(typeof view.resultMs, 'number');
  assert.deepEqual(Object.keys(view).sort(), ['firstEventMs', 'outcome', 'resultMs']);
  const text = JSON.stringify(view);
  assert.equal(text.includes('probe-input'), false);
  assert.equal(text.includes(PROBE_READBACK), false);
  assert.equal(text.includes(process.execPath), false);
  const files = (await readdir(join(home, 'channel-probe'))).filter(name => name.endsWith('.json'));
  assert.equal(files.length, 1);
  const raw = await readFile(join(home, 'channel-probe', files[0]), 'utf8');
  assert.equal(JSON.parse(raw).state, 'consumed');
  assert.equal(raw.includes(PROBE_READBACK), false);
  assert.equal(raw.includes('cursor'), false);
  const after = (await readdir(tmpdir())).filter(name => name.startsWith('xagents-offline-probe-'));
  assert.deepEqual(after, before);
});

test('坏审批零启动，原文件不被覆盖', async t => {
  const home = await homeOf(t);
  const token = 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa';
  let starts = 0;
  const actions = channelProbeActions({
    home: () => home,
    issue: async store => {
      await mkdir(store, { recursive: true });
      await writeFile(join(store, createHash('sha256').update(token).digest('hex') + '.json'), '{bad');
      return token;
    },
    run: (store, approval, input, action, runner) => runApprovedChannelProbe(store, approval, input, action, async (cmd, opts) => {
      starts++;
      return runner(cmd, opts);
    }),
  });
  await assert.rejects(actions.run([{ confirmed: true }]), /没有完成|没有有效的单次手动审批/);
  assert.equal(starts, 0);
  const file = join(home, 'channel-probe', createHash('sha256').update(token).digest('hex') + '.json');
  assert.equal(await readFile(file, 'utf8'), '{bad');
});

test('带路径的失败原因不会原样返回', async t => {
  const home = await homeOf(t);
  const actions = channelProbeActions({
    home: () => home,
    run: async () => { throw new Error('读不到 /Users/secret/id_rsa'); },
  });
  await assert.rejects(actions.run([{ confirmed: true }]), { message: '这次离线探测没有完成。' });
});
