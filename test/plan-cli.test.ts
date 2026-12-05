import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdir, readFile, readdir, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import type { TestContext } from 'node:test';
import { context, root, until } from './helpers.ts';
import { CAPSULE_SECTIONS, TASK_SECTIONS } from '../src/core/task-plan.ts';

// 命令行规划派发（TASK-059）：只经 `xagents plan dispatch` 调核心 planDispatch。
// 替身选手和临时 XAGENTS_HOME 由 helpers.context 提供，不起真实选手。

function listTable(rows: string[][]): string {
  return ['# 功能任务清单', '', '| ID | 标题 | 状态 | 优先级 | 难度 | 前置任务 | 当前执行 |', '|---|---|---|---|---|---|---|',
    ...rows.map(cells => `| ${cells.join(' | ')} |`), ''].join('\n');
}
const row = (id: string, title: string, status: string, deps = 'none', attempt = 'none') =>
  [`[${id}](tasks/${id}.md)`, title, status, 'P1', 'Medium', deps, attempt];

function specText(fields: { status?: string; deps?: string; attempt?: string; goal?: string } = {}): string {
  const body: Record<string, string[]> = {
    '业务结果': [fields.goal ?? '把事办成。'],
    '验收标准': ['1. 第一条验收通过。'],
  };
  return ['# 样例任务', '', '- handoff_contract: `1`', `- status: \`${fields.status ?? 'READY'}\``, '- priority: `P1`',
    '- difficulty: `Medium`', `- dependencies: \`${fields.deps ?? 'none'}\``, `- current_attempt: \`${fields.attempt ?? 'none'}\``, '',
    ...TASK_SECTIONS.flatMap(name => [`## ${name}`, '', ...(body[name] ?? ['见长期规划。']), ''])].join('\n');
}

function capsuleText(id: string, anchors = '1. `src/core/anchor.ts` — 只改这一处。'): string {
  const body = (name: string) => name === '本轮唯一目标' ? `本轮只做胶囊说的事：CAPSULE-ONLY-${id}。`
    : name.startsWith('源码锚点') ? anchors
      : '见长期规划。';
  return [`# Execution Capsule — ${id} / attempt-01`, '',
    '- handoff_contract: `1`', '- capsule_schema: `2`', '- dispatch_state: `READY`',
    `- planning_source: \`docs/tasks/${id}.md\``, `- task_id: \`${id}\``, '- attempt: `01`',
    '- revision_reason: `initial`', '- priority: `P1`', '- difficulty: `Medium`',
    '- required_planning_lookup: `none`', '',
    ...CAPSULE_SECTIONS.flatMap(name => [`## ${name}`, '', body(name), ''])].join('\n');
}

async function planned(t: TestContext, files: Record<string, string>) {
  const c = await context(t);
  assert.equal((await c.add()).code, 0);
  for (const [rel, content] of Object.entries(files)) {
    const target = join(c.repo, ...rel.split('/'));
    await mkdir(join(target, '..'), { recursive: true });
    await writeFile(target, content);
  }
  await c.git(['add', '.']);
  await c.git(['commit', '-m', '任务规划']);
  return c;
}

async function noJobs(home: string) {
  assert.deepEqual(await readdir(join(home, 'jobs')).catch(() => []), []);
  assert.deepEqual(await readdir(join(home, 'batches')).catch(() => []), []);
}

test('帮助和指挥手册写明终端里用 plan dispatch', async t => {
  const c = await context(t, false);
  const help = await c.cli(['--help']);
  assert.equal(help.code, 0, help.stderr);
  assert.match(help.stdout, /xagents plan dispatch <项目> <任务号> --who 选手:强度\[:fast\]/);
  assert.match(help.stdout, /\[--base <分支或提交>\]/);
  const manual = await readFile(join(root, 'guide/commander.md'), 'utf8');
  assert.match(manual, /从任务规划视图派发[\s\S]*终端里用 `xagents plan dispatch`/);
});

test('READY 任务派出后，选手收到的题目包含当前胶囊全文', async t => {
  const capsule = capsuleText('TASK-002');
  const c = await planned(t, {
    'docs/TASK_LIST.md': listTable([
      row('TASK-001', '底层任务', 'PASSED', 'none', '01'),
      row('TASK-002', '实现规划派发', 'READY', 'TASK-001[PASSED]', '01'),
    ]),
    'docs/tasks/TASK-001.md': specText({ status: 'PASSED', attempt: '01', goal: '底层。' }),
    'docs/tasks/TASK-002.md': specText({ deps: 'TASK-001[PASSED]', attempt: '01', goal: 'SPEC-ONLY-TASK-002：长期规划里的业务结果。' }),
    'docs/execution/TASK-002/attempt-01.md': capsule,
    'src/core/anchor.ts': 'export const anchor = 1;\n',
  });
  const result = await c.cli(['plan', 'dispatch', '测试', 'TASK-002', '--who', 'codex:high', '--ro', '--extra', '命令行补充：只作参考。']);
  assert.equal(result.code, 0, result.stderr);
  const jobs = await c.jobs();
  assert.equal(jobs.length, 1);
  const job = jobs[0];
  assert.equal(job.who, 'codex');
  assert.equal(job.mode, 'read-only');
  assert.equal(job.plan?.taskId, 'TASK-002');
  assert.match(result.stdout, new RegExp(job.id));
  assert.match(result.stdout, new RegExp(`批号：${job.batch}`));
  assert.match(result.stdout, new RegExp(`xagents wait ${job.batch}`));
  const dir = join(c.home, 'jobs', job.id);
  // 派发命令只负责把看管进程拉起来；选手读到题目后才把原文写进 observed.json。
  const outcome = await until(async () => {
    if ((await readdir(dir)).includes('observed.json')) return 'seen';
    const current = (await c.jobs()).find(item => item.id === job.id);
    return current && current.state !== 'queued' && current.state !== 'running' ? `${current.state}:${current.error ?? ''}` : '';
  }, value => value === 'seen' || value.includes(':'), 20000);
  assert.equal(outcome, 'seen', await readFile(join(dir, 'supervisor.log'), 'utf8').catch(() => outcome));
  const seen = JSON.parse(await readFile(join(dir, 'observed.json'), 'utf8')) as { prompt: string };
  assert.ok(seen.prompt.includes(capsule.trim()), '选手收到的正文要包含当前胶囊全文');
  assert.match(seen.prompt, /CAPSULE-ONLY-TASK-002/);
  assert.match(seen.prompt, /## 精简 Implementation Report（固定格式）/);
  assert.match(seen.prompt, /命令行补充：只作参考。/);
  assert.equal(seen.prompt.includes('SPEC-ONLY-TASK-002'), false);
});

test('非 READY、依赖未满足、选手被关掉时拒绝，零派发', async t => {
  const c = await planned(t, {
    'docs/TASK_LIST.md': listTable([
      row('TASK-001', '草稿', 'DRAFT'),
      row('TASK-002', '依赖没过的', 'READY', 'TASK-009[PASSED]', '01'),
      row('TASK-003', '真就绪', 'READY', 'none', '01'),
    ]),
    'docs/tasks/TASK-001.md': specText({ status: 'DRAFT' }),
    'docs/tasks/TASK-002.md': specText({ deps: 'TASK-009[PASSED]', attempt: '01' }),
    'docs/tasks/TASK-003.md': specText({ attempt: '01' }),
    'docs/execution/TASK-002/attempt-01.md': capsuleText('TASK-002'),
    'docs/execution/TASK-003/attempt-01.md': capsuleText('TASK-003'),
    'src/core/anchor.ts': 'export const anchor = 1;\n',
  });
  const draft = await c.cli(['plan', 'dispatch', '测试', 'TASK-001', '--who', 'codex:high']);
  assert.equal(draft.code, 1);
  assert.match(draft.stderr, /出错：任务 TASK-001 现在不能派发/);
  const unmet = await c.cli(['plan', 'dispatch', '测试', 'TASK-002', '--who', 'codex:high']);
  assert.equal(unmet.code, 1);
  assert.match(unmet.stderr, /出错：任务 TASK-002 现在不能派发/);
  await noJobs(c.home);

  await writeFile(join(c.home, 'config.json'), JSON.stringify({ workers: {
    codex: { enabled: false, efforts: ['high'], fast: false },
    grok: { enabled: true, efforts: ['high'], fast: false },
  } }));
  const disabled = await c.cli(['plan', 'dispatch', '测试', 'TASK-003', '--who', 'codex:high']);
  assert.equal(disabled.code, 1, disabled.stdout);
  assert.match(disabled.stderr, /出错：主人在设置里关掉了 Codex，请换一位选手。/);
  await noJobs(c.home);
});

test('缺选手、任务号格式不对、参数多余时打印用法并以非零退出', async t => {
  const c = await context(t, false);
  const cases = [
    ['plan', 'dispatch', '测试', 'TASK-001'],
    ['plan', 'dispatch', '测试', 'task-001', '--who', 'codex:high'],
    ['plan', 'dispatch', '测试', 'TASK-1234567', '--who', 'codex:high'],
    ['plan', 'dispatch', '测试', 'TASK-001', '多余', '--who', 'codex:high'],
    ['plan', 'dispatch', '测试', 'TASK-001', '--who', 'codex:high', '--force'],
  ];
  for (const args of cases) {
    const result = await c.cli(args);
    assert.equal(result.code, 1, JSON.stringify(args) + result.stdout + result.stderr);
    assert.match(result.stderr, /用法/, JSON.stringify(args));
  }
  await noJobs(c.home);
});

test('plan dispatch 的 --base 原样转给核心，派到指定分支的提交', async t => {
  const c = await planned(t, {
    'docs/TASK_LIST.md': listTable([row('TASK-001', '换起点', 'READY', 'none', '01')]),
    'docs/tasks/TASK-001.md': specText({ attempt: '01' }),
    'docs/execution/TASK-001/attempt-01.md': capsuleText('TASK-001', '1. `src/only-on-branch.ts` — 只在这条分支上。'),
  });
  const main = await c.git(['rev-parse', 'main']);
  await c.git(['checkout', '-b', 'feature']);
  await mkdir(join(c.repo, 'src'), { recursive: true });
  await writeFile(join(c.repo, 'src/only-on-branch.ts'), 'export const only = 1;\n');
  await c.git(['add', 'src/only-on-branch.ts']);
  await c.git(['commit', '-m', 'branch only']);
  const feature = await c.git(['rev-parse', 'HEAD']);
  await c.git(['checkout', 'main']);
  assert.notEqual(feature, main);
  const blank = await c.cli(['plan', 'dispatch', '测试', 'TASK-001', '--who', 'codex:high', '--base', '   ']);
  assert.equal(blank.code, 1, blank.stderr);
  assert.match(blank.stderr, /出错：起点不能是空的/);
  const missing = await c.cli(['plan', 'dispatch', '测试', 'TASK-001', '--who', 'codex:high', '--base', 'no-such-branch']);
  assert.equal(missing.code, 1, missing.stderr);
  assert.match(missing.stderr, /出错：找不到起点「no-such-branch」/);
  const blob = await c.git(['hash-object', '-w', '--', 'docs/TASK_LIST.md']);
  const nonCommit = await c.cli(['plan', 'dispatch', '测试', 'TASK-001', '--who', 'codex:high', '--base', blob]);
  assert.equal(nonCommit.code, 1, nonCommit.stderr);
  assert.match(nonCommit.stderr, /出错：起点「[0-9a-f]{40}」不是提交/);
  await noJobs(c.home);
  assert.deepEqual((await readdir(join(c.home, 'planning-snapshots')).catch(() => [])).filter(name => name.endsWith('.json')), []);
  const result = await c.cli(['plan', 'dispatch', '测试', 'TASK-001', '--who', 'codex:high', '--base', 'feature']);
  assert.equal(result.code, 0, result.stderr);
  const jobs = await c.jobs();
  assert.equal(jobs.length, 1);
  assert.equal(jobs[0].base, feature);
  assert.notEqual(jobs[0].base, main);
  assert.equal(await c.git(['-C', jobs[0].worktree, 'rev-parse', 'HEAD']), feature);
  assert.equal(await readFile(join(jobs[0].worktree, 'src/only-on-branch.ts'), 'utf8'), 'export const only = 1;\n');
});
