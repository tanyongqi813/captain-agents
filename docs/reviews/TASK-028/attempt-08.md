# Review Record — TASK-028 / attempt-08
- handoff_contract: `1`
- task_id: `TASK-028`
- attempt: `08`
- capsule: `docs/execution/TASK-028/attempt-08.md`
- reviewed_at: `2026-10-30`
- verdict: `CHANGES_REQUESTED`
- reviewer_role: `lead-ai`
## 审查范围
- implementation_report: docs/implementation/TASK-028-attempt-08.md
- diff_scope: 四文件实际启动预留/消费/恢复/替身测试，原dirty保持。
- acceptance_slice: 显式离线唯一启动及认领，不是生产续跑。
## 验证证据
- 正向真实假进程+两个冷Node认领 → PASS，1/1，3.369秒；四工程types/diff → PASS。
- 复审新增任务PASSED后拒绝启动 → FAIL，1/1，2.823秒，实际到达禁止start替身；未放行真实程序。
- 初types字段错误一次纠偏已用，复审不继续改生产。
## Findings
- `F-04` — `active`; severity: `blocking`; anchor: src/core/autopilot-engine.ts::startPlanningAction; 仅匹配制品指纹/current_attempt，没有要求当前Spec/List仍IN_PROGRESS；任务已通过仍触及start。须核对任务身份、活动资格与一致性，并保持starting不明不得重派。
## 架构与范围结论
- alignment: 先落starting再外部动作、实际job归属核对方向正确，但活动资格缺失阻断验收。
- scope: 四文件例外事先声明，无真实生产入口。
- preserved_behavior: 07默认owner/03普通publish拒绝、旧dirty保持。
- task_rollup: IN_PROGRESS/P1/High，不解锁045或发布。
## 优先级复核
- 已复核，无调整；下一轮先修F-04。
## 下一状态
- task_status: `READY_FOR_CORRECTION`
- next_action: `correction`
- next_capsule: `docs/execution/TASK-028/attempt-09.md`
- active_findings_for_next_attempt: `F-04`
