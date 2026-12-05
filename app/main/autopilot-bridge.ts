import { readQueueConsents, recordQueueConsent, pauseQueueConsent, revokeQueueConsent } from '../../src/core/queue-consent.ts';
import type { QueueConsent } from '../../src/core/queue-consent.ts';
import { startAutopilot, stopAutopilot } from '../../src/core/autopilot-engine.ts';
import { safeName } from '../../src/core/paths.ts';
import type { AutopilotInput, QueueBranchCandidate, QueueConsentRecordView, QueueConsentWindow, QueueRunView } from '../shared/ipc.ts';
import { redactText } from '../../src/core/autopilot-diagnosis.ts';
import { trustedLead } from '../../src/core/lead-runtime.ts';

const fields = ['project', 'taskId', 'writer', 'reviewer', 'policy', 'permission', 'network'];
export function autopilotActions(refresh: () => Promise<void>, deps = { start: startAutopilot, stop: stopAutopilot }) {
  const pending = new Set<string>();
  return {
    async start(args: unknown[]) {
      const value = args[0];
      if (args.length !== 1 || !value || typeof value !== 'object' || Array.isArray(value)) throw new Error('无人看守参数不对。');
      const input = value as AutopilotInput;
      if (fields.some(k => !Object.hasOwn(input, k)) || Object.keys(input).some(k => !fields.includes(k) && k !== 'leadReview')
        || Object.hasOwn(input, 'leadReview') && typeof input.leadReview !== 'boolean'
        || typeof input.project !== 'string' || input.project.length > 200 || typeof input.taskId !== 'string' || !/^TASK-\d{1,6}$/.test(input.taskId)
        || typeof input.writer !== 'string' || !/^[^\s:]{1,64}:(?:medium|high|xhigh)(?::fast)?$/.test(input.writer)
        || typeof input.reviewer !== 'string' || !/^[^\s:]{1,64}:(?:medium|high|xhigh)(?::fast)?$/.test(input.reviewer)
        || !['short', 'standard', 'long'].includes(input.policy) || input.permission !== 'workspace-write' || typeof input.network !== 'boolean') throw new Error('请明确选择执行者、独立审查者、强度、权限、联网确认和预设预算。');
      safeName(input.project);
      if (input.leadReview && !trustedLead(input.reviewer)) throw new Error('负责人复审流程必须选择受信的 Codex 负责人，不能由其他执行者代替。');
      const key = `${input.project}:${input.taskId}`;
      if (pending.has(key)) throw new Error('这项任务正在启动无人看守，请稍等。');
      pending.add(key);
      try {
        const run = await deps.start({ project: input.project, taskId: input.taskId, who: [input.writer], reviewer: input.reviewer,
          policy: input.policy, ro: false, expectedNetwork: input.network,
          ...(Object.hasOwn(input, 'leadReview') ? { leadReview: input.leadReview } : {}) });
        await refresh().catch(() => {}); return run.id;
      } catch (error) { throw new Error(redactText(error instanceof Error ? error.message : '启动失败，请检查任务规划和选手设置。', 300));
      } finally { pending.delete(key); }
    },
    async stop(args: unknown[]) {
      if (args.length !== 1 || typeof args[0] !== 'string' || !/^\d{4}-\d{4}-auto(?:-\d+)?$/.test(args[0])) throw new Error('无人看守编号不对。');
      try { await deps.stop(args[0]); await refresh().catch(() => {}); }
      catch (error) { throw new Error(redactText(error instanceof Error ? error.message : '停止失败，请检查执行证据。', 300)); }
    },
  };
}

const ACTIVE_RUNS = ['planning', 'executing', 'reviewing', 'verifying', 'diagnosing', 'recovering'] as const;
export type QueueRunInput = { id: string; project: string; taskId: string; state: string; queued: boolean; authorizationId: string };
type ConsentView = { enabled: false; activation: 'blocked'; records: QueueConsent[] };

function slimRecord(record: QueueConsent): QueueConsentRecordView {
  const scope = record.scope;
  const view: QueueConsentRecordView = {
    id: record.id, at: record.at,
    scope: { projects: [...scope.projects], concurrency: scope.concurrency, attempts: scope.attempts, minutes: scope.minutes,
      writers: [...scope.writers], reviewers: [...scope.reviewers], expires: scope.expires, stopOnError: true },
  };
  if (record.activation) view.activation = { allowDraft: record.activation.allowDraft, network: record.activation.network,
    projects: record.activation.projects.map(item => ({ project: item.project, branch: item.branch, base: item.base })) };
  if (record.pausedAt) view.pausedAt = record.pausedAt;
  if (record.revokedAt) view.revokedAt = record.revokedAt;
  return view;
}

export function presentQueueRuns(records: Pick<QueueConsent, 'id' | 'activation' | 'pausedAt' | 'revokedAt' | 'scope'>[], runs: QueueRunInput[], now = Date.now()): QueueRunView[] {
  const current = new Set(records.filter(record => record.activation && !record.pausedAt && !record.revokedAt && Date.parse(record.scope.expires) > now).map(record => record.id));
  const out: QueueRunView[] = [];
  for (const run of runs) {
    if (!ACTIVE_RUNS.includes(run.state as typeof ACTIVE_RUNS[number])) continue;
    if (!run.id || !run.project || !run.taskId) continue;
    out.push({ id: run.id, project: run.project, taskId: run.taskId, state: run.state as QueueRunView['state'],
      kind: run.queued ? current.has(run.authorizationId) ? 'current' : 'wrapup' : 'single' });
  }
  return out;
}

// 窗口只看授权字段、分支候选和运行分类。仓库路径、指纹、请求号和领取原文留在桥内。
export function presentQueueConsent(raw: ConsentView, extra: { candidates: QueueBranchCandidate[]; runs: QueueRunInput[]; networkAllowed: boolean }, now = Date.now()): QueueConsentWindow {
  return {
    enabled: false, activation: 'blocked', records: raw.records.map(slimRecord),
    candidates: extra.candidates.map(item => ({ name: item.name, branch: item.branch, base: item.base })),
    runs: presentQueueRuns(raw.records, extra.runs, now), networkAllowed: extra.networkAllowed === true,
  };
}

function activationNeedsLead(scope: unknown) {
  const reviewers = scope && typeof scope === 'object' && !Array.isArray(scope) ? (scope as { reviewers?: unknown }).reviewers : undefined;
  if (!Array.isArray(reviewers) || !reviewers.some(item => typeof item === 'string' && trustedLead(item))) throw new Error('新的无人看守授权必须选择独立的受信负责人。');
}

// 读、存、暂停、撤销的失败在桥上收口。系统读写和坏 JSON 只留短句，不附带原来的异常；
// 带路径、文件片段或凭据的文字整段换成同一句。普通校验的中文理由仍用既有脱敏结果。
const QUEUE_CONSENT_SAFE = '队列同意没有完成。';
const QUEUE_ERRNO = /\b(?:ENOENT|EACCES|EPERM|EIO|ENOTDIR|EISDIR|EBUSY|EINVAL|ENOSPC|EROFS|ELOOP|EMFILE|ENFILE|ENOTEMPTY|EEXIST|ENAMETOOLONG|EAGAIN|EBADF)\b/;
function queueConsentInternal(text: string): boolean {
  return text.includes('/') || text.includes('\\') || QUEUE_ERRNO.test(text) || /\n\s+at /.test(text) || /[{}]/.test(text) || text.includes('[已隐去]');
}
function isQueueIoError(error: Error): boolean {
  const err = error as NodeJS.ErrnoException;
  return typeof err.code === 'string' && /^[A-Z][A-Z0-9]*$/.test(err.code)
    && (typeof err.syscall === 'string' || typeof err.path === 'string' || typeof err.errno === 'number');
}
function queueConsentFailure(error: unknown): Error {
  if (!(error instanceof Error) || error instanceof SyntaxError || isQueueIoError(error)) return new Error(QUEUE_CONSENT_SAFE);
  const message = error.message;
  const kept = redactText(message, 300);
  const full = redactText(message, message.length + 32);
  if (!kept || queueConsentInternal(message) || queueConsentInternal(kept) || queueConsentInternal(full)) return new Error(QUEUE_CONSENT_SAFE);
  return new Error(kept);
}

// 专门同意记录通道；没有start依赖，不把保存范围视为开放派发。
export function queueConsentActions(refresh: () => Promise<void>, deps = { read: readQueueConsents, record: recordQueueConsent, revoke: revokeQueueConsent, pause: pauseQueueConsent }) {
  const run = <T>(fn: () => Promise<T>) => fn().catch((error: unknown) => { throw queueConsentFailure(error); });
  return {
    read(args: unknown[]) {
      return run(async () => {
        if (args.length) throw new Error('读取队列同意不需要参数。');
        return deps.read();
      });
    },
    record(args: unknown[]) {
      return run(async () => {
        const v = args[0];
        const names = v && typeof v === 'object' && !Array.isArray(v) ? Object.keys(v) : [];
        if (args.length !== 1 || names.some(k => !['confirmed', 'request', 'scope', 'activation'].includes(k))
          || !names.includes('confirmed') || !names.includes('request') || !names.includes('scope')
          || names.length !== (names.includes('activation') ? 4 : 3)
          || (v as { confirmed?: unknown }).confirmed !== true) throw new Error('请明确确认队列项目、预算和停止条件。');
        const { request, scope } = v as { request: unknown; scope: unknown };
        if (names.includes('activation')) activationNeedsLead(scope);
        const payload = names.includes('activation') ? { request, scope, activation: (v as { activation: unknown }).activation } : { request, scope };
        const result = await deps.record(payload); await refresh().catch(() => {}); return result;
      });
    },
    pause(args: unknown[]) {
      return run(async () => {
        if (args.length !== 1) throw new Error('暂停队列同意需要一个编号。');
        const result = await deps.pause(args[0]); await refresh().catch(() => {}); return result;
      });
    },
    revoke(args: unknown[]) {
      return run(async () => {
        if (args.length !== 1) throw new Error('撤销队列同意需要一个编号。');
        const result = await deps.revoke(args[0]); await refresh().catch(() => {}); return result;
      });
    },
  };
}
