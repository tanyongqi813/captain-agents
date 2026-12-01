import { test } from 'node:test';
import assert from 'node:assert/strict';
import { chmod, mkdir, readFile, readdir, rm, stat, symlink, writeFile } from 'node:fs/promises';
import { spawn } from 'node:child_process';
import { join, resolve } from 'node:path';
import { context, exec, root } from './helpers.ts';
import { effectiveWorkers } from '../src/core/policy.ts';
import { isolationOf, keptWhos, spec, workerDisplay, whos } from '../src/core/roster.ts';
import { claudePath, command, parseResult, resumeCommand, selection } from '../src/core/workers.ts';
import { claudeStateDir, codexPermissions, jobTmpDir, sandbox } from '../src/core/sandbox.ts';
import { claudeCredentialEnvironment, claudeCredentialsDir, claudeCredentialsFile, readClaudeCredentials } from '../src/core/claude-credentials.ts';
import { dispatch } from '../src/core/dispatch.ts';
import { ensurePlatform, evaluate, expectedProbes } from '../src/core/selfcheck.ts';
import { sessionFromOutput, wakeGate } from '../src/core/wake.ts';
import { keepModels, readSettings, writeSettings } from '../src/core/settings.ts';
import { buildView } from '../src/core/view.ts';
import type { Job } from '../src/core/job.ts';

const session = '123e4567-e89b-42d3-a456-426614174000';
function job(who: 'claude-opus' | 'claude-sonnet' = 'claude-opus', ro = false): Job {
  const chosen = selection(`${who}:high`);
  return { id: '1201-1000-claude', batch: 'batch', ...chosen, project: '测试', repo: resolve('/test/repo'), worktree: resolve('/test/repo/worktree'),
    branch: 'xa/test', base: 'abc', mode: ro ? 'read-only' : 'workspace-write', kind: '实现', title: '测试', summary: '测试', state: 'queued', created: new Date().toISOString() };
}

async function credentials(mode: 'relay' | 'api_key' | 'subscription', token = 'fixture-claude-token', baseUrl?: string) {
  await mkdir(claudeCredentialsDir(), { recursive: true, mode: 0o700 });
  await chmod(claudeCredentialsDir(), 0o700);
  await writeFile(claudeCredentialsFile(), JSON.stringify({ schema: 1, mode, ...(baseUrl ? { baseUrl } : {}), token }), { mode: 0o600 });
  await chmod(claudeCredentialsFile(), 0o600);
}

async function loginClaude(home: string, input: string) {
  const child = spawn(process.execPath, [join(root, 'src/cli/cli.ts'), 'login', 'claude'], {
    cwd: root, env: { ...process.env, HOME: home, XAGENTS_HOME: home }, stdio: ['pipe', 'pipe', 'pipe'],
  });
  let stdout = '', stderr = '';
  child.stdout.setEncoding('utf8'); child.stderr.setEncoding('utf8');
  child.stdout.on('data', chunk => stdout += chunk); child.stderr.on('data', chunk => stderr += chunk);
  child.stdin.end(input);
  const code = await new Promise<number | null>((done, fail) => { child.once('error', fail); child.once('close', done); });
  return { code, stdout, stderr };
}

test('Claude 名单、强度和旧设置缺项都按新底线处理', () => {
  assert.equal(isolationOf('claude-opus'), 'claude');
  assert.deepEqual(selection('claude-opus:medium'), { who: 'claude-opus', effort: 'medium', model: 'claude-opus-5-5' });
  assert.deepEqual(selection('claude-sonnet:xhigh'), { who: 'claude-sonnet', effort: 'xhigh', model: 'claude-sonnet-5-5' });
  for (const who of ['claude-opus', 'claude-sonnet']) {
    assert.deepEqual(spec(who).efforts, ['medium', 'high', 'xhigh']);
    assert.throws(() => selection(`${who}:max`));
    assert.throws(() => selection(`${who}:high:fast`), /Claude Code 没有快速版/);
    assert.equal(effectiveWorkers(undefined)[who].enabled, false);
  }
  assert.deepEqual(workerDisplay['claude-opus'], { name: 'Claude Code · Opus', model: 'Claude Opus 5.5', icon: 'claude' });
  assert.deepEqual(workerDisplay['claude-sonnet'], { name: 'Claude Code · Sonnet', model: 'Claude Sonnet 5.5', icon: 'claude' });
});

test('Claude 关着时不能充当最后一位选手，主人打开后可以单独保留', async t => {
  const c = await context(t, false), old = process.env.XAGENTS_HOME; process.env.XAGENTS_HOME = c.home;
  t.after(() => { old === undefined ? delete process.env.XAGENTS_HOME : process.env.XAGENTS_HOME = old; });
  await keepModels('claude', ['claude-opus-5-5']);
  for (const channel of ['codex', 'grok', 'cursor', 'kimi']) await keepModels(channel, []);
  await keepModels('deepseek', ['deepseek-flash']);
  await assert.rejects(keepModels('deepseek', []), /至少保留一位/);
  await writeSettings({ workers: { 'claude-opus': { enabled: true, efforts: ['medium', 'high', 'xhigh'], fast: false } } });
  await keepModels('deepseek', []);
  const read = await readSettings();
  assert.deepEqual(whos.filter(who => !read.models.dropped.includes(who)), ['claude-opus']);
});

test('保存模型选择后关着的两位 Claude 仍留在运行名单和设置页视图', async t => {
  const c = await context(t, false), old = process.env.XAGENTS_HOME; process.env.XAGENTS_HOME = c.home;
  t.after(() => { old === undefined ? delete process.env.XAGENTS_HOME : process.env.XAGENTS_HOME = old; });
  await keepModels('codex', ['gpt-6-astra']);
  assert.deepEqual(keptWhos.filter(who => spec(who).isolation === 'claude'), ['claude-opus', 'claude-sonnet']);
  const view = await buildView({ windows: false, found: async () => true });
  assert.deepEqual(view.roster.filter(row => row.who.startsWith('claude-')).map(row => row.who), ['claude-opus', 'claude-sonnet']);
});

test('xagents login claude 原子写入中转站和 API key，拒绝订阅与不安全输入', async t => {
  const c = await context(t, false), file = join(c.home, 'claude', 'credentials.json');
  for (const [input, message] of [
    ['3\n', /订阅方式要先能查到用量才开放/],
    ['1\nhttp://relay.example.invalid/v1\nrelay-token\n', /xagents login claude/],
    ['2\n\n', /xagents login claude/],
    ['2\nbad token\n', /xagents login claude/],
  ] as const) {
    const result = await loginClaude(c.home, input);
    assert.equal(result.code, 1); assert.match(result.stderr, message);
    await assert.rejects(readFile(file), { code: 'ENOENT' });
  }
  const relay = await loginClaude(c.home, '1\nhttps://relay.example.invalid/v1\nrelay-token\n');
  assert.equal(relay.code, 0, relay.stderr); assert.match(relay.stdout, /Claude Code 登录已保存/);
  assert.doesNotMatch(relay.stdout + relay.stderr, /relay-token/);
  assert.equal((await stat(join(c.home, 'claude'))).mode & 0o777, 0o700);
  assert.equal((await stat(file)).mode & 0o777, 0o600);
  assert.deepEqual(JSON.parse(await readFile(file, 'utf8')), { schema: 1, mode: 'relay', baseUrl: 'https://relay.example.invalid/v1', token: 'relay-token' });
  const api = await loginClaude(c.home, '2\napi-token\n');
  assert.equal(api.code, 0, api.stderr); assert.doesNotMatch(api.stdout + api.stderr, /api-token/);
  assert.deepEqual(JSON.parse(await readFile(file, 'utf8')), { schema: 1, mode: 'api_key', token: 'api-token' });
  assert.deepEqual((await readdir(join(c.home, 'claude'))).sort(), ['credentials.json']);
});

test('Claude 命令参数、状态和临时目录逐项对齐实测结论', async t => {
  const c = await context(t, false), oldHome = process.env.XAGENTS_HOME, oldFake = process.env.XAGENTS_FAKE_WORKER, oldClaude = process.env.XAGENTS_CLAUDE;
  process.env.XAGENTS_HOME = c.home; process.env.XAGENTS_FAKE_WORKER = join(root, 'test/fixtures/worker.ts'); process.env.XAGENTS_CLAUDE = join(c.temp, 'claude-fixture');
  t.after(() => {
    for (const [key, value] of Object.entries({ XAGENTS_HOME: oldHome, XAGENTS_FAKE_WORKER: oldFake, XAGENTS_CLAUDE: oldClaude })) value === undefined ? delete process.env[key] : process.env[key] = value;
  });
  const writable = await command(job(), '保留空格、引号和 $() 的题目', { denyReadExtra: [] });
  const state = claudeStateDir(job()), tmp = jobTmpDir(job());
  assert.equal(claudePath(), join(c.temp, 'claude-fixture'));
  assert.deepEqual(writable.env, { CLAUDE_CODE_TMPDIR: tmp, CLAUDE_CONFIG_DIR: state, TMPDIR: tmp,
    CLAUDE_CODE_SUBPROCESS_ENV_SCRUB: '1', CLAUDE_CODE_DISABLE_NONESSENTIAL_TRAFFIC: '1' });
  assert.equal(writable.login, 'claude'); assert.equal(writable.stdin, 'ignore');
  const start = writable.args.indexOf(claudePath());
  assert.deepEqual(writable.args.slice(start), [claudePath(), '-p', '保留空格、引号和 $() 的题目', '--output-format', 'json', '--model', 'claude-opus-5-5', '--effort', 'high',
    '--permission-mode', 'acceptEdits', '--allowedTools', 'Bash Edit Write Read', '--permission-prompts', 'none']);
  const readonly = await command(job('claude-sonnet', true), '只读', { denyReadExtra: [] });
  assert.equal(readonly.args[readonly.args.indexOf('--allowedTools') + 1], 'Bash Read');
  assert.ok(!readonly.args[readonly.args.indexOf('--allowedTools') + 1].includes('Edit'));
  const fresh = await command(job(), '第 2 轮续接提示词', { denyReadExtra: [] });
  const resumed = resumeCommand({ ...job(), command: fresh, session, resume: { round: 2, prompt: 'prompt-r2.md' } });
  assert.equal(resumed.args[resumed.args.indexOf('--resume') + 1], session);
  assert.equal(resumed.args[resumed.args.indexOf('-p') + 1], '第 2 轮续接提示词');
  assert.equal(resumed.env.CLAUDE_CONFIG_DIR, writable.env.CLAUDE_CONFIG_DIR);
  assert.throws(() => resumeCommand({ ...job(), command: fresh, resume: { round: 2, prompt: 'prompt-r2.md' } }), /没有取到这位选手的会话号/);
  assert.throws(() => resumeCommand({ ...job(), command: { ...fresh, args: fresh.args.filter(arg => arg !== '-p') }, session, resume: { round: 2, prompt: 'prompt-r2.md' } }), /Claude Code 命令不是预期/);
  for (const dir of [state, tmp]) assert.ok((await stat(dir)).isDirectory());
});

test('Claude 凭据只转成本次进程环境，格式、链接和过宽权限都拒绝', async t => {
  const c = await context(t, false), old = process.env.XAGENTS_HOME; process.env.XAGENTS_HOME = c.home;
  t.after(() => { old === undefined ? delete process.env.XAGENTS_HOME : process.env.XAGENTS_HOME = old; });
  await credentials('relay', 'relay-token', 'https://relay.example.invalid/v1');
  const relay = await readClaudeCredentials();
  assert.deepEqual(claudeCredentialEnvironment(relay), { ANTHROPIC_BASE_URL: 'https://relay.example.invalid/v1', ANTHROPIC_AUTH_TOKEN: 'relay-token' });
  await credentials('api_key', 'api-token');
  assert.deepEqual(claudeCredentialEnvironment(await readClaudeCredentials()), { ANTHROPIC_API_KEY: 'api-token' });
  await chmod(claudeCredentialsFile(), 0o644); await assert.rejects(readClaudeCredentials(), /xagents login claude/);
  await rm(claudeCredentialsFile()); const target = join(c.temp, 'credentials-target.json');
  await writeFile(target, JSON.stringify({ schema: 1, mode: 'api_key', token: 'linked-token' }), { mode: 0o600 });
  await symlink(target, claudeCredentialsFile()); await assert.rejects(readClaudeCredentials(), /xagents login claude/);
  await rm(claudeCredentialsFile()); await writeFile(claudeCredentialsFile(), '{bad', { mode: 0o600 });
  await assert.rejects(readClaudeCredentials(), /xagents login claude/);
});

test('Claude 专用模板的可写、禁读和官方/中转网络名单正确，其他隔离也读不到凭据', async t => {
  const c = await context(t, false), old = process.env.XAGENTS_HOME; process.env.XAGENTS_HOME = c.home;
  t.after(() => { old === undefined ? delete process.env.XAGENTS_HOME : process.env.XAGENTS_HOME = old; });
  const project = { denyReadExtra: [] };
  await credentials('relay', 'relay-token', 'https://relay.example.invalid/v1');
  const relay = await sandbox(job(), project);
  assert.deepEqual(relay.network?.allowedDomains, ['relay.example.invalid']);
  assert.deepEqual(relay.filesystem.allowWrite, [job().worktree, claudeStateDir(job()), jobTmpDir(job())]);
  for (const path of ['~/.claude', '~/.claude.json', claudeCredentialsDir()]) assert.ok(relay.filesystem.denyRead.includes(path), path);
  const ro = await sandbox(job('claude-opus', true), project);
  assert.ok(!ro.filesystem.allowWrite.includes(job().worktree)); assert.ok(ro.filesystem.allowWrite.includes(claudeStateDir(job())));
  await credentials('api_key', 'api-token');
  assert.deepEqual((await sandbox(job(), project)).network?.allowedDomains, ['api.anthropic.com']);
  for (const who of ['grok', 'cursor-grok', 'kimi'] as const) assert.ok((await sandbox({ ...job(), who } as Job, project)).filesystem.denyRead.includes(claudeCredentialsDir()), who);
  assert.ok(codexPermissions({ ...job(), who: 'codex' }, project, undefined, false, () => true).includes(`${JSON.stringify(claudeCredentialsDir())}="deny"`));
});

test('无凭据、不安全凭据、订阅方式和主人关闭都在登记与启动前拒绝', async t => {
  const c = await context(t), old = process.env.XAGENTS_HOME; process.env.XAGENTS_HOME = c.home;
  t.after(() => { old === undefined ? delete process.env.XAGENTS_HOME : process.env.XAGENTS_HOME = old; });
  assert.equal((await c.add()).code, 0);
  let starts = 0;
  for (const force of [false, true]) await assert.rejects(dispatch(c.task, { who: ['claude-opus:high'], summary: '主人关闭拒绝', force }, async () => { starts++; }), /主人在设置里关掉/);
  await writeSettings({ workers: { 'claude-opus': { enabled: true, efforts: ['medium', 'high', 'xhigh'], fast: false } } });
  await assert.rejects(dispatch(c.task, { who: ['claude-opus:high'], summary: '无凭据拒绝' }, async () => { starts++; }), /xagents login claude/);
  await mkdir(claudeCredentialsDir(), { recursive: true, mode: 0o700 }); await chmod(claudeCredentialsDir(), 0o700);
  await writeFile(claudeCredentialsFile(), JSON.stringify({ schema: 1, mode: 'api_key', token: 'unsafe' }), { mode: 0o644 });
  await assert.rejects(dispatch(c.task, { who: ['claude-opus:high'], summary: '过宽凭据拒绝' }, async () => { starts++; }), /xagents login claude/);
  await credentials('subscription');
  await assert.rejects(dispatch(c.task, { who: ['claude-opus:high'], summary: '订阅拒绝' }, async () => { starts++; }), /订阅方式要先能查到用量才开放/);
  assert.equal(starts, 0); assert.deepEqual(await c.jobs(), []); assert.deepEqual(await readdir(join(c.home, 'jobs')), []);
});

test('替身 Claude 能派、能收报告和会话号，令牌不进任务记录或日志', async t => {
  const c = await context(t), oldHome = process.env.XAGENTS_HOME, oldFake = process.env.XAGENTS_FAKE_WORKER;
  process.env.XAGENTS_HOME = c.home;
  const fake = join(c.temp, 'fake-claude.mjs');
  await writeFile(fake, `import {writeFileSync} from 'node:fs'; import {dirname,join} from 'node:path';
const args=process.argv.slice(2),dir=dirname(process.env.CLAUDE_CODE_TMPDIR);
writeFileSync(join(dir,'claude-observed.json'),JSON.stringify({args,base:process.env.ANTHROPIC_BASE_URL,token:process.env.ANTHROPIC_AUTH_TOKEN,api:process.env.ANTHROPIC_API_KEY??null,config:process.env.CLAUDE_CONFIG_DIR,tmp:process.env.TMPDIR,scrub:process.env.CLAUDE_CODE_SUBPROCESS_ENV_SCRUB,traffic:process.env.CLAUDE_CODE_DISABLE_NONESSENTIAL_TRAFFIC}));
console.log(JSON.stringify({result:'## 结论\\nClaude 替身完成。',session_id:${JSON.stringify(session)},is_error:false,total_cost_usd:0.25,usage:{input_tokens:30,cache_read_input_tokens:60,cache_creation_input_tokens:10,output_tokens:12}}));`);
  process.env.XAGENTS_FAKE_WORKER = fake;
  t.after(() => { oldHome === undefined ? delete process.env.XAGENTS_HOME : process.env.XAGENTS_HOME = oldHome; oldFake === undefined ? delete process.env.XAGENTS_FAKE_WORKER : process.env.XAGENTS_FAKE_WORKER = oldFake; });
  assert.equal((await c.add()).code, 0); await credentials('relay', 'fixture-secret-token', 'https://relay.example.invalid/v1');
  await writeSettings({ workers: { 'claude-opus': { enabled: true, efforts: ['medium', 'high', 'xhigh'], fast: false } } });
  const [queued] = await dispatch(c.task, { project: '测试', who: ['claude-opus:high'], summary: 'Claude 替身完成任务' }, async () => {});
  assert.equal(queued.state, 'queued'); assert.doesNotMatch(JSON.stringify(queued), /fixture-secret-token/);
  const run = await exec(process.execPath, ['--input-type=module', '-e', `import {runWorker} from ${JSON.stringify(new URL('../src/core/runner.ts', import.meta.url).href)}; await runWorker(${JSON.stringify(queued.id)});`], root,
    { ...process.env, XAGENTS_HOME: c.home, XAGENTS_FAKE_WORKER: fake });
  assert.equal(run.code, 0, run.stderr);
  const done = (await c.jobs()).find(row => row.id === queued.id)!;
  assert.equal(done.state, 'done'); assert.equal(done.usage?.read, 100); assert.equal(done.usage?.cached, 60); assert.equal(done.usage?.cacheWrite, 10); assert.equal(done.usage?.costUsd, 0.25);
  const dir = join(c.home, 'jobs', queued.id), raw = await readFile(join(dir, 'run.log'), 'utf8');
  assert.match(await readFile(join(dir, 'report.md'), 'utf8'), /Claude 替身完成/);
  assert.equal(sessionFromOutput(done.who, raw), session);
  const observed = JSON.parse(await readFile(join(dir, 'claude-observed.json'), 'utf8'));
  assert.equal(observed.base, 'https://relay.example.invalid/v1'); assert.equal(observed.token, 'fixture-secret-token'); assert.equal(observed.api, null);
  assert.equal(observed.scrub, '1'); assert.equal(observed.traffic, '1'); assert.equal(observed.tmp, jobTmpDir(done)); assert.equal(observed.config, claudeStateDir(done));
  assert.doesNotMatch(await readFile(join(dir, 'job.json'), 'utf8'), /fixture-secret-token/); assert.doesNotMatch(raw, /fixture-secret-token/);
});

test('Claude JSON 取报告、用量、成本和失败标记，Windows 仍明确拒绝', async () => {
  const raw = JSON.stringify({ result: '完成', session_id: session, is_error: false, total_cost_usd: 0.5,
    usage: { input_tokens: 2, cache_read_input_tokens: 3, cache_creation_input_tokens: 4, output_tokens: 5 } });
  assert.deepEqual(parseResult('claude-opus', raw).usage, { read: 9, cached: 3, out: 5, cacheWrite: 4, costUsd: 0.5 });
  assert.equal(parseResult('claude-opus', raw).report, '完成'); assert.equal(sessionFromOutput('claude-opus', raw), session);
  assert.equal(parseResult('claude-opus', JSON.stringify({ result: '失败', is_error: true })).failed, true);
  assert.throws(() => ensurePlatform(['claude'], true), /Windows 上暂时不能派/);
});

test('Claude 通过续接入口的通用门禁', async t => {
  const c = await context(t, false), oldHome = process.env.XAGENTS_HOME, oldFake = process.env.XAGENTS_FAKE_WORKER;
  process.env.XAGENTS_HOME = c.home; process.env.XAGENTS_FAKE_WORKER = join(root, 'test/fixtures/worker.ts');
  t.after(() => { oldHome === undefined ? delete process.env.XAGENTS_HOME : process.env.XAGENTS_HOME = oldHome; oldFake === undefined ? delete process.env.XAGENTS_FAKE_WORKER : process.env.XAGENTS_FAKE_WORKER = oldFake; });
  await mkdir(join(c.home, 'cache')); await mkdir(join(c.home, 'jobs'));
  await writeFile(join(c.home, 'cache/quota.json'), JSON.stringify({ queriedAt: new Date().toISOString(), providers: ['codex', 'grok', 'cursor', 'kimi'].map(icon => ({ name: icon, icon, plan: null, bars: [], at: null, error: '测试替身' })) }));
  await writeSettings({ workers: { 'claude-opus': { enabled: true, efforts: ['medium', 'high', 'xhigh'], fast: false } } });
  assert.equal(await wakeGate(selection('claude-opus:high')), null);
});

test('Claude 自检要求状态目录可写，主人配置和平台凭据都读不到', () => {
  const names = expectedProbes('claude', false);
  for (const name of ['claude-state', 'login-claude-user', 'login-claude-platform']) assert.ok(names.includes(name), name);
  const probes = names.map(name => ({ name, outcome: (['worktree', 'tmpdir', 'claude-state'].includes(name) ? 'allowed' : 'denied') as 'allowed' | 'denied', reason: '测试' }));
  assert.equal(evaluate([{ isolation: 'claude', probes }], undefined, false, ['claude']).ok, true);
  for (const name of ['claude-state', 'login-claude-user', 'login-claude-platform']) {
    const changed = structuredClone(probes), probe = changed.find(row => row.name === name)!;
    probe.outcome = probe.outcome === 'allowed' ? 'denied' : 'allowed';
    assert.equal(evaluate([{ isolation: 'claude', probes: changed }], undefined, false, ['claude']).ok, false);
  }
  const old = process.env.XAGENTS_CLAUDE;
  process.env.XAGENTS_CLAUDE = join(root, '.missing-claude-for-selfcheck-test');
  try {
    const codex = expectedProbes('codex', false).map(name => ({ name, outcome: (['worktree', 'tmpdir'].includes(name) ? 'allowed' : 'denied') as 'allowed' | 'denied', reason: '测试' }));
    assert.equal(evaluate([{ isolation: 'codex', probes: codex }], undefined, false, ['codex']).ok, true);
    assert.equal(evaluate([{ isolation: 'codex', probes: codex.filter(row => row.name !== 'login-claude-platform') }], undefined, false, ['codex']).ok, false);
  } finally { old === undefined ? delete process.env.XAGENTS_CLAUDE : process.env.XAGENTS_CLAUDE = old; }
});
