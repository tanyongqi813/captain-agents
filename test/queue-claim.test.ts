import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { access, mkdir, readFile, readdir, writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { test } from 'node:test';
import type { TestContext } from 'node:test';
import { autopilotDir } from '../src/core/autopilot-paths.ts';
import { writeJson } from '../src/core/fsx.ts';
import {
  commitPlanningFiles, planningRegistryFingerprint, withQueuePlanningLock,
} from '../src/core/planning-transaction.ts';
import type { ProjectClaim } from '../src/core/planning-transaction.ts';
import { addProject } from '../src/core/project.ts';
import {
  archiveQueueProjectClaimLocked, assertQueueProjectClaimLocked, claimQueueProject, readQueueProjectClaim, withQueueProjectClaim,
} from '../src/core/queue-claim.ts';
import type { QueueProjectClaim, QueueProjectClaimRequest, QueueProjectTerminalReceipt } from '../src/core/queue-claim.ts';
import { recordQueueConsent, revokeQueueConsent } from '../src/core/queue-consent.ts';
import { CAPSULE_SECTIONS, TASK_SECTIONS, capsuleFingerprint } from '../src/core/task-plan.ts';
import { context, exec, until } from './helpers.ts';

const primary = 'TASK-001';
const secondary = 'TASK-002';
const project = 'demo';
const listRel = 'docs/TASK_LIST.md';
const capRel = (task: string) => `docs/execution/${task}/attempt-01.md`;
const source = new URL('../src/core/queue-claim.ts', import.meta.url).href;

async function setup(t: TestContext) {
  const c = await context(t);
  const oldHome = process.env.XAGENTS_HOME;
  process.env.XAGENTS_HOME = c.home;
  t.after(() => {
    if (oldHome === undefined) delete process.env.XAGENTS_HOME;
    else process.env.XAGENTS_HOME = oldHome;
  });
  const write = async (rel: string, value: string) => {
    const file = join(c.repo, rel);
    await mkdir(dirname(file), { recursive: true });
    await writeFile(file, value);
  };
  const list = ['# 功能任务清单', '', '| ID | 标题 | 状态 | 优先级 | 难度 | 前置任务 | 当前执行 |', '|---|---|---|---|---|---|---|',
    ...[primary, secondary].map(task => `| [${task}](tasks/${task}.md) | ${task} | READY | P1 | Medium | none | 01 |`), ''].join('\n');
  await write(listRel, list);
  const capsules = new Map<string, string>();
  for (const task of [primary, secondary]) {
    const spec = `docs/tasks/${task}.md`;
    await write(spec, [`# ${task} — 测试`, '', '- handoff_contract: `1`', '- status: `READY`', '- priority: `P1`',
      '- difficulty: `Medium`', '- dependencies: `none`', '- current_attempt: `01`', '',
      ...TASK_SECTIONS.flatMap(name => [`## ${name}`, '', '离线核对。', ''])].join('\n'));
    const capsule = [`# Execution Capsule — ${task} / attempt-01`, '', '- handoff_contract: `1`', '- capsule_schema: `2`',
      '- dispatch_state: `READY`', `- planning_source: \`${spec}\``, `- task_id: \`${task}\``, '- attempt: `01`',
      '- revision_reason: `initial`', '- priority: `P1`', '- difficulty: `Medium`', '- required_planning_lookup: `none`', '',
      ...CAPSULE_SECTIONS.flatMap(name => [`## ${name}`, '', name.startsWith('源码锚点') ? '1. `base.txt` — 起点文件。' : '离线核对。', ''])].join('\n');
    capsules.set(task, capsule);
    await write(capRel(task), capsule);
  }
  const expires = new Date(Date.now() + 3600000).toISOString();
  const consent = async (until = expires) => {
    const { records: [{ id, fingerprint }] } = await recordQueueConsent({ request: randomUUID(),
      scope: { projects: [project], concurrency: 1, attempts: 2, minutes: 10, writers: ['codex:high'],
        reviewers: ['codex-luna:high'], expires: until, stopOnError: true },
      activation: { allowDraft: false, network: false, projects: [{ project, branch: 'main', base: c.base }] },
    });
    return { id, fingerprint, project };
  };
  await addProject(project, c.repo, {});
  const input: QueueProjectClaimRequest = { authorization: await consent(), taskId: primary, attempt: '01',
    capsuleFingerprint: capsuleFingerprint(capsules.get(primary)!), runId: 'queue-run-first' };
  return { c, write, list, capsules, consent, expires, input,
    claimFile: join(c.repo, 'docs', '.queue-project-claim.json'), journal: join(c.repo, 'docs', '.planning-transaction.json') };
}

async function inRegistry<T>(home: string, use: () => Promise<T>): Promise<T> {
  const prior = process.env.XAGENTS_HOME;
  process.env.XAGENTS_HOME = home;
  try { return await use(); }
  finally {
    if (prior === undefined) delete process.env.XAGENTS_HOME;
    else process.env.XAGENTS_HOME = prior;
  }
}

test('两个登记库的进程竞争同一个项目，只有属主能冷恢复', async t => {
  const { c, write, list, journal, input, consent, claimFile, capsules } = await setup(t);
  const secondHome = join(c.temp, 'second-registry');
  const second = await inRegistry(secondHome, async () => {
    await addProject(project, c.repo, {});
    return { ...input, authorization: await consent(), runId: 'queue-run-second' };
  });
  await commitPlanningFiles(c.repo, 'a'.repeat(64), [{ rel: listRel, before: list, after: `${list}\n` }]);
  const committed = await readFile(journal, 'utf8');
  await write('base.txt', '主人还没提交的改动\n');
  const beforeStatus = await c.git(['status', '--porcelain', '--untracked-files=no']);
  const ps = [{ home: c.home, request: input }, { home: secondHome, request: second }];
  const coldClaim = (home: string, request: QueueProjectClaimRequest) => exec(process.execPath, ['--input-type=module', '-e', `
    import { claimQueueProject } from ${JSON.stringify(source)};
    console.log(JSON.stringify(await claimQueueProject(${JSON.stringify(request)})));
  `], c.repo, { ...c.env, XAGENTS_HOME: home });
  const races = await withQueuePlanningLock(c.repo, async () => {
    const children = ps.map(p => coldClaim(p.home, p.request));
    // 两边分别持有本库登记锁，再由父进程交出它们共用的项目锁。
    await until(async () => (await Promise.all(ps.map(p => access(join(p.home, '.lock', 'owner.json')).then(() => true, () => false)))).every(Boolean));
    return { children };
  });
  const results = await Promise.all(races.children);
  assert.deepEqual(results.map(r => r.code).sort(), [0, 1]);
  const winningIndex = results.findIndex(r => r.code === 0);
  const winner = ps[winningIndex], loser = ps[1 - winningIndex];
  assert.match(results[1 - winningIndex].stderr, /项目已有队列领取/);
  const proof: QueueProjectClaim = JSON.parse(results[winningIndex].stdout);
  assert.equal(proof.registry, await inRegistry(winner.home, planningRegistryFingerprint));
  assert.notEqual(proof.registry, await inRegistry(loser.home, planningRegistryFingerprint));
  assert.equal(proof.runId, winner.request.runId);
  assert.equal(proof.authorizationId, winner.request.authorization.id);
  assert.equal(proof.authorizationFingerprint, winner.request.authorization.fingerprint);
  const bytes = await readFile(claimFile, 'utf8');
  const replay = await coldClaim(winner.home, winner.request);
  assert.equal(replay.code, 0, replay.stderr);
  assert.deepEqual(JSON.parse(replay.stdout), proof);
  assert.deepEqual(await readQueueProjectClaim(c.repo), proof);
  const copied = await coldClaim(loser.home, { ...loser.request, runId: winner.request.runId });
  assert.equal(copied.code, 1);
  assert.match(copied.stderr, /项目已有队列领取/);
  await inRegistry(loser.home, () => withQueuePlanningLock(c.repo, async () => {
    await assert.rejects(assertQueueProjectClaimLocked(proof), /登记库归属不符/);
    await assert.rejects(archiveQueueProjectClaimLocked(proof), /登记库归属不符/);
  }));
  assert.equal(await readFile(claimFile, 'utf8'), bytes);
  assert.equal(await readFile(journal, 'utf8'), committed);
  assert.equal(await c.git(['rev-parse', 'HEAD']), c.base);
  assert.equal(await c.git(['status', '--porcelain', '--untracked-files=no']), beforeStatus);
  assert.equal(await readFile(join(c.repo, 'base.txt'), 'utf8'), '主人还没提交的改动\n');
  assert.equal(await readFile(join(c.repo, listRel), 'utf8'), `${list}\n`);
  for (const [task, text] of capsules) assert.equal(await readFile(join(c.repo, capRel(task)), 'utf8'), text);
  for (const { home } of ps) {
    for (const dir of ['autopilots', 'jobs']) await assert.rejects(readdir(join(home, dir)), { code: 'ENOENT' });
  }
});

test('只领取当前首位可派发的 READY 项和同一胶囊', async t => {
  const { c, input, write, capsules, claimFile } = await setup(t);
  await assert.rejects(claimQueueProject({ ...input, taskId: secondary, capsuleFingerprint: capsuleFingerprint(capsules.get(secondary)!) }), /当前首位/);
  await assert.rejects(claimQueueProject({ ...input, attempt: '02' }), /轮次或指纹/);
  const original = capsules.get(primary)!;
  await write(capRel(primary), `${original}\n主人改了胶囊。\n`);
  await assert.rejects(claimQueueProject(input), /轮次或指纹/);
  await write(capRel(primary), original.replace('dispatch_state: `READY`', 'dispatch_state: `CLAIMED`'));
  await assert.rejects(claimQueueProject(input), /当前项目不可领取/);
  await assert.rejects(readFile(claimFile), { code: 'ENOENT' });
  assert.equal(await readQueueProjectClaim(c.repo), null);
  await write(capRel(primary), original);
  const proof = await claimQueueProject(input);
  assert.equal(proof.repo, c.repo);
  assert.equal(proof.project, project);
  assert.equal(proof.branch, 'main');
  assert.equal(proof.base, c.base);
  assert.equal(proof.taskId, primary);
  assert.equal(proof.attempt, input.attempt);
  assert.equal(proof.capsuleFingerprint, input.capsuleFingerprint);
});

test('恢复必须是同一请求，许可每次重读授权且过期不会易主', async t => {
  const { c, input, consent, expires, claimFile } = await setup(t);
  const clock = t.mock.method(Date, 'now', () => Date.parse(expires));
  try { await assert.rejects(claimQueueProject(input), /已到期/); }
  finally { clock.mock.restore(); }
  await assert.rejects(readFile(claimFile), { code: 'ENOENT' });
  const proof = await claimQueueProject(input);
  const nextAuthorization = await consent(new Date(Date.parse(expires) + 3600000).toISOString());
  const bytes = await readFile(claimFile, 'utf8');
  assert.deepEqual(await claimQueueProject(input), proof);
  await assert.rejects(claimQueueProject({ ...input, authorization: nextAuthorization }), /证据或持有人不同/);
  await assert.rejects(claimQueueProject({ ...input, capsuleFingerprint: '0'.repeat(64) }), /证据或持有人不同/);
  await assert.rejects(claimQueueProject({ ...input, runId: 'different-run' }), /证据或持有人不同/);
  await assert.rejects(assertQueueProjectClaimLocked(proof), /未持有项目规划锁/);
  await withQueueProjectClaim(proof, async read => {
    assert.equal((await read()).id, proof.authorizationId);
    assert.deepEqual(await assertQueueProjectClaimLocked(proof), proof);
    const now = t.mock.method(Date, 'now', () => Date.parse(expires));
    try { await assert.rejects(read(), /已到期/); }
    finally { now.mock.restore(); }
  });
  const expired = t.mock.method(Date, 'now', () => Date.parse(expires));
  try {
    await assert.rejects(claimQueueProject(input), /已到期/);
    await assert.rejects(claimQueueProject({ ...input, authorization: nextAuthorization }), /证据或持有人不同/);
  } finally { expired.mock.restore(); }
  await revokeQueueConsent(input.authorization.id);
  await assert.rejects(claimQueueProject(input), /已撤销/);
  await assert.rejects(withQueueProjectClaim(proof, async () => assert.fail('授权撤销后不能进入回调')), /已撤销/);
  await assert.rejects(claimQueueProject({ ...input, authorization: nextAuthorization }), /证据或持有人不同/);
  assert.deepEqual(await readQueueProjectClaim(c.repo), proof);
  assert.equal(await readFile(claimFile, 'utf8'), bytes);
});

test('坏项目记录拒绝领取和冷读并保留现场', async t => {
  const { c, input, claimFile } = await setup(t);
  const proof = await claimQueueProject(input);
  for (const bytes of ['{', JSON.stringify({ ...proof, runId: 'another-run' }), JSON.stringify({ ...proof, extra: true })]) {
    await writeFile(claimFile, bytes);
    await assert.rejects(readQueueProjectClaim(c.repo), /完整 JSON|记录无效/);
    await assert.rejects(claimQueueProject(input), /完整 JSON|记录无效/);
    assert.equal(await readFile(claimFile, 'utf8'), bytes);
  }
});

test('未完成的事务挡住新领取并保留旧记录', async t => {
  const { c, list, input, journal, claimFile } = await setup(t);
  await assert.rejects(commitPlanningFiles(c.repo, 'b'.repeat(64), [{ rel: listRel, before: list, after: `${list}\n` }], async n => {
    if (n === 0) throw new Error('夹具中断事务');
  }), /夹具中断事务/);
  const before = await readFile(journal, 'utf8');
  await assert.rejects(claimQueueProject(input), /规划事务未完成/);
  assert.equal(await readFile(journal, 'utf8'), before);
  assert.equal(await readFile(join(c.repo, listRel), 'utf8'), list);
  await assert.rejects(readFile(claimFile), { code: 'ENOENT' });
});

test('到期的轮次领取仍挡住新领取，保留旧记录', async t => {
  const { c, input, list, journal, claimFile } = await setup(t);
  const rel = capRel(primary), text = await readFile(join(c.repo, rel), 'utf8');
  const old: ProjectClaim = { schema: 1, repo: c.repo, registry: await planningRegistryFingerprint(), run: 'old-run',
    created: new Date().toISOString(), review: 'old-review', origin: 'a'.repeat(64), taskId: primary,
    attempt: '01', capsule: capsuleFingerprint(text) };
  await commitPlanningFiles(c.repo, 'c'.repeat(64), [{ rel, before: text, after: text }], undefined, undefined, old);
  const bytes = await readFile(journal, 'utf8');
  const now = t.mock.method(Date, 'now', () => JSON.parse(bytes).lease.until + 1);
  try { await assert.rejects(claimQueueProject(input), /规划事务未完成/); }
  finally { now.mock.restore(); }
  assert.equal(await readFile(journal, 'utf8'), bytes);
  assert.equal(await readFile(join(c.repo, listRel), 'utf8'), list);
  assert.equal(await readFile(join(c.repo, rel), 'utf8'), text);
  await assert.rejects(readFile(claimFile), { code: 'ENOENT' });
});

test('只有同库持有人凭登记库里的同一终态回执才能归档', async t => {
  const { c, input, claimFile, consent } = await setup(t);
  const proof = await claimQueueProject(input);
  const bytes = await readFile(claimFile, 'utf8');
  const dir = autopilotDir(input.runId);
  const receiptFile = join(dir, 'queue-project-terminal.json');
  const archive = () => withQueuePlanningLock(c.repo, () => archiveQueueProjectClaimLocked(proof));
  await assert.rejects(archive(), { code: 'ENOENT' });
  await mkdir(dir, { recursive: true });
  const receipt: QueueProjectTerminalReceipt = { schema: 1, claimDigest: proof.digest,
    runEndedAt: new Date().toISOString(), planningClosure: 'b'.repeat(64) };
  await writeJson(receiptFile, { ...receipt, claimDigest: '0'.repeat(64) });
  await assert.rejects(archive(), /缺少匹配/);
  assert.equal(await readFile(claimFile, 'utf8'), bytes);
  // 模拟后续层在可信登记库中留下的回执，无需创建或启动真实 run。
  await writeJson(receiptFile, receipt);
  await revokeQueueConsent(input.authorization.id);
  await archive();
  assert.equal(await readQueueProjectClaim(c.repo), null);
  const archived = join(c.repo, 'docs', '.queue-project-claims');
  const [name, ...others] = await readdir(archived);
  assert.deepEqual(others, []);
  assert.equal(await readFile(join(archived, name), 'utf8'), bytes);
  const newInput = { ...input, authorization: await consent() };
  await assert.rejects(claimQueueProject(newInput), /已经归档/);
  assert.equal((await claimQueueProject({ ...newInput, runId: 'new-queue-run' })).runId, 'new-queue-run');
});
