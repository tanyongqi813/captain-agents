# Review Record — TASK-046 / attempt-17

- task_id: `TASK-046`
- handoff_contract: `1`
- attempt: `17`
- capsule: `docs/execution/TASK-046/attempt-17.md`
- reviewed_at: `2026-11-30`
- verdict: `CHANGES_REQUESTED`
- reviewer_role: `lead-ai`

## 审查范围
- implementation_report: 会话中的实施报告。
- diff_scope: 本轮胶囊锚点及相关记录读写路径。
- acceptance_slice: 一次恢复、历史证据与共享预算。

## 验证证据
- 上轮定向测试及类型检查 → PASS（实施记录）。
- 本轮源码复核 → FAIL（见下）。
- 全量验收 → NOT_RUN。

## Findings
- `F-18` — active; severity: blocking; anchor: `src/core/split-execution.ts::stepSplitExecution`。恢复分支在用量检查和累计之前覆盖旧动作。旧令牌与任务号从 splitOperations 枚举中消失，已知用量也未计入父预算，缺失用量仍会启动。替换动作前持久保留原任务及归属，按既有门槛核对并幂等累计用量，同时校验复用副本仍符合启动基准。

## 架构与范围结论
- 保留已验证的正常路径。任务未达到正式验收条件。

## 优先级复核
- 已复核，无调整。

## 下一状态
- task_status: `READY_FOR_CORRECTION`
- next_action: `correction`
- next_capsule: `docs/execution/TASK-046/attempt-18.md`
- active_findings_for_next_attempt: `F-18`
