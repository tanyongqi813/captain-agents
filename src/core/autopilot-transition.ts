import { randomUUID } from 'node:crypto';
import { checkSplitGraph, isDiagnosisAction, isOwnerCode, ownerReasons } from './autopilot-diagnosis.ts';
import type { OwnerCode } from './autopilot-diagnosis.ts';
import { exceededBudget } from './autopilot-budget.ts';
import { budgetNames, isActiveState, isCount, isEndedState, isIds, isNumber, isText, isWhen } from './autopilot-types.ts';
import type { AutopilotFlow, AutopilotNode, AutopilotRun, AutopilotState, BudgetLimit, InvalidRun } from './autopilot-types.ts';

export type AutopilotEvent =
  | { kind: 'intent' }
  | { kind: 'started' }
  | { kind: 'done' }
  | { kind: 'reviewed' }
  | { kind: 'verified' }
  | { kind: 'failed'; note?: string }
  | { kind: 'retry' }
  // 诊断给出的"补做"：diagnosing → executing，节点上的 continues 由调用方加。
  | { kind: 'continue' }
  // 诊断给出的"转验收"：diagnosing → verifying。
  | { kind: 'verify' }
  // 有界结束：带结构化原因码（TASK-013 拿它发通知）。
  | { kind: 'owner'; code: OwnerCode; note?: string }
  | { kind: 'budget'; limit: BudgetLimit }
  | { kind: 'blocked'; note: string }
  | { kind: 'lost'; note: string }
  // 恢复过的登记接回：phase=diagnose 时接回"在诊断"，否则接回"在干"。
  | { kind: 'resume'; phase?: 'execute' | 'diagnose' }
  | { kind: 'stop'; note?: string };

// 转 needs_owner 的中文原因：固定模板 + 可选的一句补充（补充不超过 300 字，总长再卡 500）。
export function ownerReason(code: OwnerCode, note?: string): string {
  const text = note ? `${ownerReasons[code]}（${note}）` : ownerReasons[code];
  const chars = [...text];
  return chars.length > 500 ? chars.slice(0, 500).join('') : text;
}

// 状态机骨架：只做转移和记账，不启动任何外部工作。非法转移返回 false，调用方按失败关闭处理。
export function advance(run: AutopilotRun, event: AutopilotEvent, now = new Date()): boolean {
  const at = now.toISOString();
  const stop = (state: AutopilotState, note: string, limit?: BudgetLimit) => {
    run.state = state; run.reason = note; run.ended = at;
    if (limit) run.limit = limit; else delete run.limit;
    delete run.action; delete run.ownerCode; delete run.ownerNote; delete run.nextPrompt;
    // 需要主人时同一次改写里就写下事件编号：结束状态再也推不动，所以一台执行只会有一个。
    if (state === 'needs_owner') run.ownerEvent = newToken(); else delete run.ownerEvent;
  };
  switch (event.kind) {
    case 'intent':
      // 记下意图：状态进 executing，动作令牌由调用方写进 run.action。还在走的状态都能开下一步。
      if (!isActiveState(run.state)) return false;
      run.state = 'executing';
      return true;
    case 'started':
      return run.state === 'executing';
    case 'done':
      if (run.state !== 'executing') return false;
      run.state = 'reviewing';
      return true;
    case 'reviewed':
      // 骨架还没接审查；留着这条转移供后续任务用，现在没有推进器会发它。
      if (run.state !== 'reviewing') return false;
      run.state = 'verifying';
      return true;
    case 'verified':
      if (run.state !== 'verifying') return false;
      run.state = 'completed'; run.ended = at;
      delete run.reason; delete run.limit; delete run.action; delete run.ownerCode; delete run.ownerNote;
      return true;
    case 'failed':
      if (run.state !== 'executing' && run.state !== 'verifying') return false;
      run.state = 'diagnosing';
      if (event.note) run.reason = event.note;
      return true;
    case 'retry':
      if (run.state !== 'diagnosing') return false;
      if (exceededBudget(run)) return false;
      run.state = 'executing'; delete run.reason;
      return true;
    case 'continue':
      if (run.state !== 'diagnosing') return false;
      if (exceededBudget(run)) return false;
      run.state = 'executing'; delete run.reason;
      return true;
    case 'verify':
      if (run.state !== 'diagnosing') return false;
      run.state = 'verifying'; delete run.reason;
      return true;
    case 'owner': {
      if (isEndedState(run.state)) return false;
      stop('needs_owner', ownerReason(event.code, event.note));
      run.ownerCode = event.code;
      if (event.note) run.ownerNote = event.note;
      return true;
    }
    case 'budget':
      if (isEndedState(run.state)) return false;
      stop('needs_owner', `${budgetNames[event.limit]}预算用完了（${run.policy.id} 预设：${run.policy.minutes} 分钟 / ${run.policy.attempts} 次尝试 / ${run.policy.nodes} 个节点），平台不再自动动手，请主人接手。`, event.limit);
      return true;
    case 'blocked':
      if (isEndedState(run.state)) return false;
      stop('needs_owner', event.note);
      return true;
    case 'lost':
      // 推进器不在了：先记成 recovering，等下一次启动接着走，不当成失败。
      if (!isActiveState(run.state) || run.state === 'recovering') return false;
      run.state = 'recovering'; run.reason = event.note;
      return true;
    case 'resume':
      if (run.state !== 'recovering') return false;
      run.state = event.phase === 'diagnose' ? 'diagnosing' : 'executing'; delete run.reason;
      return true;
    case 'stop':
      if (isEndedState(run.state)) return false;
      stop('stopped', event.note ?? '主人收手了。');
      return true;
    default:
      return false;
  }
}

// 令牌：每次外部动作一个新值。测试里可以用固定值，生产一律随机。
export const newToken = () => randomUUID();

// 核对落盘状态、诊断历史以及下一步能使用的补充题目。
export function validateRunState(run: Record<string, unknown>, nodes: AutopilotNode[], bad: InvalidRun): void {
  // 状态对应的不变量：结束状态必须有结束时间，没结束的不能有；结束之后不能再挂着待确认动作。
  const state = run.state as AutopilotState;
  if (state === 'completed' && run.flow) {
    const flow = run.flow as AutopilotFlow;
    if (!flow.verification?.ok || flow.candidate || nodes.some(n => n.state !== 'passed')
      || nodes.some(n => !nodes.some(c => c.parent === n.id) && !flow.reviews.some(r => r.node === n.id && r.verdict === 'pass'))) throw bad('缺少已通过的独立审查和最终验收');
  }
  const ended = run.ended !== undefined;
  if (isEndedState(state) && !ended) throw bad(`${state} 状态缺少结束时间`);
  if (!isEndedState(state) && ended) throw bad(`${state} 状态不该有结束时间`);
  if (run.action !== undefined && !isActiveState(state)) throw bad('已经结束的登记还挂着待确认动作');
  if (run.limit !== undefined) {
    if (state !== 'needs_owner') throw bad('预算上限标记只属于 needs_owner');
    if (!Object.hasOwn(budgetNames, String(run.limit))) throw bad('预算项不认识');
  }
  if (run.reason !== undefined && !isText(run.reason, 500)) throw bad('原因文字无效');
  if ((state === 'needs_owner' || state === 'stopped') && run.reason === undefined) throw bad(`${state} 状态缺少原因`);
  // 结构化原因码与补充说明：只属于 needs_owner；旧登记没有这两个字段，照常读。
  if (run.ownerCode !== undefined && !isOwnerCode(run.ownerCode)) throw bad('原因码不认识');
  if (run.ownerCode !== undefined && state !== 'needs_owner') throw bad('原因码只属于 needs_owner');
  if (run.ownerNote !== undefined) {
    if (state !== 'needs_owner') throw bad('原因补充只属于 needs_owner');
    if (!isText(run.ownerNote, 300)) throw bad('原因补充无效');
  }
  if (run.ownerEvent !== undefined) {
    if (state !== 'needs_owner') throw bad('通知事件号只属于 needs_owner');
    if (!isText(run.ownerEvent, 100)) throw bad('通知事件号无效');
  }
  // 诊断历史（TASK-010）：指纹、动作、原因码都在白名单里，长度受控。
  if (run.diagnoses !== undefined) {
    if (!Array.isArray(run.diagnoses)) throw bad('诊断记录不是数组');
    if (run.diagnoses.length > 64) throw bad('诊断记录条数超过上限');
    for (const item of run.diagnoses) {
      if (!item || typeof item !== 'object' || Array.isArray(item)) throw bad('诊断记录不是对象');
      const row = item as Record<string, unknown>;
      if (!isText(row.node, 200)) throw bad('诊断的节点编号无效');
      if (!isCount(row.attempt) || row.attempt < 1) throw bad('诊断的尝试序号无效');
      if (!isWhen(row.at)) throw bad('诊断时间无效');
      if (!isText(row.token, 200)) throw bad('诊断令牌无效');
      if (typeof row.fingerprint !== 'string' || !/^[0-9a-f]{16}$/.test(row.fingerprint)) throw bad('诊断指纹无效');
      if (row.changes !== undefined && !isCount(row.changes)) throw bad('诊断里的改动数无效');
      if (row.action !== undefined && !isDiagnosisAction(row.action)) throw bad('诊断动作不认识');
      if (row.code !== undefined && !isOwnerCode(row.code)) throw bad('诊断原因码不认识');
      if (row.note !== undefined && !isText(row.note, 600)) throw bad('诊断说明无效');
      if (row.jobs !== undefined && !isIds(row.jobs)) throw bad('诊断任务号无效');
      if (row.usage !== undefined) {
        const spent = row.usage as Record<string, unknown> | null;
        if (!spent || typeof spent !== 'object' || Array.isArray(spent)) throw bad('诊断用量记录无效');
        if (!isNumber(spent.read) || !isNumber(spent.cached) || !isNumber(spent.out)) throw bad('诊断用量记录无效');
      }
    }
  }
  // 细拆候选图：只认五个字段、不循环、深度受控（同一个校验器，不在别处另写一份）。
  if (run.split !== undefined) {
    const split = run.split;
    if (!split || typeof split !== 'object' || Array.isArray(split)) throw bad('细拆记录无效');
    const row = split as Record<string, unknown>;
    if (!isWhen(row.at)) throw bad('细拆时间无效');
    if (row.source !== undefined && !isText(row.source, 200)) throw bad('细拆来源无效');
    try { checkSplitGraph(row.nodes); } catch (error) { throw bad(`细拆候选图${(error as Error).message}`); }
  }
  // 待用的补充题目：还在走的时候才能挂着。
  if (run.nextPrompt !== undefined) {
    const row = run.nextPrompt as Record<string, unknown> | null;
    if (!row || typeof row !== 'object' || Array.isArray(row)) throw bad('待用的补充题目无效');
    if (!isText(row.node, 200)) throw bad('待用的节点编号无效');
    if (row.mode !== 'continue' && row.mode !== 'retry') throw bad('待用的补充题目方式不认识');
    if (!isText(row.prompt, 1200)) throw bad('待用的补充题目无效');
    if (isEndedState(state)) throw bad('已经结束的登记还挂着待用的补充题目');
  }
}
