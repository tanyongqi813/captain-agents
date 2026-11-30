# Execution Capsule — TASK-026 / attempt-07
- handoff_contract: `1`
- capsule_schema: `2`
- dispatch_state: `CLOSED`
- planning_source: `docs/tasks/TASK-026.md`
- task_id: `TASK-026`
- attempt: `07`
- revision_reason: `initial`
- priority: `P1`
- difficulty: `High`
- required_planning_lookup: `none`
## 本轮唯一目标
保存离线执行终态的真实jobs/report引用、usage和补丁证据，不把done/failed一律覆盖stopped。
## 本轮验收切片
- 仅对经06归属核对且queued/running的任务stop；已done/failed不改其登记/报告。
- owner前把核准jobs、真实终态outcome、usage及实际capture补丁保存到原attempt，不能因清action丢失；补丁不可核时blocked保留job/usage、不建候选。
- 实际自有Node成功/非零失败/禁止改动capture拒绝三分支，报告字节保留、重复step不重复usage/start，源/预算与归属闸不放宽。
## 已确认事实（禁止重新推导）
- 06 F01已修，七项通过；本批复用核准目标，不做新领取/退款或真实审查。
- 现end对所有核准job调用stop，会丢失自然终态；attempt证据尚未完整保存。
## Active findings
- none
## 源码锚点（最多 5 个）
1. `src/core/autopilot-engine.ts` — end/recordUsage/usageOfJobs。
2. `test/task-plan.test.ts` — 离线周期执行自有Node。
3. `src/core/autopilot-worktree.ts` — capture；只读。
## 修改白名单
- `src/core/autopilot-engine.ts`
- `test/task-plan.test.ts`
- max_modified_files: `2`
## 明确非目标
- 不授权结算/退款/新队列领取/正常审查续跑或供应商。
## 定向验证（最多 5 条）
1. `node --test --test-name-pattern="离线周期终态|离线周期执行：foreign-stop" test/task-plan.test.ts`
2. `npm run typecheck`
3. `git diff --check`
## 禁止验证
- 不旧矩阵/全量/UI/build/真实模型网络。
## 已知基线失败
- none；现自然终态和attempt证据尚未接齐。
## 单次执行预算
- budget_mode: `prompt_soft`
- soft_timebox_minutes: `15`
- soft_call_limit: `12`
- runner_limit_reference: `none`
- max_correction_rounds: `1`
- on_budget_stop: `return partial + checkpoint; do not claim completed or blocked`
## 停止条件
- 白名单外/一次纠偏仍失败停止。
## 精简 Implementation Report（固定格式）
- outcome: completed / partial / blocked
- handoff: checkpoint
- stop_reason: none / scope_conflict
- workspace_branch: 当前路径/分支
- changed_files: 实际白名单
- completed_scope: 最终通知汇总与消费
- remaining_gaps: 其他失败分类/通知/正式依赖
- anchors_touched: 通知出箱/实际flow整合
- verification: latest_code_covered: yes/no
- active_findings: none
- scope_or_baseline_notes: 不真实联网
