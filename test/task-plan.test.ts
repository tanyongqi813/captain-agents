import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdir, readFile, realpath, symlink, writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import type { TestContext } from 'node:test';
import { context, exec } from './helpers.ts';
import { CAPSULE_SECTIONS, MAX_ACCEPTANCE_ITEMS, MAX_LIST_BYTES, MAX_TASKS, TASK_SECTIONS, capsuleFingerprint, parseDependencies, parseTaskSpec, readDispatchCapsule, readHandoffReport, readTaskPlan, resolveTaskSpec, sourceAnchors } from '../src/core/task-plan.ts';
import { addProject } from '../src/core/project.ts';
import { ensureHome } from '../src/core/paths.ts';
import { readyTask } from '../src/core/plan-dispatch.ts';
import { buildView } from '../src/core/view.ts';

// 任务规划识别（docs/tasks/TASK-005.md）：只读、路径边界、状态/依赖校验、单项目损坏隔离。

// 在临时仓库里铺一批文件（key 是仓库内相对路径，用 / 分隔）。
async function repoWith(t: TestContext, files: Record<string, string>) {
  const c = await context(t);
  for (const [rel, content] of Object.entries(files)) {
    const target = join(c.repo, ...rel.split('/'));
    await mkdir(dirname(target), { recursive: true });
    await writeFile(target, content);
  }
  return c;
}

// 造一份合法的 Task Spec 文本；字段可覆盖，omit 可整体删掉某个头部字段。
function specText(fields: { status?: string; deps?: string; suggested?: string; goal?: string; acceptance?: string[]; omit?: Array<'status' | 'deps'> } = {}): string {
  const lines = [
    '# TASK-000：样例',
    '',
  ];
  if (!fields.omit?.includes('status')) lines.push(`- 状态：\`${fields.status ?? 'READY'}\``);
  lines.push('- 优先级：`P1`', '- 难度等级：`Medium`');
  if (!fields.omit?.includes('deps')) lines.push(`- 前置任务：${fields.deps ?? '无'}`);
  if (fields.suggested) lines.push(`- 推荐执行者：${fields.suggested}`);
  lines.push('', '## 业务结果', '', fields.goal ?? '把事办成。', '', '## 验收标准', '',
    ...(fields.acceptance ?? ['第一条验收通过。', '第二条验收通过。']).map((item, i) => `${i + 1}. ${item}`), '');
  return lines.join('\n');
}

function listTable(rows: string[][]): string {
  return ['# 功能任务清单', '', '| ID | 标题 | 状态 | 优先级 | 难度 | 前置任务 |', '|---|---|---|---|---|---|',
    ...rows.map(cells => `| ${cells.join(' | ')} |`), ''].join('\n');
}

const row = (id: string, title: string, status: string, deps = '无') => [`[${id}](tasks/${id}.md)`, title, status, 'P1', 'Medium', deps];

test('没有 docs/TASK_LIST.md：present 为 false，无诊断，旧项目行为不变', async t => {
  const c = await repoWith(t, { 'README.md': '普通仓库' });
  const plan = await readTaskPlan({ name: 'demo', repo: c.repo });
  assert.equal(plan.present, false);
  assert.deepEqual(plan.tasks, []);
  assert.deepEqual(plan.ready, []);
  assert.deepEqual(plan.diagnostics, []);
});

test('Task Spec 只提取有界执行胶囊：相对路径、锚点、命令与已知基线', () => {
  const spec = parseTaskSpec(`${specText()}\n## 精确锚点\n\n- \`src/a.ts\` 的 \`run\`\n\n## 执行边界\n\n- 可修改：\`src/a.ts\`、\`test/a.test.ts\`、\`../escape\`、\`/absolute\`\n- 修改文件上限：2\n\n## 执行者验证\n\n\`\`\`bash\nnpm run typecheck\nnode --test test/a.test.ts\n\`\`\`\n\n## 已知基线\n\n- quota 的 PTY 用例不排查\n`);
  assert.deepEqual(spec.execution, {
    files: ['src/a.ts', 'test/a.test.ts'], fileLimit: 2,
    anchors: ['src/a.ts 的 run'],
    verification: ['npm run typecheck', 'node --test test/a.test.ts'],
    baseline: ['quota 的 PTY 用例不排查'],
  });
});

test('合法台账与 specs：稳定输出任务、依赖、状态、目标、验收与 ready 队列', async t => {
  const c = await repoWith(t, {
    'docs/TASK_LIST.md': listTable([
      row('TASK-001', '第一个任务', 'PASSED'),
      row('TASK-002', '第二个任务', 'READY', 'TASK-001 PASSED'),
      row('TASK-003', '未就绪任务', 'DRAFT'),
    ]),
    'docs/tasks/TASK-001.md': specText({ status: 'PASSED', suggested: 'Codex' }),
    'docs/tasks/TASK-002.md': specText({ deps: 'TASK-001 PASSED', goal: '让依赖通过的任务也能跑起来。' }),
    'docs/tasks/TASK-003.md': specText({ status: 'DRAFT', acceptance: ['只有一条。'] }),
  });
  const plan = await readTaskPlan({ name: 'demo', repo: c.repo });
  assert.equal(plan.present, true);
  assert.equal(plan.tasks.length, 3);
  const [one, two, three] = plan.tasks;
  assert.equal(one.id, 'TASK-001');
  assert.equal(one.title, '第一个任务');
  assert.equal(one.status, 'PASSED');
  assert.equal(one.known, true);
  assert.equal(one.goal, '把事办成。');
  assert.deepEqual(one.acceptance, ['第一条验收通过。', '第二条验收通过。']);
  assert.equal(one.spec, 'docs/tasks/TASK-001.md');
  assert.equal(one.suggested, 'Codex');
  assert.deepEqual(one.problems, []);
  assert.equal(one.ready, false); // PASSED 是已通过，不是可执行
  assert.deepEqual(two.deps, [{ id: 'TASK-001', accepted: ['PASSED'] }]);
  assert.equal(two.goal, '让依赖通过的任务也能跑起来。');
  assert.equal(two.ready, true);
  assert.equal(three.ready, false); // DRAFT 不是 READY
  assert.deepEqual(plan.ready, ['TASK-002']);
  assert.deepEqual(plan.diagnostics, []);
});

test('READY 但前置任务未通过：不进 ready，并说明原因', async t => {
  const c = await repoWith(t, {
    'docs/TASK_LIST.md': listTable([row('TASK-001', '底层', 'IN_PROGRESS'), row('TASK-002', '上层', 'READY', 'TASK-001 PASSED')]),
    'docs/tasks/TASK-001.md': specText({ status: 'IN_PROGRESS' }),
    'docs/tasks/TASK-002.md': specText({ deps: 'TASK-001 PASSED' }),
  });
  const plan = await readTaskPlan({ name: 'demo', repo: c.repo });
  assert.deepEqual(plan.ready, []);
  const upper = plan.tasks.find(task => task.id === 'TASK-002')!;
  assert.match(upper.problems.join('\n'), /前置任务 TASK-001 当前状态是 IN_PROGRESS/);
  assert.match(plan.diagnostics.map(d => d.message).join('\n'), /尚未通过/);
});

test('spec 明确接受的等价通过状态（PASSED 或 PASSED_WITH_NOTES）也算通过', async t => {
  const c = await repoWith(t, {
    'docs/TASK_LIST.md': listTable([row('TASK-001', '底层', 'PASSED_WITH_NOTES'), row('TASK-002', '上层', 'READY', 'TASK-001 PASSED 或 PASSED_WITH_NOTES')]),
    'docs/tasks/TASK-001.md': specText({ status: 'PASSED_WITH_NOTES' }),
    'docs/tasks/TASK-002.md': specText({ deps: 'TASK-001 PASSED 或 PASSED_WITH_NOTES' }),
  });
  const plan = await readTaskPlan({ name: 'demo', repo: c.repo });
  // TASK-001 已通过（PASSED_WITH_NOTES），不是 READY，本身不可执行；它的通过状态放行 TASK-002。
  assert.deepEqual(plan.ready, ['TASK-002']);
});

test('未知状态：诊断、known 为 false、不可派发', async t => {
  const c = await repoWith(t, {
    'docs/TASK_LIST.md': listTable([row('TASK-001', '怪任务', 'WIP')]),
    'docs/tasks/TASK-001.md': specText({ status: 'WIP' }),
  });
  const plan = await readTaskPlan({ name: 'demo', repo: c.repo });
  const task = plan.tasks[0];
  assert.equal(task.known, false);
  assert.equal(task.ready, false);
  assert.match(task.problems.join('\n'), /未知状态 WIP/);
  assert.ok(plan.diagnostics.some(d => d.level === 'error' && /未知状态 WIP/.test(d.message)));
});

test('台账表状态与 spec 不一致：以 spec 为准并给 warn', async t => {
  const c = await repoWith(t, {
    'docs/TASK_LIST.md': listTable([row('TASK-001', '任务', 'READY')]),
    'docs/tasks/TASK-001.md': specText({ status: 'DRAFT' }),
  });
  const plan = await readTaskPlan({ name: 'demo', repo: c.repo });
  assert.equal(plan.tasks[0].status, 'DRAFT');
  assert.equal(plan.tasks[0].ready, false);
  assert.ok(plan.diagnostics.some(d => d.level === 'warn' && /不一致，以 Task Spec 为准/.test(d.message)));
});

test('重复 ID：两个都标问题，不可派发', async t => {
  const c = await repoWith(t, {
    'docs/TASK_LIST.md': listTable([row('TASK-001', '甲', 'READY'), row('TASK-001', '乙', 'READY')]),
    'docs/tasks/TASK-001.md': specText(),
  });
  const plan = await readTaskPlan({ name: 'demo', repo: c.repo });
  assert.equal(plan.tasks.length, 2);
  for (const task of plan.tasks) {
    assert.equal(task.ready, false);
    assert.match(task.problems.join('\n'), /重复出现/);
  }
  assert.deepEqual(plan.ready, []);
});

test('缺失 spec：标问题、不可派发；spec 字段为 null', async t => {
  const c = await repoWith(t, {
    'docs/TASK_LIST.md': listTable([row('TASK-001', '没有 spec', 'READY'), row('TASK-002', '正常', 'READY')]),
    'docs/tasks/TASK-002.md': specText(),
  });
  const plan = await readTaskPlan({ name: 'demo', repo: c.repo });
  const missing = plan.tasks.find(task => task.id === 'TASK-001')!;
  assert.equal(missing.spec, null);
  assert.equal(missing.ready, false);
  assert.match(missing.problems.join('\n'), /缺少 Task Spec/);
  assert.deepEqual(plan.ready, ['TASK-002']);
});

test('未知依赖：诊断、不可派发', async t => {
  const c = await repoWith(t, {
    'docs/TASK_LIST.md': listTable([row('TASK-002', '悬空依赖', 'READY', 'TASK-999 PASSED')]),
    'docs/tasks/TASK-002.md': specText({ deps: 'TASK-999 PASSED' }),
  });
  const plan = await readTaskPlan({ name: 'demo', repo: c.repo });
  assert.equal(plan.tasks[0].ready, false);
  assert.match(plan.tasks[0].problems.join('\n'), /未知前置任务 TASK-999/);
});

test('循环依赖：双方都标问题，不可派发', async t => {
  const c = await repoWith(t, {
    'docs/TASK_LIST.md': listTable([row('TASK-001', '甲', 'READY', 'TASK-002 PASSED'), row('TASK-002', '乙', 'READY', 'TASK-001 PASSED')]),
    'docs/tasks/TASK-001.md': specText({ deps: 'TASK-002 PASSED' }),
    'docs/tasks/TASK-002.md': specText({ deps: 'TASK-001 PASSED' }),
  });
  const plan = await readTaskPlan({ name: 'demo', repo: c.repo });
  assert.deepEqual(plan.ready, []);
  for (const task of plan.tasks) assert.match(task.problems.join('\n'), /循环依赖/);
});

test('spec 缺少“状态”字段：诊断并禁止派发，不回退台账状态', async t => {
  const c = await repoWith(t, {
    // 台账表写 READY：以前会回退成 READY 直接放行，现在必须拦住。
    'docs/TASK_LIST.md': listTable([row('TASK-001', '没写状态', 'READY')]),
    'docs/tasks/TASK-001.md': specText({ omit: ['status'] }),
  });
  const plan = await readTaskPlan({ name: 'demo', repo: c.repo });
  const task = plan.tasks[0];
  assert.equal(task.ready, false);
  assert.equal(task.status, '');
  assert.equal(task.known, false);
  assert.match(task.problems.join('\n'), /缺少或无法解析“状态”字段/);
  assert.deepEqual(plan.ready, []);
});

test('spec 缺少“前置任务”字段：诊断并禁止派发，不当成无依赖', async t => {
  const c = await repoWith(t, {
    'docs/TASK_LIST.md': listTable([row('TASK-001', '没写依赖', 'READY')]),
    'docs/tasks/TASK-001.md': specText({ omit: ['deps'] }),
  });
  const plan = await readTaskPlan({ name: 'demo', repo: c.repo });
  const task = plan.tasks[0];
  assert.equal(task.ready, false);
  assert.deepEqual(task.deps, []);
  assert.match(task.problems.join('\n'), /缺少或无法解析“前置任务”字段/);
  assert.deepEqual(plan.ready, []);
});

test('spec“前置任务”字段畸形（没有 TASK-数字）：诊断并禁止派发', async t => {
  const c = await repoWith(t, {
    'docs/TASK_LIST.md': listTable([row('TASK-001', '乱写依赖', 'READY')]),
    'docs/tasks/TASK-001.md': specText({ deps: '先把基础做完' }),
  });
  const plan = await readTaskPlan({ name: 'demo', repo: c.repo });
  const task = plan.tasks[0];
  assert.equal(task.ready, false);
  assert.deepEqual(task.deps, []);
  assert.match(task.problems.join('\n'), /缺少或无法解析“前置任务”字段/);
  assert.deepEqual(plan.ready, []);
});

test('台账行 ID 与 spec 文件 ID 不一致：诊断并禁止派发，不把别人的状态读到自己名下', async t => {
  const c = await repoWith(t, {
    'docs/TASK_LIST.md': ['# 清单', '', '| ID | 标题 | 状态 | 优先级 | 难度 | 前置任务 |', '|---|---|---|---|---|---|',
      `| [TASK-001](tasks/TASK-002.md) | 张冠李戴 | READY | P1 | Medium | 无 |`, ''].join('\n'),
    // 文件本身 PASSED：若被 TASK-001 绑定会被当成已通过；真正合法的 READY 身份应属于 TASK-002。
    'docs/tasks/TASK-002.md': specText({ status: 'PASSED' }),
  });
  const plan = await readTaskPlan({ name: 'demo', repo: c.repo });
  const task = plan.tasks[0];
  assert.equal(task.id, 'TASK-001');
  assert.equal(task.ready, false);
  assert.equal(task.spec, null);
  assert.equal(task.status, '');
  assert.match(task.problems.join('\n'), /台账行 ID 与 Task Spec 文件（tasks\/TASK-002\.md）不一致/);
  assert.deepEqual(plan.ready, []);
});

test('PASSED_WITH_NOTES 是合法状态：不产生错误诊断，也能作为依赖的等价通过状态', async t => {
  const c = await repoWith(t, {
    'docs/TASK_LIST.md': listTable([row('TASK-001', '带备注通过', 'PASSED_WITH_NOTES'), row('TASK-002', '后续', 'READY', 'TASK-001 PASSED 或 PASSED_WITH_NOTES')]),
    'docs/tasks/TASK-001.md': specText({ status: 'PASSED_WITH_NOTES' }),
    'docs/tasks/TASK-002.md': specText({ deps: 'TASK-001 PASSED 或 PASSED_WITH_NOTES' }),
  });
  const plan = await readTaskPlan({ name: 'demo', repo: c.repo });
  const first = plan.tasks.find(task => task.id === 'TASK-001')!;
  assert.equal(first.known, true);
  assert.deepEqual(first.problems, []);
  assert.equal(first.ready, false); // 已通过，不是 READY
  assert.deepEqual(plan.ready, ['TASK-002']);
  // 整个规划没有任何错误级诊断（PASSED_WITH_NOTES 不再被报“未知状态”）。
  assert.deepEqual(plan.diagnostics.filter(d => d.level === 'error'), []);
});

test('路径穿越与绝对路径：拒绝读取并给诊断', async t => {
  const c = await context(t);
  await mkdir(join(c.repo, 'docs', 'tasks'), { recursive: true });
  await writeFile(join(c.repo, 'docs', 'escape.md'), specText());
  const table = ['# 清单', '', '| ID | 标题 | 状态 | 优先级 | 难度 | 前置任务 |', '|---|---|---|---|---|---|',
    `| [TASK-001](../escape.md) | 穿越 | READY | P1 | Medium | 无 |`,
    `| [TASK-002](/etc/passwd) | 绝对 | READY | P1 | Medium | 无 |`,
    `| [TASK-003](C:\\\\Windows\\\\x.md) | 盘符 | READY | P1 | Medium | 无 |`,
    ''].join('\n');
  await writeFile(join(c.repo, 'docs', 'TASK_LIST.md'), table);
  const plan = await readTaskPlan({ name: 'demo', repo: c.repo });
  assert.equal(plan.tasks.length, 3);
  assert.match(plan.tasks[0].problems.join('\n'), /路径包含 \.\./);
  assert.match(plan.tasks[1].problems.join('\n'), /绝对路径/);
  assert.match(plan.tasks[2].problems.join('\n'), /绝对路径/);
  assert.deepEqual(plan.ready, []);
});

test('指向仓库外的符号链接：拒绝读取并给诊断', { skip: process.platform === 'win32' ? '只属于 macOS：Windows 上创建符号链接需要开发模式或提权，流水线上建不了' : false }, async t => {
  const c = await context(t);
  const outsideDir = join(c.temp, 'elsewhere');
  await mkdir(outsideDir, { recursive: true });
  await writeFile(join(outsideDir, 'TASK-001.md'), specText());
  await mkdir(join(c.repo, 'docs', 'tasks'), { recursive: true });
  await symlink(join(outsideDir, 'TASK-001.md'), join(c.repo, 'docs', 'tasks', 'TASK-001.md'));
  await writeFile(join(c.repo, 'docs', 'TASK_LIST.md'), listTable([row('TASK-001', '借道', 'READY')]));
  const plan = await readTaskPlan({ name: 'demo', repo: c.repo });
  assert.equal(plan.tasks[0].ready, false);
  assert.match(plan.tasks[0].problems.join('\n'), /符号链接指向了仓库外/);
  assert.deepEqual(plan.ready, []);
});

test('台账入口本身指向仓库外：整个规划忽略并给诊断', { skip: process.platform === 'win32' ? '只属于 macOS：Windows 上创建符号链接需要开发模式或提权，流水线上建不了' : false }, async t => {
  const c = await context(t);
  const outsideDir = join(c.temp, 'elsewhere');
  await mkdir(outsideDir, { recursive: true });
  await writeFile(join(outsideDir, 'TASK_LIST.md'), listTable([row('TASK-001', '借道', 'READY')]));
  await mkdir(join(c.repo, 'docs'), { recursive: true });
  await symlink(join(outsideDir, 'TASK_LIST.md'), join(c.repo, 'docs', 'TASK_LIST.md'));
  const plan = await readTaskPlan({ name: 'demo', repo: c.repo });
  assert.equal(plan.present, true);
  assert.deepEqual(plan.tasks, []);
  assert.ok(plan.diagnostics.some(d => d.level === 'error' && /符号链接指向了仓库外/.test(d.message)));
});

test('超大台账截断：按上限读取并给 warn，不报错', async t => {
  const c = await context(t);
  await mkdir(join(c.repo, 'docs', 'tasks'), { recursive: true });
  // 第一行是合法任务，后面用注释行垫到超过上限。
  const pad = `| [TASK-001](tasks/TASK-001.md) | 任务 | READY | P1 | Medium | 无 |\n` + `| 不是任务行只是填充 ${'字'.repeat(200)} |\n`.repeat(Math.ceil((MAX_LIST_BYTES + 1024) / 210));
  await writeFile(join(c.repo, 'docs', 'TASK_LIST.md'), pad);
  await writeFile(join(c.repo, 'docs', 'tasks', 'TASK-001.md'), specText());
  const plan = await readTaskPlan({ name: 'demo', repo: c.repo });
  assert.equal(plan.present, true);
  assert.ok(plan.diagnostics.some(d => d.level === 'warn' && /截断读取/.test(d.message)));
  assert.deepEqual(plan.tasks.map(task => task.id), ['TASK-001']);
});

test('任务数量超上限：截断并给 warn', async t => {
  const c = await context(t);
  await mkdir(join(c.repo, 'docs', 'tasks'), { recursive: true });
  const lines: string[] = [];
  for (let i = 1; i <= MAX_TASKS + 5; i++) lines.push(`| [TASK-${i}](tasks/TASK-${i}.md) | 任务${i} | READY | P1 | Medium | 无 |`);
  await writeFile(join(c.repo, 'docs', 'TASK_LIST.md'), ['# 清单', '', '| ID | 标题 | 状态 | 优先级 | 难度 | 前置任务 |', '|---|---|---|---|---|---|', ...lines, ''].join('\n'));
  const plan = await readTaskPlan({ name: 'demo', repo: c.repo });
  assert.equal(plan.tasks.length, MAX_TASKS);
  assert.ok(plan.diagnostics.some(d => d.level === 'warn' && /超出部分不再读取/.test(d.message)));
});

test('验收条目超过条数上限：只保留前 20 条', async t => {
  const items = Array.from({ length: MAX_ACCEPTANCE_ITEMS + 5 }, (_, i) => `第 ${i + 1} 条验收。`);
  const c = await repoWith(t, {
    'docs/TASK_LIST.md': listTable([row('TASK-001', '任务', 'READY')]),
    'docs/tasks/TASK-001.md': specText({ acceptance: items }),
  });
  const plan = await readTaskPlan({ name: 'demo', repo: c.repo });
  assert.equal(plan.tasks[0].acceptance.length, MAX_ACCEPTANCE_ITEMS);
  assert.equal(plan.tasks[0].acceptance[0], '第 1 条验收。');
});

// 登记两个项目，一个规划损坏、一个正常，确认看板照常加载且互不影响。
async function registryWithProjects(t: TestContext, plans: Record<string, Record<string, string>>) {
  const c = await context(t);
  const before = process.env.XAGENTS_HOME;
  process.env.XAGENTS_HOME = c.home;
  t.after(() => { if (before === undefined) delete process.env.XAGENTS_HOME; else process.env.XAGENTS_HOME = before; });
  await ensureHome();
  for (const [name, files] of Object.entries(plans)) {
    const repo = join(c.temp, `repo-${name}`);
    await mkdir(repo, { recursive: true });
    const init = await exec('git', ['init', '-b', 'main'], repo, c.env);
    assert.equal(init.code, 0, init.stderr);
    for (const [rel, content] of Object.entries(files)) {
      const target = join(repo, ...rel.split('/'));
      await mkdir(dirname(target), { recursive: true });
      await writeFile(target, content);
    }
    await addProject(name, await realpath(repo), {});
  }
  return c;
}

test('单个项目规划损坏：不影响其他项目，也不阻止看板加载', async t => {
  const c = await registryWithProjects(t, {
    good: {
      'docs/TASK_LIST.md': listTable([row('TASK-001', '好任务', 'READY')]),
      'docs/tasks/TASK-001.md': specText(),
    },
    broken: {
      'docs/TASK_LIST.md': '这不是一张任务表，只是一段坏掉的文字。',
    },
  });
  const view = await buildView();
  assert.ok(view.plans.good.present);
  assert.deepEqual(view.plans.good.ready, ['TASK-001']);
  assert.equal(view.plans.broken.present, true);
  assert.ok(view.plans.broken.diagnostics.some(d => d.level === 'error'));
  assert.ok(Array.isArray(view.jobs));
});

test('仓库已删除的已登记项目：规划读取失败兜成诊断，看板照常', async t => {
  const c = await context(t);
  const before = process.env.XAGENTS_HOME;
  process.env.XAGENTS_HOME = c.home;
  t.after(() => { if (before === undefined) delete process.env.XAGENTS_HOME; else process.env.XAGENTS_HOME = before; });
  await ensureHome();
  const gone = join(c.temp, 'gone-repo');
  await mkdir(gone, { recursive: true });
  const init = await exec('git', ['init', '-b', 'main'], gone, c.env);
  assert.equal(init.code, 0, init.stderr);
  await addProject('gone', await realpath(gone), {});
  const { rm } = await import('node:fs/promises');
  await rm(gone, { recursive: true, force: true });
  const view = await buildView();
  assert.equal(view.plans.gone.present, true);
  assert.ok(view.plans.gone.diagnostics.some(d => /读取任务规划失败/.test(d.message)));
});

// 打开 Task Spec 的受控解析（docs/tasks/TASK-006.md）：主进程只按“已登记项目名 + 仓库内 spec 相对路径”还原文件。
test('打开 Task Spec：只认已登记项目里规划过的相对路径，解析出仓库内的真实文件', async t => {
  const c = await registryWithProjects(t, {
    demo: {
      'docs/TASK_LIST.md': listTable([row('TASK-001', '任务', 'READY')]),
      'docs/tasks/TASK-001.md': specText(),
    },
  });
  const file = await resolveTaskSpec('demo', 'docs/tasks/TASK-001.md');
  assert.equal(file, await realpath(join(c.temp, 'repo-demo', 'docs', 'tasks', 'TASK-001.md')));
  assert.equal(await readFile(file, 'utf8'), specText());
  // 反斜杠写法（Windows 或窗口里手抄的）按同样的契约读，路径规范化后仍指向同一个文件。
  assert.equal(await resolveTaskSpec('demo', 'docs\\tasks\\TASK-001.md'), file);
});

test('打开 Task Spec：绝对路径、..、别的文件名、未登记项目、台账里没有的 spec 一律拒绝', async t => {
  const c = await registryWithProjects(t, {
    demo: {
      'docs/TASK_LIST.md': listTable([row('TASK-001', '任务', 'READY')]),
      'docs/tasks/TASK-001.md': specText(),
      'docs/README.md': '# 说明\n',
      'notes/TASK-001.md': specText(),
    },
  });
  const absolute = join(c.temp, 'repo-demo', 'docs', 'tasks', 'TASK-001.md');
  for (const rel of [absolute, 'C:\\repo\\docs\\tasks\\TASK-001.md', 'docs/tasks/../../secrets.md', '../TASK-001.md',
    'docs/README.md', 'docs/tasks/TASK-002.md', 'notes/TASK-001.md', 'tasks/TASK-001.md', '']) {
    await assert.rejects(resolveTaskSpec('demo', rel), /路径不合法|路径无效|任务规划里没有/, rel);
  }
  // 形状合法但规划里没有这份 spec（比如 TASK-002 的文件不在台账上）：同样拒绝，不按路径去翻库。
  await assert.rejects(resolveTaskSpec('demo', 'docs/tasks/TASK-002.md'), /任务规划里没有/);
  await assert.rejects(resolveTaskSpec('没登记的项目', 'docs/tasks/TASK-001.md'));
  await assert.rejects(resolveTaskSpec('../demo', 'docs/tasks/TASK-001.md'), /名字只能包含/);
  for (const bad of [null, 5, {}, ['docs/tasks/TASK-001.md'], 'docs/tasks/TASK-' + '1'.repeat(300) + '.md']) {
    await assert.rejects(resolveTaskSpec('demo', bad), /路径无效|路径不合法/);
  }
  await assert.rejects(resolveTaskSpec(null as unknown, 'docs/tasks/TASK-001.md'), /项目标识无效/);
});

test('打开 Task Spec：spec 换成指向仓库外的符号链接后拒绝打开', async t => {
  const c = await registryWithProjects(t, {
    demo: {
      'docs/TASK_LIST.md': listTable([row('TASK-001', '任务', 'READY')]),
      'docs/tasks/TASK-001.md': specText(),
    },
  });
  const repo = join(c.temp, 'repo-demo');
  const outside = join(c.temp, 'outside.md');
  await writeFile(outside, '仓库外的文件\n');
  // 规划读取时先确认过一次；之后把文件换成跑到仓库外的链接，打开前必须再挡一次。
  const { rm } = await import('node:fs/promises');
  await rm(join(repo, 'docs', 'tasks', 'TASK-001.md'));
  await symlink(outside, join(repo, 'docs', 'tasks', 'TASK-001.md'));
  await assert.rejects(resolveTaskSpec('demo', 'docs/tasks/TASK-001.md'), /仓库外|没有 .*这份 Task Spec|找不到/);
});

function contractSpec(id: string, status: string, deps: string, attempt = 'none'): string {
  return [`# ${id} — 契约任务`, '', '- handoff_contract: `1`', `- status: \`${status}\``, '- priority: `P1`', '- difficulty: `Medium`',
    `- dependencies: \`${deps}\``, `- current_attempt: \`${attempt}\``, '', '## 业务结果', '', '办成。', '', '## 验收标准', '', '1. 办成。', ''].join('\n');
}

test('契约 1 的状态、依赖和当前执行指针按同一套规则进入可执行队列', async t => {
  const c = await repoWith(t, {
    'docs/TASK_LIST.md': listTable([
      row('TASK-001', '底层', 'PASSED'),
      row('TASK-002', '上层', 'READY', 'TASK-001[PASSED]'),
    ]),
    'docs/tasks/TASK-001.md': contractSpec('TASK-001', 'PASSED', 'none'),
    'docs/tasks/TASK-002.md': contractSpec('TASK-002', 'READY', 'TASK-001[PASSED]', '01'),
  });
  const plan = await readTaskPlan({ name: 'demo', repo: c.repo });
  assert.deepEqual(plan.ready, ['TASK-002']);
  assert.deepEqual(plan.tasks[1].deps, [{ id: 'TASK-001', accepted: ['PASSED'] }]);
  assert.equal(plan.tasks[1].currentAttempt, '01');
  assert.equal(plan.tasks[1].contract, '1');
  assert.deepEqual(plan.diagnostics, []);
});

test('dependencies 写 none 时当成没有前置任务，不拦派发', async t => {
  const c = await repoWith(t, {
    'docs/TASK_LIST.md': listTable([row('TASK-001', '单独', 'READY')]),
    'docs/tasks/TASK-001.md': contractSpec('TASK-001', 'READY', 'none', '01'),
  });
  const plan = await readTaskPlan({ name: 'demo', repo: c.repo });
  assert.deepEqual(plan.tasks[0].deps, []);
  assert.deepEqual(plan.ready, ['TASK-001']);
});

test('只接受 PASSED_WITH_NOTES 时，前置任务停在 PASSED 不能派发', async t => {
  const c = await repoWith(t, {
    'docs/TASK_LIST.md': listTable([row('TASK-001', '底层', 'PASSED'), row('TASK-002', '上层', 'READY')]),
    'docs/tasks/TASK-001.md': contractSpec('TASK-001', 'PASSED', 'none'),
    'docs/tasks/TASK-002.md': contractSpec('TASK-002', 'READY', 'TASK-001[PASSED_WITH_NOTES]'),
  });
  const plan = await readTaskPlan({ name: 'demo', repo: c.repo });
  assert.deepEqual(plan.ready, []);
  assert.match(plan.tasks[1].problems.join('\n'), /尚未通过/);
});

test('旧写法里的“已通过”算 PASSED；没写通过状态的句子不猜', async t => {
  const accepted = await repoWith(t, {
    'docs/TASK_LIST.md': listTable([row('TASK-001', '底层', 'PASSED'), row('TASK-002', '上层', 'READY')]),
    'docs/tasks/TASK-001.md': specText({ status: 'PASSED' }),
    'docs/tasks/TASK-002.md': specText({ deps: 'TASK-001 已通过' }),
  });
  assert.deepEqual((await readTaskPlan({ name: 'demo', repo: accepted.repo })).ready, ['TASK-002']);
  const vague = await repoWith(t, {
    'docs/TASK_LIST.md': listTable([row('TASK-001', '底层', 'PASSED'), row('TASK-002', '上层', 'READY')]),
    'docs/tasks/TASK-001.md': specText({ status: 'PASSED' }),
    'docs/tasks/TASK-002.md': specText({ deps: 'TASK-001 做完再说' }),
  });
  const plan = await readTaskPlan({ name: 'demo', repo: vague.repo });
  assert.deepEqual(plan.ready, []);
  assert.match(plan.tasks[1].problems.join('\n'), /前置任务/);
});

test('机器诊断给出稳定编号：未知状态、含糊状态和循环依赖', async t => {
  const c = await repoWith(t, {
    'docs/TASK_LIST.md': listTable([
      row('TASK-001', '甲', 'READY', 'TASK-002 PASSED'),
      row('TASK-002', '乙', 'WAITING_REVIEW', 'TASK-001 PASSED'),
      row('TASK-003', '丙', 'WIP'),
    ]),
    'docs/tasks/TASK-001.md': specText({ deps: 'TASK-002 PASSED' }),
    'docs/tasks/TASK-002.md': specText({ status: 'WAITING_REVIEW', deps: 'TASK-001 PASSED' }),
    'docs/tasks/TASK-003.md': specText({ status: 'WIP' }),
  });
  const report = await readHandoffReport(c.repo);
  assert.equal(report.contractVersion, 1);
  assert.ok(report.diagnostics.some(item => item.code === 'UNKNOWN_STATUS' && item.taskId === 'TASK-003'));
  assert.ok(report.diagnostics.some(item => item.code === 'AMBIGUOUS_STATUS' && item.taskId === 'TASK-002'));
  assert.ok(report.diagnostics.some(item => item.code === 'DEPENDENCY_CYCLE'));
  assert.deepEqual(report.dispatchable, []);
});

test('非 READY 只因前置未通过时不报 error，READY 仍被阻断；未知依赖和循环照旧阻断', async t => {
  const c = await repoWith(t, {
    'docs/TASK_LIST.md': listTable([
      row('TASK-001', '底层', 'DRAFT'),
      row('TASK-002', '等待中', 'DRAFT', 'TASK-001 PASSED'),
      row('TASK-003', '可执行', 'READY', 'TASK-001 PASSED'),
      row('TASK-004', '悬空', 'DRAFT', 'TASK-999 PASSED'),
      row('TASK-005', '环甲', 'DRAFT', 'TASK-006 PASSED'),
      row('TASK-006', '环乙', 'DRAFT', 'TASK-005 PASSED'),
    ]),
    'docs/tasks/TASK-001.md': specText({ status: 'DRAFT' }),
    'docs/tasks/TASK-002.md': specText({ status: 'DRAFT', deps: 'TASK-001 PASSED' }),
    'docs/tasks/TASK-003.md': specText({ deps: 'TASK-001 PASSED' }),
    'docs/tasks/TASK-004.md': specText({ status: 'DRAFT', deps: 'TASK-999 PASSED' }),
    'docs/tasks/TASK-005.md': specText({ status: 'DRAFT', deps: 'TASK-006 PASSED' }),
    'docs/tasks/TASK-006.md': specText({ status: 'DRAFT', deps: 'TASK-005 PASSED' }),
  });
  const plan = await readTaskPlan({ name: 'demo', repo: c.repo });
  const messages = plan.diagnostics.map(item => item.message).join('\n');
  assert.equal(plan.diagnostics.some(item => item.level === 'error' && /TASK-002/.test(item.message) && /尚未通过/.test(item.message)), false);
  assert.match(messages, /TASK-003：前置任务 TASK-001/);
  assert.match(messages, /未知前置任务 TASK-999/);
  assert.match(messages, /TASK-005：循环依赖/);
  assert.match(messages, /TASK-006：循环依赖/);
  assert.deepEqual(plan.ready, []);
});

test('括号内终态只认 PASSED 与 PASSED_WITH_NOTES，非法、空项和重复都拒绝', async t => {
  assert.deepEqual(parseDependencies('TASK-001[PASSED_WITH_NOTES|PASSED]'), [{ id: 'TASK-001', accepted: ['PASSED_WITH_NOTES', 'PASSED'] }]);
  for (const deps of ['TASK-001[READY]', 'TASK-001[]', 'TASK-001[PASSED|]', 'TASK-001[PASSED|PASSED]', 'TASK-001[passed]']) {
    assert.throws(() => parseDependencies(deps), /不合法|重复|无法识别/, deps);
  }
  const c = await repoWith(t, {
    'docs/TASK_LIST.md': listTable([row('TASK-001', '底层', 'PASSED'), row('TASK-002', '上层', 'READY')]),
    'docs/tasks/TASK-001.md': contractSpec('TASK-001', 'PASSED', 'none'),
    'docs/tasks/TASK-002.md': contractSpec('TASK-002', 'READY', 'TASK-001[READY]'),
  });
  const plan = await readTaskPlan({ name: 'demo', repo: c.repo });
  assert.deepEqual(plan.ready, []);
  assert.match(plan.tasks[1].problems.join('\n'), /前置任务/);
  const report = await readHandoffReport(c.repo);
  assert.ok(report.diagnostics.some(item => item.code === 'DEPENDENCY_UNPARSEABLE' && item.taskId === 'TASK-002'));
});

// TASK-025：契约七列表 + 一份合法的当前 Capsule。dispatchable 和派发胶囊的读取边界都在这里验。
function contractList(rows: string[][]): string {
  return ['# 功能任务清单', '', '| ID | 标题 | 状态 | 优先级 | 难度 | 前置任务 | 当前执行 |', '|---|---|---|---|---|---|---|',
    ...rows.map(cells => `| ${cells.join(' | ')} |`), ''].join('\n');
}
const contractRow = (id: string, title: string, status: string, deps = 'none', attempt = 'none') =>
  [`[${id}](tasks/${id}.md)`, title, status, 'P1', 'Medium', deps, attempt];

function legalCapsule(id: string, fields: { attempt?: string; state?: string; planning?: string; omit?: string; anchors?: string } = {}): string {
  const attempt = fields.attempt ?? '01';
  const heads = CAPSULE_SECTIONS.filter(name => name !== fields.omit);
  const body = (name: string) => name === '本轮唯一目标' ? `胶囊正文：CAPSULE-ONLY-${id}。`
    : name.startsWith('源码锚点') ? (fields.anchors ?? '1. `src/core/anchor-one.ts` — 只改这一处。')
      : '见长期规划。';
  return [`# Execution Capsule — ${id} / attempt-${attempt}`, '',
    '- handoff_contract: `1`', '- capsule_schema: `2`', `- dispatch_state: \`${fields.state ?? 'READY'}\``,
    `- planning_source: \`${fields.planning ?? `docs/tasks/${id}.md`}\``, `- task_id: \`${id}\``, `- attempt: \`${attempt}\``,
    '- revision_reason: `initial`', '- priority: `P1`', '- difficulty: `Medium`', '- required_planning_lookup: `none`', '',
    ...heads.flatMap(name => [`## ${name}`, '', body(name), ''])].join('\n');
}
// 一份齐全的契约 Task Spec：头部字段 + 全部约定章节，供 dispatchable 的正例用。
function fullContractSpec(id: string, attempt = '01'): string {
  const body: Record<string, string[]> = { '业务结果': ['把这件事办成。'], '验收标准': ['1. 办成了。'] };
  return [`# ${id}：契约任务`, '', '- handoff_contract: `1`', '- status: `READY`', '- priority: `P1`', '- difficulty: `Medium`',
    '- dependencies: `none`', `- current_attempt: \`${attempt}\``, '',
    ...TASK_SECTIONS.flatMap(name => [`## ${name}`, '', ...(body[name] ?? ['见长期规划。']), ''])].join('\n');
}
function readyRepo(t: TestContext, capsule: string | null) {
  return repoWith(t, {
    'docs/TASK_LIST.md': contractList([contractRow('TASK-001', '契约任务', 'READY', 'none', '01')]),
    'docs/tasks/TASK-001.md': fullContractSpec('TASK-001'),
    ...(capsule === null ? {} : { 'docs/execution/TASK-001/attempt-01.md': capsule }),
  });
}

test('父子关系派发入口：真实文档视图和胶囊/readyTask同闸，坏关系全局禁派', async t => {
  const parent = legalCapsule('TASK-001'), child = legalCapsule('TASK-002'), fingerprint = capsuleFingerprint(parent);
  const relation = { schema: 1, parent: 'TASK-001', attempt: '01', capsule: fingerprint, join: 'independent-review',
    children: [{ taskId: 'TASK-002', node: 'one', dependsOn: [] }] };
  const add = (text: string, header: string) => text.replace(/(?=^##[ \t])/m, header + '\n\n');
  const parentSpec = add(fullContractSpec('TASK-001'), `- split_relation: \`${JSON.stringify(relation)}\``);
  const c = await repoWith(t, {
    'docs/TASK_LIST.md': contractList([contractRow('TASK-001', '契约任务', 'READY', 'none', '01'), contractRow('TASK-002', '契约任务', 'READY', 'none', '01')]),
    'docs/tasks/TASK-001.md': parentSpec,
    'docs/tasks/TASK-002.md': add(fullContractSpec('TASK-002'), `- parent_task: \`TASK-001\`\n- parent_capsule: \`${fingerprint}\``),
    'docs/execution/TASK-001/attempt-01.md': parent, 'docs/execution/TASK-002/attempt-01.md': child,
  });
  const beforeHome = process.env.XAGENTS_HOME;
  process.env.XAGENTS_HOME = c.home;
  t.after(() => { if (beforeHome === undefined) delete process.env.XAGENTS_HOME; else process.env.XAGENTS_HOME = beforeHome; });
  await ensureHome(); await addProject('split-view', c.repo, {});
  const plan = await readTaskPlan({ name: 'split-view', repo: c.repo });
  assert.deepEqual(plan.ready, []); assert.ok(plan.tasks.every(task => !task.ready));
  for (const id of ['TASK-001', 'TASK-002']) { await assert.rejects(readDispatchCapsule(c.repo, id), /不能派发/); await assert.rejects(readyTask('split-view', id), /不能派发/); }
  await writeFile(join(c.repo, 'docs/tasks/TASK-001.md'), parentSpec.replace(fingerprint, 'b'.repeat(64)));
  const broken = await readTaskPlan({ name: 'split-view', repo: c.repo });
  assert.deepEqual(broken.ready, []); assert.ok(broken.tasks.every(task => task.problems.some(p => /源版本无效/.test(p))));
});

test('契约齐全时任务进入 dispatchable，派发胶囊读出原文与指纹', async t => {
  const capsule = legalCapsule('TASK-001');
  const c = await readyRepo(t, capsule);
  const report = await readHandoffReport(c.repo);
  assert.deepEqual(report.dispatchable, ['TASK-001']);
  assert.deepEqual(report.diagnostics, []);
  const read = await readDispatchCapsule(c.repo, 'TASK-001');
  assert.equal(read.taskId, 'TASK-001');
  assert.equal(read.attempt, '01');
  assert.equal(read.rel, 'docs/execution/TASK-001/attempt-01.md');
  assert.equal(read.text, capsule);
  assert.equal(read.fingerprint, capsuleFingerprint(capsule));
  // 指纹只统一换行：整份换成 CRLF 还是同一份，正文多一个字就不是。
  assert.equal(capsuleFingerprint(capsule.replace(/\n/g, '\r\n')), read.fingerprint);
  assert.notEqual(capsuleFingerprint(`${capsule}\n`), read.fingerprint);
  assert.notEqual(capsuleFingerprint(capsule.replace('CAPSULE-ONLY', 'CAPSULE-ONLX')), read.fingerprint);
  assert.deepEqual(read.anchors, ['src/core/anchor-one.ts']);
});

test('源码锚点只从限定章节取：别的章节提到的路径不算，重复只算一次', async t => {
  const anchors = '1. `src/core/one.ts` — 改这里。\n2. `src/core/two.ts` — 和这里。\n3. `src/core/one.ts` — 重复。';
  const capsule = legalCapsule('TASK-001', { anchors }).replace('见长期规划。', '顺手看 src/core/extra.ts，但这不是锚点。');
  const c = await readyRepo(t, capsule);
  const read = await readDispatchCapsule(c.repo, 'TASK-001');
  assert.deepEqual(read.anchors, ['src/core/one.ts', 'src/core/two.ts']);
});

test('源码锚点：绝对路径、折返、反斜杠、空项、目录、符号和超过 5 项都不接受', () => {
  assert.deepEqual(sourceAnchors(legalCapsule('TASK-001')), ['src/core/anchor-one.ts']);
  assert.deepEqual(sourceAnchors(legalCapsule('TASK-001', { anchors: '- `package.json`\n- `src/a.ts`' })), ['package.json', 'src/a.ts']);
  const five = Array.from({ length: 6 }, (_, i) => `${i + 1}. \`src/core/a${i}.ts\` — 第 ${i + 1} 处。`).join('\n');
  for (const bad of [
    '1. `/etc/passwd` — 绝对路径',
    '1. `../../outside.ts` — 出仓库',
    '1. `src/../a.ts` — 折返',
    '1. `src\\\\core\\\\a.ts` — 反斜杠',
    '1. `` — 空路径',
    '1. src/core/a.ts — 没写成行内代码',
    '1. `readHandoffReport` — 只有符号，没有文件',
    '1. `src/core/` — 是目录不是文件',
    '1. `src/a.ts` 和 `src/b.ts` 混在一项里',
    five,
  ]) assert.throws(() => sourceAnchors(legalCapsule('TASK-001', { anchors: bad })), /源码锚点/, bad);
  // 章节整段空着也算空锚点。
  assert.throws(() => sourceAnchors(legalCapsule('TASK-001', { anchors: '' })), /没有列出源码锚点/);
  assert.throws(() => sourceAnchors('## 别的\n\n没有。\n'), /没有列出源码锚点/);
});

test('缺 Capsule、路径错配、状态不是 READY 或章节不齐时读不出派发胶囊', async t => {
  const missing = await readyRepo(t, null);
  const report = await readHandoffReport(missing.repo);
  assert.deepEqual(report.dispatchable, []);
  assert.ok(report.diagnostics.some(item => item.code === 'READY_CAPSULE_MISSING' && item.taskId === 'TASK-001'));
  await assert.rejects(readDispatchCapsule(missing.repo, 'TASK-001'), /现在不能派发/);
  // 台账里根本没有这件任务。
  await assert.rejects(readDispatchCapsule(missing.repo, 'TASK-077'), /任务台账里没有 TASK-077/);

  const wrongPath = await readyRepo(t, legalCapsule('TASK-001', { planning: 'docs/tasks/TASK-999.md' }));
  assert.deepEqual((await readHandoffReport(wrongPath.repo)).dispatchable, []);
  await assert.rejects(readDispatchCapsule(wrongPath.repo, 'TASK-001'), /现在不能派发/);

  for (const state of ['DRAFT', 'CLAIMED', 'CLOSED']) {
    const capped = await readyRepo(t, legalCapsule('TASK-001', { state }));
    const seen = await readHandoffReport(capped.repo);
    assert.deepEqual(seen.dispatchable, [], state);
    assert.ok(seen.diagnostics.some(item => item.code === 'CAPSULE_CROSS_REFERENCE' && item.taskId === 'TASK-001'), state);
    await assert.rejects(readDispatchCapsule(capped.repo, 'TASK-001'), /现在不能派发/, state);
  }

  const short = await readyRepo(t, legalCapsule('TASK-001', { omit: '禁止验证' }));
  const seen = await readHandoffReport(short.repo);
  assert.deepEqual(seen.dispatchable, []);
  assert.ok(seen.diagnostics.some(item => item.code === 'CAPSULE_SECTIONS' && item.taskId === 'TASK-001'));
  await assert.rejects(readDispatchCapsule(short.repo, 'TASK-001'), /现在不能派发/);
});

test('胶囊指向仓库外时按读取安全拒绝，不把链接目标当正文', async t => {
  const c = await readyRepo(t, null);
  const outside = join(c.temp, 'outside-capsule.md');
  await writeFile(outside, legalCapsule('TASK-001'));
  const rel = join(c.repo, 'docs', 'execution', 'TASK-001', 'attempt-01.md');
  await mkdir(dirname(rel), { recursive: true });
  await symlink(outside, rel);
  const report = await readHandoffReport(c.repo);
  assert.deepEqual(report.dispatchable, []);
  assert.ok(report.diagnostics.some(item => item.severity === 'error' && item.code.startsWith('CAPSULE_')));
  await assert.rejects(readDispatchCapsule(c.repo, 'TASK-001'), /现在不能派发/);
});

test('离线授权队列预览：实际读取契约/缺授权/范围预算/活动资格与精确写集，默认不启用', async t => {
  const cap = legalCapsule('TASK-001').replace('## 修改白名单\n\n见长期规划。', '## 修改白名单\n\n- `src/a.ts`\n- max_modified_files: `1`');
  const c = await readyRepo(t, cap), project = { name: 'demo', repo: c.repo };
  const oldHome = process.env.XAGENTS_HOME; process.env.XAGENTS_HOME = c.home;
  t.after(() => { if (oldHome === undefined) delete process.env.XAGENTS_HOME; else process.env.XAGENTS_HOME = oldHome; });
  await ensureHome(); await addProject('demo', c.repo, {});
  const { offlineQueue } = { offlineQueue: { mode: 'offline_fixture' as const, project: project.name,
    now: '2026-10-31T03:00:00Z', grant: { projects: ['demo'], concurrency: 2, attempts: 3, minutes: 30,
      writers: ['codex:high'], reviewers: ['codex-luna:high'], expires: '2026-10-31T04:00:00Z', stopOnError: true as const },
    used: { attempts: 0, seconds: 0 }, activeTasks: [] as string[] } };
  const before = await readFile(c.repo + '/docs/execution/TASK-001/attempt-01.md', 'utf8');
  const plain = await readHandoffReport(c.repo); assert.equal('queuePreview' in plain, false);
  const preview = await readHandoffReport(c.repo, { offlineQueue }); assert.deepEqual(preview.dispatchable, plain.dispatchable);
  assert.equal(preview.queuePreview!.executable, false); assert.equal(preview.queuePreview!.reason, 'candidate');
  assert.deepEqual(preview.queuePreview!.candidates[0], { taskId: 'TASK-001', attempt: '01', capsule: 'docs/execution/TASK-001/attempt-01.md', fingerprint: capsuleFingerprint(cap), files: ['src/a.ts'] });
  assert.deepEqual(await readHandoffReport(c.repo, { offlineQueue }), preview);
  const frozen = structuredClone(offlineQueue), pending = readHandoffReport(c.repo, { offlineQueue: frozen }); frozen.grant.projects.length = 0;
  assert.deepEqual(await pending, preview);
  const missing = { ...offlineQueue, project: 'unregistered', grant: { ...offlineQueue.grant, projects: ['unregistered'] } };
  assert.equal((await readHandoffReport(c.repo, { offlineQueue: missing })).queuePreview!.reason, 'scope');
  const cases = [
    { ...offlineQueue, grant: null },
    { ...offlineQueue, project: 'other' },
    { ...offlineQueue, now: offlineQueue.grant.expires },
    { ...offlineQueue, used: { attempts: 3, seconds: 0 } },
    { ...offlineQueue, used: { attempts: 0, seconds: 1800 } },
    { ...offlineQueue, activeTasks: ['TASK-002'] },
    { ...offlineQueue, grant: { ...offlineQueue.grant, reviewers: ['codex:high'] } },
    { ...offlineQueue, grant: { ...offlineQueue.grant, stopOnError: false } },
  ];
  for (const input of cases) assert.deepEqual((await readHandoffReport(c.repo, { offlineQueue: input as typeof offlineQueue })).queuePreview!.candidates, []);
  assert.equal(await readFile(join(c.repo, 'docs/execution/TASK-001/attempt-01.md'), 'utf8'), before);
  await writeFile(join(c.repo, 'docs/execution/TASK-001/attempt-01.md'), cap.replace('src/a.ts', 'src/**'));
  assert.equal((await readHandoffReport(c.repo, { offlineQueue })).queuePreview!.reason, 'empty');
  await writeFile(join(c.repo, 'docs/execution/TASK-001/attempt-01.md'), cap.replace('`READY`', '`CLAIMED`'));
  assert.deepEqual((await readHandoffReport(c.repo, { offlineQueue })).queuePreview!.candidates, []);
});

test('离线授权队列预览：实际自治与普通任务登记收窄草案，坏记录不能被静默跳过', async t => {
  const cap = legalCapsule('TASK-001').replace('## 修改白名单\n\n见长期规划。', '## 修改白名单\n\n- `src/a.ts`\n- max_modified_files: `1`');
  const c = await readyRepo(t, cap), oldHome = process.env.XAGENTS_HOME; process.env.XAGENTS_HOME = c.home;
  t.after(() => { if (oldHome === undefined) delete process.env.XAGENTS_HOME; else process.env.XAGENTS_HOME = oldHome; });
  await ensureHome(); await addProject('demo', c.repo, {});
  const input = { mode: 'offline_fixture' as const, project: 'demo', now: '2026-10-31T04:00:00Z',
    grant: { projects: ['demo'], concurrency: 2, attempts: 3, minutes: 30, writers: ['codex:high'], reviewers: ['codex-luna:high'], expires: '2026-11-01T04:00:00Z', stopOnError: true as const },
    used: { attempts: 0, seconds: 0 }, activeTasks: [] as string[] };
  const read = async () => (await readHandoffReport(c.repo, { offlineQueue: input })).queuePreview!;
  const { advance, autopilotDir, createAutopilot, updateAutopilot } = await import('../src/core/autopilot.ts');
  const { rm } = await import('node:fs/promises');
  const run = await createAutopilot({ project: 'demo', taskId: 'TASK-001', who: ['codex:high'] });
  const file = join(autopilotDir(run.id), 'run.json'), before = await readFile(file, 'utf8');
  const busy = await read(); assert.equal(busy.reason, 'busy'); assert.equal(busy.observation!.activeRuns, 1); assert.deepEqual(input.activeTasks, []);
  assert.equal(await readFile(file, 'utf8'), before, '只读观察不修正登记');
  await updateAutopilot(run.id, r => { r.elapsedSeconds = 12; advance(r, { kind: 'stop' }); });
  const idle = await read(); assert.equal(idle.reason, 'candidate'); assert.equal(idle.observation!.recordedSeconds, 12);
  assert.equal(idle.observation!.budgetScope, 'unbound'); assert.equal(input.used.seconds, 0, '历史用量不是当前授权预算');
  const jobDir = join(c.home, 'jobs', 'fixture-ordinary'); await mkdir(jobDir);
  const job = { id: 'fixture-ordinary', who: 'codex', project: 'demo', repo: c.repo, created: input.now, state: 'running' };
  await writeFile(join(jobDir, 'job.json'), JSON.stringify(job));
  assert.equal((await read()).observation!.activeJobs, 1); assert.equal((await read()).reason, 'busy');
  await writeFile(join(jobDir, 'job.json'), '{'); assert.equal((await read()).reason, 'observation');
  await writeFile(join(jobDir, 'job.json'), JSON.stringify({ ...job, state: 'done', repo: c.temp })); assert.equal((await read()).reason, 'observation');
  await writeFile(join(jobDir, 'job.json'), JSON.stringify({ ...job, state: 'done', project: 'unknown' })); assert.equal((await read()).reason, 'observation');
  await rm(join(jobDir, 'job.json')); assert.equal((await read()).reason, 'observation');
  await rm(jobDir, { recursive: true });
  const saved = await readFile(file, 'utf8'); await writeFile(file, '{'); assert.equal((await read()).reason, 'observation');
  await writeFile(file, saved); assert.equal((await read()).reason, 'candidate');
  const outside = join(c.temp, 'outside-run.json'); await writeFile(outside, saved); await rm(file); await symlink(outside, file);
  assert.equal((await read()).reason, 'observation');
  assert.equal('queuePreview' in await readHandoffReport(c.repo), false, '默认读取不受无关运行坏登记影响');
  assert.equal(await readFile(outside, 'utf8'), saved); assert.equal(await readFile(join(c.repo, 'docs/execution/TASK-001/attempt-01.md'), 'utf8'), cap);
});

for (const mode of ['race', 'source', 'budget', 'broken', 'expired'] as const) test(`离线授权周期预留：${mode}`, async t => {
  const cap = legalCapsule('TASK-001').replace('## 修改白名单\n\n见长期规划。', '## 修改白名单\n\n- `src/a.ts`\n- max_modified_files: `1`');
  const c = await readyRepo(t, cap), oldHome = process.env.XAGENTS_HOME; process.env.XAGENTS_HOME = c.home;
  t.after(() => { if (oldHome === undefined) delete process.env.XAGENTS_HOME; else process.env.XAGENTS_HOME = oldHome; });
  await ensureHome(); await addProject('demo', c.repo, {});
  const { randomUUID } = await import('node:crypto');
  const { createOfflineQueueEpoch, readOfflineQueueEpoch, reserveOfflineQueue } = await import('../src/core/offline-queue.ts');
  const draft = { mode: 'offline_fixture' as const, project: 'demo', now: '2026-10-31T04:30:00Z',
    grant: { projects: ['demo'], concurrency: 2, attempts: 1, minutes: 1, writers: ['codex:high'], reviewers: ['codex-luna:high'], expires: '2026-11-01T04:30:00Z', stopOnError: true as const },
    used: { attempts: 0, seconds: 0 }, activeTasks: [] as string[] };
  const epoch = await createOfflineQueueEpoch(draft), file = join(c.home, 'offline-queue-epochs', `${epoch.id}.json`);
  const bytes = await readFile(file, 'utf8'), request = { mode: 'offline_fixture' as const, epoch, request: randomUUID(),
    taskId: 'TASK-001', fingerprint: capsuleFingerprint(cap), seconds: 30, now: '2026-10-31T04:31:00Z' };
  if (mode === 'race') {
    const requests = [request, { ...request, request: randomUUID() }];
    const code = (input: typeof request) => `import {reserveOfflineQueue} from ${JSON.stringify(new URL('../src/core/offline-queue.ts', import.meta.url).href)};try{process.stdout.write(JSON.stringify(await reserveOfflineQueue(${JSON.stringify(input)})))}catch(e){process.stdout.write(JSON.stringify({error:e.message}))}`;
    const results = await Promise.all(requests.map(input => exec(process.execPath, ['--input-type=module', '-e', code(input)], c.repo, c.env)));
    results.forEach(r => assert.equal(r.code, 0, r.stderr));
    const values = results.map(r => JSON.parse(r.stdout)), winner = values.findIndex(r => r.kind === 'reserved');
    assert.notEqual(winner, -1); assert.equal(values.filter(r => r.kind === 'reserved').length, 1); assert.equal(values.filter(r => r.error).length, 1);
    const stored = await readOfflineQueueEpoch(epoch); assert.equal(stored.reservations.length, 1); assert.equal(stored.reservations[0].seconds, 30); assert.equal(stored.reservations[0].executable, false);
    const replay = await exec(process.execPath, ['--input-type=module', '-e', code(requests[winner])], c.repo, c.env);
    assert.equal(replay.code, 0, replay.stderr); assert.equal(JSON.parse(replay.stdout).kind, 'replay');
    assert.deepEqual(JSON.parse(replay.stdout).receipt, values[winner].receipt);
    const after = await readFile(file, 'utf8');
    await assert.rejects(reserveOfflineQueue({ ...requests[winner], seconds: 31 }), /内容不同/);
    await assert.rejects(reserveOfflineQueue({ ...request, request: randomUUID() }), /预算不足/);
    assert.equal(await readFile(file, 'utf8'), after);
    const another = await createOfflineQueueEpoch(draft);
    await assert.rejects(reserveOfflineQueue({ ...request, epoch: another, request: randomUUID() }), /未终结|停派/);
    await writeFile(join(c.repo, 'docs/execution/TASK-001/attempt-01.md'), cap + '\n源已改变\n');
    const historical = await reserveOfflineQueue(requests[winner]); assert.equal(historical.kind, 'replay'); assert.equal(historical.receipt.executable, false);
  } else if (mode === 'source') {
    await writeFile(join(c.repo, 'docs/execution/TASK-001/attempt-01.md'), cap + '\n源已改变\n');
    await assert.rejects(reserveOfflineQueue(request), /候选来源/); assert.equal(await readFile(file, 'utf8'), bytes);
  } else if (mode === 'budget') {
    await assert.rejects(reserveOfflineQueue({ ...request, seconds: 61 }), /预算不足/); assert.equal(await readFile(file, 'utf8'), bytes);
  } else if (mode === 'expired') {
    await assert.rejects(reserveOfflineQueue({ ...request, now: draft.grant.expires }), /期限/);
    await assert.rejects(reserveOfflineQueue({ ...request, now: '2026-10-31T04:29:00Z' }), /时钟/); assert.equal(await readFile(file, 'utf8'), bytes);
  } else {
    const bad = JSON.parse(bytes); bad.input.grant.attempts = 99; await writeFile(file, JSON.stringify(bad));
    const corrupted = await readFile(file, 'utf8'); await assert.rejects(reserveOfflineQueue(request), /校验失败/); assert.equal(await readFile(file, 'utf8'), corrupted);
    await writeFile(file, bytes); assert.equal((await readOfflineQueueEpoch(epoch)).reservations.length, 0);
  }
  assert.deepEqual(await c.jobs(), []); assert.equal((await readHandoffReport(c.repo)).queuePreview, undefined);
});

for (const mode of ['cold', 'source', 'baseline'] as const) test(`离线预留绑定运行：${mode}`, async t => {
  const cap = legalCapsule('TASK-001').replace('## 修改白名单\n\n见长期规划。', '## 修改白名单\n\n- `src/a.ts`\n- max_modified_files: `1`');
  const c = await readyRepo(t, cap), oldHome = process.env.XAGENTS_HOME; process.env.XAGENTS_HOME = c.home;
  t.after(() => { if (oldHome === undefined) delete process.env.XAGENTS_HOME; else process.env.XAGENTS_HOME = oldHome; });
  await ensureHome(); await addProject('demo', c.repo, {});
  await mkdir(join(c.repo, 'src/core'), { recursive: true }); await writeFile(join(c.repo, 'src/core/anchor-one.ts'), '// fixture anchor\n');
  if (mode !== 'baseline') { await c.git(['add', '.']); await c.git(['commit', '-m', 'offline queue fixture only']); }
  const { randomUUID } = await import('node:crypto');
  const { createOfflineQueueEpoch, reserveOfflineQueue, bindOfflineQueueRun, readOfflineQueueEpoch } = await import('../src/core/offline-queue.ts');
  const { listAutopilots, autopilotDir } = await import('../src/core/autopilot.ts');
  const { stepAutopilot } = await import('../src/core/autopilot-engine.ts');
  const draft = { mode: 'offline_fixture' as const, project: 'demo', now: '2026-10-31T05:00:00Z',
    grant: { projects: ['demo'], concurrency: 2, attempts: 1, minutes: 1, writers: ['codex:high'], reviewers: ['codex-luna:high'], expires: '2026-11-01T05:00:00Z', stopOnError: true as const },
    used: { attempts: 0, seconds: 0 }, activeTasks: [] as string[] };
  const epoch = await createOfflineQueueEpoch(draft), request = randomUUID();
  await reserveOfflineQueue({ mode: 'offline_fixture', epoch, request, taskId: 'TASK-001', fingerprint: capsuleFingerprint(cap), seconds: 30, now: '2026-10-31T05:01:00Z' });
  const q = { mode: 'offline_fixture' as const, epoch, request, writer: 'codex:high', reviewer: 'codex-luna:high', now: '2026-10-31T05:02:00Z' };
  if (mode === 'source') {
    await writeFile(join(c.repo, 'docs/execution/TASK-001/attempt-01.md'), cap + '\nchanged\n');
    await assert.rejects(bindOfflineQueueRun(q), /来源/); assert.equal((await listAutopilots()).runs.length, 0);
    assert.equal((await readOfflineQueueEpoch(epoch)).reservations[0].runStage, undefined);
  } else if (mode === 'baseline') {
    await assert.rejects(bindOfflineQueueRun(q), /起点|提交/);
    assert.equal((await listAutopilots()).runs.length, 0);
    assert.equal((await readOfflineQueueEpoch(epoch)).reservations[0].runStage, 'preparing');
    await assert.rejects(bindOfflineQueueRun(q), /事实不明/);
  } else {
    await assert.rejects(bindOfflineQueueRun(q, async () => { throw new Error('fixture: run saved before ledger'); }), /run saved/);
    assert.equal((await readOfflineQueueEpoch(epoch)).reservations[0].runStage, 'preparing');
    assert.equal((await listAutopilots()).runs.length, 1);
    const code = `import {bindOfflineQueueRun} from ${JSON.stringify(new URL('../src/core/offline-queue.ts', import.meta.url).href)};process.stdout.write(JSON.stringify(await bindOfflineQueueRun(${JSON.stringify(q)})));`;
    const cold = await Promise.all([1, 2].map(() => exec(process.execPath, ['--input-type=module', '-e', code], c.repo, c.env)));
    for (const r of cold) assert.equal(r.code, 0, r.stderr);
    assert.deepEqual(JSON.parse(cold[0].stdout), JSON.parse(cold[1].stdout));
    const stored = await readOfflineQueueEpoch(epoch), run = (await listAutopilots()).runs[0];
    assert.equal(stored.reservations.length, 1); assert.equal(stored.reservations[0].seconds, 30); assert.equal(stored.reservations[0].run, run.id); assert.equal(stored.reservations[0].runStage, 'bound');
    assert.equal(run.offlineQueue!.source, capsuleFingerprint(cap)); assert.equal(run.offlineQueue!.request, request);
    const bytes = await readFile(join(autopilotDir(run.id), 'run.json'), 'utf8'); let starts = 0, finds = 0;
    await assert.rejects(stepAutopilot(run.id, { start: async () => { starts++; return { jobs: [] }; }, find: async () => { finds++; return null; } }), /离线队列登记不能启动/);
    assert.equal(starts, 0); assert.equal(finds, 0); assert.equal(await readFile(join(autopilotDir(run.id), 'run.json'), 'utf8'), bytes);
    await assert.rejects(bindOfflineQueueRun({ ...q, writer: 'grok:high' }), /范围/);
    assert.equal((await listAutopilots()).runs.length, 1);
  }
  assert.deepEqual(await c.jobs(), []);
});

for (const mode of ['cold-budget', 'source', 'foreign-stop', 'foreign-job', 'wrong-token', 'broken-job', 'find-error', 'revoked-before-start', 'revoked-running'] as const) test(`离线周期执行：${mode}`, async t => {
  const cap = legalCapsule('TASK-001').replace('## 修改白名单\n\n见长期规划。', '## 修改白名单\n\n- `src/a.ts`\n- max_modified_files: `1`');
  const c = await readyRepo(t, cap), oldHome = process.env.XAGENTS_HOME; process.env.XAGENTS_HOME = c.home;
  t.after(() => { if (oldHome === undefined) delete process.env.XAGENTS_HOME; else process.env.XAGENTS_HOME = oldHome; });
  await ensureHome(); await addProject('demo', c.repo, {});
  await mkdir(join(c.repo, 'src/core'), { recursive: true }); await writeFile(join(c.repo, 'src/core/anchor-one.ts'), '// fixture anchor\n');
  await c.git(['add', '.']); await c.git(['commit', '-m', 'offline execution fixture only']);
  const { randomUUID } = await import('node:crypto'), { spawn } = await import('node:child_process');
  const { createOfflineQueueEpoch, reserveOfflineQueue, bindOfflineQueueRun, readOfflineQueueEpoch, revokeOfflineQueueEpoch } = await import('../src/core/offline-queue.ts');
  const { readAutopilot, autopilotDir } = await import('../src/core/autopilot.ts');
  const { stepAutopilot } = await import('../src/core/autopilot-engine.ts');
  const { assertAutopilotWorktree } = await import('../src/core/autopilot-worktree.ts');
  const { selection } = await import('../src/core/workers.ts');
  const { until } = await import('./helpers.ts');
  const draft = { mode: 'offline_fixture' as const, project: 'demo', now: '2026-10-31T05:00:00Z',
    grant: { projects: ['demo'], concurrency: 2, attempts: 1, minutes: 1, writers: ['codex:high'], reviewers: ['codex-luna:high'], expires: '2026-11-01T05:00:00Z', stopOnError: true as const },
    used: { attempts: 0, seconds: 0 }, activeTasks: [] as string[] };
  const epoch = await createOfflineQueueEpoch(draft), request = randomUUID();
  await reserveOfflineQueue({ mode: 'offline_fixture', epoch, request, taskId: 'TASK-001', fingerprint: capsuleFingerprint(cap), seconds: 30, now: '2026-10-31T05:01:00Z' });
  const bound = await bindOfflineQueueRun({ mode: 'offline_fixture', epoch, request, writer: 'codex:high', reviewer: 'codex-luna:high', now: '2026-10-31T05:02:00Z' });
  let now = Date.parse('2026-10-31T05:03:00Z'), starts = 0; const jobId = 'fixture-queue-execution', file = join(c.home, 'jobs', jobId, 'job.json'), observed = join(c.temp, 'observed-queue-text');
  let child: ReturnType<typeof spawn> | undefined;
  const kill = async () => { if (child && child.exitCode === null && child.signalCode === null) { const ended = new Promise<void>(r => child!.once('exit', () => r())); child.kill(); await ended; } };
  t.after(kill);
  const deps = { offlineQueueExecution: true as const, now: () => now,
    find: async (_r: unknown, a: { token: string }) => { try { return JSON.parse(await readFile(file, 'utf8')).autopilot.token === a.token ? [jobId] : null; } catch { return null; } },
    stopJob: async () => { await kill(); const j = JSON.parse(await readFile(file, 'utf8')); await writeFile(file, JSON.stringify({ ...j, state: 'stopped', ended: new Date(now).toISOString() })); },
    start: async (intent: { run: string; token: string; who: string[]; prompt?: string }, signal?: AbortSignal) => {
      starts++; assert.equal(intent.prompt, cap);
      const run = await readAutopilot(intent.run), tree = await assertAutopilotWorktree(run, 'writer');
      child = spawn(process.execPath, ['--input-type=module', '-e', `import{readFileSync,writeFileSync}from'node:fs';writeFileSync(${JSON.stringify(observed)},readFileSync(0,'utf8'));setInterval(()=>{},1000)`], { cwd: tree.worktree, stdio: ['pipe', 'ignore', 'ignore'] });
      signal?.addEventListener('abort', () => { child?.kill(); }, { once: true }); child.stdin!.end(intent.prompt);
      await until(() => readFile(observed, 'utf8').catch(() => ''), x => x === cap);
      await mkdir(dirname(file)); await writeFile(file, JSON.stringify({ id: jobId, project: run.project, repo: run.repo, ...selection(intent.who[0]),
        worktree: tree.worktree, state: 'running', created: new Date(now).toISOString(), pid: child.pid, autopilotRole: 'writer', autopilot: { run: run.id, token: intent.token } }));
      throw new Error('fixture: queue job before run save');
    } };
  await assert.rejects(stepAutopilot(bound.run), /离线队列登记不能启动/);
  if (mode === 'source' || mode === 'revoked-before-start') {
    if (mode === 'revoked-before-start') await revokeOfflineQueueEpoch({ mode: 'offline_fixture', epoch, now: new Date(now).toISOString() });
    else await writeFile(join(c.repo, 'docs/execution/TASK-001/attempt-01.md'), cap + '\nchanged\n');
    assert.equal(await stepAutopilot(bound.run, deps), 'ended'); assert.equal(starts, 0); assert.deepEqual(await c.jobs(), []);
  } else {
    await assert.rejects(stepAutopilot(bound.run, deps), /queue job before run save/);
    const execution = (await readOfflineQueueEpoch(epoch)).reservations[0].execution!; assert.equal(execution.starting, true);
    const code = `import {stepAutopilot} from ${JSON.stringify(new URL('../src/core/autopilot-engine.ts', import.meta.url).href)};import{readFile}from'node:fs/promises';process.stdout.write(await stepAutopilot(${JSON.stringify(bound.run)},{offlineQueueExecution:true,now:()=>${now},find:async(r,a)=>JSON.parse(await readFile(${JSON.stringify(file)},'utf8')).autopilot.token===a.token?[${JSON.stringify(jobId)}]:null,start:async()=>{throw new Error('duplicate start')},stopJob:async()=>{throw new Error('unexpected stop')}}));`;
    const cold = await Promise.all([1, 2].map(() => exec(process.execPath, ['--input-type=module', '-e', code], c.repo, c.env)));
    cold.forEach(r => { assert.equal(r.code, 0, r.stderr); assert.equal(r.stdout, 'waiting'); }); assert.equal(starts, 1);
    assert.equal(await readFile(observed, 'utf8'), cap); assert.deepEqual((await readAutopilot(bound.run)).action!.jobs, [jobId]);
    if (mode === 'revoked-running') {
      now += 1000;
      const before = (await readOfflineQueueEpoch(epoch)).reservations;
      const result = await revokeOfflineQueueEpoch({ mode: 'offline_fixture', epoch, now: new Date(now).toISOString() });
      assert.equal(result.kind, 'revoked');
      assert.deepEqual((await readOfflineQueueEpoch(epoch)).reservations, before);
      await assert.rejects(bindOfflineQueueRun({ mode: 'offline_fixture', epoch, request, writer: 'codex:high', reviewer: 'codex-luna:high', now: new Date(now).toISOString() }), /撤销/);
    } else now += 31000;
    if (['foreign-stop', 'foreign-job', 'wrong-token', 'broken-job', 'find-error'].includes(mode)) {
      const stopped: string[] = [], otherFile = join(c.home, 'jobs', 'unrelated-job', 'job.json');
      let other: ReturnType<typeof spawn> | undefined, otherBytes = '';
      if (mode === 'foreign-job' || mode === 'wrong-token') {
        other = spawn(process.execPath, ['--input-type=module', '-e', 'setInterval(()=>{},1000)'], { stdio: 'ignore' });
        t.after(async () => { if (other!.exitCode === null && other!.signalCode === null) { const ended = new Promise<void>(r => other!.once('exit', () => r())); other!.kill(); await ended; } });
        const j = JSON.parse(await readFile(file, 'utf8'));
        otherBytes = JSON.stringify({ ...j, id: 'unrelated-job', pid: other.pid, autopilot: { run: mode === 'wrong-token' ? bound.run : '0101-0000-auto', token: randomUUID() } });
        await mkdir(dirname(otherFile)); await writeFile(otherFile, otherBytes);
      } else if (mode === 'broken-job') { await mkdir(dirname(otherFile)); otherBytes = '{'; await writeFile(otherFile, otherBytes); }
      assert.equal(await stepAutopilot(bound.run, { ...deps, find: async () => { if (mode === 'find-error') throw new Error('fixture find unavailable'); return ['unrelated-job']; }, stopJob: async id => { stopped.push(id); if (id === jobId) await deps.stopJob(); } }), 'ended');
      assert.deepEqual(stopped, [jobId], '不能停止find返回的未知/其他任务，find失败也须收尾己方');
      if (other) assert.equal(other.exitCode === null && other.signalCode === null, true, '其他自有临时Node仍存活，未被停止');
      if (otherBytes) assert.equal(await readFile(otherFile, 'utf8'), otherBytes);
    } else assert.equal(await stepAutopilot(bound.run, deps), 'ended');
    assert.ok(child!.exitCode !== null || child!.signalCode !== null); const done = await readAutopilot(bound.run); assert.equal(done.state, 'needs_owner'); if (mode === 'revoked-running') assert.equal(done.limit, undefined); else if (mode !== 'foreign-job' && mode !== 'broken-job') assert.equal(done.limit, 'minutes');
    assert.deepEqual((await readOfflineQueueEpoch(epoch)).reservations[0].execution, execution);
    const bytes = await readFile(join(autopilotDir(done.id), 'run.json'), 'utf8'); assert.equal(await stepAutopilot(done.id, deps), 'ended'); assert.equal(await readFile(join(autopilotDir(done.id), 'run.json'), 'utf8'), bytes);
    assert.equal(starts, 1); assert.equal((await c.jobs()).length, mode === 'foreign-job' || mode === 'wrong-token' ? 2 : 1);
  }
});

for (const mode of ['done', 'failed', 'blocked'] as const) test(`离线周期终态：${mode}`, async t => {
  const cap = legalCapsule('TASK-001').replace('## 修改白名单\n\n见长期规划。', '## 修改白名单\n\n- `src/a.ts`\n- max_modified_files: `1`');
  const c = await readyRepo(t, cap), oldHome = process.env.XAGENTS_HOME; process.env.XAGENTS_HOME = c.home;
  t.after(() => { if (oldHome === undefined) delete process.env.XAGENTS_HOME; else process.env.XAGENTS_HOME = oldHome; });
  await ensureHome(); await addProject('demo', c.repo, {});
  await mkdir(join(c.repo, 'src/core'), { recursive: true }); await writeFile(join(c.repo, 'src/core/anchor-one.ts'), '// fixture anchor\n');
  await c.git(['add', '.']); await c.git(['commit', '-m', 'offline execution fixture only']);
  const { randomUUID } = await import('node:crypto'), { spawn } = await import('node:child_process');
  const { createOfflineQueueEpoch, reserveOfflineQueue, bindOfflineQueueRun, readOfflineQueueEpoch, finalizeOfflineQueueRun } = await import('../src/core/offline-queue.ts');
  const { readAutopilot, autopilotDir } = await import('../src/core/autopilot.ts');
  const { stepAutopilot } = await import('../src/core/autopilot-engine.ts');
  const { assertAutopilotWorktree } = await import('../src/core/autopilot-worktree.ts');
  const { selection } = await import('../src/core/workers.ts');
  const { until } = await import('./helpers.ts');
  const draft = { mode: 'offline_fixture' as const, project: 'demo', now: '2026-10-31T05:00:00Z',
    grant: { projects: ['demo'], concurrency: 2, attempts: 2, minutes: 1, writers: ['codex:high'], reviewers: ['codex-luna:high'], expires: '2026-11-01T05:00:00Z', stopOnError: true as const },
    used: { attempts: 0, seconds: 0 }, activeTasks: [] as string[] };
  const epoch = await createOfflineQueueEpoch(draft), request = randomUUID();
  await reserveOfflineQueue({ mode: 'offline_fixture', epoch, request, taskId: 'TASK-001', fingerprint: capsuleFingerprint(cap), seconds: 30, now: '2026-10-31T05:01:00Z' });
  const bound = await bindOfflineQueueRun({ mode: 'offline_fixture', epoch, request, writer: 'codex:high', reviewer: 'codex-luna:high', now: '2026-10-31T05:02:00Z' });
  let now = Date.parse('2026-10-31T05:03:00Z'), starts = 0; const jobId = 'fixture-queue-execution', file = join(c.home, 'jobs', jobId, 'job.json'), observed = join(c.temp, 'observed-queue-text');
  let child: ReturnType<typeof spawn> | undefined;
  const kill = async () => { if (child && child.exitCode === null && child.signalCode === null) { const ended = new Promise<void>(r => child!.once('exit', () => r())); child.kill(); await ended; } };
  t.after(kill);
  const deps = { offlineQueueExecution: true as const, now: () => now,
    find: async (_r: unknown, a: { token: string }) => { try { return JSON.parse(await readFile(file, 'utf8')).autopilot.token === a.token ? [jobId] : null; } catch { return null; } },
    stopJob: async () => { await kill(); const j = JSON.parse(await readFile(file, 'utf8')); await writeFile(file, JSON.stringify({ ...j, state: 'stopped', ended: new Date(now).toISOString() })); },
    start: async (intent: { run: string; token: string; who: string[]; prompt?: string }, signal?: AbortSignal) => {
      starts++; assert.equal(intent.prompt, cap);
      const run = await readAutopilot(intent.run), tree = await assertAutopilotWorktree(run, 'writer');
      child = spawn(process.execPath, ['--input-type=module', '-e', `import{readFileSync,writeFileSync}from'node:fs';writeFileSync(${JSON.stringify(observed)},readFileSync(0,'utf8'));writeFileSync(${JSON.stringify(mode === 'blocked' ? 'docs/TASK_LIST.md' : 'src/a.ts')},'offline terminal change');process.exit(${mode === 'failed' ? 17 : 0})`], { cwd: tree.worktree, stdio: ['pipe', 'ignore', 'ignore'] });
      signal?.addEventListener('abort', () => { child?.kill(); }, { once: true }); child.stdin!.end(intent.prompt);
      await until(() => readFile(observed, 'utf8').catch(() => ''), x => x === cap);
      await new Promise<void>(resolve => { if (child!.exitCode !== null || child!.signalCode !== null) resolve(); else child!.once('exit', () => resolve()); });
      await mkdir(dirname(file)); await writeFile(file, JSON.stringify({ id: jobId, project: run.project, repo: run.repo, ...selection(intent.who[0]),
        worktree: tree.worktree, state: mode === 'failed' ? 'failed' : 'done', exit: child.exitCode, ended: new Date(now).toISOString(), usage: { read: 11, cached: 2, out: 3 }, created: new Date(now).toISOString(), pid: child.pid, autopilotRole: 'writer', autopilot: { run: run.id, token: intent.token } }));
      await writeFile(join(dirname(file), 'report.md'), 'offline terminal report');
      return { jobs: [jobId] };
    } };
  assert.equal(await stepAutopilot(bound.run, deps), 'ended');
  const run = await readAutopilot(bound.run), job = JSON.parse(await readFile(file, 'utf8'));
  assert.equal(run.state, 'needs_owner'); assert.equal(job.state, mode === 'failed' ? 'failed' : 'done');
  assert.equal(job.exit, mode === 'failed' ? 17 : 0);
  assert.equal(await readFile(join(dirname(file), 'report.md'), 'utf8'), 'offline terminal report');
  assert.deepEqual(run.attempts[0].jobs, [jobId]); assert.deepEqual(run.attempts[0].usage, { read: 11, cached: 2, out: 3 });
  assert.deepEqual(run.usage, run.attempts[0].usage);
  assert.equal(run.attempts[0].outcome, mode === 'blocked' ? 'blocked' : mode);
  assert.equal(typeof run.attempts[0].patch, mode === 'blocked' ? 'undefined' : 'string');
  const audited = await readOfflineQueueEpoch(epoch), receipt = audited.reservations[0];
  assert.equal(receipt.terminal?.halted, true); assert.equal(receipt.terminal?.outcome, run.attempts[0].outcome);
  assert.equal(receipt.terminal?.ownerEvent, run.ownerEvent); assert.equal(receipt.terminal?.token, run.attempts[0].token);
  assert.equal(receipt.seconds, 30); assert.equal(audited.reservations.length, 1);
  const epochFile = join(c.home, 'offline-queue-epochs', epoch.id + '.json');
  const auditedBytes = await readFile(epochFile, 'utf8');
  assert.equal((await finalizeOfflineQueueRun({ mode: 'offline_fixture', run: run.id })).kind, 'replay');
  assert.equal(await readFile(epochFile, 'utf8'), auditedBytes);
  // 模拟run已落盘、周期审计尚未落盘的中断，不改预算/运行绑定。
  const { createHash } = await import('node:crypto');
  const { checksum: _sum, ...pending } = structuredClone(audited); delete pending.reservations[0].terminal;
  await writeFile(epochFile, JSON.stringify({ ...pending, checksum: createHash('sha256').update(JSON.stringify(pending)).digest('hex') }));
  const pendingBytes = await readFile(epochFile, 'utf8'), originalJob = await readFile(file, 'utf8');
  const negatives = [
    JSON.stringify({ ...job, state: 'running' }),
    JSON.stringify({ ...job, autopilot: { ...job.autopilot, token: randomUUID() } }),
    JSON.stringify({ ...job, worktree: c.repo }),
    JSON.stringify({ ...job, network: true }),
    JSON.stringify({ ...job, usage: { read: 99, cached: 0, out: 0 } }),
    '{broken',
  ];
  for (const bad of negatives) {
    await writeFile(file, bad);
    await assert.rejects(finalizeOfflineQueueRun({ mode: 'offline_fixture', run: run.id }));
    assert.equal(await readFile(epochFile, 'utf8'), pendingBytes);
  }
  await writeFile(file, originalJob);
  const runFile = join(autopilotDir(run.id), 'run.json'), runBytes = await readFile(runFile, 'utf8');
  const withoutUsage = structuredClone(run); delete withoutUsage.attempts[0].usage;
  await writeFile(runFile, JSON.stringify(withoutUsage));
  await assert.rejects(finalizeOfflineQueueRun({ mode: 'offline_fixture', run: run.id }));
  assert.equal(await readFile(epochFile, 'utf8'), pendingBytes); await writeFile(runFile, runBytes);
  // 默认读取不补账；两次冷推进只补同一终态，绝不调用start/find/stop。
  await stepAutopilot(run.id); assert.equal(await readFile(epochFile, 'utf8'), pendingBytes);
  const code = `import{stepAutopilot}from ${JSON.stringify(new URL('../src/core/autopilot-engine.ts', import.meta.url).href)};const fail=async()=>{throw new Error('unexpected execution')};process.stdout.write(await stepAutopilot(${JSON.stringify(run.id)},{offlineQueueExecution:true,start:fail,find:fail,stopJob:fail}));`;
  const cold = await Promise.all([exec(process.execPath, ['--input-type=module', '-e', code], c.repo), exec(process.execPath, ['--input-type=module', '-e', code], c.repo)]);
  assert.ok(cold.every(x => x.code === 0 && x.stdout.trim() === 'ended'));
  const completedBytes = await readFile(epochFile, 'utf8');
  assert.equal((await readOfflineQueueEpoch(epoch)).reservations[0].terminal?.evidence, receipt.terminal!.evidence);
  await stepAutopilot(run.id, deps); assert.equal(await readFile(epochFile, 'utf8'), completedBytes);
  await assert.rejects(reserveOfflineQueue({ mode: 'offline_fixture', epoch, request: randomUUID(), taskId: 'TASK-001', fingerprint: capsuleFingerprint(cap), seconds: 1, now: '2026-10-31T05:04:00Z' }), /未终结|停派/);
  // 审计后证据改变不能覆盖原终态。
  await writeFile(file, JSON.stringify({ ...job, usage: { read: 99, cached: 0, out: 0 } }));
  await assert.rejects(finalizeOfflineQueueRun({ mode: 'offline_fixture', run: run.id }));
  assert.equal(await readFile(epochFile, 'utf8'), completedBytes); await writeFile(file, originalJob);
  const bytes = await readFile(join(autopilotDir(run.id), 'run.json'), 'utf8'); await stepAutopilot(run.id, deps);
  assert.equal(await readFile(join(autopilotDir(run.id), 'run.json'), 'utf8'), bytes); assert.equal(starts, 1);
});

for (const kind of ['async', 'direct'] as const) test(`离线周期取消：${kind} start已落job后等待合作AbortSignal拒绝仍须预算收尾`, async t => {
  const cap = legalCapsule('TASK-001').replace('## 修改白名单\n\n见长期规划。', '## 修改白名单\n\n- `src/a.ts`\n- max_modified_files: `1`');
  const c = await readyRepo(t, cap), oldHome = process.env.XAGENTS_HOME; process.env.XAGENTS_HOME = c.home;
  t.after(() => { if (oldHome === undefined) delete process.env.XAGENTS_HOME; else process.env.XAGENTS_HOME = oldHome; });
  await ensureHome(); await addProject('demo', c.repo, {});
  await mkdir(join(c.repo, 'src/core'), { recursive: true }); await writeFile(join(c.repo, 'src/core/anchor-one.ts'), '// fixture anchor\n');
  await c.git(['add', '.']); await c.git(['commit', '-m', 'offline execution fixture only']);
  const { randomUUID } = await import('node:crypto'), { spawn } = await import('node:child_process');
  const { createOfflineQueueEpoch, reserveOfflineQueue, bindOfflineQueueRun, readOfflineQueueEpoch } = await import('../src/core/offline-queue.ts');
  const { readAutopilot, autopilotDir } = await import('../src/core/autopilot.ts');
  const { stepAutopilot } = await import('../src/core/autopilot-engine.ts');
  const { assertAutopilotWorktree } = await import('../src/core/autopilot-worktree.ts');
  const { selection } = await import('../src/core/workers.ts');
  const { until } = await import('./helpers.ts');
  const draft = { mode: 'offline_fixture' as const, project: 'demo', now: '2026-10-31T05:00:00Z',
    grant: { projects: ['demo'], concurrency: 2, attempts: 1, minutes: 1, writers: ['codex:high'], reviewers: ['codex-luna:high'], expires: '2026-11-01T05:00:00Z', stopOnError: true as const },
    used: { attempts: 0, seconds: 0 }, activeTasks: [] as string[] };
  const epoch = await createOfflineQueueEpoch(draft), request = randomUUID();
  await reserveOfflineQueue({ mode: 'offline_fixture', epoch, request, taskId: 'TASK-001', fingerprint: capsuleFingerprint(cap), seconds: 1, now: '2026-10-31T05:01:00Z' });
  const bound = await bindOfflineQueueRun({ mode: 'offline_fixture', epoch, request, writer: 'codex:high', reviewer: 'codex-luna:high', now: '2026-10-31T05:02:00Z' });
  let now = Date.parse('2026-10-31T05:03:00Z'), starts = 0; const jobId = 'fixture-queue-execution', file = join(c.home, 'jobs', jobId, 'job.json'), observed = join(c.temp, 'observed-queue-text');
  let child: ReturnType<typeof spawn> | undefined;
  const kill = async () => { if (child && child.exitCode === null && child.signalCode === null) { const ended = new Promise<void>(r => child!.once('exit', () => r())); child.kill(); await ended; } };
  t.after(kill);
  const deps = { offlineQueueExecution: true as const, now: () => now,
    find: async (_r: unknown, a: { token: string }) => { try { return JSON.parse(await readFile(file, 'utf8')).autopilot.token === a.token ? [jobId] : null; } catch { return null; } },
    stopJob: async () => { await kill(); const j = JSON.parse(await readFile(file, 'utf8')); await writeFile(file, JSON.stringify({ ...j, state: 'stopped', ended: new Date(now).toISOString() })); },
    start: async (intent: { run: string; token: string; who: string[]; prompt?: string }, signal?: AbortSignal) => {
      starts++; assert.equal(intent.prompt, cap);
      const run = await readAutopilot(intent.run), tree = await assertAutopilotWorktree(run, 'writer');
      child = spawn(process.execPath, ['--input-type=module', '-e', `import{readFileSync,writeFileSync}from'node:fs';writeFileSync(${JSON.stringify(observed)},readFileSync(0,'utf8'));setInterval(()=>{},1000)`], { cwd: tree.worktree, stdio: ['pipe', 'ignore', 'ignore'] });
      signal?.addEventListener('abort', () => { child?.kill(); }, { once: true }); child.stdin!.end(intent.prompt);
      await until(() => readFile(observed, 'utf8').catch(() => ''), x => x === cap);
      await mkdir(dirname(file)); await writeFile(file, JSON.stringify({ id: jobId, project: run.project, repo: run.repo, ...selection(intent.who[0]),
        worktree: tree.worktree, usage: { read: 4, cached: 1, out: 2 }, state: 'running', created: new Date(now).toISOString(), pid: child.pid, autopilotRole: 'writer', autopilot: { run: run.id, token: intent.token } }));
      await writeFile(join(dirname(file), 'report.md'), 'cancelled cooperative fixture');
      return await new Promise<{ jobs: string[] }>((_resolve, reject) => {
        signal!.addEventListener('abort', () => { now += 2000; reject(new Error('fixture cancellation rejected start')); }, { once: true });
      });
    } };
  const start = deps.start;
  const direct = (intent: Parameters<typeof start>[0], signal?: AbortSignal) => {
    const pending = new Promise<{ jobs: string[] }>((_resolve, reject) => signal!.addEventListener('abort', () => reject(new Error('direct cooperative cancellation')), { once: true }));
    void start(intent, signal).catch(() => {}); return pending;
  };
  assert.equal(await stepAutopilot(bound.run, kind === 'direct' ? { ...deps, start: direct } : deps), 'ended');
  assert.ok(child!.exitCode !== null || child!.signalCode !== null);
  const run = await readAutopilot(bound.run); assert.equal(run.state, 'needs_owner'); assert.equal(run.limit, 'minutes');
  assert.deepEqual(run.attempts[0].jobs, [jobId]); assert.deepEqual(run.attempts[0].usage, { read: 4, cached: 1, out: 2 });
  assert.equal(await readFile(join(dirname(file), 'report.md'), 'utf8'), 'cancelled cooperative fixture');
  const bytes = await readFile(join(autopilotDir(run.id), 'run.json'), 'utf8'); await stepAutopilot(run.id, deps);
  assert.equal(await readFile(join(autopilotDir(run.id), 'run.json'), 'utf8'), bytes); assert.equal(starts, 1);
});

test('离线周期撤销：锁内冷并发唯一撤销、范围不变及撤销前未预留拒绝', async t => {
  const cap = legalCapsule('TASK-001').replace('## 修改白名单\n\n见长期规划。', '## 修改白名单\n\n- `src/a.ts`\n- max_modified_files: `1`');
  const c = await readyRepo(t, cap), oldHome = process.env.XAGENTS_HOME; process.env.XAGENTS_HOME = c.home;
  t.after(() => { if (oldHome === undefined) delete process.env.XAGENTS_HOME; else process.env.XAGENTS_HOME = oldHome; });
  await ensureHome(); await addProject('demo', c.repo, {});
  const { randomUUID } = await import('node:crypto');
  const { createOfflineQueueEpoch, readOfflineQueueEpoch, reserveOfflineQueue, revokeOfflineQueueEpoch } = await import('../src/core/offline-queue.ts');
  const draft = { mode: 'offline_fixture' as const, project: 'demo', now: '2026-10-31T04:30:00Z',
    grant: { projects: ['demo'], concurrency: 2, attempts: 2, minutes: 1, writers: ['codex:high'], reviewers: ['codex-luna:high'], expires: '2026-11-01T04:30:00Z', stopOnError: true as const },
    used: { attempts: 0, seconds: 0 }, activeTasks: [] as string[] };
  const epoch = await createOfflineQueueEpoch(draft), before = await readOfflineQueueEpoch(epoch);
  await assert.rejects(revokeOfflineQueueEpoch({ mode: 'offline_fixture', epoch: { ...epoch, fingerprint: 'a'.repeat(64) }, now: draft.now }), /来源/);
  await assert.rejects(revokeOfflineQueueEpoch({ mode: 'offline_fixture', epoch, now: '2026-10-31T04:29:00Z' }), /时钟/);
  const q = { mode: 'offline_fixture' as const, epoch, now: '2026-10-31T04:31:00Z' };
  const code = `import{revokeOfflineQueueEpoch}from ${JSON.stringify(new URL('../src/core/offline-queue.ts', import.meta.url).href)};process.stdout.write(JSON.stringify(await revokeOfflineQueueEpoch(${JSON.stringify(q)})));`;
  const cold = await Promise.all([1, 2].map(() => exec(process.execPath, ['--input-type=module', '-e', code], c.repo, c.env)));
  cold.forEach(x => assert.equal(x.code, 0, x.stderr));
  assert.deepEqual(cold.map(x => JSON.parse(x.stdout).kind).sort(), ['replay', 'revoked']);
  const stored = await readOfflineQueueEpoch(epoch); assert.deepEqual(stored.input, before.input); assert.equal(stored.fingerprint, before.fingerprint);
  assert.deepEqual(stored.reservations, []); assert.equal(stored.revokedAt, q.now);
  const file = join(c.home, 'offline-queue-epochs', epoch.id + '.json'), bytes = await readFile(file, 'utf8');
  assert.equal((await revokeOfflineQueueEpoch({ ...q, now: '2026-10-31T04:32:00Z' })).kind, 'replay');
  await assert.rejects(reserveOfflineQueue({ mode: 'offline_fixture', epoch, request: randomUUID(), taskId: 'TASK-001', fingerprint: capsuleFingerprint(cap), seconds: 1, now: '2026-10-31T04:32:00Z' }), /撤销/);
  assert.equal(await readFile(file, 'utf8'), bytes); assert.deepEqual(await c.jobs(), []);
});

for (const mode of ['overlap', 'source', 'limit', 'invalid-limit', 'disjoint'] as const) test(`离线队列写集：${mode}实际报告取证且始终串行`, async t => {
  const ids = Array.from({ length: mode === 'limit' || mode === 'invalid-limit' ? 23 : 8 }, (_, i) => `TASK-${String(i + 1).padStart(3, '0')}`);
  const writes = ['src/Foo.ts', 'src/foo.ts', 'src', 'other/a.ts', 'unicode/e\u0301.ts', 'unicode/é.ts', 'src/**', 'last/a.ts'];
  const files: Record<string, string> = {};
  files['docs/TASK_LIST.md'] = contractList(ids.map((id, i) => contractRow(id, '写集夹具', mode !== 'limit' && mode !== 'invalid-limit' && i === 7 ? 'DRAFT' : 'READY', 'none', '01')));
  for (const [i, id] of ids.entries()) {
    const status = mode !== 'limit' && mode !== 'invalid-limit' && i === 7 ? 'DRAFT' : 'READY';
    files[`docs/tasks/${id}.md`] = fullContractSpec(id).replace('- status: `READY`', `- status: \`${status}\``);
    files[`docs/execution/${id}/attempt-01.md`] = legalCapsule(id).replace('## 修改白名单\n\n见长期规划。', `## 修改白名单\n\n- \`${mode === 'limit' ? 'src/shared.ts' : mode === 'invalid-limit' ? 'src/**' : mode === 'disjoint' ? `independent/file-${i}.ts` : writes[i]}\`\n- max_modified_files: \`1\``);
  }
  const c = await repoWith(t, files), oldHome = process.env.XAGENTS_HOME; process.env.XAGENTS_HOME = c.home;
  t.after(() => { if (oldHome === undefined) delete process.env.XAGENTS_HOME; else process.env.XAGENTS_HOME = oldHome; });
  await ensureHome(); await addProject('demo', c.repo, {});
  const offlineQueue = { mode: 'offline_fixture' as const, project: 'demo', now: '2026-11-02T07:00:00Z',
    grant: { projects: ['demo'], concurrency: 8, attempts: 3, minutes: 10, writers: ['codex:high'], reviewers: ['codex-luna:high'], expires: '2026-11-03T07:00:00Z', stopOnError: true as const },
    used: { attempts: 0, seconds: 0 }, activeTasks: [] as string[] };
  const plain = await readHandoffReport(c.repo); assert.equal('queuePreview' in plain, false);
  const read = async () => (await readHandoffReport(c.repo, { offlineQueue })).queuePreview!;
  const preview = await read(), review = preview.writeSetReview!;
  assert.equal(preview.executable, false); assert.equal(preview.candidates.length, mode === 'invalid-limit' ? 0 : 1);
  if (mode !== 'invalid-limit') assert.equal(preview.candidates[0].taskId, ids[0]);
  assert.equal(review.parallel, false); assert.equal(review.sharedResources, 'unproven');
  assert.deepEqual((await readHandoffReport(c.repo, { offlineQueue })).dispatchable, plain.dispatchable);
  for (const contract of review.contracts) {
    assert.equal(contract.fingerprint, capsuleFingerprint(files[contract.capsule])); assert.equal(contract.attempt, '01');
  }
  if (mode === 'limit') {
    assert.equal(review.contracts.length, 20); assert.equal(review.conflicts.length, 190); assert.equal(review.truncated, true);
  } else if (mode === 'invalid-limit') {
    assert.equal(review.contracts.length, 0); assert.equal(review.unprovenTasks.length, 20); assert.equal(review.truncated, true); assert.deepEqual(review.conflicts, []);
  } else if (mode === 'disjoint') {
    assert.equal(review.contracts.length, 7); assert.equal(review.truncated, false); assert.deepEqual(review.conflicts, []); assert.deepEqual(review.unprovenTasks, []);
  } else {
    assert.equal(review.truncated, false); assert.equal(review.contracts.length, 6);
    assert.deepEqual(review.unprovenTasks, [ids[6]]); assert.ok(!review.contracts.some(c => c.taskId === ids[7]));
    assert.deepEqual(review.conflicts, [{ left: ids[0], right: ids[1] }, { left: ids[0], right: ids[2] }, { left: ids[1], right: ids[2] }, { left: ids[4], right: ids[5] }]);
    if (mode === 'source') {
      const rel = `docs/execution/${ids[0]}/attempt-01.md`, changed = files[rel].replace('src/Foo.ts', 'unique/new.ts');
      await writeFile(join(c.repo, rel), changed);
      const updated = (await read()).writeSetReview!;
      assert.equal(updated.contracts[0].fingerprint, capsuleFingerprint(changed));
      assert.ok(!updated.conflicts.some(p => p.left === ids[0] || p.right === ids[0]));
      await writeFile(join(c.repo, rel), changed.replace('dispatch_state: `READY`', 'dispatch_state: `CLAIMED`'));
      assert.ok(!(await read()).writeSetReview!.contracts.some(c => c.taskId === ids[0]));
    }
  }
  assert.deepEqual(await c.jobs(), []);
  for (const [rel, text] of Object.entries(files)) if (!(mode === 'source' && rel === `docs/execution/${ids[0]}/attempt-01.md`)) assert.equal(await readFile(join(c.repo, rel), 'utf8'), text);
});

for (const mode of ['done', 'budget', 'revoked'] as const) test(`同意绑定离线整链：${mode}专门桥到实际Node与冷审计`, async t => {
  const cap = legalCapsule('TASK-001').replace('## 修改白名单\n\n见长期规划。', '## 修改白名单\n\n- `src/a.ts`\n- max_modified_files: `1`');
  const c = await readyRepo(t, cap), oldHome = process.env.XAGENTS_HOME; process.env.XAGENTS_HOME = c.home;
  t.after(() => { if (oldHome === undefined) delete process.env.XAGENTS_HOME; else process.env.XAGENTS_HOME = oldHome; });
  await ensureHome(); await addProject('demo', c.repo, {});
  await mkdir(join(c.repo, 'src/core'), { recursive: true }); await writeFile(join(c.repo, 'src/core/anchor-one.ts'), '// fixture anchor\n');
  await c.git(['add', '.']); await c.git(['commit', '-m', 'consent integration fixture only']);
  const { queueConsentActions } = await import('../app/main/autopilot-bridge.ts');
  const { randomUUID } = await import('node:crypto'), { spawn } = await import('node:child_process');
  const { until } = await import('./helpers.ts');
  const { createOfflineQueueEpoch, reserveOfflineQueue, bindOfflineQueueRun, readOfflineQueueEpoch } = await import('../src/core/offline-queue.ts');
  const { readAutopilot, autopilotDir } = await import('../src/core/autopilot.ts');
  const { stepAutopilot } = await import('../src/core/autopilot-engine.ts');
  const { assertAutopilotWorktree } = await import('../src/core/autopilot-worktree.ts');
  const { selection } = await import('../src/core/workers.ts');
  const bridge = queueConsentActions(async () => {});
  const grant = { projects: ['demo'], concurrency: 2, attempts: 2, minutes: 1, writers: ['codex:high'], reviewers: ['codex-luna:high'], expires: new Date(Date.now() + 3600000).toISOString(), stopOnError: true as const };
  const result = await bridge.record([{ confirmed: true, request: randomUUID(), scope: grant }]), record = result.records[0];
  assert.equal(result.enabled, false); assert.equal(result.activation, 'blocked');
  const ref = { id: record.id, fingerprint: record.fingerprint };
  let now = Date.now() + 1000;
  const draft = { mode: 'offline_fixture' as const, project: 'demo', now: new Date(now).toISOString(), grant, used: { attempts: 0, seconds: 0 }, activeTasks: [] as string[] };
  const request = randomUUID();
  const repeatCode = `import{createOfflineQueueEpoch}from ${JSON.stringify(new URL('../src/core/offline-queue.ts', import.meta.url).href)};process.stdout.write(JSON.stringify(await createOfflineQueueEpoch(${JSON.stringify(draft)},${JSON.stringify(ref)})));`;
  const repeated = await Promise.all([1, 2].map(() => exec(process.execPath, ['--input-type=module', '-e', repeatCode], c.repo, c.env)));
  repeated.forEach(r => assert.equal(r.code, 0, r.stderr));
  const epoch = JSON.parse(repeated[0].stdout);
  repeated.forEach(r => assert.deepEqual(JSON.parse(r.stdout), epoch));
  assert.deepEqual((await readOfflineQueueEpoch(epoch)).consent, ref);
  await assert.rejects(createOfflineQueueEpoch({ ...draft, now: new Date(now + 1).toISOString() }, ref), /已绑定其他周期/);
  await reserveOfflineQueue({ mode: 'offline_fixture', epoch, request, taskId: 'TASK-001', fingerprint: capsuleFingerprint(cap), seconds: mode === 'budget' ? 1 : 30, now: new Date(now).toISOString() });
  const bound = await bindOfflineQueueRun({ mode: 'offline_fixture', epoch, request, writer: 'codex:high', reviewer: 'codex-luna:high', now: new Date(now).toISOString() });
  let starts = 0, child: ReturnType<typeof spawn> | undefined;
  const jobId = 'consent-queue-worker', file = join(c.home, 'jobs', jobId, 'job.json'), observed = join(c.temp, 'consent-worker-text');
  const kill = async () => { if (child && child.exitCode === null && child.signalCode === null) { const ended = new Promise<void>(r => child!.once('exit', () => r())); child.kill(); await ended; } };
  t.after(kill);
  const deps = { offlineQueueExecution: true as const, now: () => now,
    find: async (_r: unknown, a: { token: string }) => { try { return JSON.parse(await readFile(file, 'utf8')).autopilot.token === a.token ? [jobId] : null; } catch { return null; } },
    stopJob: async (id: string) => { assert.equal(id, jobId); await kill(); const j = JSON.parse(await readFile(file, 'utf8')); await writeFile(file, JSON.stringify({ ...j, state: 'stopped', ended: new Date(now).toISOString() })); },
    start: async (intent: { run: string; token: string; who: string[]; prompt?: string }) => {
      starts++; assert.equal(intent.prompt, cap);
      const run = await readAutopilot(intent.run), tree = await assertAutopilotWorktree(run, 'writer');
      child = spawn(process.execPath, ['--input-type=module', '-e', `import{readFileSync,writeFileSync}from'node:fs';writeFileSync(${JSON.stringify(observed)},readFileSync(0,'utf8'));writeFileSync('src/a.ts','consent pipeline change');${mode === 'done' ? 'process.exit(0)' : 'setInterval(()=>{},1000)'}`], { cwd: tree.worktree, stdio: ['pipe', 'ignore', 'ignore'] });
      child.stdin!.end(intent.prompt); await until(() => readFile(observed, 'utf8').catch(() => ''), s => s === cap);
      if (mode === 'done') await new Promise<void>(r => { if (child!.exitCode !== null || child!.signalCode !== null) r(); else child!.once('exit', () => r()); });
      await mkdir(dirname(file)); await writeFile(file, JSON.stringify({ id: jobId, project: run.project, repo: run.repo, ...selection(intent.who[0]), worktree: tree.worktree,
        state: mode === 'done' ? 'done' : 'running', ...(mode === 'done' ? { ended: new Date(now).toISOString(), exit: 0 } : {}), usage: { read: 7, cached: 2, out: 1 }, created: new Date(now).toISOString(), pid: child.pid,
        autopilotRole: 'writer', autopilot: { run: run.id, token: intent.token } }));
      await writeFile(join(dirname(file), 'report.md'), 'consent pipeline report');
      if (mode === 'budget') throw new Error('fixture: consent worker before run save');
      return { jobs: [jobId] };
    } };
  await assert.rejects(stepAutopilot(bound.run), /离线队列登记不能启动/);
  if (mode === 'budget') await assert.rejects(stepAutopilot(bound.run, deps), /consent worker before run save/);
  else assert.equal(await stepAutopilot(bound.run, deps), mode === 'done' ? 'ended' : 'waiting');
  if (mode !== 'done') {
    const code = `import{stepAutopilot}from ${JSON.stringify(new URL('../src/core/autopilot-engine.ts', import.meta.url).href)};import{readFile}from'node:fs/promises';process.stdout.write(await stepAutopilot(${JSON.stringify(bound.run)},{offlineQueueExecution:true,now:()=>${now},find:async(r,a)=>JSON.parse(await readFile(${JSON.stringify(file)},'utf8')).autopilot.token===a.token?[${JSON.stringify(jobId)}]:null,start:async()=>{throw new Error('duplicate start')},stopJob:async()=>{throw new Error('unexpected stop')}}));`;
    const cold = await Promise.all([1, 2].map(() => exec(process.execPath, ['--input-type=module', '-e', code], c.repo, c.env)));
    cold.forEach(r => { assert.equal(r.code, 0, r.stderr); assert.equal(r.stdout, 'waiting'); });
    if (mode === 'revoked') await bridge.revoke([record.id]); else now += 2000;
    assert.equal(await stepAutopilot(bound.run, deps), 'ended');
  }
  assert.ok(child!.exitCode !== null || child!.signalCode !== null); assert.equal(starts, 1);
  const run = await readAutopilot(bound.run), stored = await readOfflineQueueEpoch(epoch);
  assert.equal(run.state, 'needs_owner'); assert.equal(run.limit, mode === 'budget' ? 'minutes' : undefined);
  assert.equal(stored.reservations.length, 1); assert.equal(stored.reservations[0].seconds, mode === 'budget' ? 1 : 30);
  assert.equal(stored.reservations[0].terminal?.halted, true); assert.equal(stored.reservations[0].terminal?.token, run.attempts[0].token);
  assert.deepEqual(run.attempts[0].usage, { read: 7, cached: 2, out: 1 }); assert.equal(await readFile(join(dirname(file), 'report.md'), 'utf8'), 'consent pipeline report');
  const runFile = join(autopilotDir(run.id), 'run.json'), bytes = await readFile(runFile, 'utf8'), ledgerFile = join(c.home, 'offline-queue-epochs', epoch.id + '.json'), ledgerBytes = await readFile(ledgerFile, 'utf8');
  await stepAutopilot(run.id, deps); assert.equal(await readFile(runFile, 'utf8'), bytes); assert.equal(await readFile(ledgerFile, 'utf8'), ledgerBytes);
  assert.equal((await bridge.read([])).enabled, false); assert.equal((await bridge.read([])).activation, 'blocked');
});

for (const failure of ['revoked', 'policy', 'expired', 'repo', 'broken'] as const) test(`同意绑定离线整链：${failure}准入失败不创建run且不改预扣`, async t => {
  const cap = legalCapsule('TASK-001').replace('## 修改白名单\n\n见长期规划。', '## 修改白名单\n\n- `src/a.ts`\n- max_modified_files: `1`');
  const c = await readyRepo(t, cap), oldHome = process.env.XAGENTS_HOME; process.env.XAGENTS_HOME = c.home;
  t.after(() => { if (oldHome === undefined) delete process.env.XAGENTS_HOME; else process.env.XAGENTS_HOME = oldHome; });
  await ensureHome(); await addProject('demo', c.repo, {});
  const { queueConsentActions } = await import('../app/main/autopilot-bridge.ts');
  const { randomUUID } = await import('node:crypto');
  const { readdir } = await import('node:fs/promises');
  const { listAutopilots } = await import('../src/core/autopilot.ts');
  const { createOfflineQueueEpoch, reserveOfflineQueue, bindOfflineQueueRun } = await import('../src/core/offline-queue.ts');
  const { assertOfflineQueueConsent } = await import('../src/core/queue-consent.ts');
  const bridge = queueConsentActions(async () => {});
  const grant = { projects: ['demo'], concurrency: 2, attempts: 2, minutes: 1, writers: ['codex:high'], reviewers: ['codex-luna:high'], expires: new Date(Date.now() + 3600000).toISOString(), stopOnError: true as const };
  const record = (await bridge.record([{ confirmed: true, request: randomUUID(), scope: grant }])).records[0];
  const ref = { id: record.id, fingerprint: record.fingerprint }, now = new Date(Date.now() + 1000).toISOString();
  const draft = { mode: 'offline_fixture' as const, project: 'demo', now, grant, used: { attempts: 0, seconds: 0 }, activeTasks: [] as string[] };
  await assert.rejects(createOfflineQueueEpoch(draft, { ...ref, fingerprint: '0'.repeat(64) }));
  await assert.rejects(createOfflineQueueEpoch({ ...draft, grant: { ...grant, attempts: 3 } }, ref));
  await assert.rejects(createOfflineQueueEpoch({ ...draft, now: grant.expires }, ref));
  await assert.rejects(createOfflineQueueEpoch(draft, null as never));
  await assert.rejects(assertOfflineQueueConsent({ mode: 'production', ref, project: 'demo', repo: c.repo, grant, now } as never));
  assert.deepEqual((await readdir(join(c.home, 'offline-queue-epochs'))).filter(n => n.endsWith('.json')), []);
  const epoch = await createOfflineQueueEpoch(draft, ref), request = randomUUID();
  if (failure === 'revoked') {
    await bridge.revoke([record.id]);
    await assert.rejects(reserveOfflineQueue({ mode: 'offline_fixture', epoch, request, taskId: 'TASK-001', fingerprint: capsuleFingerprint(cap), seconds: 10, now }));
  } else {
    await reserveOfflineQueue({ mode: 'offline_fixture', epoch, request, taskId: 'TASK-001', fingerprint: capsuleFingerprint(cap), seconds: 10, now });
    if (failure === 'policy') {
      const { readSettings } = await import('../src/core/settings.ts');
      const workers = (await readSettings()).workers;
      await writeFile(join(c.home, 'config.json'), JSON.stringify({ workers: { ...workers, codex: { ...workers.codex, enabled: false } } }));
      assert.equal((await readSettings()).workers.codex.enabled, false);
    }
    if (failure === 'repo') {
      const file = join(c.home, 'projects', 'demo.json'), project = JSON.parse(await readFile(file, 'utf8'));
      await writeFile(file, JSON.stringify({ ...project, repo: c.temp }));
    }
    if (failure === 'broken') await writeFile(join(c.home, 'queue-consents.json'), '{broken');
  }
  const epochFile = join(c.home, 'offline-queue-epochs', epoch.id + '.json'), bytes = await readFile(epochFile, 'utf8');
  await assert.rejects(bindOfflineQueueRun({ mode: 'offline_fixture', epoch, request, writer: 'codex:high', reviewer: 'codex-luna:high', now: failure === 'expired' ? grant.expires : now }));
  assert.equal(await readFile(epochFile, 'utf8'), bytes); assert.equal((await listAutopilots()).runs.length, 0); assert.deepEqual(await c.jobs(), []);
});
