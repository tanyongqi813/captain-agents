import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { mkdtemp, rm } from 'node:fs/promises';
import { availableParallelism, tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { test } from 'node:test';
import { Worker } from 'node:worker_threads';
import { until } from '../helpers.ts';

const rounds = 10;
const root = resolve(import.meta.dirname, '../..');
const testFiles = ['test/channel-probe.test.ts', 'test/channel-probe-bounded-fixture.test.ts'];
const testNames = [
  '回收自己启动的子孙：超时和父进程先正常退出均不遗留',
  '执行阶段总时限回收helper、假选手及子孙，不留下独立进程组',
  '外层abort取消后先回收再删除目录',
  '外层SIGTERM取消后先回收再删除目录',
];
const namePattern = `^(${testNames.map(name => name.replace(/[.*+?^{}()|[\]\\$]/g, '\\$&')).join('|')})$`;

// 每个线程记录独立的批次数。写出运算结果，确保忙循环确实执行。
const busyLoop = `
const { workerData } = require('node:worker_threads');
const { counters, index, count } = workerData;
let value = index;
for (;;) {
  for (let i = 0; i < 65536; i++) value = (Math.imul(value, 1664525) + 1013904223) | 0;
  Atomics.store(counters, index + count, value);
  Atomics.add(counters, index, 1);
}
`;

function runRound(env: NodeJS.ProcessEnv, signal: AbortSignal, timeout: number) {
  return new Promise<{ error: Error | null; stdout: string; stderr: string }>(done => {
    execFile(process.execPath, [
      '--test', '--test-reporter=tap', '--test-concurrency=2', '--test-timeout=15000',
      `--test-name-pattern=${namePattern}`, '--', ...testFiles,
    ], { cwd: root, env, signal, timeout, killSignal: 'SIGKILL', maxBuffer: 512 * 1024 },
    (error, stdout, stderr) => done({ error, stdout, stderr }));
  });
}

function readResults(stdout: string) {
  const lines = stdout.split(/\r?\n/);
  const reported = lines.flatMap(line => {
    const result = /^(ok|not ok) \d+ - (.+?)(?: # (SKIP|TODO)(?: .*)?)?$/.exec(line);
    if (!result) return [];
    const [, verdict, name, directive] = result;
    const status = directive === 'SKIP' ? '跳过' : directive === 'TODO' ? '待办' : verdict === 'ok' ? '通过' : '失败';
    return [{ name, status }];
  });
  const statuses = testNames.map(name => {
    const matches = reported.filter(item => item.name === name);
    if (matches.length === 0) return '未命中';
    if (matches.length > 1) return '重复命中';
    return matches[0].status;
  });
  const summary = [`# tests ${testNames.length}`, `# pass ${testNames.length}`, '# fail 0', '# cancelled 0', '# skipped 0', '# todo 0'];
  return {
    statuses,
    passed: reported.length === testNames.length && statuses.every(status => status === '通过')
      && summary.every(line => lines.includes(line)),
  };
}

test('通道探测回收满载验收：四用例连续 10 轮', { timeout: 170_000 }, async t => {
  assert.equal(process.platform, 'darwin', '四用例满载验收须在 macOS 上运行');
  const coreCount = availableParallelism();
  const workerCount = 2 * coreCount;
  const counters = new Int32Array(new SharedArrayBuffer(2 * workerCount * Int32Array.BYTES_PER_ELEMENT));
  const sample = () => Array.from({ length: workerCount }, (_, index) => Atomics.load(counters, index));
  const workers: Worker[] = [];
  const workerProblems: string[] = [];
  const results: string[][] = [];
  let stopping = false;
  let passedRounds = 0;
  const home = await mkdtemp(join(tmpdir(), 'xagents-cleanup-stress-'));
  const env: NodeJS.ProcessEnv = { ...process.env, XAGENTS_HOME: home };
  // 固定验证脚本本身也用 node --test，要让每轮的 Node 启动独立的测试运行器。
  delete env.NODE_TEST_CONTEXT;
  const deadline = performance.now() + 155_000;
  console.log(`Node 可用 CPU 核数 ${coreCount}，启动 ${workerCount} 个负载线程`);
  try {
    for (let index = 0; index < workerCount; index++) {
      const worker = new Worker(busyLoop, { eval: true, workerData: { counters, index, count: workerCount } });
      worker.on('error', error => workerProblems.push(`线程 ${index + 1}：${error.message}`));
      worker.on('exit', code => {
        if (!stopping) workerProblems.push(`线程 ${index + 1} 提前退出，退出码 ${code}`);
      });
      workers.push(worker);
    }
    const initial = await until(async () => {
      assert.deepEqual(workerProblems, []);
      return sample();
    }, counts => counts.every(count => count > 0), 20_000);
    console.log(`开跑前 ${workerCount}/${workerCount} 个线程已完成忙循环批次，每线程最少 ${Math.min(...initial)} 批`);

    for (let round = 1; round <= rounds; round++) {
      const remaining = Math.floor(deadline - performance.now());
      assert.ok(remaining > 0, `整体时限已到，未启动第 ${round} 轮`);
      const before = sample();
      const cpuStart = process.cpuUsage();
      const wallStart = performance.now();
      const { stdout, stderr, error } = await runRound(env, t.signal, Math.min(55_000, remaining));
      const increments = sample().map((count, index) => count - before[index]);
      const active = increments.filter(count => count > 0).length;
      const { user, system } = process.cpuUsage(cpuStart);
      const wall = performance.now() - wallStart;
      const { statuses, passed } = readResults(stdout);
      const roundPassed = !error && passed && active === workerCount && workerProblems.length === 0;
      results.push(statuses);
      if (roundPassed) passedRounds++;
      console.log(`第 ${round}/${rounds} 轮 ${roundPassed ? '通过' : '失败'}，忙碌线程 ${active}/${workerCount}，每线程最少新增 ${Math.min(...increments)} 批，CPU ${((user + system) / 1000).toFixed(0)} 毫秒 / 实际 ${wall.toFixed(0)} 毫秒`);
      for (const [index, name] of testNames.entries()) console.log(`  ${name}：${statuses[index]}`);
      if (!roundPassed) {
        if (error) console.error(error.message);
        if (stdout) console.error(stdout);
        if (stderr) console.error(stderr);
        if (workerProblems.length) console.error(workerProblems.join('\n'));
      }
      assert.deepEqual(workerProblems, []);
    }
    assert.equal(passedRounds, rounds, '四个用例必须在持续负载下连续十轮全部通过且零跳过');
  } finally {
    stopping = true;
    try {
      const closed = await Promise.allSettled(workers.map(worker => worker.terminate()));
      assert.ok(closed.every(result => result.status === 'fulfilled'), '负载线程收尾失败');
    } finally {
      await rm(home, { recursive: true, force: true });
      console.log(`满载轮次累计：已记录 ${results.length}/${rounds} 轮，整轮通过 ${passedRounds}/${rounds}`);
      for (const [index, name] of testNames.entries()) {
        const counts = new Map<string, number>();
        for (const statuses of results) counts.set(statuses[index], (counts.get(statuses[index]) ?? 0) + 1);
        const tally = [...counts].map(([status, count]) => `${status} ${count} 次`).join('，');
        console.log(`  ${name}：${tally || '无结果'}`);
      }
    }
  }
});
