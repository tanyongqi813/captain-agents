import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawn, spawnSync } from 'node:child_process';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, posix, win32 } from 'node:path';
import { setTimeout as sleep } from 'node:timers/promises';
import { backgroundSpawn, expandHomePath, findSh, isWindows, killPosixGroup, killTree, relativeInside, samePath, shell, stillRunning, treeOf, treeSpawn } from '../src/core/platform.ts';
import { alive } from '../src/core/fsx.ts';
import { processMatches, processSince } from '../src/core/platform.ts';
import { leftBy } from '../src/core/job.ts';
import { until, killLeftover } from './helpers.ts';

for (const implementation of [posix, win32]) {
  test(`路径包含关系（${implementation.sep}）：自身、子目录、父目录、相邻目录与规范化`, () => {
    const root = implementation.resolve(implementation === win32 ? 'C:\\work\\repo' : '/work/repo');
    assert.equal(relativeInside(root, root, implementation), '');
    assert.equal(relativeInside(root, implementation.join(root, 'src', 'a.ts'), implementation), implementation.join('src', 'a.ts'));
    assert.equal(relativeInside(root, implementation.join(root, '..inside'), implementation), '..inside');
    for (const candidate of [implementation.dirname(root), `${root}-other`, implementation.join(root, '..', 'outside')]) {
      assert.equal(relativeInside(root, candidate, implementation), undefined, candidate);
    }
    assert.equal(relativeInside(root, implementation.join(root, 'src', '..', 'a.ts'), implementation), 'a.ts');
    assert.ok(samePath(root, `${root}${implementation.sep}.`, implementation));
    assert.equal(samePath(root, `${root}-other`, implementation), false);
    assert.equal(expandHomePath('~/bin/tool', root, implementation), implementation.join(root, 'bin', 'tool'));
    assert.equal(expandHomePath('~other/bin', root, implementation), '~other/bin');
  });
}

test('Git 副本路径比较：Windows 斜杠和大小写等价，POSIX 大小写不同不等价', () => {
  for (const saved of ['C:\\a\\b', 'c:\\A\\b', 'C:\\a\\b\\']) assert.ok(samePath('C:/a/b', saved, win32));
  assert.equal(samePath('/a/b', '/A/b', posix), false);
  assert.equal(samePath('/a/b', '/a\\b', posix), false);
  assert.equal(samePath('C:/a/b', 'D:/a/b', win32), false);
  assert.equal(relativeInside('C:\\a', 'D:\\a\\b', win32), undefined);
  assert.equal(relativeInside('C:\\a', 'c:/A/b', win32), 'b');
  assert.equal(relativeInside('/a', '/A/b', posix), undefined);
  assert.equal(relativeInside('\\\\server\\share\\repo', '//SERVER/share/repo/a', win32), 'a');
  assert.equal(relativeInside('\\\\server\\share', '\\\\server\\other\\a', win32), undefined);
  assert.equal(expandHomePath('~\\bin\\tool', 'C:\\Users\\owner', win32), 'C:\\Users\\owner\\bin\\tool');
});

test('单进程身份：同号不同出生时间不算；老记录按号认；容差和进程树一致', () => {
  const since = 100_000;
  for (const offset of [-2001, -2000, 0, 5000, 5001, 3_600_000]) {
    const rows = [{ pid: 10, parent: 1, created: since + offset }];
    assert.equal(processMatches(rows, 10, since), offset >= -2000 && offset <= 5000);
    assert.equal(processMatches(rows, 10, since), treeOf(rows, 10, since).includes(10));
    assert.equal(processMatches(rows, 10), true, '老记录不核对出生时间');
  }
  const rows = [{ pid: 11, parent: 10, created: since }];
  assert.equal(processMatches(rows, 10, since), false, '子孙仍在不等于看管进程仍在');
  for (const pid of [undefined, 0, -1, NaN, 1.5, 10]) assert.equal(processMatches([], pid), false);
});

test('单进程身份：真实出生时间来自系统；Windows 排除同号重用，macOS 保持按号认', () => {
  const since = processSince(process.pid);
  assert.equal(typeof since, isWindows ? 'number' : 'undefined');
  assert.equal(alive(process.pid, since), true);
  assert.equal(alive(process.pid), true, '无出生时间的老记录继续认活进程');
  assert.equal(alive(process.pid, (since ?? Date.now()) - 3_600_000), !isWindows);
  if (isWindows) assert.throws(() => processSince(2 ** 30), /读不到进程.*出生时间/, '新登记不能读不到出生时间就按老记录放行');
});

test('进程树：root 还在时连它带子孙一起，父在前子在后；别人的进程不碰', () => {
  const rows = [
    { pid: 10, parent: 1, created: 1000 }, { pid: 11, parent: 10, created: 1100 }, { pid: 12, parent: 11, created: 1200 },
    { pid: 13, parent: 10, created: 1300 }, { pid: 20, parent: 1, created: 900 }, { pid: 21, parent: 20, created: 950 },
  ];
  assert.deepEqual(treeOf(rows, 10, 1000), [10, 11, 12, 13]);
  assert.deepEqual(treeOf(rows, 10), [10, 11, 12, 13], '不给起始时间时只按进程号认');
  assert.deepEqual(treeOf(rows, 99, 1000), [], '没有这个进程、也没有它的孩子');
});

test('进程树：期限早于 root 出生时，哪怕 PID 落在起始时间容差内也不认；不会收走重用者和它的子孙', () => {
  const since = 100_000;
  const rows = [{ pid: 10, parent: 1, created: since + 100 }, { pid: 11, parent: 10, created: since + 200 }];
  assert.deepEqual(treeOf(rows, 10, since, undefined, since - 60_000), []);
  assert.deepEqual(treeOf(rows, 10, since, undefined, since + 50), []);
  assert.deepEqual(treeOf(rows, 10, since, undefined, since + 300), [10, 11]);
  const originalChild = { pid: 12, parent: 10, created: since + 10 };
  assert.deepEqual(treeOf([...rows, originalChild], 10, since, undefined, since + 50), [12], '重用者不认，原进程留下的孩子仍要收');
  const orphan = [{ pid: 11, parent: 10, created: since + 200 }];
  assert.deepEqual(treeOf(orphan, 10, since, since + 300, since - 60_000), [], '已知退出时间也不能覆盖调用方给的更早期限');
});

test('还在不在：已知原进程退出后，同号的活进程也不是原进程', () => {
  // 用本测试进程稳定模拟“原进程已退出，PID 被活进程拿走”；只查询，不结束它。
  assert.equal(stillRunning(process.pid), true);
  assert.equal(stillRunning(process.pid, Date.now(), undefined, Date.now()), false);
  assert.equal(stillRunning(process.pid, undefined, Date.now(), Date.now()), false, '不知道创建时间时也不能把重用者认回去');
});

test('进程树：比父进程早出生的“孩子”是进程号被重用后撞上的无关进程，不算', () => {
  const rows = [{ pid: 10, parent: 1, created: 5000 }, { pid: 11, parent: 10, created: 4000 }, { pid: 12, parent: 10, created: 5001 }, { pid: 13, parent: 11, created: 6000 }];
  assert.deepEqual(treeOf(rows, 10, 5000), [10, 12]);
});

test('进程树：root 已经退了、号还没人用，只收它生前留下的子孙', () => {
  const rows = [{ pid: 11, parent: 10, created: 10_500 }, { pid: 12, parent: 11, created: 10_600 }, { pid: 13, parent: 10, created: 5000 }];
  assert.deepEqual(treeOf(rows, 10, 10_000), [11, 12], '比起始时间早出生好几秒的不是它的孩子');
  assert.deepEqual(treeOf(rows, 10, 10_000, 20_000), [11, 12]);
  assert.deepEqual(treeOf(rows, 10), [], '不知道起始时间就没法认，什么都不碰');
});

test('进程树：root 退了以后进程号被无关进程重用，不碰那个进程和它后来生的孩子', () => {
  const rows = [
    { pid: 10, parent: 1, created: 90_000 },   // 重用者：比我们起 root 的时间晚了 5 秒以上
    { pid: 11, parent: 10, created: 2000 },    // 我们的 root 生前留下的
    { pid: 12, parent: 10, created: 95_000 },  // 重用者的孩子
  ];
  assert.deepEqual(treeOf(rows, 10, 1000), [11]);
});

test('进程树：已经看到 root 退出时，哪怕重用者紧跟着出生，也绝不碰它，只收 root 退出之前生的孩子', () => {
  const rows = [
    { pid: 10, parent: 1, created: 2500 },   // 重用者：我们的 root 退出后不到一秒就拿走了这个号（在“起 root 后 5 秒内”）
    { pid: 11, parent: 10, created: 1500 },  // 我们的 root 生前留下的
    { pid: 12, parent: 10, created: 2600 },  // 重用者的孩子
  ];
  assert.deepEqual(treeOf(rows, 10, 1000, 2000), [11]);
  // 没说它退出了：这个时间范围内只能认它是我们的 root（所以调用方看到退出后一定要说）。
  assert.deepEqual(treeOf(rows, 10, 1000), [10, 12]);
});

test('进程树：叫这个号的进程比起始时间早得多，说明时间给错了，什么都不碰', () => {
  const rows = [{ pid: 10, parent: 1, created: 1000 }, { pid: 11, parent: 10, created: 60_000 }];
  assert.deepEqual(treeOf(rows, 10, 50_000), []);
});

test('找 sh：XAGENTS_SH 优先；否则从 git.exe 的位置往上找 Git 自带的；找不到给出能照办的提示', () => {
  const git = ['C:', 'Program Files', 'Git'].join('\\');
  const at = (...parts: string[]) => join(...parts);
  assert.equal(findSh({ XAGENTS_SH: 'D:\\tools\\sh.exe' }, () => false, () => []), 'D:\\tools\\sh.exe');
  for (const where of [at(git, 'cmd', 'git.exe'), at(git, 'bin', 'git.exe'), at(git, 'mingw64', 'bin', 'git.exe')]) {
    assert.equal(findSh({}, path => path === at(git, 'bin', 'sh.exe'), () => [where]), at(git, 'bin', 'sh.exe'), where);
  }
  assert.equal(findSh({}, path => path === at(git, 'usr', 'bin', 'sh.exe'), () => [at(git, 'cmd', 'git.exe')]), at(git, 'usr', 'bin', 'sh.exe'));
  assert.throws(() => findSh({}, () => false, () => [at(git, 'cmd', 'git.exe')]), /找不到 Git 自带的 sh。请先安装 Git for Windows/);
  assert.throws(() => findSh({}, () => true, () => []), /找不到 Git 自带的 sh/);
});

test('起进程的选项：进程树在 macOS 上独立成组，在 Windows 上不脱离父进程、不弹窗；后台进程两边都脱离', () => {
  assert.deepEqual(treeSpawn(), isWindows ? { windowsHide: true } : { detached: true });
  assert.deepEqual(backgroundSpawn(), isWindows ? { detached: true, windowsHide: true } : { detached: true });
});

test('外壳命令两种系统都交给 sh -c', () => {
  const sh = shell('echo 1');
  assert.deepEqual(sh.args, ['-c', 'echo 1']);
  assert.match(sh.file, isWindows ? /sh\.exe$/i : /^\/bin\/sh$/);
});

// 真的起一棵三层的进程树再停掉：父进程起子进程，子进程再起孙进程，三个都只会一直等。
const nest = (depth: number): string => depth === 0 ? 'setInterval(() => {}, 1000)'
  : `const c = require('child_process').spawn(process.execPath, ['-e', ${JSON.stringify(nest(depth - 1))}], { stdio: 'inherit' }); console.log(c.pid); setInterval(() => {}, 1000)`;
async function tree() {
  const since = Date.now();
  const child = spawn(process.execPath, ['-e', nest(2)], { ...treeSpawn(), stdio: ['ignore', 'pipe', 'inherit'] });
  let out = ''; child.stdout.on('data', b => { out += b; });
  const pids = await until(async () => out.split(/\r?\n/).filter(Boolean).map(Number), list => list.length === 2);
  return { child, since, pids: [child.pid!, ...pids] };
}

test('killTree 停掉整棵树，一个不剩', async () => {
  const { child, since, pids } = await tree();
  try {
    for (const pid of pids) assert.ok(alive(pid), `进程 ${pid} 应当在跑`);
    killTree(child.pid, 'SIGKILL', since);
    await until(async () => pids.filter(pid => alive(pid)), left => left.length === 0);
  } finally { for (const pid of pids) killLeftover(pid); }
});

test('killTree：父进程先退了，留下的子孙照样收走', async () => {
  const { child, since, pids } = await tree();
  try {
    process.kill(child.pid!, 'SIGKILL');
    await until(async () => alive(child.pid), gone => !gone);
    const exitedAt = Date.now();
    await sleep(100);
    // Windows 上没脱离父进程的子进程会被系统跟着父进程一起收走（实测），所以那里不要求它们还在；之后一样要求一个不剩。
    if (!isWindows) assert.ok(alive(pids[1]) && alive(pids[2]), '子孙应当还在');
    killTree(child.pid, 'SIGKILL', since, exitedAt);
    await until(async () => pids.filter(pid => alive(pid)), left => left.length === 0);
  } finally { for (const pid of pids) killLeftover(pid); }
});

test('killTree：进程号无效或树已经不在，不报错', () => {
  killTree(undefined, 'SIGKILL'); killTree(0, 'SIGKILL'); killTree(-5, 'SIGKILL');
  killTree(2 ** 30, 'SIGKILL', Date.now());
});

const groupPermissionError = Object.assign(new Error('发组信号失败'), { code: 'EPERM' });
const denyGroupSignal = () => { throw groupPermissionError; };
const processTable = (stdout: string) => ({ status: 0, signal: null, stderr: '', stdout });

test('killTree 单元：macOS 仅在 EPERM 后确认空组或只剩僵尸', () => {
  for (const stdout of ['  1  1 Ss\n  900  900 R+\n', '  1  1 Ss\n  42  42 Z\n  43  42 ZN \n']) {
    let signalled = false;
    let queries = 0;
    killPosixGroup(42, 'SIGTERM', 'darwin', (pid, signal) => {
      assert.deepEqual([pid, signal], [-42, 'SIGTERM']);
      signalled = true;
      denyGroupSignal();
    }, (file, args, options) => {
      queries++;
      assert.ok(signalled);
      assert.equal(file, '/bin/ps');
      assert.deepEqual(args, ['-A', '-o', 'pid=,pgid=,stat=']);
      assert.equal(options.shell, false);
      assert.ok(options.timeout! > 0 && options.maxBuffer! > 0);
      return processTable(stdout);
    });
    assert.equal(queries, 1);
  }
});

test('killTree 单元：有活成员或进程表不可靠时抛原始 EPERM', () => {
  const zombies = processTable('1 1 Ss\n42 42 Z\n');
  const snapshots = [
    processTable('1 1 Ss\n42 42 Z\n43 42 T\n'),
    processTable('1 1 Ss\n42 42 ?\n'),
    processTable('1 1 Ss\n42 42 Z\n坏行\n'),
    processTable('1 1 Ss\n42 42 Zgarbage\n'),
    processTable('1 1 Ss\n42 42 Z'),
    processTable(''),
    processTable('\n'),
    { ...zombies, status: 1 },
    { ...zombies, status: null, signal: 'SIGKILL' as const },
    { ...zombies, stderr: 'ps: incomplete\n' },
    { ...zombies, error: Object.assign(new Error('超时'), { code: 'ETIMEDOUT' }) },
    { ...zombies, error: Object.assign(new Error('输出超过上限'), { code: 'ENOBUFS' }) },
  ];
  for (const snapshot of snapshots) {
    assert.throws(() => killPosixGroup(42, 'SIGKILL', 'darwin', denyGroupSignal, () => snapshot),
      error => error === groupPermissionError, JSON.stringify(snapshot));
  }
  assert.throws(() => killPosixGroup(42, 'SIGKILL', 'darwin', denyGroupSignal, () => { throw new Error('查询启动失败'); }),
    error => error === groupPermissionError);
});

test('killTree 单元：正常发信号、ESRCH、其他错误和 Linux EPERM 都不查进程表', () => {
  let queries = 0;
  const unexpectedQuery = () => { queries++; return processTable('1 1 Ss\n'); };
  const missing = Object.assign(new Error('组已不存在'), { code: 'ESRCH' });
  const invalid = Object.assign(new Error('无效信号'), { code: 'EINVAL' });
  killPosixGroup(42, 'SIGKILL', 'darwin', () => true, unexpectedQuery);
  killPosixGroup(42, 'SIGKILL', 'darwin', () => { throw missing; }, unexpectedQuery);
  assert.throws(() => killPosixGroup(42, 'SIGKILL', 'darwin', () => { throw invalid; }, unexpectedQuery),
    error => error === invalid);
  assert.throws(() => killPosixGroup(42, 'SIGKILL', 'linux', denyGroupSignal, unexpectedQuery),
    error => error === groupPermissionError);
  assert.equal(queries, 0);
});

// 父进程一直持有子进程，收到 stdin 的 EOF 后亲自 waitpid。即使测试异常退出也会收到 EOF。
const zombieGroupFixture = String.raw`
use strict;
use warnings;
use POSIX qw(setpgid _exit);
$| = 1;
my $child = fork();
die "fork: $!" unless defined $child;
if ($child == 0) {
  _exit(1) unless defined setpgid(0, 0);
  _exit(0);
}
print "$child\n";
my $input = '';
vec($input, fileno(STDIN), 1) = 1;
select($input, undef, undef, 15);
my $reaped = waitpid($child, 0);
die "waitpid or setpgid failed" unless $reaped == $child && $? == 0;
`;

test('killTree macOS 真机：只剩僵尸的组原始信号报 EPERM，回收成功（连续 10 次）', {
  skip: process.platform !== 'darwin' && '只有 macOS 的僵尸进程组会报这个 EPERM',
}, async t => {
  for (let round = 1; round <= 10; round++) {
    const helper = spawn('/usr/bin/perl', ['-e', zombieGroupFixture], { timeout: 20_000, killSignal: 'SIGKILL' });
    const closed = new Promise<number | null>(resolve => helper.once('close', resolve));
    let stdout = '', stderr = '', launchError: Error | undefined;
    helper.once('error', error => { launchError = error; });
    helper.stdout.setEncoding('utf8').on('data', chunk => { stdout += chunk; });
    helper.stderr.setEncoding('utf8').on('data', chunk => { stderr += chunk; });
    try {
      const pidText = await until(async () => {
        assert.ifError(launchError);
        return stdout;
      }, text => text.endsWith('\n'), 5000);
      assert.match(pidText, /^[1-9]\d*\n$/);
      const pid = Number(pidText);
      assert.ok(Number.isSafeInteger(pid) && pid !== helper.pid && pid !== process.pid);
      await until(async () => {
        const snapshot = spawnSync('/bin/ps', ['-p', String(pid), '-o', 'pid=,pgid=,stat='], {
          encoding: 'utf8', timeout: 2000, killSignal: 'SIGKILL', maxBuffer: 4096, env: { LC_ALL: 'C' },
        });
        assert.ifError(snapshot.error);
        assert.equal(snapshot.status, 0, snapshot.stderr);
        const fields = snapshot.stdout.trim().split(/\s+/);
        return fields.length === 3 && fields[0] === String(pid) && fields[1] === String(pid) && fields[2].startsWith('Z');
      }, Boolean, 5000);
      assert.throws(() => process.kill(-pid, 'SIGKILL'), { code: 'EPERM' });
      assert.doesNotThrow(() => killTree(pid, 'SIGKILL'));
    } finally {
      helper.stdin.destroy();
      assert.equal(await closed, 0, stderr);
    }
    t.diagnostic(`第 ${round}/10 次：看到 Z，原始信号报 EPERM，killTree 返回，辅助父进程已回收子进程`);
  }
});

test('Windows 的 PowerShell 脚本只用 ASCII 字符：系统自带的 PowerShell 按本机代码页读没有 BOM 的脚本，别的字符会被读坏', async () => {
  const { readdir, readFile } = await import('node:fs/promises');
  const dir = join(import.meta.dirname, '..', 'sandbox', 'windows');
  const names = (await readdir(dir)).filter(name => name.endsWith('.ps1'));
  assert.ok(names.includes('setup.ps1') && names.includes('loopback-fence.ps1'));
  for (const name of names) {
    const bytes = await readFile(join(dir, name));
    assert.equal(bytes.findIndex(b => b > 127), -1, name);
    assert.ok(!bytes.includes(13), `${name} 里不该有回车符`);
  }
});

test('被占用时重试：只在 Windows 上、只对“没权限 / 被占用”这几个错误码重试，次数有上限', async () => {
  const { retryBusy } = await import('../src/core/fsx.ts');
  const failing = (codes: string[]) => { let n = 0; return { fn: async () => { const code = codes[n++]; if (code) throw Object.assign(new Error(code), { code }); return n; }, calls: () => n }; };
  const busy = failing(['EPERM', 'EBUSY', 'EACCES']);
  assert.equal(await retryBusy(busy.fn, true), 4);
  const posix = failing(['EPERM']);
  await assert.rejects(retryBusy(posix.fn, false), { code: 'EPERM' }); assert.equal(posix.calls(), 1);
  const other = failing(['ENOENT']);
  await assert.rejects(retryBusy(other.fn, true), { code: 'ENOENT' }); assert.equal(other.calls(), 1);
  const stuck = failing(['EPERM', 'EPERM', 'EPERM', 'EPERM']);
  await assert.rejects(retryBusy(stuck.fn, true, 3), { code: 'EPERM' }); assert.equal(stuck.calls(), 3);
});

test('还在不在：进程在才算在；Windows 上还要创建时间对得上（号被别的进程重用不算）', async () => {
  assert.equal(stillRunning(undefined), false); assert.equal(stillRunning(0), false); assert.equal(stillRunning(2 ** 30, Date.now()), false);
  const since = Date.now();
  const child = spawn(process.execPath, ['-e', 'setInterval(() => {}, 1000)'], { ...treeSpawn(), stdio: 'ignore' });
  try {
    await until(async () => alive(child.pid));
    assert.equal(stillRunning(child.pid, since), true);
    assert.equal(stillRunning(child.pid), true, '不知道起始时间就只看在不在');
    // 同一个号，但“当初起它的时间”是一小时前：Windows 上认定不是那个进程了；macOS 上只看在不在。
    assert.equal(stillRunning(child.pid, since - 3_600_000), !isWindows);
  } finally { child.kill('SIGKILL'); }
  await until(async () => !alive(child.pid));
  assert.equal(stillRunning(child.pid, since), false);
});

test('进程树：最上面那个不在了、只知道这件活哪一刻算结束时，只收出生不晚于那一刻的子孙', () => {
  // 100 号是当初起的（1000 时起的），已经不在。101 是它生前起的；102 是很久以后别的进程用了 100 这个号又起的，和我们无关。
  const rows = [{ pid: 101, parent: 100, created: 1500 }, { pid: 103, parent: 101, created: 9_000_000 }, { pid: 102, parent: 100, created: 5_000_000 }];
  assert.deepEqual(treeOf(rows, 100, 1000, undefined, 60_000), [101, 103]);
  assert.deepEqual(treeOf(rows, 100, 1000), [101, 103, 102], '不给上限就分不出来');
  // 100 号还在而且是我们起的：上限不起作用。
  const alive = [{ pid: 100, parent: 1, created: 1000 }, ...rows];
  assert.deepEqual(treeOf(alive, 100, 1000, undefined, 60_000), treeOf(alive, 100, 1000));
});

// 按任务记录去找留下的子孙时用的期限（job.ts 的 leftBy）。
test('找留下的子孙的期限：还没结束的活到现在为止；结束了的（包括失联的）到记下的结束时间再宽 5 秒，宁可偏晚', () => {
  assert.equal(leftBy({}, 123_456), 123_456);
  const ended = '2026-10-13T01:00:00.000Z', at = Date.parse(ended);
  assert.equal(leftBy({ ended }, at + 86_400_000), at + 5000, '过了一天才来停，期限还是当时的结束时间');
  // 失联的活：选手（100 号）是 since 那一刻起的，早就跟着看管进程没了，结束时间是平台发现失联的那一刻。
  const since = at - 600_000;
  const rows = [
    { pid: 101, parent: 100, created: since + 500 },         // 选手生前起的
    { pid: 105, parent: 101, created: at + 3_600_000 },       // 它后来又起的孙子：父亲是留下的那个，照样算
    { pid: 102, parent: 100, created: at + 3000 },            // 落在宽出来的 5 秒里：算（宁可偏晚）
    { pid: 103, parent: 100, created: at + 3_600_000 },       // 一小时后别的进程用了 100 这个号又起的，和我们无关
  ];
  assert.deepEqual(treeOf(rows, 100, since, undefined, leftBy({ ended })), [101, 105, 102]);
  assert.deepEqual(treeOf(rows, 100, since), [101, 105, 102, 103], '不给期限就会把无关的 103 也收走');
});

// 派活进程或看管进程被直接杀掉时就是这种情况：系统只带走它直接起的那一个，那一个自己起的还在跑、还占着副本目录。
test('还在不在：最上面那个没了、它起的子孙还活着，问的时候给了期限 Windows 上才算还在；killTree 把留下的收走以后才算不在', async t => {
  const dir = await mkdtemp(join(tmpdir(), 'xa-orphan-')), file = join(dir, 'pid');
  t.after(() => rm(dir, { recursive: true, force: true }));
  // sh 起一个 Node，后面再跟一条命令，sh 自己就得留着等。路径加引号、用正斜杠（Git 的 sh 会吃掉没加引号的反斜杠）。
  const code = 'require("fs").writeFileSync(process.argv[1], String(process.pid)); setInterval(() => {}, 1000)';
  const sh = shell(`'${process.execPath}' -e '${code}' '${file.replaceAll('\\', '/')}'; true`), since = Date.now();
  const root = spawn(sh.file, sh.args, { ...treeSpawn(), stdio: 'ignore' });
  let exitedAt: number | undefined;
  // 退出事件来自这一个 ChildProcess；不能只按 PID 等“不在”，Windows 可能已经把同一个号给了别人。
  const exited = new Promise<void>(resolve => { root.once('exit', () => { exitedAt = Date.now(); resolve(); }); });
  let orphan = 0;
  try {
    orphan = Number(await until(async () => readFile(file, 'utf8').catch(() => '')));
    assert.ok(orphan > 0 && orphan !== root.pid);
    // 只结束最上面那个。
    process.kill(root.pid!, 'SIGKILL');
    await exited;
    assert.equal(alive(orphan), true, '它起的那个还活着');
    // 缺省只认最上面那个：不在了。给了“这件活到什么时候为止”，Windows 上留下的子孙也算；macOS 上只看组长在不在（和以前一样）。
    assert.equal(stillRunning(root.pid, since, undefined, exitedAt), false);
    assert.equal(stillRunning(root.pid, since, Date.now(), exitedAt), isWindows);
    // 上限早于它们出生：不算。
    assert.equal(stillRunning(root.pid, since, since - 60_000, exitedAt), false);
  } finally { killTree(root.pid, 'SIGKILL', since, exitedAt, Date.now()); }
  await until(async () => !alive(orphan));
  // 等一下再看：Windows 上进程刚被结束的头几毫秒，系统配给它的控制台进程（算它的子进程）还没退完。
  await until(async () => !stillRunning(root.pid, since, Date.now(), exitedAt));
});
