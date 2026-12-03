import { lstat, mkdir, mkdtemp, readdir, rename } from 'node:fs/promises';
import { join } from 'node:path';
import { safeName } from './paths.ts';
import { hasCode, readJson, removeTree, withLock, writeJson } from './fsx.ts';
import { stamp } from './ids.ts';
import { checkChoice } from './policy.ts';
import type { Job } from './job.ts';
import { autopilotDir, autopilotsDir, registryLockDir, runFile } from './autopilot-paths.ts';
import { WHO_SHAPE, isActiveState } from './autopilot-types.ts';
import type { AutopilotRun, AutopilotStartOptions } from './autopilot-types.ts';
import { policyOf } from './autopilot-budget.ts';
import { checkListed, listedProviders } from './listed.ts';
import { withQueueProjectClaim } from './queue-claim.ts';
import type { QueueProjectClaim } from './queue-claim.ts';
import { preparePlanningSnapshot } from './plan-dispatch.ts';
import { patchHash, saveAutopilotPatch } from './autopilot-worktree.ts';
import { capsuleFingerprint, loadHandoffFiles } from './task-plan.ts';

type StoreDependencies = {
  parseRun: (value: unknown, id: string) => AutopilotRun;
  assertRun: (value: unknown, id: string, prefix: string) => AutopilotRun;
} & Pick<typeof import('./project.ts'), 'findProject'>
  & Pick<typeof import('./settings.ts'), 'readSettings'>
  & Pick<typeof import('./workers.ts'), 'selection'>
  & Pick<typeof import('./plan-dispatch.ts'), 'readyTask'>
  & Pick<typeof import('./dispatch.ts'), 'assertCapsuleInStart'>
  & Pick<typeof import('./lead-runtime.ts'), 'makeLeadRuntime' | 'trustedLead'>;

const RUN_MAX_BYTES = 2 * 1024 * 1024;

export function makeAutopilotStore({
  parseRun, assertRun, findProject, readSettings, selection, readyTask, assertCapsuleInStart, makeLeadRuntime, trustedLead,
}: StoreDependencies) {
  async function readAutopilot(id: string): Promise<AutopilotRun> {
    let text: unknown;
    try { text = await readJson<unknown>(runFile(id)); }
    catch (e) {
      if (hasCode(e, 'ENOENT')) throw new Error(`找不到无人看守 ${id}。请先运行 xagents autopilot list。`);
      throw e;
    }
    return parseRun(text, id);
  }

  // 只读列表：单条损坏不拖垮整份列表，但会把它记在 broken 里让调用方报出来。
  async function listAutopilots(): Promise<{ runs: AutopilotRun[]; broken: string[] }> {
    let entries;
    try { entries = await readdir(autopilotsDir(), { withFileTypes: true }); }
    catch (e) { if (hasCode(e, 'ENOENT')) return { runs: [], broken: [] }; throw e; }
    const runs: AutopilotRun[] = [], broken: string[] = [];
    for (const entry of entries) {
      if (!entry.isDirectory() || entry.name.startsWith('.')) continue;
      try { runs.push(await readAutopilot(entry.name)); }
      catch (e) {
        if (hasCode(e, 'ENOENT')) continue;
        if (e instanceof SyntaxError || (e instanceof Error && e.message.startsWith('无人看守'))) { broken.push(entry.name); continue; }
        throw e;
      }
    }
    runs.sort((a, b) => b.created.localeCompare(a.created) || a.id.localeCompare(b.id));
    return { runs, broken };
  }

  // 改登记一律在锁里"读 → 改 → 写"；写的是先写临时文件再改名（writeJson 内部就是）。
  // 写之前按同一套规矩再校验一遍：坏记录不许进盘，NaN、被改宽的预算、不自洽的计数都拦在写入口。
  async function updateAutopilot(id: string, fn: (run: AutopilotRun) => void | Promise<void>): Promise<AutopilotRun> {
    return withLock(autopilotDir(id), async () => {
      const run = await readAutopilot(id);
      await fn(run);
      run.updated = new Date().toISOString();
      const text = JSON.stringify(run, null, 2) + '\n';
      if (text.length > RUN_MAX_BYTES) throw new Error(`无人看守 ${id} 的登记超过 ${RUN_MAX_BYTES / 1024} KB，拒绝写入。`);
      assertRun(JSON.parse(text), id, `无人看守 ${id} 这次要写进去的登记不对`);
      await writeJson(runFile(id), run);
      return run;
    });
  }

  async function guardAutopilotJob(job: Pick<Job, 'autopilot'>): Promise<void> {
    if (job.autopilot && isActiveState((await readAutopilot(job.autopilot.run)).state)) {
      throw new Error('无人看守还在推进，不能单独清理、拍板或验收其中的任务；请先停止整台执行。');
    }
  }

  // 带令牌改状态：这是"推进器互斥"的落点——两个推进器同时动手时，只有一个的令牌还是当前的，另一个被拒绝。
  async function transition(id: string, token: string | undefined, fn: (run: AutopilotRun) => void | Promise<void>): Promise<AutopilotRun> {
    return updateAutopilot(id, async run => {
      if (!isActiveState(run.state)) throw new Error(`无人看守 ${id} 已经停在 ${run.state}，不能再推进。`);
      if (token !== undefined && run.action?.token !== token) {
        throw new Error(`无人看守 ${id} 的动作令牌已经换人（当前 ${run.action?.token ?? '无'}），这一步作废。`);
      }
      if (token !== undefined) delete run.action;
      await fn(run);
    });
  }

  // 创建：所有校验都在写文件之前做完。任务是否真的可执行只由 TASK-006 的权威入口判断。
  const reserveAutopilot = async (now: Date): Promise<string> => {
    const prefix = `${stamp(now)}-auto`;
    for (let n = 1; ; n++) {
      const id = n === 1 ? prefix : `${prefix}-${n}`;
      try { await mkdir(autopilotDir(id)); return id; }
      catch (e) { if (!hasCode(e, 'EEXIST')) throw e; }
    }
  };

  async function createAutopilot(options: AutopilotStartOptions, now = new Date(), claim?: QueueProjectClaim): Promise<AutopilotRun> {
    if (!claim) return create(options, now);
    return withQueueProjectClaim(claim, async read => {
      const binding = await read();
      if (options.project !== binding.project || options.taskId !== claim.taskId || options.expectedNetwork !== binding.network
        || options.offlineQueue || options.ro || options.leadReview !== true
        || !options.reviewer || !binding.scope.reviewers.includes(options.reviewer)
        || options.who.length !== 1 || ![...options.who, ...(options.fallbackWriters ?? [])].every(who => binding.scope.writers.includes(who))) {
        throw new Error('启动范围与队列领取或桌面授权不符。');
      }
      const { queueStartPatch, assertQueueCapacity } = await import('./queue-runtime.ts');
      const exists = await lstat(runFile(claim.runId)).then(() => true, error => { if (hasCode(error, 'ENOENT')) return false; throw error; });
      if (exists) {
        const existing = await readAutopilot(claim.runId);
        if (existing.queue?.claim.digest !== claim.digest) throw new Error('队列运行编号已经被其他登记占用。');
        return existing;
      }
      await assertQueueCapacity(binding);
      const { capsule } = await readyTask(binding.project, claim.taskId);
      if (capsule.fingerprint !== claim.capsuleFingerprint || capsule.attempt !== claim.attempt) throw new Error('已领取的胶囊原文发生变化。');
      const patch = await queueStartPatch(binding.repo, binding.base, capsule.taskId, capsule.text);
      const snapshot = await preparePlanningSnapshot(binding.repo, binding.base, capsule);
      return create(options, now, { claim, patch, snapshot }, read);
    });
  }

  async function create(options: AutopilotStartOptions, now: Date,
    queue?: { claim: QueueProjectClaim; patch: string; snapshot: NonNullable<AutopilotRun['queue']>['snapshot'] },
    recheck?: () => Promise<unknown>): Promise<AutopilotRun> {
    if (!options || typeof options !== 'object') throw new Error('无人看守的启动参数格式不对。');
    options = structuredClone(options);
    if (options.offlineQueue && (!options.leadReview || options.expectedNetwork !== false || options.ro)) throw new Error('离线队列只允许关闭网络的负责人登记。');
    if (typeof options.project !== 'string') throw new Error('请用 --project 指定已登记的项目。');
    const projectName = safeName(options.project);
    if (typeof options.taskId !== 'string' || !/^TASK-\d{1,6}$/.test(options.taskId)) {
      throw new Error('任务编号要写成 TASK-数字，请从项目规划里选一项可执行的任务。');
    }
    const policy = policyOf(options.policy);
    if (!Array.isArray(options.who) || !options.who.length) throw new Error('请用 --who 指定至少一位选手。');
    if (options.who.length > 6) throw new Error('无人看守的选手范围最多 6 位，请删掉几位。');
    if (options.who.some(item => typeof item !== 'string' || item.length > 100)) throw new Error('选手写法不对，请写成 选手:强度[:fast]。');
    if (options.ro !== undefined && typeof options.ro !== 'boolean') throw new Error('--ro 只能表示只读，不能带值。');
    if (options.leadReview !== undefined && typeof options.leadReview !== 'boolean') throw new Error('负责人协议开关只能是布尔值。');
    const settings = await readSettings();
    const useDefault = options.leadReview && options.reviewer === undefined;
    const reviewer = useDefault ? settings.defaultLead ?? undefined : options.reviewer;
    if (options.leadReview) {
      if (useDefault && reviewer === undefined) throw new Error('还未设置缺省自动负责人，请用 --lead 指定受信负责人。');
      try {
        if (typeof reviewer !== 'string' || !WHO_SHAPE.test(reviewer) || !trustedLead(reviewer)) throw new Error('自动负责人须选用受信的 Codex 或 Claude Code 选手及强度。');
        const lead = selection(reviewer);
        checkChoice(settings.workers, lead);
        checkListed(await listedProviders(), [lead]);
      } catch (error) {
        if (useDefault) throw new Error('缺省自动负责人已不可用，请在设置里重新选，或用 --lead 指定');
        throw new Error(`${error instanceof Error ? error.message : String(error)} 请用 xagents workers 查看当前可用型号和强度。`);
      }
    }
    if (reviewer !== undefined && (typeof reviewer !== 'string' || !WHO_SHAPE.test(reviewer)
      || options.who.length !== 1 || options.ro || selection(reviewer).who === selection(options.who[0]).who)) {
      throw new Error('自动审查闭环必须明确选择一位可写执行者和另一位只读审查者。');
    }

    let writerOrder: string[] | undefined;
    if (options.fallbackWriters !== undefined) {
      const fallback = options.fallbackWriters;
      if (!options.leadReview || !reviewer || options.who.length !== 1 || options.ro || !Array.isArray(fallback) || !fallback.length || fallback.length > 5
        || fallback.some(w=>typeof w!=='string'||!WHO_SHAPE.test(w))) throw new Error('有序回退需要明确负责人、独立审查者和1–5个候选写手。');
      writerOrder = [options.who[0],...fallback];
      const choices = writerOrder.map(selection);
      const identities = choices.map(w=>JSON.stringify([w.who,w.effort,!!w.fast]));
      if (new Set(identities).size !== identities.length || choices.some(w=>w.who===selection(reviewer).who)) throw new Error('候选写手不得重复或兼任独立审查者。');
    }

    const project = await findProject(projectName).catch(error => {
      // 没登记的项目给中文说法，不把 ENOENT 抛给主人。
      if (hasCode(error, 'ENOENT')) throw new Error(`没有登记叫 ${projectName} 的项目，请先运行 xagents project add。`);
      throw error;
    });
    if (options.expectedNetwork !== undefined && (typeof options.expectedNetwork !== 'boolean' || options.expectedNetwork !== settings.networkAllowed)) throw new Error('联网设置已经变化，请重新确认后启动。');
    if (writerOrder && settings.networkAllowed) throw new Error('联网时不开放自动换人，请关闭网络后重新确认。');
    for (const writer of writerOrder ?? []) checkChoice(settings.workers, selection(writer));
    if (settings.archivedProjects.includes(project.name)) throw new Error('这个项目已归档，请先取消归档再启动无人看守。');
    // 选手范围必须在 roster 与主人策略之内（收窄可以，放宽不行）；真正的派活还会再校验一次。
    const choices = options.who.map(item => selection(item));
    for (const choice of choices) checkChoice(settings.workers, choice);
    if (reviewer && !options.leadReview) checkChoice(settings.workers, selection(reviewer));
    // 权威校验：重新读项目的任务规划，只有 TASK-006 判定为可执行的任务才能启动。
    const { task, capsule } = await readyTask(project.name, options.taskId);
    const spec = task.spec ?? `docs/tasks/${task.id}.md`;
    const queueSpec = queue && (await loadHandoffFiles(project.repo)).specs.find(file => file.rel === spec);
    if (queue && !queueSpec) throw new Error('队列启动缺少当前任务说明。');
    if (options.offlineQueue && options.offlineQueue.source !== capsule.fingerprint) throw new Error('离线预留来源已变化。');
    const base = queue?.claim.base ?? await projectBase(project.repo);
    if (!/^[0-9a-f]{7,64}$/.test(base)) throw new Error('这个项目的起点提交读不出来（仓库可能还没有提交），请先在仓库里提交一次。');
    // 新协议在登记及创建自治副本之前复用规划派发的同一道起点闸门。
    if (options.leadReview) await assertCapsuleInStart(project.repo, base, { ...capsule, snapshot: queue?.snapshot });
    const createdAt = now.toISOString();

    // 一把全局锁把四件事串成一个动作：扫描已有登记 → 判同一任务有没有活跃执行 → 分配编号 → 建目录写初始登记。
    // 只靠"目录编号不重复"挡不住同一任务建两台：两个并发启动会都跳过查重。
    return withLock(registryLockDir(), async () => {
      const { runs } = await listAutopilots();
      const duplicate = runs.find(run => isActiveState(run.state) && run.project === project.name && (queue || run.queue || run.taskId === task.id));
      if (duplicate) throw new Error(`这个任务已经有一台无人看守在推进（${duplicate.id}），请先 stop 或等它结束。`);
      await recheck?.();
      const id = queue?.claim.runId ?? await reserveAutopilot(now);
      if (queue && runs.some(run => run.id === id)) throw new Error('队列运行编号已经被占用。');
      const start = queue ? patchHash(queue.patch) : undefined;
      const run: AutopilotRun = {
        id, version: 1,
        ...(options.offlineQueue ? { offlineQueue: options.offlineQueue } : {}),
        ...(queue && queueSpec ? { queue: { claim: queue.claim, snapshot: queue.snapshot, start: start!,
          specFingerprint: capsuleFingerprint(queueSpec.text) } } : {}),
        project: project.name, repo: project.repo, base,
        taskId: task.id, spec,
        ...(writerOrder ? { writerQueue:{configured:true as const,order:writerOrder,index:0,outcomes:[]} } : {}),
        who: [...options.who], network: settings.networkAllowed, ro: options.ro === true,
        policy: { ...policy }, state: 'planning',
        created: createdAt, updated: createdAt,
        elapsedSeconds: 0, sleeps: 0,
        attemptCount: 0, nodeCount: 1,
        nodes: [{ id: task.id, depth: 0, state: 'pending', attempts: 0, continues: 0, retries: 0 }],
        attempts: [],
        ...(reviewer ? { flow: { version: options.leadReview ? 2 as const : 1 as const, reviewer,
          ...(options.leadReview ? { lead: makeLeadRuntime(capsule, reviewer) } : {}),
          accepted: start ?? 'e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855', reviews: [] } } : {}),
      };
      assertRun(JSON.parse(JSON.stringify(run)), id, `无人看守 ${id} 这次要写进去的登记不对`);
      if (!queue) await writeJson(runFile(id), run);
      else {
        const staged = await mkdtemp(join(autopilotsDir(), '.queue-run-'));
        try {
          await saveAutopilotPatch({ id }, queue.patch, staged);
          await writeJson(join(staged, 'run.json'), run);
          await recheck?.();
          if (await lstat(autopilotDir(id)).then(() => true, error => { if (hasCode(error, 'ENOENT')) return false; throw error; })) {
            throw new Error('队列运行编号已有目录，保留原有登记。');
          }
          await rename(staged, autopilotDir(id));
        } finally { await removeTree(staged); }
      }
      return run;
    });
  }

  async function projectBase(repo: string): Promise<string> {
    const { git } = await import('./worktree.ts');
    try { return (await git(repo, ['rev-parse', '--verify', 'refs/heads/main^{commit}'])).trim(); }
    catch { return (await git(repo, ['rev-parse', 'HEAD'])).trim(); }
  }

  return { createAutopilot, guardAutopilotJob, listAutopilots, readAutopilot, transition, updateAutopilot };
}
