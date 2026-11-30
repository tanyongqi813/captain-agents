import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, mkdir, writeFile, readFile, rm, symlink, readdir } from 'node:fs/promises';
import { join, dirname } from 'node:path';
import { tmpdir } from 'node:os';
import { spawnSync } from 'node:child_process';
import { commitPlanningFiles, recoverPlanningTransaction, planningSnapshot, replayPlanningFiles } from '../src/core/planning-transaction.ts';
import { loadHandoffFiles, readTaskPlan, assembleHandoff, CAPSULE_SECTIONS, TASK_SECTIONS, capsuleFingerprint, contractMetadata } from '../src/core/task-plan.ts';
import { compileLeadChildTasks, publishLeadCorrection, publishLeadSplit } from '../src/core/lead-capsule.ts';
import { LEAD_REVIEW_OPEN, LEAD_REVIEW_CLOSE } from '../src/core/lead-review.ts';
import type { PlanningWrite } from '../src/core/planning-transaction.ts';

async function repo(t: { after(fn: () => Promise<void>): void }) {
  const root = await mkdtemp(join(tmpdir(), 'planning-transaction-'));
  t.after(() => rm(root, { recursive: true, force: true }));
  await mkdir(join(root, 'docs'));
  return root;
}
const id = 'a'.repeat(64);
const changes: PlanningWrite[] = ['docs/TASK_LIST.md', 'docs/tasks/TASK-040.md',
  'docs/execution/TASK-040/attempt-01.md', 'docs/execution/TASK-040/attempt-02.md',
  'docs/reviews/TASK-040/attempt-01.md'].map((rel, i) => ({ rel, before: i < 3 ? `old-${i}` : null, after: `new-${i}` }));
async function seed(root: string, writes = changes) {
  for (const w of writes) if (w.before !== null) {
    await mkdir(dirname(join(root, w.rel)), { recursive: true }); await writeFile(join(root, w.rel), w.before);
  }
}

test('transaction every persisted boundary: actual child exit, read refusal, cold recovery and replay', async t => {
  for (let cut = 0; cut <= changes.length + 1; cut++) {
    const root = await repo(t); await seed(root);
    const module = new URL('../src/core/planning-transaction.ts', import.meta.url).href;
    const code = `import {commitPlanningFiles} from ${JSON.stringify(module)}; await commitPlanningFiles(${JSON.stringify(root)},${JSON.stringify(id)},${JSON.stringify(changes)},async n=>{if(n===${cut})process.exit(73)});`;
    const child = spawnSync(process.execPath, ['--input-type=module', '-e', code], { timeout: 10000, encoding: 'utf8' });
    assert.equal(child.status, 73, child.stderr);
    if (cut <= changes.length) {
      await assert.rejects(loadHandoffFiles(root), /规划事务/);
      await assert.rejects(readTaskPlan({ name: 'fixture', repo: root }), /规划事务/);
    }
    const cold = spawnSync(process.execPath, ['--input-type=module', '-e', `import {recoverPlanningTransaction} from ${JSON.stringify(module)};await recoverPlanningTransaction(${JSON.stringify(root)});`], { timeout: 10000, encoding: 'utf8' });
    assert.equal(cold.status, 0, cold.stderr);
    for (const w of changes) assert.equal(await readFile(join(root, w.rel), 'utf8'), w.after);
    const before = await readFile(join(root, 'docs/.planning-transaction.json'), 'utf8');
    await commitPlanningFiles(root, id, changes);
    assert.equal(await readFile(join(root, 'docs/.planning-transaction.json'), 'utf8'), before);
    await assert.rejects(commitPlanningFiles(root, id, changes.map((w, i) => i ? w : { ...w, after: 'different' })), /规划事务/);
    assert.equal((await loadHandoffFiles(root)).listText, 'new-0');
  }
});

test('transaction rejects CAS/manual conflict before overwrite and preserves pending evidence', async t => {
  const root = await repo(t); await seed(root);
  await assert.rejects(commitPlanningFiles(root, id, changes, async n => { if (n === 1) throw Error('fixture interruption'); }), /interruption/);
  await writeFile(join(root, changes[1].rel), 'owner edit');
  const evidence = await readFile(join(root, 'docs/.planning-transaction.json'), 'utf8');
  await assert.rejects(recoverPlanningTransaction(root), /规划事务/);
  assert.equal(await readFile(join(root, changes[1].rel), 'utf8'), 'owner edit');
  assert.equal(await readFile(join(root, 'docs/.planning-transaction.json'), 'utf8'), evidence);
  await assert.rejects(loadHandoffFiles(root), /规划事务/);
});

test('transaction read version barrier rejects commit during snapshot and invalid paths', async t => {
  const root = await repo(t); await seed(root);
  await assert.rejects(planningSnapshot(root, async () => { await commitPlanningFiles(root, id, changes); return 'mixed'; }), /规划事务/);
  await assert.rejects(commitPlanningFiles(root, 'b'.repeat(64), [{ rel: '../outside', before: null, after: 'bad' }]), /规划事务/);
});

test('transaction final CAS refuses changes to an earlier written artifact before commit', async t => {
  const root = await repo(t); await seed(root);
  await assert.rejects(commitPlanningFiles(root, id, changes, async n => {
    if (n === changes.length) await writeFile(join(root, changes[0].rel), 'owner changed completed file');
  }), /规划事务/);
  assert.equal(await readFile(join(root, changes[0].rel), 'utf8'), 'owner changed completed file');
  await assert.rejects(loadHandoffFiles(root), /规划事务/);
});

async function publicationFixture(t: { after(fn: () => Promise<void>): void }) {
  const root = await repo(t);
  const bodies: Record<string, string> = {
    '本轮唯一目标': '修复边界', '本轮验收切片': '1. 用例通过', '已确认事实（禁止重新推导）': '- 保持边界', 'Active findings': '- none',
    '源码锚点（最多 5 个）': '1. `src/core/lead-capsule.ts` — 编译', '修改白名单': '- `src/core/lead-capsule.ts`\n- max_modified_files: `1`',
    '明确非目标': '- 不联网', '定向验证（最多 5 条）': '1. `node --test test/lead-capsule.test.ts`', '禁止验证': '- 不全量',
    '已知基线失败': '- none confirmed', '单次执行预算': '- budget_mode: `prompt_soft`\n- soft_timebox_minutes: `5`\n- soft_call_limit: `8`\n- max_correction_rounds: `1`',
    '停止条件': '- 超范围停止', '精简 Implementation Report（固定格式）': '- outcome: completed / partial / blocked\n- verification: latest_code_covered: yes/no',
  };
  const cap = ['# Execution Capsule — TASK-040 / attempt-01', '- handoff_contract: `1`', '- capsule_schema: `2`', '- dispatch_state: `CLAIMED`',
    '- planning_source: `docs/tasks/TASK-040.md`', '- task_id: `TASK-040`', '- attempt: `01`', '- revision_reason: `initial`',
    '- priority: `P1`', '- difficulty: `High`', '- required_planning_lookup: `none`', ...CAPSULE_SECTIONS.flatMap(s => [`## ${s}`, bodies[s]])].join('\n');
  const spec = ['# TASK-040 — 测试', '- handoff_contract: `1`', '- status: `IN_PROGRESS`', '- priority: `P1`', '- difficulty: `High`',
    '- dependencies: `none`', '- current_attempt: `01`', ...TASK_SECTIONS.flatMap(s => [`## ${s}`, '边界'])].join('\n');
  const list = '| ID | 标题 | 状态 | 优先级 | 难度 | 前置任务 | 当前执行 |\n|---|---|---|---|---|---|---|\n| [TASK-040](tasks/TASK-040.md) | 测试 | IN_PROGRESS | P1 | High | none | attempt-01 |\n';
  await seed(root, [{ rel: changes[0].rel, before: list, after: '' }, { rel: changes[1].rel, before: spec, after: '' }, { rel: changes[2].rel, before: cap, after: '' }]);
  const reply = { schema: 1, action: 'correct', reason: '边界修正', candidate: id, capsule: capsuleFingerprint(cap), change: { goal: '修复边界', acceptance: ['通过'] } };
  return { root, input: { taskId: 'TASK-040', currentAttempt: '01', candidate: id, findingIds: ['F-01'], replyText: `${LEAD_REVIEW_OPEN}\n${JSON.stringify(reply)}\n${LEAD_REVIEW_CLOSE}` } };
}

async function splitFixture(t: { after(fn: () => Promise<void>): void }) {
  const f = await publicationFixture(t), file = join(f.root, 'docs/execution/TASK-040/attempt-01.md');
  const text = (await readFile(file, 'utf8')).replace(/## 修改白名单\n[\s\S]*?(?=\n## )/, '## 修改白名单\n' + Array.from({ length: 8 }, (_, i) => `- \`src/file${i}.ts\``).join('\n') + '\n- max_modified_files: `8`\n');
  await writeFile(file, text);
  const nodes = Array.from({ length: 8 }, (_, i) => ({ id: `n${i}`, title: `子任务${i}`, goal: `修正文件${i}`, acceptance: '通过', deps: [] }));
  const reply = { schema: 1, action: 'split', reason: '离线拆分草稿', candidate: f.input.candidate, capsule: capsuleFingerprint(text), nodes };
  return { ...f, input: { ...f.input, replyText: `${LEAD_REVIEW_OPEN}\n${JSON.stringify(reply)}\n${LEAD_REVIEW_CLOSE}` },
    writes: Object.fromEntries(nodes.map((n, i) => [n.id, [`src/file${i}.ts`]])), source: text };
}

test('split草稿事务：8节点20制品落盘、组禁派和同请求重放，默认无选项零IO拒绝', async t => {
  await assert.rejects(publishLeadSplit('/not-accessed', {} as never, {}), /仅接受显式离线/);
  const f = await splitFixture(t), original = compileLeadChildTasks({ ...f.input, files: await loadHandoffFiles(f.root) }, f.writes);
  const result = await publishLeadSplit(f.root, f.input, f.writes, { mode: 'offline_fixture' });
  const marker = await readFile(join(f.root, 'docs/.planning-transaction.json'), 'utf8');
  assert.equal(JSON.parse(marker).writes.length, 20); assert.equal(JSON.parse(marker).guards, undefined);
  assert.deepEqual(result.proposal.children.map(c => c.taskId), original.children.map(c => c.taskId));
  assert.equal(result.proposal.children.length, 8); assert.deepEqual(await publishLeadSplit(f.root, f.input, { ...f.writes }, { mode: 'offline_fixture' }), result);
  assert.equal(await readFile(join(f.root, 'docs/.planning-transaction.json'), 'utf8'), marker);
  const files = await loadHandoffFiles(f.root), report = assembleHandoff(files);
  assert.deepEqual(report.diagnostics.filter(d => d.severity === 'error'), []); assert.equal(report.splitGroups![0].children.length, 8);
  assert.deepEqual(report.dispatchable, []); assert.deepEqual((await readTaskPlan({ name: 'split', repo: f.root })).ready, []);
  assert.equal(files.specs.length, 9); assert.equal(files.capsules.length, 9); assert.equal(files.reviews.length, 1);
  const closed = await readFile(join(f.root, 'docs/execution/TASK-040/attempt-01.md'), 'utf8');
  assert.equal(contractMetadata(closed).dispatch_state, 'CLOSED');
  assert.equal(result.proposal.parent.capsule, capsuleFingerprint(closed));
  assert.notEqual(capsuleFingerprint(closed), capsuleFingerprint(f.source));
  assert.equal(JSON.parse(marker).writes[0].before, f.source);
  assert.equal(contractMetadata(files.specs.find(s => s.rel === 'docs/tasks/TASK-040.md')!.text).status, 'IN_PROGRESS');
  for (const child of result.proposal.children) {
    assert.equal(contractMetadata(child.spec.text).parent_capsule, capsuleFingerprint(closed));
    assert.ok(child.capsule.text.includes(`来源指纹：${capsuleFingerprint(closed)}`));
    assert.ok(!child.capsule.text.includes(`来源指纹：${capsuleFingerprint(f.source)}`));
    assert.ok(!child.capsule.text.includes('仅未落盘提案'));
  }
  await assert.rejects(publishLeadSplit(f.root, { ...f.input, findingIds: ['F-02'] }, f.writes, { mode: 'offline_fixture' }));
  assert.equal(await readFile(join(f.root, 'docs/.planning-transaction.json'), 'utf8'), marker);
});

test('split草稿事务：关键落盘中断后冷发布接回原8节点且人工冲突不覆盖', async t => {
  const module = new URL('../src/core/lead-capsule.ts', import.meta.url).href;
  for (const cut of [0, 1, 10, 20, 21]) {
    const f = await splitFixture(t), call = `publishLeadSplit(${JSON.stringify(f.root)},${JSON.stringify(f.input)},${JSON.stringify(f.writes)}`;
    const stopped = spawnSync(process.execPath, ['--input-type=module', '-e', `import {publishLeadSplit} from ${JSON.stringify(module)};await ${call},{mode:'offline_fixture',boundary:async n=>{if(n===${cut})process.exit(73)}});`], { timeout: 10000, encoding: 'utf8' });
    assert.equal(stopped.status, 73, stopped.stderr);
    const cold = spawnSync(process.execPath, ['--input-type=module', '-e', `import {publishLeadSplit} from ${JSON.stringify(module)};process.stdout.write(JSON.stringify(await ${call},{mode:'offline_fixture'})));`], { timeout: 10000, encoding: 'utf8' });
    assert.equal(cold.status, 0, cold.stderr); assert.equal(JSON.parse(cold.stdout).proposal.children.length, 8);
    assert.equal((await loadHandoffFiles(f.root)).specs.length, 9);
  }
  const f = await splitFixture(t);
  await assert.rejects(publishLeadSplit(f.root, f.input, f.writes, { mode: 'offline_fixture', boundary: async n => { if (n === 9) throw new Error('fixture stop'); } }), /fixture stop/);
  await writeFile(join(f.root, 'docs/TASK_LIST.md'), 'owner changes');
  await assert.rejects(publishLeadSplit(f.root, f.input, f.writes, { mode: 'offline_fixture' }), /规划事务/);
  assert.equal(await readFile(join(f.root, 'docs/TASK_LIST.md'), 'utf8'), 'owner changes');
});

test('split草稿事务：源CAS变化拒绝恢复且字节/写数超限零写', async t => {
  const f = await splitFixture(t);
  await assert.rejects(publishLeadSplit(f.root, f.input, f.writes, { mode: 'offline_fixture', boundary: async n => { if (n === 0) throw new Error('fixture stop'); } }), /fixture stop/);
  const file = join(f.root, 'docs/execution/TASK-040/attempt-01.md'); await writeFile(file, 'owner source');
  await assert.rejects(publishLeadSplit(f.root, f.input, f.writes, { mode: 'offline_fixture' }), /规划事务/);
  assert.equal(await readFile(file, 'utf8'), 'owner source');
  const root = await repo(t);
  const writes = Array.from({ length: 20 }, (_, i) => ({ rel: `docs/tasks/TASK-${100 + i}.md`, before: null, after: '\n'.repeat(500000) }));
  await assert.rejects(commitPlanningFiles(root, id, writes), /规划事务/);
  await assert.rejects(readFile(join(root, 'docs/.planning-transaction.json')), { code: 'ENOENT' });
  assert.deepEqual(await readdir(join(root, 'docs')), []);
  await assert.rejects(commitPlanningFiles(root, id, Array.from({ length: 21 }, (_, i) => ({ rel: `docs/tasks/TASK-${100 + i}.md`, before: null, after: 'tiny' }))), /规划事务/);
});

test('history top-level A B A returns original result without restoring obsolete artifacts', async t => {
  const { root, input } = await publicationFixture(t);
  const a = await publishLeadCorrection(root, input, { mode: 'offline_fixture' });
  const reply = { schema: 1, action: 'correct', reason: '第二轮修正', candidate: 'b'.repeat(64), capsule: capsuleFingerprint(a.capsules[0].text), change: { goal: '修复第二边界', acceptance: ['通过'] } };
  const next = { ...input, currentAttempt: '02', candidate: reply.candidate, replyText: `${LEAD_REVIEW_OPEN}\n${JSON.stringify(reply)}\n${LEAD_REVIEW_CLOSE}` };
  const b = await publishLeadCorrection(root, next, { mode: 'offline_fixture' });
  assert.equal(b.capsules[0].attempt, '03');
  const marker = join(root, 'docs/.planning-transaction.json'), bytes = await readFile(marker, 'utf8');
  const live = await readFile(join(root, a.capsules[0].rel), 'utf8');
  assert.equal(contractMetadata(live).dispatch_state, 'CLOSED');
  assert.deepEqual(await publishLeadCorrection(root, input, { mode: 'offline_fixture' }), a);
  assert.equal(await readFile(marker, 'utf8'), bytes);
  assert.equal(await readFile(join(root, a.capsules[0].rel), 'utf8'), live);
  assert.equal(contractMetadata((await loadHandoffFiles(root)).specs[0].text).current_attempt, '03');
  const names = await readdir(join(root, 'docs/.planning-history'));
  assert.equal(names.length, 1);
  const receipt = join(root, 'docs/.planning-history', names[0]);
  const old = JSON.parse(await readFile(receipt, 'utf8'));
  await assert.rejects(commitPlanningFiles(root, old.id, [{ ...old.writes[0], after: 'different' }]), /规划事务/);
  old.writes[0].after += ' tampered';
  await writeFile(receipt, JSON.stringify(old));
  await assert.rejects(publishLeadCorrection(root, input, { mode: 'offline_fixture' }), /规划事务/);
  assert.equal(await readFile(marker, 'utf8'), bytes);
});

test('history archive crash recovers in cold caller and other pending blocks old replay', async t => {
  const root = await repo(t), rel = 'docs/TASK_LIST.md';
  await writeFile(join(root, rel), 'zero');
  const a = [{ rel, before: 'zero', after: 'one' }], b = [{ rel, before: 'one', after: 'two' }];
  await commitPlanningFiles(root, id, a);
  const module = new URL('../src/core/planning-transaction.ts', import.meta.url).href;
  const child = spawnSync(process.execPath, ['--input-type=module', '-e', `import {commitPlanningFiles} from ${JSON.stringify(module)};await commitPlanningFiles(${JSON.stringify(root)},${JSON.stringify('b'.repeat(64))},${JSON.stringify(b)},async n=>{if(n===-1)process.exit(73)});`], { timeout: 10000, encoding: 'utf8' });
  assert.equal(child.status, 73, child.stderr);
  assert.equal(await readFile(join(root, rel), 'utf8'), 'one');
  await assert.rejects(commitPlanningFiles(root, 'b'.repeat(64), b, async n => { if (n === 0) throw new Error('fixture stop'); }), /fixture stop/);
  await assert.rejects(replayPlanningFiles(root, id), /规划事务/);
  const cold = spawnSync(process.execPath, ['--input-type=module', '-e', `import {commitPlanningFiles,replayPlanningFiles} from ${JSON.stringify(module)};await commitPlanningFiles(${JSON.stringify(root)},${JSON.stringify('b'.repeat(64))},${JSON.stringify(b)});process.stdout.write(JSON.stringify(await replayPlanningFiles(${JSON.stringify(root)},${JSON.stringify(id)})));`], { timeout: 10000, encoding: 'utf8' });
  assert.equal(cold.status, 0, cold.stderr); assert.deepEqual(JSON.parse(cold.stdout), a);
  assert.equal(await readFile(join(root, rel), 'utf8'), 'two');
});

test('history capacity refuses replacement without eviction and rejects symlink storage', async t => {
  const root = await repo(t), rel = 'docs/TASK_LIST.md';
  await writeFile(join(root, rel), '0');
  for (let i = 1; i <= 65; i++) await commitPlanningFiles(root, i.toString(16).padStart(64, '0'), [{ rel, before: String(i - 1), after: String(i) }]);
  const bytes = await readFile(join(root, 'docs/.planning-transaction.json'), 'utf8');
  await assert.rejects(commitPlanningFiles(root, 'f'.repeat(64), [{ rel, before: '65', after: '66' }]), /规划事务/);
  assert.equal((await readdir(join(root, 'docs/.planning-history'))).length, 64);
  assert.equal(await readFile(join(root, rel), 'utf8'), '65');
  assert.equal(await readFile(join(root, 'docs/.planning-transaction.json'), 'utf8'), bytes);
  assert.equal((await replayPlanningFiles(root, '1'.padStart(64, '0')))![0].after, '1');
  const other = await repo(t), external = await repo(t);
  await symlink(external, join(other, 'docs/.planning-history'), 'dir');
  await assert.rejects(commitPlanningFiles(other, id, [{ rel, before: null, after: 'x' }]), /规划事务/);
});

test('offline publication consumes compiler and stores review, closed predecessor and claimed successor as one transaction', async t => {
  const { root, input } = await publicationFixture(t);
  await publishLeadCorrection(root, input, { mode: 'offline_fixture' });
  const files = await loadHandoffFiles(root);
  assert.equal(contractMetadata(files.capsules.find(c => c.rel.endsWith('01.md'))!.text).dispatch_state, 'CLOSED');
  assert.equal(contractMetadata(files.capsules.find(c => c.rel.endsWith('02.md'))!.text).dispatch_state, 'CLAIMED');
  assert.equal(contractMetadata(files.specs[0].text).current_attempt, '02');
  assert.equal(files.reviews.length, 1);
  assert.match(files.listText!, /IN_PROGRESS.*attempt-02/);
  assert.deepEqual((await readTaskPlan({ name: 'fixture', repo: root })).ready, []);
});

test('publication committed result replays with stable key order and rejects altered request or artifact', async t => {
  const { root, input } = await publicationFixture(t);
  const result = await publishLeadCorrection(root, input, { mode: 'offline_fixture' });
  const marker = join(root, 'docs/.planning-transaction.json'), bytes = await readFile(marker, 'utf8');
  const reversed = { replyText: input.replyText, findingIds: [...input.findingIds], candidate: input.candidate, currentAttempt: input.currentAttempt, taskId: input.taskId };
  assert.deepEqual(await publishLeadCorrection(root, reversed, { mode: 'offline_fixture' }), result);
  assert.equal(await readFile(marker, 'utf8'), bytes);
  for (const changed of [{ candidate: 'b'.repeat(64) }, { replyText: input.replyText + ' changed' }, { findingIds: ['F-02'] }]) {
    await assert.rejects(publishLeadCorrection(root, { ...input, ...changed }, { mode: 'offline_fixture' }));
    assert.equal(await readFile(marker, 'utf8'), bytes);
  }
  await writeFile(join(root, result.capsules[0].rel), 'owner modification');
  await assert.rejects(publishLeadCorrection(root, input, { mode: 'offline_fixture' }), /规划事务/);
  assert.equal(await readFile(join(root, result.capsules[0].rel), 'utf8'), 'owner modification');
});

test('publication cold caller recovers pre-commit interruption or committed result without explicit recover call', async t => {
  const module = new URL('../src/core/lead-capsule.ts', import.meta.url).href;
  for (const cut of [3, 6]) {
    const { root, input } = await publicationFixture(t);
    const call = `publishLeadCorrection(${JSON.stringify(root)},${JSON.stringify(input)}`;
    const stopped = spawnSync(process.execPath, ['--input-type=module', '-e', `import {publishLeadCorrection} from ${JSON.stringify(module)};await ${call},{mode:'offline_fixture',boundary:async n=>{if(n===${cut})process.exit(73)}});`], { timeout: 10000, encoding: 'utf8' });
    assert.equal(stopped.status, 73, stopped.stderr);
    const cold = spawnSync(process.execPath, ['--input-type=module', '-e', `import {publishLeadCorrection} from ${JSON.stringify(module)};process.stdout.write(JSON.stringify(await ${call},{mode:'offline_fixture'})));`], { timeout: 10000, encoding: 'utf8' });
    assert.equal(cold.status, 0, cold.stderr);
    const found = JSON.parse(cold.stdout);
    assert.equal(found.capsules[0].attempt, '02');
    assert.deepEqual(await publishLeadCorrection(root, input, { mode: 'offline_fixture' }), found);
    const files = await loadHandoffFiles(root);
    assert.equal(files.capsules.length, 2); assert.equal(files.reviews.length, 1);
    assert.equal(contractMetadata(files.specs[0].text).current_attempt, '02');
  }
});

test('多证据guard：冷恢复不改证据、变化及重复/超限/重叠拒绝',async t=>{
  const root=await repo(t), write={rel:'docs/TASK_LIST.md',before:null,after:'complete'};
  const guards=Array.from({length:49},(_,i)=>({rel:`docs/tasks/TASK-${100+i}.md`,text:`child-${i}`}));
  for(const g of guards){await mkdir(dirname(join(root,g.rel)),{recursive:true});await writeFile(join(root,g.rel),g.text);}
  await commitPlanningFiles(root,id,[write],async n=>{if(n===1)throw new Error('fixture checkpoint');},guards).catch(e=>assert.match(e.message,/fixture checkpoint/));
  await replayPlanningFiles(root,id);assert.equal(await readFile(join(root,write.rel),'utf8'),'complete');
  for(const g of guards)assert.equal(await readFile(join(root,g.rel),'utf8'),g.text);
  const bytes=await readFile(join(root,'docs/.planning-transaction.json'),'utf8');await replayPlanningFiles(root,id);assert.equal(await readFile(join(root,'docs/.planning-transaction.json'),'utf8'),bytes);
  await writeFile(join(root,guards[31].rel),'changed');await assert.rejects(replayPlanningFiles(root,id),/规划事务/);
  const other=await repo(t);
  for(const bad of [[guards[0],guards[0]],Array.from({length:65},(_,i)=>({rel:`docs/tasks/TASK-${i}.md`,text:'x'})),[{rel:write.rel,text:'x'}],[{rel:'../escape',text:'x'}]]){
    await assert.rejects(commitPlanningFiles(other,'b'.repeat(64),[write],undefined,bad),/规划事务/);
  }
  await assert.rejects(readFile(join(other,'docs/.planning-transaction.json')),/ENOENT/);
});
