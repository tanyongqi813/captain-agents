import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { context, exec, root, until } from './helpers.ts';
import { advanceProgress, initialProgress } from '../src/core/execution-progress.ts';
import type { ProgressEvent } from '../src/core/execution-progress.ts';
import { cursorStallDurations, cursorStallTick, recordCursorStallStop, recordCursorStallTick, startCursorStall } from '../src/core/execution-guard-runtime.ts';
import { finishCursorStallRecord, readCursorStallRecord } from '../src/core/job.ts';
import type { Job } from '../src/core/job.ts';

function observation() {
  let state = initialProgress({ at: 0, asleepMs: 0 });
  return (at: number, event?: ProgressEvent, asleepMs = state.clock.asleepMs) => ({
    state: state = advanceProgress(state, { at, asleepMs }, event, 'a'.repeat(32)),
    unavailable: false, backlog: false, ended: false,
  });
}

test('告警档只警告，试行档需要清醒的五分钟连续观察；缺失、积压、不完整与退出均不触发', () => {
  for (const mode of ['warn', 'trial-stop'] as const) {
    const sample = observation();
    let state = startCursorStall(mode, 'sample', 1);
    const tick = (obs: ReturnType<typeof sample> | null, exited = false) => {
      const result = cursorStallTick(mode, state, obs, exited);
      state = result.state;
      return result;
    };
    assert.equal(tick(sample(899_999, undefined, 300_000)).warnings.length, 0);
    assert.deepEqual(tick(sample(900_000)).warnings.map(row => row.reason), ['first-event-wait']);
    assert.equal(tick(sample(1_200_000, undefined, 600_000)).stop, undefined);
    assert.equal(tick(null).stop, undefined);
    assert.equal(tick({ ...sample(1_500_000), backlog: true }).stop, undefined);
    const incomplete = sample(1_600_000);
    incomplete.state = { ...incomplete.state, incomplete: true };
    assert.deepEqual(tick(incomplete).recovered, []);
    assert.equal(tick({ ...sample(1_800_000), unavailable: true }).stop, undefined);
    assert.equal(tick(sample(1_900_000)).warnings.length, 0, '盲区结束后恢复观察，不重复发同一条警告');
    assert.equal(tick(sample(2_199_999)).stop, undefined);
    const exited = cursorStallTick(mode, state, sample(2_200_000), true);
    assert.equal(exited.stop, undefined);
    assert.deepEqual(exited.recovered, []);
    assert.equal(cursorStallTick(mode, state, { ...sample(2_200_000), ended: true }).stop, undefined);
    assert.equal(tick(sample(2_200_000)).stop?.reason, mode === 'trial-stop' ? 'first-event-wait' : undefined);
  }
});

test('读取完成才解除本次读取警告，下一次读取重新计算门槛和宽限', () => {
  const sample = observation();
  let state = startCursorStall('trial-stop', 'sample', 3);
  const tick = (at: number, event?: ProgressEvent) => {
    const result = cursorStallTick('trial-stop', state, sample(at, event));
    state = result.state;
    return result;
  };
  const start = (id: string) => ({ kind: 'start', id, operation: 'read', path: 'secret.txt' } as const);
  tick(1, start('first'));
  assert.equal(tick(900_000).warnings.length, 0);
  assert.deepEqual(tick(900_001).warnings.map(row => row.reason), ['unfinished-read']);
  assert.deepEqual(tick(970_001, { kind: 'result', id: 'unrelated', success: true }).recovered, []);
  assert.deepEqual(tick(1_199_999, { kind: 'end', id: 'first', success: null }).recovered, ['unfinished-read']);
  tick(1_200_000, start('second'));
  assert.equal(tick(2_100_000).warnings[0].awakeMs, 900_000);
  assert.equal(tick(2_399_999).stop, undefined);
  assert.equal(tick(2_400_000).stop?.round, 3);
});

test('反复读取只警告；窗口里无同样的读取后解除，同一原因再发会留下新记录', () => {
  const sample = observation();
  let state = startCursorStall('trial-stop', 'sample', 1);
  const tick = (at: number, event?: ProgressEvent) => {
    const result = cursorStallTick('trial-stop', state, sample(at, event));
    state = result.state;
    return result;
  };
  for (const base of [0, 400_000]) {
    for (let i = 1; i <= 5; i++) {
      const id = `read-${base}-${i}`;
      const result = tick(base + 1, { kind: 'start', id, operation: 'read', path: 'private.txt' });
      assert.equal(result.warnings[0]?.reason, i === 5 ? 'repeated-read' : undefined);
      tick(base + 1, { kind: 'end', id, success: true });
    }
    assert.equal(tick(base + 300_001).stop, undefined);
    assert.deepEqual(tick(base + 300_002).recovered, ['repeated-read']);
  }
});

function queued(id: string, who: string, repo: string, worktree = repo): Job {
  return { id, batch: id, project: '测试', repo, base: 'HEAD', worktree, branch: '', who, model: '', effort: 'high',
    mode: 'workspace-write', kind: '实现', title: '试行看管', summary: '', state: 'queued', created: new Date().toISOString() };
}

test('历史全任务限 32 条并累计截断；现行警告和停止标记按轮次读取', () => {
  const job = { ...queued('sample', 'cursor-grok', ''), state: 'running' } as Job;
  for (let round = 1; round <= 40; round++) {
    job.resume = { round, prompt: 'prompt.md' };
    const tick = cursorStallTick('warn', startCursorStall('warn', job.id, round), observation()(600_000));
    recordCursorStallTick(job, round, tick);
  }
  job.cursorStallStop = { round: 39, reason: 'unfinished-read', at: new Date().toISOString() };
  job.stopRequested = true;
  const view = readCursorStallRecord(job);
  assert.equal(view.round, 40);
  assert.equal(view.truncated, 8);
  assert.equal(view.history.length, 32);
  assert.equal(view.history[0].round, 9);
  assert.equal(view.history[0].result, 'unconfirmed');
  assert.deepEqual(view.current.map(row => row.round), [40]);
  assert.equal(view.stop, null);
  assert.deepEqual(Object.keys(view.current[0]).sort(), ['at', 'awakeMs', 'reason', 'result', 'round']);
});

test('配置缺省和未知值按关，非法设置不写，合法修改保留其他配置', async t => {
  const c = await context(t, false);
  const probe = await exec(process.execPath, ['--input-type=module', '-e', `
import assert from 'node:assert/strict';
import { readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { readCursorStallMode, setCursorStallMode, writeSettings } from './src/core/settings.ts';
const config = join(process.env.XAGENTS_HOME, 'config.json');
assert.equal(await readCursorStallMode(), 'off');
const original = '{"cursorStallMode":"unknown","other":{"nested":true}}';
await writeFile(config, original);
assert.equal(await readCursorStallMode(), 'off');
await assert.rejects(setCursorStallMode('bad'));
assert.equal(await readFile(config, 'utf8'), original);
for (const mode of ['off', 'warn', 'trial-stop']) {
  await Promise.all([setCursorStallMode(mode), writeSettings({ notifications: false })]);
  assert.equal(await readCursorStallMode(), mode);
  const saved = JSON.parse(await readFile(config, 'utf8'));
  assert.deepEqual(saved.other, { nested: true });
  assert.equal(saved.notifications, false);
}
`], root, c.env);
  assert.equal(probe.code, 0, probe.stderr);
});

test('真实 runner 用离线替身覆盖三档、其他通道、自然退出和故障收尾，停手前落盘且只停自己的树', { timeout: 45000 }, async t => {
  const c = await context(t);
  assert.equal((await c.add()).code, 0);
  const fake = join(c.temp, 'guard-worker.mjs'), runner = join(c.temp, 'guard-runner.mjs');
  const advance = join(c.temp, 'advance-clock');
  const runnerUrl = new URL('../src/core/runner.ts', import.meta.url).href;
  await writeFile(fake, `
import { spawn } from 'node:child_process';
import { existsSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
const [dir, id] = process.argv.slice(2);
if (id === 'tree') {
  let tick = 0;
  setInterval(() => writeFileSync('tree-tick', String(++tick)), 25);
} else {
  if (id === 'trial') spawn(process.execPath, [process.argv[1], dir, 'tree'], { stdio: 'ignore' });
  writeFileSync('proof.txt', '保留改动 ' + id);
  console.log(JSON.stringify({ type: 'result', result: '保留报告 ' + id }));
  if (id === 'partial') process.stdout.write('{"type":"system"');
  let tick = 0;
  setInterval(() => {
    if (existsSync(join(dir, 'release'))) process.exit(0);
    writeFileSync(join(dir, 'heartbeat'), String(++tick));
  }, 25);
}
`);
  await writeFile(runner, `
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import fs from 'node:fs/promises';
import { syncBuiltinESMExports } from 'node:module';
import { join } from 'node:path';
import { setTimeout as sleep } from 'node:timers/promises';
import { runWorker } from ${JSON.stringify(runnerUrl)};
const [id, dir, clock] = process.argv.slice(2);
let at = Date.now(), simulated = 0, hit = false;
if (id === 'write-failure') {
  const rename = fs.rename;
  let failed = false;
  fs.rename = async (from, to) => {
    if (!failed && to === join(dir, 'job.json') && JSON.parse(readFileSync(from, 'utf8')).cursorStallStop) {
      failed = true;
      throw new Error('替身停止意图落盘失败');
    }
    return rename(from, to);
  };
  syncBuiltinESMExports();
}
const kill = process.kill.bind(process);
process.kill = (pid, signal) => {
  if (!hit && ['trial', 'fatal', 'write-failure'].includes(id) && (signal === 'SIGTERM' || signal === 'SIGKILL')) {
    const job = JSON.parse(readFileSync(join(dir, 'job.json'), 'utf8'));
    if (job.workerPid && Math.abs(pid) === job.workerPid) {
      hit = true;
      writeFileSync(join(dir, 'at-signal.json'), JSON.stringify({ state: job.state, stop: job.cursorStallStop, requested: job.stopRequested }));
      if (id === 'fatal') process.emit('uncaughtException', new Error('替身看管故障'));
    }
  }
  return kill(pid, signal);
};
await runWorker(id, { now: () => at, waitForPoll: async signal => {
  await sleep(40, undefined, { signal });
  if (existsSync(clock) && existsSync(join(dir, 'heartbeat')) && simulated < 1_000_000) { at += 50_000; simulated += 50_000; }
}});
`);
  const launch = async (id: string, mode: 'off' | 'warn' | 'trial-stop', who = 'cursor-grok') => {
    const worktree = join(c.temp, id), dir = join(c.home, 'jobs', id);
    await c.git(['worktree', 'add', '--detach', worktree]);
    await mkdir(dir, { recursive: true });
    await writeFile(join(c.home, 'config.json'), JSON.stringify({ cursorStallMode: mode, keepAwake: false }));
    const job: Job = { ...queued(id, who, c.repo, worktree),
      command: { file: process.execPath, args: [fake, dir, id], env: {}, stdin: 'ignore', output: 'run.log' } };
    if (who === 'codex') await writeFile(join(dir, 'final.md'), '保留报告 ' + id);
    await writeFile(join(dir, 'job.json'), JSON.stringify(job));
    const result = exec(process.execPath, [runner, id, dir, advance], root, { ...c.env, XAGENTS_FAKE_WORKER: fake });
    const file = (name: string) => readFile(join(dir, name), 'utf8');
    const read = async () => JSON.parse(await file('job.json')) as Job;
    await until(() => file('heartbeat').catch(() => ''), Boolean);
    return { result, dir, read, file, worktree };
  };
  const off = await launch('off', 'off');
  const warn = await launch('warn', 'warn');
  const other = await launch('other', 'trial-stop', 'codex');
  const partial = await launch('partial', 'trial-stop');
  const trial = await launch('trial', 'trial-stop');
  const fatal = await launch('fatal', 'trial-stop');
  const writeFailure = await launch('write-failure', 'trial-stop');
  const treeTick = () => readFile(join(trial.worktree, 'tree-tick'), 'utf8');
  await until(() => treeTick().catch(() => ''), Boolean);
  await writeFile(advance, '');
  await until(warn.read, job => readCursorStallRecord(job).current.length === 1);
  for (const job of [trial, fatal, writeFailure]) {
    const fault = job !== trial;
    const ended = await until(job.read, current => current.state === 'stopped');
    const result = await job.result;
    assert.equal(result.code, fault ? 1 : 0, result.stderr);
    const intent = readCursorStallRecord(ended).stop;
    assert.equal(intent?.patchArchived, true);
    const { patchArchived, ...beforeArchive } = intent!;
    assert.deepEqual(JSON.parse(await job.file('at-signal.json')), job === writeFailure
      ? { state: 'running' }
      : { state: 'running', stop: beforeArchive, requested: true });
    assert.equal(intent?.reason, 'first-event-wait');
    assert.equal(ended.termination, 'stalled');
    assert.equal(ended.cursorStall?.history[0].result, fault ? 'stop-requested' : 'stopped');
    assert.equal(result.stderr.match(/Cursor 停滞警告/g)?.length, 1);
    assert.match(await job.file('report.md'), /保留报告/);
    assert.match(await job.file('diff.patch'), /proof\.txt/);
    if (job === writeFailure) assert.match(ended.error!, /停止意图落盘失败/);
  }
  const stoppedAt = await treeTick(), heartbeat = Number(await other.file('heartbeat'));
  await until(() => other.file('heartbeat').then(Number), tick => tick - heartbeat > 5);
  assert.equal(await treeTick(), stoppedAt);
  for (const job of [off, warn, other, partial]) {
    assert.equal((await job.read()).state, 'running');
    await writeFile(join(job.dir, 'release'), '');
    const result = await job.result;
    assert.equal(result.code, 0, result.stderr);
    const ended = await job.read();
    assert.equal(ended.state, 'done', ended.error);
    assert.equal(ended.cursorStallStop, undefined);
    if (job === warn) {
      assert.equal(ended.cursorStall?.history[0].result, 'unconfirmed');
      assert.equal(result.stderr.match(/Cursor 停滞警告/g)?.length, 1);
    } else assert.equal(ended.cursorStall, undefined);
  }
});

test('历史保留触发时长和可信恢复、停手意图、未确认退出的清醒时长', () => {
  const session = () => {
    const sample = observation();
    const job: Job = { ...queued('sample', 'cursor-grok', ''), state: 'running' };
    let state = startCursorStall('trial-stop', job.id, 1);
    const tick = (obs: ReturnType<typeof sample> | null) => {
      const result = cursorStallTick('trial-stop', state, obs);
      state = result.state;
      if (result.warnings.length || result.closed.length || result.stop) recordCursorStallTick(job, 1, result);
      if (result.stop) recordCursorStallStop(job, result.stop);
    };
    const history = () => readCursorStallRecord(job).history.map(({ result, awakeMs, finalAwakeMs }) =>
      [result, awakeMs, finalAwakeMs ?? awakeMs]);
    const exit = () => finishCursorStallRecord(job, false, cursorStallDurations(state));
    return { sample, tick, history, job, exit };
  };
  const recovered = session();
  recovered.tick(recovered.sample(10_000, { kind: 'start', id: 'private-tool', operation: 'read', path: 'private.txt' }));
  recovered.tick(recovered.sample(910_000));
  recovered.tick(recovered.sample(1_230_000, { kind: 'end', id: 'private-tool', success: true }, 200_000));
  assert.deepEqual(recovered.history(), [['recovered', 900_000, 1_020_000]]);
  assert.doesNotMatch(JSON.stringify(recovered.job.cursorStall), /private-tool|private\.txt/);

  const stopped = session();
  stopped.tick(stopped.sample(600_000));
  stopped.tick(stopped.sample(1_200_000, undefined, 300_000));
  assert.deepEqual(stopped.history(), [['stop-requested', 600_000, 900_000]]);
  assert.equal(readCursorStallRecord(stopped.job).stop?.finalAwakeMs, 900_000);
  finishCursorStallRecord(stopped.job, true);
  assert.deepEqual(stopped.history(), [['stopped', 600_000, 900_000]]);

  for (const seenAgain of [false, true]) {
    const unconfirmed = session();
    unconfirmed.tick(unconfirmed.sample(600_000));
    unconfirmed.tick(unconfirmed.sample(650_000));
    assert.deepEqual(unconfirmed.history(), [['warning', 600_000, 600_000]], '普通轮询不落盘');
    unconfirmed.tick(null);
    if (seenAgain) unconfirmed.tick(unconfirmed.sample(900_000, { kind: 'init' }));
    unconfirmed.exit();
    assert.equal(readCursorStallRecord(unconfirmed.job).history[0].finalAwakeMs, 650_000);
  }
  const legacy = session();
  legacy.tick(legacy.sample(600_000));
  legacy.job.state = 'lost';
  assert.equal(readCursorStallRecord(legacy.job).history[0].finalAwakeMs, 600_000);
});

test('冷对账保留停手意图和已有证据，旧组号收到零信号，手动停止仍照常', async t => {
  const c = await context(t, false);
  const result = await exec(process.execPath, ['--input-type=module', '-e', `
import assert from 'node:assert/strict';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { jobDir } from './src/core/paths.ts';
import { createJob, interruption, readCursorStallRecord, readJob, reconcile } from './src/core/job.ts';
const id = 'cursor-lost', dir = jobDir(id), at = new Date().toISOString();
const stop = { round: 1, reason: 'first-event-wait', at, finalAwakeMs: 900_000 };
const runnerPid = 2147483501;
const job = { id, who: 'cursor-grok', state: 'running', created: at, started: at, pid: runnerPid,
  workerPid: 2147483500, stopRequested: true, cursorStallStop: stop,
  cursorStall: { history: [{ ...stop, awakeMs: 600_000, result: 'stop-requested' }], truncated: 0 } };
await mkdir(dir, { recursive: true });
await createJob(job);
for (const file of ['run.log', 'report.md', 'diff.patch']) await writeFile(join(dir, file), file);
const signals = [];
process.kill = (pid, signal) => {
  if (pid === runnerPid && signal === 0) throw Object.assign(new Error('替身看管已退出'), { code: 'ESRCH' });
  signals.push([pid, signal]);
  return true;
};
assert.equal(interruption(job).state, 'lost');
const lost = await reconcile(await readJob(id));
assert.equal(lost.state, 'lost');
assert.equal(lost.termination, undefined);
assert.match(lost.error, /看管进程失联.*核对残留进程/);
assert.deepEqual(readCursorStallRecord(lost).stop, stop);
assert.deepEqual(lost.cursorStall, job.cursorStall);
assert.deepEqual(await reconcile(await readJob(id)), lost);
for (const file of ['run.log', 'report.md', 'diff.patch']) assert.equal(await readFile(join(dir, file), 'utf8'), file);
const manual = { ...job, id: 'manual', cursorStallStop: undefined, cursorStall: undefined };
await mkdir(jobDir(manual.id), { recursive: true });
await createJob(manual);
const ended = await reconcile(await readJob(manual.id));
assert.equal(ended.state, 'stopped');
assert.equal(ended.termination, 'manual');
assert.deepEqual(signals, []);
`], root, c.env);
  assert.equal(result.code, 0, result.stderr);
});

test('自动停止在任务锁内重读试行意图，交 runner 收尾，普通自动和单任务手动仍能停止', async t => {
  const c = await context(t, false);
  const result = await exec(process.execPath, ['--input-type=module', '-e', `
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { depsOf } from './src/core/autopilot-engine-services.ts';
import { stop } from './src/core/commands.ts';
import { withLock, writeJson } from './src/core/fsx.ts';
import { createJob, readJob } from './src/core/job.ts';
import { ensureHome, jobDir } from './src/core/paths.ts';
import { isWindows } from './src/core/platform.ts';
await ensureHome();
const id = 'cursor-locked', at = new Date().toISOString();
const file = join(jobDir(id), 'job.json');
const runnerPid = 2147483501, oldGroup = 2147483500, ordinaryGroup = 2147483499;
const job = { id, who: 'cursor-grok', state: 'running', created: at, started: at, pid: runnerPid, workerPid: oldGroup };
const intent = { round: 1, reason: 'first-event-wait', at, finalAwakeMs: 900_000 };
await createJob(job);
const { promise: selected, resolve: didSelect } = Promise.withResolvers();
const kill = process.kill.bind(process), signals = [];
let runnerLive = true;
process.kill = (pid, signal) => {
  if (![runnerPid, oldGroup, ordinaryGroup].includes(Math.abs(pid))) return kill(pid, signal);
  if (pid === runnerPid && signal === 0) {
    didSelect();
    if (!runnerLive) throw Object.assign(new Error('替身看管已退出'), { code: 'ESRCH' });
  } else signals.push([pid, signal]);
  return true;
};
const stopAutomatically = depsOf({}).stopJob;
let pending;
await withLock(jobDir(id), async () => {
  pending = stopAutomatically(id);
  await selected;
  await writeJson(file, { ...job, stopRequested: true, cursorStallStop: intent });
});
await pending;
assert.deepEqual(await readJob(id), { ...job, stopRequested: true, cursorStallStop: intent });
assert.deepEqual(signals, []);
runnerLive = false;
await stopAutomatically(id);
const saved = await readFile(file, 'utf8');
assert.equal((await readJob(id)).state, 'lost');
await stopAutomatically(id);
assert.equal(await readFile(file, 'utf8'), saved);
assert.deepEqual(signals, []);

const ordinary = { ...job, id: 'ordinary-lost', state: 'lost', ended: at, workerPid: ordinaryGroup };
await createJob(ordinary);
await stopAutomatically(ordinary.id);
assert.equal((await readJob(ordinary.id)).state, 'stopped');
await stop(id);
assert.equal((await readJob(id)).state, 'stopped');
assert.equal((await readJob(id)).termination, 'manual');
// Windows 只结束系统进程表里存在的进程，假的进程号用来核对记录。
if (!isWindows) assert.deepEqual(signals, [[-ordinaryGroup, 'SIGKILL'], [-oldGroup, 'SIGKILL']]);
`], root, c.env);
  assert.equal(result.code, 0, result.stderr);
});
