// 无人看守的确定性推进器（docs/tasks/TASK-009.md、docs/tasks/TASK-010.md）。它是隔离外的后台进程（autopilot-entry.ts），
// 每走一步都是同一个形状：在锁里核对状态与动作令牌 → 记下"要做什么"（意图）→ 再动手做外部工作 → 回来落盘结果。
// 这样任一步崩掉，下一次启动都能从登记文件判断：工作还没开始（安全补一次）、已经在跑（接着等）、已经做完（认领结果）。
//
// 三条不能破的线：
// 1. 同一台执行任何时刻只有一个推进器（launchAutopilotEngine 和 runAutopilot 都先看有没有活着的 pid，登记改写在锁里）。
// 2. 外部动作只从 TASK-006 的权威校验入口发起（planDispatch → readyTask），界面来的内容一律不认。
// 3. 失败之后走只读负责人诊断（TASK-010）：诊断也按同一套令牌认领，超时/崩溃/输出不合法/额度拒绝一律有界结束为
//    needs_owner 并留下结构化原因码，不反复调用 AI，也不让 AI 的命令、路径、选手、权限落地。

export type { AutopilotDeps, DiagnosisIntent, DiagnosisRefusal, DiagnosisResult, DiagnosisSettled, StartIntent } from './autopilot-engine-types.ts';
export { startByDispatch } from './autopilot-engine-services.ts';
export { findInJobs, roundUsage } from './autopilot-engine-evidence.ts';
export { diagnosisChoice } from './autopilot-engine-diagnose.ts';
export { stepAutopilot } from './autopilot-engine-step.ts';
export {
  engineAlive, engineRecoveryWaitUntil, launchAutopilotEngine, reconcileAutopilot,
  resumeAutopilot, runAutopilot, startAutopilot, stopAutopilot,
} from './autopilot-engine-process.ts';
