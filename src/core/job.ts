import { readdir } from 'node:fs/promises';
import { join } from 'node:path';
import { paths, jobDir, safeName } from './paths.ts';
import { readJson, writeJson, withLock, alive, hasCode } from './fsx.ts';

import { isWho } from './roster.ts';
import type { Who } from './roster.ts';
import type { RoundRecord } from './team.ts';
import type { GuardReason } from './execution-guard.ts';
export type { Who };
export type State = 'queued' | 'running' | 'done' | 'failed' | 'stopped' | 'lost';
export type Usage = { read: number; cached: number; out: number; cacheWrite?: number; costUsd?: number };
// unset：启动前从继承的环境里去掉的变量（比如 DeepSeek 的活不能带上主人环境里别家的钥匙）。
// login：启动前由看管进程在隔离外取来、只放进选手进程环境的登录（不写进任务记录），见 workers.ts 的 cursorToken。
// pass：这几个环境变量在过滤之后原样交给选手的主程序（只记名字，值不进任务记录）。现在只有一种：用户的 Codex 配置里点名放钥匙的那一个（endpoint.ts）。
export type Command = { file: string; args: string[]; env: Record<string, string>; unset?: string[]; pass?: string[]; login?: 'cursor' | 'claude'; stdin: 'prompt' | 'ignore'; output: 'run.log' };
export type Activity = { at: string; kind: 'cmd' | 'edit' | 'read' | 'say'; text: string };
// 每一步的时间（看管进程边读边记）：steps 是调用工具的步数，toolSeconds 是工具在跑的时间（重叠的只算一次，扣掉休眠）。
export type Timing = { steps: number; toolSeconds: number };
export type CursorStallWarning = {
  round: number;
  reason: GuardReason;
  at: string; // 首次发出警告的时间，ISO 格式。
  awakeMs: number; // 发出警告时该条件已持续的清醒毫秒数。
  finalAwakeMs?: number; // 最后可证实的持续时长（清醒毫秒）；旧记录回退到 awakeMs。
  result: 'warning' | 'recovered' | 'unconfirmed' | 'stop-requested' | 'stopped';
};
export type CursorStallStop = {
  round: number; reason: Exclude<GuardReason, 'repeated-read'>; at: string;
  finalAwakeMs?: number; // 写停手意图时观察到的持续时长（清醒毫秒）。
  patchArchived?: true; // runner 确认本轮 diff.patch 已保存后才置位。
};
// 派活链路校正日志。requestLowerBound 不是供应商账单请求数：Codex 只公开一轮总用量，
// 只确认有 turn.started 时至少启动过一轮；工具完成数不能作为模型请求下界。
export type DispatchTrace = {
  schema?: 2;
  promptBytes?: number;
  requestLowerBound: number;
  requestExact: false;
  toolFailures?: number;
  protocolErrors?: number;
  metadataFallback?: boolean;
};
export type Comment = { by: 'owner' | 'lead'; text: string; at: string; handled?: string };
export type Rating = {
  score?: 1 | 2 | 3 | 4 | 5;
  good?: string; improve?: string; tags: string[]; external?: string;
  at: string; by: 'lead';
  previous?: Omit<Rating, 'previous'>[];
};
export type Job = {
  id: string; batch: string; project: string; repo: string; base: string; worktree: string; branch: string;
  who: Who; model: string; effort: string; fast?: true; mode: 'read-only' | 'workspace-write'; kind: string; title: string; summary: string;
  state: State; created: string; started?: string; ended?: string; seconds?: number; exit?: number | null;
  pid?: number; workerPid?: number; setupPid?: number; queuedBy?: number;
  // 看管进程、派发进程的出生时间（Windows 系统进程表给的毫秒数）；旧记录可以没有。
  pidSince?: number; queuedSince?: number;
  // 起选手、起准备命令的时间（毫秒）。Windows 上停整棵进程树时用它认出自己的进程（platform.ts 的 killTree）。
  workerSince?: number; setupSince?: number; command?: Command; error?: string; usage?: Usage;
  cleaned?: string; stopRequested?: boolean; decision?: { kind: 'adopt' | 'drop'; note?: string; at: string; by: 'owner' | 'lead'; handled?: string; merged?: string }; verify?: unknown;
  // 负责人写明“这件活不用跑验收命令”的理由（xagents verify --skip）。再跑一次验收，它就让位给真实的结果。
  verifySkip?: { reason: string; at: string };
  worktreeRemoved?: string; // 副本和分支已删除的时间，后续清理失败时供重试使用。
  // 删除副本前解析出的会话路径，清理中断后仍能找到真实路径对应的会话。
  pendingGrokSessions?: string[];
  redo?: { at: string; by: 'owner'; handled?: string };
  sleeps?: { from: string; to: string }[];
  comments?: Comment[];
  rating?: Rating;
  realCheck?: {
    needed: boolean; steps: string[];
    result?: { ok: boolean; note: string; shots: string[]; at: string; by: 'lead' };
    skipped?: { reason: string; at: string };
  };
  activity?: Activity[]; lastActivityAt?: string; changedFiles?: number;
  timing?: Timing;
  dispatchTrace?: DispatchTrace;
  // 派发时冻结连接与实际模型；不含密钥。旧记录缺少此字段时按旧行为运行。
  deepseekConnection?: import('./deepseek-settings.ts').DeepseekEndpoint;
  // 会计归属冻结；旧任务缺字段按default，不能随编辑连接切组。
  deepseekBudgetGroup?: string;
  deepseekCredentialVersion?: string;
  // 收尾原因（docs/tasks/TASK-008.md）：manual 手动停、stalled 停滞、timed_out 单次总超时、process_error 看管进程异常。
  // 旧记录没有这一字段，读取照常兼容，公开视图里显示成 null。
  termination?: 'manual' | 'stalled' | 'timed_out' | 'process_error';
  // 停滞预警快照：达到停滞门槛时写一次；宽限期内有新活动或日志增长就删掉；宽限结束仍未恢复才停止。有界收尾的证据之一。
  stallWarning?: { at: string; signalAt: string; logBytes: number };
  // 平台写入，按 round 归属。最多保留 32 条，优先保留当前警告；truncated 是累计截断条数。
  cursorStall?: { history: CursorStallWarning[]; truncated: number };
  // 先于发送停止信号保存。本轮结束前可读；续轮时按 round 忽略旧值。
  cursorStallStop?: CursorStallStop;
  // 派活时的联网快照；缺省就是关，之后的设置变更不影响本任务。
  network?: true;
  // 自动清理旧日志后记下：什么时候、腾出多少字节、移走了哪些文件（相对任务目录）。
  slimmed?: { at: string; bytes: number; files: string[] };
  // 小队里的队员（docs/design-team.md）。有它的活由小队推进，看板画在小队卡里，不单独成卡。
  team?: { id: string; role: 'writer' | 'reviewer' };
  // 任务台账追溯（docs/tasks/TASK-006.md）：从项目规划（docs/TASK_LIST.md）派发的活记下 Task ID 和 Task Spec
  // 的仓库内相对路径；旧记录没有这一字段，读取照常兼容。
  plan?: { taskId: string; spec: string };
  // 无人看守派出的活（docs/tasks/TASK-009.md）：记住是哪一台执行、哪一个动作令牌，崩溃恢复靠它认领，不重复派活。
  autopilot?: { run: string; token: string };
  autopilotRole?: 'writer' | 'reviewer';
  // 项目群里的成员（docs/design-team.md 第 16 节）：这件活是某位选手在这个群里的“席位”，每被 @ 一次就续接一轮；
  // 副本是群共用的，清理这件活时不删副本（群收起后由 xagents chat clean 删）。
  chat?: { id: string };
  // 这位选手在自家程序里的会话号（第 1 轮结束后从输出里取），叫醒时用它续接。
  session?: string;
  // 每轮独立运行包；只有整包准备成功才在任务锁里切换。切换成功后只留当前和上一轮的包（run-package.ts 的 prunePackages）。
  runtime?: string;
  isolation?: { denyReadExtra: string[]; denyReadHome: string[] };
  // 包内也保存命令；这里从第一轮起记下每轮实际启动的命令（续接已经变形）。
  launches?: { round: number; runtime: string; command: Command }[];
  // 第 2 轮起有：看管进程按它把 command 改成续接（workers.ts 的 resumeCommand），提示词读 prompt 这个文件（任务目录里的文件名）。
  resume?: { round: number; prompt: string };
  // 已经做完的各轮（叫醒下一轮前抄下来）；当前这一轮仍在 started/ended/usage 等字段里。
  rounds?: RoundRecord[];
};
export type Batch = { id: string; kind: string; title: string; summary: string; started: string; base: string; jobs: string[] };
export const active = (job: Job) => job.state === 'queued' || job.state === 'running';
export const readJob = (id: string): Promise<Job> => readJson(join(jobDir(id), 'job.json'));
export function readCursorStallRecord(job: Job) {
  const round = job.resume?.round ?? 1;
  const { history: stored = [], truncated = 0 } = job.cursorStall ?? {};
  const history = stored.map((entry): CursorStallWarning => {
    const result = entry.result === 'warning' && (job.state !== 'running' || entry.round !== round)
      ? 'unconfirmed' : entry.result;
    return result === 'warning' ? entry : { ...entry, result, finalAwakeMs: entry.finalAwakeMs ?? entry.awakeMs };
  });
  const stop = job.cursorStallStop;
  return {
    round, history, truncated,
    current: history.filter(row => row.result === 'warning'),
    stop: job.stopRequested && stop?.round === round
      && (stop.reason === 'first-event-wait' || stop.reason === 'unfinished-read') ? stop : null,
  };
}
// 调用者持有任务锁。退出时只能关闭记录，恢复必须由仍在运行时的可信观察证实。
export function finishCursorStallRecord(job: Job, stopped: boolean, observed?: Partial<Record<GuardReason, number>>) {
  for (const entry of job.cursorStall?.history ?? []) {
    if (entry.round !== (job.resume?.round ?? 1)) continue;
    if (entry.result === 'warning') {
      const duration = observed?.[entry.reason];
      if (duration !== undefined) entry.finalAwakeMs = duration;
      entry.result = 'unconfirmed';
    }
    else if (entry.result === 'stop-requested' && stopped) entry.result = 'stopped';
  }
}
export async function createJob(job: Job) {
  await withLock(jobDir(job.id), async () => {
    try { await readJob(job.id); throw new Error(`任务 ${job.id} 已存在，请重新派发。`); }
    catch (e) { if (!hasCode(e, 'ENOENT')) throw e; }
    await writeJson(join(jobDir(job.id), 'job.json'), job);
  });
}
export async function updateJob(id: string, fn: (job: Job) => void | Promise<void>) {
  return withLock(jobDir(id), async () => {
    const job = await readJob(id);
    await fn(job);
    await writeJson(join(jobDir(id), 'job.json'), job);
    return job;
  });
}
// 所有“读 → 改 → 写”的入口共用：任务不存在时给中文错误。
export async function changeJob(id: string, edit: (job: Job) => void): Promise<Job> {
  if (typeof id !== 'string') throw new Error('请填写有效的任务号。');
  try { return await updateJob(id, edit); }
  catch (error) {
    if (hasCode(error, 'ENOENT')) throw new Error(`找不到任务 ${id}。请先运行 xagents status --all。`);
    throw error;
  }
}
export function finish(job: Job, state: State, error?: string) {
  job.state = state;
  job.ended = new Date().toISOString();
  job.seconds = Math.max(0, (Date.parse(job.ended) - Date.parse(job.started || job.created)) / 1000);
  if (error) job.error = error; else delete job.error;
}
// 记录里的准备进程、选手进程，它们留下的子孙最晚可能出生在什么时候（毫秒）。只有 Windows 用得上：那里进程号回收得很快，
// 找“留下的子孙”不给期限的话，一件很久以前的活会把后来用过同一个号的无关进程的子进程认成留下的，stop 就会杀错（platform.ts 的 treeOf）。
// - 还没结束的活：到现在为止。
// - 已经结束的活：到记下的结束时间为止。看管进程自己收尾的，那时选手已经退了；失联的，结束时间是平台发现看管进程不在的那一刻，
//   而看管进程一没，系统就带走了它直接起的选手，所以选手直接起的子进程都出生在这之前。
// 期限宁可偏晚不能偏早：偏早会漏掉真留下的选手子进程。所以不用“选手最后一次有动静的时间”（lastActivityAt，选手不出声时也能起进程），
// 并且多留 5 秒：系统先让别人看到“看管进程没了”，再收走它起的选手，中间差一瞬。
// 代价：失联一直没人发现（没有别的活在跑、没人运行过命令），拖到 stop 这一刻才记下结束时间，期限就等于现在，起不到作用。
const SLACK = 5000;
export const leftBy = (j: Pick<Job, 'ended'>, now = Date.now()) => j.ended ? Date.parse(j.ended) + SLACK : now;
// 只判断，不改任务、不写文件；进程探针可替换，供状态修正和只读视图共用。
export function interruption(job: Job, isAlive = alive): { state: State; error?: string } | undefined {
  if (job.state === 'queued' && !isAlive(job.pid, job.pidSince) && !isAlive(job.queuedBy, job.queuedSince)) {
    return job.stopRequested ? { state: 'stopped' } : { state: 'failed', error: '派发进程在启动前退出了。请先 stop 收尾准备进程，再 clean 并重新派发。' };
  }
  if (job.state === 'running' && !isAlive(job.pid, job.pidSince)) {
    if (readCursorStallRecord(job).stop) {
      return { state: 'lost', error: 'Cursor 已记录试行停手意图，但看管进程失联。请负责人先核对残留进程，再检查日志、报告和副本。' };
    }
    return job.stopRequested ? { state: 'stopped' } : { state: 'lost', error: '看管进程已经不在。请检查日志，停止残留选手后再收集或清理。' };
  }
}
export async function reconcile(job: Job, options?: { cursorTrialOnly?: true }) {
  const trial = options?.cursorTrialOnly ? readCursorStallRecord(job).stop : null;
  if (options?.cursorTrialOnly && (job.state !== 'running' || !trial)) return job;
  if (!interruption(job)) return job;
  return updateJob(job.id, current => {
    if (trial && (current.id !== job.id || current.state !== 'running' || readCursorStallRecord(current).stop?.round !== trial.round)) return;
    const interrupted = interruption(current);
    if (interrupted) {
      finishCursorStallRecord(current, false);
      // 主人 stop 之后看管/派发进程已经不在、由这里修正成 stopped 的，同样是手动停止：补上结构化终止原因（不覆盖已写下的）。
      if (interrupted.state === 'stopped') current.termination ??= 'manual';
      finish(current, interrupted.state, interrupted.error);
    }
  });
}
export async function listJobs(fixLost = false): Promise<Job[]> {
  const entries = await readdir(paths().jobs, { withFileTypes: true });
  const jobs: Job[] = [];
  for (const e of entries) {
    if (!e.isDirectory() || e.name.startsWith('.')) continue;
    let j: Job;
    try { j = await readJob(e.name); }
    catch (error) {
      if (hasCode(error, 'ENOENT') || error instanceof SyntaxError) continue;
      throw error;
    }
    // 单条损坏不拖垮整份登记处；旧记录可以没有 summary 等新增字段。
    if (!j || j.id !== e.name || typeof (j.started || j.created) !== 'string'
      || !['queued', 'running', 'done', 'failed', 'stopped', 'lost'].includes(j.state)
      || !isWho(j.who)) continue;
    try { jobs.push(fixLost ? await reconcile(j) : j); }
    catch (error) { if (!hasCode(error, 'ENOENT')) throw error; }
  }
  return jobs.sort((a, b) => (b.started || b.created).localeCompare(a.started || a.created) || a.id.localeCompare(b.id));
}
export async function selectJobs(id?: string, all = false): Promise<Job[]> {
  if (!id) return (await listJobs(true)).filter(j => all || !j.cleaned);
  safeName(id);
  try { return [await reconcile(await readJob(id))]; }
  catch (e) { if (!hasCode(e, 'ENOENT')) throw e; }
  let batch: Batch;
  try { batch = await readJson(join(paths().batches, `${id}.json`)); }
  catch (e) { if (hasCode(e, 'ENOENT')) throw new Error(`找不到任务或批号 ${id}。请先运行 xagents status --all。`); throw e; }
  return Promise.all(batch.jobs.map(async jid => reconcile(await readJob(jid))));
}
