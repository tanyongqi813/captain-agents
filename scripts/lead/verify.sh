#!/bin/sh
exec node - "$0" "$@" <<'NODE'
const fs = require('node:fs');
const { spawnSync } = require('node:child_process');
const { constants, tmpdir } = require('node:os');
const { dirname, join, resolve, sep } = require('node:path');

function checkTest(workspace, file) {
  if (!file.startsWith('test/') || file.includes('\\') || file.split('/').includes('..')) {
    throw new Error(`定向测试须使用 test/ 下的相对文件路径：${file}`);
  }
  // Node 的测试入口会再次展开通配符，即使路径经 shell 引号保护。
  if (/[*?()[\]{}]/.test(file)) throw new Error(`定向测试路径不能含通配符：${file}`);
  const path = join(workspace, file);
  const resolved = fs.realpathSync(path);
  if (!resolved.startsWith(join(workspace, 'test') + sep) || !fs.statSync(resolved).isFile()) {
    throw new Error(`定向测试须为 test/ 下的文件：${file}`);
  }
}

function runSuite(workspace, prefix, claim, [name, command, args]) {
  const log = fs.openSync(`${prefix}.verify-${name}.log`, 'wx', 0o600);
  let home;
  let status = 1;
  try {
    home = fs.mkdtempSync(join(tmpdir(), 'captain-lead-verify-'));
    const result = spawnSync(command, args, {
      cwd: workspace,
      env: { ...process.env, XAGENTS_HOME: home },
      stdio: ['ignore', log, log],
    });
    status = result.status ?? (result.signal
      ? 128 + constants.signals[result.signal]
      : result.error?.code === 'ENOENT' ? 127 : 126);
    if (result.error) fs.writeSync(log, `启动验证失败：${result.error.message}\n`);
  } catch (error) {
    fs.writeSync(log, `验证失败：${error.message}\n`);
  } finally {
    try {
      if (home) fs.rmSync(home, { recursive: true, force: true });
    } catch (error) {
      fs.writeSync(log, `清理临时登记目录失败：${error.message}\n`);
      process.exitCode = 1;
    } finally {
      fs.closeSync(log);
    }
  }

  const temporary = join(claim, `${name}.exit.tmp`);
  fs.writeFileSync(temporary, `${status}\n`, { flag: 'wx', mode: 0o600 });
  fs.renameSync(temporary, `${prefix}.verify-${name}.exit`);
  return status;
}

const [script, round, ...tests] = process.argv.slice(2);
try {
  if (!/^TASK-[0-9]{3}-a[0-9]{2}$/.test(round)) {
    throw new Error('用法：verify.sh <TASK-xxx-aNN> [test/下的测试文件…]');
  }
  const workspace = resolve(dirname(fs.realpathSync(script)), '../..');
  for (const file of tests) checkTest(workspace, file);

  const directory = '/tmp/captain-lead';
  fs.mkdirSync(directory, { recursive: true, mode: 0o700 });
  const directoryInfo = fs.lstatSync(directory);
  if (!directoryInfo.isDirectory() || directoryInfo.uid !== process.getuid() || directoryInfo.mode & 0o022) {
    throw new Error(`轮次目录须由当前用户持有，且只有当前用户可写：${directory}`);
  }

  const prefix = join(directory, round);
  const claim = join(directory, `.${round}.verify`);
  const suites = [
    ['typecheck', 'npm', ['run', 'typecheck']],
    ['targeted', 'node', ['--test', '--test-timeout=180000', '--', ...tests]],
    ['test', 'npm', ['test']],
    ['ui', 'npm', ['run', 'test:ui']],
  ];
  const outputs = suites.flatMap(([name]) => [`${prefix}.verify-${name}.log`, `${prefix}.verify-${name}.exit`]);
  for (const path of [claim, ...outputs]) {
    if (fs.lstatSync(path, { throwIfNoEntry: false })) throw new Error(`轮次已有验证：${round}`);
  }
  fs.mkdirSync(claim, { mode: 0o700 });

  for (const suite of suites) {
    if (suite[0] === 'targeted' && !tests.length) continue;
    if (runSuite(workspace, prefix, claim, suite) !== 0) process.exitCode = 1;
  }
} catch (error) {
  console.error(error.message);
  process.exitCode = 1;
}
NODE
