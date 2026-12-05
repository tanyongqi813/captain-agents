import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdir, readFile, readdir, realpath, rename, rm, symlink, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import type { TestContext } from 'node:test';
import { context } from './helpers.ts';
import type { QuotaSnapshot } from '../src/core/quota.ts';
import { ensureHome, jobDir } from '../src/core/paths.ts';
import { addProject } from '../src/core/project.ts';
import { planDispatch } from '../src/core/plan-dispatch.ts';
import { CAPSULE_SECTIONS, TASK_SECTIONS, capsuleFingerprint } from '../src/core/task-plan.ts';
import { planningSnapshotPath, readPlanningSnapshot, writePlanningSnapshot } from '../src/core/planning-snapshot.ts';
import { dispatch } from '../src/core/dispatch.ts';
import { workerPrompt } from '../src/core/prompt.ts';
import { vendorOf, whos } from '../src/core/roster.ts';
import { listJobs } from '../src/core/job.ts';

// 规划派发（docs/tasks/TASK-006.md、TASK-025）：发给选手的正文只来自校验通过的当前 Execution Capsule 原文，
// 所选起点必须已经提交同一份；派发本身走现有 dispatch（项目、策略、额度、隔离、并发检查），这里用替身的 start 不起真实选手。

async function quota(home: string, used = 55) {
  const at = new Date().toISOString();
  const snapshot: QuotaSnapshot = { queriedAt: at, providers: [
    { name: 'Codex', icon: 'codex', plan: 'pro', at, bars: [{ label: '周额度', used, reset: null, windowMinutes: 10080 }] },
    { name: 'Grok', icon: 'grok', plan: null, at, bars: [] },
    { name: 'Cursor', icon: 'cursor', plan: null, at, bars: [] },
  ] };
  await mkdir(join(home, 'cache'), { recursive: true });
  await writeFile(join(home, 'cache/quota.json'), JSON.stringify(snapshot));
}

// 共享契约的七列表（TASK-024）：ID、标题、状态、优先级、难度、前置任务、当前执行。
function listTable(rows: string[][]): string {
  return ['# 功能任务清单', '', '| ID | 标题 | 状态 | 优先级 | 难度 | 前置任务 | 当前执行 |', '|---|---|---|---|---|---|---|',
    ...rows.map(cells => `| ${cells.join(' | ')} |`), ''].join('\n');
}
const row = (id: string, title: string, status: string, deps = 'none', attempt = 'none') =>
  [`[${id}](tasks/${id}.md)`, title, status, 'P1', 'Medium', deps, attempt];

function specText(fields: { status?: string; deps?: string; attempt?: string; goal?: string; acceptance?: string[] } = {}): string {
  // 标题里不写别的任务编号：标题编号和文件名对不上会被当成改名拒发。
  const body: Record<string, string[]> = {
    '业务结果': [fields.goal ?? '把事办成。'],
    '验收标准': (fields.acceptance ?? ['第一条验收通过。']).map((item, i) => `${i + 1}. ${item}`),
  };
  return ['# 样例任务', '', '- handoff_contract: `1`', `- status: \`${fields.status ?? 'READY'}\``, '- priority: `P1`',
    '- difficulty: `Medium`', `- dependencies: \`${fields.deps ?? 'none'}\``, `- current_attempt: \`${fields.attempt ?? 'none'}\``, '',
    ...TASK_SECTIONS.flatMap(name => [`## ${name}`, '', ...(body[name] ?? ['见长期规划。']), ''])].join('\n');
}

// 造一份合法的当前 Execution Capsule 原文；字段可覆盖，用来构造路径、状态、轮次或锚点不合规的拒绝场景。
function capsuleText(id: string, fields: { attempt?: string; state?: string; planning?: string; revision?: string; omit?: string; anchors?: string } = {}): string {
  const attempt = fields.attempt ?? '01';
  const heads = CAPSULE_SECTIONS.filter(name => name !== fields.omit);
  const body = (name: string) => name === '本轮唯一目标' ? `本轮只做胶囊说的事：CAPSULE-ONLY-${id}。`
    : name.startsWith('源码锚点') ? (fields.anchors ?? '1. `src/core/anchor.ts` — 只改这一处。')
      : '见长期规划。';
  return [`# Execution Capsule — ${id} / attempt-${attempt}`, '',
    '- handoff_contract: `1`', '- capsule_schema: `2`', `- dispatch_state: \`${fields.state ?? 'READY'}\``,
    `- planning_source: \`${fields.planning ?? `docs/tasks/${id}.md`}\``, `- task_id: \`${id}\``, `- attempt: \`${attempt}\``,
    `- revision_reason: \`${fields.revision ?? 'initial'}\``, '- priority: `P1`', '- difficulty: `Medium`',
    '- required_planning_lookup: `none`', '',
    ...heads.flatMap(name => [`## ${name}`, '', body(name), ''])].join('\n');
}

// 登记一个带任务规划的项目：仓库已提交（派发前的不提交检查要过）。
// 环境照仓库的测试约定铺开：临时 XAGENTS_HOME + 真实选手替身（test/fixtures/worker.ts，由 helpers 的 context 给出）。
// 替身只是本机那份选手程序的替代品；生产代码里“替身才跳过隔离自检”的判断一条都没改，也不为测试放宽。
async function plannedProject(t: TestContext, files: Record<string, string>, name = 'demo') {
  const c = await context(t);
  const keys = ['XAGENTS_HOME', 'XAGENTS_FAKE_WORKER', 'XAGENTS_APPLICATIONS', 'XAGENTS_CAFFEINATE', 'XAGENTS_MAX_RUNNING',
    'XAGENTS_TRASH', 'XAGENTS_SRT', 'CODEX_HOME', 'GIT_CONFIG_GLOBAL', 'GIT_CONFIG_NOSYSTEM',
    'GIT_AUTHOR_NAME', 'GIT_AUTHOR_EMAIL', 'GIT_COMMITTER_NAME', 'GIT_COMMITTER_EMAIL'] as const;
  const saved = keys.map(key => [key, process.env[key]] as const);
  for (const key of keys) { if (c.env[key] === undefined) delete process.env[key]; else process.env[key] = c.env[key]; }
  t.after(() => { for (const [key, value] of saved) { if (value === undefined) delete process.env[key]; else process.env[key] = value; } });
  await ensureHome();
  await quota(c.home);
  for (const [rel, content] of Object.entries(files)) {
    const target = join(c.repo, ...rel.split('/'));
    await mkdir(join(target, '..'), { recursive: true });
    await writeFile(target, content);
  }
  await c.git(['add', '.']);
  await c.git(['commit', '-m', '任务规划']);
  await addProject(name, c.repo, {});
  return c;
}

const noop = async () => {};

test('READY 且依赖通过、执行说明校验通过：派发成功，正文就是 Capsule 原文，任务记录带 Task ID 和 spec', async t => {
  const capsule = capsuleText('TASK-002');
  const c = await plannedProject(t, {
    'docs/TASK_LIST.md': listTable([
      row('TASK-001', '底层任务', 'PASSED', 'none', '01'),
      row('TASK-002', '实现规划派发', 'READY', 'TASK-001[PASSED]', '01'),
    ]),
    'docs/tasks/TASK-001.md': specText({ status: 'PASSED', attempt: '01', goal: '底层。' }),
    'docs/tasks/TASK-002.md': specText({ deps: 'TASK-001[PASSED]', attempt: '01',
      goal: 'SPEC-ONLY-TASK-002：长期规划里的业务结果。', acceptance: ['SPEC-ONLY-TASK-002 的验收条目。'] }),
    'docs/execution/TASK-002/attempt-01.md': capsule,
    // 执行说明明列的源码锚点：起点里有这些文件才能派。
    'src/core/anchor.ts': 'export const anchor = 1;\n',
    // 同一台账里另一件任务的收尾记录：只在规划档案里，不能跟着这一轮的正文发出去。
    'docs/execution/TASK-001/attempt-01.md': capsuleText('TASK-001', { state: 'CLOSED' }),
    'docs/reviews/TASK-001/attempt-01.md': ['# 审查：TASK-001 / attempt-01', '', '- handoff_contract: `1`', '- task_id: `TASK-001`',
      '- attempt: `01`', '- capsule: `docs/execution/TASK-001/attempt-01.md`', '- verdict: `PASSED`', '',
      'REVIEW-ONLY-TASK-001：上一轮的审查过程记录。', ''].join('\n'),
  });
  const jobs = await planDispatch({ project: 'demo', taskId: 'TASK-002', who: ['codex:high'] }, noop);
  assert.equal(jobs.length, 1);
  const job = jobs[0];
  assert.equal(job.who, 'codex');
  assert.equal(job.effort, 'high');
  assert.equal(job.project, 'demo');
  assert.equal(job.kind, '实现');
  assert.match(job.title, /^TASK-002 /);
  assert.equal(job.plan?.taskId, 'TASK-002');
  assert.equal(job.plan?.spec, 'docs/tasks/TASK-002.md');
  // 发给选手的正文：整份就是这一轮的 Capsule 原文（含它自己的章节和元数据）。
  const prompt = await readFile(join(jobDir(job.id), 'prompt.md'), 'utf8');
  assert.match(prompt, /CAPSULE-ONLY-TASK-002/);
  assert.match(prompt, /- capsule_schema: `2`/);
  assert.match(prompt, /## 本轮唯一目标/);
  assert.match(prompt, /## 精简 Implementation Report（固定格式）/);
  assert.match(prompt, /## 停止条件/);
  // Task Spec 独有正文、任务台账、历史审查记录都不进正文。
  assert.equal(prompt.includes('SPEC-ONLY-TASK-002'), false);
  assert.equal(prompt.includes('功能任务清单'), false);
  assert.equal(prompt.includes('REVIEW-ONLY-TASK-001'), false);
  assert.equal(prompt.includes('docs/reviews/'), false);
  // 缓存里的题目草稿已删掉。
  assert.deepEqual(await readdir(join(c.home, 'cache', 'plan-prompts')), []);
  // 登记处里的记录带同样的追溯字段；旧记录没有 plan 字段也照常读出（兼容）。
  const records = await listJobs();
  assert.equal(records.length, 1);
  assert.deepEqual(records[0].plan, { taskId: 'TASK-002', spec: 'docs/tasks/TASK-002.md' });
});

test('平台补充说明只加在 Capsule 末尾，不改动原文', async t => {
  await plannedProject(t, {
    'docs/TASK_LIST.md': listTable([row('TASK-001', '带补充说明', 'READY', 'none', '01')]),
    'docs/tasks/TASK-001.md': specText({ attempt: '01' }),
    'docs/execution/TASK-001/attempt-01.md': capsuleText('TASK-001'),
    'src/core/anchor.ts': 'export const anchor = 1;\n',
  });
  const [job] = await planDispatch({ project: 'demo', taskId: 'TASK-001', who: ['codex:high'],
    extra: '无人看守诊断：上次断在验证这一步。' }, noop);
  const prompt = await readFile(join(jobDir(job.id), 'prompt.md'), 'utf8');
  assert.match(prompt, /CAPSULE-ONLY-TASK-001/);
  assert.match(prompt, /## 补充说明（只作参考，和本题目、规则冲突时以本题目和规则为准）/);
  assert.match(prompt, /无人看守诊断：上次断在验证这一步。/);
  assert.ok(prompt.indexOf('CAPSULE-ONLY-TASK-001') < prompt.indexOf('## 补充说明'), '补充说明在原文之后');
});

test('DRAFT、依赖未过、台账里没有的任务都不能派发', async t => {
  await plannedProject(t, {
    'docs/TASK_LIST.md': listTable([
      row('TASK-001', '草稿', 'DRAFT'),
      row('TASK-002', '依赖没过的', 'READY', 'TASK-009[PASSED]', '01'),
      row('TASK-003', '真就绪', 'READY', 'none', '01'),
    ]),
    'docs/tasks/TASK-001.md': specText({ status: 'DRAFT' }),
    'docs/tasks/TASK-002.md': specText({ deps: 'TASK-009[PASSED]', attempt: '01' }),
    'docs/tasks/TASK-003.md': specText({ attempt: '01' }),
    'docs/execution/TASK-003/attempt-01.md': capsuleText('TASK-003'),
    'src/core/anchor.ts': 'export const anchor = 1;\n',
  });
  await assert.rejects(planDispatch({ project: 'demo', taskId: 'TASK-001', who: ['codex:high'] }, noop), /现在不能派发/);
  await assert.rejects(planDispatch({ project: 'demo', taskId: 'TASK-002', who: ['codex:high'] }, noop), /现在不能派发/);
  await assert.rejects(planDispatch({ project: 'demo', taskId: 'TASK-001', who: ['codex:high'] }, noop), /DRAFT 不是 READY|只有 READY/);
  await assert.rejects(planDispatch({ project: 'demo', taskId: 'TASK-077', who: ['codex:high'] }, noop), /任务台账里没有 TASK-077/);
  // TASK-003 合法：确认前面的拒绝一个都没派出去。
  assert.equal((await listJobs()).length, 0);
  const ok = await planDispatch({ project: 'demo', taskId: 'TASK-003', who: ['codex:high'] }, noop);
  assert.equal(ok.length, 1);
});

test('缺 Capsule、路径/元数据错配、状态不是 READY 的执行说明都在启动选手前拒绝', async t => {
  await plannedProject(t, {
    'docs/TASK_LIST.md': listTable([
      row('TASK-001', '缺说明', 'READY', 'none', '01'),
      row('TASK-002', '路径错配', 'READY', 'none', '01'),
      row('TASK-003', '状态乱写', 'READY', 'none', '01'),
      row('TASK-004', '已经收尾', 'READY', 'none', '01'),
      row('TASK-005', '缺章节', 'READY', 'none', '01'),
    ]),
    'docs/tasks/TASK-001.md': specText({ attempt: '01' }),
    'docs/tasks/TASK-002.md': specText({ attempt: '01' }),
    'docs/tasks/TASK-003.md': specText({ attempt: '01' }),
    'docs/tasks/TASK-004.md': specText({ attempt: '01' }),
    'docs/tasks/TASK-005.md': specText({ attempt: '01' }),
    // TASK-001 没有执行说明。
    'docs/execution/TASK-002/attempt-01.md': capsuleText('TASK-002', { planning: 'docs/tasks/TASK-999.md' }),
    'docs/execution/TASK-003/attempt-01.md': capsuleText('TASK-003', { state: 'DRAFT' }),
    'docs/execution/TASK-004/attempt-01.md': capsuleText('TASK-004', { state: 'CLOSED' }),
    'docs/execution/TASK-005/attempt-01.md': capsuleText('TASK-005', { omit: '停止条件' }),
    'docs/execution/TASK-001/attempt-02.md': capsuleText('TASK-001', { attempt: '02' }),
  });
  await assert.rejects(planDispatch({ project: 'demo', taskId: 'TASK-001', who: ['codex:high'] }, noop), /现在不能派发|找不到当前这一轮执行说明/);
  await assert.rejects(planDispatch({ project: 'demo', taskId: 'TASK-002', who: ['codex:high'] }, noop), /现在不能派发|执行说明和任务对不上/);
  await assert.rejects(planDispatch({ project: 'demo', taskId: 'TASK-003', who: ['codex:high'] }, noop), /现在不能派发|执行说明和任务对不上/);
  await assert.rejects(planDispatch({ project: 'demo', taskId: 'TASK-004', who: ['codex:high'] }, noop), /现在不能派发|执行说明和任务对不上/);
  await assert.rejects(planDispatch({ project: 'demo', taskId: 'TASK-005', who: ['codex:high'] }, noop), /现在不能派发|执行说明缺少章节/);
  // 拒绝发生得够早：一件都没注册，也没有副本。
  assert.equal((await listJobs()).length, 0);
});

test('起点不含当前 Capsule 或内容对不上：在注册任务、开副本之前拒绝，并显示两边的提交', async t => {
  const rel = 'docs/execution/TASK-001/attempt-01.md';
  const files = {
    'docs/TASK_LIST.md': listTable([row('TASK-001', '起点检查', 'READY', 'none', '01')]),
    'docs/tasks/TASK-001.md': specText({ attempt: '01' }),
  };
  // 1) 起点里根本没有这份执行说明（commit 里删掉了，工作区还有一份没提交的）。
  const gone = await plannedProject(t, { ...files, [rel]: capsuleText('TASK-001') }, 'gone');
  await gone.git(['rm', '--cached', rel]);
  await gone.git(['commit', '-m', '起点里先不留执行说明']);
  const gonePrompt = join(gone.home, 'cache', 'direct-prompt.md');
  await writeFile(gonePrompt, capsuleText('TASK-001'));
  await assert.rejects(dispatch(gonePrompt, { who: ['codex:high'], project: 'gone', title: 'TASK-001', summary: '起点检查。',
    dirtyOk: true, capsule: { rel, fingerprint: capsuleFingerprint(capsuleText('TASK-001')) } }, noop),
  /所选起点 [0-9a-f]{7} 里没有 docs\/execution\/TASK-001\/attempt-01\.md：主工作区（HEAD [0-9a-f]{7}）/);
  assert.equal((await listJobs()).length, 0);
  // 2) 起点里有这一份，但工作区改了原文（起点不是同一版）。
  const stale = await plannedProject(t, { ...files, [rel]: capsuleText('TASK-001') }, 'stale');
  await writeFile(join(stale.repo, ...rel.split('/')), capsuleText('TASK-001', { revision: 'changes_requested' }));
  const stalePrompt = join(stale.home, 'cache', 'direct-prompt.md');
  await writeFile(stalePrompt, capsuleText('TASK-001', { revision: 'changes_requested' }));
  await assert.rejects(dispatch(stalePrompt, { who: ['codex:high'], project: 'stale', title: 'TASK-001', summary: '起点检查。',
    dirtyOk: true, capsule: { rel, fingerprint: capsuleFingerprint(capsuleText('TASK-001', { revision: 'changes_requested' })) } }, noop),
  /所选起点 [0-9a-f]{7} 里的 docs\/execution\/TASK-001\/attempt-01\.md 和主工作区（HEAD [0-9a-f]{7}）这一份内容对不上/);
  assert.equal((await listJobs()).length, 0);
});

test('没有任务规划的项目、空选手、坏任务号都直接拒绝', async t => {
  const c = await plannedProject(t, {
    'docs/TASK_LIST.md': listTable([row('TASK-001', '任务', 'READY', 'none', '01')]),
    'docs/tasks/TASK-001.md': specText({ attempt: '01' }),
    'docs/execution/TASK-001/attempt-01.md': capsuleText('TASK-001'),
    'src/core/anchor.ts': 'export const anchor = 1;\n',
  }, 'with-plan');
  // 再登记一个没有台账的项目。
  const { realpath } = await import('node:fs/promises');
  const bare = join(c.temp, 'bare-repo');
  await mkdir(bare, { recursive: true });
  const { exec } = await import('./helpers.ts');
  const init = await exec('git', ['init', '-b', 'main'], bare, c.env);
  assert.equal(init.code, 0, init.stderr);
  await writeFile(join(bare, 'base.txt'), '起点\n');
  const git = async (args: string[]) => { const r = await exec('git', args, bare, c.env); assert.equal(r.code, 0, r.stderr); return r.stdout.trim(); };
  await git(['add', 'base.txt']); await git(['commit', '-m', 'init']);
  await addProject('bare', await realpath(bare), {});
  await assert.rejects(planDispatch({ project: 'bare', taskId: 'TASK-001', who: ['codex:high'] }, noop), /没有任务规划/);
  await assert.rejects(planDispatch({ project: 'with-plan', taskId: 'TASK-001', who: [] }, noop), /先选择至少一位选手/);
  await assert.rejects(planDispatch({ project: 'with-plan', taskId: '坏号', who: ['codex:high'] }, noop), /任务编号无效/);
  assert.equal((await listJobs()).length, 0);
});

test('起点缺 Capsule 明列的源码锚点：在注册任务、开副本之前拒绝，并给出两边提交号和缺失路径', async t => {
  const rel = 'docs/execution/TASK-001/attempt-01.md';
  const capsule = capsuleText('TASK-001', { anchors: '1. `src/core/one.ts` — 甲。\n2. `src/core/two.ts` — 乙。' });
  const c = await plannedProject(t, {
    'docs/TASK_LIST.md': listTable([row('TASK-001', '锚点检查', 'READY', 'none', '01')]),
    'docs/tasks/TASK-001.md': specText({ attempt: '01' }),
    [rel]: capsule,
    // 起点里只有 one.ts；two.ts 只在工作区（这里干脆没有）。
    'src/core/one.ts': 'export const one = 1;\n',
  });
  const prompt = join(c.home, 'cache', 'direct-prompt.md');
  await writeFile(prompt, capsule);
  const base = { who: ['codex:high'], project: 'demo', title: 'TASK-001', summary: '锚点检查。', dirtyOk: true, capsule: { rel, fingerprint: capsuleFingerprint(capsule) } };
  await assert.rejects(dispatch(prompt, { ...base, capsule: { ...base.capsule, anchors: ['src/core/one.ts', 'src/core/two.ts'] } }, noop),
    /所选起点 [0-9a-f]{7} 里缺这一轮执行说明列出的源码锚点：src\/core\/two\.ts。主工作区（HEAD [0-9a-f]{7}）/);
  // 目录不算源码锚点文件。
  await assert.rejects(dispatch(prompt, { ...base, capsule: { ...base.capsule, anchors: ['src/core'] } }, noop),
    /缺这一轮执行说明列出的源码锚点：src\/core。/);
  // 锚点齐全时照常派发。
  const [job] = await dispatch(prompt, { ...base, capsule: { ...base.capsule, anchors: ['src/core/one.ts'] } }, noop);
  assert.match(await readFile(join(jobDir(job.id), 'prompt.md'), 'utf8'), /CAPSULE-ONLY-TASK-001/);
  assert.equal((await listJobs()).length, 1);
});

test('正常规划派发自动生成不可变快照：Capsule 不在起点也能派发，冷重读正文仍是原文', async t => {
  const rel = 'docs/execution/TASK-001/attempt-01.md';
  const capsule = capsuleText('TASK-001');
  const c = await plannedProject(t, {
    'docs/TASK_LIST.md': listTable([row('TASK-001', '未进起点', 'READY', 'none', '01')]),
    'docs/tasks/TASK-001.md': specText({ attempt: '01' }),
    'src/core/anchor.ts': 'export const anchor = 1;\n',
  }, 'snap-plan');
  await mkdir(join(c.repo, 'docs/execution/TASK-001'), { recursive: true });
  await writeFile(join(c.repo, ...rel.split('/')), capsule);
  const base = (await c.git(['rev-parse', 'main'])).trim();
  const jobs = await planDispatch({ project: 'snap-plan', taskId: 'TASK-001', who: ['codex:high'] }, noop);
  assert.equal(jobs.length, 1);
  assert.equal(jobs[0].base, base);
  const prompt = await readFile(join(jobDir(jobs[0].id), 'prompt.md'), 'utf8');
  assert.match(prompt, /CAPSULE-ONLY-TASK-001/);
  assert.match(prompt, /## 本轮唯一目标/);
  assert.equal(prompt.includes('SPEC-ONLY'), false);
  const names = (await readdir(join(c.home, 'planning-snapshots'))).filter(name => name.endsWith('.json'));
  assert.equal(names.length, 1);
  const record = JSON.parse(await readFile(join(c.home, 'planning-snapshots', names[0]), 'utf8')) as {
    project: string; base: string; transaction: string; rel: string; digest: string; text: string;
  };
  assert.equal(record.project, await realpath(c.repo));
  assert.equal(record.base, base);
  assert.equal(record.rel, rel);
  assert.equal(record.text, capsule);
  assert.equal(record.transaction, `plan:TASK-001:01:${capsuleFingerprint(capsule)}`);
  assert.equal(names[0], `${record.digest}.json`);
  assert.deepEqual(await readPlanningSnapshot({
    project: record.project, base: record.base, transaction: record.transaction, rel: record.rel, digest: record.digest,
  }), { version: 1, ...record });
  // 同一份绑定再派一次仍是同一个快照文件，仓库也不被自动提交。
  const again = await planDispatch({ project: 'snap-plan', taskId: 'TASK-001', who: ['codex:high'] }, noop);
  assert.equal(again.length, 1);
  assert.deepEqual((await readdir(join(c.home, 'planning-snapshots'))).filter(name => name.endsWith('.json')), names);
  assert.match(await c.git(['status', '--porcelain', '-uall']), /docs\/execution\/TASK-001\/attempt-01\.md/);
  assert.equal((await c.git(['rev-parse', 'HEAD'])).trim(), base);
  // 执行说明以外的未提交文件仍被原 dirty 检查拒绝。
  await writeFile(join(c.repo, 'src/core/dirty.ts'), 'export const dirty = 1;\n');
  await assert.rejects(planDispatch({ project: 'snap-plan', taskId: 'TASK-001', who: ['codex:high'] }, noop), /没提交/);
  await rm(join(c.repo, 'src/core/dirty.ts'));
  assert.equal((await listJobs()).length, 2);
  // 源码锚点改到起点里没有的文件：快照不能代替 blob 检查。
  await writeFile(join(c.repo, ...rel.split('/')), capsuleText('TASK-001', { anchors: '1. `src/core/missing.ts` — 没有这个文件。' }));
  await assert.rejects(planDispatch({ project: 'snap-plan', taskId: 'TASK-001', who: ['codex:high'] }, noop), /源码锚点/);
  // 任务不再是 READY：权威重读拒绝，不因为已经有快照就放行。
  await writeFile(join(c.repo, 'docs/TASK_LIST.md'), listTable([row('TASK-001', '未进起点', 'DRAFT', 'none', '01')]));
  await writeFile(join(c.repo, 'docs/tasks/TASK-001.md'), specText({ status: 'DRAFT', attempt: '01' }));
  await assert.rejects(planDispatch({ project: 'snap-plan', taskId: 'TASK-001', who: ['codex:high'] }, noop), /现在不能派发/);
  assert.equal((await listJobs()).length, 2);
});

test('精确脏文件豁免：检查之后新出现的其他脏文件仍拒绝，只有 Capsule 可以未提交', async t => {
  const rel = 'docs/execution/TASK-001/attempt-01.md';
  const capsule = capsuleText('TASK-001');
  const c = await plannedProject(t, {
    'docs/TASK_LIST.md': listTable([row('TASK-001', '精确豁免', 'READY', 'none', '01')]),
    'docs/tasks/TASK-001.md': specText({ attempt: '01' }),
    'src/core/anchor.ts': 'export const anchor = 1;\n',
  }, 'dirty-allow');
  await mkdir(join(c.repo, 'docs/execution/TASK-001'), { recursive: true });
  await writeFile(join(c.repo, ...rel.split('/')), capsule);
  const raced = join(c.repo, 'src/core/raced.ts');
  await assert.rejects(planDispatch({ project: 'dirty-allow', taskId: 'TASK-001', who: ['codex:high'] }, noop, async () => {
    await writeFile(raced, 'export const raced = 1;\n');
  }), /主目录有 1 个文件没提交（src\/core\/raced\.ts）/);
  assert.equal((await listJobs()).length, 0, '竞态脏文件必须在注册任务前拒绝');
  await rm(raced);
  const jobs = await planDispatch({ project: 'dirty-allow', taskId: 'TASK-001', who: ['codex:high'] }, noop);
  assert.equal(jobs.length, 1);
  assert.match(await readFile(join(jobDir(jobs[0].id), 'prompt.md'), 'utf8'), /CAPSULE-ONLY-TASK-001/);
  const prompt = join(c.home, 'cache', 'direct-prompt.md');
  await writeFile(prompt, capsule);
  const baseOptions = { who: ['codex:high'], project: 'dirty-allow', title: 'TASK-001', summary: '白名单格式。', dirtyOk: false as const };
  for (const bad of ['/tmp/a.ts', 'src\\a.ts', 'src//a.ts', '.', '..', 'src/../a.ts', 'src/./a.ts', '']) {
    await assert.rejects(dispatch(prompt, { ...baseOptions, dirtyAllow: [bad] }, noop), /白名单/);
  }
  await assert.rejects(dispatch(prompt, { ...baseOptions, dirtyAllow: Array.from({ length: 9 }, (_, i) => `src/f${i}.ts`) }, noop), /白名单不合法/);
  await assert.rejects(dispatch(prompt, { ...baseOptions, dirtyAllow: [rel, rel] }, noop), /路径不合法/);
  assert.equal((await listJobs()).length, 1);
});

test('派发后规划文件原样未动：工作台不改任务状态', async t => {
  const c = await plannedProject(t, {
    'docs/TASK_LIST.md': listTable([row('TASK-001', '任务', 'READY', 'none', '01')]),
    'docs/tasks/TASK-001.md': specText({ attempt: '01' }),
    'docs/execution/TASK-001/attempt-01.md': capsuleText('TASK-001'),
    'src/core/anchor.ts': 'export const anchor = 1;\n',
  });
  await planDispatch({ project: 'demo', taskId: 'TASK-001', who: ['codex:high'] }, noop);
  const list = await readFile(join(c.repo, 'docs', 'TASK_LIST.md'), 'utf8');
  assert.match(list, /\| \[TASK-001\]\(tasks\/TASK-001\.md\) \| 任务 \| READY \|/);
});

test('外层节流层保留：DeepSeek/Kimi 仍追加既有 workerPrompt，其他模型正文不被额外扩展', () => {
  const body = capsuleText('TASK-001');
  const frugal = (who: string) => ['deepseek', 'kimi'].includes(vendorOf(who));
  const throttled = whos.filter(frugal);
  assert.ok(throttled.length > 0, '名单里还有节流的那几家');
  for (const who of throttled) {
    const text = workerPrompt(body, who);
    assert.ok(text.includes(body.trim()), `${who} 仍带着同一份正文`);
    assert.ok(text.length > body.length, `${who} 仍追加节流层`);
  }
  for (const who of whos.filter(item => !frugal(item))) {
    assert.equal(workerPrompt(body, who), body, `${who} 的正文不多一个字`);
  }
});
test('独立不可变规划快照：写入幂等、冷重读，且只带快照引用即可派发', async t => {
  const rel = 'docs/execution/TASK-001/attempt-01.md';
  const capsule = capsuleText('TASK-001');
  const c = await plannedProject(t, {
    'docs/TASK_LIST.md': listTable([row('TASK-001', '快照派发', 'READY', 'none', '01')]),
    'docs/tasks/TASK-001.md': specText({ attempt: '01' }),
    'src/core/anchor.ts': 'export const anchor = 1;\n',
  }, 'snap');
  // 这一轮 Capsule 只在工作区：项目 Git 起点里没有它，旧路径必须照旧拒绝。
  await mkdir(join(c.repo, 'docs/execution/TASK-001'), { recursive: true });
  await writeFile(join(c.repo, ...rel.split('/')), capsule);
  const prompt = join(c.home, 'cache', 'direct-prompt.md');
  await writeFile(prompt, capsule);
  const project = await realpath(c.repo), base = (await c.git(['rev-parse', 'HEAD'])).trim();
  const capsuleRef = { rel, fingerprint: capsuleFingerprint(capsule), anchors: ['src/core/anchor.ts'] };
  await assert.rejects(dispatch(prompt, { who: ['codex:high'], project: 'snap', title: 'TASK-001', summary: '快照派发。', dirtyOk: true, capsule: capsuleRef }, noop),
    /所选起点 [0-9a-f]{7} 里没有 docs\/execution\/TASK-001\/attempt-01\.md/);
  // 快照：同内容重放返回同一引用，换内容换引用，引用是完整摘要。
  const digest = await writePlanningSnapshot({ project, base, transaction: 'tx-snap-1', rel, text: capsule });
  assert.match(digest, /^[0-9a-f]{64}$/);
  assert.equal(await writePlanningSnapshot({ project, base, transaction: 'tx-snap-1', rel, text: capsule }), digest, '同内容重放返回同一引用');
  assert.notEqual(await writePlanningSnapshot({ project, base, transaction: 'tx-snap-1', rel, text: `${capsule}\n` }), digest, '换内容换引用');
  const otherProject = await realpath(await mkdir(join(c.temp, 'other-binding'), { recursive: true }).then(() => join(c.temp, 'other-binding')));
  const altBase = 'a'.repeat(40), altRel = 'docs/tasks/TASK-001.md';
  const byProject = await writePlanningSnapshot({ project: otherProject, base, transaction: 'tx-snap-1', rel, text: capsule });
  const byBase = await writePlanningSnapshot({ project, base: altBase, transaction: 'tx-snap-1', rel, text: capsule });
  const byTransaction = await writePlanningSnapshot({ project, base, transaction: 'tx-snap-1b', rel, text: capsule });
  const byRel = await writePlanningSnapshot({ project, base, transaction: 'tx-snap-1', rel: altRel, text: capsule });
  assert.equal(new Set([digest, byProject, byBase, byTransaction, byRel]).size, 5, '相同正文、不同绑定必须是不同引用');
  assert.equal(await writePlanningSnapshot({ project: otherProject, base, transaction: 'tx-snap-1', rel, text: capsule }), byProject, '不同绑定各自幂等');
  const [left, right] = await Promise.all([
    writePlanningSnapshot({ project, base, transaction: 'tx-concurrent-a', rel, text: capsule }),
    writePlanningSnapshot({ project, base, transaction: 'tx-concurrent-b', rel, text: capsule }),
  ]);
  assert.notEqual(left, right, '并发的不同绑定不能共用一个文件');
  assert.equal((await readPlanningSnapshot({ project, base, transaction: 'tx-concurrent-a', rel, digest: left })).transaction, 'tx-concurrent-a');
  assert.equal((await readPlanningSnapshot({ project, base, transaction: 'tx-concurrent-b', rel, digest: right })).transaction, 'tx-concurrent-b');
  // 冷重读：每次都从磁盘按引用重算摘要，不经任何内存缓存。
  assert.deepEqual(await readPlanningSnapshot({ project, base, transaction: 'tx-snap-1', rel, digest }),
    { version: 1, project, base, transaction: 'tx-snap-1', rel, digest, text: capsule });
  // 显式携带快照引用：起点没有 Capsule 也能派发，正文仍是这份原文；源码锚点仍要求是 base 里的普通 blob。
  const [job] = await dispatch(prompt, { who: ['codex:high'], project: 'snap', title: 'TASK-001', summary: '快照派发。', dirtyOk: true,
    capsule: { ...capsuleRef, snapshot: { digest, transaction: 'tx-snap-1' } } }, noop);
  assert.match(await readFile(join(jobDir(job.id), 'prompt.md'), 'utf8'), /CAPSULE-ONLY-TASK-001/);
  assert.equal((await listJobs()).length, 1);
});

test('规划快照拒绝：篡改、符号链接、跨项目与不同 base 都不能派发', async t => {
  const rel = 'docs/execution/TASK-001/attempt-01.md';
  const capsule = capsuleText('TASK-001');
  const files = {
    'docs/TASK_LIST.md': listTable([row('TASK-001', '快照拒绝', 'READY', 'none', '01')]),
    'docs/tasks/TASK-001.md': specText({ attempt: '01' }),
    'src/core/anchor.ts': 'export const anchor = 1;\n',
  };
  const c = await plannedProject(t, files, 'snap-reject');
  await mkdir(join(c.repo, 'docs/execution/TASK-001'), { recursive: true });
  await writeFile(join(c.repo, ...rel.split('/')), capsule);
  const prompt = join(c.home, 'cache', 'direct-prompt.md');
  await writeFile(prompt, capsule);
  const project = await realpath(c.repo), base = (await c.git(['rev-parse', 'HEAD'])).trim();
  const digest = await writePlanningSnapshot({ project, base, transaction: 'tx-snap-2', rel, text: capsule });
  const options = { who: ['codex:high'], project: 'snap-reject', title: 'TASK-001', summary: '快照拒绝。', dirtyOk: true,
    capsule: { rel, fingerprint: capsuleFingerprint(capsule), anchors: ['src/core/anchor.ts'], snapshot: { digest, transaction: 'tx-snap-2' } } };
  const file = planningSnapshotPath(digest);
  const record = JSON.parse(await readFile(file, 'utf8')) as Record<string, unknown>;
  // 1) 篡改：正文改了但摘要没改，重算摘要时对不上。
  await writeFile(file, JSON.stringify({ ...record, text: `${capsule}篡改` }));
  await assert.rejects(dispatch(prompt, options, noop), /内容摘要对不上，快照被改动过/);
  await writeFile(file, JSON.stringify(record));
  // 逐一改项目、起点、事务、路径；调用方也改用新值，旧引用仍因摘要不符被拒绝。
  const intact = JSON.stringify(record);
  const tamperedProject = await realpath(await mkdir(join(c.temp, 'tampered-project'), { recursive: true }).then(() => join(c.temp, 'tampered-project')));
  const replacements = {
    project: tamperedProject,
    base: 'b'.repeat(40),
    transaction: 'tx-snap-2-tampered',
    rel: 'docs/execution/TASK-001/attempt-02.md',
  };
  for (const field of ['project', 'base', 'transaction', 'rel'] as const) {
    const next = { ...record, [field]: replacements[field] };
    await writeFile(file, JSON.stringify(next));
    await assert.rejects(readPlanningSnapshot({
      project: String(next.project), base: String(next.base), transaction: String(next.transaction), rel: String(next.rel), digest,
    }), /内容摘要对不上/, field);
    await writeFile(file, intact);
  }
  // 2) 符号链接：同一引用被换成链接也拒绝（Windows 普通用户建不了符号链接，跳过这一小步）。
  if (process.platform !== 'win32') {
    const copy = join(c.temp, 'snapshot-copy.json');
    await writeFile(copy, JSON.stringify(record));
    await rename(file, `${file}.bak`);
    await symlink(copy, file);
    await assert.rejects(dispatch(prompt, options, noop), /不是普通文件（可能是符号链接）/);
    await rm(file);
    await rename(`${file}.bak`, file);
  }
  // 3) 跨项目：另一个项目拿着同一引用也不能用（同一台机器、同一个状态目录，只是项目不同）。
  const { exec } = await import('./helpers.ts');
  const otherRepo = join(c.temp, 'other-project');
  await mkdir(otherRepo, { recursive: true });
  const inOther = async (args: string[]) => { const r = await exec('git', args, otherRepo, c.env); assert.equal(r.code, 0, r.stderr); return r.stdout.trim(); };
  await inOther(['init', '-b', 'main']);
  await writeFile(join(otherRepo, 'base.txt'), '起点\n');
  await inOther(['add', '.']); await inOther(['commit', '-m', 'init']);
  await addProject('snap-other', await realpath(otherRepo), {});
  await assert.rejects(dispatch(prompt, { ...options, project: 'snap-other' }, noop), /属于另一个项目/);
  // 4) 不同 base：同一引用绑定的起点变了也必须拒绝。
  await c.git(['commit', '--allow-empty', '-m', '第二个起点']);
  const next = (await c.git(['rev-parse', 'HEAD'])).trim();
  assert.notEqual(next, base);
  await assert.rejects(dispatch(prompt, { ...options, base: next }, noop), /绑定的起点和这次派发选的起点不一致/);
  assert.equal((await listJobs()).length, 0, '全部拒绝都发生在注册任务之前');
});

async function snapshotNames(home: string): Promise<string[]> {
  return (await readdir(join(home, 'planning-snapshots')).catch(() => [])).filter(name => name.endsWith('.json'));
}

// 登记目录里没有任务、批号，也没有规划快照和副本。仓库没有单独的派发计数器，零派发只看这些目录。
async function nothingDispatched(home: string, repo: string, started: number) {
  assert.equal(started, 0);
  assert.equal((await listJobs()).length, 0);
  assert.deepEqual((await readdir(join(home, 'jobs'))).filter(name => !name.startsWith('.')), []);
  assert.deepEqual((await readdir(join(home, 'batches'))).filter(name => !name.startsWith('.')), []);
  assert.deepEqual(await snapshotNames(home), []);
  assert.deepEqual(await readdir(join(repo, '.claude/worktrees')).catch(() => []), []);
}

test('指定分支时，快照、锚点检查和副本都落在该分支的同一个完整提交', async t => {
  const capsule = capsuleText('TASK-001', { anchors: '1. `src/only-on-branch.ts` — 只在这条分支上。' });
  const c = await plannedProject(t, {
    'docs/TASK_LIST.md': listTable([row('TASK-001', '换起点', 'READY', 'none', '01')]),
    'docs/tasks/TASK-001.md': specText({ attempt: '01' }),
    'docs/execution/TASK-001/attempt-01.md': capsule,
  }, 'branch-base');
  const main = await c.git(['rev-parse', 'main']);
  await c.git(['checkout', '-b', 'feature']);
  await mkdir(join(c.repo, 'src'), { recursive: true });
  await writeFile(join(c.repo, 'src/only-on-branch.ts'), 'export const only = 1;\n');
  await c.git(['add', 'src/only-on-branch.ts']);
  await c.git(['commit', '-m', 'branch only']);
  const feature = await c.git(['rev-parse', 'HEAD']);
  await c.git(['checkout', 'main']);
  assert.notEqual(feature, main);
  let started = 0;
  const start = async () => { started += 1; };
  await assert.rejects(planDispatch({ project: 'branch-base', taskId: 'TASK-001', who: ['codex:high'] }, start), /源码锚点/);
  await assert.rejects(planDispatch({ project: 'branch-base', taskId: 'TASK-001', who: ['codex:high'], base: 'main' }, start), /源码锚点/);
  assert.equal((await listJobs()).length, 0);
  assert.equal(started, 0);
  const jobs = await planDispatch({ project: 'branch-base', taskId: 'TASK-001', who: ['codex:high'], base: 'feature' }, start);
  assert.equal(jobs.length, 1);
  assert.equal(jobs[0].base, feature);
  assert.equal(await c.git(['-C', jobs[0].worktree, 'rev-parse', 'HEAD']), feature);
  assert.equal(await readFile(join(jobs[0].worktree, 'src/only-on-branch.ts'), 'utf8'), 'export const only = 1;\n');
  const records = await Promise.all((await snapshotNames(c.home)).map(async name => JSON.parse(await readFile(join(c.home, 'planning-snapshots', name), 'utf8')) as { base: string }));
  assert.ok(records.some(record => record.base === feature));
  const again = await planDispatch({ project: 'branch-base', taskId: 'TASK-001', who: ['codex:high'], base: feature }, start);
  assert.equal(again[0].base, feature);
  assert.equal(started, 2);
});

test('空起点、缺失引用和非提交对象在快照、登记、开副本和启动前拒绝', async t => {
  const c = await plannedProject(t, {
    'docs/TASK_LIST.md': listTable([row('TASK-001', '坏起点', 'READY', 'none', '01')]),
    'docs/tasks/TASK-001.md': specText({ attempt: '01' }),
    'docs/execution/TASK-001/attempt-01.md': capsuleText('TASK-001'),
    'src/core/anchor.ts': 'export const anchor = 1;\n',
  }, 'bad-base');
  let started = 0;
  const start = async () => { started += 1; };
  const input = { project: 'bad-base', taskId: 'TASK-001', who: ['codex:high'] };
  await assert.rejects(planDispatch({ ...input, base: '' }, start), /起点不能是空的/);
  await nothingDispatched(c.home, c.repo, started);
  await assert.rejects(planDispatch({ ...input, base: '   ' }, start), /起点不能是空的/);
  await nothingDispatched(c.home, c.repo, started);
  await assert.rejects(planDispatch({ ...input, base: 'no-such-branch' }, start), /找不到起点「no-such-branch」/);
  await nothingDispatched(c.home, c.repo, started);
  const blob = await c.git(['hash-object', '-w', '--', 'src/core/anchor.ts']);
  await assert.rejects(planDispatch({ ...input, base: blob }, start), /起点「[0-9a-f]{40}」不是提交/);
  await nothingDispatched(c.home, c.repo, started);
  const tree = await c.git(['rev-parse', 'HEAD^{tree}']);
  await assert.rejects(planDispatch({ ...input, base: tree }, start), /起点「[0-9a-f]{40}」不是提交/);
  await nothingDispatched(c.home, c.repo, started);
  const main = await c.git(['rev-parse', 'main']);
  const jobs = await planDispatch(input, start);
  assert.equal(jobs[0].base, main);
  assert.equal(started, 1);
});
