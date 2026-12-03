import { fileURLToPath } from 'node:url';
import { test } from 'node:test';
import { spawn } from 'node:child_process';
import type { TestContext } from 'node:test';
import assert from 'node:assert/strict';
import { access, mkdir, readFile, realpath, rename, writeFile, readdir } from 'node:fs/promises';
import { join } from 'node:path';
import { context, until, upgradeAutopilotFixture, exec } from './helpers.ts';
import { ensureHome } from '../src/core/paths.ts';
import { addProject } from '../src/core/project.ts';
import { aiAttempts, autopilotDir, createAutopilot, exceededBudget, parseRun, readAutopilot, updateAutopilot } from '../src/core/autopilot.ts';
import { stepAutopilot, stopAutopilot, runAutopilot, startByDispatch, findInJobs } from '../src/core/autopilot-engine.ts';
import type { AutopilotDeps } from '../src/core/autopilot-engine.ts';
import { readJob, updateJob } from '../src/core/job.ts';
import { jobDir } from '../src/core/paths.ts';
import { capsuleFingerprint } from '../src/core/task-plan.ts';
import { LEAD_EVIDENCE_OPEN, LEAD_EVIDENCE_CLOSE, LEAD_REVIEW_OPEN, LEAD_REVIEW_CLOSE } from '../src/core/lead-review.ts';
import { readSettings, writeSettings, setNetworkAllowed, keepModels } from '../src/core/settings.ts';
import { publishLeadCorrection } from '../src/core/lead-capsule.ts';
import { makeLeadDecision, consumeOfflineLeadCorrection, leadPacket, currentLeadCapsule } from '../src/core/lead-runtime.ts';
import { alive } from '../src/core/platform.ts';
import { selection } from '../src/core/workers.ts';
import { spec } from '../src/core/roster.ts';
import { writeClaudeCredentials } from '../src/core/claude-credentials.ts';
import { stop as stopJob } from '../src/core/commands.ts';
import { consumeOwnerNotices, readOwnerNotices } from '../src/core/owner-notifications.ts';
import { captureAutopilotPatch } from '../src/core/autopilot-worktree.ts';
import { preparePlanningSnapshot } from '../src/core/plan-dispatch.ts';
import { readPlanningSnapshot, writePlanningSnapshot, MAX_PLANNING_FILE_BYTES } from '../src/core/planning-snapshot.ts';

test('快照尺寸：转义后超限先拒绝，可接受正文冷重读一致', async t => {
  const c = await context(t);
  const previousHome = process.env.XAGENTS_HOME;
  process.env.XAGENTS_HOME = c.temp;
  t.after(() => { if (previousHome === undefined) delete process.env.XAGENTS_HOME; else process.env.XAGENTS_HOME = previousHome; });
  const input = { project: c.temp, base: 'a'.repeat(40), transaction: 'size-test', rel: 'capsule.md', text: '\u0000'.repeat(MAX_PLANNING_FILE_BYTES) };
  await assert.rejects(writePlanningSnapshot(input), /序列化文件过大/);
  input.text = '\u0000'.repeat(170000);
  const digest = await writePlanningSnapshot(input);
  assert.equal((await readPlanningSnapshot({ ...input, digest })).text, input.text);
});

// 全流程真实子进程，唯一模型通道是临时文件中的离线假选手。
const worker = `import {readFileSync,writeFileSync} from 'node:fs';
import {dirname,join} from 'node:path';
const args=process.argv.slice(2), claude=args[args.indexOf('--output-format')+1]==='json';
const final=args[args.indexOf('-o')+1], dir=dirname(claude?process.env.CLAUDE_CODE_TMPDIR:final);
const prompt=claude?args[args.indexOf('-p')+1]:readFileSync(0,'utf8'), job=JSON.parse(readFileSync(join(dir,'job.json'),'utf8'));
writeFileSync(join(dir,'observed-prompt.md'),prompt);
let report='outcome: completed\\nverification: fake-only';
if(job.autopilotRole==='reviewer'){
 const data=JSON.parse(prompt.split('<<<XAGENTS-LEAD-EVIDENCE>>>')[1].split('<<<XAGENTS-LEAD-EVIDENCE-END>>>')[0]);
 const action=process.env.XA_LEAD_ACTION||'accept';
 const body={schema:1,action,reason:'离线替身复审结论',...data.binding};
 if(action==='correct')body.change={goal:'只修正 base.txt',acceptance:['定向验证通过']};
 if(action==='split')body.nodes=[{id:'one',title:'第一步',goal:'只改 base.txt',acceptance:'检查通过',deps:[]},{id:'two',title:'第二步',goal:'复核 base.txt',acceptance:'检查通过',deps:['one']}];
 if(action==='stale'){body.action='accept';body.candidate='b'.repeat(64);}
 report=action==='legacy'?'## 结论\\n通过':'<<<XAGENTS-LEAD-REVIEW>>>\\n'+JSON.stringify(body)+'\\n<<<XAGENTS-LEAD-END>>>';
}else if(process.env.XA_LEAD_NO_CHANGE!=='1'){writeFileSync(join(process.cwd(),'base.txt'),'已完成本轮修改\\n');}
if(claude){
 console.log(JSON.stringify({result:report,session_id:'fake-claude-lead',is_error:false,usage:{input_tokens:40,cache_read_input_tokens:60,output_tokens:12}}));
}else{
 console.log(JSON.stringify({type:'thread.started',thread_id:'fake-lead-session'}));
 writeFileSync(final,report);
 console.log(JSON.stringify({type:'turn.completed',usage:{input_tokens:100,cached_input_tokens:60,output_tokens:12}}));
}
if(job.autopilotRole==='reviewer'&&process.env.XA_LEAD_REVIEW_PAUSE==='1')setInterval(()=>{},1000);
if(job.autopilotRole==='writer'&&process.env.XA_LEAD_WRITER_FAIL==='1')process.exitCode=1;
if(job.autopilotRole==='reviewer'&&process.env.XA_LEAD_REVIEW_FAIL==='1')process.exitCode=1;
`;
async function world(t: TestContext, options: { action?: string; writerFail?: boolean; writerNoChange?: boolean; reviewerFail?: boolean; reviewerPause?: boolean; reviewer?: string; verify?: string[]; lead?: boolean; policy?: string; canonical?: boolean; fallbackWriters?:string[]; splitFiles?:boolean; created?: Date } = {}) {
  const c = await context(t), fake = join(c.temp, 'lead-worker.mjs'); await writeFile(fake, worker);
  const env: NodeJS.ProcessEnv = { ...c.env, XAGENTS_FAKE_WORKER: fake, XA_LEAD_ACTION: options.action ?? 'accept', XA_LEAD_WRITER_FAIL: options.writerFail ? '1' : '0', XA_LEAD_REVIEW_FAIL: options.reviewerFail ? '1' : '0', XA_LEAD_NO_CHANGE: options.writerNoChange ? '1' : '0', XA_LEAD_REVIEW_PAUSE: options.reviewerPause ? '1' : '0' };
  const names = Object.keys(env).filter(k => process.env[k] !== env[k]);
  const saved = new Map(names.map(k => [k, process.env[k]]));
  for (const k of names) if (env[k] === undefined) delete process.env[k]; else process.env[k] = env[k];
  t.after(() => { for (const [k, v] of saved) if (v === undefined) delete process.env[k]; else process.env[k] = v; });
  await ensureHome(); await mkdir(join(c.repo, 'docs/tasks'), { recursive: true });
  await writeFile(join(c.repo, '.gitignore'), '.worktrees/\n');
  await writeFile(join(c.repo, 'docs/TASK_LIST.md'), '| ID | 标题 | 状态 | 优先级 | 难度 | 前置任务 |\n|---|---|---|---|---|---|\n| [TASK-001](tasks/TASK-001.md) | 实现 | READY | P1 | High | 无 |\n');
  await writeFile(join(c.repo, 'docs/tasks/TASK-001.md'), '# TASK-001：实现\n\n- 状态：`READY`\n- 优先级：`P1`\n- 难度等级：`High`\n- 前置任务：无\n\n## 业务结果\n\n完成本轮修改。\n\n## 验收标准\n\n1. 基线文件正确。\n\n## 架构设计\n\n不能下发的整份规划背景。\n');
  await upgradeAutopilotFixture(c.repo);
  if (options.canonical) {
    const spec = join(c.repo, 'docs/tasks/TASK-001.md');
    await writeFile(spec, (await readFile(spec, 'utf8')).replace(/^- (?:状态|优先级|难度等级|前置任务)：[^\n]*\n/gm, ''));
  }
  const capsulePath = join(c.repo, 'docs/execution/TASK-001/attempt-01.md');
  const cap = (await readFile(capsulePath, 'utf8')).replace(/## 修改白名单\n[\s\S]*?(?=\n## )/, '## 修改白名单\n\n- `base.txt`\n- max_modified_files: `1`\n');
  const actualCap=options.splitFiles?cap.replace('- `base.txt`\n- max_modified_files: `1`','- `base.txt`\n- `part.txt`\n- max_modified_files: `2`'):cap;
  if(options.splitFiles)await writeFile(join(c.repo,'part.txt'),'base\n');
  await writeFile(capsulePath, actualCap);
  await c.git(['add', '.']); await c.git(['commit', '-m', 'offline lead fixture']);
  const head = await c.git(['rev-parse', 'HEAD']);
  await addProject('demo', c.repo, { worktreeRoot: '.worktrees', verify: options.verify ?? ['node -e "process.exit(0)"'] });
  if (options.reviewer === 'claude-opus:high') {
    await writeClaudeCredentials({ schema: 1, mode: 'api_key', token: 'offline-claude-fixture' });
    await writeSettings({ workers: { 'claude-opus': { enabled: true, efforts: ['high'], fast: false } } });
  }
  const run = await createAutopilot({ project: 'demo', taskId: 'TASK-001', who: ['codex:high'], reviewer: options.reviewer ?? 'codex-luna:high', leadReview: options.lead !== false, policy: options.policy ?? 'long', ...(options.fallbackWriters?{fallbackWriters:options.fallbackWriters}:{}) }, options.created);
  return { ...c, env, run, cap:actualCap, capsulePath, head };
}
async function next(id: string, deps: AutopilotDeps = {}) {
  await stepAutopilot(id, deps);
  const run = await readAutopilot(id);
  if (run.action?.jobs?.length) await until(async () => Promise.all(run.action!.jobs!.map(readJob)), jobs => jobs.every(j => !['queued', 'running'].includes(j.state)), 20_000);
  return readAutopilot(id);
}
async function finish(id: string, deps: AutopilotDeps = {}, limit = 12) {
  for (let i = 0; i < limit; i++) { const run = await next(id, deps); if (['completed', 'needs_owner', 'stopped'].includes(run.state)) return run; }
  return assert.fail('新负责人流程没有有界结束');
}
async function reviewerEvidence(id: string) {
  const run = await readAutopilot(id), job = run.flow!.reviews.at(-1)!.jobs![0];
  const prompt = await readFile(join(jobDir(job), 'observed-prompt.md'), 'utf8');
  return { prompt, data: JSON.parse(prompt.split(LEAD_EVIDENCE_OPEN)[1].split(LEAD_EVIDENCE_CLOSE)[0]) };
}

for (const mode of ['switch', 'changed', 'exhausted', 'network', 'job-network', 'network-after', 'job-network-after', 'network-late', 'network-find', 'policy', 'policy-after', 'budget-after', 'policy-found'] as const) test(`负责人运行：有序写手离线回退 ${mode}`, async t => {
  const c = await world(t, { action: 'handoff', canonical: true, writerFail: true, writerNoChange: mode !== 'changed' });
  await next(c.run.id); await next(c.run.id); await next(c.run.id);
  const pending = await readAutopilot(c.run.id), original = pending.attempts[0].jobs![0];
  await until(async () => { const j = await readJob(original); return !alive(j.pid) && !alive(j.workerPid) && !alive(j.setupPid); }, Boolean, 5000);
  // 显式离线平台分类夹具；不把任意非零退出在产品中自动改成process_error。
  await updateJob(original, j => { j.termination = 'process_error'; delete j.queuedBy; });
  if (mode === 'network') await updateAutopilot(pending.id, r => { r.network = true; }); // 仅临时记录负例，不启动联网进程。
  if (mode === 'job-network') await updateJob(original, j => { j.network = true; });
  if (mode === 'policy') { const settings = await readSettings(); await writeSettings({ workers: { ...settings.workers, grok: { ...settings.workers.grok, enabled: false } } }); }
  const template = await readJob(original), fresh = `${original}-handoff`, observed = join(c.temp, 'handoff-prompt');
  const order = mode === 'exhausted' ? ['codex:high'] : ['codex:high', 'grok:high']; let starts = 0;
  const deps: AutopilotDeps = { offlineWriterHandoff: true, flow: { offlineHandoff: { order } },
    find: async (_run, a) => { try { return (await readJob(fresh)).autopilot?.token === a.token ? [fresh] : null; } catch { return null; } },
    start: async intent => {
      starts++; assert.deepEqual(intent.who, ['grok:high']); assert.equal(intent.prompt, c.cap);
      const child = spawn(process.execPath, ['--input-type=module', '-e', `import {readFileSync,writeFileSync} from 'node:fs';writeFileSync(${JSON.stringify(observed)},readFileSync(0,'utf8'));setInterval(()=>{},1000);`], { cwd: template.worktree, stdio: ['pipe', 'ignore', 'ignore'] });
      t.after(async () => { if (child.exitCode === null && child.signalCode === null) { const ended = new Promise<void>(resolve => child.once('exit', () => resolve())); child.kill(); await ended; } });
      child.stdin.end(intent.prompt); await until(async () => readFile(observed, 'utf8').catch(() => ''), text => text === c.cap, 5000);
      await mkdir(jobDir(fresh)); await writeFile(join(jobDir(fresh), 'job.json'), JSON.stringify({ ...template, ...selection(intent.who[0]), id: fresh,
        state: 'running', pid: child.pid, workerPid: undefined, setupPid: undefined, queuedBy: undefined, ended: undefined, exit: undefined, termination: undefined,
        autopilot: { run: intent.run, token: intent.token } }));
      throw new Error('fixture: handoff started before save');
    } };
  if (mode === 'network-late') deps.flow!.capture = async (run, role) => { const hash = await captureAutopilotPatch(run, role); if (role === 'writer') await updateAutopilot(run.id, r => { r.network = true; }); return hash; };
  const reserved = mode === 'switch' || mode === 'policy-found' || mode === 'network-after' || mode === 'job-network-after' || mode === 'network-find' || mode === 'policy-after' || mode === 'budget-after';
  assert.equal(await stepAutopilot(pending.id, deps), reserved ? 'acted' : 'ended');
  const saved = await readAutopilot(pending.id);
  if (mode === 'policy-after') {
    const settings = await readSettings(); await writeSettings({ workers: { ...settings.workers, grok: { ...settings.workers.grok, enabled: false } } });
    const bytes = await readFile(join(autopilotDir(saved.id), 'run.json'), 'utf8'); let finds = 0;
    await assert.rejects(stepAutopilot(saved.id, { ...deps, find: async () => { finds++; return null; } }), /关掉了/);
    assert.equal(finds, 1); assert.equal(starts, 0); assert.equal(await readFile(join(autopilotDir(saved.id), 'run.json'), 'utf8'), bytes);
  } else if (mode === 'budget-after') {
    await updateAutopilot(saved.id, r => { r.elapsedSeconds = r.policy.minutes * 60; }); let finds = 0;
    assert.equal(await stepAutopilot(saved.id, { ...deps, find: async () => { finds++; return null; } }), 'ended');
    assert.equal(finds, 1, '预算收尾仍查找启动事实以停止可能已存在的任务'); assert.equal(starts, 0);
    const ended = await readAutopilot(saved.id); assert.equal(ended.limit, 'minutes'); assert.equal(ended.state, 'needs_owner');
    assert.deepEqual(ended.writerQueue!.outcomes, saved.writerQueue!.outcomes);
    const bytes = await readFile(join(autopilotDir(saved.id), 'run.json'), 'utf8'); await stepAutopilot(saved.id, deps);
    assert.equal(await readFile(join(autopilotDir(saved.id), 'run.json'), 'utf8'), bytes);
  } else if (mode === 'network-after' || mode === 'job-network-after' || mode === 'network-find') {
    if (mode === 'network-after') await updateAutopilot(saved.id, r => { r.network = true; });
    else if (mode === 'job-network-after') await updateJob(original, j => { j.network = true; });
    let finds = 0;
    const bytes = await readFile(join(autopilotDir(saved.id), 'run.json'), 'utf8');
    await assert.rejects(stepAutopilot(saved.id, { ...deps, find: async () => { finds++; if (mode === 'network-find') await updateAutopilot(saved.id, r => { r.network = true; }); return null; } }), /外部副作用无法确认/);
    assert.equal(finds, mode === 'network-find' ? 1 : 0); assert.equal(starts, 0);
    if (mode !== 'network-find') assert.equal(await readFile(join(autopilotDir(saved.id), 'run.json'), 'utf8'), bytes);
    else { const after = await readAutopilot(saved.id); assert.equal(after.action!.handoff!.stage, 'prepared'); assert.equal(after.action!.token, saved.action!.token); }
  } else if (mode === 'switch' || mode === 'policy-found') {
    assert.equal(saved.ownerEvent, undefined); assert.equal(saved.writerQueue!.index, 1); assert.deepEqual(saved.writerQueue!.order, order);
    assert.equal(saved.writerQueue!.outcomes[0].reason, 'process_error'); assert.deepEqual(saved.who, ['grok:high']);
    await assert.rejects(stepAutopilot(saved.id), /写手切换缺少显式候选授权/);
    await assert.rejects(stepAutopilot(saved.id, deps), /handoff started before save/);
    if (mode === 'policy-found') { const settings = await readSettings(); await writeSettings({ workers: { ...settings.workers, grok: { ...settings.workers.grok, enabled: false } } }); }
    const code = `import {readJob} from ${JSON.stringify(new URL('../src/core/job.ts', import.meta.url).href)};import {stepAutopilot} from ${JSON.stringify(new URL('../src/core/autopilot-engine.ts', import.meta.url).href)};process.stdout.write(await stepAutopilot(${JSON.stringify(saved.id)},{offlineWriterHandoff:true,find:async(r,a)=>(await readJob(${JSON.stringify(fresh)})).autopilot.token===a.token?[${JSON.stringify(fresh)}]:null,start:async()=>{throw new Error('duplicate start')}}));`;
    const cold = await Promise.all([1, 2].map(() => exec(process.execPath, ['--input-type=module', '-e', code], c.repo, c.env)));
    for (const result of cold) { assert.equal(result.code, 0, result.stderr); assert.equal(result.stdout, 'waiting'); }
    assert.equal(starts, 1); assert.equal((await readAutopilot(saved.id)).ownerEvent, undefined);
    assert.deepEqual((await readAutopilot(saved.id)).action!.jobs, [fresh]); assert.equal(await readFile(observed, 'utf8'), c.cap);
  } else {
    assert.equal(saved.state, 'needs_owner'); assert.ok(saved.ownerEvent); assert.equal(starts, 0);
    const bytes = await readFile(join(autopilotDir(saved.id), 'run.json'), 'utf8'); assert.equal(await stepAutopilot(saved.id, deps), 'ended');
    assert.equal(await readFile(join(autopilotDir(saved.id), 'run.json'), 'utf8'), bytes);
  }
  if (mode === 'switch' || mode === 'policy-found' || mode === 'exhausted' || mode === 'budget-after') {
    const sent: string[] = [];
    const noticeDeps = { credentials: async () => ({ webhook: 'https://open.feishu.cn/open-apis/bot/v2/hook/fixture-token-only' }),
      source: async () => [await readAutopilot(saved.id)], request: async (_url: string, body: string) => {
        sent.push(JSON.parse(body).content.text); return { status: 200, body: '{"code":0}' };
      } };
    await consumeOwnerNotices({ ...noticeDeps, credentials: async () => null });
    await Promise.all([consumeOwnerNotices(noticeDeps), consumeOwnerNotices(noticeDeps)]);
    await consumeOwnerNotices(noticeDeps);
    const notices = await readOwnerNotices();
    assert.equal(notices.length, mode === 'switch' || mode === 'policy-found' ? 0 : 1); assert.equal(sent.length, notices.length);
    if (mode === 'exhausted') {
      assert.equal(notices[0].id, saved.ownerEvent); assert.equal(notices[0].state, 'delivered'); assert.equal(notices[0].attempts, 1);
      assert.deepEqual(notices[0].handoff, { end: 'exhausted', tried: [{ writer: 'codex:high', reason: 'process_error' }] });
      assert.match(sent[0], /候选已用尽/); assert.match(sent[0], /codex:high（进程异常退出）/);
      assert.doesNotMatch(sent[0], /fixture-token|report.md|sk-/);
    } else if (mode === 'budget-after') {
      assert.equal(notices[0].id, (await readAutopilot(saved.id)).ownerEvent); assert.equal(notices[0].state, 'delivered'); assert.equal(notices[0].attempts, 1);
      assert.equal(notices[0].budget, 'minutes'); assert.equal(notices[0].handoff!.end, 'stopped');
      assert.match(sent[0], /已停止继续换人/); assert.doesNotMatch(sent[0], /候选已用尽|grok:high/);
      assert.match(sent[0], /codex:high（进程异常退出）/);
    }
  }
  assert.equal((await c.jobs()).length, mode === 'switch' || mode === 'policy-found' ? 3 : 2); assert.equal(await c.git(['rev-parse', 'HEAD']), c.head);
});

for (const mode of ['cold', 'stop', 'patch'] as const) test(`负责人运行：恢复新令牌整合 ${mode}`, async t => {
  const c = await world(t, { action: 'correct', canonical: true });
  await next(c.run.id); await next(c.run.id); await next(c.run.id);
  const pending = await readAutopilot(c.run.id), original = pending.attempts[0].jobs![0], template = await readJob(original);
  await updateJob(original, j => { delete j.session; }); await writeFile(join(jobDir(original), 'run.log'), '');
  const report = await readFile(join(jobDir(pending.action!.jobs![0]), 'report.md'), 'utf8');
  const d = await consumeOfflineLeadCorrection(pending.id, pending.action!.token, report, { mode: 'offline_fixture', prepareStart: true });
  let now = Date.now(), starts = 0;
  const failed = `${original}-old-error`, fresh = `${original}-new-token`, marker = join(c.temp, 'new-token-prompt');
  const deps: AutopilotDeps = { offlinePlanningStart: true, offlinePlanningResume: true, offlinePlanningFallback: true, offlinePlanningRecovery: true, now: () => now,
    usage: async () => ({ read: 11, cached: 2, out: 3 }),
    find: async (_run, a) => { const ids = (await c.jobs()).filter(j => j.autopilot?.token === a.token).map(j => j.id); return ids.length ? ids : null; },
    start: async intent => {
      starts++; const id = starts === 1 ? failed : fresh;
      const child = spawn(process.execPath, ['--input-type=module', '-e', starts === 1 ? 'process.exit(17)' :
        `import {readFileSync,writeFileSync} from 'node:fs';writeFileSync(${JSON.stringify(marker)},readFileSync(0,'utf8'));setInterval(()=>{},1000);`], { stdio: ['pipe', 'ignore', 'ignore'] });
      if (starts === 1) { const exited = new Promise<number | null>(resolve => child.once('exit', resolve)); child.stdin.end(); assert.equal(await exited, 17); }
      else { t.after(async () => { if (child.exitCode === null && child.signalCode === null) { const ended = new Promise<void>(resolve => child.once('exit', () => resolve())); child.kill(); await ended; } }); child.stdin.end(intent.prompt); await until(async () => readFile(marker, 'utf8').catch(() => ''), text => text === d.compilation!.capsules[0].text, 5000); }
      await mkdir(jobDir(id)); await writeFile(join(jobDir(id), 'job.json'), JSON.stringify({ ...template, id, state: starts === 1 ? 'failed' : 'running',
        pid: child.pid, workerPid: undefined, setupPid: undefined, queuedBy: undefined, session: undefined, resume: undefined,
        ended: starts === 1 ? new Date().toISOString() : undefined, exit: starts === 1 ? 17 : undefined,
        termination: starts === 1 ? 'process_error' : undefined, autopilot: { run: intent.run, token: intent.token } }));
      await writeFile(join(jobDir(id), 'report.md'), starts === 1 ? 'original failed evidence' : 'new running evidence');
      if (starts === 2) throw new Error('fixture: recovery started before run save');
      return { jobs: [id] };
    } };
  assert.equal(await stepAutopilot(pending.id, deps), 'acted');
  const waiting = await readAutopilot(pending.id), evidence = structuredClone(waiting.attempts[1]);
  assert.deepEqual(evidence.usage, { read: 11, cached: 2, out: 3 }); assert.equal(evidence.outcome, 'failed'); assert.equal(evidence.patch, waiting.action!.planning!.candidate);
  now = Date.parse(waiting.action!.planning!.restart!.until);
  if (mode === 'stop') { await stopAutopilot(pending.id, deps); assert.equal(await stepAutopilot(pending.id, deps), 'ended'); }
  else if (mode === 'patch') { await writeFile(join(template.worktree!, 'base.txt'), 'changed after recovery wait'); await assert.rejects(stepAutopilot(pending.id, deps), /恢复候选补丁已变化/); }
  else {
    await assert.rejects(stepAutopilot(pending.id, deps), /recovery started before run save/);
    const code = `import {readJob} from ${JSON.stringify(new URL('../src/core/job.ts', import.meta.url).href)};import {stepAutopilot} from ${JSON.stringify(new URL('../src/core/autopilot-engine.ts', import.meta.url).href)};const r=await stepAutopilot(${JSON.stringify(pending.id)},{offlinePlanningStart:true,offlinePlanningResume:true,offlinePlanningFallback:true,offlinePlanningRecovery:true,find:async(r,a)=>(await readJob(${JSON.stringify(fresh)})).autopilot.token===a.token?[${JSON.stringify(fresh)}]:null,start:async()=>{throw new Error('forbidden duplicate start')}});process.stdout.write(r);`;
    const cold = await Promise.all([1, 2].map(() => exec(process.execPath, ['--input-type=module', '-e', code], c.repo, c.env)));
    for (const result of cold) { assert.equal(result.code, 0, result.stderr); assert.equal(result.stdout, 'waiting'); }
    assert.deepEqual((await readAutopilot(pending.id)).action!.jobs, [fresh]);
  }
  assert.deepEqual((await readAutopilot(pending.id)).attempts[1], evidence);
  assert.equal(await readFile(join(jobDir(failed), 'report.md'), 'utf8'), 'original failed evidence');
  assert.equal(starts, mode === 'cold' ? 2 : 1); assert.equal((await c.jobs()).length, mode === 'cold' ? 4 : 3); assert.equal(await c.git(['rev-parse', 'HEAD']), c.head);
});

for (const normal of [false,true]) for (const mode of ['process_error', 'manual', 'alive'] as const) test(`${normal?'正常恢复边界：进程':'负责人运行：规划进程异常恢复'} ${mode}`, async t => {
  const c = await world(t, { action: 'correct', canonical: true });
  await next(c.run.id); await next(c.run.id); await next(c.run.id);
  const pending = await readAutopilot(c.run.id), original = pending.attempts[0].jobs![0], template = await readJob(original);
  await updateJob(original, j => { if (normal) j.session = 'fake-lead-session'; else delete j.session; });
  await writeFile(join(jobDir(original), 'run.log'), '');
  const report = await readFile(join(jobDir(pending.action!.jobs![0]), 'report.md'), 'utf8');
  const d = normal ? await prepareNormalBoundary(pending.id) : await consumeOfflineLeadCorrection(pending.id, pending.action!.token, report, { mode: 'offline_fixture', prepareStart: true });
  let now = Date.now(), starts = 0, refusals = 0;
  const records: { prompt: string; base: string }[] = [];
  const candidate = await readFile(join(template.worktree!, 'base.txt'), 'utf8');
  const deps: AutopilotDeps = { ...(normal?{flow:{correction:{publish:(run,input,owner)=>publishLeadCorrection(run.repo,input,{mode:'offline_fixture',owner})}}}:{offlinePlanningStart:true,offlinePlanningResume:true,offlinePlanningFallback:true,offlinePlanningRecovery:true}), now: () => now,
    find: async (_run, a) => { const jobs = (await c.jobs()).filter(j => j.autopilot?.token === a.token); return jobs.length ? jobs.map(j => j.id) : null; },
    start: async intent => {
      if(normal&&refusals++===0){assert.deepEqual(intent.rounds,[{job:original,round:2}]);return{jobs:[],refusal:{run:intent.run,token:intent.token,kind:'session_unavailable',notStarted:true}};}
      starts++; const id = `${original}-recovery-${starts}`, observed = join(c.temp, `recovery-${starts}.json`);
      assert.equal(intent.mode, 'retry');
      const child = spawn(process.execPath, ['--input-type=module', '-e', `import {readFileSync,writeFileSync} from 'node:fs';writeFileSync(${JSON.stringify(observed)},JSON.stringify({prompt:readFileSync(0,'utf8'),base:readFileSync('base.txt','utf8')}));process.exit(17);`], { cwd: template.worktree!, stdio: ['pipe', 'ignore', 'ignore'] });
      const exited = new Promise<number | null>(resolve => child.once('exit', resolve)); child.stdin.end(intent.prompt); assert.equal(await exited, 17);
      records.push(JSON.parse(await readFile(observed, 'utf8')));
      const blocker = mode === 'alive' ? spawn(process.execPath, ['-e', 'setInterval(()=>{},1000)'], { stdio: 'ignore' }) : undefined;
      if (blocker) t.after(async () => { if (blocker.exitCode === null && blocker.signalCode === null) { const ended = new Promise<void>(resolve => blocker.once('exit', () => resolve())); blocker.kill(); await ended; } });
      await mkdir(jobDir(id)); await writeFile(join(jobDir(id), 'job.json'), JSON.stringify({ ...template, id, state: 'failed', exit: 17,
        ended: new Date().toISOString(), pid: blocker?.pid ?? child.pid, workerPid: undefined, setupPid: undefined, queuedBy: undefined, session: undefined, resume: undefined,
        termination: mode === 'manual' ? 'manual' : 'process_error', autopilot: { run: intent.run, token: intent.token } }));
      return { jobs: [id] };
    } };
  if(normal)assert.equal(Object.keys(deps).some(k=>k.startsWith('offline')),false);
  if(normal)assert.equal(await stepAutopilot(pending.id,deps),'waiting');
  assert.equal(await stepAutopilot(pending.id, deps), mode === 'process_error' ? 'acted' : 'ended');
  if (mode === 'process_error') {
    const waiting = await readAutopilot(pending.id); assert.equal(waiting.nodes[0].retries, 1);
    assert.equal(waiting.action!.planning!.restart!.job, `${original}-recovery-1`);
    assert.equal(waiting.attempts[1].outcome, 'failed');
    assert.equal(await stepAutopilot(pending.id, deps), 'waiting'); assert.equal(starts, 1);
    now = Date.parse(waiting.action!.planning!.restart!.until);
    assert.equal(await stepAutopilot(pending.id, deps), 'ended');
  }
  assert.equal(await stepAutopilot(pending.id, deps), 'ended');
  const saved = await readAutopilot(pending.id); assert.equal(saved.state, 'needs_owner');
  assert.equal(starts, mode === 'process_error' ? 2 : 1);
  if (mode === 'alive') assert.equal(JSON.parse(await readFile(join(c.repo,'docs/.planning-transaction.json'),'utf8')).lease.state,'running','活worker不能释放项目归属');
  assert.equal((await c.jobs()).length, starts + 2); assert.equal(await c.git(['rev-parse', 'HEAD']), c.head);
  for (const record of records) { assert.equal(record.prompt, d.compilation!.capsules[0].text); assert.equal(record.base, candidate); }
});

for (const normal of [false,true]) for (const mode of ['retry', 'again', 'unknown', 'wrong'] as const) test(`${normal?'正常恢复边界：限流':'负责人运行：规划限流退避'} ${mode}`, async t => {
  const c = await world(t, { action: 'correct', canonical: true });
  await next(c.run.id); await next(c.run.id); await next(c.run.id);
  const pending = await readAutopilot(c.run.id), original = pending.attempts[0].jobs![0];
  const report = await readFile(join(jobDir(pending.action!.jobs![0]), 'report.md'), 'utf8');
  if(normal){await updateJob(original,j=>{j.session='fake-lead-session';});await writeFile(join(jobDir(original),'run.log'),'');}
  const d = normal ? await prepareNormalBoundary(pending.id) : await consumeOfflineLeadCorrection(pending.id, pending.action!.token, report, { mode: 'offline_fixture', prepareStart: true });
  const fresh = `${original}-backoff`, output = join(c.temp, 'backoff-prompt'), template = await readJob(original);
  let now = Date.now(), calls = 0, workers = 0, refusals = 0;
  const deps: AutopilotDeps = { ...(normal?{flow:{correction:{publish:(run,input,owner)=>publishLeadCorrection(run.repo,input,{mode:'offline_fixture',owner})}}}:{offlinePlanningStart:true,offlinePlanningBackoff:true}), now: () => now,
    find: async (_run, a) => { try { return (await readJob(fresh)).autopilot?.token === a.token ? [fresh] : null; } catch { return null; } },
    start: async intent => {
      if(normal&&refusals++===0){assert.deepEqual(intent.rounds,[{job:original,round:2}]);return{jobs:[],refusal:{run:intent.run,token:intent.token,kind:'session_unavailable',notStarted:true}};}
      calls++;
      if (mode === 'unknown') throw new Error('rate_limit exceeded but startup unknown');
      if (calls === 1 || mode === 'again') {
        // 离线准入进程只输出已知未启动收据；它不是模型worker。
        const receipt = { run: intent.run, token: mode === 'wrong' ? 'wrong-token' : intent.token, kind: 'rate_limited', notStarted: true };
        const admission = await exec(process.execPath, ['--input-type=module', '-e', `process.stdout.write(${JSON.stringify(JSON.stringify(receipt))});`], c.repo, c.env);
        assert.equal(admission.code, 0); return { jobs: [], refusal: JSON.parse(admission.stdout) };
      }
      workers++;
      const child = spawn(process.execPath, ['--input-type=module', '-e', `import {readFileSync,writeFileSync} from 'node:fs';writeFileSync(${JSON.stringify(output)},readFileSync(0,'utf8'));setInterval(()=>{},1000);`], { stdio: ['pipe', 'ignore', 'ignore'] });
      t.after(async () => { if (child.exitCode === null && child.signalCode === null) { const ended = new Promise<void>(resolve => child.once('exit', () => resolve())); child.kill(); await ended; } });
      child.stdin.end(intent.prompt);
      await until(async () => readFile(output, 'utf8').catch(() => ''), text => text === d.compilation!.capsules[0].text, 5000);
      await mkdir(jobDir(fresh)); await writeFile(join(jobDir(fresh), 'job.json'), JSON.stringify({ ...template, id: fresh, state: 'running', pid: child.pid, autopilot: { run: intent.run, token: intent.token } }));
      return { jobs: [fresh] };
    } };
  if(normal)assert.equal(Object.keys(deps).some(k=>k.startsWith('offline')),false);
  if(normal)assert.equal(await stepAutopilot(pending.id,deps),'waiting');
  if (mode === 'unknown' || mode === 'wrong') {
    await assert.rejects(stepAutopilot(pending.id, deps), mode === 'unknown' ? /startup unknown/ : /拒绝证据无效/);
    assert.equal(await stepAutopilot(pending.id, deps), 'ended');
    assert.equal((await readAutopilot(pending.id)).ownerCode, 'resume_unverified'); assert.equal(calls, 1);
  } else {
    assert.equal(await stepAutopilot(pending.id, deps), 'waiting');
    const saved = await readAutopilot(pending.id); assert.equal(saved.action!.planning!.retry!.count, 1);
    const malformed = JSON.parse(JSON.stringify(saved)); malformed.action.planning.retry.count = 2;
    assert.throws(() => parseRun(malformed, saved.id), /退避记录/);
    const cold = await exec(process.execPath, ['--input-type=module', '-e', `import {readAutopilot} from ${JSON.stringify(new URL('../src/core/autopilot.ts', import.meta.url).href)};process.stdout.write(JSON.stringify((await readAutopilot(${JSON.stringify(pending.id)})).action.planning.retry));`], c.repo, c.env);
    assert.equal(cold.code, 0, cold.stderr); assert.deepEqual(JSON.parse(cold.stdout), saved.action!.planning!.retry);
    assert.equal(await stepAutopilot(pending.id, deps), 'waiting'); assert.equal(calls, 1);
    now = Date.parse(saved.action!.planning!.retry!.until);
    assert.equal(await stepAutopilot(pending.id, deps), mode === 'retry' ? 'waiting' : 'ended');
    assert.equal(await stepAutopilot(pending.id, deps), mode === 'retry' ? 'waiting' : 'ended'); assert.equal(calls, 2);
    if (mode === 'retry') assert.equal(await readFile(output, 'utf8'), d.compilation!.capsules[0].text);
    else assert.equal((await readAutopilot(pending.id)).state, 'needs_owner');
  }
  assert.equal(workers, mode === 'retry' ? 1 : 0); assert.equal((await c.jobs()).length, mode === 'retry' ? 3 : 2);
  assert.equal(await c.git(['rev-parse', 'HEAD']), c.head);
});

test('负责人运行：缺会话离线回退实际接候选并在启动后重放认领', async t => {
  const c = await world(t, { action: 'correct', canonical: true });
  await next(c.run.id); await next(c.run.id); await next(c.run.id);
  const pending = await readAutopilot(c.run.id), original = pending.attempts[0].jobs![0], template = await readJob(original);
  await updateJob(original, j => { delete j.session; }); await writeFile(join(jobDir(original), 'run.log'), '');
  const observed = join(c.temp, 'fallback-observed.json'), fresh = `${original}-fallback`, base = join(template.worktree!, 'base.txt');
  const candidateBytes = await readFile(base, 'utf8');
  let starts = 0;
  const deps: AutopilotDeps = { offlinePlanningStart: true, offlinePlanningResume: true, offlinePlanningFallback: true,
    flow: { offlineCorrection: { mode: 'offline_fixture', resumeOriginal: true } },
    find: async (_run, action) => { try { return (await readJob(fresh)).autopilot?.token === action.token ? [fresh] : null; } catch { return null; } },
    start: async intent => {
      starts++; assert.equal(intent.mode, 'retry'); assert.deepEqual(intent.previous, [original]); assert.equal(intent.rounds, undefined);
      const run = await readAutopilot(intent.run), artifact = run.flow!.lead!.decisions[0].compilation!.capsules[0];
      assert.equal(run.action!.planning!.fallback, original); assert.equal(run.action!.planning!.stage, 'starting');
      assert.equal(intent.prompt, artifact.text);
      const child = spawn(process.execPath, ['--input-type=module', '-e',
        `import {readFileSync,writeFileSync} from 'node:fs';writeFileSync(${JSON.stringify(observed)},JSON.stringify({prompt:readFileSync(0,'utf8'),base:readFileSync('base.txt','utf8')}));setInterval(()=>{},1000);`], { cwd: template.worktree!, stdio: ['pipe', 'ignore', 'ignore'] });
      t.after(async () => { if (child.exitCode === null && child.signalCode === null) { const ended = new Promise<void>(resolve => child.once('exit', () => resolve())); child.kill(); await ended; } });
      child.stdin.end(intent.prompt);
      await until(async () => readFile(observed, 'utf8').catch(() => ''), Boolean, 5000);
      await mkdir(jobDir(fresh));
      await writeFile(join(jobDir(fresh), 'job.json'), JSON.stringify({ ...template, id: fresh, state: 'running', pid: child.pid,
        session: undefined, resume: undefined, autopilot: { run: intent.run, token: intent.token } }));
      throw new Error('fixture: started before run save');
    } };
  assert.equal(await stepAutopilot(pending.id, deps), 'acted');
  const ready = await readAutopilot(pending.id), snapshot = join(autopilotDir(pending.id), 'snapshots', `${ready.action!.planning!.candidate}.patch`);
  const patch = await readFile(snapshot, 'utf8');
  await writeFile(base, candidateBytes + 'changed');
  await assert.rejects(stepAutopilot(pending.id, deps), /候选补丁已变化/); assert.equal(starts, 0); await writeFile(base, candidateBytes);
  await writeFile(snapshot, patch + 'bad');
  await assert.rejects(stepAutopilot(pending.id, deps), /快照校验失败/); assert.equal(starts, 0); await writeFile(snapshot, patch);
  await assert.rejects(stepAutopilot(pending.id, deps), /fixture: started before run save/);
  assert.equal(await stepAutopilot(pending.id, deps), 'waiting'); assert.equal(await stepAutopilot(pending.id, deps), 'waiting');
  const run = await readAutopilot(pending.id), result = JSON.parse(await readFile(observed, 'utf8'));
  assert.equal(starts, 1); assert.deepEqual(run.action!.jobs, [fresh]); assert.deepEqual(run.attempts[1].jobs, [fresh]);
  assert.equal(result.prompt, run.flow!.lead!.decisions[0].compilation!.capsules[0].text); assert.equal(result.base, candidateBytes);
  assert.equal((await c.jobs()).length, 3); assert.equal(await c.git(['rev-parse', 'HEAD']), c.head);
  assert.deepEqual(parseRun(run, run.id), run);
  const bad = structuredClone(run); bad.action!.planning!.fallback = fresh;
  assert.throws(() => parseRun(bad, bad.id), /回退来源/);
});

test('负责人运行：自动复审续原会话接实际flow并仅启动一次', async t => {
  const c = await world(t, { action: 'correct', canonical: true });
  await next(c.run.id); await next(c.run.id); await next(c.run.id);
  const pending = await readAutopilot(c.run.id), original = pending.attempts[0].jobs![0];
  // 本切片前提是已保存且可用的会话；假通道日志不代表供应商会话提取验收。
  await updateJob(original, j => { j.session = 'fake-lead-session'; });
  const observed = join(c.temp, 'flow-resume-observed.md');
  let starts = 0;
  const deps: AutopilotDeps = { offlinePlanningStart: true, offlinePlanningResume: true,
    flow: { offlineCorrection: { mode: 'offline_fixture', resumeOriginal: true } },
    find: async (_run, action) => (await readJob(original)).autopilot?.token === action.token ? [original] : null,
    start: async intent => {
      starts++; assert.deepEqual(intent.previous, [original]); assert.deepEqual(intent.rounds, [{ job: original, round: 2 }]);
      const run = await readAutopilot(intent.run), artifact = run.flow!.lead!.decisions[0].compilation!.capsules[0];
      assert.equal(intent.prompt, artifact.text); assert.notEqual(intent.prompt, c.cap);
      const child = spawn(process.execPath, ['--input-type=module', '-e',
        `import {readFileSync,writeFileSync} from 'node:fs';writeFileSync(${JSON.stringify(observed)},readFileSync(0,'utf8'));setInterval(()=>{},1000);`], { stdio: ['pipe', 'ignore', 'ignore'] });
      t.after(async () => { if (child.exitCode === null && child.signalCode === null) { const ended = new Promise<void>(resolve => child.once('exit', () => resolve())); child.kill(); await ended; } });
      child.stdin.end(intent.prompt);
      await until(async () => readFile(observed, 'utf8').catch(() => ''), text => text === artifact.text, 5000);
      await updateJob(original, j => { j.state = 'running'; j.pid = child.pid; j.session = 'fake-lead-session';
        j.resume = { round: 2, prompt: observed }; j.autopilot = { run: intent.run, token: intent.token }; });
      return { jobs: [original] };
    } };
  assert.equal(await stepAutopilot(pending.id, deps), 'acted');
  const prepared = await readAutopilot(pending.id);
  assert.equal(prepared.flow!.lead!.decisions.length, 1); assert.equal(prepared.action!.planning!.stage, 'prepared');
  assert.equal(prepared.nextPrompt, undefined); assert.equal(starts, 0);
  assert.equal(await stepAutopilot(pending.id, deps), 'waiting');
  assert.equal(await stepAutopilot(pending.id, deps), 'waiting');
  const saved = await readAutopilot(pending.id);
  assert.equal(starts, 1); assert.equal(saved.flow!.lead!.decisions.length, 1);
  assert.deepEqual(saved.action!.jobs, [original]); assert.equal((await readJob(original)).resume!.round, 2);
  assert.equal(await readFile(observed, 'utf8'), prepared.flow!.lead!.decisions[0].compilation!.capsules[0].text);
  assert.equal((await c.jobs()).length, 2); assert.equal(await c.git(['rev-parse', 'HEAD']), c.head);
});

test('负责人运行：自动复审续原会话依赖不全不发布', async t => {
  const c = await world(t, { action: 'correct', canonical: true });
  await next(c.run.id); await next(c.run.id); await next(c.run.id);
  assert.equal(await stepAutopilot(c.run.id, { flow: { offlineCorrection: { mode: 'offline_fixture', resumeOriginal: true } } }), 'ended');
  const run = await readAutopilot(c.run.id);
  assert.equal(run.state, 'needs_owner'); assert.equal(run.flow!.lead!.decisions.length, 0);
  assert.equal(run.action, undefined); assert.match(run.reason!, /替身依赖不完整/);
  await assert.rejects(access(join(c.repo, 'docs/execution/TASK-001/attempt-02.md')), /ENOENT/);
  assert.equal((await c.jobs()).length, 2); assert.equal(await c.git(['rev-parse', 'HEAD']), c.head);
});

test('负责人运行：修复胶囊原会话收到新全文且原任务仅续一次', async t => {
  const c = await world(t, { action: 'correct', canonical: true });
  await next(c.run.id); await next(c.run.id); await next(c.run.id);
  const pending = await readAutopilot(c.run.id), original = pending.attempts[0].jobs![0];
  const report = await readFile(join(jobDir(pending.action!.jobs![0]), 'report.md'), 'utf8');
  const decision = await consumeOfflineLeadCorrection(pending.id, pending.action!.token, report, { mode: 'offline_fixture', prepareStart: true });
  const artifact = decision.compilation!.capsules[0], oldJob = await readJob(original);
  const output = join(c.temp, 'resume-observed.md'), log = join(jobDir(original), 'run.log');
  const logBytes = await readFile(log, 'utf8');
  let starts = 0;
  const deps: AutopilotDeps = { offlinePlanningStart: true, offlinePlanningResume: true,
    find: async (run, action) => (await readJob(original)).autopilot?.token === action.token ? [original] : null,
    start: async intent => {
      starts++; assert.deepEqual(intent.previous, [original]); assert.deepEqual(intent.rounds, [{ job: original, round: 2 }]);
      assert.equal(intent.prompt, artifact.text);
      const child = spawn(process.execPath, ['--input-type=module', '-e',
        `import {readFileSync,writeFileSync} from 'node:fs';writeFileSync(${JSON.stringify(output)},readFileSync(0,'utf8'));setInterval(()=>{},1000);`], { stdio: ['pipe', 'ignore', 'ignore'] });
      t.after(async () => { if (child.exitCode === null && child.signalCode === null) { const ended = new Promise<void>(resolve => child.once('exit', () => resolve())); child.kill(); await ended; } });
      child.stdin.end(intent.prompt);
      await until(async () => readFile(output, 'utf8').catch(() => ''), text => text === artifact.text, 5000);
      await updateJob(original, j => { j.state = 'running'; j.pid = child.pid; j.session = 'fake-lead-session';
        j.resume = { round: 2, prompt: output }; j.autopilot = { run: intent.run, token: intent.token }; });
      return { jobs: [original] };
    } };
  await updateJob(original, j => { delete j.session; }); await writeFile(log, '');
  await assert.rejects(stepAutopilot(pending.id, deps), /原会话缺失/); assert.equal(starts, 0);
  await writeFile(log, logBytes); await updateJob(original, j => { j.session = 'fake-lead-session'; });
  const base = join(oldJob.worktree!, 'base.txt'), bytes = await readFile(base, 'utf8');
  await writeFile(base, bytes + '外部修改');
  await assert.rejects(stepAutopilot(pending.id, deps), /候选补丁已变化/); assert.equal(starts, 0);
  await writeFile(base, bytes);
  assert.equal(await stepAutopilot(pending.id, deps), 'waiting');
  assert.equal(await stepAutopilot(pending.id, deps), 'waiting');
  const run = await readAutopilot(pending.id);
  assert.equal(starts, 1); assert.deepEqual(run.action!.jobs, [original]);
  assert.deepEqual(run.action!.resume, [{ job: original, round: 2 }]);
  assert.deepEqual(run.attempts[1].jobs, [original]);
  assert.equal(await readFile(output, 'utf8'), artifact.text);
  assert.notEqual(artifact.text, c.cap); assert.equal((await c.jobs()).length, 2);
  assert.equal(await c.git(['rev-parse', 'HEAD']), c.head);
});

for (const saved of [false, true]) test(`负责人运行：历史收据与运行 ${saved ? '已有决定不重派' : '未保存决定不复活'}`, async t => {
  const c = await world(t, { action: 'correct', canonical: true });
  await next(c.run.id); await next(c.run.id); await next(c.run.id);
  const pending = await readAutopilot(c.run.id), action = pending.action!;
  const report = await readFile(join(jobDir(action.jobs![0]), 'report.md'), 'utf8');
  const a = saved
    ? await consumeOfflineLeadCorrection(pending.id, action.token, report, { mode: 'offline_fixture', prepareStart: true })
    : await makeLeadDecision(pending, action, report, action.jobs!, { mode: 'offline_fixture' });
  const artifact = a.compilation!.capsules[0];
  const reply = { schema: 1, action: 'correct', reason: '后继离线规划', candidate: 'b'.repeat(64),
    capsule: artifact.fingerprint, change: { goal: '只修正 base.txt', acceptance: ['定向验证通过'] } };

  // 新有claim事务必须先拒绝取代未终结持有人；随后明确构造旧版无claim收据，继续原历史兼容矩阵。
  const journalFile = join(c.repo, 'docs/.planning-transaction.json'), modernBytes = await readFile(journalFile, 'utf8');
  const modern = JSON.parse(modernBytes); assert.equal(modern.claim.run, pending.id);
  await assert.rejects(publishLeadCorrection(c.repo, { taskId: pending.taskId, currentAttempt: artifact.attempt,
    candidate: reply.candidate, findingIds: ['F-02'], replyText: `${LEAD_REVIEW_OPEN}\n${JSON.stringify(reply)}\n${LEAD_REVIEW_CLOSE}` }, { mode: 'offline_fixture' }), /规划事务/);
  assert.equal(await readFile(journalFile, 'utf8'), modernBytes);
  delete modern.claim; delete modern.lease;
  modern.digest = capsuleFingerprint(JSON.stringify(modern.guards ? { writes: modern.writes, guards: modern.guards } : modern.writes));
  await writeFile(journalFile, JSON.stringify(modern));
  const b = await publishLeadCorrection(c.repo, { taskId: pending.taskId, currentAttempt: artifact.attempt,
    candidate: reply.candidate, findingIds: ['F-02'], replyText: `${LEAD_REVIEW_OPEN}\n${JSON.stringify(reply)}\n${LEAD_REVIEW_CLOSE}` }, { mode: 'offline_fixture' });
  assert.equal(b.capsules[0].attempt, '03');
  const runFile = join(autopilotDir(pending.id), 'run.json'), bytes = await readFile(runFile, 'utf8');
  const marker = await readFile(join(c.repo, 'docs/.planning-transaction.json'), 'utf8');
  // 已存决定可读，未存决定只在纯结果接口可读；两者均不获得新的运行资格。
  if (saved) {
    assert.deepEqual(await consumeOfflineLeadCorrection(pending.id, action.token, report, { mode: 'offline_fixture', prepareStart: true }), a);
    let finds = 0, starts = 0;
    await assert.rejects(stepAutopilot(pending.id, { offlinePlanningStart: true,
      find: async () => { finds++; return null; }, start: async () => { starts++; throw new Error('forbidden'); } }), /规划启动制品或指针已变化/);
    assert.equal(finds, 0); assert.equal(starts, 0);
  } else {
    const replay = await makeLeadDecision(pending, action, report, action.jobs!, { mode: 'offline_fixture' });
    assert.deepEqual(replay.compilation, a.compilation);
    await assert.rejects(consumeOfflineLeadCorrection(pending.id, action.token, report, { mode: 'offline_fixture', prepareStart: true }));
    await assert.rejects(consumeOfflineLeadCorrection(pending.id, action.token, report, { mode: 'offline_fixture' }));
  }
  assert.equal(await readFile(runFile, 'utf8'), bytes);
  assert.equal(await readFile(join(c.repo, 'docs/.planning-transaction.json'), 'utf8'), marker);
  assert.equal((await c.jobs()).length, 2);
  assert.equal(await c.git(['rev-parse', 'HEAD']), c.head);
});

test('负责人运行：发布后未保存运行的实际消费者拒绝旧起点且不重派（诊断）', async t => {
  const c = await world(t, { action: 'correct' });
  await next(c.run.id); await next(c.run.id); await next(c.run.id);
  const pending = await readAutopilot(c.run.id), action = pending.action!;
  assert.equal(action.phase, 'review');
  const jobs = action.jobs!;
  assert.equal(jobs.length, 1);
  const report = await readFile(join(jobDir(jobs[0]), 'report.md'), 'utf8');
  const runFile = join(autopilotDir(pending.id), 'run.json');
  const before = await readFile(runFile, 'utf8');
  const input = { taskId: pending.taskId, currentAttempt: pending.flow!.lead!.origin.attempt,
    candidate: pending.flow!.candidate!.hash, replyText: report, findingIds: ['F-01'] };
  const published = await publishLeadCorrection(c.repo, input, { mode: 'offline_fixture' });
  assert.equal(published.capsules[0].attempt, '02');
  assert.match(published.capsules[0].text, /dispatch_state: `CLAIMED`/);
  // 模拟发布完成后尚未写回run的窗口，不伪称进程崩溃；重读实际持久run而非构造假状态。
  const stale = await readAutopilot(pending.id);
  await assert.rejects(makeLeadDecision(stale, action, report, jobs), /任务|胶囊|规划|READY|领取|轮/);
  assert.equal(await readFile(runFile, 'utf8'), before);
  assert.equal(stale.flow!.lead!.decisions.length, 0);
  assert.equal((await c.jobs()).length, 2);
  assert.equal(await c.git(['rev-parse', 'HEAD']), c.head);
  // 存储层仍能接回原02，证明拒绝来自运行消费者资格而非重放模块。
  assert.deepEqual(await publishLeadCorrection(c.repo, input, { mode: 'offline_fixture' }), published);
});

test('负责人运行：绑定收据消费者接回发布后窗口，并发只保存一次决定且不启动', async t => {
  const c = await world(t, { action: 'correct' });
  await next(c.run.id); await next(c.run.id); await next(c.run.id);
  const pending = await readAutopilot(c.run.id), token = pending.action!.token;
  const report = await readFile(join(jobDir(pending.action!.jobs![0]), 'report.md'), 'utf8');
  await assert.rejects(consumeOfflineLeadCorrection(pending.id, token, report, {
    mode: 'offline_fixture', boundary: async n => { if (n === 6) throw new Error('fixture: published before run save'); },
  }), /fixture: published before run save/);
  const before = await readFile(join(autopilotDir(pending.id), 'run.json'), 'utf8');
  assert.equal((await readAutopilot(pending.id)).flow!.lead!.decisions.length, 0);
  await assert.rejects(consumeOfflineLeadCorrection(pending.id, 'stale-token', report, { mode: 'offline_fixture' }));
  assert.equal(await readFile(join(autopilotDir(pending.id), 'run.json'), 'utf8'), before);
  const code = `import {readFile} from 'node:fs/promises';
    import {consumeOfflineLeadCorrection} from ${JSON.stringify(new URL('../src/core/lead-runtime.ts', import.meta.url).href)};
    const report=await readFile(${JSON.stringify(join(jobDir(pending.action!.jobs![0]), 'report.md'))},'utf8');
    const d=await consumeOfflineLeadCorrection(${JSON.stringify(pending.id)},${JSON.stringify(token)},report,{mode:'offline_fixture'});
    process.stdout.write(JSON.stringify(d));`;
  const children = await Promise.all([1, 2].map(() => exec(process.execPath, ['--input-type=module', '-e', code], c.repo, c.env)));
  for (const child of children) assert.equal(child.code, 0, child.stderr);
  const [a, b] = children.map(child => JSON.parse(child.stdout));
  assert.deepEqual(a, b); assert.equal(a.compilation!.capsules[0].attempt, '02');
  const done = await readAutopilot(pending.id);
  assert.equal(done.state, 'needs_owner'); assert.equal(done.flow!.lead!.decisions.length, 1);
  assert.equal(done.flow!.reviews[0].verdict, 'changes'); assert.equal(done.action, undefined);
  assert.equal(done.nextPrompt, undefined); assert.equal((await c.jobs()).length, 2);
  assert.equal(await c.git(['rev-parse', 'HEAD']), c.head);
  const saved = await readFile(join(autopilotDir(pending.id), 'run.json'), 'utf8');
  await assert.rejects(consumeOfflineLeadCorrection(pending.id, token, report.replace('只修正 base.txt', '另一个目标'), { mode: 'offline_fixture' }));
  assert.equal(await readFile(join(autopilotDir(pending.id), 'run.json'), 'utf8'), saved);
});

test('负责人运行：唯一启动登记由真实假进程消费，冷进程只认领不重启', async t => {
  const c = await world(t, { action: 'correct', canonical: true });
  await next(c.run.id); await next(c.run.id); await next(c.run.id);
  const pending = await readAutopilot(c.run.id), report = await readFile(join(jobDir(pending.action!.jobs![0]), 'report.md'), 'utf8');
  await consumeOfflineLeadCorrection(pending.id, pending.action!.token, report, { mode: 'offline_fixture', prepareStart: true });
  const prepared = await readAutopilot(pending.id), action = prepared.action!;
  assert.equal(action.planning!.stage, 'prepared'); assert.equal(prepared.attempts.length, 2);
  const journalFile = join(c.repo, 'docs/.planning-transaction.json');
  const reserved = JSON.parse(await readFile(journalFile, 'utf8'));
  assert.equal(reserved.claim.run, pending.id); assert.equal(reserved.claim.created, pending.created);
  assert.equal(reserved.claim.capsule, action.planning!.capsule); assert.equal(reserved.lease.state, 'reserved');
  assert.equal(reserved.lease.until - reserved.lease.at, 30000);

  await assert.rejects(stepAutopilot(pending.id), /显式离线替身/);
  assert.equal((await readAutopilot(pending.id)).action!.planning!.stage, 'prepared');
  const fakeId = `${pending.id}-planning-fixture`, target = jobDir(fakeId), marker = join(c.temp, 'start-count');
  await mkdir(target);
  let execution: ReturnType<typeof spawn> | undefined;
  t.after(async () => { if (execution && execution.exitCode === null && execution.signalCode === null) { const end = new Promise<void>(r=>execution!.once('exit',()=>r())); execution.kill(); await end; } });
  const template = await readJob(pending.attempts[0].jobs![0]);
  const find: NonNullable<AutopilotDeps['find']> = async (run, a) => {
    const jobs = (await c.jobs()).filter(j => j.autopilot?.run === run.id && j.autopilot.token === a.token).map(j => j.id);
    return jobs.length ? jobs : null;
  };
  await assert.rejects(stepAutopilot(pending.id, { offlinePlanningStart: true, find, start: async intent => {
    const job = { ...template, id: fakeId, state: 'running', pid: undefined, workerPid: undefined, setupPid: undefined,
      autopilot: { run: intent.run, token: intent.token }, autopilotRole: 'writer' };
    const code = `import {writeFileSync,appendFileSync} from 'node:fs';
      appendFileSync(${JSON.stringify(marker)},'one\\n');
      const job=${JSON.stringify(job)};job.pid=process.pid;
      writeFileSync(${JSON.stringify(join(target, 'job.json'))},JSON.stringify(job));setInterval(()=>{},1000);`;
    execution = spawn(process.execPath, ['--input-type=module', '-e', code], {cwd:c.repo,env:c.env,stdio:'ignore'});
    await until(async () => readJob(fakeId).catch(()=>null), job => job?.pid === execution!.pid, 5000);
    throw new Error('fixture: external start before run save');
  } }), /fixture: external start before run save/);
  assert.equal((await readAutopilot(pending.id)).action!.planning!.stage, 'starting');
  const startedLease = JSON.parse(await readFile(journalFile, 'utf8'));
  assert.equal(startedLease.lease.state, 'starting'); assert.equal(startedLease.lease.action, action.token);
  // 期限到期不释放项目归属；同owner只能认领已存在任务。
  startedLease.lease.at = Date.now() - 30001; startedLease.lease.until = startedLease.lease.at + 30000;
  await writeFile(journalFile, JSON.stringify(startedLease));

  const code = `import {stepAutopilot} from ${JSON.stringify(new URL('../src/core/autopilot-engine.ts', import.meta.url).href)};
    import {readJob} from ${JSON.stringify(new URL('../src/core/job.ts', import.meta.url).href)};
    await stepAutopilot(${JSON.stringify(pending.id)},{offlinePlanningStart:true,
      start:async()=>{throw new Error('must not restart')},find:async(run,action)=>{
        const job=await readJob(${JSON.stringify(fakeId)});
        return job.autopilot.run===run.id&&job.autopilot.token===action.token?[job.id]:null;}});`;
  const children = await Promise.all([1, 2].map(() => exec(process.execPath, ['--input-type=module', '-e', code], c.repo, c.env)));
  for (const child of children) assert.equal(child.code, 0, child.stderr);
  const saved = await readAutopilot(pending.id);
  assert.equal(saved.action!.planning!.stage, 'started'); assert.deepEqual(saved.action!.jobs, [fakeId]);
  assert.deepEqual(saved.attempts[1].jobs, [fakeId]);
  assert.equal(await readFile(marker, 'utf8'), 'one\n'); assert.equal((await c.jobs()).length, 3);
  assert.equal(await c.git(['rev-parse', 'HEAD']), c.head);
  assert.equal(JSON.parse(await readFile(journalFile, 'utf8')).lease.state, 'running');
  assert.equal(alive(execution!.pid), true, '冷恢复接回仍活着的原worker，不能重启');
  const exited = new Promise<void>(r=>execution!.once('exit',()=>r())); execution!.kill(); await exited;
  await updateJob(fakeId, job => { job.state = 'done'; job.exit = 0; job.ended = new Date().toISOString(); });
  await stepAutopilot(pending.id, { offlinePlanningStart: true, find, start: async () => { throw new Error('must not restart'); } });
  assert.equal((await readAutopilot(pending.id)).state, 'needs_owner');
  const terminal = JSON.parse(await readFile(journalFile, 'utf8'));
  assert.equal(terminal.lease.state, 'ended'); assert.deepEqual(terminal.lease.jobs, [fakeId]);
  assert.equal(terminal.claim.registry, reserved.claim.registry); assert.equal(await readFile(marker, 'utf8'), 'one\n');
  // 真正的终态保存断点：run/job已完成，项目lease还是running。正常无选项step冷补齐。
  terminal.lease.state = 'running'; await writeFile(journalFile, JSON.stringify(terminal));
  const endedCode = `import {stepAutopilot} from ${JSON.stringify(new URL('../src/core/autopilot-engine.ts', import.meta.url).href)};await stepAutopilot(${JSON.stringify(pending.id)});`;
  const endedChildren = await Promise.all([1,2].map(() => exec(process.execPath, ['--input-type=module','-e',endedCode], c.repo, c.env)));
  for (const child of endedChildren) assert.equal(child.code, 0, child.stderr);
  assert.equal(JSON.parse(await readFile(journalFile, 'utf8')).lease.state, 'ended');
  const audited = await readFile(journalFile, 'utf8'); await stepAutopilot(pending.id);
  assert.equal(await readFile(journalFile, 'utf8'), audited);


});

test('负责人运行：唯一启动登记在任务已通过或台账不一致后必须拒绝（复审回归）', async t => {
  const c = await world(t, { action: 'correct', canonical: true });
  await next(c.run.id); await next(c.run.id); await next(c.run.id);
  const pending = await readAutopilot(c.run.id), report = await readFile(join(jobDir(pending.action!.jobs![0]), 'report.md'), 'utf8');
  await consumeOfflineLeadCorrection(pending.id, pending.action!.token, report, { mode: 'offline_fixture', prepareStart: true });
  const spec = join(c.repo, 'docs/tasks/TASK-001.md'), list = join(c.repo, 'docs/TASK_LIST.md');
  const originalSpec = await readFile(spec, 'utf8'), originalList = await readFile(list, 'utf8');
  let starts = 0;
  const deps: AutopilotDeps = { offlinePlanningStart: true, find: async () => null,
    start: async () => { starts++; throw new Error('fixture: forbidden start reached'); } };
  for (const [s, l] of [
    [originalSpec.replace('status: `IN_PROGRESS`', 'status: `PASSED`'), originalList.replace('| IN_PROGRESS |', '| PASSED |')],
    [originalSpec.replace('status: `IN_PROGRESS`', 'status: `PASSED`'), originalList],
    [originalSpec, originalList.replace('| IN_PROGRESS |', '| PASSED |')],
    [originalSpec.replace('# TASK-001 — ', '# TASK-002 — '), originalList],
  ]) {
    await writeFile(spec, s); await writeFile(list, l);
    await assert.rejects(stepAutopilot(pending.id, deps), /规划启动制品或指针已变化/);
    assert.equal((await readAutopilot(pending.id)).action!.planning!.stage, 'prepared');
  }
  await writeFile(spec, originalSpec); await writeFile(list, originalList);
  await updateAutopilot(pending.id, r => { r.action!.planning!.stage = 'starting'; });
  assert.equal(await stepAutopilot(pending.id, deps), 'ended');
  const stopped = await readAutopilot(pending.id);
  assert.equal(stopped.state, 'needs_owner'); assert.equal(stopped.ownerCode, 'resume_unverified');
  assert.equal(stopped.action, undefined); assert.equal(await stepAutopilot(pending.id, deps), 'ended');
  assert.equal(starts, 0);
  assert.equal((await c.jobs()).length, 2);
});

for (const outcome of ['done', 'failed', 'blocked'] as const) test(`负责人运行：规划终态消费 ${outcome} 保留报告和补丁且仅收尾一次`, async t => {
  const c = await world(t, { action: 'correct', canonical: true });
  await next(c.run.id); await next(c.run.id); await next(c.run.id);
  const pending = await readAutopilot(c.run.id), report = await readFile(join(jobDir(pending.action!.jobs![0]), 'report.md'), 'utf8');
  await consumeOfflineLeadCorrection(pending.id, pending.action!.token, report, { mode: 'offline_fixture', prepareStart: true });
  const id = `${pending.id}-terminal-fixture`, target = jobDir(id), signal = join(c.temp, 'finish-fixture');
  await mkdir(target);
  const template = await readJob(pending.attempts[0].jobs![0]);
  let starts = 0;
  const deps: AutopilotDeps = { offlinePlanningStart: true,
    find: async (run, action) => {
      const found = (await c.jobs()).filter(j => j.autopilot?.run === run.id && j.autopilot.token === action.token).map(j => j.id);
      return found.length ? found : null;
    },
    start: async intent => {
      starts++;
      const job = { ...template, id, state: 'running', pid: undefined, workerPid: undefined, setupPid: undefined,
        usage: { read: 7, cached: 0, out: 3 }, autopilot: { run: intent.run, token: intent.token }, autopilotRole: 'writer' };
      const code = `import {existsSync,writeFileSync,mkdirSync} from 'node:fs';
        const job=${JSON.stringify(job)}; const file=${JSON.stringify(join(target, 'job.json'))};
        writeFileSync(file,JSON.stringify(job));
        const timer=setInterval(()=>{if(existsSync(${JSON.stringify(signal)})){
          clearInterval(timer);job.state=${JSON.stringify(outcome === 'blocked' ? 'done' : outcome)};
          ${outcome === 'blocked' ? `mkdirSync(${JSON.stringify(join(template.worktree, 'docs'))},{recursive:true});writeFileSync(${JSON.stringify(join(template.worktree, 'docs/TASK_LIST.md'))},'fixture forbidden planning edit');` : ''}
          writeFileSync(${JSON.stringify(join(target, 'report.md'))},'owned fixture report');
          writeFileSync(file,JSON.stringify(job));}},10);
        setTimeout(()=>process.exit(99),10000).unref();`;
      const child = spawn(process.execPath, ['--input-type=module', '-e', code], { cwd: c.repo, env: c.env, stdio: 'ignore' });
      t.after(() => { if (child.exitCode === null && child.signalCode === null) child.kill('SIGKILL'); });
      await until(async () => { try { return await readJob(id); } catch { return null; } }, Boolean);
      return { jobs: [id] };
    } };
  assert.equal(await stepAutopilot(pending.id, deps), 'waiting');
  assert.equal((await readAutopilot(pending.id)).action!.planning!.stage, 'started');
  await writeFile(signal, 'finish');
  await until(() => readJob(id), j => j.state === (outcome === 'blocked' ? 'done' : outcome));
  assert.equal(await stepAutopilot(pending.id, deps), 'ended');
  const done = await readAutopilot(pending.id), attempt = done.attempts[1];
  assert.equal(done.state, 'needs_owner'); assert.equal(done.action, undefined);
  assert.equal(attempt.outcome, outcome); assert.deepEqual(attempt.jobs, [id]);
  if (outcome === 'blocked') {
    assert.equal(attempt.patch, undefined); assert.equal(done.flow!.candidate, undefined);
    assert.match(done.ownerNote!, /补丁快照无法核对/);
  } else assert.match(attempt.patch!, /^[a-f0-9]{64}$/);
  assert.deepEqual(attempt.usage, { read: 7, cached: 0, out: 3 });
  assert.equal(await readFile(join(target, 'report.md'), 'utf8'), 'owned fixture report');
  const file = join(autopilotDir(done.id), 'run.json'), bytes = await readFile(file, 'utf8');
  assert.equal(await stepAutopilot(done.id, deps), 'ended'); assert.equal(await readFile(file, 'utf8'), bytes);
  assert.equal(starts, 1); assert.equal((await c.jobs()).length, 3);
});

test('负责人运行：两个运行争同一规划只有一个认领，停止后不派活', async t => {
  const c = await world(t, { action: 'correct', canonical: true, created: new Date('2025-01-01T00:00:00Z') });
  // 同一登记库本来就拒绝同任务双run；真正的两工作台竞争需独立登记库，不能绕过该保护。
  const secondHome = join(c.temp, 'second-registry');
  const inSecond = async <T>(fn: () => Promise<T>): Promise<T> => {
    const previous = process.env.XAGENTS_HOME; process.env.XAGENTS_HOME = secondHome;
    try { return await fn(); } finally { process.env.XAGENTS_HOME = previous; }
  };
  const second = await inSecond(async () => {
    await ensureHome(); await addProject('demo', c.repo, { worktreeRoot: '.worktrees', verify: ['node -e "process.exit(0)"'] });
    // 固定另一登记库的时间，两个运行的副本编号始终不同。
    return createAutopilot({ project: 'demo', taskId: 'TASK-001', who: ['codex:high'],
      reviewer: 'codex-luna:high', leadReview: true, policy: 'long' }, new Date('2025-01-01T00:01:00Z'));
  });
  const runs = [c.run.id, second.id];
  await next(runs[0]); await next(runs[0]); await next(runs[0]);
  await inSecond(async () => { await next(runs[1]); await next(runs[1]); await next(runs[1]); });
  const pending = [await readAutopilot(runs[0]), await inSecond(() => readAutopilot(runs[1]))];
  const atHome = async <T>(index: number, fn: () => Promise<T>) => index === 0 ? fn() : inSecond(fn);
  const entry = new URL('../src/core/lead-runtime.ts', import.meta.url).href;
  const children = await Promise.all(pending.map((run, index) => {
    const path = join(index === 0 ? c.home : secondHome, 'jobs', run.action!.jobs![0], 'report.md');
    const code = `import {readFile} from 'node:fs/promises';
      import {consumeOfflineLeadCorrection} from ${JSON.stringify(entry)};
      try{await consumeOfflineLeadCorrection(${JSON.stringify(run.id)},${JSON.stringify(run.action!.token)},
        await readFile(${JSON.stringify(path)},'utf8'),{mode:'offline_fixture',prepareStart:true});
        process.stdout.write('claimed');}catch{process.stdout.write('refused');}`;
    return exec(process.execPath, ['--input-type=module', '-e', code], c.repo,
      { ...c.env, XAGENTS_HOME: index === 0 ? c.home : secondHome });
  }));
  for (const child of children) assert.equal(child.code, 0, child.stderr);
  assert.deepEqual(children.map(x => x.stdout).sort(), ['claimed', 'refused']);
  const current = [await readAutopilot(runs[0]), await inSecond(() => readAutopilot(runs[1]))];
  const winnerIndex = children.findIndex(child => child.stdout === 'claimed');
  const loserIndex = children.findIndex(child => child.stdout === 'refused');
  const winner = current[winnerIndex], loser = current[loserIndex];
  assert.equal(winner.flow!.lead!.decisions.length, 1);
  assert.equal(winner.action!.planning!.stage, 'prepared');
  assert.equal(loser.flow!.lead!.decisions.length, 0); assert.equal(loser.action!.phase, 'review');
  await atHome(loserIndex, async () => {
    const loserReport = await readFile(join(jobDir(loser.action!.jobs![0]), 'report.md'), 'utf8');
    await assert.rejects(consumeOfflineLeadCorrection(loser.id, loser.action!.token, loserReport, { mode: 'offline_fixture', prepareStart: true }));
    assert.equal((await readAutopilot(loser.id)).flow!.lead!.decisions.length, 0);
  });
  let starts = 0;
  const deps: AutopilotDeps = { offlinePlanningStart: true, find: async () => null,
    start: async () => { starts++; throw new Error('must not start stopped run'); } };
  await atHome(winnerIndex, async () => {
    await stopAutopilot(winner.id, deps);
    const stopped = await readAutopilot(winner.id);
    assert.equal(stopped.state, 'stopped'); assert.equal(await stepAutopilot(winner.id, deps), 'ended');
  });
  assert.equal(starts, 0); assert.equal((await c.jobs()).length, 2);
  assert.equal((await readdir(join(secondHome, 'jobs'))).filter(n => !n.startsWith('.')).length, 2);
  assert.equal(await c.git(['rev-parse', 'HEAD']), c.head);
  assert.equal((await readFile(join(c.repo, 'docs/tasks/TASK-001.md'), 'utf8')).includes('current_attempt: `02`'), true);
});

for (const mode of ['correct', 'default', 'accept', 'replay'] as const) test(`负责人运行：复审流事务接线 ${mode}`, async t => {
  const c = await world(t, { action: mode === 'accept' ? 'accept' : 'correct', canonical: true });
  const deps: AutopilotDeps = mode === 'default' ? {} : { flow: { offlineCorrection: { mode: 'offline_fixture' } } };
  if (mode === 'replay') {
    await next(c.run.id); await next(c.run.id); await next(c.run.id);
    const pending = await readAutopilot(c.run.id);
    const report = await readFile(join(jobDir(pending.action!.jobs![0]), 'report.md'), 'utf8');
    await assert.rejects(consumeOfflineLeadCorrection(pending.id, pending.action!.token, report, {
      mode: 'offline_fixture', boundary: async n => { if (n === 6) throw new Error('fixture: flow pending save'); },
    }), /fixture: flow pending save/);
  }
  const done = await finish(c.run.id, deps);
  assert.equal(done.state, mode === 'accept' ? 'completed' : 'needs_owner', done.reason);
  const decisions = done.flow!.lead!.decisions;
  assert.equal(decisions.length, mode === 'default' ? 0 : 1);
  if (mode === 'correct' || mode === 'replay') {
    assert.equal(decisions[0].compilation!.capsules[0].attempt, '02');
    assert.match(decisions[0].compilation!.capsules[0].text, /dispatch_state: `CLAIMED`/);
    assert.equal(done.flow!.reviews[0].verdict, 'changes');
    await access(join(c.repo, 'docs/reviews/TASK-001/attempt-01.md'));
  } else await assert.rejects(access(join(c.repo, 'docs/execution/TASK-001/attempt-02.md')), /ENOENT/);
  if (mode === 'default') assert.match(done.reason!, /自动发布尚未具备/);
  assert.equal(done.nextPrompt, undefined); assert.equal(done.action, undefined);
  assert.equal((await c.jobs()).length, 2); assert.equal(await c.git(['rev-parse', 'HEAD']), c.head);
  const file = join(autopilotDir(done.id), 'run.json'), bytes = await readFile(file, 'utf8');
  assert.equal(await stepAutopilot(done.id, deps), 'ended'); assert.equal(await readFile(file, 'utf8'), bytes);
});

for (const mode of ['关闭', '开启', '发布后重启'] as const) test(`后台入口：项目自动发布授权 ${mode}`, async t => {
  const c = await world(t, { action: 'correct', canonical: true });
  await next(c.run.id); await next(c.run.id); await next(c.run.id);
  const { setProjectCorrectionPublication } = await import('../src/core/project.ts');
  if (mode !== '关闭') await setProjectCorrectionPublication('demo', true);
  let priorJournal: string | undefined;
  const journal = join(c.repo, 'docs/.planning-transaction.json');
  if (mode === '发布后重启') {
    const pending = await readAutopilot(c.run.id), action = pending.action!;
    const report = await readFile(join(jobDir(action.jobs![0]), 'report.md'), 'utf8');
    await makeLeadDecision(pending, action, report, action.jobs!, undefined, (run, input, owner) =>
      publishLeadCorrection(run.repo, input, { mode: 'authorized_project', owner }));
    priorJournal = JSON.parse(await readFile(journal, 'utf8')).id;
    assert.equal((await readAutopilot(c.run.id)).flow!.lead!.decisions.length, 0);
  }
  const entry = fileURLToPath(new URL('../src/core/autopilot-entry.ts', import.meta.url));
  const result = await exec(process.execPath, [entry, c.run.id], c.repo, c.env);
  assert.equal(result.code, 0, result.stderr);
  const done = await readAutopilot(c.run.id);
  if (mode === '关闭') {
    assert.equal(done.state, 'needs_owner', done.reason);
    await assert.rejects(access(journal), /ENOENT/);
    assert.equal(await readFile(c.capsulePath, 'utf8'), c.cap);
    assert.equal((await c.jobs()).length, 2);
    return;
  }
  const publication = JSON.parse(await readFile(journal, 'utf8'));
  assert.equal(publication.state, 'committed');
  assert.equal(publication.claim.run, c.run.id);
  if (priorJournal) assert.equal(publication.id, priorJournal);
  assert.equal(done.flow!.lead!.decisions.length, 1);
  assert.equal(done.state, 'needs_owner', done.reason);
  assert.equal(done.ownerCode, 'resume_unverified');
  assert.equal((await c.jobs()).length, 2);
  assert.match(await readFile(join(c.repo, 'docs/reviews/TASK-001/attempt-01.md'), 'utf8'), /scope: authorized_project/);
  assert.equal(await c.git(['rev-parse', 'HEAD']), c.head);
});

test('负责人运行：显式模式执行→真实只读负责人→登记验收，报告、身份与接受结果原子入账', async t => {
  const c = await world(t), done = await finish(c.run.id);
  assert.equal(done.state, 'completed', done.reason); assert.equal(done.flow!.version, 2);
  assert.equal(done.flow!.lead!.authority, 'codex-luna:high'); assert.equal(done.flow!.lead!.decisions.length, 1);
  assert.equal(done.flow!.lead!.decisions[0].reply.action, 'accept'); assert.equal(aiAttempts(done), 2);
  assert.equal(done.flow!.lead!.decisions[0].reply.binding.candidate, done.flow!.accepted);
  assert.equal(done.flow!.verification!.ok, true); assert.equal(done.action, undefined);
  const writerPrompt = await readFile(join(jobDir(done.attempts[0].jobs![0]), 'observed-prompt.md'), 'utf8');
  assert.equal(writerPrompt.slice(writerPrompt.indexOf('# Execution Capsule')), c.cap, '原样 Capsule 前只保留既有平台规则层');
  assert.ok(!writerPrompt.includes('不能下发的整份规划背景'));
  const { prompt, data } = await reviewerEvidence(done.id);
  assert.equal(data.event, 'completed'); assert.equal(data.capsule.text, c.cap.trim());
  assert.ok(!prompt.includes('不能下发的整份规划背景'));
  assert.equal(data.verification, null); assert.equal(data.budget.usage_tokens_left, null);
  assert.equal(await c.git(['rev-parse', 'HEAD']), c.head); assert.equal(await c.git(['status', '--porcelain']), '');
  assert.deepEqual(parseRun(JSON.parse(await readFile(join(autopilotDir(done.id), 'run.json'), 'utf8')), done.id), done);
});

for (const action of ['correct', 'split'] as const) test(`负责人运行：${action} 决定与整组增量胶囊受控处理`, async t => {
  const c = await world(t, { action, canonical: action === 'correct' });
  if (action === 'correct') {
    const { setProjectCorrectionPublication } = await import('../src/core/project.ts');
    await setProjectCorrectionPublication('demo', true);
  }
  const deps:AutopilotDeps=action==='correct'?{
    flow:{correction:{publish:(run,input,owner)=>publishLeadCorrection(run.repo,input,{mode:'authorized_project',owner})}},
    start:startByDispatch,find:findInJobs,
  }:{};
  const done = await finish(c.run.id,deps);
  assert.equal(done.state, 'needs_owner', done.reason);
  assert.match(done.reason!, action === 'correct' ? /原写手会话缺失/ : /尚未提交/);
  assert.equal(done.flow!.lead!.decisions[0].reply.action, action);
  const compilation = done.flow!.lead!.decisions[0].compilation!;
  assert.equal(compilation.capsules.length, action === 'split' ? 2 : 1);
  assert.ok(compilation.capsules.every(cap => cap.fingerprint === capsuleFingerprint(cap.text)));
  assert.equal(done.nextPrompt, undefined); assert.equal(done.attempts.length, action === 'correct' ? 2 : 1); assert.equal((await c.jobs()).length, 2);
  assert.equal(await c.git(['rev-parse', 'HEAD']), c.head);
  if (action === 'correct') await access(join(c.repo, compilation.capsules[0].rel));
  else await assert.rejects(access(join(c.repo, compilation.capsules[0].rel)), /ENOENT/);
  const file = join(autopilotDir(done.id), 'run.json'), before = await readFile(file, 'utf8');
  await assert.rejects(updateAutopilot(done.id, run => {
    const artifact = run.flow!.lead!.decisions[0].compilation!.capsules[0];
    artifact.text = artifact.text.replace('max_modified_files: `1`', 'max_modified_files: `99`'); artifact.fingerprint = capsuleFingerprint(artifact.text);
  }), /负责人/);
  assert.equal(await readFile(file, 'utf8'), before, '无效制品不能半写入，也不能提前转状态');
  await assert.rejects(updateAutopilot(done.id, run => {
    const artifact = run.flow!.lead!.decisions[0].compilation!.capsules[0];
    artifact.text = artifact.text.replace(/> (只修正|只改) base.txt/, '> 与负责人决定不符的另一目标');
    artifact.fingerprint = capsuleFingerprint(artifact.text);
  }), /负责人/);
  assert.equal(await readFile(file, 'utf8'), before);
  assert.equal(await stepAutopilot(done.id), 'ended'); assert.equal((await c.jobs()).length, 2);
});

test('负责人运行：负责人不可用或执行失败均停止，不换其他 AI 冒充负责人', async t => {
  const c = await world(t, { reviewerFail: true });
  const done = await finish(c.run.id); assert.equal(done.state, 'needs_owner');
  assert.equal((await c.jobs()).length, 2); assert.equal(done.flow!.lead!.decisions.length, 0);
});

test('负责人运行：主人禁用负责人后不启动其任务，也不自动选择替代者', async t => {
  const c = await world(t); await next(c.run.id); await next(c.run.id);
  await writeSettings({ workers: { 'codex-luna': { enabled: false, efforts: ['high'], fast: false } } });
  const done = await finish(c.run.id); assert.equal(done.state, 'needs_owner'); assert.equal((await c.jobs()).length, 1);
});

test('负责人运行：验收反复失败仍受总 AI 尝试预算约束，最后一次审查可结算', async t => {
  const c = await world(t, { policy: 'short', verify: ['node -e "process.exit(1)"'] });
  const done = await finish(c.run.id, {}, 16); assert.equal(done.state, 'needs_owner');
  assert.equal(aiAttempts(done), 4); assert.equal((await c.jobs()).length, 4);
  assert.equal(done.flow!.lead!.decisions.length, 3); assert.equal(done.flow!.verification!.ok, false);
});

for (const action of ['handoff', 'owner', 'stale', 'legacy']) test(`负责人运行：${action} 有界交给主人，不自动换人或接受旧格式`, async t => {
  const c = await world(t, { action }), done = await finish(c.run.id);
  assert.equal(done.state, 'needs_owner'); assert.equal(done.nodes[0].state === 'passed', false);
  assert.equal((await c.jobs()).length, 2); assert.equal(done.flow!.accepted, 'e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855');
  assert.equal(done.flow!.lead!.decisions.length, ['stale', 'legacy'].includes(action) ? 0 : 1);
});

test('负责人运行：写手失败与自动中断均回到新负责人，旧诊断不再被启动', async t => {
  const c = await world(t, { action: 'owner', writerFail: true });
  await next(c.run.id);
  await updateJob((await readAutopilot(c.run.id)).action!.jobs![0], job => { job.termination = 'stalled'; });
  const done = await finish(c.run.id); assert.equal(done.state, 'needs_owner');
  assert.equal((await reviewerEvidence(done.id)).data.event, 'interrupted');
  assert.equal(done.diagnoses?.length ?? 0, 0); assert.equal(done.flow!.lead!.decisions.length, 1);
});

test('负责人运行：项目验收失败回到同一负责人，剩余预算不允许无限重试', async t => {
  const c = await world(t, { verify: ['node -e "process.exit(1)"'] });
  await next(c.run.id); await next(c.run.id); await next(c.run.id); await next(c.run.id);
  assert.equal((await readAutopilot(c.run.id)).state, 'verifying');
  process.env.XA_LEAD_ACTION = 'owner';
  const done = await finish(c.run.id); assert.equal(done.state, 'needs_owner');
  assert.equal((await reviewerEvidence(done.id)).data.event, 'verify_failed');
  assert.deepEqual(done.flow!.lead!.decisions.map(d => d.reply.action), ['accept', 'owner']);
  assert.equal(aiAttempts(done), 3); assert.equal(done.flow!.verification!.ok, false);
});

test('负责人运行：原胶囊改变时暂停，不把旧证据送入新轮次', async t => {
  const c = await world(t); await next(c.run.id); await next(c.run.id);
  await writeFile(c.capsulePath, c.cap + '\n主工作区发生变化\n');
  const done = await finish(c.run.id); assert.equal(done.state, 'needs_owner');
  assert.equal((await c.jobs()).length, 1); assert.equal(done.flow!.lead!.decisions.length, 0);
});

test('负责人运行：崩溃后按原审查令牌认领，不重派、不重复累计或写决定', async t => {
  const c = await world(t); await next(c.run.id); await next(c.run.id); await next(c.run.id);
  const pending = await readAutopilot(c.run.id), jobs = pending.action!.jobs!;
  await updateAutopilot(c.run.id, run => { delete run.action!.jobs; delete run.flow!.reviews[0].jobs; run.state = 'recovering'; });
  const done = await finish(c.run.id);
  assert.equal(done.state, 'completed'); assert.equal((await c.jobs()).length, 2);
  assert.deepEqual(done.flow!.reviews[0].jobs, jobs); assert.equal(done.flow!.lead!.decisions.length, 1); assert.equal(aiAttempts(done), 2);
});

test('负责人运行：只允许受信负责人；新记录拒绝身份、指纹、制品及自由续接篡改；旧模式不升级', async t => {
  const c = await world(t);
  for (const mutate of [
    (r: typeof c.run) => { r.flow!.lead!.authority = 'deepseek:high'; },
    (r: typeof c.run) => { r.flow!.lead!.origin.fingerprint = 'b'.repeat(64); },
    (r: typeof c.run) => { r.flow!.version = 1; },
    (r: typeof c.run) => { delete r.flow!.lead; },
    (r: typeof c.run) => { r.nextPrompt = { node: r.taskId, mode: 'continue', prompt: '自由续接' }; },
  ]) { const run = structuredClone(c.run); mutate(run); assert.throws(() => parseRun(run, run.id), /负责人|协议|旧闭环/); }
  await stopAutopilot(c.run.id);
  await assert.rejects(createAutopilot({ project: 'demo', taskId: 'TASK-001', who: ['codex:high'], reviewer: 'deepseek:high', leadReview: true }), /受信/);
  const legacy = await createAutopilot({ project: 'demo', taskId: 'TASK-001', who: ['codex:high'], reviewer: 'codex-luna:high' });
  assert.equal(legacy.flow!.version, 1); assert.equal(legacy.flow!.lead, undefined);
});

test('负责人运行：未提交的 Capsule 在登记及创建副本之前拒绝', async t => {
  const c = await world(t); await stopAutopilot(c.run.id);
  await writeFile(c.capsulePath, c.cap + '\n未提交的本轮补充。\n');
  await assert.rejects(createAutopilot({ project: 'demo', taskId: 'TASK-001', who: ['codex:high'], reviewer: 'codex-luna:high', leadReview: true }), /对不上/);
  await assert.rejects(access(join(c.repo, '.worktrees')));
});

test('负责人运行 CLI：公开显式开关可启动完整离线闭环，缺少负责人不能启动', async t => {
  const c = await world(t); await stopAutopilot(c.run.id);
  await writeSettings({ defaultLead: null });
  const bad = await c.cli(['autopilot', 'start', 'TASK-001', '--project', 'demo', '--who', 'codex:high', '--lead-review'], c.env);
  assert.equal(bad.code, 1); assert.match(bad.stderr, /受信/);
  const result = await c.cli(['autopilot', 'start', 'TASK-001', '--project', 'demo', '--who', 'codex:high', '--reviewer', 'codex-luna:high', '--lead-review', '--policy', 'short'], c.env);
  assert.equal(result.code, 0, result.stderr);
  const id = /无人看守：([^\s]+)/.exec(result.stdout)![1];
  const done = await until(() => readAutopilot(id), run => ['completed', 'needs_owner'].includes(run.state), 30_000);
  assert.equal(done.state, 'completed', done.reason); assert.equal(done.flow!.version, 2);
});

const automaticStart = ['autopilot', 'start', 'TASK-001', '--project', 'demo', '--who', 'codex:high'];
const defaultUnavailable = /缺省自动负责人已不可用，请在设置里重新选，或用 --lead 指定/;
async function cacheCodexModels(home: string, models: string[], error?: string) {
  const at = new Date().toISOString();
  await writeFile(join(home, 'cache', 'models.json'), JSON.stringify({ at, channels: { codex: {
    at, error, models: models.map(model => ({ model, shown: model, efforts: ['high'], fast: false })),
  } } }));
}

test('自动负责人：新旧缺项、空值和坏字段，缺省和显式 CLI 都能冻结可用选择', async t => {
  const c = await world(t); await stopAutopilot(c.run.id);
  const file = join(c.home, 'config.json');
  const initial = 'codex-6-2-sol:high';
  await assert.rejects(access(file), { code: 'ENOENT' });
  assert.equal((await readSettings()).defaultLead, initial);
  const missing = await c.cli([...automaticStart, '--lead-review'], c.env);
  assert.equal(missing.code, 1); assert.match(missing.stderr, defaultUnavailable);
  await writeSettings({ keepAwake: false });
  assert.equal(Object.hasOwn(JSON.parse(await readFile(file, 'utf8')), 'defaultLead'), false);
  assert.equal((await readSettings()).defaultLead, initial);
  const old = JSON.parse(await readFile(file, 'utf8'));
  for (const unavailable of [null, { who: 'codex-luna', effort: 'high' }, 'codex-luna:max']) {
    await writeFile(file, JSON.stringify({ ...old, defaultLead: unavailable }));
    assert.equal((await readSettings()).defaultLead, null);
    const bad = await c.cli([...automaticStart, '--lead-review'], c.env);
    assert.equal(bad.code, 1); assert.match(bad.stderr, /还未设置缺省自动负责人.*--lead/);
    await writeSettings({ notifications: false });
    assert.deepEqual(JSON.parse(await readFile(file, 'utf8')).defaultLead, unavailable);
  }
  for (const defaultLead of ['deepseek:high', 'missing:high', 'codex-luna:max']) {
    await assert.rejects(writeSettings({ defaultLead }), /缺省自动负责人/);
  }
  await writeSettings({ defaultLead: null });
  assert.equal(JSON.parse(await readFile(file, 'utf8')).defaultLead, null);
  assert.deepEqual(await c.jobs(), []);

  await writeFile(file, JSON.stringify(old));
  const models = [spec('codex').model, spec('codex-luna').model, 'gpt-6.2-sol'];
  await cacheCodexModels(c.home, models);
  await keepModels('codex', models);
  const launch = async (args: string[], authority: string) => {
    const result = await c.cli([...automaticStart, ...args], c.env);
    assert.equal(result.code, 0, result.stderr);
    const id = /无人看守：([^\s]+)/.exec(result.stdout)![1];
    const done = await until(() => readAutopilot(id), run => ['completed', 'needs_owner'].includes(run.state), 30_000);
    assert.equal(done.state, 'completed', done.reason);
    assert.equal(done.flow!.lead!.authority, authority);
    return done;
  };
  const first = await launch(['--lead-review'], initial);
  await writeSettings({ defaultLead: 'codex-luna:medium' });
  assert.equal((await readSettings()).defaultLead, 'codex-luna:medium');
  const explicit = await launch(['--lead-review', '--lead', 'codex-luna:xhigh'], 'codex-luna:xhigh');
  // 查询失败时，仍用主人保存的型号与强度启动下一次。
  await cacheCodexModels(c.home, [], '离线查询失败');
  await launch(['--lead-review'], 'codex-luna:medium');
  assert.equal((await readAutopilot(first.id)).flow!.lead!.authority, initial);
  assert.equal((await readAutopilot(explicit.id)).flow!.lead!.authority, 'codex-luna:xhigh');
  for (const [args, message] of [
    [['--lead', 'codex-luna:high'], /--lead-review/],
    [['--lead-review', '--lead', 'codex-luna:high', '--reviewer', initial], /--lead 和 --reviewer/],
    [['--lead-review', '--lead', 'deepseek:high'], /受信.*xagents workers/],
    [['--lead-review', '--lead', 'cursor-opus:high'], /受信.*xagents workers/],
    [['--lead-review', '--lead', 'codex:high'], /另一位只读审查者/],
  ] as const) {
    const denied = await c.cli([...automaticStart, ...args], c.env);
    assert.equal(denied.code, 1); assert.match(denied.stderr, message);
  }
  assert.equal((await c.jobs()).length, 6);
});

test('自动负责人：启动前拒绝下架、撤下、关闭和强度失效，保留原设置', async t => {
  const c = await world(t); await stopAutopilot(c.run.id);
  const file = join(c.home, 'config.json'), model = spec('codex').model;
  await writeSettings({ defaultLead: 'codex-luna:high' });
  const initial = await readFile(file, 'utf8');
  const registered = await readdir(join(c.home, 'autopilots'));
  for (const invalidate of [
    () => cacheCodexModels(c.home, [model]),
    () => keepModels('codex', [model]),
    () => writeSettings({ workers: { 'codex-luna': { enabled: false, efforts: ['high'], fast: false } } }),
    () => writeSettings({ workers: { 'codex-luna': { enabled: true, efforts: ['medium'], fast: false } } }),
  ]) {
    await writeFile(file, initial);
    await cacheCodexModels(c.home, [], '离线查询失败');
    await invalidate();
    const before = await readFile(file, 'utf8');
    const implicit = await c.cli([...automaticStart, '--lead-review'], c.env);
    const explicit = await c.cli([...automaticStart, '--lead-review', '--lead', 'codex-luna:high'], c.env);
    assert.equal(implicit.code, 1); assert.match(implicit.stderr, defaultUnavailable);
    assert.equal(explicit.code, 1); assert.match(explicit.stderr, /xagents workers/);
    assert.equal((await readSettings()).defaultLead, 'codex-luna:high');
    assert.equal(await readFile(file, 'utf8'), before);
    const workers = await c.cli(['workers'], c.env);
    assert.equal(workers.code, 0, workers.stderr);
    if (JSON.parse(await readFile(join(c.home, 'cache', 'models.json'), 'utf8')).channels.codex.error === undefined) {
      assert.match(workers.stdout, /codex-luna[^\n]*已下架/);
    } else assert.doesNotMatch(workers.stdout, /已下架/);
  }
  assert.deepEqual(await readdir(join(c.home, 'autopilots')), registered);
  assert.deepEqual(await c.jobs(), []);
});

for (const mode of ['下架', '撤下', '关闭'] as const) test(`自动负责人：运行中${mode}时核对归属再停手，冷读保留通知与现场`, async t => {
  const c = await world(t, { reviewerPause: true });
  await next(c.run.id); await next(c.run.id); await stepAutopilot(c.run.id);
  const before = await readAutopilot(c.run.id), id = before.action!.jobs![0];
  const job = await until(() => readJob(id), row => row.state === 'running' && !!row.workerPid);
  const writer = await readJob(before.attempts[0].jobs![0]);
  const reportPath = join(jobDir(writer.id), 'report.md'), copyPath = join(writer.worktree, 'base.txt');
  const report = await readFile(reportPath, 'utf8'), copy = await readFile(copyPath, 'utf8');
  const foreign = `${id}-foreign`;
  await writeSettings({ defaultLead: 'codex:medium' });
  assert.equal(await stepAutopilot(before.id), 'waiting');
  assert.equal((await readAutopilot(before.id)).flow!.lead!.authority, 'codex-luna:high');
  await mkdir(jobDir(foreign));
  await writeFile(join(jobDir(foreign), 'job.json'), JSON.stringify({ ...job, id: foreign,
    pid: undefined, workerPid: undefined, setupPid: undefined, autopilot: { ...job.autopilot, run: 'other-run' } }));
  await updateAutopilot(before.id, run => {
    if (mode === '关闭') run.action!.jobs!.push(foreign);
    else { delete run.action!.jobs; delete run.flow!.reviews.at(-1)!.jobs; }
  });
  if (mode === '下架') await cacheCodexModels(c.home, [spec('codex').model]);
  if (mode === '撤下') await keepModels('codex', [spec('codex').model]);
  if (mode === '关闭') await writeSettings({ workers: { 'codex-luna': { enabled: false, efforts: ['high'], fast: false } } });
  const stopped: string[] = [];
  const noStart = async () => { throw new Error('不可用时不得派活'); };
  assert.equal(await stepAutopilot(before.id, {
    start: noStart, flow: { startReview: noStart },
    find: async (run, action) => [...(await findInJobs(run, action) ?? []), foreign],
    stopJob: async jobId => { stopped.push(jobId); await stopJob(jobId); },
  }), 'ended');
  assert.deepEqual(stopped, [id]);
  assert.equal((await readJob(id)).state, 'stopped');
  // stop 会顺手核查失联记录，外来任务不能收到停止请求。
  const foreignJob = await readJob(foreign);
  assert.notEqual(foreignJob.state, 'stopped');
  assert.equal(foreignJob.stopRequested, undefined);
  const done = await readAutopilot(before.id);
  assert.equal(done.state, 'needs_owner'); assert.match(done.reason!, /本次自动负责人 codex-luna:high 已不可用/);
  assert.ok(done.ownerEvent); assert.equal(done.action, undefined);
  assert.deepEqual(done.flow!.reviews[0].jobs, [id]);
  assert.deepEqual(done.flow!.candidate, before.flow!.candidate);
  assert.deepEqual(done.flow!.lead, before.flow!.lead);
  assert.deepEqual(done.attempts, before.attempts);
  assert.deepEqual(done.usage, before.usage);
  assert.equal(aiAttempts(done), aiAttempts(before));
  assert.equal(await readFile(reportPath, 'utf8'), report);
  assert.equal(await readFile(copyPath, 'utf8'), copy);
  await access(job.worktree);

  const file = join(autopilotDir(done.id), 'run.json'), saved = await readFile(file, 'utf8');
  const entry = new URL('../src/core/autopilot-engine.ts', import.meta.url).href;
  const settings = new URL('../src/core/settings.ts', import.meta.url).href;
  const cold = await exec(process.execPath, ['--input-type=module', '-e', `
    import {stepAutopilot} from ${JSON.stringify(entry)};
    import {readSettings} from ${JSON.stringify(settings)};
    await readSettings();
    const unexpected=async()=>{throw new Error('意外派活或停止')};
    console.log(await stepAutopilot(${JSON.stringify(done.id)},{start:unexpected,stopJob:unexpected,flow:{startReview:unexpected}}));
  `], c.repo, c.env);
  assert.equal(cold.code, 0, cold.stderr); assert.equal(cold.stdout.trim(), 'ended');
  assert.equal(await readFile(file, 'utf8'), saved);
  const sent: string[] = [];
  const notices = {
    credentials: async () => ({ webhook: 'https://open.feishu.cn/open-apis/bot/v2/hook/offline_fixture' }),
    request: async (_url: string, body: string) => { sent.push(JSON.parse(body).content.text); return { status: 200, body: '{"code":0}' }; },
  };
  await consumeOwnerNotices(notices); await consumeOwnerNotices(notices);
  const [notice, ...others] = await readOwnerNotices();
  assert.deepEqual(others, []); assert.equal(notice.id, done.ownerEvent);
  assert.equal(notice.run, done.id); assert.equal(notice.state, 'delivered'); assert.equal(notice.attempts, 1);
  assert.equal(sent.length, 1); assert.ok(sent[0].includes(done.id)); assert.match(sent[0], /需要主人处理/);
  assert.equal((await c.jobs()).length, 3);
});

for (const action of ['accept', 'correct', 'handoff', 'split', 'owner'] as const) test(`自动负责人：Claude Code 替身 ${action} 绑定原任务证据并进入现有处理`, {
  skip: process.platform === 'win32' ? 'Windows 产品入口未开放 Claude Code 通道' : false,
}, async t => {
  const c = await world(t, { reviewer: 'claude-opus:high', action, canonical: action === 'correct' });
  const done = await finish(c.run.id, action === 'correct' ? { flow: { offlineCorrection: { mode: 'offline_fixture' } } } : {});
  const evidence = await reviewerEvidence(done.id), decision = done.flow!.lead!.decisions[0];
  const job = await readJob(done.flow!.reviews[0].jobs![0]);
  assert.equal(done.flow!.lead!.authority, 'claude-opus:high');
  assert.equal(job.who, 'claude-opus'); assert.equal(job.effort, 'high');
  assert.equal(job.mode, 'read-only'); assert.equal(job.autopilotRole, 'reviewer'); assert.equal(Boolean(job.network), false);
  assert.equal(job.autopilot!.run, done.id); assert.equal(job.autopilot!.token, decision.token);
  assert.deepEqual(decision.jobs, [job.id]);
  assert.equal(decision.reply.action, action); assert.deepEqual(decision.reply.binding, evidence.data.binding);
  assert.equal(decision.reply.binding.capsule, c.run.flow!.lead!.origin.fingerprint);
  assert.match(await readFile(join(jobDir(job.id), 'report.md'), 'utf8'), new RegExp(LEAD_REVIEW_OPEN));
  assert.equal(done.state, action === 'accept' ? 'completed' : 'needs_owner', done.reason);
  if (action === 'accept') {
    assert.equal(done.flow!.accepted, decision.reply.binding.candidate);
    assert.equal(done.flow!.verification?.ok, true);
  } else if (action === 'correct' || action === 'split') {
    assert.equal(decision.compilation!.capsules.length, action === 'correct' ? 1 : 2);
    assert.deepEqual(decision.compilation!.source, decision.reply.binding);
  } else assert.match(done.ownerNote!, action === 'handoff' ? /负责人请求换人/ : /负责人请求主人接手/);
  assert.equal((await c.jobs()).length, 2);
});


for (const target of ['capsule', 'spec', 'list'] as const) test(`项目认领启动竞态：find期间${target}来源变化不得获得starting或启动权`, async t => {
  const c = await world(t, { action: 'correct', canonical: true });
  await next(c.run.id); await next(c.run.id); await next(c.run.id);
  const pending = await readAutopilot(c.run.id);
  const report = await readFile(join(jobDir(pending.action!.jobs![0]), 'report.md'), 'utf8');
  await consumeOfflineLeadCorrection(pending.id, pending.action!.token, report, { mode: 'offline_fixture', prepareStart: true });
  const before = await readAutopilot(pending.id), bytes = await readFile(join(autopilotDir(pending.id), 'run.json'), 'utf8');
  let starts = 0;
  await assert.rejects(stepAutopilot(pending.id, { offlinePlanningStart: true,
    find: async () => {
      const rel = target === 'capsule' ? 'docs/execution/TASK-001/attempt-02.md' : target === 'spec' ? 'docs/tasks/TASK-001.md' : 'docs/TASK_LIST.md';
      const file = join(c.repo, rel), old = await readFile(file, 'utf8');
      const changed = target === 'capsule' ? old + '\n人工并发修改\n' : target === 'spec'
        ? old.replace('current_attempt: `02`', 'current_attempt: `01`') : old.replace('attempt-02', 'attempt-01');
      assert.notEqual(changed, old); await writeFile(file, changed); return null;
    }, start: async () => { starts++; throw new Error('must not start stale claim'); }
  }), /规划启动制品或指针已变化/);
  const after = await readAutopilot(pending.id);
  assert.equal(starts, 0); assert.equal(after.action!.planning!.stage, 'prepared');
  assert.equal(after.action!.token, before.action!.token); assert.equal(after.attemptCount, before.attemptCount);
  assert.equal(await readFile(join(autopilotDir(pending.id), 'run.json'), 'utf8'), bytes);
});


test('项目认领启动竞态：平台项目锁竞争者不能穿过find与启动准入', async t => {
  const c = await world(t, { action: 'correct', canonical: true });
  await next(c.run.id); await next(c.run.id); await next(c.run.id);
  const pending = await readAutopilot(c.run.id), report = await readFile(join(jobDir(pending.action!.jobs![0]), 'report.md'), 'utf8');
  await consumeOfflineLeadCorrection(pending.id, pending.action!.token, report, { mode: 'offline_fixture', prepareStart: true });
  const entered = join(c.temp, 'project-lock-entered'), ready = join(c.temp, 'project-lock-ready');
  const code = `import {withLock} from ${JSON.stringify(new URL('../src/core/fsx.ts', import.meta.url).href)};
    import {writeFile} from 'node:fs/promises';
    await writeFile(${JSON.stringify(ready)},'ready');
    await withLock(${JSON.stringify(join(c.repo, 'docs'))},()=>writeFile(${JSON.stringify(entered)},'entered'));`;
  let contender: Promise<Awaited<ReturnType<typeof exec>>> | undefined, starts = 0;
  await assert.rejects(stepAutopilot(pending.id, { offlinePlanningStart: true,
    find: async () => {
      contender = exec(process.execPath, ['--input-type=module', '-e', code], c.repo, c.env);
      await until(async () => access(ready).then(()=>true,()=>false), Boolean, 5000);
      await new Promise(resolve => setTimeout(resolve, 150));
      await assert.rejects(access(entered)); return null;
    }, start: async () => { starts++; await assert.rejects(access(entered)); throw new Error('fixture: stop before worker'); }
  }), /fixture: stop before worker/);
  const result = await contender!; assert.equal(result.code, 0, result.stderr);
  assert.equal(await readFile(entered, 'utf8'), 'entered'); assert.equal(starts, 1);
  assert.equal((await readAutopilot(pending.id)).action!.planning!.stage, 'starting', '未知启动仍留starting，不回退重派');
});


for (const mode of ['registry', 'identity', 'corrupt', 'unknown', 'publication', 'missing', 'run-gap'] as const) test(`项目持久领取：${mode}不得转移领取或重复启动`, async t => {
  const c = await world(t, { action: 'correct', canonical: true });
  await next(c.run.id); await next(c.run.id); await next(c.run.id);
  const pending = await readAutopilot(c.run.id), report = await readFile(join(jobDir(pending.action!.jobs![0]), 'report.md'), 'utf8');
  await consumeOfflineLeadCorrection(pending.id, pending.action!.token, report, { mode: 'offline_fixture', prepareStart: true });
  const file = join(c.repo, 'docs/.planning-transaction.json');
  const before = await readFile(file, 'utf8'); let starts = 0;
  const deps: AutopilotDeps = { offlinePlanningStart: true, find: async () => null,
    start: async () => { starts++; throw new Error('fixture: unknown external start'); } };
  if (mode === 'registry') {
    const second = join(c.temp, 'second-registry'), saved = process.env.XAGENTS_HOME;
    await mkdir(join(second, 'autopilots', pending.id), { recursive: true });
    await writeFile(join(second, 'autopilots', pending.id, 'run.json'), await readFile(join(autopilotDir(pending.id), 'run.json')));
    process.env.XAGENTS_HOME = second;
    try { await assert.rejects(stepAutopilot(pending.id, deps), /规划事务/); } finally { process.env.XAGENTS_HOME = saved; }
  } else if (mode === 'identity') {
    await updateAutopilot(pending.id, r => { r.created = new Date(Date.parse(r.created) - 60000).toISOString(); });
    await assert.rejects(stepAutopilot(pending.id, deps), /规划事务/);
  } else if (mode === 'run-gap') {
    const gap = JSON.parse(before), prepared = await readAutopilot(pending.id);
    gap.lease = {...gap.lease,action:prepared.action!.token,state:'starting'}; await writeFile(file,JSON.stringify(gap));
    assert.equal(await stepAutopilot(pending.id,deps),'ended');
    assert.equal(starts,0); assert.equal((await readAutopilot(pending.id)).ownerCode,'resume_unverified');
    assert.equal(await readFile(file,'utf8'),JSON.stringify(gap)); return;
  } else if (mode === 'missing') {
    const { rm } = await import('node:fs/promises'); await rm(file);
    await assert.rejects(stepAutopilot(pending.id, deps), /规划事务/);
    assert.equal(starts, 0); await assert.rejects(access(file)); return;
  } else if (mode === 'publication') {
    const { commitPlanningFiles } = await import('../src/core/planning-transaction.ts');
    const writes = JSON.parse(before).writes.map((w: { rel: string; after: string }) => ({ rel: w.rel, before: w.after, after: w.after + '\n' }));
    await assert.rejects(commitPlanningFiles(c.repo, 'e'.repeat(64), writes), /规划事务/);
  } else if (mode === 'corrupt') {
    const bad = JSON.parse(before); bad.claim.registry = 'f'.repeat(64); await writeFile(file, JSON.stringify(bad));
    await assert.rejects(stepAutopilot(pending.id, deps), /规划事务/);
    assert.equal(await readFile(file, 'utf8'), JSON.stringify(bad)); return;
  } else {
    await assert.rejects(stepAutopilot(pending.id, deps), /fixture: unknown external start/);
    const unknown = JSON.parse(await readFile(file, 'utf8'));
    unknown.lease.at = Date.now() - 30001; unknown.lease.until = unknown.lease.at + 30000;
    await writeFile(file, JSON.stringify(unknown));
    await stepAutopilot(pending.id, deps);
    assert.equal(starts, 1); assert.equal((await readAutopilot(pending.id)).state, 'needs_owner');
    assert.equal(JSON.parse(await readFile(file, 'utf8')).lease.state, 'starting'); return;
  }
  assert.equal(starts, 0); assert.equal(await readFile(file, 'utf8'), before);
});


for (const cut of [0,3,6]) test(`项目持久领取：发布断点${cut}后两个冷消费者恢复同一归属与原动作`, async t => {
  const c = await world(t, { action: 'correct', canonical: true });
  await next(c.run.id); await next(c.run.id); await next(c.run.id);
  const pending = await readAutopilot(c.run.id), report = await readFile(join(jobDir(pending.action!.jobs![0]), 'report.md'), 'utf8');
  const entry = new URL('../src/core/lead-runtime.ts', import.meta.url).href;
  const call = `consumeOfflineLeadCorrection(${JSON.stringify(pending.id)},${JSON.stringify(pending.action!.token)},${JSON.stringify(report)}`;
  const crash = await exec(process.execPath, ['--input-type=module','-e', `import {consumeOfflineLeadCorrection} from ${JSON.stringify(entry)};await ${call},{mode:'offline_fixture',prepareStart:true,boundary:async n=>{if(n===${cut})process.exit(73)}});`], c.repo, c.env);
  assert.equal(crash.code, 73, crash.stderr);
  const journal = JSON.parse(await readFile(join(c.repo, 'docs/.planning-transaction.json'), 'utf8'));
  assert.equal(journal.claim.run, pending.id); assert.equal(journal.lease.state, 'reserved');
  const code = `import {consumeOfflineLeadCorrection} from ${JSON.stringify(entry)};await ${call},{mode:'offline_fixture',prepareStart:true});`;
  const consumers = await Promise.all([1,2].map(()=>exec(process.execPath,['--input-type=module','-e',code],c.repo,c.env)));
  for (const result of consumers) assert.equal(result.code,0,result.stderr);
  const saved = await readAutopilot(pending.id), after = JSON.parse(await readFile(join(c.repo,'docs/.planning-transaction.json'),'utf8'));
  assert.equal(saved.flow!.lead!.decisions.length,1); assert.equal(saved.attemptCount,2); assert.equal(saved.action!.planning!.stage,'prepared');
  assert.deepEqual(after.claim,journal.claim); assert.equal(after.state,'committed'); assert.equal((await c.jobs()).length,2);
});


async function claimForRelease(t: TestContext) {
  const c = await world(t,{action:'correct',canonical:true});
  await next(c.run.id); await next(c.run.id); await next(c.run.id);
  const pending = await readAutopilot(c.run.id), report = await readFile(join(jobDir(pending.action!.jobs![0]),'report.md'),'utf8');
  const decision = await consumeOfflineLeadCorrection(pending.id,pending.action!.token,report,{mode:'offline_fixture',prepareStart:true});
  return {...c,pending,decision,journal:join(c.repo,'docs/.planning-transaction.json')};
}
async function publishAfterRelease(c: Awaited<ReturnType<typeof claimForRelease>>) {
  const artifact = c.decision.compilation!.capsules[0], reply = {schema:1,action:'correct',reason:'后继验证',candidate:'b'.repeat(64),capsule:artifact.fingerprint,change:{goal:'只修正 base.txt',acceptance:['定向验证通过']}};
  const result = await publishLeadCorrection(c.repo,{taskId:c.pending.taskId,currentAttempt:artifact.attempt,candidate:reply.candidate,findingIds:['F-02'],replyText:`${LEAD_REVIEW_OPEN}\n${JSON.stringify(reply)}\n${LEAD_REVIEW_CLOSE}`},{mode:'offline_fixture'});
  assert.equal(result.capsules[0].attempt,'03');
}

test('项目领取释放：正常prepared取消不造执行结果，双冷幂等后后继可发布',async t=>{
  const c = await claimForRelease(t), before = await readAutopilot(c.run.id);
  const stopped = await stopAutopilot(c.run.id);
  assert.equal(stopped.state,'stopped'); assert.equal(stopped.attemptCount,before.attemptCount);
  assert.equal(stopped.attempts.at(-1)!.outcome,undefined); assert.equal(stopped.attempts.at(-1)!.patch,undefined);
  await until(async()=>{await stepAutopilot(c.run.id);return JSON.parse(await readFile(c.journal,'utf8')).lease.state;},state=>state==='cancelled',5000);
  const marker=await readFile(c.journal,'utf8'), code=`import {stepAutopilot,stopAutopilot} from ${JSON.stringify(new URL('../src/core/autopilot-engine.ts',import.meta.url).href)};await stepAutopilot(${JSON.stringify(c.run.id)});await stopAutopilot(${JSON.stringify(c.run.id)});`;
  for(const child of await Promise.all([1,2].map(()=>exec(process.execPath,['--input-type=module','-e',code],c.repo,c.env))))assert.equal(child.code,0,child.stderr);
  assert.equal(await readFile(c.journal,'utf8'),marker);assert.equal((await c.jobs()).length,2);
  await publishAfterRelease(c);
});

for(const mode of ['stopped','alive','unknown','corrupt'] as const)test(`项目领取释放：${mode}按真实任务退出证据处理`,async t=>{
  const c=await claimForRelease(t), prepared=await readAutopilot(c.run.id), action=prepared.action!, template=await readJob(prepared.attempts[0].jobs![0]);
  const id=`${c.run.id}-release`, jobs:string[]=[], stopped:string[]=[];
  let worker:ReturnType<typeof spawn>|undefined;
  t.after(async()=>{if(worker&&worker.exitCode===null&&worker.signalCode===null){const exit=new Promise<void>(r=>worker!.once('exit',()=>r()));worker.kill();await exit;}});
  const deps:AutopilotDeps={offlinePlanningStart:true,find:async()=>jobs.length?jobs:null,start:async intent=>{
    if(mode==='unknown')throw new Error('fixture unknown start');
    worker=spawn(process.execPath,['-e','setInterval(()=>{},1000)'],{stdio:'ignore'});
    await new Promise<void>((resolve,reject)=>{worker!.once('spawn',resolve);worker!.once('error',reject);});
    await mkdir(jobDir(id));await writeFile(join(jobDir(id),'job.json'),JSON.stringify({...template,id,state:'running',pid:worker.pid,workerPid:undefined,setupPid:undefined,ended:undefined,exit:undefined,autopilot:{run:intent.run,token:intent.token}}));
    jobs.push(id);return{jobs:[id]};},stopJob:async job=>{
      stopped.push(job);if(job!==id||mode==='alive')return;
      const exit=new Promise<void>(r=>worker!.once('exit',()=>r()));worker!.kill();await exit;
      await updateJob(job,j=>{j.state='stopped';j.ended=new Date().toISOString();});
    }};
  if(mode==='unknown')await assert.rejects(stepAutopilot(c.run.id,deps),/fixture unknown/);
  else assert.equal(await stepAutopilot(c.run.id,deps),'waiting');
  const report=mode==='unknown'?'':await readFile(join(jobDir(id),'report.md'),'utf8').catch(()=>'');
  if(mode==='corrupt')await writeFile(join(jobDir(id),'job.json'),'{bad');
  const result=await stopAutopilot(c.run.id,deps);assert.equal(result.state,'stopped');
  await stepAutopilot(c.run.id);const lease=JSON.parse(await readFile(c.journal,'utf8')).lease;
  if(mode==='stopped'){
    assert.equal(lease.state,'stopped');assert.deepEqual(lease.jobs,[id]);assert.equal(alive(worker!.pid),false);
    assert.equal((await readAutopilot(c.run.id)).attempts.at(-1)!.outcome,undefined);
    assert.equal(await readFile(join(jobDir(id),'report.md'),'utf8').catch(()=>''),report);
    await publishAfterRelease(c);
  }else{
    assert.equal(lease.state,mode==='unknown'?'starting':'running');
    if(mode==='alive')assert.equal(alive(worker!.pid),true);
    if(mode==='alive'){
      const exit=new Promise<void>(r=>worker!.once('exit',()=>r()));worker!.kill();await exit;
      await updateJob(id,j=>{j.state='stopped';j.ended=new Date().toISOString();});
      await stepAutopilot(c.run.id);assert.equal(JSON.parse(await readFile(c.journal,'utf8')).lease.state,'stopped');
      await publishAfterRelease(c);return;
    }
    const {commitPlanningFiles}=await import('../src/core/planning-transaction.ts');
    const j=JSON.parse(await readFile(c.journal,'utf8'));
    await assert.rejects(commitPlanningFiles(c.repo,'c'.repeat(64),j.writes.map((w:{rel:string;after:string})=>({rel:w.rel,before:w.after,after:w.after+'\n'}))),/规划事务/);
  }
  assert.equal(result.attemptCount,prepared.attemptCount);assert.equal((await readAutopilot(c.run.id)).action,undefined);
});


for (const cut of [0,3,6]) test(`项目领取释放：发布断点${cut}未保存决定时正常停止并冷审计`,async t=>{
  const c=await world(t,{action:'correct',canonical:true});await next(c.run.id);await next(c.run.id);await next(c.run.id);
  const pending=await readAutopilot(c.run.id),report=await readFile(join(jobDir(pending.action!.jobs![0]),'report.md'),'utf8');
  const entry=new URL('../src/core/lead-runtime.ts',import.meta.url).href;
  const result=await exec(process.execPath,['--input-type=module','-e',`import {consumeOfflineLeadCorrection} from ${JSON.stringify(entry)};await consumeOfflineLeadCorrection(${JSON.stringify(pending.id)},${JSON.stringify(pending.action!.token)},${JSON.stringify(report)},{mode:'offline_fixture',prepareStart:true,boundary:async n=>{if(n===${cut})process.exit(73)}});`],c.repo,c.env);
  assert.equal(result.code,73,result.stderr);
  const before=await readAutopilot(pending.id);assert.equal(before.flow!.lead!.decisions.length,0);
  const stopped=await stopAutopilot(pending.id);assert.equal(stopped.state,'stopped');assert.equal(stopped.attemptCount,before.attemptCount);
  const journal=join(c.repo,'docs/.planning-transaction.json');
  await until(async()=>{await stepAutopilot(pending.id);return JSON.parse(await readFile(journal,'utf8')).lease.state;},state=>state==='cancelled',5000);
  const j=JSON.parse(await readFile(journal,'utf8'));assert.equal(j.state,'committed');assert.equal(j.claim.run,pending.id);
  assert.equal((await readAutopilot(pending.id)).flow!.lead!.decisions.length,0);assert.equal((await c.jobs()).length,2);
  const bytes=await readFile(journal,'utf8');await stopAutopilot(pending.id);assert.equal(await readFile(journal,'utf8'),bytes);
});


for(const mode of ['session','fallback','unavailable'] as const)test(`正常修正闭环：${mode}新正文实际执行并再次独立复审`,async t=>{
  const c=await world(t,{action:'correct',canonical:true});await next(c.run.id);await next(c.run.id);await next(c.run.id);
  const pending=await readAutopilot(c.run.id),original=pending.attempts[0].jobs![0],writer=await readJob(original),reviewer=await readJob(pending.action!.jobs![0]);
  await updateJob(original,j=>{j.session='fake-lead-session';});
  const observed=join(c.temp,'normal-correct-prompt'), fresh=mode==='session'?original:`${original}-normal-fallback`;
  let starts=0,publishes=0,reviews=0;
  const deps:AutopilotDeps={
    find:async(run,a)=>{try{const job=await readJob(fresh);return job.autopilot?.run===run.id&&job.autopilot.token===a.token?[fresh]:null;}catch{return null;}},
    start:async intent=>{
      starts++;assert.deepEqual(intent.previous,[original]);
      if(mode!=='session'&&starts===1){assert.deepEqual(intent.rounds,[{job:original,round:2}]);return{jobs:[],refusal:{run:intent.run,token:intent.token,kind:'session_unavailable',notStarted:true}};}
      if(mode==='session')assert.deepEqual(intent.rounds,[{job:original,round:2}]);else{assert.equal(intent.rounds,undefined);assert.equal(intent.mode,'retry');}
      const run=await readAutopilot(intent.run),cap=run.flow!.lead!.decisions[0].compilation!.capsules[0];
      assert.equal(intent.prompt,cap.text);assert.notEqual(intent.prompt,c.cap);
      await mkdir(jobDir(fresh),{recursive:true});
      const job={...writer,id:fresh,state:'done',ended:new Date().toISOString(),exit:0,workerPid:undefined,setupPid:undefined,session:mode==='session'?'fake-lead-session':undefined,
        resume:mode==='session'?{round:2,prompt:observed}:undefined,autopilot:{run:intent.run,token:intent.token},usage:{read:7,cached:0,out:3}};
      const code=`import {readFileSync,writeFileSync,appendFileSync} from 'node:fs';const prompt=readFileSync(0,'utf8');writeFileSync(${JSON.stringify(observed)},prompt);appendFileSync(${JSON.stringify(join(writer.worktree,'base.txt'))},${JSON.stringify('normal corrected\n')});const job=${JSON.stringify(job)};job.pid=process.pid;writeFileSync(${JSON.stringify(join(jobDir(fresh),'job.json'))},JSON.stringify(job));writeFileSync(${JSON.stringify(join(jobDir(fresh),'report.md'))},'normal correction completed');`;
      const child=spawn(process.execPath,['--input-type=module','-e',code],{cwd:writer.worktree,env:c.env,stdio:['pipe','ignore','pipe']});let err='';child.stderr.on('data',b=>err+=b);child.stdin.end(intent.prompt);
      assert.equal(await new Promise(resolve=>child.once('exit',resolve)),0,err);return{jobs:[fresh]};
    },
    flow:{correction:{publish:async(run,input,owner)=>{publishes++;return publishLeadCorrection(run.repo,input,{mode:'offline_fixture',owner});}},
      startReview:async(run,action)=>{
        reviews++;const packet=await leadPacket(run),data=JSON.parse(packet.split(LEAD_EVIDENCE_OPEN)[1].split(LEAD_EVIDENCE_CLOSE)[0]);
        const current=run.flow!.lead!.decisions[0].compilation!.capsules[0];assert.equal(data.binding.capsule,current.fingerprint);
        const id=`${run.id}-normal-review`,report=`${LEAD_REVIEW_OPEN}\n${JSON.stringify({schema:1,action:'accept',reason:'独立复审通过',...data.binding})}\n${LEAD_REVIEW_CLOSE}`;
        await mkdir(jobDir(id));const job={...reviewer,id,state:'done',ended:new Date().toISOString(),exit:0,workerPid:undefined,setupPid:undefined,autopilot:{run:run.id,token:action.token}};
        const code=`import {writeFileSync} from 'node:fs';const job=${JSON.stringify(job)};job.pid=process.pid;writeFileSync(${JSON.stringify(join(jobDir(id),'job.json'))},JSON.stringify(job));writeFileSync(${JSON.stringify(join(jobDir(id),'report.md'))},${JSON.stringify(report)});`;
        const result=await exec(process.execPath,['--input-type=module','-e',code],c.repo,c.env);assert.equal(result.code,0,result.stderr);return[id];
      },review:async jobs=>({running:false,report:await readFile(join(jobDir(jobs[0]),'report.md'),'utf8')})}
  };
  assert.equal(await stepAutopilot(c.run.id,deps),'acted');assert.equal(starts,0);
  if(mode!=='session'){assert.equal(await stepAutopilot(c.run.id,deps),'waiting');const held=await readAutopilot(c.run.id);assert.equal(held.action!.planning!.fallback,original);assert.equal(held.action!.resume,undefined);assert.equal((await c.jobs()).length,2);
    assert.deepEqual(held.action!.planning!.sessionRefusal,{kind:'session_unavailable',job:original,notStarted:true});
    const missing=structuredClone(held);delete missing.action!.planning!.sessionRefusal;assert.throws(()=>parseRun(missing,held.id),/规划回退来源无效/);
    const wrong=structuredClone(held);wrong.action!.planning!.sessionRefusal!.job='wrong-job';assert.throws(()=>parseRun(wrong,held.id),/会话拒绝绑定无效/);
    const ambiguous=JSON.parse(JSON.stringify(held));ambiguous.action.planning.sessionRefusal.notStarted=false;assert.throws(()=>parseRun(ambiguous,held.id),/会话拒绝绑定无效/);
    const resume=structuredClone(held);resume.action!.resume=[{job:original,round:2}];assert.throws(()=>parseRun(resume,held.id),/会话拒绝绑定无效/);}
  assert.equal(await stepAutopilot(c.run.id,deps),'acted');
  const corrected=await readAutopilot(c.run.id);assert.equal(corrected.state,'reviewing');assert.equal(corrected.action,undefined);
  assert.equal(await readFile(observed,'utf8'),corrected.flow!.lead!.decisions[0].compilation!.capsules[0].text);
  const completed=await finish(c.run.id,deps);
  assert.equal(completed.state,'completed');assert.equal(starts,mode==='session'?1:2);assert.equal(publishes,1);assert.equal(reviews,1);
  assert.deepEqual(completed.flow!.lead!.decisions.map(d=>d.reply.action),['correct','accept']);
  assert.equal(completed.attemptCount,2);assert.equal(await c.git(['rev-parse','HEAD']),c.head);
  assert.equal(JSON.parse(await readFile(join(c.repo,'docs/.planning-transaction.json'),'utf8')).lease.state,'ended');
});


test('正常修正闭环：发布能力不全不发布不启动',async t=>{
  const c=await world(t,{action:'correct',canonical:true});await next(c.run.id);await next(c.run.id);await next(c.run.id);
  let publishes=0;assert.equal(await stepAutopilot(c.run.id,{flow:{correction:{publish:async()=>{publishes++;throw new Error('forbidden');}}}}),'ended');
  assert.equal(publishes,0);assert.equal((await c.jobs()).length,2);
  await assert.rejects(access(join(c.repo,'docs/.planning-transaction.json')));
});

test('正常修正闭环：发布落盘后实际退出，双冷消费者只启动同一任务一次',async t=>{
  const c=await world(t,{action:'correct',canonical:true});await next(c.run.id);await next(c.run.id);await next(c.run.id);
  const pending=await readAutopilot(c.run.id),original=pending.attempts[0].jobs![0];await updateJob(original,j=>{j.session='fake-lead-session';});
  const engine=new URL('../src/core/autopilot-engine.ts',import.meta.url).href,pub=new URL('../src/core/lead-capsule.ts',import.meta.url).href;
  const jobModule=new URL('../src/core/job.ts',import.meta.url).href,pathsModule=new URL('../src/core/paths.ts',import.meta.url).href;
  const marker=join(c.temp,'normal-start-count'),stop=join(c.temp,'normal-worker-stop');
  const source=(crash:boolean)=>`import {stepAutopilot} from ${JSON.stringify(engine)};import {publishLeadCorrection} from ${JSON.stringify(pub)};
    import {readJob} from ${JSON.stringify(jobModule)};import {jobDir} from ${JSON.stringify(pathsModule)};
    import {writeFile,appendFile} from 'node:fs/promises';import {join} from 'node:path';import {spawn} from 'node:child_process';
    await stepAutopilot(${JSON.stringify(c.run.id)},{flow:{correction:{publish:async(run,input,owner)=>{const result=await publishLeadCorrection(run.repo,input,{mode:'offline_fixture',owner});${crash?'process.exit(73);':''}return result;}}},
      find:async(run,a)=>{const job=await readJob(${JSON.stringify(original)});return job.autopilot.run===run.id&&job.autopilot.token===a.token?[job.id]:null;},
      start:async intent=>{await appendFile(${JSON.stringify(marker)},${JSON.stringify('one\n')});const job=await readJob(${JSON.stringify(original)});
        const worker=spawn(process.execPath,['-e',${JSON.stringify("const {existsSync}=require('node:fs');setInterval(()=>{if(existsSync("+JSON.stringify(stop)+"))process.exit(0)},20);setTimeout(()=>process.exit(0),15000);")}],{stdio:'ignore'});worker.unref();
        await new Promise((resolve,reject)=>{worker.once('spawn',resolve);worker.once('error',reject)});
        Object.assign(job,{state:'running',pid:worker.pid,workerPid:undefined,setupPid:undefined,ended:undefined,exit:undefined,session:'fake-lead-session',resume:{round:2,prompt:${JSON.stringify(marker)}},autopilot:{run:intent.run,token:intent.token}});
        await writeFile(join(jobDir(job.id),'job.json'),JSON.stringify(job));return {jobs:[job.id]};}});`;
  const crashed=await exec(process.execPath,['--input-type=module','-e',source(true)],c.repo,c.env);assert.equal(crashed.code,73,crashed.stderr);
  assert.equal((await readAutopilot(c.run.id)).flow!.lead!.decisions.length,0);
  const children=await Promise.all([1,2].map(()=>exec(process.execPath,['--input-type=module','-e',source(false)],c.repo,c.env)));
  try{
    for(const child of children)assert.equal(child.code,0,child.stderr);
    const run=await readAutopilot(c.run.id);assert.equal(run.flow!.lead!.decisions.length,1);assert.equal(run.attemptCount,2);
    assert.deepEqual(run.action!.jobs,[original]);assert.equal(await readFile(marker,'utf8'),'one\n');assert.equal((await c.jobs()).length,2);
  }finally{await writeFile(stop,'stop');}
  const worker=await readJob(original);await until(async()=>!alive(worker.pid),Boolean,5000);
});


async function normalCorrectionReady(t:TestContext){
  const c=await world(t,{action:'correct',canonical:true});await next(c.run.id);await next(c.run.id);await next(c.run.id);
  const pending=await readAutopilot(c.run.id), original=pending.attempts[0].jobs![0];
  await updateJob(original,j=>{j.session='fake-lead-session';});
  const deps:AutopilotDeps={flow:{correction:{publish:(run,input,owner)=>publishLeadCorrection(run.repo,input,{mode:'offline_fixture',owner})}},find:async()=>null,start:async()=>{throw new Error('must not start');}};
  assert.equal(await stepAutopilot(c.run.id,deps),'acted');
  return {...c,original,deps};
}
async function disableNormalWriter(who:'codex'|'codex-luna'){
  const settings=await readSettings();await writeSettings({workers:{...settings.workers,[who]:{...settings.workers[who],enabled:false}}});
  assert.equal((await readSettings()).workers[who].enabled,false);
}
for(const mode of ['writer-before','writer-find','reviewer-find','minutes-find','usage-find'] as const)test(`正常修正准入：${mode}不启动并取消归属不退款`,async t=>{
  const c=await normalCorrectionReady(t),before=await readAutopilot(c.run.id);let starts=0;
  if(mode==='writer-before')await disableNormalWriter('codex');
  c.deps.find=async()=>{
    if(mode==='writer-find')await disableNormalWriter('codex');
    if(mode==='reviewer-find')await disableNormalWriter('codex-luna');
    if(mode==='minutes-find')await updateAutopilot(c.run.id,r=>{r.elapsedSeconds=r.policy.minutes*60;});
    if(mode==='usage-find')await updateAutopilot(c.run.id,r=>{r.usageLimit=(r.usage?.read??0)+(r.usage?.out??0);});
    return null;
  };c.deps.start=async()=>{starts++;throw new Error('must not start after gate');};
  assert.equal(await stepAutopilot(c.run.id,c.deps),'ended');assert.equal(starts,0);assert.equal((await c.jobs()).length,2);
  const ended=await readAutopilot(c.run.id);assert.equal(ended.state,'needs_owner');assert.equal(ended.attemptCount,before.attemptCount);
  assert.equal(ended.attempts.at(-1)!.outcome,undefined);assert.equal(ended.attempts.at(-1)!.jobs,undefined);
  if(mode==='minutes-find')assert.equal(ended.limit,'minutes');else if(mode==='usage-find')assert.equal(ended.limit,'usage');else assert.equal(ended.limit,undefined);
  await until(async()=>{await stepAutopilot(c.run.id);return JSON.parse(await readFile(join(c.repo,'docs/.planning-transaction.json'),'utf8')).lease.state;},s=>s==='cancelled',5000);
  const bytes=await readFile(join(autopilotDir(c.run.id),'run.json'),'utf8');await stepAutopilot(c.run.id);
  assert.equal(await readFile(join(autopilotDir(c.run.id),'run.json'),'utf8'),bytes);
});

test('正常修正准入：启动后禁用仍双冷认原worker，不再start',async t=>{
  const c=await normalCorrectionReady(t),template=await readJob(c.original),observed=join(c.temp,'normal-policy-worker');let starts=0;
  let worker:ReturnType<typeof spawn>|undefined;
  t.after(async()=>{if(worker&&worker.exitCode===null&&worker.signalCode===null){const exit=new Promise<void>(r=>worker!.once('exit',()=>r()));worker.kill();await exit;}});
  c.deps.find=async(run,a)=>{const job=await readJob(c.original);return job.autopilot?.run===run.id&&job.autopilot.token===a.token?[job.id]:null;};
  c.deps.start=async intent=>{
    starts++;worker=spawn(process.execPath,['-e',`const{readFileSync,writeFileSync}=require('node:fs');writeFileSync(${JSON.stringify(observed)},readFileSync(0,'utf8'));setInterval(()=>{},1000);`],{stdio:['pipe','ignore','ignore']});worker.stdin.end(intent.prompt);
    await until(async()=>readFile(observed,'utf8').catch(()=>''),text=>text===intent.prompt,5000);
    await updateJob(c.original,j=>{j.state='running';j.pid=worker!.pid;j.workerPid=undefined;j.setupPid=undefined;delete j.ended;delete j.exit;j.resume={round:2,prompt:observed};j.autopilot={run:intent.run,token:intent.token};});
    return{jobs:[c.original]};
  };
  assert.equal(await stepAutopilot(c.run.id,c.deps),'waiting');await disableNormalWriter('codex');
  const code=`import {stepAutopilot} from ${JSON.stringify(new URL('../src/core/autopilot-engine.ts',import.meta.url).href)};import {readJob} from ${JSON.stringify(new URL('../src/core/job.ts',import.meta.url).href)};
    await stepAutopilot(${JSON.stringify(c.run.id)},{flow:{correction:{publish:async()=>{throw new Error('must not publish')}}},find:async(run,a)=>{const j=await readJob(${JSON.stringify(c.original)});return j.autopilot.run===run.id&&j.autopilot.token===a.token?[j.id]:null},start:async()=>{throw new Error('must not restart')}});`;
  for(const child of await Promise.all([1,2].map(()=>exec(process.execPath,['--input-type=module','-e',code],c.repo,c.env))))assert.equal(child.code,0,child.stderr);
  assert.equal(starts,1);assert.equal(alive(worker!.pid),true);assert.deepEqual((await readAutopilot(c.run.id)).action!.jobs,[c.original]);
  assert.equal((await readAutopilot(c.run.id)).attemptCount,2);assert.equal((await c.jobs()).length,2);
  const exit=new Promise<void>(r=>worker!.once('exit',()=>r()));worker!.kill();await exit;
  await updateJob(c.original,j=>{j.state='stopped';j.ended=new Date().toISOString();});await stopAutopilot(c.run.id);
  assert.equal(JSON.parse(await readFile(join(c.repo,'docs/.planning-transaction.json'),'utf8')).lease.state,'stopped');
});


async function prepareNormalBoundary(id:string){
  const deps:AutopilotDeps={flow:{correction:{publish:(run,input,owner)=>publishLeadCorrection(run.repo,input,{mode:'offline_fixture',owner})}},find:async()=>null,start:async()=>{throw new Error('publication must not start worker');}};
  assert.equal(await stepAutopilot(id,deps),'acted');
  return (await readAutopilot(id)).flow!.lead!.decisions[0];
}


for(const mode of ['token','unknown','jobs'] as const)test(`正常会话拒绝：${mode}不产生回退或重复启动`,async t=>{
  const c=await normalCorrectionReady(t);let starts=0;
  c.deps.start=async intent=>{starts++;return{jobs:mode==='jobs'?['unverified-job']:[],refusal:JSON.parse(JSON.stringify({run:intent.run,token:mode==='token'?'wrong-token':intent.token,kind:'session_unavailable',notStarted:mode==='unknown'?false:true}))};};
  await assert.rejects(stepAutopilot(c.run.id,c.deps),/未证明原续接尚未启动/);
  const held=await readAutopilot(c.run.id);assert.equal(held.action!.planning!.stage,'starting');assert.equal(held.action!.planning!.fallback,undefined);
  assert.equal(await stepAutopilot(c.run.id,c.deps),'ended');assert.equal(starts,1);assert.equal((await c.jobs()).length,2);
  assert.equal((await readAutopilot(c.run.id)).ownerCode,'resume_unverified');
  assert.equal(JSON.parse(await readFile(join(c.repo,'docs/.planning-transaction.json'),'utf8')).lease.state,'starting');
});

async function refusedCorrection(t: TestContext) {
  const c = await world(t, { action: 'correct', canonical: true });
  await next(c.run.id); await next(c.run.id); await next(c.run.id);
  const pending = await readAutopilot(c.run.id), original = pending.attempts[0].jobs![0];
  await updateJob(original, j => { j.session = 'fake-lead-session'; });
  const deps: AutopilotDeps = {
    flow: { correction: { publish: (run, input, owner) => publishLeadCorrection(run.repo, input, { mode: 'offline_fixture', owner }) } },
    find: async () => null,
    start: async intent => ({ jobs: [], refusal: { run: intent.run, token: intent.token, kind: 'session_unavailable' as const, notStarted: true as const } }),
  };
  assert.equal(await stepAutopilot(c.run.id, deps), 'acted');
  assert.equal(await stepAutopilot(c.run.id, deps), 'waiting');
  const held = await readAutopilot(c.run.id);
  assert.equal(held.action!.planning!.fallback, original);
  assert.deepEqual(held.action!.planning!.sessionRefusal, { kind: 'session_unavailable', job: original, notStarted: true });
  return { ...c, original, held };
}

test('正常纠偏：会话不可续接后冷重读，用快照派一个新写手', async t => {
  const c = await refusedCorrection(t);
  const capsule = currentLeadCapsule(c.held.flow!.lead!), token = c.held.action!.token;
  const first = await preparePlanningSnapshot(c.repo, c.held.base, capsule);
  assert.deepEqual(await preparePlanningSnapshot(c.repo, c.held.base, capsule), first);
  await c.git(['add', '-A']);
  await c.git(['reset', '-q', 'HEAD', '--', capsule.rel, 'docs/.planning-transaction.json', 'docs/.lock/owner.json']);
  await c.git(['commit', '-m', '留下未提交的当前执行说明']);
  const engine = new URL('../src/core/autopilot-engine.ts', import.meta.url).href;
  const source = `import { stepAutopilot, startByDispatch, findInJobs } from ${JSON.stringify(engine)};
    const result = await stepAutopilot(${JSON.stringify(c.run.id)}, { flow: { correction: { publish: async () => { throw new Error('must not republish'); } } }, start: startByDispatch, find: findInJobs });
    console.log(result);`;
  const cold = await exec(process.execPath, ['--input-type=module', '-e', source], c.repo, c.env);
  assert.equal(cold.code, 0, cold.stderr);
  const writers = (await c.jobs()).filter(job => job.autopilot?.token === token);
  assert.equal(writers.length, 1);
  const job = writers[0];
  assert.equal(job.autopilotRole, 'writer');
  assert.equal(job.project, 'demo');
  assert.equal(job.base, c.held.base);
  assert.notEqual(job.id, c.original);
  const prompt = await readFile(join(jobDir(job.id), 'prompt.md'), 'utf8');
  assert.match(prompt, /只修正 base.txt/);
  assert.equal(prompt.includes(c.cap), false);
  const saved = await readPlanningSnapshot({ project: await realpath(c.repo), base: c.held.base, transaction: first.transaction, rel: capsule.rel, digest: first.digest });
  assert.equal(saved.text, capsule.text);
  assert.equal(saved.transaction, `plan:${capsule.taskId}:${capsule.attempt}:${capsule.fingerprint}`);
  const again = await exec(process.execPath, ['--input-type=module', '-e', source], c.repo, c.env);
  assert.equal(again.code, 0, again.stderr);
  assert.equal((await c.jobs()).filter(item => item.autopilot?.token === token).length, 1);
});

for (const abnormal of [true, false]) test(`正常纠偏：${abnormal ? '同名异常平台文件' : '无关脏文件'}拒绝派发`, async t => {
  const c = await refusedCorrection(t);
  const capsule = currentLeadCapsule(c.held.flow!.lead!);
  await c.git(['add', '-A']);
  await c.git(['reset', '-q', 'HEAD', '--', capsule.rel, 'docs/.planning-transaction.json', 'docs/.lock/owner.json']);
  await c.git(['commit', '-m', 'prepare correction boundary']);
  if (abnormal) await writeFile(join(c.repo, 'docs/.planning-transaction.json'), '{}');
  else await writeFile(join(c.repo, 'unrelated.txt'), 'dirty');
  const before = (await c.jobs()).length;
  await assert.rejects(stepAutopilot(c.run.id, {
    flow: { correction: { publish: async () => { throw new Error('must not publish'); } } },
    start: startByDispatch, find: findInJobs,
  }));
  assert.equal((await c.jobs()).length, before);
});

test('正常纠偏：首次采样前替换锁令牌，拒绝启动', async t => {
  const c = await refusedCorrection(t);
  const capsule = currentLeadCapsule(c.held.flow!.lead!);
  const ownerFile = join(c.repo, 'docs/.lock/owner.json');
  await c.git(['add', '-A']);
  await c.git(['reset', '-q', 'HEAD', '--', capsule.rel, 'docs/.planning-transaction.json', 'docs/.lock/owner.json']);
  await c.git(['commit', '-m', 'prepare lock identity test']);
  const before = (await c.jobs()).length;
  await assert.rejects(stepAutopilot(c.run.id, {
    flow: { correction: { publish: async () => { throw new Error('must not republish'); } } },
    find: findInJobs,
    start: async intent => {
      const original = await readFile(ownerFile, 'utf8');
      await writeFile(ownerFile, JSON.stringify({ ...JSON.parse(original), token: 'different-lock-token' }));
      try { return await startByDispatch(intent); }
      finally { await writeFile(ownerFile, original); }
    },
  }), /项目锁持有者不符/);
  assert.equal((await c.jobs()).length, before);
});

test('正常纠偏：预留启动后候选补丁变化，拒绝回退派发', async t => {
  const c = await refusedCorrection(t);
  const capsule = currentLeadCapsule(c.held.flow!.lead!);
  const original = await readJob(c.original);
  await c.git(['add', '-A']);
  await c.git(['reset', '-q', 'HEAD', '--', capsule.rel, 'docs/.planning-transaction.json', 'docs/.lock/owner.json']);
  await c.git(['commit', '-m', 'prepare candidate boundary test']);
  const before = (await c.jobs()).length;
  const changed = join(original.worktree!, 'base.txt');
  await assert.rejects(stepAutopilot(c.run.id, {
    flow: { correction: { publish: async () => { throw new Error('must not republish'); } } },
    find: findInJobs,
    start: async intent => {
      await writeFile(changed, 'candidate changed\n');
      return startByDispatch(intent);
    },
  }), /纠偏候选补丁已变化/);
  assert.equal((await c.jobs()).length, before);
  assert.equal(await readFile(changed, 'utf8'), 'candidate changed\n');
});

test('正常纠偏：未知启动与重复调用都不重派', async t => {
  const c = await refusedCorrection(t);
  const before = (await c.jobs()).length;
  await assert.rejects(startByDispatch({
    run: c.run.id, token: c.held.action!.token, project: c.held.project, taskId: c.held.taskId, who: c.held.who, ro: c.held.ro,
    node: c.held.action!.node, attempt: c.held.action!.attempt, mode: 'retry', prompt: currentLeadCapsule(c.held.flow!.lead!).text,
    previous: [c.original],
  }), /没提交|ENOENT|持有者|归属/);
  await assert.rejects(startByDispatch({
    run: c.run.id, token: c.held.action!.token, project: c.held.project, taskId: c.held.taskId, who: c.held.who, ro: c.held.ro,
    node: c.held.action!.node, attempt: c.held.action!.attempt, mode: 'retry',
  }), /没提交|ENOENT|持有者|归属/);
  assert.equal((await c.jobs()).length, before);
  await updateAutopilot(c.run.id, run => { run.action!.planning!.stage = 'starting'; });
  let starts = 0;
  assert.equal(await stepAutopilot(c.run.id, {
    flow: { correction: { publish: async () => { throw new Error('must not republish'); } } },
    find: findInJobs, start: async () => { starts++; throw new Error('must not start'); },
  }), 'ended');
  assert.equal(starts, 0);
  assert.equal((await c.jobs()).length, before);
  assert.equal((await readAutopilot(c.run.id)).ownerCode, 'resume_unverified');
});

for (const mode of ['complete','eight','join-stale','join-stale-report','child-changed','review-missing','parent-unverified'] as const) test(`独立子任务汇合：${mode}`, async t => {
  const c=await world(t,{canonical:true});
  const done=await finish(c.run.id); assert.equal(done.state,'completed');
  await until(async()=>{const ids=[...done.attempts.flatMap(a=>a.jobs??[]),...done.flow!.reviews.flatMap(r=>r.jobs??[])];return(await Promise.all(ids.map(readJob))).every(j=>!alive(j.pid)&&!alive(j.workerPid)&&!alive(j.setupPid));});
  const {contractMetadata,readHandoffReport}=await import('../src/core/task-plan.ts');
  const {finalizeSplitParent}=await import('../src/core/split-join.ts');
  const closed=c.cap.replace('- dispatch_state: `READY`','- dispatch_state: `CLOSED`'),fingerprint=capsuleFingerprint(closed);
  const parentSpecPath=join(c.repo,'docs/tasks/TASK-001.md');
  const relation={schema:1,parent:'TASK-001',attempt:'01',capsule:fingerprint,join:'independent-review',children:[{taskId:'TASK-002',node:'child',dependsOn:[]}]};
  const originalSpec=await readFile(parentSpecPath,'utf8');
  const childSpec=originalSpec.replaceAll('TASK-001','TASK-002').replace('- status: `READY`','- status: `PASSED`')
    .replace(/(?=^## )/m,`- parent_task: \`TASK-001\`\n- parent_capsule: \`${fingerprint}\`\n\n`);
  const childCap=closed.replaceAll('TASK-001','TASK-002');
  const childReview='# Review Record\n- handoff_contract: `1`\n- task_id: `TASK-002`\n- attempt: `01`\n- capsule: `docs/execution/TASK-002/attempt-01.md`\n- verdict: `PASSED`\n- reviewer_role: `lead-ai`\n';
  await mkdir(join(c.repo,'docs/execution/TASK-002'),{recursive:true});await mkdir(join(c.repo,'docs/reviews/TASK-002'),{recursive:true});
  await writeFile(join(c.repo,'docs/tasks/TASK-002.md'),childSpec);await writeFile(join(c.repo,'docs/execution/TASK-002/attempt-01.md'),childCap);
  await writeFile(join(c.repo,'docs/reviews/TASK-002/attempt-01.md'),childReview);
  await writeFile(c.capsulePath,closed);
  await writeFile(parentSpecPath,originalSpec.replace('- status: `READY`','- status: `IN_PROGRESS`').replace(/(?=^## )/m,`- split_relation: \`${JSON.stringify(relation)}\`\n\n`));
  const list=join(c.repo,'docs/TASK_LIST.md');await writeFile(list,(await readFile(list,'utf8')).replace('| READY |','| IN_PROGRESS |')+'| [TASK-002](tasks/TASK-002.md) | 子任务 | PASSED | P1 | High | none | attempt-01 |\n');
  if(mode==='eight') {
    for(let i=3;i<=9;i++) {
      const id=`TASK-${String(i).padStart(3,'0')}`;
      relation.children.push({taskId:id,node:`child${i}`,dependsOn:[]});
      await mkdir(join(c.repo,`docs/execution/${id}`),{recursive:true});await mkdir(join(c.repo,`docs/reviews/${id}`),{recursive:true});
      await writeFile(join(c.repo,`docs/tasks/${id}.md`),childSpec.replaceAll('TASK-002',id));
      await writeFile(join(c.repo,`docs/execution/${id}/attempt-01.md`),childCap.replaceAll('TASK-002',id));
      await writeFile(join(c.repo,`docs/reviews/${id}/attempt-01.md`),childReview.replaceAll('TASK-002',id));
      await writeFile(list,(await readFile(list,'utf8'))+`| [${id}](tasks/${id}.md) | 子任务 | PASSED | P1 | High | none | attempt-01 |\n`);
    }
    await writeFile(parentSpecPath,originalSpec.replace('- status: `READY`','- status: `IN_PROGRESS`').replace(/(?=^## )/m,`- split_relation: \`${JSON.stringify(relation)}\`\n\n`));
  }
  const before=await readFile(parentSpecPath,'utf8');
  if(mode==='child-changed')await writeFile(join(c.repo,'docs/tasks/TASK-002.md'),childSpec.replace('`PASSED`','`IN_PROGRESS`'));
  if(mode==='review-missing')await writeFile(join(c.repo,'docs/reviews/TASK-002/attempt-01.md'),childReview.replace('`PASSED`','`CHANGES_REQUESTED`'));
  if(mode==='parent-unverified') {
    await assert.rejects(updateAutopilot(done.id,r=>{r.flow!.verification!.ok=false;}),/缺少已通过/);
    await updateAutopilot(done.id,r=>{r.state='verifying';delete r.ended;r.flow!.verification!.ok=false;});
  }
  if(!['complete','eight','join-stale','join-stale-report'].includes(mode)){
    if(mode==='parent-unverified')assert.equal(await finalizeSplitParent(done.id),false);else assert.equal(await finalizeSplitParent(done.id),false);
    assert.equal(await readFile(parentSpecPath,'utf8'),before);return;
  }
  await stepAutopilot(done.id);assert.equal(contractMetadata(await readFile(parentSpecPath,'utf8')).status,'IN_PROGRESS');
  const template=await readJob(done.flow!.reviews.at(-1)!.jobs![0]);let joins=0;
  const deps:AutopilotDeps={flow:{splitJoin:{startReview:async(run,action,packet)=>{
    joins++;const id=template.id+'-join',dir=jobDir(id);await mkdir(dir);
    const script=`import {readFileSync,writeFileSync} from 'node:fs';const p=readFileSync(0,'utf8');writeFileSync(${JSON.stringify(join(dir,'observed-prompt.md'))},p);const d=JSON.parse(p.split('<<<XAGENTS-LEAD-EVIDENCE>>>')[1].split('<<<XAGENTS-LEAD-EVIDENCE-END>>>')[0]);writeFileSync(${JSON.stringify(join(dir,'report.md'))},'<<<XAGENTS-LEAD-REVIEW>>>\\n'+JSON.stringify({schema:1,action:'accept',reason:'独立汇合替身',...d.binding,...${JSON.stringify(mode==='join-stale-report'?{capsule:capsuleFingerprint(c.cap)}:{})}})+'\\n<<<XAGENTS-LEAD-END>>>');`;
    const child=spawn(process.execPath,['--input-type=module','-e',script],{cwd:template.worktree,stdio:['pipe','ignore','pipe']});
    t.after(()=>{if(child.exitCode===null&&child.signalCode===null)child.kill();});
    const exited=new Promise<number|null>(resolve=>child.once('exit',resolve));
    await writeFile(join(dir,'job.json'),JSON.stringify({...template,id,state:'running',ended:undefined,exit:undefined,pid:child.pid,pidSince:undefined,workerPid:undefined,setupPid:undefined,queuedBy:undefined,autopilot:{run:run.id,token:action.token}}));
    child.stdin.end(packet);assert.equal(await exited,0);
    await updateJob(id,j=>{j.state='done';j.ended=new Date().toISOString();j.exit=0;});
    assert.ok(packet.includes('子制品不可变清单'));return[id];
  }}}};
  assert.equal(await stepAutopilot(done.id,deps),'acted');
  const joining=await readAutopilot(done.id);assert.equal(joining.state,'reviewing');assert.ok(joining.flow!.reviews.at(-1)!.splitJoin);assert.equal(joins,0);
  if(mode==='join-stale')await writeFile(join(c.repo,'docs/reviews/TASK-002/attempt-01.md'),childReview+'\nchanged before independent start\n');
  if(mode==='join-stale'||mode==='join-stale-report'){
    const rejected=await finish(done.id,deps);assert.equal(rejected.state,'needs_owner');assert.equal(joins,mode==='join-stale'?0:1);
    assert.equal(contractMetadata(await readFile(parentSpecPath,'utf8')).status,'IN_PROGRESS');return;
  }
  await runAutopilot(done.id,{...deps,pollMs:1});const joinedRun=await readAutopilot(done.id);assert.equal(contractMetadata(await readFile(parentSpecPath,'utf8')).status,'PASSED');assert.equal(joinedRun.state,'completed',JSON.stringify({reason:joinedRun.ownerNote,joins,code:joinedRun.ownerCode}));assert.equal(joins,1);
  await stepAutopilot(done.id,deps);assert.equal(joins,1);assert.equal(contractMetadata(await readFile(parentSpecPath,'utf8')).status,'PASSED');
  const report=await readHandoffReport(c.repo);assert.deepEqual(report.diagnostics,[]);assert.equal(report.splitGroups![0].state,'completed');assert.deepEqual(report.dispatchable,[]);
  const bytes=await readFile(join(c.repo,'docs/.planning-transaction.json'),'utf8');
  const receipt=JSON.parse(bytes);assert.equal(receipt.writes.length,4);assert.equal(receipt.guards.length,relation.children.length*3+1);
  const entry=new URL('../src/core/autopilot-engine.ts',import.meta.url).href;
  const script=`const {stepAutopilot}=await import(${JSON.stringify(entry)});await stepAutopilot(${JSON.stringify(done.id)});`;
  const cold=await Promise.all([exec(process.execPath,['--input-type=module','-e',script],c.repo),exec(process.execPath,['--input-type=module','-e',script],c.repo)]);
  cold.forEach(r=>assert.equal(r.code,0,r.stderr));assert.equal(await readFile(join(c.repo,'docs/.planning-transaction.json'),'utf8'),bytes);
  // 后续子制品变化不可沿用旧汇合结果；读取侧同样失败关闭。
  await writeFile(join(c.repo,'docs/tasks/TASK-002.md'),childSpec+'\nchanged\n');
  const changed=await readHandoffReport(c.repo);assert.ok(changed.diagnostics.some(d=>d.code==='SPLIT_RELATION_INVALID'));assert.deepEqual(changed.dispatchable,[]);
});

for(const mode of ['cold','unknown','network'] as const)test(`正常有序回退：${mode}显式配置由正常消费者执行`,async t=>{
  const c=await world(t,{action:'handoff',canonical:true,writerFail:true,writerNoChange:true,fallbackWriters:['grok:high']});
  assert.equal(c.run.writerQueue!.configured,true);assert.deepEqual(c.run.writerQueue!.order,['codex:high','grok:high']);
  await next(c.run.id);await next(c.run.id);await next(c.run.id);
  const before=await readAutopilot(c.run.id),old=before.attempts[0].jobs![0];
  await until(async()=>{const j=await readJob(old);return !alive(j.pid)&&!alive(j.workerPid)&&!alive(j.setupPid);});
  // 明确替身分类；没有把真实异常散文自动解释成process_error。
  await updateJob(old,j=>{j.termination='process_error';delete j.queuedBy;});
  await next(c.run.id);const prepared=await readAutopilot(c.run.id);assert.equal(prepared.action!.handoff!.stage,'prepared');assert.deepEqual(prepared.who,['grok:high']);
  let starts=0;
  if(mode==='network'){
    await setNetworkAllowed(true);
    await assert.rejects(stepAutopilot(c.run.id,{start:async()=>{starts++;throw new Error('must not start');},find:async()=>null}),/网络设置已变化/);
    assert.equal(starts,0);assert.equal((await readAutopilot(c.run.id)).action!.handoff!.stage,'prepared');
    await setNetworkAllowed(false);await stopAutopilot(c.run.id);return;
  }
  if(mode==='unknown'){
    await updateAutopilot(c.run.id,r=>{r.action!.handoff!.stage='starting';});
    await stepAutopilot(c.run.id,{start:async()=>{starts++;throw new Error('must not start');},find:async()=>null});
    const stopped=await readAutopilot(c.run.id);assert.equal(stopped.state,'needs_owner');assert.equal(starts,0);assert.equal(stopped.attemptCount,2);return;
  }
  const template=await readJob(old),fresh=old+'-normal-queue',observed=join(c.temp,'normal-queue-prompt');
  let child:ReturnType<typeof spawn>|undefined;
  t.after(async()=>{if(child&&child.exitCode===null&&child.signalCode===null){const ended=new Promise<void>(resolve=>child!.once('exit',()=>resolve()));child.kill();await ended;}});
  await assert.rejects(stepAutopilot(c.run.id,{find:async()=>null,start:async intent=>{
    starts++;assert.equal(intent.prompt,c.cap);assert.deepEqual(intent.who,['grok:high']);
    child=spawn(process.execPath,['--input-type=module','-e',`import{readFileSync,writeFileSync}from'node:fs';writeFileSync(${JSON.stringify(observed)},readFileSync(0,'utf8'));setTimeout(()=>process.exit(0),15000);`],{cwd:template.worktree,stdio:['pipe','ignore','ignore']});
    child.stdin!.end(intent.prompt);await until(()=>readFile(observed,'utf8').catch(()=>''),x=>x===c.cap);
    await mkdir(jobDir(fresh));await writeFile(join(jobDir(fresh),'job.json'),JSON.stringify({...template,...selection('grok:high'),id:fresh,state:'running',ended:undefined,exit:undefined,termination:undefined,pid:child.pid,pidSince:undefined,workerPid:undefined,setupPid:undefined,queuedBy:undefined,autopilot:{run:intent.run,token:intent.token}}));
    throw new Error('fixture normal worker registered before action save');
  }}),/fixture normal worker/);
  const entry=new URL('../src/core/autopilot-engine.ts',import.meta.url).href;
  const script=`const {stepAutopilot}=await import(${JSON.stringify(entry)});await stepAutopilot(${JSON.stringify(c.run.id)});`;
  const cold=await Promise.all([exec(process.execPath,['--input-type=module','-e',script],c.repo),exec(process.execPath,['--input-type=module','-e',script],c.repo)]);
  cold.forEach(r=>assert.equal(r.code,0,r.stderr));const adopted=await readAutopilot(c.run.id);
  assert.equal(starts,1);assert.deepEqual(adopted.action!.jobs,[fresh]);assert.equal(adopted.writerQueue!.index,1);assert.equal(adopted.writerQueue!.configured,true);assert.equal(adopted.attemptCount,2);
  await stopAutopilot(c.run.id);await until(()=>Promise.resolve(!alive(child!.pid)));assert.equal((await readAutopilot(c.run.id)).state,'stopped');
});

test('正常有序回退：配置角色/重复/政策/联网拒绝，CLI实际识别专门参数',async t=>{
  const c=await world(t,{canonical:true});
  const base={project:'demo',taskId:'TASK-001',who:['codex:high'],reviewer:'codex-luna:high',leadReview:true};
  for(const fallbackWriters of [['codex:high'],['codex-luna:high'],Array(6).fill('grok:high')])await assert.rejects(createAutopilot({...base,fallbackWriters}),/候选|回退/);
  await assert.rejects(createAutopilot({...base,leadReview:false,fallbackWriters:['grok:high']}),/有序回退/);
  const settings=await readSettings();await writeSettings({workers:{...settings.workers,grok:{...settings.workers.grok,enabled:false}}});
  await assert.rejects(createAutopilot({...base,fallbackWriters:['grok:high']}),/禁用|不允许|未开启|关掉了/);
  await writeSettings({workers:settings.workers});await setNetworkAllowed(true);
  await assert.rejects(createAutopilot({...base,fallbackWriters:['grok:high']}),/联网时不开放/);
  const {dispatch}=await import('../src/core/dispatch.ts');let launches=0;
  await assert.rejects(dispatch(join(c.temp,'missing-prompt'),{who:['codex:high'],summary:'验证运行网络快照',expectedNetwork:false},async()=>{launches++;}),/联网设置已变化/);
  await setNetworkAllowed(false);
  await assert.rejects(dispatch(join(c.temp,'missing-prompt'),{who:['codex:high'],summary:'拒绝损坏网络快照',expectedNetwork:null as unknown as boolean},async()=>{launches++;}),/联网设置已变化/);assert.equal(launches,0);
  const cli=fileURLToPath(new URL('../src/cli/cli.ts',import.meta.url));
  const invalid=await exec(process.execPath,[cli,'autopilot','start','TASK-001','--project','demo','--who','codex:high','--fallback-writer','grok:high'],c.repo);
  assert.equal(invalid.code,1);assert.match(invalid.stderr,/有序回退/);assert.doesNotMatch(invalid.stderr,/未知.*选项/);
  const help=await exec(process.execPath,[cli,'autopilot','--help'],c.repo);assert.equal(help.code,0);assert.match(help.stdout,/--fallback-writer/);
});

test('子任务项目持有权：真实父审查发布、同owner子领取/双冷重读、兄弟与外来事务拒绝',async t=>{
  const c=await world(t,{action:'split',canonical:true,splitFiles:true});await next(c.run.id);await next(c.run.id);await next(c.run.id);
  const {publishLeadSplit}=await import('../src/core/lead-capsule.ts');
  const {claimSplitChild,readSplitProjectClaim,commitPlanningFiles,projectClaimLease}=await import('../src/core/planning-transaction.ts');
  const pending=await readAutopilot(c.run.id),action=pending.action!,report=await readFile(join(jobDir(action.jobs![0]),'report.md'),'utf8');
  const input={taskId:pending.taskId,currentAttempt:'01',candidate:pending.flow!.candidate!.hash,replyText:report,findingIds:['F-01']};
  const owner={run:pending.id,token:action.token,node:action.node,attempt:action.attempt,origin:pending.flow!.lead!.origin.fingerprint};
  const writes={one:['base.txt'],two:['part.txt']};
  const published=await publishLeadSplit(c.repo,input,writes,{mode:'offline_fixture',owner});
  assert.equal(published.compilation!.action,'split');assert.equal(published.compilation!.source.capsule,owner.origin);
  const before=await readSplitProjectClaim(c.run.id);assert.equal(before.kind,'split');assert.equal(before.capsule,published.proposal.parent.capsule);
  const first=published.proposal.children.find(x=>x.node==='one')!,second=published.proposal.children.find(x=>x.node==='two')!;
  await assert.rejects(claimSplitChild(c.run.id,second.taskId),/规划事务/);
  const entry=new URL('../src/core/planning-transaction.ts',import.meta.url).href;
  const script=`const{claimSplitChild}=await import(${JSON.stringify(entry)});const c=await claimSplitChild(${JSON.stringify(c.run.id)},${JSON.stringify(first.taskId)});console.log(c.fingerprint);`;
  const cold=await Promise.all([exec(process.execPath,['--input-type=module','-e',script],c.repo),exec(process.execPath,['--input-type=module','-e',script],c.repo)]);
  assert.ok(cold.some(r=>r.code===0),cold.map(r=>r.stderr).join('\n'));
  const claimed=await claimSplitChild(c.run.id,first.taskId),marker=join(c.repo,'docs/.planning-transaction.json'),bytes=await readFile(marker,'utf8');
  assert.match(claimed.text,/- dispatch_state: `CLAIMED`/);assert.equal(JSON.parse(bytes).claim.kind,'split');
  const repeat=await claimSplitChild(c.run.id,first.taskId);assert.equal(repeat.fingerprint,claimed.fingerprint);assert.equal(await readFile(marker,'utf8'),bytes);
  assert.deepEqual((await publishLeadSplit(c.repo,input,writes,{mode:'offline_fixture',owner})).compilation,published.compilation);
  assert.equal(await readFile(marker,'utf8'),bytes);
  await assert.rejects(commitPlanningFiles(c.repo,'e'.repeat(64),[{rel:'docs/tasks/TASK-999.md',before:null,after:'foreign'}]),/规划事务/);
  await assert.rejects(access(join(c.repo,'docs/tasks/TASK-999.md')),/ENOENT/);
  await assert.rejects(claimSplitChild(c.run.id,second.taskId),/规划事务/);
  await assert.rejects(claimSplitChild(c.run.id,'TASK-999'),/规划事务/);
  await assert.rejects(projectClaimLease(pending,action,'read'),/规划事务/);
  const sibling=await readFile(join(c.repo,second.spec.rel),'utf8');assert.match(sibling,/- status: `DRAFT`/);
  const created=pending.created;await updateAutopilot(c.run.id,r=>{r.created=new Date(Date.parse(created)-1000).toISOString();});
  await assert.rejects(claimSplitChild(c.run.id,first.taskId),/规划事务/);assert.equal(await readFile(marker,'utf8'),bytes);
});

async function independentSplitWorld(t:TestContext,mode:'complete'|'cold'|'isolation'|'budget'|'minimum'|'correct'|'correct-twice'|'runtime'){
  const c=await world(t,{action:'split',canonical:true,splitFiles:true,policy:mode==='minimum'?'short':'long'});
  const {publishLeadSplit}=await import('../src/core/lead-capsule.ts');
  const {assertAutopilotWorktree}=await import('../src/core/autopilot-worktree.ts');
  const starts:{taskId:string;role:string;token:string}[]=[];let publishes=0;
  const signal=join(c.temp,'allow-first-child');
  let writerTemplate:Awaited<ReturnType<typeof readJob>>,reviewTemplate:Awaited<ReturnType<typeof readJob>>;
  const children:ReturnType<typeof spawn>[]=[];t.after(async()=>{for(const child of children)if(child.exitCode===null&&child.signalCode===null){const done=new Promise<void>(r=>child.once('exit',()=>r()));child.kill();await done;}});
  const start=async(intent:{run:Awaited<ReturnType<typeof readAutopilot>>;taskId:string;node?:string;role:'writer'|'reviewer';token:string;prompt:string;worktree:string;branch:string;who:string;body?:string})=>{
    starts.push({taskId:intent.taskId,role:intent.role,token:intent.token});
    const id='split-'+intent.token,dir=jobDir(id);await mkdir(dir);
    const child=intent.run.splitExecution?.children.find(x=>x.taskId===intent.taskId);
    if(intent.role==='writer')assert.equal(intent.prompt,intent.body);
    const correction=(mode==='correct'||mode==='correct-twice')&&child?.node==='two';
    const reject=correction&&(child?.cap.attempt==='01'||mode==='correct-twice');
    const hold=intent.role==='writer'&&child?.node==='one'&&(mode==='cold'||mode==='budget'||mode==='runtime'&&starts.length<=2);
    const source=`import{readFileSync,writeFileSync,renameSync,existsSync}from'node:fs';import{join}from'node:path';
const prompt=readFileSync(0,'utf8');writeFileSync(${JSON.stringify(join(dir,'observed-prompt.md'))},prompt);
const finish=()=>{let report='outcome: completed';
${intent.role==='writer'?`writeFileSync(${JSON.stringify(child?.node==='one'?'base.txt':'part.txt')},${JSON.stringify(child?.node==='one'?'first-child-result\n':correction&&child?.cap.attempt==='01'?'second-child-incomplete\n':'second-child-result\n')});${mode==='isolation'&&child?.node==='two'?`writeFileSync('base.txt','clobbered sibling\\n');`:''}`:`const d=JSON.parse(prompt.split('<<<XAGENTS-LEAD-EVIDENCE>>>')[1].split('<<<XAGENTS-LEAD-EVIDENCE-END>>>')[0]);report=${JSON.stringify(LEAD_REVIEW_OPEN+'\n')}+JSON.stringify({schema:1,action:${JSON.stringify(reject?'correct':'accept')},reason:'实际独立子复审替身',...d.binding${reject?`,change:{goal:'修正 part.txt 的内容，保留已通过兄弟成果',acceptance:['part.txt 完成最终内容','不修改 base.txt']}`:''}})+${JSON.stringify('\n'+LEAD_REVIEW_CLOSE)};`}
writeFileSync(${JSON.stringify(join(dir,'report.md'))},report);const path=${JSON.stringify(join(dir,'job.json'))};const j=JSON.parse(readFileSync(path,'utf8'));writeFileSync(path+'.node',JSON.stringify({...j,state:'done',ended:new Date().toISOString(),exit:0,usage:{read:10,cached:0,out:5}}));renameSync(path+'.node',path);};
${hold?`const timer=setInterval(()=>{if(existsSync(${JSON.stringify(signal)})){clearInterval(timer);finish();}},20);setTimeout(()=>process.exit(2),15000).unref();`:'finish();'}
`;
    const childProcess=spawn(process.execPath,['--input-type=module','-e',source],{cwd:intent.worktree,stdio:['pipe','ignore','pipe']});children.push(childProcess);
    let errors='';childProcess.stderr!.on('data',x=>{errors+=x.toString();});
    const template=intent.role==='writer'?writerTemplate:reviewTemplate;
    await writeFile(join(dir,'job.json'),JSON.stringify({...template,...selection(intent.who),id,state:'running',created:new Date().toISOString(),started:new Date().toISOString(),ended:undefined,exit:undefined,
      worktree:intent.worktree,branch:intent.branch,base:intent.run.base,mode:intent.role==='writer'?'workspace-write':'read-only',autopilotRole:intent.role,
      autopilot:{run:intent.run.id,token:intent.token},plan:{taskId:intent.taskId,spec:`docs/tasks/${intent.taskId}.md`},pid:childProcess.pid,pidSince:undefined,workerPid:undefined,setupPid:undefined,
      queuedBy:undefined,stopRequested:undefined,termination:undefined,usage:undefined,runtime:undefined}));
    childProcess.stdin!.end(intent.prompt);
    await until(()=>readFile(join(dir,'observed-prompt.md'),'utf8').catch(()=>''),p=>p===intent.prompt,5000);
    if(childProcess.exitCode&&childProcess.exitCode!==0)assert.fail(errors);
    if(mode==='cold'&&hold)throw new Error('fixture group child registered before parent save');
    return[id];
  };
  const deps:AutopilotDeps={pollMs:2,flow:{
    splitExecution:{writeSets:{one:['base.txt'],two:['part.txt']},publish:async(run,input,owner,sets)=>{publishes++;return publishLeadSplit(run.repo,input,sets,{mode:'offline_fixture',owner});},
      start:async i=>start({run:i.run,taskId:i.child.taskId,role:i.role,token:i.token,prompt:i.prompt,worktree:i.target.worktree,branch:i.target.branch,who:i.who,body:i.child.cap.text})},
    splitJoin:{startReview:async(run,action,packet)=>{const target=await assertAutopilotWorktree(run,'reviewer');return start({run,taskId:run.taskId,role:'reviewer',token:action.token,prompt:packet,worktree:target.worktree,branch:target.branch,who:run.flow!.reviewer});}}
  }};
  await next(c.run.id,deps);await next(c.run.id,deps);await next(c.run.id,deps);
  const reviewing=await readAutopilot(c.run.id);writerTemplate=await readJob(reviewing.attempts[0].jobs![0]);reviewTemplate=await readJob(reviewing.action!.jobs![0]);
  await until(()=>Promise.resolve(!alive(writerTemplate.pid)&&!alive(reviewTemplate.pid)));
  return{...c,deps,starts,signal,get publishes(){return publishes;}};
}

test('正常独立子执行：双子领取/实际全文/共享预算/专用副本/独立汇合全程完成',async t=>{
  const c=await independentSplitWorld(t,'complete');await runAutopilot(c.run.id,c.deps);
  const run=await readAutopilot(c.run.id);assert.equal(run.state,'completed',JSON.stringify({note:run.ownerNote,group:run.splitExecution}));
  assert.equal(c.publishes,1);assert.equal(c.starts.length,5);assert.equal(run.splitExecution!.calls,4);assert.equal(aiAttempts(run),7);
  assert.ok(run.splitExecution!.children.every(x=>x.state==='passed'&&x.audit));assert.equal(run.splitExecution!.phase,'joining');
  const {assertAutopilotWorktree}=await import('../src/core/autopilot-worktree.ts');const target=await assertAutopilotWorktree(run,'writer');
  assert.equal(await readFile(join(target.worktree,'base.txt'),'utf8'),'first-child-result\n');assert.equal(await readFile(join(target.worktree,'part.txt'),'utf8'),'second-child-result\n');
  const {contractMetadata,readHandoffReport}=await import('../src/core/task-plan.ts');
  for(const child of run.splitExecution!.children){assert.equal(contractMetadata(await readFile(join(c.repo,`docs/tasks/${child.taskId}.md`),'utf8')).status,'PASSED');assert.match(await readFile(join(jobDir(child.writer!.job!),'observed-prompt.md'),'utf8'),new RegExp(child.taskId));}
  assert.equal(contractMetadata(await readFile(join(c.repo,'docs/tasks/TASK-001.md'),'utf8')).status,'PASSED');
  const report=await readHandoffReport(c.repo);assert.deepEqual(report.diagnostics,[]);assert.equal(report.splitGroups![0].state,'completed');
  assert.equal(await c.git(['rev-parse','HEAD']),c.head);const bytes=await readFile(join(c.repo,'docs/.planning-transaction.json'),'utf8');
  await stepAutopilot(c.run.id,c.deps);assert.equal(await readFile(join(c.repo,'docs/.planning-transaction.json'),'utf8'),bytes);assert.equal(c.starts.length,5);
});

test('正常独立子执行：原worker落盘后两个冷消费者只接原任务、不重扣共享预算',async t=>{
  const c=await independentSplitWorld(t,'cold');
  let interrupted=false;
  for(let i=0;i<12&&!interrupted;i++)try{await stepAutopilot(c.run.id,c.deps);}catch(e){assert.match(String(e),/fixture group child/);interrupted=true;}
  assert.equal(interrupted,true);let run=await readAutopilot(c.run.id),op=run.splitExecution!.children[0].writer!;
  assert.equal(op.stage,'starting');assert.equal(run.splitExecution!.calls,1);assert.equal(c.starts.length,1);
  const entry=new URL('../src/core/autopilot-engine.ts',import.meta.url).href;
  const script=`const{stepAutopilot}=await import(${JSON.stringify(entry)});const unexpected=async()=>{throw new Error('unexpected new request')};await stepAutopilot(${JSON.stringify(c.run.id)},{flow:{splitExecution:{writeSets:{one:['base.txt'],two:['part.txt']},publish:unexpected,start:unexpected},splitJoin:{startReview:unexpected}}});`;
  const results=await Promise.all([exec(process.execPath,['--input-type=module','-e',script],c.repo),exec(process.execPath,['--input-type=module','-e',script],c.repo)]);results.forEach(r=>assert.equal(r.code,0,r.stderr));
  run=await readAutopilot(c.run.id);op=run.splitExecution!.children[0].writer!;assert.equal(op.stage,'started');assert.ok(op.job);assert.equal(run.splitExecution!.calls,1);assert.equal(c.starts.length,1);
  await writeFile(c.signal,'finish');await runAutopilot(c.run.id,c.deps);
  run=await readAutopilot(c.run.id);assert.equal(run.state,'completed',run.ownerNote);assert.equal(c.starts.length,5);assert.equal(run.splitExecution!.calls,4);assert.equal(aiAttempts(run),7);
});

test('纯运行故障：一次恢复保留子attempt、兄弟成果、共享预算和项目持有权',async t=>{
  const c=await independentSplitWorld(t,'runtime');let run=await readAutopilot(c.run.id);
  for(let i=0;i<12&&!run.splitExecution?.children[0].writer?.job;i++){await stepAutopilot(c.run.id,c.deps);run=await readAutopilot(c.run.id);}
  const before=structuredClone(run),first=before.splitExecution!.children[0],sibling=before.splitExecution!.children[1],jobId=first.writer!.job!;
  process.kill((await readJob(jobId)).pid!,'SIGTERM');await until(async()=>!alive((await readJob(jobId)).pid));
  await updateJob(jobId,j=>{j.state='failed';j.termination='process_error';j.exit=2;j.usage={read:11,cached:2,out:3};j.ended??=new Date().toISOString();delete j.stopRequested;});
  const {readSplitProjectClaim}=await import('../src/core/planning-transaction.ts'),claim=await readSplitProjectClaim(run.id);
  assert.equal(await stepAutopilot(run.id,c.deps),'acted');run=await readAutopilot(run.id);
  const recovered=run.splitExecution!.children[0];assert.equal(recovered.resumes,1);assert.notEqual(recovered.writer!.token,first.writer!.token);
  assert.equal(recovered.recovered?.[0].op.job,jobId);
  assert.equal(run.usage!.read,(before.usage?.read??0)+11);
  assert.equal(recovered.writer!.stage,'prepared');assert.equal(recovered.writer!.job,undefined);assert.equal(recovered.cap.attempt,first.cap.attempt);
  assert.equal(recovered.cap.text,first.cap.text);assert.equal(run.splitExecution!.children[1].state,sibling.state);assert.equal(run.splitExecution!.calls,before.splitExecution!.calls+1);
  assert.deepEqual(await readSplitProjectClaim(run.id),claim);assert.equal((await readJob(jobId)).termination,'process_error');
  await writeFile(c.signal,'finish');
  await runAutopilot(run.id,c.deps);run=await readAutopilot(run.id);assert.equal(run.state,'completed',run.ownerNote);
  assert.equal(run.splitExecution!.children[0].resumes,1);assert.equal(run.splitExecution!.children[0].cap.attempt,first.cap.attempt);
  assert.equal(run.splitExecution!.calls,5);assert.equal(c.starts.length,6);assert.equal(aiAttempts(run),8);
});

test('纯运行故障：拒绝重复或未知启动',async t=>{
  const c=await independentSplitWorld(t,'runtime');let run=await readAutopilot(c.run.id);
  for(let i=0;i<12&&!run.splitExecution?.children[0].writer?.job;i++){await stepAutopilot(c.run.id,c.deps);run=await readAutopilot(c.run.id);}
  let op=run.splitExecution!.children[0].writer!,jobId=op.job!;process.kill((await readJob(jobId)).pid!,'SIGTERM');await until(async()=>!alive((await readJob(jobId)).pid));
  await updateJob(jobId,j=>{j.state='failed';j.termination='process_error';j.exit=2;j.usage={read:1,cached:0,out:1};j.ended??=new Date().toISOString();delete j.stopRequested;});
  assert.equal(await stepAutopilot(run.id,c.deps),'acted');
  for(let i=0;i<8;i++){run=await readAutopilot(run.id);op=run.splitExecution!.children[0].writer!;if(op.job)break;await stepAutopilot(run.id,c.deps);}
  run=await readAutopilot(run.id);op=run.splitExecution!.children[0].writer!;jobId=op.job!;process.kill((await readJob(jobId)).pid!,'SIGTERM');await until(async()=>!alive((await readJob(jobId)).pid));
  await updateJob(jobId,j=>{j.state='failed';j.termination='process_error';j.exit=3;j.usage={read:1,cached:0,out:1};j.ended??=new Date().toISOString();delete j.stopRequested;});
  const starts=c.starts.length;assert.equal(await stepAutopilot(run.id,c.deps),'ended');run=await readAutopilot(run.id);
  assert.equal(run.state,'needs_owner');assert.equal(run.splitExecution!.children[0].resumes,1);assert.equal(run.splitExecution!.children[0].failure,'worker_failed');assert.equal(c.starts.length,starts);
});

for (const afterReservation of [false, true]) test(`纯运行故障：${afterReservation ? '预留后' : '故障后'}副本变化时保留现场`, async t => {
  const c = await independentSplitWorld(t, 'runtime');
  let run = await readAutopilot(c.run.id);
  for (let i = 0; i < 12 && !run.splitExecution?.children[0].writer?.job; i++) {
    await stepAutopilot(run.id, c.deps);
    run = await readAutopilot(run.id);
  }
  const op = run.splitExecution!.children[0].writer!;
  const job = await readJob(op.job!);
  process.kill(job.pid!, 'SIGTERM');
  await until(() => !alive(job.pid));
  await updateJob(job.id, j => {
    j.state = 'failed';
    j.termination = 'process_error';
    j.exit = 2;
    j.ended = new Date().toISOString();
    j.usage = { read: 11, cached: 0, out: 1 };
  });
  if (afterReservation) assert.equal(await stepAutopilot(run.id, c.deps), 'acted');
  const changed = join(op.worktree, 'base.txt');
  await writeFile(changed, 'failed worker left changes\n');
  assert.equal(await stepAutopilot(run.id, c.deps), 'ended');
  const stopped = await readAutopilot(run.id);
  const child = stopped.splitExecution!.children[0];
  assert.equal(stopped.state, 'needs_owner');
  assert.equal(c.starts.length, 1);
  assert.equal(child.recovered?.[0].op.job ?? child.writer?.job, job.id);
  assert.equal(stopped.usage!.read, (run.usage?.read ?? 0) + 11);
  assert.equal(await readFile(changed, 'utf8'), 'failed worker left changes\n');
});

async function spoilRecoveryCopy(c: { temp: string; git: (args: string[]) => Promise<string> }, worktree: string, kind: '目录被移走' | 'HEAD变化' | '分支变化') {
  const text = await readFile(join(worktree, 'base.txt'), 'utf8');
  if (kind === '目录被移走') {
    const parked = join(c.temp, 'parked-copy');
    await rename(worktree, parked);
    return { text, parked };
  }
  if (kind === 'HEAD变化') {
    await c.git(['-C', worktree, 'commit', '--allow-empty', '-m', 'tamper head']);
    return { text, head: await c.git(['-C', worktree, 'rev-parse', 'HEAD']) };
  }
  await c.git(['-C', worktree, 'branch', 'xa/scene-tamper']);
  await c.git(['-C', worktree, 'symbolic-ref', 'HEAD', 'refs/heads/xa/scene-tamper']);
  return { text, head: await c.git(['-C', worktree, 'rev-parse', 'HEAD']) };
}

for (const when of ['故障后', '预留后'] as const) for (const kind of ['目录被移走', 'HEAD变化', '分支变化'] as const) test(`纯运行故障：${when}副本${kind}时转交主人并保留现场`, async t => {
  const c = await independentSplitWorld(t, 'runtime');
  let run = await readAutopilot(c.run.id);
  for (let i = 0; i < 12 && !run.splitExecution?.children[0].writer?.job; i++) {
    await stepAutopilot(run.id, c.deps);
    run = await readAutopilot(run.id);
  }
  const before = run.splitExecution!.children[0];
  const op = before.writer!;
  const job = await readJob(op.job!);
  const sibling = structuredClone(run.splitExecution!.children[1]);
  process.kill(job.pid!, 'SIGTERM');
  await until(() => !alive(job.pid));
  await updateJob(job.id, j => {
    j.state = 'failed';
    j.termination = 'process_error';
    j.exit = 2;
    j.ended = new Date().toISOString();
    j.usage = { read: 11, cached: 0, out: 1 };
  });
  if (when === '预留后') assert.equal(await stepAutopilot(run.id, c.deps), 'acted');
  assert.equal(c.starts.length, 1);
  const scene = await spoilRecoveryCopy(c, op.worktree, kind);
  const starts = c.starts.length;
  assert.equal(await stepAutopilot(run.id, c.deps), 'ended');
  const stopped = await readAutopilot(run.id);
  const child = stopped.splitExecution!.children[0];
  const kept = child.recovered?.find(item => item.op.token === op.token)?.op ?? (child.writer?.token === op.token ? child.writer : undefined);
  assert.equal(stopped.state, 'needs_owner');
  assert.equal(stopped.ownerCode, 'owner_requested');
  assert.equal(stopped.ownerNote, '子任务恢复副本无法核对，保留现场，未重新启动。');
  assert.equal(stopped.base, run.base);
  assert.equal(c.starts.length, starts);
  assert.equal(child.taskId, before.taskId);
  assert.equal(child.state, 'claimed');
  assert.equal(child.failure, undefined);
  assert.equal(kept?.token, op.token);
  assert.equal(kept?.job, job.id);
  assert.equal(child.resumes, when === '预留后' ? 1 : undefined);
  if (when === '预留后') {
    assert.equal(child.recovered?.[0].op.token, op.token);
    assert.notEqual(child.writer?.token, op.token);
    assert.equal(child.writer?.job, undefined);
  } else assert.equal(child.recovered, undefined);
  assert.equal(stopped.splitExecution!.calls, run.splitExecution!.calls + (when === '预留后' ? 1 : 0));
  assert.equal(stopped.usage!.read, (run.usage?.read ?? 0) + 11);
  assert.equal(stopped.usage!.cached, run.usage?.cached ?? 0);
  assert.equal(stopped.usage!.out, (run.usage?.out ?? 0) + 1);
  assert.deepEqual(stopped.splitExecution!.children[1], sibling);
  await assert.rejects(access(join(autopilotDir(run.id), `split-${child.taskId}-${child.cap.attempt}-failure.json`)));
  const sceneKept = async () => {
    if (kind === '目录被移走') {
      await assert.rejects(access(op.worktree));
      assert.equal(await readFile(join(scene.parked!, 'base.txt'), 'utf8'), scene.text);
      return;
    }
    assert.equal(await readFile(join(op.worktree, 'base.txt'), 'utf8'), scene.text);
    if (kind === 'HEAD变化') {
      assert.notEqual(scene.head, run.base);
      assert.equal(await c.git(['-C', op.worktree, 'rev-parse', 'HEAD']), scene.head);
      return;
    }
    assert.equal(await c.git(['-C', op.worktree, 'rev-parse', 'HEAD']), run.base);
    assert.equal(await c.git(['-C', op.worktree, 'symbolic-ref', '--short', 'HEAD']), 'xa/scene-tamper');
  };
  await sceneKept();
  const record = await readFile(join(autopilotDir(run.id), 'run.json'), 'utf8');
  const entry = new URL('../src/core/autopilot-engine.ts', import.meta.url).href;
  const script = `const{stepAutopilot}=await import(${JSON.stringify(entry)});const unexpected=async()=>{throw new Error('unexpected new request')};console.log(await stepAutopilot(${JSON.stringify(run.id)},{flow:{splitExecution:{writeSets:{one:['base.txt'],two:['part.txt']},publish:unexpected,start:unexpected},splitJoin:{startReview:unexpected}}}));`;
  const cold = await exec(process.execPath, ['--input-type=module', '-e', script], c.repo, c.env);
  assert.equal(cold.code, 0, cold.stderr);
  assert.equal(cold.stdout.trim(), 'ended');
  assert.equal(await readFile(join(autopilotDir(run.id), 'run.json'), 'utf8'), record);
  const reread = await readAutopilot(run.id);
  assert.equal(reread.state, 'needs_owner');
  assert.equal(reread.ownerNote, stopped.ownerNote);
  assert.equal(reread.splitExecution!.children[0].writer?.token, child.writer?.token);
  assert.equal(reread.splitExecution!.children[0].recovered?.[0]?.op.token, child.recovered?.[0]?.op.token);
  assert.equal(c.starts.length, starts);
  await sceneKept();
});

test('纯运行故障：缺失用量保留原动作并停止',async t=>{
  const c=await independentSplitWorld(t,'runtime');let run=await readAutopilot(c.run.id);
  for(let i=0;i<12&&!run.splitExecution?.children[0].writer?.job;i++){await stepAutopilot(run.id,c.deps);run=await readAutopilot(run.id);}
  const op=structuredClone(run.splitExecution!.children[0].writer!);
  process.kill((await readJob(op.job!)).pid!,'SIGTERM');await until(async()=>!alive((await readJob(op.job!)).pid));
  await updateJob(op.job!,j=>{j.state='failed';j.termination='process_error';j.exit=2;j.ended??=new Date().toISOString();delete j.usage;delete j.stopRequested;});
  const starts=c.starts.length;assert.equal(await stepAutopilot(run.id,c.deps),'ended');run=await readAutopilot(run.id);
  assert.equal(run.splitExecution!.children[0].writer!.token,op.token);
  assert.equal(run.splitExecution!.children[0].failure,'usage_unknown');assert.equal(c.starts.length,starts);
});

test('纯运行故障：未知启动不重派',async t=>{
  const unknown=await independentSplitWorld(t,'complete');let held=await readAutopilot(unknown.run.id);
  for(let i=0;i<8&&!held.splitExecution?.children[0].writer;i++){await stepAutopilot(held.id,unknown.deps);held=await readAutopilot(held.id);}
  const child=held.splitExecution!.children[0];
  await updateAutopilot(held.id,r=>{r.splitExecution!.children.find(x=>x.taskId===child.taskId)!.writer!.stage='starting';});
  const unknownStarts=unknown.starts.length;assert.equal(await stepAutopilot(held.id,unknown.deps),'ended');held=await readAutopilot(held.id);
  assert.equal(held.state,'needs_owner');assert.equal(held.splitExecution!.children[0].resumes,undefined);assert.equal(unknown.starts.length,unknownStarts);
});

test('正常独立子执行：兄弟写集越界不合并、不改已过子任务或伪造后续复审',async t=>{
  const c=await independentSplitWorld(t,'isolation');await runAutopilot(c.run.id,c.deps);const run=await readAutopilot(c.run.id);
  assert.equal(run.state,'needs_owner');const [first,second]=run.splitExecution!.children;assert.equal(first.state,'passed');assert.equal(second.state,'failed');assert.equal(second.failure,'scope_violation');
  assert.equal(c.starts.length,3);assert.equal(run.splitExecution!.calls,3);
  const {assertAutopilotWorktree}=await import('../src/core/autopilot-worktree.ts'),{contractMetadata}=await import('../src/core/task-plan.ts');const target=await assertAutopilotWorktree(run,'writer');
  assert.equal(await readFile(join(target.worktree,'base.txt'),'utf8'),'first-child-result\n');assert.equal(await readFile(join(target.worktree,'part.txt'),'utf8'),'base\n');
  const prior=await readFile(join(c.repo,`docs/tasks/${first.taskId}.md`),'utf8');assert.equal(contractMetadata(prior).status,'PASSED');
  assert.equal(contractMetadata(await readFile(join(c.repo,`docs/tasks/${second.taskId}.md`),'utf8')).status,'IN_PROGRESS');
  assert.ok(second.audit);assert.match(await readFile(join(autopilotDir(run.id),`split-${second.taskId}-01-failure.json`),'utf8'),/scope_violation/);
  await stepAutopilot(run.id,c.deps);assert.equal(await readFile(join(c.repo,`docs/tasks/${first.taskId}.md`),'utf8'),prior);
});

test('正常独立子执行：共享分钟到线停止己方Node，坏匹配不误停外来worker',async t=>{
  const c=await independentSplitWorld(t,'budget');let run=await readAutopilot(c.run.id);
  for(let i=0;i<12&&!run.splitExecution?.children[0].writer?.job;i++){await stepAutopilot(c.run.id,c.deps);run=await readAutopilot(c.run.id);}
  const op=run.splitExecution!.children[0].writer!,own=await readJob(op.job!);assert.equal(own.state,'running');
  const foreign=spawn(process.execPath,['-e','setTimeout(()=>{},15000)'],{stdio:'ignore'});t.after(async()=>{if(foreign.exitCode===null&&foreign.signalCode===null){const done=new Promise<void>(r=>foreign.once('exit',()=>r()));foreign.kill();await done;}});
  const id=own.id+'-foreign';await mkdir(jobDir(id));const bytes=JSON.stringify({...own,id,pid:foreign.pid,plan:{taskId:'TASK-999',spec:'docs/tasks/TASK-999.md'},worktree:c.temp,branch:'xa/foreign'});await writeFile(join(jobDir(id),'job.json'),bytes);
  await updateAutopilot(run.id,r=>{r.elapsedSeconds=r.policy.minutes*60;});await stepAutopilot(run.id,c.deps);
  run=await readAutopilot(run.id);assert.equal(run.state,'needs_owner');assert.equal(run.limit,'minutes');assert.equal(c.starts.length,1);assert.equal(run.splitExecution!.calls,1);
  await until(()=>Promise.resolve(!alive(own.pid)));assert.ok(alive(foreign.pid));assert.equal(await readFile(join(jobDir(id),'job.json'),'utf8'),bytes);
  await stepAutopilot(run.id,c.deps);assert.notEqual(JSON.parse(await readFile(join(c.repo,'docs/.planning-transaction.json'),'utf8')).lease.state,'ended');
  assert.equal(run.splitExecution!.children[0].writer!.usage,undefined);
});

test('正常独立子执行：最低共享调用预算不足时发布前拒绝',async t=>{
  const c=await independentSplitWorld(t,'minimum');await runAutopilot(c.run.id,c.deps);const run=await readAutopilot(c.run.id);
  assert.equal(run.state,'needs_owner');assert.equal(run.limit,'attempts');assert.equal(c.publishes,0);assert.equal(c.starts.length,0);assert.equal(run.splitExecution,undefined);
  await assert.rejects(access(join(c.repo,'docs/.planning-transaction.json')),/ENOENT/);
});

test('正常独立子执行：旧终态快照不能释放当前仍活跃的集团持有权',async t=>{
  const c=await independentSplitWorld(t,'complete');await stepAutopilot(c.run.id,c.deps);await stepAutopilot(c.run.id,c.deps);await stepAutopilot(c.run.id,c.deps);
  const current=await readAutopilot(c.run.id);assert.equal(current.state,'reviewing');assert.equal(current.splitExecution!.children[0].writer!.stage,'reserved');assert.equal(c.starts.length,0);
  const stale=structuredClone(current);stale.state='stopped';stale.ended=new Date().toISOString();delete stale.action;
  const file=join(c.repo,'docs/.planning-transaction.json'),before=await readFile(file,'utf8');
  const {recoverEndedProjectClaim}=await import('../src/core/planning-transaction.ts');
  assert.equal(await recoverEndedProjectClaim(stale),false);assert.equal(await readFile(file,'utf8'),before);assert.equal((await readAutopilot(current.id)).state,'reviewing');
});


test('正常独立子返工：只推进被纠正子任务、保留兄弟成果与累计预算',async t=>{
  const c=await independentSplitWorld(t,'correct');await runAutopilot(c.run.id,c.deps);
  const run=await readAutopilot(c.run.id);assert.equal(run.state,'completed',run.ownerNote);
  const [one,two]=run.splitExecution!.children;assert.equal(one.cap.attempt,'01');assert.equal(one.state,'passed');assert.equal(two.cap.attempt,'02');assert.equal(two.state,'passed');
  assert.equal(two.history!.length,1);assert.equal(run.splitExecution!.calls,6);assert.equal(aiAttempts(run),9);assert.equal(c.starts.length,7);
  const {contractMetadata}=await import('../src/core/task-plan.ts');
  assert.equal(contractMetadata(await readFile(join(c.repo,`docs/execution/${two.taskId}/attempt-01.md`),'utf8')).dispatch_state,'CLOSED');
  assert.equal(contractMetadata(await readFile(join(c.repo,`docs/reviews/${two.taskId}/attempt-01.md`),'utf8')).verdict,'CHANGES_REQUESTED');
  assert.equal(await readFile(join(two.history![0].writer.worktree,'part.txt'),'utf8'),'second-child-incomplete\n');
  assert.equal(await readFile(join(two.writer!.worktree,'base.txt'),'utf8'),'first-child-result\n');
  assert.match(await readFile(join(jobDir(two.writer!.job!),'observed-prompt.md'),'utf8'),/修正 part.txt/);
  assert.equal(await c.git(['rev-parse','HEAD']),c.head);
});

test('正常独立子返工：第二次correct停止，不生成第三轮或重置预算',async t=>{
  const c=await independentSplitWorld(t,'correct-twice');await runAutopilot(c.run.id,c.deps);
  const run=await readAutopilot(c.run.id);assert.equal(run.state,'needs_owner');
  const [one,two]=run.splitExecution!.children;assert.equal(one.state,'passed');assert.equal(two.cap.attempt,'02');assert.equal(two.history!.length,1);
  assert.equal(run.splitExecution!.calls,6);assert.equal(aiAttempts(run),8);assert.equal(c.starts.length,6);
  await assert.rejects(readFile(join(c.repo,`docs/execution/${two.taskId}/attempt-03.md`),'utf8'),/ENOENT/);
  const {contractMetadata}=await import('../src/core/task-plan.ts');assert.equal(contractMetadata(await readFile(join(c.repo,`docs/tasks/${two.taskId}.md`),'utf8')).status,'IN_PROGRESS');
});

test('正常独立子返工：事务73中断后双冷消费者仅接同一第二轮',async t=>{
  const c=await independentSplitWorld(t,'correct');let run=await readAutopilot(c.run.id);
  for(let i=0;i<100&&!run.splitExecution?.children.some(x=>x.state==='correcting');i++){await stepAutopilot(c.run.id,c.deps);run=await readAutopilot(c.run.id);await new Promise(r=>setTimeout(r,10));}
  const [one,two]=run.splitExecution!.children;assert.equal(two.state,'correcting');
  const firstSpec=await readFile(join(c.repo,`docs/tasks/${one.taskId}.md`),'utf8'),candidate=two.patch;
  const transaction=new URL('../src/core/planning-transaction.ts',import.meta.url).href;
  const fault=`const{correctSplitChild}=await import(${JSON.stringify(transaction)});await correctSplitChild(${JSON.stringify(run.id)},${JSON.stringify(two.taskId)},async n=>{if(n===3)process.exit(73)});`;
  const exited=await exec(process.execPath,['--input-type=module','-e',fault],c.repo);assert.equal(exited.code,73,exited.stderr);
  const entry=new URL('../src/core/autopilot-engine.ts',import.meta.url).href;
  const cold=`const{stepAutopilot}=await import(${JSON.stringify(entry)});const unexpected=async()=>{throw new Error('unexpected request')};await stepAutopilot(${JSON.stringify(run.id)},{flow:{splitExecution:{writeSets:{one:['base.txt'],two:['part.txt']},publish:unexpected,start:unexpected},splitJoin:{startReview:unexpected}}});`;
  const results=await Promise.all([exec(process.execPath,['--input-type=module','-e',cold],c.repo),exec(process.execPath,['--input-type=module','-e',cold],c.repo)]);results.forEach(r=>assert.equal(r.code,0,r.stderr));
  run=await readAutopilot(run.id);const current=run.splitExecution!.children[1];assert.equal(current.cap.attempt,'02');assert.equal(current.history!.length,1);assert.equal(current.resumeSeed,candidate);
  assert.equal(await readFile(join(c.repo,`docs/tasks/${one.taskId}.md`),'utf8'),firstSpec);
  await runAutopilot(run.id,c.deps);run=await readAutopilot(run.id);assert.equal(run.state,'completed',run.ownerNote);assert.equal(run.splitExecution!.calls,6);assert.equal(aiAttempts(run),9);assert.equal(c.starts.length,7);
  assert.equal(await readFile(join(c.repo,`docs/tasks/${one.taskId}.md`),'utf8'),firstSpec);
});


for(const limit of ['none','attempts','minutes'] as const)test(`正常多候选回退：${limit}保留顺序与总预算、不消耗节点重试`,async t=>{
  const order=['codex:high','grok:high','cursor-grok:high'];
  const c=await world(t,{action:'handoff',canonical:true,writerFail:true,writerNoChange:true,policy:limit==='attempts'?'short':'long',fallbackWriters:order.slice(1)});
  await next(c.run.id);await next(c.run.id);await next(c.run.id);
  let run=await readAutopilot(c.run.id);const original=run.attempts[0].jobs![0];
  await until(async()=>{const j=await readJob(original);return !alive(j.pid)&&!alive(j.workerPid)&&!alive(j.setupPid);});
  await updateJob(original,j=>{j.termination='process_error';delete j.queuedBy;});
  const template=await readJob(original),starts:string[]=[];
  const deps:AutopilotDeps={start:async intent=>{
    starts.push(intent.who[0]);assert.equal(intent.prompt,c.cap);
    const id='candidate-'+intent.token,dir=jobDir(id);await mkdir(dir);
    const source=`import{readFileSync,writeFileSync}from'node:fs';writeFileSync(${JSON.stringify(join(dir,'observed-prompt.md'))},readFileSync(0,'utf8'));process.exitCode=1;`;
    const child=spawn(process.execPath,['--input-type=module','-e',source],{cwd:template.worktree,stdio:['pipe','ignore','pipe']});
    const exit=new Promise<number|null>(resolve=>child.once('exit',resolve));child.stdin!.end(intent.prompt);assert.equal(await exit,1);
    await writeFile(join(dir,'report.md'),'outcome: failed\nfixture: process_error');
    await writeFile(join(dir,'job.json'),JSON.stringify({...template,...selection(intent.who[0]),id,state:'failed',created:new Date().toISOString(),ended:new Date().toISOString(),exit:1,termination:'process_error',
      pid:child.pid,pidSince:undefined,workerPid:undefined,setupPid:undefined,queuedBy:undefined,stopRequested:undefined,autopilot:{run:intent.run,token:intent.token}}));
    assert.equal(await readFile(join(dir,'observed-prompt.md'),'utf8'),c.cap);return{jobs:[id]};
  }};
  // 第一备选启动并经正常独立review走到下一次handoff之前。
  await next(run.id,deps);await next(run.id,deps);await next(run.id,deps);
  run=await readAutopilot(run.id);assert.equal(run.writerQueue!.index,1);assert.equal(run.nodes[0].retries,0);
  if(limit==='minutes')await updateAutopilot(run.id,r=>{r.elapsedSeconds=r.policy.minutes*60;});
  for(let i=0;i<10&&!['needs_owner','stopped','completed'].includes(run.state);i++)run=await next(run.id,deps);
  assert.equal(run.state,'needs_owner');assert.equal(run.nodes[0].retries,0);
  assert.deepEqual(starts,limit==='none'?order.slice(1):order.slice(1,2));
  assert.equal(run.attemptCount,limit==='none'?3:2);assert.equal(run.writerQueue!.index,limit==='none'?2:1);
  if(limit==='none')assert.deepEqual(run.writerQueue!.outcomes.map(o=>o.writer),order);
  else { assert.equal(exceededBudget(run),limit); if(limit==='minutes')assert.equal(run.limit,limit); }
  assert.equal(await c.git(['rev-parse','HEAD']),c.head);
});
