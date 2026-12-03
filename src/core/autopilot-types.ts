import type { DiagnosisAction, OwnerCode, SplitNode } from './autopilot-diagnosis.ts';
import type { LeadRuntime } from './lead-runtime.ts';
import type { SplitExecution } from './split-execution.ts';

export type AutopilotState =
  // 骨架的九个状态。前六个是"还在走"，后三个是"已经停下"。
  | 'planning' | 'executing' | 'reviewing' | 'verifying' | 'diagnosing' | 'recovering'
  | 'completed' | 'needs_owner' | 'stopped';

export const AUTOPILOT_STATES: readonly AutopilotState[] = [
  'planning', 'executing', 'reviewing', 'verifying', 'diagnosing', 'recovering', 'completed', 'needs_owner', 'stopped',
];
// 还在走的状态：推进器只在这些状态里干活。
export const ACTIVE_STATES: readonly AutopilotState[] = ['planning', 'executing', 'reviewing', 'verifying', 'diagnosing', 'recovering'];
export const ENDED_STATES: readonly AutopilotState[] = ['completed', 'needs_owner', 'stopped'];
export const isActiveState = (state: string): state is AutopilotState => ACTIVE_STATES.includes(state as AutopilotState);
export const isEndedState = (state: string): state is AutopilotState => ENDED_STATES.includes(state as AutopilotState);

// 预算项名称只在这里定义一次，登记、推进器、命令行都用它，免得各说各话。
export type BudgetLimit = 'minutes' | 'attempts' | 'nodes' | 'usage';
export const budgetNames: Record<BudgetLimit, string> = {
  minutes: '运行时长', attempts: '尝试次数', nodes: '子节点数', usage: '已有用量',
};

// 首版只接受三个策略预设（主人的话：时长/尝试/节点都只给三档，不接受任意数字）。
export type AutopilotPolicyId = 'short' | 'standard' | 'long';
export type AutopilotPolicy = { id: AutopilotPolicyId; minutes: number; attempts: number; nodes: number };
export const POLICY_IDS: readonly AutopilotPolicyId[] = ['short', 'standard', 'long'];
export const PRESETS: Record<AutopilotPolicyId, AutopilotPolicy> = {
  short: { id: 'short', minutes: 60, attempts: 4, nodes: 3 },
  standard: { id: 'standard', minutes: 240, attempts: 10, nodes: 6 },
  long: { id: 'long', minutes: 480, attempts: 16, nodes: 10 },
};
// 细拆深度最大 2；单个节点的 continue 和 retry 各最多 1 次（ADR-001 第 4 条、TASK-009 的设计）。
export const MAX_DEPTH = 2;
export const MAX_CONTINUES_PER_NODE = 1;
export const MAX_RETRIES_PER_NODE = 1;
// 同一个节点最多请几次诊断：留一点余量（失败 → 诊断 → 补做 → 又失败），但绝不让 AI 无限来回。
export const MAX_DIAGNOSES_PER_NODE = 3;

// 待确认的外部动作：先落这个再动手。jobs 只在外部动作真的启动后才写；
// 崩溃恢复时"有令牌没 jobs"要靠外部证据（任务记录里的同一个令牌）判断有没有启动过。
// phase：这个动作是写手在干（execute）还是只读故障诊断在工作（diagnose）；旧登记没有这一字段，按 execute 读。
// mode：诊断决定"补做"时是 continue（叫醒上一轮那件活，保住副本里的改动），其余是 execute（从起点新派）。
export type AutopilotAction = {
  handoff?: { review: string; previous: string; candidate: string; capsule: string; stage: 'prepared' | 'starting' | 'started' };
  planning?: { review: string; candidate: string; capsule: string; stage: 'prepared' | 'starting' | 'started'; fallback?: string;
    sessionRefusal?: { kind: 'session_unavailable'; job: string; notStarted: true };
    retry?: { count: 1; until: string }; restart?: { job: string; until: string } };
  token: string; node: string; attempt: number; at: string; jobs?: string[];
  phase?: 'execute' | 'diagnose' | 'review'; mode?: 'execute' | 'continue' | 'retry'; prompt?: string;
  retrySource?: string[];
  // 补做要叫醒哪几件活、各叫到第几轮（mode=continue 才有）。先落盘再动手：崩溃后靠它分清"只预留"和"真的叫醒了"，
  // 不会把旧一轮的结果认成新一轮（docs/tasks/TASK-010.md 评审第 5 条）。
  resume?: { job: string; round: number }[];
};
export type AutopilotOutcome = 'done' | 'failed' | 'blocked';
export type AutopilotAttempt = {
  node: string; attempt: number; token: string; at: string; jobs?: string[];
  outcome?: AutopilotOutcome; note?: string;
  // 这一次尝试花掉的用量（只记这一次实际用掉的，旧登记没有这一字段，按 0 算）。
  // job.usage 是"当前这一轮"的用量（续轮开始时清空，归过档的取轮记录），所以这里不再相减。
  usage?: { read: number; cached: number; out: number };
  patch?: string;
};
export type AutopilotNode = { id: string; depth: number; state: 'pending' | 'running' | 'passed' | 'failed' | 'split'; attempts: number; continues: number; retries: number; parent?: string; task?: SplitNode };
export type SplitJoinProof = { source: string; text: string; stage: 'prepared' | 'starting' | 'started'; children: { taskId: string; attempt: string; spec: string; capsule: string; review: string }[] };
export type AutopilotReview = { splitJoin?: SplitJoinProof; token: string; node: string; at: string; candidate: string; jobs?: string[]; verdict?: 'pass' | 'changes' | 'unclear'; usage?: { read: number; cached: number; out: number } };
export type AutopilotFlow = {
  version: 1 | 2; reviewer: string; accepted: string;
  lead?: LeadRuntime;
  candidate?: { hash: string; node: string; jobs: string[] };
  reviews: AutopilotReview[];
  verifyStarted?: string;
  verification?: { ok: boolean; at: string; seconds: number; steps: { cmd: string; ok: boolean; exit: number | null; summary: string }[] };
};

// 一次诊断（docs/tasks/TASK-010.md）：证据指纹、请的是哪一件负责人任务、最后决定和原因码。
// 指纹 + 动作相同就是循环；code 是给主人看的结构化原因（TASK-013 拿它发通知，不再调 AI 编文字）。
export type AutopilotDiagnosis = {
  node: string; attempt: number; at: string; token: string; fingerprint: string;
  // 这一次证据里"没被接受的改动"文件数：决定 retry 能不能走（有改动不许从头重做）。
  changes?: number;
  action?: DiagnosisAction; code?: OwnerCode; note?: string; jobs?: string[];
  // 这次诊断本身花掉的用量（也占整台执行的预算）。
  usage?: { read: number; cached: number; out: number };
};
// 诊断给出的候选子任务图（TASK-010 只存，不执行；执行见 TASK-011）。
export type AutopilotSplit = { at: string; source: string; nodes: SplitNode[] };

export type OfflineQueueBinding = { mode: 'offline_fixture'; epoch: string; request: string; source: string };
export type AutopilotRun = {
  splitExecution?: SplitExecution;
  offlineQueue?: OfflineQueueBinding;
  queue?: { claim: import('./queue-claim.ts').QueueProjectClaim; start: string; specFingerprint: string;
    retry?: { source: string; until: string };
    snapshot: { digest: string; transaction: string } };
  id: string;
  version: 1;
  // 起点：项目、仓库、分支起点提交（照创建那一刻的登记抄下来，之后改登记不影响这一台）。
  project: string; repo: string; base: string;
  // 任务：只来自 TASK-006 的核心权威校验入口（docs/TASK_LIST.md + Task Spec），不认任何界面带来的内容。
  taskId: string; spec: string;
  // 主人的选择范围：选手写法（选手:强度[:fast]）、联网与读写快照。策略只存预设。
  who: string[];
  writerQueue?: { configured?: true; order: string[]; index: number; outcomes: { review: string; writer: string; job: string; reason: 'process_error' }[] };
  network: boolean; ro: boolean;
  policy: AutopilotPolicy;
  state: AutopilotState;
  reason?: string;            // 停下时给主人看的中文原因
  limit?: BudgetLimit;        // 转 needs_owner 时，是哪一项预算先到
  // 转 needs_owner 的结构化原因码和不超过 300 字的补充说明（旧登记没有，读作空）。
  ownerCode?: OwnerCode; ownerNote?: string;
  // 需要主人时那一条通知事件的稳定编号：和转 needs_owner 在同一次受锁改写里写下，一台执行只有一条。
  // 正文由原因码生成（TASK-013），这里只留编号，用来做到"同一件事不重复通知"。
  ownerEvent?: string;
  created: string; updated: string; ended?: string;
  // 预算核算：运行时长按秒累计（推进器每轮扣掉电脑休眠），尝试与节点按次数，用量按任务记录里已知的数字。
  elapsedSeconds: number;
  sleeps: number;
  attemptCount: number;
  nodeCount: number;
  usage?: { read: number; cached: number; out: number };
  usageLimit?: number;        // 已知用量的上限（有才判），没有就只累计不拦
  action?: AutopilotAction;
  nodes: AutopilotNode[];
  flow?: AutopilotFlow;
  attempts: AutopilotAttempt[];
  // 诊断历史与细拆候选（TASK-010 新增；旧登记没有这两个字段，读作空）。
  diagnoses?: AutopilotDiagnosis[];
  split?: AutopilotSplit;
  // 诊断决定"补做/重试"后，下一次写手尝试要带上的补充题目；动作一开就搬到 action 里，写手用不着再读诊断。
  nextPrompt?: { node: string; mode: 'continue' | 'retry'; prompt: string };
  // 推进器（隔离外的后台进程）。
  pid?: number; pidSince?: number;
  engineLease?: { token: string; at: number; until: number };
};

export type AutopilotStartOptions = {
  fallbackWriters?: string[];
  offlineQueue?: OfflineQueueBinding;
  project: string;
  taskId: string;
  who: string[];
  policy?: string;
  ro?: boolean;
  reviewer?: string;
  leadReview?: boolean;
  expectedNetwork?: boolean;
};

// 选手写法：选手:强度[:fast]，三段以内，不带空格冒号。
export const WHO_SHAPE = /^[^\s:]{1,64}(?::[^\s:]{1,32}){0,2}$/;

export const isText = (value: unknown, max: number): value is string =>
  typeof value === 'string' && value.length > 0 && value.length <= max && value.trim() === value;
export const isWhen = (value: unknown): value is string =>
  typeof value === 'string' && value.length <= 40 && !Number.isNaN(Date.parse(value));
// 计数与秒数一律要求有限、非负；整数项还必须是整数（NaN、Infinity 在 JSON 里会变成 null，同样在这里被挡下）。
export const isNumber = (value: unknown): value is number => typeof value === 'number' && Number.isFinite(value) && value >= 0;
export const isCount = (value: unknown): value is number => isNumber(value) && Number.isInteger(value);
export const isIds = (value: unknown): value is string[] =>
  Array.isArray(value) && value.length <= 64 && value.every(item => isText(item, 200));

export type InvalidRun = (why: string) => never;
