import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { test } from 'node:test';
import type { TestContext } from 'node:test';
import { aiAttempts, listAutopilots, readAutopilot } from '../src/core/autopilot.ts';
import { startByDispatch, stepAutopilot } from '../src/core/autopilot-engine.ts';
import { listJobs } from '../src/core/job.ts';
import { ensureHome } from '../src/core/paths.ts';
import { addProject } from '../src/core/project.ts';
import { readQueueProjectClaim } from '../src/core/queue-claim.ts';
import { pauseQueueConsent, recordQueueConsent } from '../src/core/queue-consent.ts';
import { acceptedFor, queueJobStillRunning, scanQueue } from '../src/core/queue-runtime.ts';
import { readQueueCapsuleBinding } from '../src/core/queue-planner.ts';
import { CAPSULE_SECTIONS, contractMetadata, TASK_SECTIONS } from '../src/core/task-plan.ts';
import { context, until } from './helpers.ts';

const fakeWorker = `import {readFileSync, writeFileSync} from 'node:fs';
const prompt = readFileSync(0, 'utf8');
let report = '完成替身修改';
if (prompt.includes('<<<XAGENTS-QUEUE-EVIDENCE>>>')) {
  const evidence = JSON.parse(prompt.split('<<<XAGENTS-QUEUE-EVIDENCE>>>')[1].split('<<<XAGENTS-QUEUE-EVIDENCE-END>>>')[0]);
  report = '<<<XAGENTS-QUEUE-PLAN>>>\\n' + JSON.stringify({schema:1, request:evidence.request, ...proposal}) + '\\n<<<XAGENTS-QUEUE-PLAN-END>>>';
} else if (prompt.includes('<<<XAGENTS-LEAD-EVIDENCE>>>')) {
  const evidence = JSON.parse(prompt.split('<<<XAGENTS-LEAD-EVIDENCE>>>')[1].split('<<<XAGENTS-LEAD-EVIDENCE-END>>>')[0]);
  report = '<<<XAGENTS-LEAD-REVIEW>>>\\n' + JSON.stringify({schema:1, ...(correction && evidence.attempt === '01' ? { action:'correct', change:{goal:'修正现有改动', acceptance:['确认原文件']} } : {action:'accept'}), reason:'替身已核对', ...evidence.binding}) + '\\n<<<XAGENTS-LEAD-END>>>';
} else if (prompt.includes('TASK-002')) {
  if (readFileSync('base.txt','utf8') !== 'accepted one\\n') throw Error('missing accepted patch');
  writeFileSync('part.txt', 'accepted two\\n');
} else {
  if (writerFailure) process.exit(19);
  writeFileSync('base.txt', 'accepted one\\n');
}
writeFileSync(process.argv[process.argv.indexOf('-o')+1], report);
console.log(JSON.stringify({type:'turn.completed',usage:{input_tokens:10,cached_input_tokens:0,output_tokens:1}}));
`;

const ids = ['TASK-001', 'TASK-002'];
const capsuleRel = (id: string) => `docs/execution/${id}/attempt-01.md`;
const specRel = (id: string) => `docs/tasks/${id}.md`;

function capsule(id: string, writePath: string) {
  const fields = [
    `# Execution Capsule — ${id} / attempt-01`, '', '- handoff_contract: `1`', '- capsule_schema: `2`',
    '- dispatch_state: `READY`', `- planning_source: \`${specRel(id)}\``, `- task_id: \`${id}\``, '- attempt: `01`',
    '- revision_reason: `initial`', '- priority: `P1`', '- difficulty: `Medium`', '- required_planning_lookup: `none`', '',
  ];
  return [...fields, ...CAPSULE_SECTIONS.flatMap(name => {
    let body = '使用临时登记离线核对。';
    if (name.startsWith('源码锚点')) body = '1. `base.txt` — 起点。';
    if (name === '修改白名单') body = `- \`${writePath}\`\n- max_modified_files: \`1\``;
    if (name === 'Active findings') body = 'none';
    return [`## ${name}`, '', body, ''];
  })].join('\n');
}

async function world(t: TestContext, draft?: 'capsule' | 'gap', writerFailure = false, correction = false) {
  const c = await context(t), fake = join(c.temp, 'queue-worker.mjs');
  const proposal = draft === 'gap' ? { kind: 'gap', gap: '缺少本轮验收命令。' } : { kind: 'capsule', capsule: capsule(ids[0], 'base.txt') };
  await writeFile(fake, `const proposal = ${JSON.stringify(proposal)};\nconst writerFailure = ${writerFailure};\nconst correction = ${correction};\n${fakeWorker}`);
  const env = { ...c.env, XAGENTS_FAKE_WORKER: fake };
  const saved = Object.keys(env).map(k => [k, process.env[k]] as const);
  Object.assign(process.env, env);
  await ensureHome();
  t.after(() => { for (const [k, v] of saved) { if (v === undefined) delete process.env[k]; else process.env[k] = v; } });
  const write = async (rel: string, value: string) => {
    await mkdir(dirname(join(c.repo, rel)), { recursive: true });
    await writeFile(join(c.repo, rel), value);
  };
  const read = (rel: string) => readFile(join(c.repo, rel), 'utf8');
  await write('.gitignore', '.worktrees/\n');
  await write('part.txt', 'base\n');
  const dependencies = ['none', 'TASK-001[PASSED]'];
  const states = [draft ? 'DRAFT' : 'READY', 'READY'], attempts = [draft ? 'none' : '01', '01'];
  const list = ['# 功能任务清单', '', '| ID | 标题 | 状态 | 优先级 | 难度 | 前置任务 | 当前执行 |', '|---|---|---|---|---|---|---|',
    ...ids.map((id, i) => `| [${id}](tasks/${id}.md) | 修改 | ${states[i]} | P1 | Medium | ${dependencies[i]} | ${attempts[i]} |`), ''].join('\n');
  await write('docs/TASK_LIST.md', list);
  for (const [i, id] of ids.entries()) {
    await write(specRel(id), [`# ${id} — 修改`, '', '- handoff_contract: `1`', `- status: \`${states[i]}\``, '- priority: `P1`',
      '- difficulty: `Medium`', `- dependencies: \`${dependencies[i]}\``, `- current_attempt: \`${attempts[i]}\``, '',
      ...TASK_SECTIONS.flatMap(name => [`## ${name}`, '', '核对替身修改。', ''])].join('\n'));
    if (states[i] === 'READY') await write(capsuleRel(id), capsule(id, i ? 'part.txt' : 'base.txt'));
  }
  await c.git(['add', '.']);
  await c.git(['commit', '-m', 'queue fixture']);
  const base = await c.git(['rev-parse', 'HEAD']);
  await addProject('demo', c.repo, { worktreeRoot: '.worktrees', verify: ['node -e "process.exit(0)"'] });
  const consent = async (attempts = 10) => (await recordQueueConsent({
    request: randomUUID(),
    scope: { projects: ['demo'], concurrency: 1, attempts, minutes: 10, writers: ['codex:high'], reviewers: ['codex-luna:high'],
      expires: new Date(Date.now() + 3600_000).toISOString(), stopOnError: true },
    activation: { allowDraft: !!draft, network: false, projects: [{ project: 'demo', branch: 'main', base }] },
  })).records[0];
  const launches: string[] = [];
  const scan = () => scanQueue({ launch: async id => { launches.push(id); return true; } });
  return { ...c, base, read, write, consent, scan, launches };
}

async function finish(id: string) {
  for (let step = 0; step < 10; step++) {
    const result = await stepAutopilot(id);
    if (result === 'ended') return readAutopilot(id);
    await until(() => listJobs(false), jobs => jobs.every(job => !['queued', 'running'].includes(job.state)));
  }
  assert.fail('替身运行没有结束');
}

test('桌面授权接真实派发、独立验收和下一项隔离副本', async t => {
  const c = await world(t);
  assert.deepEqual(await c.scan(), []);
  await c.consent();
  const [first] = await c.scan();
  assert.ok(first?.run, first?.detail);
  const claim = await readQueueProjectClaim(c.repo);
  assert.equal(claim?.runId, first.run);
  const completed = await finish(first.run);
  assert.equal(completed.state, 'completed', completed.reason);
  assert.equal((await listJobs(false)).length, 2);
  const [second] = await c.scan();
  assert.ok(second?.run, second?.detail);
  assert.notEqual(second.run, first.run);
  const closed = contractMetadata(await c.read(capsuleRel(ids[0])));
  assert.equal(closed.dispatch_state, 'CLOSED');
  const review = contractMetadata(await c.read(`docs/reviews/${ids[0]}/attempt-01.md`));
  assert.equal(review.verdict, 'PASSED');
  assert.deepEqual(readQueueCapsuleBinding(await c.read(capsuleRel(ids[1]))), {
    base: c.base, acceptedPatches: [review.accepted_patch],
  });
  const next = await finish(second.run);
  assert.equal(next.state, 'completed', next.reason);
  assert.equal(await c.read('part.txt'), 'base\n');
  assert.equal(await c.git(['rev-parse', 'HEAD']), c.base);
  assert.equal((await listAutopilots()).runs.length, 2);
});

test('扫描恢复使用同一运行，暂停后推进器不派任务', async t => {
  const c = await world(t), authorization = await c.consent();
  const [first] = await c.scan(), [again] = await c.scan();
  assert.ok(first?.run, first?.detail);
  assert.equal(again.run, first.run);
  assert.equal((await listAutopilots()).runs.length, 1);
  await pauseQueueConsent(authorization.id);
  assert.deepEqual(await c.scan(), []);
  assert.equal(await stepAutopilot(first.run), 'ended');
  assert.equal((await listJobs(false)).length, 0);
  assert.equal((await readQueueProjectClaim(c.repo))?.runId, first.run);
});

test('写手已派发但推进器丢失回执，按落盘动作令牌认领', async t => {
  const c = await world(t);
  await c.consent();
  const [first] = await c.scan();
  assert.ok(first.run, first.detail);
  let starts = 0;
  assert.equal(await stepAutopilot(first.run, { start: async intent => {
    starts++;
    await startByDispatch(intent);
    throw new Error('替身丢弃派发回执');
  } }), 'acted');
  const saved = await readAutopilot(first.run), jobs = await listJobs(false);
  assert.equal(jobs.length, 1);
  assert.deepEqual(saved.action?.jobs, [jobs[0].id]);
  assert.equal(jobs[0].autopilot?.token, saved.action?.token);
  assert.equal((await finish(first.run)).state, 'completed');
  assert.equal(starts, 1);
  assert.equal((await listJobs(false)).filter(job => job.autopilotRole === 'writer').length, 1);
});

test('原写手确认退出且副本未变，退避后在授权调用数内重试一次', async t => {
  const c = await world(t, undefined, true);
  await c.consent(2);
  const [first] = await c.scan();
  assert.ok(first.run, first.detail);
  await stepAutopilot(first.run);
  await until(() => listJobs(false), jobs => jobs.length === 1 && jobs[0].state === 'failed' && !queueJobStillRunning(jobs[0]));
  assert.equal(await stepAutopilot(first.run), 'acted');
  const pending = await readAutopilot(first.run);
  assert.equal(pending.queue?.retry?.source, pending.attempts.at(-1)?.token, pending.reason);
  const prior = (await listJobs(false))[0];
  assert.equal(await stepAutopilot(first.run, { now: () => Date.parse(prior.ended!) }), 'waiting');
  assert.equal((await listJobs(false)).length, 1);
  assert.equal(await stepAutopilot(first.run, { now: () => Date.parse(prior.ended!) + 5_001 }), 'acted');
  await until(() => listJobs(false), jobs => jobs.length === 2 && jobs.every(job => job.state === 'failed' && !queueJobStillRunning(job)));
  await stepAutopilot(first.run);
  assert.equal(await stepAutopilot(first.run), 'ended');
  assert.equal((await listJobs(false)).length, 2);
});

for (const outcome of ['capsule', 'gap'] as const) test(`草稿只读负责人回包 ${outcome}，冷扫描只认领原任务`, async t => {
  const c = await world(t, outcome);
  await c.consent();
  const first = (await c.scan())[0];
  assert.match(first.detail, /正在准备首轮规划|首轮规划已发布/);
  await until(() => listJobs(false), jobs => jobs.length === 1 && jobs[0].state === 'done');
  const job = (await listJobs(false))[0];
  assert.equal(job.mode, 'read-only');
  assert.equal(job.base, c.base);
  const next = (await c.scan())[0];
  const spec = contractMetadata(await c.read(specRel(ids[0])));
  if (outcome === 'gap') {
    assert.equal(next.detail, '缺少本轮验收命令。');
    assert.equal(spec.status, 'DRAFT');
    assert.equal((await c.scan())[0].detail, next.detail);
    assert.deepEqual(c.launches, []);
  } else {
    assert.equal(spec.status, 'READY', next.detail);
    const [run] = await c.scan();
    assert.ok(run.run, run.detail);
    assert.equal((await readAutopilot(run.run)).queue?.claim.base, c.base);
  }
  assert.equal((await listJobs(false)).length, 1);
});

test('负责人复核：队列修正会话不存在时从已领取的修正胶囊重派', async t => {
  const { findInJobs } = await import('../src/core/autopilot-engine.ts');
  const { publishLeadCorrection } = await import('../src/core/lead-capsule.ts');
  const { setProjectCorrectionPublication } = await import('../src/core/project.ts');
  const c = await world(t, undefined, false, true);
  await setProjectCorrectionPublication('demo', true);
  await c.consent();
  const [status] = await c.scan();
  assert.ok(status.run, status.detail);
  for (let n = 0; n < 14; n++) {
    const result = await stepAutopilot(status.run, {
      start: startByDispatch, find: findInJobs,
      flow: { correction: { publish: (run, input, owner) => publishLeadCorrection(run.repo, input, { mode: 'authorized_project', owner }) } },
    });
    const run = await readAutopilot(status.run);
    if (result === 'ended') {
      assert.equal(run.state, 'completed', run.reason);
      assert.ok(run.attempts.length >= 2);
      assert.equal(await c.git(['rev-parse', 'HEAD']), c.base);
      assert.equal(await c.read('base.txt'), '起点\n');
      assert.equal(await c.read('part.txt'), 'base\n');
      assert.equal(c.launches.length, 1);
      assert.ok(aiAttempts(run) <= 10);
      const writers = (await listJobs(false)).filter(job => job.autopilot?.run === status.run && job.autopilotRole === 'writer');
      assert.equal(new Set(writers.map(job => job.id)).size, writers.length);
      assert.ok(writers.length >= 2 && writers.length <= run.attempts.length);
      assert.equal((await listAutopilots()).runs.filter(item => item.taskId === ids[0]).length, 1);
      return;
    }
    await until(() => listJobs(false), jobs => jobs.every(job => !['queued', 'running'].includes(job.state)));
  }
  assert.fail('队列纠偏没有有界结束');
});

test('已纳入的补丁被授权起点撤回后停线，未观察过的冲突仍按原规则', async t => {
  const c = await world(t);
  await c.consent();
  const [first] = await c.scan();
  assert.ok(first.run, first.detail);
  assert.equal((await finish(first.run)).state, 'completed');
  const [second] = await c.scan();
  assert.ok(second.run, second.detail);
  assert.equal((await finish(second.run)).state, 'completed');
  await c.scan();
  const firstPatch = contractMetadata(await c.read(`docs/reviews/${ids[0]}/attempt-01.md`)).accepted_patch;
  const secondPatch = contractMetadata(await c.read(`docs/reviews/${ids[1]}/attempt-01.md`)).accepted_patch;
  await c.write('base.txt', 'accepted one\n');
  await c.git(['add', 'base.txt']);
  await c.git(['commit', '-m', '纳入第一份验收']);
  const incorporated = await c.git(['rev-parse', 'HEAD']);
  const kept = await acceptedFor(c.repo, incorporated, ids[1], true);
  assert.deepEqual(kept.integrated, [firstPatch]);
  assert.deepEqual(kept.pending, []);
  assert.ok(secondPatch);
  await c.git(['revert', '--no-edit', incorporated]);
  const removed = await c.git(['rev-parse', 'HEAD']);
  const status = await c.git(['status', '--porcelain']);
  await assert.rejects(acceptedFor(c.repo, removed, ids[1], true), /已有验收被撤回，以下未提交的任务需重做：TASK-002。/);
  assert.equal(await c.git(['rev-parse', 'HEAD']), removed);
  assert.equal(await c.git(['status', '--porcelain']), status);

  const other = await world(t);
  await other.consent();
  const [only] = await other.scan();
  assert.ok(only.run, only.detail);
  assert.equal((await finish(only.run)).state, 'completed');
  await other.scan();
  await other.write('base.txt', 'other\n');
  await other.git(['add', 'base.txt']);
  await other.git(['commit', '-m', '未观察过的不同内容']);
  const changed = await other.git(['rev-parse', 'HEAD']);
  await assert.rejects(acceptedFor(other.repo, changed, ids[1], true), (error: Error) => {
    assert.match(error.message, /停止重建/);
    assert.doesNotMatch(error.message, /撤回/);
    return true;
  });
});
