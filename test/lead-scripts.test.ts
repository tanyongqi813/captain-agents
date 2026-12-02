import assert from 'node:assert/strict';
import { execFile, spawnSync } from 'node:child_process';
import {
  existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, realpathSync, rmSync, symlinkSync, writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { delimiter, join } from 'node:path';
import { test } from 'node:test';
import type { TestContext } from 'node:test';
import { setTimeout } from 'node:timers/promises';
import { promisify } from 'node:util';

const posix = { skip: process.platform === 'win32' ? '固定入口依赖 POSIX shell，Codex 路径来自 macOS 手册' : false };
const run = promisify(execFile);
const dispatchRound = 'TASK-073-a02';
const suiteNames = ['typecheck', 'targeted', 'test', 'ui'];
const quote = (text: string) => `'${text.replaceAll("'", "'\\''")}'`;

function fixture(t: TestContext) {
  const root = realpathSync(mkdtempSync(join(tmpdir(), '派活脚本 测试-')));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const workspace = join(root, '仓库 副本');
  const scripts = join(workspace, 'scripts', 'lead');
  const state = join(root, '轮次 结果');
  const bin = join(root, '命令 替身');
  const home = join(root, '调用者 登记');
  const trace = join(root, 'calls.jsonl');
  const gate = join(root, 'release');
  for (const directory of [scripts, state, bin, home, join(workspace, 'test', 'sub')]) {
    mkdirSync(directory, { recursive: true });
  }

  const fake = join(bin, 'tool.cjs');
  writeFileSync(fake, `
    const fs = require('node:fs');
    const { basename, join } = require('node:path');
    const [path, ...args] = process.argv.slice(2);
    const tool = basename(path);
    const { XAGENTS_HOME: home, LEAD_FIXTURE_TRACE: trace, LEAD_FIXTURE_GATE: gate } = process.env;
    const supplier = tool === 'codex' || tool === 'cursor-agent';
    const stdin = supplier ? fs.readFileSync(0, 'utf8') : '';
    const files = fs.readdirSync(home);
    fs.appendFileSync(trace, JSON.stringify({ tool, args, cwd: process.cwd(), home, files, stdin }) + '\\n');

    if (supplier) {
      const finish = () => {
        if (tool === 'codex') fs.writeFileSync(args[args.indexOf('-o') + 1], 'Codex 报告\\n');
        console.log('标准输出', tool);
        console.error('标准错误', tool);
        process.exitCode = Number(process.env.LEAD_FIXTURE_SUPPLIER_EXIT || 0);
      };
      if (gate && tool === 'cursor-agent') {
        const started = Date.now();
        const timer = setInterval(() => {
          if (fs.existsSync(gate) || Date.now() - started > 45000) {
            clearInterval(timer);
            finish();
          }
        }, 20);
      } else {
        finish();
      }
    } else {
      fs.writeFileSync(join(home, '登记记录'), tool);
      console.log('标准输出', tool, ...args);
      console.error('标准错误', tool, ...args);
      if (process.env.LEAD_FIXTURE_VERIFY_FAIL === 'yes') {
        if (args[1] === 'typecheck') process.exitCode = 13;
        if (args[0] === 'test') process.exitCode = 27;
      }
    }
  `);
  for (const tool of ['node', 'npm', 'cursor-agent', 'codex']) {
    const entry = tool === 'node' ? `if [ "$1" = - ]; then exec ${quote(process.execPath)} "$@"; fi\n` : '';
    writeFileSync(join(bin, tool), `#!/bin/sh\n${entry}exec ${quote(process.execPath)} ${quote(fake)} "$0" "$@"\n`, { mode: 0o700 });
  }

  for (const name of ['dispatch', 'verify']) {
    const source = readFileSync(new URL(`../scripts/lead/${name}.sh`, import.meta.url), 'utf8');
    // 只改临时副本里的固定运行目录和绝对 CLI 路径。Cursor 仍按手册从 PATH 找。
    const copy = source.replace("'/tmp/captain-lead'", JSON.stringify(state))
      .replace("'/Applications/ChatGPT.app/Contents/Resources/codex-cli/bin/codex'", JSON.stringify(join(bin, 'codex')));
    assert.notEqual(copy, source);
    if (name === 'dispatch') assert.ok(!copy.includes('/Applications/ChatGPT.app/'));
    writeFileSync(join(scripts, `${name}.sh`), copy, { mode: 0o700 });
  }

  const environment = {
    ...process.env,
    PATH: `${bin}${delimiter}${process.env.PATH ?? ''}`,
    XAGENTS_HOME: home,
    LEAD_FIXTURE_TRACE: trace,
    LEAD_FIXTURE_GATE: '',
    LEAD_FIXTURE_SUPPLIER_EXIT: '',
    LEAD_FIXTURE_VERIFY_FAIL: '',
  };
  const options = (env: NodeJS.ProcessEnv) => ({ cwd: root, env: { ...environment, ...env }, timeout: 20000 });
  const entry = (name: string) => join(scripts, `${name}.sh`);
  const call = (name: string, args: string[], env: NodeJS.ProcessEnv = {}) =>
    spawnSync(entry(name), args, { ...options(env), encoding: 'utf8' });
  const calls = (): Array<{ tool: string; args: string[]; cwd: string; home: string; files: string[]; stdin: string }> =>
    existsSync(trace) ? readFileSync(trace, 'utf8').trimEnd().split('\n').map(line => JSON.parse(line)) : [];
  return { root, workspace, state, bin, home, trace, gate, call, calls, entry, options };
}

async function waitForFile(path: string) {
  const deadline = Date.now() + 20000;
  while (!existsSync(path) && Date.now() < deadline) await setTimeout(20);
  assert.ok(existsSync(path), `等待文件超时：${path}`);
}

test('派活在调用进程退出后继续，同轮并发只启动一个 Cursor，并保留准确失败码', posix, async t => {
  const f = fixture(t);
  const prefix = join(f.state, dispatchRound);
  const untouched = join(f.root, '不能被执行');
  const prompt = `请检查带空格的路径\n$(touch ${quote(untouched)})\n`;
  writeFileSync(`${prefix}.prompt.md`, prompt);
  const args = ['cursor', dispatchRound];
  const startOptions = f.options({ LEAD_FIXTURE_GATE: f.gate, LEAD_FIXTURE_SUPPLIER_EXIT: '37' });
  try {
    const starts = await Promise.allSettled([run(f.entry('dispatch'), args, startOptions), run(f.entry('dispatch'), args, startOptions)]);
    assert.deepEqual(starts.map(result => result.status).sort(), ['fulfilled', 'rejected']);
    await waitForFile(f.trace);
    assert.ok(!existsSync(`${prefix}.exit`));
    assert.equal(f.call('dispatch', ['codex', dispatchRound]).status, 1);
    assert.deepEqual(f.calls(), [{
      tool: 'cursor-agent', cwd: f.workspace, home: f.home, stdin: '', files: [],
      args: ['-p', '--model', 'grok-4.7-high', '--workspace', f.workspace, '--trust', '--sandbox', 'enabled',
        '--force', '--output-format', 'text', prompt.trimEnd()],
    }]);
  } finally {
    writeFileSync(f.gate, '');
    if (existsSync(`${prefix}.report.md`)) await waitForFile(`${prefix}.exit`);
  }
  assert.equal(readFileSync(`${prefix}.exit`, 'utf8'), '37\n');
  assert.equal(readFileSync(`${prefix}.report.md`, 'utf8'), '标准输出 cursor-agent\n');
  assert.equal(readFileSync(`${prefix}.err.txt`, 'utf8'), '标准错误 cursor-agent\n');
  assert.equal(readFileSync(`${prefix}.prompt.md`, 'utf8'), prompt);
  assert.ok(!existsSync(untouched));
  assert.equal(f.call('dispatch', args).status, 1);
  assert.equal(f.calls().length, 1);
});

test('Codex 派活按手册读标准输入和写报告，找不到可执行文件时登记 127', posix, async t => {
  const f = fixture(t);
  const prefix = join(f.state, dispatchRound);
  const prompt = '带空格 和\n换行\n';
  writeFileSync(`${prefix}.prompt.md`, prompt);
  const dispatched = f.call('dispatch', ['codex', dispatchRound]);
  assert.equal(dispatched.status, 0, dispatched.stderr);
  await waitForFile(`${prefix}.exit`);
  assert.deepEqual(f.calls(), [{
    tool: 'codex', cwd: f.workspace, home: f.home, stdin: prompt, files: [],
    args: ['exec', '-C', f.workspace, '-s', 'workspace-write', '-c', 'model_reasoning_effort=high', '-o', `${prefix}.report.md`, '-'],
  }]);
  assert.equal(readFileSync(`${prefix}.exit`, 'utf8'), '0\n');
  assert.equal(readFileSync(`${prefix}.report.md`, 'utf8'), 'Codex 报告\n');
  assert.equal(readFileSync(`${prefix}.log.txt`, 'utf8'), '标准输出 codex\n标准错误 codex\n');

  rmSync(join(f.bin, 'codex'));
  const missing = 'TASK-073-a03';
  const missingPrefix = join(f.state, missing);
  writeFileSync(`${missingPrefix}.prompt.md`, prompt);
  assert.equal(f.call('dispatch', ['codex', missing]).status, 0);
  await waitForFile(`${missingPrefix}.exit`);
  assert.equal(readFileSync(`${missingPrefix}.exit`, 'utf8'), '127\n');
  assert.match(readFileSync(`${missingPrefix}.log.txt`, 'utf8'), /ENOENT/);
});

test('派活拒绝危险参数、可当选项的提示词、提示词链接和已有结果', posix, t => {
  const f = fixture(t);
  const prefix = join(f.state, dispatchRound);
  const prompt = `${prefix}.prompt.md`;
  writeFileSync(prompt, '--sandbox=disabled');
  for (const args of [[], ['cursor'], ['--force', dispatchRound], ['codex', '../TASK-073-a02'],
    ['codex', `${dispatchRound}\n`], ['codex', dispatchRound, '--help'], ['cursor', dispatchRound]]) {
    assert.equal(f.call('dispatch', args).status, 1, JSON.stringify(args));
  }
  const outside = join(f.root, '保留原文');
  writeFileSync(outside, '原文件');
  rmSync(prompt);
  symlinkSync(outside, prompt);
  assert.equal(f.call('dispatch', ['codex', dispatchRound]).status, 1);
  rmSync(prompt);
  writeFileSync(prompt, '新提示词');

  const dangling = join(f.root, '悬空目标');
  symlinkSync(dangling, `${prefix}.report.md`);
  assert.equal(f.call('dispatch', ['codex', dispatchRound]).status, 1);
  assert.ok(!existsSync(dangling));
  rmSync(`${prefix}.report.md`);
  writeFileSync(`${prefix}.err.txt`, '旧日志');
  assert.equal(f.call('dispatch', ['codex', dispatchRound]).status, 1);
  assert.equal(readFileSync(`${prefix}.err.txt`, 'utf8'), '旧日志');
  assert.equal(readFileSync(outside, 'utf8'), '原文件');
  assert.deepEqual(f.calls(), []);
  assert.deepEqual(readdirSync(f.state).sort(), [`${dispatchRound}.err.txt`, `${dispatchRound}.prompt.md`]);
});

test('验证顺序固定、各套登记隔离，套件失败后继续并保留各自退出码', posix, t => {
  const f = fixture(t);
  const prefix = join(f.state, dispatchRound);
  const file = 'test/带 空格.test.ts';
  const alias = 'test/别名.test.ts';
  writeFileSync(join(f.workspace, file), '');
  symlinkSync(join(f.workspace, file), join(f.workspace, alias));
  const result = f.call('verify', [dispatchRound, file, alias], { LEAD_FIXTURE_VERIFY_FAIL: 'yes' });
  assert.equal(result.status, 1, result.stderr);
  const calls = f.calls();
  assert.deepEqual(calls.map(({ tool, args }) => [tool, ...args]), [
    ['npm', 'run', 'typecheck'], ['node', '--test', '--test-timeout=180000', '--', file, alias],
    ['npm', 'test'], ['npm', 'run', 'test:ui'],
  ]);
  assert.equal(new Set(calls.map(call => call.home)).size, 4);
  for (const call of calls) {
    assert.equal(call.cwd, f.workspace);
    assert.notEqual(call.home, f.home);
    assert.deepEqual(call.files, []);
    assert.ok(!existsSync(call.home));
  }
  assert.deepEqual(readdirSync(f.home), []);
  for (const [index, name] of suiteNames.entries()) {
    assert.equal(readFileSync(`${prefix}.verify-${name}.exit`, 'utf8'), `${[13, 0, 27, 0][index]}\n`);
    const log = readFileSync(`${prefix}.verify-${name}.log`, 'utf8');
    assert.match(log, /标准输出/);
    assert.match(log, /标准错误/);
  }
  assert.equal(f.call('verify', [dispatchRound]).status, 1);
  assert.equal(f.calls().length, 4);

  const noTarget = 'TASK-073-a03';
  assert.equal(f.call('verify', [noTarget]).status, 0);
  assert.deepEqual(f.calls().slice(4).map(({ args }) => args), [['run', 'typecheck'], ['test'], ['run', 'test:ui']]);
  assert.ok(!existsSync(join(f.state, `${noTarget}.verify-targeted.exit`)));
});

test('验证先拒绝选项注入、绝对路径、父目录和越界链接，并保护已有结果', posix, t => {
  const f = fixture(t);
  const file = 'test/valid.test.ts';
  const glob = 'test/*.test.ts';
  const inside = join(f.workspace, file);
  const outside = join(f.workspace, 'test-other', 'outside.test.ts');
  mkdirSync(join(f.workspace, 'test-other'));
  writeFileSync(inside, '');
  writeFileSync(join(f.workspace, glob), '');
  writeFileSync(outside, '');
  symlinkSync(outside, join(f.workspace, 'test', 'escape.test.ts'));
  symlinkSync(join(f.workspace, 'test-other'), join(f.workspace, 'test', 'escape-dir'));
  for (const badPath of ['--test-name-pattern=x', inside, 'test/../test/valid.test.ts', 'test/sub/../valid.test.ts',
    'test/missing.test.ts', 'test/sub', 'test/escape.test.ts', 'test/escape-dir/outside.test.ts', glob, 'package.json']) {
    assert.equal(f.call('verify', [dispatchRound, file, badPath]).status, 1, badPath);
  }
  assert.equal(f.call('verify', ['../TASK-073-a02', file]).status, 1);
  assert.deepEqual(readdirSync(f.state), []);
  const existing = join(f.state, `${dispatchRound}.verify-targeted.exit`);
  writeFileSync(existing, '99\n');
  assert.equal(f.call('verify', [dispatchRound]).status, 1);
  assert.equal(readFileSync(existing, 'utf8'), '99\n');
  assert.deepEqual(f.calls(), []);
});
