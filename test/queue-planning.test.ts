import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createHash, randomUUID } from 'node:crypto';
import { lstat, mkdir, readdir, readFile, readlink, rm, symlink, writeFile } from 'node:fs/promises';
import { dirname, join, relative } from 'node:path';
import type { TestContext } from 'node:test';
import { context, exec } from './helpers.ts';
import { matchesHeldLock } from '../src/core/fsx.ts';
import { previewInitialCapsuleWrites, publishInitialCapsule } from '../src/core/lead-capsule.ts';
import { commitPlanningFiles } from '../src/core/planning-transaction.ts';
import { readPlanningSnapshot } from '../src/core/planning-snapshot.ts';
import { addProject } from '../src/core/project.ts';
import { recordQueueConsent, revokeQueueConsent } from '../src/core/queue-consent.ts';
import { readNextQueuePlanningCandidate } from '../src/core/queue-planning.ts';
import type { QueuePlanningResult } from '../src/core/queue-planning.ts';
import { readDispatchCapsule, readHandoffReport } from '../src/core/task-plan.ts';
import {
  CAPSULE_SECTIONS, MAX_ACCEPTANCE_ITEMS, MAX_SPEC_BYTES, MAX_VERIFICATION_COMMANDS, TASK_SECTIONS,
  assembleHandoff, capsuleFingerprint, loadHandoffFiles, parseTaskList, parseTaskSpec, strictDraftFacts,
} from '../src/core/task-plan.ts';

type Repo = Awaited<ReturnType<typeof context>>;
const FACTS = ['业务结果', '验收标准', '精确锚点', '执行边界', '执行者验证', '已知基线'] as const;

function taskList(rows: { id: string; status: string; priority: string; difficulty?: string; deps?: string; attempt?: string }[]): string {
  const lines = ['# 功能任务清单', '', '| ID | 标题 | 状态 | 优先级 | 难度 | 前置任务 | 当前执行 |', '|---|---|---|---|---|---|---|'];
  for (const row of rows) lines.push(`| [${row.id}](tasks/${row.id}.md) | ${row.id} | ${row.status} | ${row.priority} | ${row.difficulty ?? 'Medium'} | ${row.deps ?? 'none'} | ${row.attempt ?? 'none'} |`);
  return `${lines.join('\n')}\n`;
}
function specText(id: string, fields: { status?: string; priority?: string; difficulty?: string; deps?: string; attempt?: string; contract?: boolean; contractSections?: boolean; omit?: readonly string[]; sections?: Record<string, string>; header?: string } = {}): string {
  const status = fields.status ?? 'READY';
  const draftNames = fields.contractSections
    ? [...FACTS, '非目标', '架构设计', '兼容要求', '依赖与排序', '主要接口', '长期约束', '微批边界']
    : [...FACTS];
  const names = (status === 'DRAFT' ? draftNames : [...TASK_SECTIONS]).filter(name => !fields.omit?.includes(name));
  const sections: Record<string, string> = {
    '业务结果': '把这件事办成。', '验收标准': '1. 办成了。', '精确锚点': '- `src/marker.ts` 的入口',
    '执行边界': '- 可修改：`src/marker.ts`\n- 修改文件上限：1', '执行者验证': '```bash\nnode --test test/queue-planning.test.ts\n```',
    '已知基线': '- 无。', ...fields.sections,
  };
  return [`# ${id} — 任务`, '', ...(fields.contract === false ? [] : ['- handoff_contract: `1`']),
    `- status: \`${status}\``, `- priority: \`${fields.priority ?? 'P1'}\``, `- difficulty: \`${fields.difficulty ?? 'Medium'}\``,
    `- dependencies: \`${fields.deps ?? 'none'}\``, `- current_attempt: \`${fields.attempt ?? (status === 'READY' ? '01' : 'none')}\``,
    ...(fields.header ? [fields.header] : []), '',
    ...names.flatMap(name => [`## ${name}`, '', sections[name] ?? '见长期规划。', ''])].join('\n');
}
function capsule(id: string, fields: { attempt?: string; priority?: string; anchor?: string; state?: string; allowlist?: string } = {}): string {
  const attempt = fields.attempt ?? '01';
  const anchor = fields.anchor ?? 'src/marker.ts';
  const body = (name: string) => name.startsWith('源码锚点') ? `1. \`${anchor}\` — 起点里的文件。`
    : name === '修改白名单' && fields.allowlist ? fields.allowlist : '核对这一项。';
  return [`# Execution Capsule — ${id} / attempt-${attempt}`, '', '- handoff_contract: `1`', '- capsule_schema: `2`',
    `- dispatch_state: \`${fields.state ?? 'READY'}\``, `- planning_source: \`docs/tasks/${id}.md\``, `- task_id: \`${id}\``,
    `- attempt: \`${attempt}\``, '- revision_reason: `initial`', `- priority: \`${fields.priority ?? 'P1'}\``,
    '- difficulty: `Medium`', '- required_planning_lookup: `none`', '',
    ...CAPSULE_SECTIONS.flatMap(name => [`## ${name}`, '', body(name), ''])].join('\n');
}
async function writeTree(repo: string, files: Record<string, string>) {
  for (const [rel, content] of Object.entries(files)) {
    const target = join(repo, ...rel.split('/'));
    await mkdir(dirname(target), { recursive: true });
    await writeFile(target, content);
  }
}
async function treeHash(root: string): Promise<string> {
  const hash = createHash('sha256');
  const walk = async (dir: string) => {
    for (const name of (await readdir(dir)).sort()) {
      if (dir === root && name === '.git') continue;
      const full = join(dir, name);
      const info = await lstat(full);
      hash.update(relative(root, full).replaceAll('\\', '/'));
      hash.update(String(info.mode));
      if (info.isSymbolicLink()) hash.update(await readlink(full));
      else if (info.isDirectory()) await walk(full);
      else hash.update(await readFile(full));
    }
  };
  await walk(root);
  return hash.digest('hex');
}
const ALLOW = '- `src/marker.ts`\n- max_modified_files: `1`';
async function keepQuiet<T>(c: Repo, run: () => Promise<T>): Promise<T> {
  const before = await treeHash(c.repo);
  const head = await c.git(['rev-parse', 'HEAD']);
  try { return await run(); }
  finally {
    assert.equal(await treeHash(c.repo), before);
    assert.equal(await c.git(['rev-parse', 'HEAD']), head);
  }
}
async function observe(c: Repo, base: string, allowDraft: boolean) {
  const before = await treeHash(c.repo);
  const head = await c.git(['rev-parse', 'HEAD']);
  const result = await readNextQueuePlanningCandidate(c.repo, base, allowDraft);
  assert.equal(await treeHash(c.repo), before);
  assert.equal(await c.git(['rev-parse', 'HEAD']), head);
  assert.equal(result.executable, false);
  return result;
}
function assertBlocked(result: QueuePlanningResult, taskId: string | null, reason: RegExp) {
  assert.equal(result.outcome, 'blocked');
  if (result.outcome !== 'blocked') return;
  assert.equal(result.taskId, taskId);
  assert.match(result.reason, reason);
}
function assertDraftHint(result: QueuePlanningResult, taskId: string, reason: RegExp) {
  assert.equal(result.outcome, 'selected');
  assert.equal(result.kind, 'draft');
  assert.equal(result.taskId, taskId);
  assert.equal(result.hints.ok, false);
  assert.match(result.hints.reason, reason);
}
async function commitAnchor(t: TestContext) {
  const c = await context(t);
  await writeTree(c.repo, { 'src/marker.ts': 'marker\n' });
  await c.git(['add', '--', 'src/marker.ts']);
  await c.git(['commit', '-m', 'anchor']);
  return { c, base: await c.git(['rev-parse', 'HEAD']) };
}

test('严格事实不接收宽松解析静默丢掉或截断的内容', () => {
  const many = Array.from({ length: MAX_ACCEPTANCE_ITEMS + 1 }, (_, index) => `${index + 1}. 第${index + 1}条。`).join('\n');
  const clipped = specText('TASK-001', { status: 'DRAFT', sections: { '验收标准': many } });
  assert.equal(parseTaskSpec(clipped).acceptance.length, MAX_ACCEPTANCE_ITEMS);
  const tooMany = strictDraftFacts(clipped);
  assert.equal(tooMany.ok, false);
  if (!tooMany.ok) assert.match(tooMany.reason, /不能截断接受/);

  const commands = Array.from({ length: MAX_VERIFICATION_COMMANDS + 1 }, (_, index) => `echo ${index}`).join('\n');
  const verbose = specText('TASK-001', { status: 'DRAFT', sections: { '执行者验证': `\`\`\`bash\n${commands}\n\`\`\`` } });
  assert.equal(parseTaskSpec(verbose).execution.verification.length, MAX_VERIFICATION_COMMANDS + 1);
  assert.equal(strictDraftFacts(verbose).ok, false);

  const mixed = specText('TASK-001', { status: 'DRAFT', sections: { '执行边界': '- 可修改：`src/marker.ts`、`../secret.ts`\n- 修改文件上限：2' } });
  assert.deepEqual(parseTaskSpec(mixed).execution.files, ['src/marker.ts']);
  const rejected = strictDraftFacts(mixed);
  assert.equal(rejected.ok, false);
  if (!rejected.ok) assert.match(rejected.reason, /不含歧义/);

  const pending = strictDraftFacts(`${specText('TASK-001', { status: 'DRAFT' })}\n## 兼容要求\n\n待确认（旧文档未提供独立字段；迁移器未推断内容）。\n`);
  assert.equal(pending.ok, false);
  if (!pending.ok) assert.match(pending.reason, /待确认/);
  const duplicated = strictDraftFacts(`${specText('TASK-001', { status: 'DRAFT' })}\n## 业务结果\n\n另一份。\n`);
  assert.equal(duplicated.ok, false);
  if (!duplicated.ok) assert.match(duplicated.reason, /重复/);

  const unquoted = specText('TASK-001', { status: 'DRAFT', sections: { '执行边界': '- 可修改：`src/marker.ts`、../secret.ts\n- 修改文件上限：2' } });
  assert.deepEqual(parseTaskSpec(unquoted).execution.files, ['src/marker.ts']);
  const swallowed = strictDraftFacts(unquoted);
  assert.equal(swallowed.ok, false);
  if (!swallowed.ok) assert.match(swallowed.reason, /未引用/);

  const fractional = specText('TASK-001', { status: 'DRAFT', sections: { '执行边界': '- 可修改：`src/marker.ts`\n- 修改文件上限：10.5' } });
  assert.equal(parseTaskSpec(fractional).execution.fileLimit, 10);
  const fraction = strictDraftFacts(fractional);
  assert.equal(fraction.ok, false);
  if (!fraction.ok) assert.match(fraction.reason, /修改文件上限/);

  const unpaired = specText('TASK-001', { status: 'DRAFT', sections: { '执行边界': '- 可修改：`src/marker.ts\n- 修改文件上限：1' } });
  assert.equal(strictDraftFacts(unpaired).ok, false);
  const badSep = specText('TASK-001', { status: 'DRAFT', sections: { '执行边界': '- 可修改：`src/marker.ts` | `src/other.ts`\n- 修改文件上限：2' } });
  assert.deepEqual(parseTaskSpec(badSep).execution.files, ['src/marker.ts', 'src/other.ts']);
  assert.equal(strictDraftFacts(badSep).ok, false);

  const listed = strictDraftFacts(specText('TASK-001', { status: 'DRAFT', sections: { '执行边界': '- 可修改：`src/marker.ts`、`src/other.ts`\n- 修改文件上限：2' } }));
  assert.equal(listed.ok, true);
  if (listed.ok) assert.deepEqual(listed.facts.files, ['src/marker.ts', 'src/other.ts']);
  const whole = strictDraftFacts(specText('TASK-001', { status: 'DRAFT', sections: { '执行边界': '- 可修改：`src/marker.ts`\n- 修改文件上限：10' } }));
  assert.equal(whole.ok, true);
  if (whole.ok) assert.equal(whole.facts.fileLimit, 10);
});

test('按 P0 到 P3 和台账行序选择前置已通过的 READY，跳过正常等待', async t => {
  const { c, base } = await commitAnchor(t);
  const first = capsule('TASK-001', { priority: 'P1' });
  const chosen = capsule('TASK-002', { priority: 'P0' });
  const waiting = capsule('TASK-003', { priority: 'P0' });
  await writeTree(c.repo, {
    'docs/TASK_LIST.md': taskList([
      { id: 'TASK-001', status: 'READY', priority: 'P1', attempt: 'attempt-01' },
      { id: 'TASK-003', status: 'READY', priority: 'P0', deps: 'TASK-009[PASSED]', attempt: 'attempt-01' },
      { id: 'TASK-002', status: 'READY', priority: 'P0', attempt: 'attempt-01' },
      { id: 'TASK-009', status: 'IN_PROGRESS', priority: 'P2', attempt: 'none' },
    ]),
    'docs/tasks/TASK-001.md': specText('TASK-001', { priority: 'P1' }),
    'docs/tasks/TASK-003.md': specText('TASK-003', { priority: 'P0', deps: 'TASK-009[PASSED]' }),
    'docs/tasks/TASK-002.md': specText('TASK-002', { priority: 'P0' }),
    'docs/tasks/TASK-009.md': specText('TASK-009', { status: 'IN_PROGRESS', priority: 'P2', attempt: 'none' }),
    'docs/execution/TASK-001/attempt-01.md': first,
    'docs/execution/TASK-003/attempt-01.md': waiting,
    'docs/execution/TASK-002/attempt-01.md': chosen,
  });
  const result = await observe(c, base, false);
  assert.equal(result.outcome, 'selected');
  if (result.outcome !== 'selected') return;
  assert.equal(result.kind, 'ready');
  if (result.kind !== 'ready') return;
  assert.equal(result.taskId, 'TASK-002');
  assert.equal(result.priority, 'P0');
  assert.equal(result.capsule.text, chosen);
  assert.equal(result.capsule.fingerprint, capsuleFingerprint(chosen));
  assert.deepEqual(result.capsule.anchors, ['src/marker.ts']);
  assert.equal(result.spec.fingerprint, capsuleFingerprint(specText('TASK-002', { priority: 'P0' })));
  assert.equal(result.base, base);
});

test('不给查草稿时只看 READY；可选事实的缺项只供准备参考', async t => {
  const gap = await commitAnchor(t);
  await writeTree(gap.c.repo, {
    'docs/TASK_LIST.md': taskList([
      { id: 'TASK-001', status: 'DRAFT', priority: 'P0' },
      { id: 'TASK-002', status: 'READY', priority: 'P1', attempt: 'attempt-01' },
    ]),
    'docs/tasks/TASK-001.md': specText('TASK-001', { status: 'DRAFT', priority: 'P0', contractSections: true, omit: ['精确锚点'] }),
    'docs/tasks/TASK-002.md': specText('TASK-002', { priority: 'P1' }),
    'docs/execution/TASK-002/attempt-01.md': capsule('TASK-002', { priority: 'P1' }),
  });
  assertDraftHint(await observe(gap.c, gap.base, true), 'TASK-001', /缺少精确锚点/);
  assertBlocked(await observe(gap.c, 'main', true), 'TASK-001', /实际的完整提交/);
  const ready = await observe(gap.c, gap.base, false);
  assert.equal(ready.outcome, 'selected');
  if (ready.outcome === 'selected') assert.equal(ready.taskId, 'TASK-002');

  const draft = await commitAnchor(t);
  const ran = join(draft.c.repo, 'ran.txt');
  const command = `${process.execPath} -e "require('node:fs').writeFileSync(${JSON.stringify(ran)}, 'x')"`;
  const spec = specText('TASK-004', { status: 'DRAFT', priority: 'P1', contractSections: true, sections: { '执行者验证': `\`\`\`bash\n${command}\n\`\`\`` } });
  await writeTree(draft.c.repo, {
    'docs/TASK_LIST.md': taskList([{ id: 'TASK-004', status: 'DRAFT', priority: 'P1' }]),
    'docs/tasks/TASK-004.md': spec,
  });
  const selected = await observe(draft.c, draft.base, true);
  assert.equal(selected.outcome, 'selected');
  if (selected.outcome !== 'selected') return;
  assert.equal(selected.kind, 'draft');
  if (selected.kind !== 'draft') return;
  assert.equal(selected.taskId, 'TASK-004');
  assert.equal(selected.hints.ok, true);
  assert.deepEqual(selected.hints.facts.verification, [command]);
  assert.deepEqual(selected.hints.facts.files, ['src/marker.ts']);
  assert.deepEqual(selected.hints.facts.anchors, ['src/marker.ts']);
  assert.equal(selected.hints.facts.fileLimit, 1);
  assert.deepEqual(selected.hints.facts.baseline, ['无。']);
  assert.equal(selected.spec.fingerprint, capsuleFingerprint(spec));
  await assert.rejects(readFile(ran, 'utf8'));
  assertBlocked(await observe(draft.c, draft.base, false), null, /没有前置已经通过/);
  await writeTree(draft.c.repo, { 'docs/tasks/TASK-004.md': spec.replace('src/marker.ts', 'src/missing.ts') });
  assertDraftHint(await observe(draft.c, draft.base, true), 'TASK-004', /起点里没有锚点 src\/missing\.ts/);
});

test('台账把草稿写成 READY 不能取得资格；允许草稿时先报告状态不一致', async t => {
  const { c, base } = await commitAnchor(t);
  await writeTree(c.repo, {
    'docs/TASK_LIST.md': taskList([
      { id: 'TASK-001', status: 'READY', priority: 'P0' },
      { id: 'TASK-002', status: 'READY', priority: 'P1', attempt: 'attempt-01' },
    ]),
    'docs/tasks/TASK-001.md': specText('TASK-001', { status: 'DRAFT', priority: 'P0' }),
    'docs/tasks/TASK-002.md': specText('TASK-002', { priority: 'P1' }),
    'docs/execution/TASK-002/attempt-01.md': capsule('TASK-002', { priority: 'P1' }),
  });
  const ready = await observe(c, base, false);
  assert.equal(ready.outcome, 'selected');
  if (ready.outcome === 'selected') assert.equal(ready.taskId, 'TASK-002');
  assertBlocked(await observe(c, base, true), 'TASK-001', /不一致/);
});

test('无归属审查清空可派发名单时拒绝选中；当前轮审查不改选下一项', async t => {
  const { c, base } = await commitAnchor(t);
  const current = capsule('TASK-002', { attempt: '02', priority: 'P0' });
  await writeTree(c.repo, {
    'docs/TASK_LIST.md': taskList([{ id: 'TASK-002', status: 'READY', priority: 'P0', attempt: 'attempt-02' }]),
    'docs/tasks/TASK-002.md': specText('TASK-002', { priority: 'P0', attempt: '02' }),
    'docs/execution/TASK-002/attempt-01.md': capsule('TASK-002', { priority: 'P0' }),
    'docs/execution/TASK-002/attempt-02.md': current,
    'docs/reviews/TASK-002/attempt-01.md': ['# 旧审查', '', '- handoff_contract: `1`', '- task_id: `TASK-002`', '- attempt: `01`',
      '- verdict: `PASSED`', '- capsule: `docs/execution/TASK-002/attempt-01.md`', ''].join('\n'),
    'docs/reviews/TASK-009/attempt-01.md': '# 无关旧审查\n\n- handoff_contract: `9`\n',
  });
  const report = await readHandoffReport(c.repo);
  assert.deepEqual(report.dispatchable, []);
  assertBlocked(await observe(c, base, false), null, /handoff_contract 必须是 1/);

  const blocked = await commitAnchor(t);
  await writeTree(blocked.c.repo, {
    'docs/TASK_LIST.md': taskList([
      { id: 'TASK-001', status: 'READY', priority: 'P0', attempt: 'attempt-01' },
      { id: 'TASK-002', status: 'READY', priority: 'P1', attempt: 'attempt-01' },
    ]),
    'docs/tasks/TASK-001.md': specText('TASK-001', { priority: 'P0' }),
    'docs/tasks/TASK-002.md': specText('TASK-002', { priority: 'P1' }),
    'docs/execution/TASK-001/attempt-01.md': capsule('TASK-001', { priority: 'P0' }),
    'docs/execution/TASK-002/attempt-01.md': capsule('TASK-002', { priority: 'P1' }),
    'docs/reviews/TASK-001/attempt-01.md': ['# 当前审查', '', '- handoff_contract: `1`', '- task_id: `TASK-001`', '- attempt: `01`',
      '- verdict: `CHANGES_REQUESTED`', '- next_action: `correction`', '- capsule: `docs/execution/TASK-001/attempt-01.md`',
      '- next_capsule: `docs/execution/TASK-001/attempt-02.md`', ''].join('\n'),
  });
  assertBlocked(await observe(blocked.c, blocked.base, false), 'TASK-001', /下一轮/);
});

test('写明归属的审查只挡住自己的任务，已收口的旧轮次不取消当前胶囊', async t => {
  const other = await commitAnchor(t);
  const chosen = capsule('TASK-002', { priority: 'P0' });
  await writeTree(other.c.repo, {
    'docs/TASK_LIST.md': taskList([{ id: 'TASK-002', status: 'READY', priority: 'P0', attempt: 'attempt-01' }]),
    'docs/tasks/TASK-002.md': specText('TASK-002', { priority: 'P0' }),
    'docs/execution/TASK-002/attempt-01.md': chosen,
    'docs/reviews/TASK-009/attempt-01.md': ['# 别的任务', '', '- handoff_contract: `1`', '- task_id: `TASK-009`', '- attempt: `01`',
      '- verdict: `PASSED`', '- capsule: `docs/execution/TASK-009/attempt-01.md`', ''].join('\n'),
  });
  assert.deepEqual((await readHandoffReport(other.c.repo)).dispatchable, ['TASK-002']);
  const selected = await observe(other.c, other.base, false);
  assert.equal(selected.outcome, 'selected');
  if (selected.outcome === 'selected' && selected.kind === 'ready') assert.equal(selected.capsule.fingerprint, capsuleFingerprint(chosen));

  const stale = await commitAnchor(t);
  await writeTree(stale.c.repo, {
    'docs/TASK_LIST.md': taskList([{ id: 'TASK-002', status: 'READY', priority: 'P0', attempt: 'attempt-02' }]),
    'docs/tasks/TASK-002.md': specText('TASK-002', { priority: 'P0', attempt: '02' }),
    'docs/execution/TASK-002/attempt-01.md': capsule('TASK-002', { priority: 'P0' }),
    'docs/execution/TASK-002/attempt-02.md': capsule('TASK-002', { attempt: '02', priority: 'P0' }),
    'docs/reviews/TASK-002/attempt-01.md': ['# 旧审查', '', '- handoff_contract: `1`', '- task_id: `TASK-002`', '- attempt: `01`',
      '- verdict: `PASSED`', '- capsule: `docs/execution/TASK-002/attempt-01.md`', ''].join('\n'),
  });
  assert.deepEqual((await readHandoffReport(stale.c.repo)).dispatchable, []);
  assertBlocked(await observe(stale.c, stale.base, false), 'TASK-002', /审查已经通过/);

  const closed = await commitAnchor(t);
  const next = capsule('TASK-002', { attempt: '02', priority: 'P0' });
  await writeTree(closed.c.repo, {
    'docs/TASK_LIST.md': taskList([{ id: 'TASK-002', status: 'READY', priority: 'P0', attempt: 'attempt-02' }]),
    'docs/tasks/TASK-002.md': specText('TASK-002', { priority: 'P0', attempt: '02' }),
    'docs/execution/TASK-002/attempt-01.md': capsule('TASK-002', { priority: 'P0', state: 'CLOSED' }),
    'docs/execution/TASK-002/attempt-02.md': next,
    'docs/reviews/TASK-002/attempt-01.md': ['# 已收口', '', '- handoff_contract: `1`', '- task_id: `TASK-002`', '- attempt: `01`',
      '- verdict: `PASSED`', '- capsule: `docs/execution/TASK-002/attempt-01.md`', ''].join('\n'),
  });
  const kept = await observe(closed.c, closed.base, false);
  assert.equal(kept.outcome, 'selected');
  if (kept.outcome === 'selected' && kept.kind === 'ready') assert.equal(kept.capsule.fingerprint, capsuleFingerprint(next));

  const reviewed = await commitAnchor(t);
  await writeTree(reviewed.c.repo, {
    'docs/TASK_LIST.md': taskList([{ id: 'TASK-001', status: 'READY', priority: 'P0', attempt: 'attempt-01' }]),
    'docs/tasks/TASK-001.md': specText('TASK-001', { priority: 'P0' }),
    'docs/execution/TASK-001/attempt-01.md': capsule('TASK-001', { priority: 'P0' }),
    'docs/execution/TASK-001/attempt-02.md': ['# 下一轮', '', '- revision_reason: `changes_requested`', ''].join('\n'),
    'docs/reviews/TASK-001/attempt-01.md': ['# 当前审查', '', '- handoff_contract: `1`', '- task_id: `TASK-001`', '- attempt: `01`',
      '- verdict: `CHANGES_REQUESTED`', '- next_action: `correction`', '- capsule: `docs/execution/TASK-001/attempt-01.md`',
      '- next_capsule: `docs/execution/TASK-001/attempt-02.md`', ''].join('\n'),
  });
  assert.deepEqual((await readHandoffReport(reviewed.c.repo)).dispatchable, ['TASK-001']);
  assertBlocked(await observe(reviewed.c, reviewed.base, false), 'TASK-001', /已经有审查记录/);
});

test('拒绝草稿的结构错误，中文边界问题作为提示', async t => {
  const bare = await commitAnchor(t);
  await writeTree(bare.c.repo, {
    'docs/TASK_LIST.md': taskList([{ id: 'TASK-005', status: 'DRAFT', priority: 'P1' }]),
    'docs/tasks/TASK-005.md': specText('TASK-005', { status: 'DRAFT', priority: 'P1', contract: false, contractSections: true }),
  });
  assertBlocked(await observe(bare.c, bare.base, true), 'TASK-005', /handoff_contract/);

  const section = await commitAnchor(t);
  await writeTree(section.c.repo, {
    'docs/TASK_LIST.md': taskList([{ id: 'TASK-006', status: 'DRAFT', priority: 'P1' }]),
    'docs/tasks/TASK-006.md': specText('TASK-006', { status: 'DRAFT', priority: 'P1', contractSections: true, omit: ['非目标'] }),
  });
  assertBlocked(await observe(section.c, section.base, true), 'TASK-006', /缺少章节/);

  const unquoted = await commitAnchor(t);
  await writeTree(unquoted.c.repo, {
    'docs/TASK_LIST.md': taskList([{ id: 'TASK-007', status: 'DRAFT', priority: 'P1' }]),
    'docs/tasks/TASK-007.md': specText('TASK-007', { status: 'DRAFT', priority: 'P1', contractSections: true, sections: { '执行边界': '- 可修改：`src/marker.ts`、../secret.ts\n- 修改文件上限：2' } }),
  });
  assertDraftHint(await observe(unquoted.c, unquoted.base, true), 'TASK-007', /未引用/);

  const fractional = await commitAnchor(t);
  await writeTree(fractional.c.repo, {
    'docs/TASK_LIST.md': taskList([{ id: 'TASK-008', status: 'DRAFT', priority: 'P1' }]),
    'docs/tasks/TASK-008.md': specText('TASK-008', { status: 'DRAFT', priority: 'P1', contractSections: true, sections: { '执行边界': '- 可修改：`src/marker.ts`\n- 修改文件上限：10.5' } }),
  });
  assertDraftHint(await observe(fractional.c, fractional.base, true), 'TASK-008', /修改文件上限/);
});

test('重复编号、未就绪拆分和截断都停在原因上', async t => {
  const duplicated = await commitAnchor(t);
  await writeTree(duplicated.c.repo, {
    'docs/TASK_LIST.md': taskList([
      { id: 'TASK-001', status: 'READY', priority: 'P0', attempt: 'attempt-01' },
      { id: 'TASK-001', status: 'READY', priority: 'P1', attempt: 'attempt-01' },
    ]),
    'docs/tasks/TASK-001.md': specText('TASK-001', { priority: 'P0' }),
    'docs/execution/TASK-001/attempt-01.md': capsule('TASK-001', { priority: 'P0' }),
  });
  assertBlocked(await observe(duplicated.c, duplicated.base, false), 'TASK-001', /重复/);

  const split = await commitAnchor(t);
  const parentCapsule = capsule('TASK-001', { priority: 'P0' });
  const fingerprint = capsuleFingerprint(parentCapsule);
  const relation = { schema: 1, parent: 'TASK-001', attempt: '01', capsule: fingerprint, join: 'independent-review', children: [{ taskId: 'TASK-002', node: 'child', dependsOn: [] }] };
  await writeTree(split.c.repo, {
    'docs/TASK_LIST.md': taskList([
      { id: 'TASK-003', status: 'READY', priority: 'P1', attempt: 'attempt-01' },
      { id: 'TASK-001', status: 'READY', priority: 'P0', attempt: 'attempt-01' },
      { id: 'TASK-002', status: 'READY', priority: 'P2', attempt: 'attempt-01' },
    ]),
    'docs/tasks/TASK-001.md': specText('TASK-001', { priority: 'P0', header: `- split_relation: \`${JSON.stringify(relation)}\`` }),
    'docs/tasks/TASK-002.md': specText('TASK-002', { priority: 'P2', header: `- parent_task: \`TASK-001\`\n- parent_capsule: \`${fingerprint}\`` }),
    'docs/tasks/TASK-003.md': specText('TASK-003', { priority: 'P1' }),
    'docs/execution/TASK-001/attempt-01.md': parentCapsule,
    'docs/execution/TASK-002/attempt-01.md': capsule('TASK-002', { priority: 'P2' }),
    'docs/execution/TASK-003/attempt-01.md': capsule('TASK-003', { priority: 'P1' }),
  });
  assertBlocked(await observe(split.c, split.base, false), 'TASK-001', /拆分关系尚未就绪/);

  const truncated = await commitAnchor(t);
  await writeTree(truncated.c.repo, {
    'docs/TASK_LIST.md': taskList([
      { id: 'TASK-001', status: 'READY', priority: 'P1', attempt: 'attempt-01' },
      { id: 'TASK-002', status: 'READY', priority: 'P0', attempt: 'attempt-01' },
    ]),
    'docs/tasks/TASK-001.md': 'x'.repeat(MAX_SPEC_BYTES + 1),
    'docs/tasks/TASK-002.md': specText('TASK-002', { priority: 'P0' }),
    'docs/execution/TASK-002/attempt-01.md': capsule('TASK-002', { priority: 'P0' }),
  });
  const result = await observe(truncated.c, truncated.base, false);
  assert.equal(result.outcome, 'blocked');
  if (result.outcome === 'blocked') assert.match(result.reason, /截断/);
});

test('起点必须是完整提交，锚点必须是该提交里的普通文件', async t => {
  const c = await context(t);
  await writeTree(c.repo, { 'src/marker.ts': 'only-worktree\n' });
  await writeTree(c.repo, {
    'docs/TASK_LIST.md': taskList([{ id: 'TASK-001', status: 'READY', priority: 'P0', attempt: 'attempt-01' }]),
    'docs/tasks/TASK-001.md': specText('TASK-001', { priority: 'P0' }),
    'docs/execution/TASK-001/attempt-01.md': capsule('TASK-001', { priority: 'P0' }),
  });
  assertBlocked(await observe(c, c.base, false), 'TASK-001', /工作区里的同名文件不算/);

  await c.git(['add', '--', 'src/marker.ts']);
  await c.git(['commit', '-m', 'anchor']);
  const base = await c.git(['rev-parse', 'HEAD']);
  await mkdir(join(c.repo, 'dir.ts'));
  await writeFile(join(c.repo, 'dir.ts', 'inside.txt'), 'x\n');
  await c.git(['add', '--', 'dir.ts']);
  if (process.platform !== 'win32') {
    await symlink('src/marker.ts', join(c.repo, 'link.ts'));
    await c.git(['add', '--', 'link.ts']);
  }
  await c.git(['commit', '-m', 'shapes']);
  const shaped = await c.git(['rev-parse', 'HEAD']);
  const tree = await c.git(['rev-parse', `${shaped}^{tree}`]);
  const plan = (anchor: string) => writeTree(c.repo, {
    'docs/execution/TASK-001/attempt-01.md': capsule('TASK-001', { priority: 'P0', anchor }),
  });

  await plan('src/marker.ts');
  assertBlocked(await observe(c, 'main', false), 'TASK-001', /完整提交/);
  assertBlocked(await observe(c, tree, false), 'TASK-001', /完整提交/);
  assertBlocked(await observe(c, shaped.slice(0, 12), false), 'TASK-001', /完整提交/);
  const selected = await observe(c, shaped, false);
  assert.equal(selected.outcome, 'selected');
  if (selected.outcome === 'selected' && selected.kind === 'ready') assert.deepEqual(selected.capsule.anchors, ['src/marker.ts']);

  await plan('dir.ts');
  assertBlocked(await observe(c, shaped, false), 'TASK-001', /目录/);
  if (process.platform !== 'win32') {
    await plan('link.ts');
    assertBlocked(await observe(c, shaped, false), 'TASK-001', /符号链接/);
  }
  assert.equal(await c.git(['rev-parse', 'HEAD']), shaped);
  assert.equal(base.length, 40);
});

test('带否定或描述的修改上限不改变草稿只读候选资格', async t => {
  const cases = [
    ['TASK-010', '- 不采纳修改文件上限：2'],
    ['TASK-011', '见说明修改文件上限：2'],
  ] as const;
  for (const [id, line] of cases) {
    const { c, base } = await commitAnchor(t);
    await writeTree(c.repo, {
      'docs/TASK_LIST.md': taskList([{ id, status: 'DRAFT', priority: 'P1' }]),
      [`docs/tasks/${id}.md`]: specText(id, { status: 'DRAFT', priority: 'P1', contractSections: true, sections: { '执行边界': `- 可修改：\`src/marker.ts\`\n${line}` } }),
    });
    const selected = await observe(c, base, true);
    assert.equal(selected.outcome, 'selected');
    assert.equal(selected.kind, 'draft');
    assert.equal(selected.taskId, id);
  }
});

test('草稿难度无法识别时拒绝，另一任务的局部审查仍不挡完整草稿', async t => {
  const unknown = await commitAnchor(t);
  await writeTree(unknown.c.repo, {
    'docs/TASK_LIST.md': taskList([{ id: 'TASK-012', status: 'DRAFT', priority: 'P1', difficulty: 'Unknown' }]),
    'docs/tasks/TASK-012.md': specText('TASK-012', { status: 'DRAFT', priority: 'P1', difficulty: 'Unknown', contractSections: true }),
  });
  assertBlocked(await observe(unknown.c, unknown.base, true), 'TASK-012', /难度无法识别/);

  const other = await commitAnchor(t);
  const spec = specText('TASK-013', { status: 'DRAFT', priority: 'P1', contractSections: true });
  await writeTree(other.c.repo, {
    'docs/TASK_LIST.md': taskList([{ id: 'TASK-013', status: 'DRAFT', priority: 'P1' }]),
    'docs/tasks/TASK-013.md': spec,
    'docs/reviews/TASK-009/attempt-01.md': ['# 别的任务', '', '- handoff_contract: `1`', '- task_id: `TASK-009`', '- attempt: `01`',
      '- verdict: `CHANGES_REQUESTED`', '- next_action: `correction`', '- capsule: `docs/execution/TASK-009/attempt-01.md`',
      '- next_capsule: `docs/execution/TASK-009/attempt-02.md`', ''].join('\n'),
  });
  const report = await readHandoffReport(other.c.repo);
  assert.equal(report.diagnostics.some(item => item.severity === 'error' && item.taskId === 'TASK-009'), true);
  const selected = await observe(other.c, other.base, true);
  assert.equal(selected.outcome, 'selected');
  if (selected.outcome !== 'selected') return;
  assert.equal(selected.kind, 'draft');
  if (selected.kind !== 'draft') return;
  assert.equal(selected.taskId, 'TASK-013');
  assert.equal(selected.hints.ok, true);
  assert.equal(selected.hints.facts.fileLimit, 1);
  assert.equal(selected.spec.fingerprint, capsuleFingerprint(spec));
});

test('缺可选段落或提示失败的草稿仍能核对首轮说明，且不写仓库', async t => {
  const cases = [
    specText('TASK-001', { status: 'DRAFT', priority: 'P1', contractSections: true, omit: ['精确锚点', '执行边界', '执行者验证', '已知基线'] }),
    specText('TASK-001', { status: 'DRAFT', priority: 'P1', contractSections: true, sections: { '精确锚点': '1. `src/missing.ts` — 不在起点。' } }),
  ];
  for (const spec of cases) {
    const { c, base } = await commitAnchor(t);
    const list = taskList([{ id: 'TASK-001', status: 'DRAFT', priority: 'P1' }]);
    const cap = capsule('TASK-001', { allowlist: ALLOW });
    await writeTree(c.repo, { 'docs/TASK_LIST.md': list, 'docs/tasks/TASK-001.md': spec });
    const writes = await keepQuiet(c, async () => {
      const seen = await readNextQueuePlanningCandidate(c.repo, base, true);
      assert.equal(seen.outcome, 'selected');
      assert.equal(seen.kind, 'draft');
      if (seen.outcome === 'selected' && seen.kind === 'draft') {
        assert.equal(seen.hints.ok, false);
        assert.equal(seen.taskId, 'TASK-001');
      }
      return previewInitialCapsuleWrites(c.repo, 'TASK-001', base, capsuleFingerprint(spec), cap);
    });
    assert.deepEqual(writes.map(item => item.rel), [
      'docs/TASK_LIST.md', 'docs/tasks/TASK-001.md', 'docs/execution/TASK-001/attempt-01.md',
    ]);
    assert.equal(writes[0].before, list);
    assert.equal(writes[1].before, spec);
    assert.equal(writes[1].after, spec.replace('- status: `DRAFT`', '- status: `READY`').replace('- current_attempt: `none`', '- current_attempt: `01`'));
    assert.equal(writes[2].before, null);
    assert.equal(writes[2].after, cap);
    const rows = parseTaskList(writes[0].after);
    assert.equal(rows[0]?.status, 'READY');
    assert.equal(rows[0]?.attempt, '01');
    assert.equal(rows[0]?.depsText, 'none');
    assert.equal(await readFile(join(c.repo, 'docs/TASK_LIST.md'), 'utf8'), list);
    assert.equal(await readFile(join(c.repo, 'docs/tasks/TASK-001.md'), 'utf8'), spec);
    await assert.rejects(readFile(join(c.repo, 'docs/execution/TASK-001/attempt-01.md'), 'utf8'));
    const loaded = await loadHandoffFiles(c.repo);
    const projected = { ...loaded, listText: writes[0].after,
      specs: loaded.specs.map(file => file.rel === writes[1].rel ? { ...file, text: writes[1].after } : file),
      capsules: [...loaded.capsules, { rel: writes[2].rel, text: writes[2].after }] };
    assert.deepEqual(assembleHandoff(projected).dispatchable, ['TASK-001']);
    const again = await readNextQueuePlanningCandidate(c.repo, base, true);
    assert.equal(again.outcome, 'selected');
    assert.equal(again.kind, 'draft');
  }
});

test('过期指纹或首选变化时拒绝，且不写仓库', async t => {
  const stale = await commitAnchor(t);
  const spec = specText('TASK-001', { status: 'DRAFT', priority: 'P1', contractSections: true });
  const cap = capsule('TASK-001', { allowlist: ALLOW });
  await writeTree(stale.c.repo, {
    'docs/TASK_LIST.md': taskList([{ id: 'TASK-001', status: 'DRAFT', priority: 'P1' }]),
    'docs/tasks/TASK-001.md': spec,
  });
  await keepQuiet(stale.c, () => assert.rejects(
    () => previewInitialCapsuleWrites(stale.c.repo, 'TASK-001', stale.base, 'f'.repeat(64), cap),
    /指纹已经变化/));

  const moved = await commitAnchor(t);
  const second = specText('TASK-001', { status: 'DRAFT', priority: 'P1', contractSections: true });
  await writeTree(moved.c.repo, {
    'docs/TASK_LIST.md': taskList([
      { id: 'TASK-001', status: 'DRAFT', priority: 'P1' },
      { id: 'TASK-002', status: 'DRAFT', priority: 'P0' },
    ]),
    'docs/tasks/TASK-001.md': second,
    'docs/tasks/TASK-002.md': specText('TASK-002', { status: 'DRAFT', priority: 'P0', contractSections: true }),
  });
  await keepQuiet(moved.c, () => assert.rejects(
    () => previewInitialCapsuleWrites(moved.c.repo, 'TASK-001', moved.base, capsuleFingerprint(second), cap),
    /当前下一项已经是 TASK-002/));
});

test('无效胶囊、白名单或锚点会被拒绝，且不写仓库', async t => {
  const { c, base } = await commitAnchor(t);
  const spec = specText('TASK-001', { status: 'DRAFT', priority: 'P1', contractSections: true });
  await writeTree(c.repo, {
    'docs/TASK_LIST.md': taskList([{ id: 'TASK-001', status: 'DRAFT', priority: 'P1' }]),
    'docs/tasks/TASK-001.md': spec,
  });
  const fingerprint = capsuleFingerprint(spec);
  const reject = (text: string, reason: RegExp) => keepQuiet(c, () => assert.rejects(
    () => previewInitialCapsuleWrites(c.repo, 'TASK-001', base, fingerprint, text), reason));
  await reject(capsule('TASK-001', { attempt: '02', allowlist: ALLOW }), /轮次 01/);
  await reject(capsule('TASK-001', { priority: 'P0', allowlist: ALLOW }), /优先级或难度/);
  await reject(capsule('TASK-001', { allowlist: ALLOW }).replace('## 明确非目标\n\n核对这一项。\n', ''), /缺少章节/);
  await reject(capsule('TASK-001', { allowlist: '- `../secret.ts`\n- max_modified_files: `1`' }), /修改白名单/);
  await writeTree(c.repo, { 'src/later.ts': 'only-worktree\n' });
  await reject(capsule('TASK-001', { anchor: 'src/later.ts', allowlist: ALLOW }), /工作区里的同名文件不算/);
  assert.equal(await readFile(join(c.repo, 'docs/tasks/TASK-001.md'), 'utf8'), spec);
});

async function publicationFixture(t: TestContext) {
  const { c, base } = await commitAnchor(t);
  const previousHome = process.env.XAGENTS_HOME;
  process.env.XAGENTS_HOME = c.home;
  t.after(() => {
    if (previousHome === undefined) delete process.env.XAGENTS_HOME;
    else process.env.XAGENTS_HOME = previousHome;
  });
  const project = 'demo', taskId = 'TASK-001';
  const specRel = `docs/tasks/${taskId}.md`, capRel = `docs/execution/${taskId}/attempt-01.md`;
  const spec = specText(taskId, { status: 'DRAFT', contractSections: true });
  const listRel = 'docs/TASK_LIST.md';
  const list = taskList([{ id: taskId, status: 'DRAFT', priority: 'P1' }]);
  await writeTree(c.repo, { [listRel]: list, [specRel]: spec });
  await addProject(project, c.repo, {});
  const scope = { projects: [project], concurrency: 1, attempts: 2, minutes: 10, writers: ['codex:high'],
    reviewers: ['codex-luna:high'], expires: new Date(Date.now() + 3600000).toISOString(), stopOnError: true };
  const consent = async (allowDraft?: boolean) => {
    const activation = allowDraft === undefined ? {} : { activation: { allowDraft, network: false, projects: [{ project, branch: 'main', base }] } };
    const { records: [{ id, fingerprint }] } = await recordQueueConsent({ request: randomUUID(), scope, ...activation });
    return { id, fingerprint, project };
  };
  const input = { authorization: await consent(true), taskId, specFingerprint: capsuleFingerprint(spec), capsuleText: capsule(taskId, { allowlist: ALLOW }) };
  return { c, base, scope, consent, input, listRel, list, specRel, spec, capRel, journal: join(c.repo, 'docs', '.planning-transaction.json') };
}

test('首轮发布拒绝缺失、旧版、关闭草稿、撤销、到期、换址和起点变化的授权', async t => {
  const { c, base, scope, consent, input, journal } = await publicationFixture(t);
  const revoked = await consent(true);
  await revokeQueueConsent(revoked.id);
  await keepQuiet(c, async () => {
    const reject = (authorization: typeof input.authorization, reason: RegExp) => assert.rejects(publishInitialCapsule({ ...input, authorization }), reason);
    await reject({ ...input.authorization, id: randomUUID() }, /来源已变化/);
    await reject({ ...input.authorization, fingerprint: '0'.repeat(64) }, /来源已变化/);
    await reject(await consent(), /旧队列同意/);
    await reject(await consent(false), /未开放草稿/);
    await reject(revoked, /已撤销/);
    const clock = t.mock.method(Date, 'now', () => Date.parse(scope.expires));
    try { await reject(input.authorization, /已到期/); }
    finally { clock.mock.restore(); }
    await c.git(['update-ref', 'refs/heads/main', c.base]);
    try { await reject(input.authorization, /分支或起点已变化/); }
    finally { await c.git(['update-ref', 'refs/heads/main', base]); }
    const other = await context(t);
    await addProject(input.authorization.project, other.repo, {});
    await reject(input.authorization, /项目地址已变化/);
  });
  await assert.rejects(readFile(journal), { code: 'ENOENT' });
  await assert.rejects(readdir(join(c.home, 'planning-snapshots')), { code: 'ENOENT' });
  assert.deepEqual(await c.jobs(), []);
});

test('首轮发布只写三份规划，重读同一 READY 胶囊和绑定起点的快照', async t => {
  const { c, base, input, listRel, specRel, capRel, journal } = await publicationFixture(t);
  await c.git(['switch', '-c', 'local-work']);
  await writeTree(c.repo, { 'src/marker.ts': '主人正在改的源码\n' });
  await c.git(['add', '--', 'src/marker.ts']);
  await c.git(['commit', '-m', 'other branch']);
  const head = await c.git(['rev-parse', 'HEAD']);
  assert.notEqual(head, base);
  await writeTree(c.repo, { 'src/marker.ts': '主人还没提交的源码\n' });
  const writes = await previewInitialCapsuleWrites(c.repo, input.taskId, base, input.specFingerprint, input.capsuleText);
  const published = await publishInitialCapsule(input);
  assert.deepEqual(published.capsule, await readDispatchCapsule(c.repo, input.taskId));
  assert.deepEqual(published.capsule, { taskId: input.taskId, attempt: '01', rel: capRel, text: input.capsuleText,
    fingerprint: capsuleFingerprint(input.capsuleText), anchors: ['src/marker.ts'] });
  assert.equal((await readPlanningSnapshot({ project: c.repo, base, rel: capRel, ...published.snapshot })).text, input.capsuleText);
  const transaction = JSON.parse(await readFile(journal, 'utf8'));
  assert.equal(transaction.state, 'committed');
  assert.equal(transaction.claim, undefined);
  assert.deepEqual(transaction.writes, writes);
  assert.deepEqual(writes.map(w => w.rel), [listRel, specRel, capRel]);
  for (const w of writes) assert.equal(await readFile(join(c.repo, w.rel), 'utf8'), w.after);
  assert.equal(await readFile(join(c.repo, 'src/marker.ts'), 'utf8'), '主人还没提交的源码\n');
  assert.equal(await c.git(['rev-parse', 'HEAD']), head);
  assert.deepEqual(await c.jobs(), []);
  await keepQuiet(c, async () => assert.deepEqual(await publishInitialCapsule(input), published));
});

test('首轮发布拒绝过期说明、首选变化、已存在首轮和其他待恢复事务', async t => {
  const { c, input, specRel, spec, listRel, list, capRel, journal } = await publicationFixture(t);
  const reject = (reason: RegExp) => keepQuiet(c, () => assert.rejects(publishInitialCapsule(input), reason));
  await writeTree(c.repo, { [specRel]: `${spec}\n主人修改。\n` });
  await reject(/指纹已经变化/);
  const top = { id: 'TASK-002', status: 'DRAFT', priority: 'P0' };
  await writeTree(c.repo, { [specRel]: spec, [listRel]: taskList([{ id: input.taskId, status: 'DRAFT', priority: 'P1' }, top]),
    'docs/tasks/TASK-002.md': specText(top.id, { ...top, contractSections: true }) });
  await reject(/当前下一项已经是 TASK-002/);
  await rm(join(c.repo, 'docs/tasks/TASK-002.md'));
  await writeTree(c.repo, { [listRel]: list, [capRel]: input.capsuleText });
  await reject(/已有执行或审查记录/);
  await assert.rejects(readFile(journal), { code: 'ENOENT' });
  await assert.rejects(commitPlanningFiles(c.repo, 'a'.repeat(64), [{ rel: listRel, before: list, after: `${list}\n` }], async n => {
    if (n === 0) throw new Error('其他事务中断');
  }), /其他事务中断/);
  const pending = await readFile(journal, 'utf8');
  await reject(/事务未完成/);
  assert.equal(await readFile(journal, 'utf8'), pending);
});

test('首轮发布中断时挡住半套规划，冷进程只恢复同一申请并重读快照', async t => {
  const { c, base, consent, input, specRel, spec, listRel, list, capRel, journal } = await publicationFixture(t);
  await assert.rejects(publishInitialCapsule(input, { mode: 'offline_fixture', boundary: async n => {
    if (n !== 1) return;
    for (const dir of [c.home, join(c.repo, 'docs')]) {
      const owner = join(dir, '.lock', 'owner.json');
      assert.equal(matchesHeldLock(owner, await readFile(owner, 'utf8')), true);
    }
    await assert.rejects(readDispatchCapsule(c.repo, input.taskId), /事务未完成/);
    throw new Error('第一份规划写入后中断');
  } }), /第一份规划写入后中断/);
  const pending = JSON.parse(await readFile(journal, 'utf8'));
  assert.equal(pending.state, 'pending');
  assert.notEqual(await readFile(join(c.repo, listRel), 'utf8'), list);
  assert.equal(await readFile(join(c.repo, specRel), 'utf8'), spec);
  await assert.rejects(readFile(join(c.repo, capRel), 'utf8'), { code: 'ENOENT' });
  const snapshotDir = join(c.home, 'planning-snapshots');
  const [snapshotFile, ...otherSnapshots] = await readdir(snapshotDir);
  assert.ok(snapshotFile);
  assert.deepEqual(otherSnapshots, []);
  const snapshotBytes = await readFile(join(snapshotDir, snapshotFile), 'utf8');

  const source = new URL('../src/core/lead-capsule.ts', import.meta.url).href;
  const cold = (request: typeof input) => exec(process.execPath, ['--input-type=module', '-e', `
    import { publishInitialCapsule } from ${JSON.stringify(source)};
    process.stdout.write(JSON.stringify(await publishInitialCapsule(${JSON.stringify(request)})));
  `], c.repo, c.env);
  await keepQuiet(c, async () => {
    for (const different of [{ ...input, capsuleText: `${input.capsuleText}\n` }, { ...input, authorization: await consent(true) }]) {
      const result = await cold(different);
      assert.equal(result.code, 1);
      assert.match(result.stderr, /事务未完成/);
    }
    const changed = `${spec}\n主人在中断后改动。\n`;
    await writeTree(c.repo, { [specRel]: changed });
    try {
      const conflict = await cold(input);
      assert.equal(conflict.code, 1);
      assert.match(conflict.stderr, /事务未完成/);
      assert.equal(await readFile(join(c.repo, specRel), 'utf8'), changed);
    } finally { await writeTree(c.repo, { [specRel]: spec }); }
  });

  const recovered = await cold(input);
  assert.equal(recovered.code, 0, recovered.stderr);
  const proof = JSON.parse(recovered.stdout);
  assert.deepEqual(proof.capsule, await readDispatchCapsule(c.repo, input.taskId));
  assert.equal(proof.capsule.text, input.capsuleText);
  assert.deepEqual(JSON.parse(await readFile(journal, 'utf8')), { ...pending, state: 'committed' });
  assert.equal(`${proof.snapshot.digest}.json`, snapshotFile);
  assert.equal(await readFile(join(snapshotDir, snapshotFile), 'utf8'), snapshotBytes);
  assert.deepEqual(await readdir(snapshotDir), [snapshotFile]);
  assert.equal(await c.git(['rev-parse', 'HEAD']), base);
  assert.equal(await readFile(join(c.repo, 'src/marker.ts'), 'utf8'), 'marker\n');
  assert.deepEqual(await c.jobs(), []);
});
