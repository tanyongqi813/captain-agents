# Execution Capsule — TASK-026 / attempt-09
- handoff_contract: `1`
- capsule_schema: `2`
- dispatch_state: `CLOSED`
- planning_source: `docs/tasks/TASK-026.md`
- task_id: `TASK-026`
- attempt: `09`
- revision_reason: `initial`
- priority: `P1`
- difficulty: `High`
- required_planning_lookup: `none`
## 本轮唯一目标
将显式离线执行的真实终态绑定回原周期，保存一次审计并保持halt，不解除自动领取。
## 本轮验收切片
- 锁内权威读原run/预留/执行token，核项目repo/角色/源/needs_owner与ownerEvent、唯一attempt及己方终态job/用量/补丁指纹；证据缺失、损坏、running、错归属拒绝且账本不变。
- engine结束后尝试最终化；保存run后账本前中断可由显式离线冷step补齐，同证据只读幂等，证据变化拒绝覆盖。
- 记录halted=true；原预扣不变，无退款/重派/真实费用推断，既有全局保守串行不解除。默认无显式依赖的ended读取不写周期。
## 已确认事实（禁止重新推导）
- 06–08已过隔离/终态证据/合作取消；end在run锁内保存attempt，再移交owner，周期尚无终态字段。仅登记终态不是任意OS子孙退出证明。
## Active findings
- none
## 源码锚点（最多 5 个）
1. `src/core/offline-queue.ts` — OfflineReservation/checked/offlineQueuePermit：保存终态审计。
2. `src/core/autopilot-engine.ts` — stepAutopilot/stepOfflineQueue::end：消费并冷补齐。
3. `test/task-plan.test.ts` — 离线周期终态/执行/取消：真实Node终态及负例。
## 修改白名单
- `src/core/offline-queue.ts`
- `src/core/autopilot-engine.ts`
- `test/task-plan.test.ts`
- max_modified_files: `3`
## 明确非目标
- 不开放真实队列、撤销/公平并行、预留释放、子任务领取，不添加新权限/供应商调用，不修改旧通过切片语义。
## 定向验证（最多 5 条）
1. `node --test --test-name-pattern="离线周期(终态|取消|执行)" test/task-plan.test.ts`
2. `npm run typecheck`
3. `git diff --check`
## 禁止验证
- 不全量/UI/build/真实模型网络；代码未变不重复通过命令。
## 已知基线失败
- none confirmed
## 单次执行预算
- budget_mode: `prompt_soft`
- soft_timebox_minutes: `20`
- soft_call_limit: `18`
- runner_limit_reference: `none`
- max_correction_rounds: `1`
- on_budget_stop: `return partial + checkpoint; do not claim completed or blocked`
## 停止条件
- 来源不清/并发变化，白名单外，或一次纠偏后仍失败即保存真实检查点。
## 精简 Implementation Report（固定格式）
- outcome: completed / partial / blocked
- handoff: none / checkpoint
- stop_reason: none / soft_budget / scope_conflict
- workspace_branch: 当前绝对路径与分支
- changed_files: 实际白名单
- completed_scope: 实际审计与冷恢复范围
- remaining_gaps: 完整任务剩余
- anchors_touched: 实际符号
- verification: 命令与PASS/FAIL；latest_code_covered: yes/no
- active_findings: 实际finding
- scope_or_baseline_notes: 真实边界
