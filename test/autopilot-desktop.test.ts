import { test } from 'node:test';
import type { TestContext } from 'node:test';
import assert from 'node:assert/strict';
import { mkdir, readdir, readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { autopilotActions } from '../app/main/autopilot-bridge.ts';
import type { AutopilotInput } from '../app/shared/ipc.ts';
import { advance, createAutopilot, listAutopilots, updateAutopilot } from '../src/core/autopilot.ts';
import type { AutopilotRun } from '../src/core/autopilot.ts';
import { autopilotView } from '../src/core/autopilot-view.ts';
import { consumeOwnerNotices } from '../src/core/owner-notifications.ts';
import { startAutopilot } from '../src/core/autopilot-engine.ts';
import { context, upgradeAutopilotFixture } from './helpers.ts';
import { ensureHome } from '../src/core/paths.ts';
import { addProject } from '../src/core/project.ts';
import { derive } from '../app/renderer/lib/board.ts';
import { buildView } from '../src/core/view.ts';
import { loadHandoffFiles } from '../src/core/task-plan.ts';
import { compileLeadCapsules } from '../src/core/lead-capsule.ts';
import { LEAD_REVIEW_OPEN, LEAD_REVIEW_CLOSE, parseLeadReview } from '../src/core/lead-review.ts';
import type { LeadReviewAction } from '../src/core/lead-review.ts';

async function recordDecision(run: AutopilotRun, action: LeadReviewAction, reason: string) {
  const origin = run.flow!.lead!.origin, candidate = run.flow!.accepted, number = run.flow!.reviews.length + 1,
    token = 'review-probe-' + number, at = new Date().toISOString();
  const body = { schema: 1, action, reason, candidate, capsule: origin.fingerprint,
    ...(action === 'correct' ? { change: { goal: '只修本轮问题', acceptance: ['验证通过'] } } : {}),
    ...(action === 'split' ? { nodes: [
      { id: 'one', title: '第一步', goal: '修正', acceptance: '验证通过', deps: [] },
      { id: 'two', title: '第二步', goal: '复核', acceptance: '验证通过', deps: ['one'] },
    ] } : {}) };
  const replyText = LEAD_REVIEW_OPEN + '\n' + JSON.stringify(body) + '\n' + LEAD_REVIEW_CLOSE;
  const parsed = parseLeadReview(replyText, { candidate, capsule: origin.fingerprint });
  assert.ok(parsed.ok);
  const compilation = action === 'correct' || action === 'split' ? compileLeadCapsules({ files: await loadHandoffFiles(run.repo),
    taskId: run.taskId, currentAttempt: origin.attempt, candidate, replyText, findingIds: ['F-' + String(number).padStart(2, '0')] }) : undefined;
  return updateAutopilot(run.id, current => {
    current.flow!.reviews.push({ token, node: run.taskId, at, candidate, jobs: ['review-probe'],
      verdict: action === 'accept' ? 'pass' : action === 'correct' || action === 'split' ? 'changes' : 'unclear' });
    current.flow!.lead!.decisions.push({ token, node: run.taskId, at, jobs: ['review-probe'], reply: parsed.reply, ...(compilation ? { compilation } : {}) });
    advance(current, { kind: 'owner', code: 'owner_requested', note: '实际暂停说明：增量制品等待主人核对。' });
  });
}

const input: AutopilotInput = { project: 'demo', taskId: 'TASK-001', writer: 'codex:high', reviewer: 'codex-luna:high',
  policy: 'standard', permission: 'workspace-write', network: false };
async function world(t: TestContext) {
  const c = await context(t); const keys = Object.keys(c.env).filter(k => c.env[k] !== process.env[k]);
  const old = new Map(keys.map(k => [k, process.env[k]])); for (const key of keys) process.env[key] = c.env[key];
  t.after(() => { for (const [k, v] of old) if (v === undefined) delete process.env[k]; else process.env[k] = v; });
  await ensureHome(); await mkdir(join(c.repo, 'docs/tasks'), { recursive: true });
  await writeFile(join(c.repo, 'docs/TASK_LIST.md'), '# 任务\n\n| ID | 标题 | 状态 | 优先级 | 难度 | 前置任务 |\n|---|---|---|---|---|---|\n| [TASK-001](tasks/TASK-001.md) | 实现 | READY | P1 | High | 无 |\n');
  await writeFile(join(c.repo, 'docs/tasks/TASK-001.md'), '# TASK-001\n\n- 状态：`READY`\n- 优先级：`P1`\n- 难度等级：`High`\n- 前置任务：无\n\n## 业务结果\n\n完成代码。\n\n## 验收标准\n\n1. 通过测试。\n');
  await upgradeAutopilotFixture(c.repo);
  await c.git(['add', '.']); await c.git(['commit', '-m', 'spec']); await addProject('demo', c.repo, {});
  return c;
}

test('自治桥先检查数量、字段、角色、权限、网络和预设，额外路径和未知字段在副作用前拒绝', async () => {
  let calls = 0;
  const bridge = autopilotActions(async () => {}, { start: async () => { calls++; return { id: '1019-1200-auto' } as AutopilotRun; }, stop: async () => ({} as AutopilotRun) });
  for (const args of [[], [null], [input, 1], [{ ...input, repo: '/secret' }], [{ ...input, policy: 'unlimited' }],
    [{ ...input, network: 'true' }], [{ ...input, permission: 'read-only' }], [{ ...input, writer: 'codex:highest' }], [{ ...input, reviewer: 'codex:high --danger' }]]) {
    await assert.rejects(bridge.start(args));
  }
  for (const args of [[], ['../bad'], ['1019-1200-auto', true], ['/secret']]) await assert.rejects(bridge.stop(args));
  assert.equal(calls, 0);
});

test('自治桥只返回编号并防并发启动；刷新失败不能把已启动的任务报成启动失败', async () => {
  let release: (r: AutopilotRun) => void = () => {}; let received: unknown;
  const pending = new Promise<AutopilotRun>(r => { release = r; });
  const bridge = autopilotActions(async () => { throw new Error('View failure'); }, { start: async options => { received = options; return pending; }, stop: async () => ({} as AutopilotRun) });
  const first = bridge.start([input]); await assert.rejects(bridge.start([input]), /正在启动/);
  release({ id: '1019-1200-auto', repo: '/private/secret', action: { token: 'private-token' } } as AutopilotRun);
  assert.equal(await first, '1019-1200-auto');
  assert.deepEqual(received, { project: 'demo', taskId: 'TASK-001', who: ['codex:high'], reviewer: 'codex-luna:high', policy: 'standard', ro: false, expectedNetwork: false });
});

test('负责人桌面开关只接受布尔值，非受信通道与未知字段在启动前拒绝', async () => {
  let calls = 0; let received: unknown;
  const bridge = autopilotActions(async () => {}, { start: async options => { calls++; received = options; return { id: '1019-1200-auto' } as AutopilotRun; }, stop: async () => ({} as AutopilotRun) });
  for (const leadReview of ['true', 1, null, undefined, {}]) await assert.rejects(bridge.start([{ ...input, leadReview }]));
  await assert.rejects(bridge.start([{ ...input, leadReview: true, reviewer: 'deepseek:high' }]), /受信/);
  await assert.rejects(bridge.start([{ ...input, leadReview: true, prompt: '越权' }]));
  assert.equal(calls, 0);
  await bridge.start([{ ...input, leadReview: true }]);
  assert.equal(calls, 1); assert.equal((received as { leadReview: boolean }).leadReview, true);
  await bridge.start([{ ...input, leadReview: false }]);
  assert.equal((received as { leadReview: boolean }).leadReview, false);
});

test('桌面新模式由真实核心绑定负责人及当前胶囊，不静默升级旧模式', async t => {
  await world(t);
  const bridge = autopilotActions(async () => {}, { start: options => startAutopilot(options, { launch: async () => {} }), stop: async () => ({} as AutopilotRun) });
  await assert.rejects(bridge.start([{ ...input, leadReview: true, reviewer: input.writer }]));
  assert.equal((await listAutopilots()).runs.length, 0);
  const id = await bridge.start([{ ...input, leadReview: true }]);
  const run = (await listAutopilots()).runs.find(r => r.id === id)!;
  assert.equal(run.flow?.version, 2);
  assert.equal(run.flow?.lead?.authority, input.reviewer);
  assert.equal(run.flow?.lead?.origin.taskId, input.taskId);
});

test('真实核心仍拒绝未知选手、过期联网确认及同选手自审；合法桥建立闭环且重复任务不新建', async t => {
  await world(t);
  const bridge = autopilotActions(async () => {}, { start: options => startAutopilot(options, { launch: async () => {} }), stop: async () => ({} as AutopilotRun) });
  for (const invalid of [{ ...input, writer: 'not-installed:high' }, { ...input, reviewer: 'codex:high' }, { ...input, network: true }]) await assert.rejects(bridge.start([invalid]));
  assert.equal((await listAutopilots()).runs.length, 0);
  const id = await bridge.start([input]); const runs = (await listAutopilots()).runs;
  assert.equal(runs.length, 1); assert.equal(runs[0].id, id); assert.equal(runs[0].flow?.reviewer, 'codex-luna:high');
  await assert.rejects(bridge.start([input]), /已经有一台/);
});

test('只读自治摘要不建通知目录，不泄露路径、动作令牌、原始命令或密钥；失联阶段可见', async t => {
  const c = await world(t); const before = await readdir(c.home);
  assert.deepEqual((await autopilotView()).autopilots, []); assert.deepEqual(await readdir(c.home), before);
  const run = await createAutopilot({ project: 'demo', taskId: 'TASK-001', who: ['codex:high'], reviewer: 'codex-luna:high' });
  const record = await readFile(join(c.home, 'autopilots', run.id, 'run.json'), 'utf8');
  let view = await autopilotView(); assert.equal(view.autopilots[0].state, 'recovering');
  assert.equal(await readFile(join(c.home, 'autopilots', run.id, 'run.json'), 'utf8'), record);
  await updateAutopilot(run.id, r => { advance(r, { kind: 'blocked', note: `错误：${c.repo}/private.log sk-sensitive_token_12345` }); });
  view = await autopilotView(); const json = JSON.stringify(view);
  assert.doesNotMatch(json, /sensitive_token|private\.log|"repo"|"token"|"cmd"/); assert.ok(!json.includes(c.repo));
  assert.equal(view.autopilots[0].notification, 'pending');
});

test('求助通知状态和持久队列一致，网络失败只改通知状态，不改变任务状态', async t => {
  await world(t);
  const run = await createAutopilot({ project: 'demo', taskId: 'TASK-001', who: ['codex:high'] });
  await updateAutopilot(run.id, r => { advance(r, { kind: 'owner', code: 'diagnosis_quota_exhausted' }); });
  await consumeOwnerNotices({ credentials: async () => ({ webhook: 'https://open.feishu.cn/open-apis/bot/v2/hook/fixture-only' }), request: async () => { throw new Error('offline'); } });
  const row = (await autopilotView()).autopilots[0];
  assert.equal(row.state, 'needs_owner'); assert.equal(row.notification, 'retry'); assert.match(row.reason!, /额度已经用完/);
  assert.deepEqual(row.reviews, []); assert.equal(row.verification, null);
});

test('自治节点仅从普通看板移除，已结束任务历史仍保留', async t => {
  const c = await world(t); const run = await createAutopilot({ project: 'demo', taskId: 'TASK-001', who: ['codex:high'], reviewer: 'codex-luna:high' });
  await mkdir(join(c.home, 'jobs', 'node'), { recursive: true });
  await writeFile(join(c.home, 'jobs/node/job.json'), JSON.stringify({ id: 'node', batch: '', project: 'demo', who: 'codex', model: 'test', effort: 'high',
    kind: '实现', title: '节点任务', summary: '节点', state: 'done', mode: 'workspace-write', repo: c.repo, base: run.base,
    worktree: c.repo, branch: 'test', created: run.created, started: run.created, ended: run.created, autopilot: { run: run.id, token: 'hidden-token' }, autopilotRole: 'writer' }));
  const view = await buildView(); const columns = derive(view);
  assert.equal(columns.attention.length, 0); assert.equal(columns.history.length, 1);
  assert.deepEqual(view.jobs[0].autopilot, { run: run.id }); assert.doesNotMatch(JSON.stringify(view.jobs[0]), /hidden-token/);
});

for (const action of ['accept', 'correct', 'handoff', 'split', 'owner'] as const) test(`只读负责人摘要：${action} 只输出脱敏决定和数量，读取不改登记或通知`, async t => {
  const c = await world(t), run = await createAutopilot({ project: 'demo', taskId: 'TASK-001', who: ['codex:high'],
    reviewer: 'codex-luna:high', leadReview: true });
  await recordDecision(run, action, '请复核 <img src=x onerror=alert(1)>，' + c.repo + '/private.log；/private/alien dir/secret.txt；C:\\alien dir\\secret.txt；sk-review-secret-123456789。');
  const file = join(c.home, 'autopilots', run.id, 'run.json'), before = await readFile(file, 'utf8'), dirs = await readdir(c.home);
  const result = await autopilotView(), row = result.autopilots.find(r => r.id === run.id)!;
  assert.equal(row.leadReview!.decision!.action, action);
  assert.equal(row.leadReview!.decision!.capsuleCount, action === 'correct' ? 1 : action === 'split' ? 2 : 0);
  assert.match(row.reason!, /实际暂停说明/);
  const summary = JSON.stringify(row.leadReview);
  assert.doesNotMatch(summary, /private\.log|alien|secret\.txt|sk-review-secret|"token"|"origin"|"compilation"|"fingerprint"/);
  assert.ok(!summary.includes(c.repo)); assert.ok(row.leadReview!.decision!.reason.length <= 360);
  assert.equal(await readFile(file, 'utf8'), before); assert.deepEqual(await readdir(c.home), dirs);
});

test('负责人摘要：暂无决定不假装通过，旧记录保持空摘要，损坏记录不展示决定', async t => {
  const c = await world(t), run = await createAutopilot({ project: 'demo', taskId: 'TASK-001', who: ['codex:high'],
    reviewer: 'codex-luna:high', leadReview: true });
  assert.deepEqual((await autopilotView()).autopilots[0].leadReview, { decision: null });
  await recordDecision(run, 'owner', '请主人复核。');
  const file = join(c.home, 'autopilots', run.id, 'run.json'), raw = JSON.parse(await readFile(file, 'utf8'));
  raw.flow.lead.decisions[0].reply.binding.candidate = 'b'.repeat(64);
  await writeFile(file, JSON.stringify(raw));
  const broken = await autopilotView(); assert.equal(broken.autopilots.length, 0); assert.match(broken.autopilotProblem!, /无法读取/);
  await writeFile(file, JSON.stringify({ ...raw, flow: undefined }));
  // 旧登记没有新协议时沿用旧语义，不凭残留原因码创造负责人决定。
  const legacy = await autopilotView(); assert.equal(legacy.autopilots[0].leadReview, null);
});

test('负责人摘要脱敏替换后仍有长度上限，不因大量短路径膨胀', async t => {
  await world(t);
  const run = await createAutopilot({ project: 'demo', taskId: 'TASK-001', who: ['codex:high'], reviewer: 'codex-luna:high', leadReview: true });
  await recordDecision(run, 'owner', '/，'.repeat(190));
  const summary = (await autopilotView()).autopilots[0].leadReview!.decision!;
  assert.ok(summary.reason.length <= 360); assert.ok(summary.reason.includes('路径已隐去'));
});

test('负责人摘要取最后一份已验证决定，不把历史通过当成最新结论', async t => {
  await world(t);
  const run = await createAutopilot({ project: 'demo', taskId: 'TASK-001', who: ['codex:high'], reviewer: 'codex-luna:high', leadReview: true });
  const first = await recordDecision(run, 'accept', '历史通过。');
  await recordDecision(first, 'owner', '最新仍需主人处理。');
  const summary = (await autopilotView()).autopilots[0].leadReview!.decision!;
  assert.equal(summary.action, 'owner'); assert.equal(summary.reason, '最新仍需主人处理。');
});

test('队列同意：真实专门桥持久范围、冷幂等、撤销及坏记录拒绝，始终不执行', async t => {
  const c = await world(t);
  const { queueConsentActions } = await import('../app/main/autopilot-bridge.ts');
  const { randomUUID } = await import('node:crypto');
  const { exec } = await import('./helpers.ts');
  const { settingsPatch } = await import('../app/main/actions.ts');
  let refreshed = 0; const bridge = queueConsentActions(async () => { refreshed++; });
  assert.deepEqual(await bridge.read([]), { enabled: false, activation: 'blocked', records: [] });
  const scope = { projects: ['demo'], concurrency: 2, attempts: 3, minutes: 10, writers: ['codex:high'], reviewers: ['codex-luna:high'], expires: new Date(Date.now() + 3600000).toISOString(), stopOnError: true };
  const request = randomUUID(), input = { confirmed: true, request, scope };
  for (const args of [[], [{ ...input, confirmed: false }], [input, input], [{ ...input, repo: c.repo }]]) await assert.rejects(bridge.record(args));
  for (const patch of [{ queueConsent: input }, { queueAllowed: true }]) assert.throws(() => settingsPatch(patch));
  const { writeSettings } = await import('../src/core/settings.ts');
  await assert.rejects(writeSettings({ queueAllowed: true } as never));
  for (const bad of [{ ...scope, concurrency: 0 }, { ...scope, stopOnError: false }, { ...scope, reviewers: scope.writers }, { ...scope, projects: ['missing'] }, { ...scope, repo: c.repo }]) {
    await assert.rejects(bridge.record([{ confirmed: true, request: randomUUID(), scope: bad }]));
  }
  const result = await bridge.record([input]); assert.equal(result.enabled, false); assert.equal(result.activation, 'blocked');
  const record = result.records[0]; assert.deepEqual(record.scope, scope); assert.equal(record.repos[0].repo, c.repo);
  const file = join(c.home, 'queue-consents.json'), bytes = await readFile(file, 'utf8');
  const code = `import{recordQueueConsent}from ${JSON.stringify(new URL('../src/core/queue-consent.ts', import.meta.url).href)};process.stdout.write(JSON.stringify(await recordQueueConsent(${JSON.stringify({ request, scope })})));`;
  const cold = await exec(process.execPath, ['--input-type=module', '-e', code], c.repo, c.env);
  assert.equal(cold.code, 0, cold.stderr); assert.deepEqual(JSON.parse(cold.stdout), result); assert.equal(await readFile(file, 'utf8'), bytes);
  await assert.rejects(bridge.record([{ ...input, scope: { ...scope, attempts: 4 } }]), /内容不同/);
  const revoked = await bridge.revoke([record.id]); assert.ok(revoked.records[0].revokedAt); assert.equal(revoked.enabled, false);
  const revokedBytes = await readFile(file, 'utf8'); await bridge.revoke([record.id]);
  assert.equal(await readFile(file, 'utf8'), revokedBytes);
  assert.ok((await bridge.record([input])).records[0].revokedAt); assert.equal(await readFile(file, 'utf8'), revokedBytes);
  const corrupt = JSON.parse(revokedBytes); corrupt.records[0].scope.attempts = 99; await writeFile(file, JSON.stringify(corrupt));
  await assert.rejects(bridge.read([]), /损坏/); await assert.rejects(bridge.record([input]), /损坏/); await assert.rejects(bridge.revoke([record.id]), /损坏/);
  assert.equal(refreshed, 4); assert.equal((await listAutopilots()).runs.length, 0); assert.deepEqual(await c.jobs(), []);
});

test('队列同意：历史/字节/链接边界拒绝且不删除，冷并发只记录同一请求', async t => {
  const c = await world(t);
  const { queueConsentActions } = await import('../app/main/autopilot-bridge.ts');
  const { randomUUID, createHash } = await import('node:crypto');
  const { exec } = await import('./helpers.ts');
  const { symlink, rm } = await import('node:fs/promises');
  const scope = { projects: ['demo'], concurrency: 1, attempts: 1, minutes: 1, writers: ['codex:high'], reviewers: ['codex-luna:high'], expires: new Date(Date.now() + 3600000).toISOString(), stopOnError: true };
  const request = randomUUID();
  const code = `import{recordQueueConsent}from ${JSON.stringify(new URL('../src/core/queue-consent.ts', import.meta.url).href)};process.stdout.write(JSON.stringify(await recordQueueConsent(${JSON.stringify({ request, scope })})));`;
  const cold = await Promise.all([1, 2].map(() => exec(process.execPath, ['--input-type=module', '-e', code], c.repo, c.env)));
  cold.forEach(x => assert.equal(x.code, 0, x.stderr)); assert.deepEqual(JSON.parse(cold[0].stdout), JSON.parse(cold[1].stdout));
  const bridge = queueConsentActions(async () => {}), record = (await bridge.read([])).records[0], file = join(c.home, 'queue-consents.json');
  const records = Array.from({ length: 64 }, () => ({ ...record, id: randomUUID(), request: randomUUID() }));
  const body = { schema: 1, records }, full = JSON.stringify({ ...body, checksum: createHash('sha256').update(JSON.stringify(body)).digest('hex') });
  await writeFile(file, full); assert.equal((await bridge.read([])).records.length, 64);
  await assert.rejects(bridge.record([{ confirmed: true, request: randomUUID(), scope }]), /到限/); assert.equal(await readFile(file, 'utf8'), full);
  await writeFile(file, ' '.repeat(256 * 1024 + 1)); await assert.rejects(bridge.read([]), /文件无效/);
  const outside = join(c.temp, 'outside-consent.json'); await writeFile(outside, full); await rm(file); await symlink(outside, file);
  await assert.rejects(bridge.read([]), /文件无效/); await assert.rejects(bridge.revoke([record.id]), /文件无效/);
  assert.equal(await readFile(outside, 'utf8'), full); assert.equal((await listAutopilots()).runs.length, 0);
});

test('队列同意激活范围：确认、重放、冷读与拒绝路径，不启动', async t => {
  const c = await world(t);
  const { queueConsentActions } = await import('../app/main/autopilot-bridge.ts');
  const { readQueueActivation } = await import('../src/core/queue-consent.ts');
  const { randomUUID, createHash } = await import('node:crypto');
  const { exec } = await import('./helpers.ts');
  const { setArchived } = await import('../src/core/project.ts');
  const { readSettings, writeSettings, setNetworkAllowed } = await import('../src/core/settings.ts');
  const hash = (v: unknown) => createHash('sha256').update(JSON.stringify(v)).digest('hex');
  const bridge = queueConsentActions(async () => {});
  const base = await c.git(['rev-parse', 'refs/heads/main']);
  const scope = { projects: ['demo'], concurrency: 2, attempts: 3, minutes: 10, writers: ['codex:high'], reviewers: ['codex-luna:high'], expires: new Date(Date.now() + 3600000).toISOString(), stopOnError: true as const };
  const activation = { allowDraft: true, network: false, projects: [{ project: 'demo', branch: 'main', base }] };
  const request = randomUUID(), input = { confirmed: true as const, request, scope, activation };
  const file = join(c.home, 'queue-consents.json');
  const absent = async () => assert.rejects(readFile(file), { code: 'ENOENT' });
  for (const bad of [
    { ...activation, extra: true },
    { ...activation, allowDraft: 'yes' },
    { ...activation, projects: [{ project: 'other', branch: 'main', base }] },
    { ...activation, projects: [{ project: 'demo', branch: '../main', base }] },
    { ...activation, projects: [{ project: 'demo', branch: 'missing', base: '0'.repeat(40) }] },
    { ...activation, network: true },
  ]) await assert.rejects(bridge.record([{ confirmed: true, request: randomUUID(), scope, activation: bad }]));
  await absent();
  const savedView = await bridge.record([input]);
  const saved = savedView.records[0];
  assert.equal(savedView.enabled, false); assert.equal(savedView.activation, 'blocked');
  assert.deepEqual(saved.scope, scope); assert.equal(saved.repos[0].repo, c.repo); assert.deepEqual(saved.activation, activation);
  assert.equal(saved.fingerprint, hash({ scope: saved.scope, repos: saved.repos, activation: saved.activation }));
  assert.notEqual(saved.fingerprint, hash({ scope: saved.scope, repos: saved.repos }));
  const bytes = await readFile(file, 'utf8');
  const replayCode = `import{recordQueueConsent}from ${JSON.stringify(new URL('../src/core/queue-consent.ts', import.meta.url).href)};process.stdout.write(JSON.stringify(await recordQueueConsent(${JSON.stringify({ request, scope, activation })})));`;
  const replay = await exec(process.execPath, ['--input-type=module', '-e', replayCode], c.repo, c.env);
  assert.equal(replay.code, 0, replay.stderr); assert.deepEqual(JSON.parse(replay.stdout), savedView); assert.equal(await readFile(file, 'utf8'), bytes);
  await assert.rejects(bridge.record([{ ...input, activation: { ...activation, allowDraft: false } }]), /内容不同/);
  await assert.rejects(bridge.record([{ ...input, scope: { ...scope, attempts: 4 }, activation }]), /内容不同/);
  assert.equal(await readFile(file, 'utf8'), bytes);
  const binding = { id: saved.id, fingerprint: saved.fingerprint, project: 'demo', repo: c.repo, branch: 'main', base, allowDraft: true, network: false, scope };
  assert.deepEqual(await readQueueActivation({ id: saved.id, fingerprint: saved.fingerprint, project: 'demo' }), binding);
  const readCode = `import{readQueueActivation}from ${JSON.stringify(new URL('../src/core/queue-consent.ts', import.meta.url).href)};process.stdout.write(JSON.stringify(await readQueueActivation(${JSON.stringify({ id: saved.id, fingerprint: saved.fingerprint, project: 'demo' })})));`;
  const cold = await exec(process.execPath, ['--input-type=module', '-e', readCode], c.repo, c.env);
  assert.equal(cold.code, 0, cold.stderr); assert.deepEqual(JSON.parse(cold.stdout), binding); assert.equal(await readFile(file, 'utf8'), bytes);
  const legacyView = await bridge.record([{ confirmed: true, request: randomUUID(), scope }]);
  const legacy = legacyView.records[0];
  assert.equal(legacy.activation, undefined); assert.equal(legacy.fingerprint, hash({ scope: legacy.scope, repos: legacy.repos }));
  await assert.rejects(readQueueActivation({ id: legacy.id, fingerprint: legacy.fingerprint, project: 'demo' }), /旧队列同意不能作为项目激活/);
  assert.deepEqual(await readQueueActivation({ id: saved.id, fingerprint: saved.fingerprint, project: 'demo' }), binding);
  await assert.rejects(readQueueActivation({ id: saved.id, fingerprint: '0'.repeat(64), project: 'demo' }), /来源已变化/);
  await assert.rejects(readQueueActivation({ id: randomUUID(), fingerprint: saved.fingerprint, project: 'demo' }), /来源已变化/);
  await assert.rejects(readQueueActivation({ id: saved.id, fingerprint: saved.fingerprint, project: 'other' }), /不包含该项目/);
  await assert.rejects(readQueueActivation({ id: saved.id, fingerprint: saved.fingerprint, project: 'demo', now: new Date().toISOString() }), /绑定请求无效/);
  const revoked = (await bridge.record([{ confirmed: true, request: randomUUID(), scope, activation }])).records[0];
  assert.deepEqual(await readQueueActivation({ id: revoked.id, fingerprint: revoked.fingerprint, project: 'demo' }), { ...binding, id: revoked.id, fingerprint: revoked.fingerprint });
  await bridge.revoke([revoked.id]);
  await assert.rejects(readQueueActivation({ id: revoked.id, fingerprint: revoked.fingerprint, project: 'demo' }), /已撤销/);
  const expiringScope = { ...scope, expires: new Date(Date.now() + 2500).toISOString() };
  const expiring = (await bridge.record([{ confirmed: true, request: randomUUID(), scope: expiringScope, activation }])).records[0];
  assert.equal((await readQueueActivation({ id: expiring.id, fingerprint: expiring.fingerprint, project: 'demo' })).base, base);
  while (Date.now() < Date.parse(expiringScope.expires)) await new Promise(r => setTimeout(r, 30));
  await assert.rejects(readQueueActivation({ id: expiring.id, fingerprint: expiring.fingerprint, project: 'demo' }), /已到期/);
  const projectFile = join(c.home, 'projects', 'demo.json'), projectBytes = await readFile(projectFile, 'utf8');
  await writeFile(projectFile, JSON.stringify({ ...JSON.parse(projectBytes), repo: c.temp }));
  await assert.rejects(readQueueActivation({ id: saved.id, fingerprint: saved.fingerprint, project: 'demo' }), /地址已变化/);
  await writeFile(projectFile, projectBytes);
  assert.deepEqual(await readQueueActivation({ id: saved.id, fingerprint: saved.fingerprint, project: 'demo' }), binding);
  const beforeArchive = await readFile(file, 'utf8');
  await setArchived('demo', true);
  await assert.rejects(bridge.record([{ confirmed: true, request: randomUUID(), scope, activation }]), /已归档/);
  await assert.rejects(readQueueActivation({ id: saved.id, fingerprint: saved.fingerprint, project: 'demo' }), /已归档/);
  assert.equal(await readFile(file, 'utf8'), beforeArchive);
  await setArchived('demo', false);
  assert.deepEqual(await readQueueActivation({ id: saved.id, fingerprint: saved.fingerprint, project: 'demo' }), binding);
  const beforeNetwork = await readFile(file, 'utf8');
  await assert.rejects(bridge.record([{ confirmed: true, request: randomUUID(), scope, activation: { ...activation, network: true } }]), /总开关不一致/);
  await setNetworkAllowed(true);
  await assert.rejects(readQueueActivation({ id: saved.id, fingerprint: saved.fingerprint, project: 'demo' }), /联网确认已变化/);
  assert.equal(await readFile(file, 'utf8'), beforeNetwork);
  await setNetworkAllowed(false);
  assert.deepEqual(await readQueueActivation({ id: saved.id, fingerprint: saved.fingerprint, project: 'demo' }), binding);
  const policy = await readSettings();
  await writeSettings({ workers: { codex: { ...policy.workers.codex, enabled: false } } });
  await assert.rejects(readQueueActivation({ id: saved.id, fingerprint: saved.fingerprint, project: 'demo' }), /关掉了/);
  await writeSettings({ workers: { codex: { ...policy.workers.codex, enabled: true } } });
  assert.deepEqual(await readQueueActivation({ id: saved.id, fingerprint: saved.fingerprint, project: 'demo' }), binding);
  const beforeMove = await readFile(file, 'utf8');
  await c.git(['commit', '--allow-empty', '-m', 'move-base']);
  await assert.rejects(readQueueActivation({ id: saved.id, fingerprint: saved.fingerprint, project: 'demo' }), /分支或起点已变化/);
  assert.deepEqual(await bridge.record([input]), savedView); assert.equal(await readFile(file, 'utf8'), beforeMove);
  assert.equal((await listAutopilots()).runs.length, 0); assert.deepEqual(await c.jobs(), []);
});

test('队列同意激活只认真实本地分支：仅有同名标签时拒绝写入，分支删除后只剩标签时拒绝读取', async t => {
  const c = await world(t);
  const { queueConsentActions } = await import('../app/main/autopilot-bridge.ts');
  const { readQueueActivation } = await import('../src/core/queue-consent.ts');
  const { randomUUID } = await import('node:crypto');
  const bridge = queueConsentActions(async () => {});
  const scope = { projects: ['demo'], concurrency: 2, attempts: 3, minutes: 10, writers: ['codex:high'], reviewers: ['codex-luna:high'], expires: new Date(Date.now() + 3600000).toISOString(), stopOnError: true as const };
  const file = join(c.home, 'queue-consents.json');
  const base = await c.git(['rev-parse', 'refs/heads/main']);
  const activationFor = (branch: string) => ({ allowDraft: true, network: false, projects: [{ project: 'demo', branch, base }] });
  await c.git(['update-ref', 'refs/tags/refs/heads/tagonly', base]);
  await assert.rejects(readFile(file), { code: 'ENOENT' });
  await assert.rejects(bridge.record([{ confirmed: true, request: randomUUID(), scope, activation: activationFor('tagonly') }]), /分支起点与仓库不符/);
  await assert.rejects(readFile(file), { code: 'ENOENT' });
  const saved = (await bridge.record([{ confirmed: true, request: randomUUID(), scope, activation: activationFor('main') }])).records[0];
  assert.equal((await readQueueActivation({ id: saved.id, fingerprint: saved.fingerprint, project: 'demo' })).base, base);
  await c.git(['branch', 'lived', base]);
  const granted = (await bridge.record([{ confirmed: true, request: randomUUID(), scope, activation: activationFor('lived') }])).records[0];
  assert.equal((await readQueueActivation({ id: granted.id, fingerprint: granted.fingerprint, project: 'demo' })).branch, 'lived');
  const bytes = await readFile(file, 'utf8');
  await c.git(['branch', '-D', 'lived']);
  await c.git(['update-ref', 'refs/tags/refs/heads/lived', base]);
  await assert.rejects(readQueueActivation({ id: granted.id, fingerprint: granted.fingerprint, project: 'demo' }), /分支或起点已变化/);
  assert.equal(await readFile(file, 'utf8'), bytes);
  assert.equal((await readQueueActivation({ id: saved.id, fingerprint: saved.fingerprint, project: 'demo' })).base, base);
});

test('队列同意窗口：只读分支候选、暂停、受信负责人和脱敏投影，不启动', async t => {
  const c = await world(t);
  const { queueConsentActions, presentQueueConsent, presentQueueRuns } = await import('../app/main/autopilot-bridge.ts');
  const { queueConsentCandidates } = await import('../src/core/queue-consent.ts');
  const { randomUUID } = await import('node:crypto');
  const { setArchived } = await import('../src/core/project.ts');
  let refreshed = 0;
  const bridge = queueConsentActions(async () => { refreshed++; });
  const scope = { projects: ['demo'], concurrency: 1, attempts: 3, minutes: 60, writers: ['codex:high'], reviewers: ['codex-luna:high'], expires: new Date(Date.now() + 3600000).toISOString(), stopOnError: true as const };
  const file = join(c.home, 'queue-consents.json');
  await assert.rejects(bridge.pause([]), /编号/);
  await assert.rejects(bridge.pause(['not-a-uuid', true]), /编号/);
  await assert.rejects(bridge.pause(['not-a-uuid']), /编号无效/);
  const base = (await c.git(['rev-parse', 'refs/heads/main'])).trim();
  const shown = await queueConsentCandidates();
  assert.deepEqual(shown, [{ name: 'demo', branch: 'main', base }]);
  assert.deepEqual(Object.keys(shown[0]).sort(), ['base', 'branch', 'name']);
  await setArchived('demo', true);
  assert.deepEqual(await queueConsentCandidates(), []);
  await setArchived('demo', false);
  assert.deepEqual(await queueConsentCandidates(), [{ name: 'demo', branch: 'main', base }]);
  const projectFile = join(c.home, 'projects', 'demo.json'), projectBytes = await readFile(projectFile, 'utf8');
  await writeFile(projectFile, JSON.stringify({ ...JSON.parse(projectBytes), repo: join(c.temp, 'missing-repo') }));
  assert.deepEqual(await queueConsentCandidates(), []);
  await writeFile(projectFile, projectBytes);
  await c.git(['checkout', '--detach']);
  assert.deepEqual(await queueConsentCandidates(), []);
  await c.git(['checkout', 'main']);
  assert.deepEqual(await queueConsentCandidates(), [{ name: 'demo', branch: 'main', base }]);
  const activation = { allowDraft: false, network: false, projects: [{ project: 'demo', branch: 'main', base }] };
  await assert.rejects(bridge.record([{ confirmed: true, request: randomUUID(), scope: { ...scope, reviewers: ['grok:high'] }, activation }]), /受信/);
  await assert.rejects(bridge.record([{ confirmed: false, request: randomUUID(), scope, activation }]), /明确确认/);
  await assert.rejects(readFile(file), { code: 'ENOENT' });
  assert.equal(refreshed, 0);
  const request = randomUUID();
  const savedView = await bridge.record([{ confirmed: true, request, scope, activation }]);
  const saved = savedView.records[0];
  assert.equal(saved.repos[0].repo, c.repo); assert.equal(refreshed, 1);
  const projected = presentQueueConsent(savedView, { candidates: [{ name: 'demo', branch: 'main', base, repo: c.repo } as never], runs: [
    { id: 'run-current', project: 'demo', taskId: 'TASK-001', state: 'executing', queued: true, authorizationId: saved.id },
    { id: 'run-old', project: 'demo', taskId: 'TASK-002', state: 'reviewing', queued: true, authorizationId: 'other-auth' },
    { id: 'run-once', project: 'demo', taskId: 'TASK-003', state: 'planning', queued: false, authorizationId: '' },
    { id: 'run-done', project: 'demo', taskId: 'TASK-004', state: 'completed', queued: false, authorizationId: '' },
  ], networkAllowed: false });
  const text = JSON.stringify(projected);
  assert.equal(text.includes(c.repo), false); assert.equal(text.includes(saved.fingerprint), false); assert.equal(text.includes(request), false);
  assert.equal(text.includes('"repos"'), false); assert.equal(text.includes('"fingerprint"'), false); assert.equal(text.includes('"request"'), false);
  assert.deepEqual(projected.records[0].activation, activation);
  assert.deepEqual(projected.runs.map(item => item.kind), ['current', 'wrapup', 'single']);
  assert.equal(projected.enabled, false); assert.equal(projected.networkAllowed, false);
  const legacy = await bridge.record([{ confirmed: true, request: randomUUID(), scope }]);
  assert.equal(legacy.records[0].activation, undefined);
  assert.equal(presentQueueConsent(legacy, { candidates: [], runs: [], networkAllowed: false }).records[0].activation, undefined);
  const paused = await bridge.pause([saved.id]);
  assert.ok(paused.records[0].pausedAt); assert.equal(paused.records[0].repos[0].repo, c.repo); assert.equal(refreshed, 3);
  const pausedBytes = await readFile(file, 'utf8');
  await bridge.pause([saved.id]);
  assert.equal(await readFile(file, 'utf8'), pausedBytes);
  const wrapped = presentQueueRuns(paused.records, [{ id: 'run-current', project: 'demo', taskId: 'TASK-001', state: 'executing', queued: true, authorizationId: saved.id }]);
  assert.equal(wrapped[0].kind, 'wrapup');
  assert.equal(JSON.stringify(presentQueueConsent(paused, { candidates: [], runs: [], networkAllowed: false })).includes(c.repo), false);
  assert.equal((await listAutopilots()).runs.length, 0); assert.deepEqual(await c.jobs(), []);
});

test('队列同意失败不把登记路径送出桥：未登记项目零写入，正常拒绝和授权仍兼容', async t => {
  const c = await world(t);
  const { queueConsentActions } = await import('../app/main/autopilot-bridge.ts');
  const { randomUUID } = await import('node:crypto');
  let refreshed = 0;
  const bridge = queueConsentActions(async () => { refreshed++; });
  const file = join(c.home, 'queue-consents.json');
  const scope = { projects: ['missing'], concurrency: 1, attempts: 1, minutes: 1, writers: ['codex:high'], reviewers: ['codex-luna:high'], expires: new Date(Date.now() + 3600000).toISOString(), stopOnError: true as const };
  const taken = (promise: Promise<unknown>) => promise.then(() => { throw new Error('应当拒绝'); }, (error: unknown) => error);
  const hidden = (error: unknown) => {
    assert.ok(error instanceof Error);
    assert.equal(error.name, 'Error');
    assert.equal(error.message, '队列同意没有完成。');
    assert.equal(error.cause, undefined);
    assert.equal(Object.hasOwn(error, 'code'), false);
    assert.equal(Object.hasOwn(error, 'path'), false);
    const text = JSON.stringify(Object.fromEntries(Object.getOwnPropertyNames(error).map(key => [key, (error as unknown as Record<string, unknown>)[key]])));
    assert.equal(text.includes(c.home), false);
    assert.equal(text.includes(c.repo), false);
    assert.equal(text.includes('ENOENT'), false);
    assert.equal(text.includes('missing.json'), false);
    assert.equal(text.includes('[已隐去]'), false);
    assert.equal(text.includes('sk-'), false);
  };
  hidden(await taken(bridge.record([{ confirmed: true, request: randomUUID(), scope }])));
  await assert.rejects(readFile(file), { code: 'ENOENT' });
  await assert.rejects(readFile(join(c.home, 'projects', 'missing.json')), { code: 'ENOENT' });
  assert.equal(refreshed, 0);
  await assert.rejects(bridge.read([true]), /读取队列同意不需要参数/);
  await assert.rejects(bridge.record([{ confirmed: false }]), /请明确确认/);
  await assert.rejects(bridge.pause([]), /暂停队列同意需要一个编号/);
  await assert.rejects(bridge.revoke(['not-a-uuid']), /队列同意编号无效/);
  const saved = await bridge.record([{ confirmed: true, request: randomUUID(), scope: { ...scope, projects: ['demo'] } }]);
  assert.equal(saved.records[0].repos[0].repo, c.repo);
  const paused = await bridge.pause([saved.records[0].id]);
  assert.ok(paused.records[0].pausedAt);
  const revoked = await bridge.revoke([saved.records[0].id]);
  assert.ok(revoked.records[0].revokedAt);
  assert.equal(refreshed, 3);
  await writeFile(file, '{');
  for (const call of [
    () => bridge.read([]),
    () => bridge.record([{ confirmed: true, request: randomUUID(), scope: { ...scope, projects: ['demo'] } }]),
    () => bridge.pause([saved.records[0].id]),
    () => bridge.revoke([saved.records[0].id]),
  ]) hidden(await taken(call()));
  assert.equal(await readFile(file, 'utf8'), '{');
  assert.equal(refreshed, 3);
  const leak = join(c.home, 'projects', 'missing.json');
  const input = { confirmed: true, request: randomUUID(), scope: { ...scope, projects: ['demo'] } };
  const standin = queueConsentActions(async () => { refreshed++; }, {
    read: async () => { throw new Error(`登记片段 ${leak} {"repo":"${c.repo}"}`); },
    record: async () => { throw new Error('队列同意范围无效。'); },
    pause: async () => { throw new Error('凭据 sk-abcdefghij1234567890 不能出现'); },
    revoke: async () => { throw Object.assign(new Error('read failed'), { code: 'EIO', errno: -5, syscall: 'read', path: leak }); },
  });
  hidden(await taken(standin.read([])));
  const kept = await taken(standin.record([input]));
  assert.ok(kept instanceof Error);
  assert.equal(kept.message, '队列同意范围无效。');
  assert.equal(kept.cause, undefined);
  hidden(await taken(standin.pause([saved.records[0].id])));
  hidden(await taken(standin.revoke([saved.records[0].id])));
  assert.equal(refreshed, 3);
  assert.equal((await listAutopilots()).runs.length, 0);
  assert.deepEqual(await c.jobs(), []);
});

async function cacheCodex(home: string, models: string[], error?: string) {
  const at = new Date().toISOString();
  await mkdir(join(home, 'cache'), { recursive: true });
  await writeFile(join(home, 'cache', 'models.json'), JSON.stringify({ at, channels: { codex: {
    at, ...(error === undefined ? {} : { error }),
    models: models.map(model => ({ model, shown: model, efforts: ['medium', 'high', 'xhigh'], fast: false })),
  } } }));
}

test('缺省自动负责人：保存、清空、冷读、拒绝、目录和平台都不改坏原值', async t => {
  const c = await world(t);
  const { settingsActions, settingsPatch } = await import('../app/main/actions.ts');
  const { readSettings, writeSettings, keepModels } = await import('../src/core/settings.ts');
  const { spec } = await import('../src/core/roster.ts');
  const { exec } = await import('./helpers.ts');
  const { rm } = await import('node:fs/promises');
  const file = join(c.home, 'config.json');
  const fresh = await buildView();
  assert.equal(fresh.leadChoices!.value, 'codex-6-2-sol:high');
  assert.equal(fresh.leadChoices!.warning, 'unavailable');
  assert.equal(fresh.leadChoices!.saved?.model, 'codex-6-2-sol');
  assert.ok(fresh.leadChoices!.options.some(option => option.who === 'codex' && option.efforts.includes('high')));
  assert.ok(!fresh.leadChoices!.options.some(option => option.who === 'grok' || option.who.startsWith('cursor') || option.who.startsWith('deepseek') || option.who === 'kimi' || option.who === 'codex-6-2-sol'));
  let refreshed = 0;
  const actions = settingsActions({ readSettings, writeSettings, setNetworkAllowed: async () => {}, getLogin: () => false, setLogin() {} }, async () => { refreshed++; });
  for (const patch of [{ defaultLead: 'deepseek:high' }, { defaultLead: 'codex-luna:max' }, { defaultLead: 'codex-luna:high:fast' }, { defaultLead: { who: 'codex-luna' } }, { defaultLead: 'codex-luna:high', extra: 1 }]) {
    assert.throws(() => settingsPatch(patch));
    await assert.rejects(actions.set([patch]));
  }
  await assert.rejects(readFile(file, 'utf8'), { code: 'ENOENT' });
  assert.equal((await actions.set([{ defaultLead: 'codex-luna:high' }])).defaultLead, 'codex-luna:high');
  assert.equal(refreshed, 1);
  assert.equal(JSON.parse(await readFile(file, 'utf8')).defaultLead, 'codex-luna:high');
  const readCode = `import{readSettings}from ${JSON.stringify(new URL('../src/core/settings.ts', import.meta.url).href)};process.stdout.write(String((await readSettings()).defaultLead));`;
  const cold = await exec(process.execPath, ['--input-type=module', '-e', readCode], c.repo, c.env);
  assert.equal(cold.code, 0, cold.stderr); assert.equal(cold.stdout, 'codex-luna:high');
  assert.equal((await actions.set([{ defaultLead: null }])).defaultLead, null);
  assert.equal(JSON.parse(await readFile(file, 'utf8')).defaultLead, null);
  const cleared = await exec(process.execPath, ['--input-type=module', '-e', readCode], c.repo, c.env);
  assert.equal(cleared.stdout, 'null');
  await actions.set([{ defaultLead: 'codex-luna:high' }]);

  await cacheCodex(c.home, [spec('codex').model, spec('codex-luna').model], '离线查询失败');
  const erred = await buildView();
  assert.equal(erred.leadChoices!.warning, null);
  assert.equal(erred.leadChoices!.value, 'codex-luna:high');
  assert.ok(erred.leadChoices!.options.some(option => option.who === 'codex-luna'));
  await cacheCodex(c.home, [spec('codex').model]);
  const gone = await buildView();
  assert.equal(gone.leadChoices!.warning, 'gone');
  assert.equal(gone.leadChoices!.saved?.model, spec('codex-luna').shown);
  assert.equal(gone.leadChoices!.value, 'codex-luna:high');
  assert.ok(!gone.leadChoices!.options.some(option => option.who === 'codex-luna'));
  const goneBytes = await readFile(file, 'utf8');
  await assert.rejects(actions.set([{ defaultLead: 'codex-luna:high' }]));
  assert.equal(await readFile(file, 'utf8'), goneBytes);

  await rm(join(c.home, 'cache', 'models.json'));
  await writeSettings({ workers: { 'codex-luna': { enabled: false, efforts: ['high'], fast: false } } });
  assert.equal((await buildView()).leadChoices!.warning, 'unavailable');
  assert.equal((await readSettings()).defaultLead, 'codex-luna:high');
  await writeSettings({ workers: { 'codex-luna': { enabled: true, efforts: ['medium'], fast: false } } });
  assert.equal((await buildView()).leadChoices!.warning, 'unavailable');
  const effortBytes = await readFile(file, 'utf8');
  await assert.rejects(writeSettings({ defaultLead: 'codex-luna:high' }));
  assert.equal(await readFile(file, 'utf8'), effortBytes);
  await writeSettings({ workers: { 'codex-luna': { enabled: true, efforts: ['medium', 'high', 'xhigh'], fast: false } } });
  await keepModels('codex', [spec('codex').model]);
  const dropped = await buildView();
  assert.equal(dropped.leadChoices!.warning, 'unavailable');
  assert.equal(dropped.leadChoices!.value, 'codex-luna:high');
  assert.ok(!dropped.leadChoices!.options.some(option => option.who === 'codex-luna'));
  assert.equal((await readSettings()).defaultLead, 'codex-luna:high');

  await writeSettings({ workers: { 'claude-opus': { enabled: true, efforts: ['high'], fast: false } }, defaultLead: 'claude-opus:high' });
  const mac = await buildView({ windows: false, found: async () => true });
  assert.ok(mac.leadChoices!.options.some(option => option.who === 'claude-opus'));
  const windows = await buildView({ windows: true, found: async () => true });
  assert.ok(!windows.leadChoices!.options.some(option => option.who.startsWith('claude')));
  assert.ok(windows.leadChoices!.options.some(option => option.who === 'codex'));
  assert.equal(windows.leadChoices!.warning, 'unavailable');
  assert.equal(windows.leadChoices!.value, 'claude-opus:high');
  const missing = await buildView({ windows: false, found: async () => false });
  assert.equal(missing.leadChoices!.options.length, 0);
  assert.equal(missing.leadChoices!.warning, 'unavailable');
  const beforeBlock = await readFile(file, 'utf8');
  const blocked = { ...c.env, PATH: '', XAGENTS_CODEX: join(c.temp, 'missing-codex'), XAGENTS_CLAUDE: join(c.temp, 'missing-claude'), XAGENTS_KIMI: join(c.temp, 'missing-kimi') };
  delete blocked.XAGENTS_FAKE_WORKER;
  const denyCode = `import{writeSettings}from ${JSON.stringify(new URL('../src/core/settings.ts', import.meta.url).href)};try{await writeSettings({defaultLead:'codex:medium'});process.stdout.write('wrote')}catch(e){process.stdout.write(e instanceof Error?e.message:'fail')}`;
  const denied = await exec(process.execPath, ['--input-type=module', '-e', denyCode], c.repo, blocked);
  assert.equal(denied.code, 0, denied.stderr);
  assert.match(denied.stdout, /没找到|暂时不能派/);
  assert.equal(await readFile(file, 'utf8'), beforeBlock);
  await writeFile(file, JSON.stringify({ defaultLead: null }));
  await readSettings();
});

test('桌面显式启动接受 Claude Code，候选失效不建记录，已运行负责人不随缺省改动', async t => {
  const c = await world(t);
  const { spec } = await import('../src/core/roster.ts');
  const { readSettings, writeSettings } = await import('../src/core/settings.ts');
  const { rm } = await import('node:fs/promises');
  await cacheCodex(c.home, [spec('codex').model]);
  const bridge = autopilotActions(async () => {}, { start: options => startAutopilot(options, { launch: async () => {} }), stop: async () => ({} as AutopilotRun) });
  await assert.rejects(bridge.start([{ ...input, leadReview: true }]));
  assert.equal((await listAutopilots()).runs.length, 0);
  await rm(join(c.home, 'cache', 'models.json'));
  await writeSettings({ workers: { 'claude-opus': { enabled: true, efforts: ['high'], fast: false } } });
  const id = await bridge.start([{ ...input, reviewer: 'claude-opus:high', leadReview: true }]);
  const authority = () => listAutopilots().then(list => list.runs.find(run => run.id === id)!.flow?.lead?.authority);
  assert.equal(await authority(), 'claude-opus:high');
  await writeSettings({ defaultLead: 'codex:medium' });
  assert.equal(await authority(), 'claude-opus:high');
  assert.equal((await listAutopilots()).runs.length, 1);
  await readSettings();
});

test('Cursor 停滞档位经原设置桥保存并可冷读，坏补丁不写盘', async t => {
  const c = await world(t);
  const { settingsActions, settingsPatch } = await import('../app/main/actions.ts');
  const { readSettings, readCursorStallMode, setCursorStallMode, writeSettings } = await import('../src/core/settings.ts');
  const { exec } = await import('./helpers.ts');
  const file = join(c.home, 'config.json');
  const actions = settingsActions({ readSettings, writeSettings, setNetworkAllowed: async () => {}, getLogin: () => false, setLogin() {} }, async () => {});
  assert.equal(await readCursorStallMode(), 'off');
  assert.equal((await readSettings()).cursorStallMode, undefined);
  for (const bad of ['pause', 1, null, 'trial', { mode: 'warn' }]) {
    assert.throws(() => settingsPatch({ cursorStallMode: bad }));
    await assert.rejects(actions.set([{ cursorStallMode: bad }]));
    await assert.rejects(writeSettings({ cursorStallMode: bad as never }));
  }
  await assert.rejects(readFile(file, 'utf8'), { code: 'ENOENT' });
  const coldOf = async () => {
    const code = `import{readSettings,readCursorStallMode}from ${JSON.stringify(new URL('../src/core/settings.ts', import.meta.url).href)};const settings=await readSettings();process.stdout.write(JSON.stringify({stored:settings.cursorStallMode??null,mode:await readCursorStallMode()}));`;
    return exec(process.execPath, ['--input-type=module', '-e', code], c.repo, c.env);
  };
  for (const mode of ['warn', 'trial-stop', 'off'] as const) {
    assert.equal((await actions.set([{ cursorStallMode: mode, keepAwake: false }])).cursorStallMode, mode);
    const saved = JSON.parse(await readFile(file, 'utf8'));
    assert.equal(saved.cursorStallMode, mode);
    assert.equal(saved.keepAwake, false);
    const cold = await coldOf();
    assert.equal(cold.code, 0, cold.stderr);
    assert.deepEqual(JSON.parse(cold.stdout), { stored: mode, mode });
  }
  const bytes = await readFile(file, 'utf8');
  assert.throws(() => settingsPatch({ cursorStallMode: 'warn', extra: 1 }));
  await assert.rejects(actions.set([{ cursorStallMode: 'warn', extra: 1 }]));
  await assert.rejects(writeSettings({ cursorStallMode: 'later' as never }));
  assert.equal(await readFile(file, 'utf8'), bytes);
  await writeFile(file, JSON.stringify({ cursorStallMode: 'unknown', keepAwake: true, other: { nested: true } }));
  assert.equal(await readCursorStallMode(), 'off');
  assert.equal((await readSettings()).cursorStallMode, undefined);
  await writeSettings({ notifications: false });
  const kept = JSON.parse(await readFile(file, 'utf8'));
  assert.equal(kept.cursorStallMode, 'unknown');
  assert.equal(kept.keepAwake, true);
  assert.equal(kept.notifications, false);
  assert.deepEqual(kept.other, { nested: true });
  await setCursorStallMode('warn');
  assert.equal((await readSettings()).cursorStallMode, 'warn');
  assert.equal(await readCursorStallMode(), 'warn');
});

test('Cursor 停滞投影只给有记录的 Cursor 任务，跨轮、失联和缺字段都不改成已停手', async t => {
  const c = await world(t);
  const { createJob } = await import('../src/core/job.ts');
  const { spawn } = await import('node:child_process');
  const child = spawn(process.execPath, ['-e', 'setInterval(() => {}, 1000)'], { stdio: 'ignore' });
  t.after(() => { child.kill(); });
  const live = child.pid;
  assert.ok(live);
  const at = '2026-12-02T00:00:00.000Z';
  const job = (id: string, who: 'cursor-grok' | 'codex', extra: Record<string, unknown> = {}) => createJob({
    id, batch: 'b', project: 'demo', repo: c.repo, base: 'abc', worktree: c.repo, branch: 'xa/' + id,
    who, model: 'model', effort: 'high', mode: 'workspace-write', kind: '实现', title: id, summary: '说明',
    state: 'done', created: at, started: at, ...extra,
  } as never);
  const secret = { round: 1, reason: 'repeated-read', at, awakeMs: 1_000, result: 'stop-requested', tool: 'secret-tool-path' };
  await job('cursor-now', 'cursor-grok', {
    state: 'running', pid: live,
    cursorStallStop: { round: 1, reason: 'first-event-wait', at, note: 'hidden-stop-note' },
    cursorStall: { truncated: 0, history: [
      { round: 1, reason: 'first-event-wait', at, awakeMs: 600_000, result: 'warning' },
      { round: 1, reason: 'unfinished-read', at, awakeMs: 900_000, result: 'recovered' },
      { round: 1, reason: 'first-event-wait', at, awakeMs: 600_000, finalAwakeMs: 650_000, result: 'stopped' },
      secret,
    ] },
  });
  await job('cursor-round', 'cursor-grok', {
    state: 'running', pid: live, resume: { round: 2, prompt: 'next.txt' },
    cursorStall: { truncated: 0, history: [
      { round: 1, reason: 'repeated-read', at, awakeMs: 120_000, result: 'warning' },
      { round: 2, reason: 'first-event-wait', at, awakeMs: 600_000, result: 'warning' },
    ] },
  });
  await job('cursor-dead', 'cursor-grok', {
    state: 'running', pid: 2147483500,
    cursorStall: { truncated: 0, history: [{ round: 1, reason: 'unfinished-read', at, awakeMs: 900_000, result: 'warning' }] },
  });
  await job('cursor-gap', 'cursor-grok', {
    cursorStall: { truncated: 0, history: [
      { round: 1, reason: 'first-event-wait', at, result: 'warning' },
      { round: 2, reason: 'nope', at, awakeMs: 5, result: 'warning' },
      { round: 2, reason: 'unfinished-read', at, awakeMs: 2_000, result: 'unconfirmed' },
    ] },
  });
  await job('cursor-old', 'cursor-grok');
  await job('codex-stall', 'codex', {
    cursorStall: { truncated: 0, history: [{ round: 1, reason: 'first-event-wait', at, awakeMs: 600_000, result: 'warning' }] },
  });
  const rows = Object.fromEntries((await buildView()).jobs.map(item => [item.id, item]));
  const now = rows['cursor-now'].cursorStall!;
  assert.deepEqual(now.current, [{ reason: '一直没有收到首个事件', awakeMs: 600_000 }]);
  assert.deepEqual(now.history.map(item => [item.round, item.reason, item.awakeMs, item.result]), [
    [1, '一直没有收到首个事件', 600_000, 'warning'],
    [1, '一次读取长时间没有结束', 900_000, 'recovered'],
    [1, '一直没有收到首个事件', 650_000, 'stopped'],
    [1, '反复读取同一内容', 1_000, 'stop-requested'],
  ]);
  assert.equal('at' in now.history[0], false);
  assert.doesNotMatch(JSON.stringify(rows['cursor-now']), /secret-tool-path|hidden-stop-note/);
  const round = rows['cursor-round'].cursorStall!;
  assert.deepEqual(round.current, [{ reason: '一直没有收到首个事件', awakeMs: 600_000 }]);
  assert.deepEqual(round.history.map(item => item.result), ['unconfirmed', 'warning']);
  assert.equal(rows['cursor-dead'].state, 'lost');
  assert.deepEqual(rows['cursor-dead'].cursorStall!.current, []);
  assert.deepEqual(rows['cursor-dead'].cursorStall!.history.map(item => item.result), ['unconfirmed']);
  assert.equal(rows['cursor-dead'].cursorStall!.history[0].awakeMs, 900_000);
  assert.deepEqual(rows['cursor-gap'].cursorStall, {
    current: [], history: [{ round: 2, reason: '一次读取长时间没有结束', awakeMs: 2_000, result: 'unconfirmed' }],
  });
  assert.equal(rows['cursor-old'].cursorStall, undefined);
  assert.equal(rows['codex-stall'].cursorStall, undefined);
  assert.doesNotMatch(JSON.stringify(rows['codex-stall']), /一直没有收到首个事件/);
});
