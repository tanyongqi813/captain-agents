import type { AutopilotAction, AutopilotAttempt, AutopilotRun } from './autopilot.ts';
import type { DiagnosisEvidence } from './autopilot-diagnosis.ts';
import type { FlowDeps } from './autopilot-flow.ts';

export type StartIntent = {
  run: string; token: string; project: string; taskId: string; who: string[]; ro: boolean; node: string; attempt: number;
  // 诊断决定"补做"时带上：mode=continue 叫醒上一轮那件活（previous 是它的任务号，副本里的改动保住）；
  // prompt 是给下一轮的补充说明（重试时也有，只是不用叫醒旧的活）。
  mode?: 'execute' | 'continue' | 'retry';
  prompt?: string;
  previous?: string[];
  // 补做要叫醒哪几件活、各叫醒到第几轮（登记里也存了一份，崩溃恢复靠它对账）。
  rounds?: { job: string; round: number }[];
};

// 请只读负责人诊断：平台给的是整理好的诊断包，AI 能选的只有五种动作。
export type DiagnosisIntent = {
  run: string; token: string; project: string; taskId: string; who: string; node: string; attempt: number;
  fingerprint: string; packet: string;
};

export type DiagnosisRefusal = { kind: 'quota' | 'other'; note: string };

export type DiagnosisResult =
  | { state: 'running' }
  | DiagnosisSettled;

// 已经有结论的诊断：跑完了（带报告文字）或者没成（带分类）。
export type DiagnosisSettled =
  | { state: 'done'; text: string }
  | { state: 'failed'; kind: 'quota' | 'timeout' | 'crashed' };

export type AutopilotDeps = {
  offlinePlanningStart?: true;
  offlinePlanningResume?: true;
  offlinePlanningFallback?: true;
  offlinePlanningBackoff?: true;
  offlinePlanningRecovery?: true;
  offlineWriterHandoff?: true;
  offlineQueueExecution?: true;
  flow?: FlowDeps;
  // 真正出去干活的那一步。生产是规划派发；测试替身自己记账也自己回话。
  start?: (intent: StartIntent, signal?: AbortSignal) => Promise<{ jobs: string[]; refusal?: {
    run: string; token: string; kind: 'rate_limited' | 'session_unavailable'; notStarted: true } }>;
  // 外部动作留下的证据：崩溃后靠它认领，绝不重复派活。
  find?: (run: AutopilotRun, action: AutopilotAction) => Promise<string[] | null>;
  inspect?: (jobs: string[]) => Promise<'running' | 'done' | 'failed'>;
  usage?: (jobs: string[]) => Promise<{ read: number; cached: number; out: number } | undefined>;
  stopJob?: (job: string) => Promise<void>;
  // 诊断（TASK-010）：整理证据、请只读负责人、读回结果。三个都可在测试里换掉，跑测试不碰真实模型。
  evidence?: (run: AutopilotRun, attempt: AutopilotAttempt) => Promise<DiagnosisEvidence>;
  // 权威核对这几件活的副本当前还有多少个没被接受的改动；null 表示确认不了（记录或副本读不到、Git 报错）。
  changes?: (jobs: string[]) => Promise<number | null>;
  startDiagnosis?: (intent: DiagnosisIntent) => Promise<{ jobs: string[] } | { refused: DiagnosisRefusal }>;
  diagnose?: (jobs: string[]) => Promise<DiagnosisResult>;
  now?: () => number;
  pollMs?: number;
};
