import { findProject } from './project.ts';
import { readSettings } from './settings.ts';
import { selection } from './workers.ts';
import { readyTask } from './plan-dispatch.ts';
import { contractMetadata, capsuleFingerprint, sourceAnchors } from './task-plan.ts';
import { assertLeadRuntime, currentLeadCapsule, leadContinueMarker, makeLeadRuntime, trustedLead } from './lead-runtime.ts';
import { assertCapsuleInStart } from './dispatch.ts';
import { validateRun } from './autopilot-validate.ts';
import { makeAutopilotStore } from './autopilot-store.ts';
import type { AutopilotRun } from './autopilot-types.ts';

// 无人看守（有界自治）的执行登记。设计见 docs/decisions/ADR-001-bounded-autonomy.md 与 docs/tasks/TASK-009.md。
// 全局状态单独落盘在 ~/.xagents/autopilots/<编号>/run.json，不塞进 Job 或 Batch：
// 一件活的记录是"这一次派活"，一台无人看守的记录是"整台执行走到哪了"，两者的寿命和更新频率都不一样。
//
// 这里只管登记与判定，不启动任何外部工作（推进器在 autopilot-engine.ts）。三条硬规矩：
// 1. 所有"读 → 改 → 写"都在这一台执行自己的锁里做（withLock + 先写临时文件再改名）。
// 2. 每次外部动作先领一个动作令牌（action.token）并落盘，再动手；改状态时要带着当前令牌回来，对不上就拒绝。
// 3. 任何预算（时长、尝试、节点、已知用量）用完只能转 needs_owner 或收尾，不许继续调外部动作。


export { stateNames } from './autopilot-state.ts';
export {
  ACTIVE_STATES, AUTOPILOT_STATES, ENDED_STATES, MAX_CONTINUES_PER_NODE, MAX_DEPTH, MAX_DIAGNOSES_PER_NODE,
  MAX_RETRIES_PER_NODE, POLICY_IDS, PRESETS, budgetNames, isActiveState, isEndedState,
} from './autopilot-types.ts';
export type {
  AutopilotAction, AutopilotAttempt, AutopilotDiagnosis, AutopilotFlow, AutopilotNode, AutopilotOutcome,
  AutopilotPolicy, AutopilotPolicyId, AutopilotReview, AutopilotRun, AutopilotSplit, AutopilotStartOptions,
  AutopilotState, BudgetLimit, OfflineQueueBinding, SplitJoinProof,
} from './autopilot-types.ts';
export { actionLockDir, autopilotDir, autopilotsDir, registryLockDir, runFile } from './autopilot-paths.ts';
export { aiAttempts, budgetUsed, canContinue, canRetry, diagnosesLeft, diagnosesOf, dispatchBudget, exceededBudget } from './autopilot-budget.ts';
export { advance, newToken, ownerReason } from './autopilot-transition.ts';
export type { AutopilotEvent } from './autopilot-transition.ts';

export function parseRun(value: unknown, id: string): AutopilotRun {
  return assertRun(value, id);
}

export function assertRun(value: unknown, id: string, prefix = `无人看守 ${id} 的登记文件不对`): AutopilotRun {
  return validateRun(value, id, prefix, {
    selection, contractMetadata, capsuleFingerprint, sourceAnchors, assertLeadRuntime, currentLeadCapsule, leadContinueMarker,
  });
}

// 现有的规划和负责人模块也使用公开入口，在这里接好双方共用的能力。
export const { createAutopilot, guardAutopilotJob, listAutopilots, readAutopilot, transition, updateAutopilot } = makeAutopilotStore({
  parseRun, assertRun, findProject, readSettings, selection, readyTask, assertCapsuleInStart, makeLeadRuntime, trustedLead,
});
