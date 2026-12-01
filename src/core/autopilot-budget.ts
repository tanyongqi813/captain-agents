import { MAX_CONTINUES_PER_NODE, MAX_DIAGNOSES_PER_NODE, MAX_RETRIES_PER_NODE, POLICY_IDS, PRESETS, isCount, isNumber } from './autopilot-types.ts';
import type { AutopilotDiagnosis, AutopilotPolicy, AutopilotPolicyId, AutopilotRun, BudgetLimit, InvalidRun } from './autopilot-types.ts';

export function policyOf(value: string | undefined): AutopilotPolicy {
  if (value === undefined) return PRESETS.standard;
  if (!(POLICY_IDS as readonly string[]).includes(value)) {
    throw new Error(`策略只接受 short（短任务）、standard（标准）、long（长任务）三种预设，不接受别的写法或任意数字。`);
  }
  return PRESETS[value as AutopilotPolicyId];
}

export function validatePolicy(run: Record<string, unknown>, bad: InvalidRun): AutopilotPolicy {
  // 策略只认三个预设，而且数值必须和预设逐项一致：手改数字等于放宽预算，一律不认。
  const policy = run.policy;
  if (!policy || typeof policy !== 'object' || Array.isArray(policy)) throw bad('策略不认识');
  const chosen = policy as Record<string, unknown>;
  const policyId = String(chosen.id);
  if (!(POLICY_IDS as readonly string[]).includes(policyId)) throw bad('策略不认识');
  const preset = PRESETS[policyId as AutopilotPolicyId];
  if (chosen.minutes !== preset.minutes || chosen.attempts !== preset.attempts || chosen.nodes !== preset.nodes) {
    throw bad(`${policyId} 预设的数值被改过（应为 ${preset.minutes} 分钟 / ${preset.attempts} 次尝试 / ${preset.nodes} 个节点）`);
  }
  return preset;
}

export function validateBudgetCounters(run: Record<string, unknown>, bad: InvalidRun): void {
  // 预算核算用的数字。
  if (!isNumber(run.elapsedSeconds)) throw bad('运行时长无效');
  if (!isNumber(run.sleeps)) throw bad('休眠时长无效');
  if (!isCount(run.attemptCount)) throw bad('尝试次数无效');
  if (!isCount(run.nodeCount)) throw bad('节点数无效');
  if (run.usage !== undefined) {
    const usage = run.usage;
    if (!usage || typeof usage !== 'object' || Array.isArray(usage)) throw bad('用量记录无效');
    const spent = usage as Record<string, unknown>;
    if (!isNumber(spent.read) || !isNumber(spent.cached) || !isNumber(spent.out)) throw bad('用量记录无效');
  }
  if (run.usageLimit !== undefined && !(isNumber(run.usageLimit) && run.usageLimit > 0)) throw bad('用量上限无效');
}

// 预算核算：时长按累计秒数（已扣休眠），尝试、节点按次数，用量按任务记录里已知的数字。
// 外部 AI 尝试的总数：写手的每一轮 + 每一次负责人诊断。预设里的"4/10/16 次"是这台执行能调用 AI 的总次数，
// 诊断同样花额度和时间，所以必须一起算（docs/tasks/TASK-010.md 评审第 2 条）。写手序号仍单独存在 attemptCount 里。
export function aiAttempts(run: AutopilotRun): number {
  return run.attemptCount + (run.diagnoses?.length ?? 0) + (run.flow?.reviews.length ?? 0) + (run.splitExecution?.calls ?? 0);
}
export function budgetUsed(run: AutopilotRun): { minutes: number; attempts: number; nodes: number; usage: number } {
  const usage = run.usage ? run.usage.read + run.usage.cached + run.usage.out : 0;
  return { minutes: run.elapsedSeconds / 60, attempts: aiAttempts(run), nodes: run.nodeCount+(run.splitExecution?.children.length??0), usage };
}

// 哪一项预算先到就返回哪一项；都没到返回 null。判定用 >=：到了上限就不许再动外部工作。
export function exceededBudget(run: AutopilotRun): BudgetLimit | null {
  const used = budgetUsed(run);
  if (used.minutes >= run.policy.minutes) return 'minutes';
  if (used.attempts >= run.policy.attempts) return 'attempts';
  if (used.nodes >= run.policy.nodes) return 'nodes';
  if (run.usageLimit !== undefined && used.usage >= run.usageLimit) return 'usage';
  return null;
}

// 动手前最后一道预算复核：只看时长和已知用量。
// 尝试数、节点数是这一步刚记上去的，不能拿"刚记的数"把这一次动手卡住（那会把最后一次机会白白吃掉）。
export function dispatchBudget(run: AutopilotRun): BudgetLimit | null {
  const used = budgetUsed(run);
  if (used.minutes >= run.policy.minutes) return 'minutes';
  if (run.usageLimit !== undefined && used.usage >= run.usageLimit) return 'usage';
  return null;
}

// 这台执行还能不能再试一次：先看预算，再看这个节点上的 retry 次数。
export function canRetry(run: AutopilotRun, node: string): boolean {
  const target = run.nodes.find(item => item.id === node);
  if (!target) return false;
  if (target.retries >= MAX_RETRIES_PER_NODE) return false;
  return exceededBudget(run) === null;
}

// 这个节点还能不能补做（continue）：同样先看预算，再看节点上的 continues 次数。
export function canContinue(run: AutopilotRun, node: string): boolean {
  const target = run.nodes.find(item => item.id === node);
  if (!target) return false;
  if (target.continues >= MAX_CONTINUES_PER_NODE) return false;
  return exceededBudget(run) === null;
}

// 旧登记没有 diagnoses 字段：统一从这里读，调用方不用到处写 ?? []。
export const diagnosesOf = (run: AutopilotRun): AutopilotDiagnosis[] => run.diagnoses ?? [];

// 这个节点还能请几次诊断。到了就转 needs_owner，不许 AI 反复来回。
export function diagnosesLeft(run: AutopilotRun, node: string): number {
  const used = diagnosesOf(run).filter(item => item.node === node).length;
  return Math.max(0, MAX_DIAGNOSES_PER_NODE - used);
}
