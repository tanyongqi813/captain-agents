import { guardTick, initialGuard } from './execution-guard.ts';
import type { GuardObservation, GuardPolicy, GuardReason, GuardState } from './execution-guard.ts';
import { progressEvidence } from './execution-progress.ts';
import type { CursorStallMode } from './settings.ts';
import type { CursorStallStop, CursorStallWarning, Job } from './job.ts';

// 未经真实校准。固定试行阈值，只允许两个可核对的等待条件生成停止计划。
type EnabledMode = Exclude<CursorStallMode, 'off'>;
const policy = (mode: EnabledMode): GuardPolicy => ({
  firstEventMs: 600_000, unfinishedReadMs: 900_000, graceMs: 300_000,
  calibration: mode === 'trial-stop' ? 'cursor-uncalibrated-trial' : null,
});
const label: Record<GuardReason, string> = {
  'first-event-wait': '一直没有收到首个事件',
  'unfinished-read': '一次读取长时间没有结束',
  'repeated-read': '反复读取同一内容',
};
export const cursorStallLabel = (reason: GuardReason) => label[reason];
type CursorStallState = GuardState & { warningStarts: Partial<Record<GuardReason, number>> };
export const startCursorStall = (mode: EnabledMode, id: string, round: number): CursorStallState => ({
  ...initialGuard(id, round, policy(mode)), warningStarts: {},
});

export function cursorStallDurations(state: CursorStallState): Partial<Record<GuardReason, number>> {
  return Object.fromEntries(state.warnings.map(({ reason }) => [reason, state.awakeMs - (state.warningStarts[reason] ?? state.awakeMs)]));
}

export function cursorStallTick(mode: EnabledMode, previous: CursorStallState, observation: GuardObservation | null, exited = false) {
  const warnings: CursorStallWarning[] = [], recovered: GuardReason[] = [];
  const closed: Pick<CursorStallWarning, 'reason' | 'result' | 'finalAwakeMs'>[] = [];
  let stop: CursorStallStop | undefined;
  if (previous.exited || exited || observation?.ended) return { state: { ...previous, exited: true }, warnings, recovered, closed, stop };
  if (previous.plan) return { state: previous, warnings, recovered, closed, stop };
  if (!observation || observation.unavailable || observation.backlog || observation.state.incomplete)
    return { state: { ...previous, suspended: true }, warnings, recovered, closed, stop };

  const p = observation.state, rules = policy(mode), round = previous.round, at = new Date(p.clock.at).toISOString();
  const warningStarts = { ...previous.warningStarts };
  const repeated = progressEvidence(p).repeatedReadCandidates;
  const surviving = previous.warnings.filter(w => {
    const exists = w.reason === 'first-event-wait' ? p.firstEventMs === null
      : w.reason === 'unfinished-read' ? p.active.some(t => t.id === w.key && t.operation === 'read')
      : repeated.some(r => r.fingerprint === w.key);
    if (!exists) {
      // 缺观察时只知道条件在上次可信采样仍成立，不能据此确认何时恢复。
      const last = previous.suspended ? previous.awakeMs : p.awakeMs;
      closed.push({ reason: w.reason, result: previous.suspended ? 'unconfirmed' : 'recovered',
        finalAwakeMs: last - (warningStarts[w.reason] ?? last) });
      if (!previous.suspended) recovered.push(w.reason);
      delete warningStarts[w.reason];
    }
    return exists;
  });
  // 同一原因有多个候选时继续跟踪原候选，避免换排序让持续中的警告变成新事件。
  const read = surviving.find(w => w.reason === 'unfinished-read');
  const repeat = surviving.find(w => w.reason === 'repeated-read');
  const input = {
    ...p, active: read ? p.active.filter(t => t.operation !== 'read' || t.id === read.key) : p.active,
    reads: repeat ? p.reads.filter(r => r.fingerprint === repeat.key) : p.reads,
  };
  const tick = guardTick(rules, { ...previous, warnings: surviving }, {
    jobId: previous.jobId, round, observation: { ...observation, state: input }, exited,
  });
  // 纯判定在看到有效进展时会清警告。实际条件仍在，就保留这条记录并重算宽限。
  if (p.progressMs !== null && p.progressMs > (previous.progressMs ?? -1)) {
    tick.state.warnings = surviving.map(w => ({ ...w, since: p.awakeMs }));
  }
  for (const event of tick.events) {
    if (event.type === 'warning') {
      const { reason, key } = event.warning;
      const from = reason === 'first-event-wait' ? 0
        : reason === 'unfinished-read' ? p.active.find(tool => tool.id === key)?.from
        : p.reads.find(read => read.fingerprint === key)?.at;
      warningStarts[reason] = from ?? p.awakeMs;
      warnings.push({ round, reason, at, awakeMs: p.awakeMs - warningStarts[reason], result: 'warning' });
    }
    if (event.type === 'stop-plan' && event.plan.reason !== 'repeated-read') {
      const { reason, stoppedAwakeMs } = event.plan;
      stop = { round, reason, at, finalAwakeMs: stoppedAwakeMs - (warningStarts[reason] ?? stoppedAwakeMs) };
    }
  }
  return { state: { ...tick.state, warningStarts }, warnings, recovered, closed, stop };
}

// 调用者持任务锁。只留平台摘要，工具标识、会话盐和路径都留在观察器内存里。
export function recordCursorStallTick(job: Job, round: number, tick: ReturnType<typeof cursorStallTick>) {
  const record = job.cursorStall ??= { history: [], truncated: 0 };
  for (const entry of record.history) {
    if (entry.result !== 'warning') continue;
    if (entry.round !== round) entry.result = 'unconfirmed';
    else {
      const closed = tick.closed.find(row => row.reason === entry.reason);
      if (closed) {
        entry.result = closed.result;
        entry.finalAwakeMs = closed.finalAwakeMs;
      }
    }
  }
  record.history.push(...tick.warnings);
  if (tick.stop) {
    const observed = cursorStallDurations(tick.state);
    for (const entry of record.history) {
      if (entry.round === round && entry.result === 'warning') entry.finalAwakeMs = observed[entry.reason];
    }
  }
  while (record.history.length > 32) {
    const oldest = record.history.findIndex(entry => entry.result !== 'warning');
    record.history.splice(oldest, 1);
    record.truncated = Math.min(record.truncated + 1, Number.MAX_SAFE_INTEGER);
  }
}

export function recordCursorStallStop(job: Job, stop: CursorStallStop) {
  job.cursorStallStop = stop;
  job.stopRequested = true;
  const warning = job.cursorStall?.history.find(w => w.round === stop.round && w.reason === stop.reason && w.result === 'warning');
  if (warning) {
    warning.result = 'stop-requested';
    if (stop.finalAwakeMs !== undefined) warning.finalAwakeMs = stop.finalAwakeMs;
  }
}

