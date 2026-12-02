#!/bin/sh
exec node - "$0" "$@" <<'NODE'
const fs = require('node:fs');
const { spawn } = require('node:child_process');
const { dirname, join, resolve } = require('node:path');

function recordExit(prefix, claim, status) {
  const temporary = join(claim, 'exit.tmp');
  fs.writeFileSync(temporary, `${status}\n`, { flag: 'wx', mode: 0o600 });
  fs.renameSync(temporary, `${prefix}.exit`);
}

function runWorker(workspace, prefix, claim, channel) {
  let status = 1;
  try {
    // Cursor 从参数读提示词，Codex 从标准输入读。同步等待只发生在后台进程里。
    const result = channel === 'cursor'
      ? spawnSync('cursor-agent', [
        '-p', '--model', 'grok-4.7-high', '--workspace', workspace, '--trust',
        '--sandbox', 'enabled', '--force', '--output-format', 'text',
        fs.readFileSync(0, 'utf8').replace(/\n+$/, ''),
      ], { cwd: workspace, stdio: ['ignore', 'inherit', 'inherit'] })
      : spawnSync('/Applications/ChatGPT.app/Contents/Resources/codex-cli/bin/codex', [
        'exec', '-C', workspace, '-s', 'workspace-write', '-c', 'model_reasoning_effort=high',
        '-o', `${prefix}.report.md`, '-',
      ], { cwd: workspace, stdio: [0, 2, 2] });
    status = result.status ?? (result.signal
      ? 128 + constants.signals[result.signal]
      : result.error?.code === 'ENOENT' ? 127 : 126);
    if (result.error) console.error(`启动执行者失败：${result.error.message}`);
  } catch (error) {
    console.error(`派活失败：${error.message}`);
  } finally {
    recordExit(prefix, claim, status);
  }
}

const [script, channel, round, ...extra] = process.argv.slice(2);
const descriptors = [];
try {
  if (!['cursor', 'codex'].includes(channel) || !/^TASK-[0-9]{3}-a[0-9]{2}$/.test(round) || extra.length) {
    throw new Error('用法：dispatch.sh <cursor|codex> <TASK-xxx-aNN>');
  }
  const workspace = resolve(dirname(fs.realpathSync(script)), '../..');
  const directory = '/tmp/captain-lead';
  const directoryInfo = fs.lstatSync(directory);
  if (!directoryInfo.isDirectory() || directoryInfo.uid !== process.getuid() || directoryInfo.mode & 0o022) {
    throw new Error(`轮次目录须由当前用户持有，且只有当前用户可写：${directory}`);
  }

  const prefix = join(directory, round);
  const claim = join(directory, `.${round}.dispatch`);
  const report = `${prefix}.report.md`;
  const log = `${prefix}.${channel === 'cursor' ? 'err' : 'log'}.txt`;
  for (const path of [claim, report, `${prefix}.exit`, `${prefix}.err.txt`, `${prefix}.log.txt`]) {
    if (fs.lstatSync(path, { throwIfNoEntry: false })) throw new Error(`轮次已占用：${round}`);
  }

  const prompt = fs.openSync(`${prefix}.prompt.md`, fs.constants.O_RDONLY | fs.constants.O_NOFOLLOW | fs.constants.O_NONBLOCK);
  descriptors.push(prompt);
  if (!fs.fstatSync(prompt).isFile()) throw new Error(`提示词须为普通文件：${round}`);
  if (channel === 'cursor') {
    const firstByte = Buffer.alloc(1);
    if (fs.readSync(prompt, firstByte, 0, 1, 0) === 0 || firstByte[0] === 0x2d) {
      throw new Error('Cursor 提示词须含正文，且不能以连字符开头。');
    }
  }

  // 原子占位。完成或中断后保留，保证同一轮只派一次。
  fs.mkdirSync(claim, { mode: 0o700 });
  const output = fs.openSync(report, 'wx', 0o600);
  descriptors.push(output);
  const diagnostics = fs.openSync(log, 'wx', 0o600);
  descriptors.push(diagnostics);

  const workerSource = `
    const fs = require('node:fs');
    const { spawnSync } = require('node:child_process');
    const { constants } = require('node:os');
    const { join } = require('node:path');
    ${recordExit.toString()}
    (${runWorker.toString()})(...process.argv.slice(1));
  `;
  const worker = spawn(process.execPath, ['-e', workerSource, workspace, prefix, claim, channel], {
    detached: true,
    stdio: [prompt, output, diagnostics],
  });
  worker.once('error', error => {
    fs.appendFileSync(log, `启动后台进程失败：${error.message}\n`);
    recordExit(prefix, claim, error.code === 'ENOENT' ? 127 : 126);
    console.error(`启动后台进程失败：${error.message}`);
    process.exitCode = 1;
  });
  worker.once('spawn', () => worker.unref());
} catch (error) {
  console.error(error.message);
  process.exitCode = 1;
} finally {
  for (const descriptor of descriptors) fs.closeSync(descriptor);
}
NODE
