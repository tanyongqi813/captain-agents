# Execution Capsule — TASK-028 / attempt-06
- handoff_contract: `1`
- capsule_schema: `2`
- dispatch_state: `CLOSED`
- planning_source: `docs/tasks/TASK-028.md`
- task_id: `TASK-028`
- attempt: `06`
- revision_reason: `changes_requested`
- priority: `P1`
- difficulty: `High`
- required_planning_lookup: `none`
## 本轮唯一目标
用已有真实离线运行夹具定位发布完成、run未保存的实际消费者断点，明确F02修复起点；不把存储重放当运行恢复。
## 本轮验收切片
- 创建临时真实run及假写手/审查任务，显式离线发布后保留旧run，调用实际makeLeadDecision验证拒绝点。
- 证明未保存决定、不产生第三任务、不更改Git基准；诊断通过不代表恢复或租约完成。
## 已确认事实（禁止重新推导）
- 05顶层publish冷重放已通过；makeLeadDecision先assertLeadOrigin，stepFlowReview稍后才保存decision。
- 生产03门保持；本批只增加定点诊断测试，原dirty测试不覆盖。
## Active findings
- `F-02`: 发布收据、run归属、唯一领取与启动登记尚未接通。
## 源码锚点（最多 5 个）
1. `test/lead-runtime.test.ts` — world/next临时真实假选手。
2. `src/core/lead-runtime.ts` — makeLeadDecision/assertLeadOrigin。
3. `src/core/lead-capsule.ts` — publishLeadCorrection显式离线入口。
## 修改白名单
- `test/lead-runtime.test.ts`
- max_modified_files: `1`
## 明确非目标
- 不生产修复、不修改engine/flow或模板，不重做05事务用例，不启真实通道。
## 定向验证（最多 5 条）
1. `node --test --test-timeout=30000 --test-name-pattern="发布后未保存运行" test/lead-runtime.test.ts`
2. `git diff --check`
## 禁止验证
- 不全量/types/build/UI/真实模型，不重跑已过矩阵。
## 已知基线失败
- 原correct组合未适配生产拒绝门，不运行不改写。
## 单次执行预算
- budget_mode: `prompt_soft`
- soft_timebox_minutes: `15`
- soft_call_limit: `12`
- runner_limit_reference: `none`
- max_correction_rounds: `1`
- on_budget_stop: `return partial + checkpoint; do not claim completed or blocked`
## 停止条件
- 需要生产修改另建原子合同，测试无法隔离则partial，不放宽隔离。
## 精简 Implementation Report（固定格式）
- outcome: completed / partial / blocked
- handoff: checkpoint
- stop_reason: none / soft_budget / scope_conflict
- workspace_branch: 当前绝对路径/分支
- changed_files: 白名单
- completed_scope: 实际消费者断点诊断
- remaining_gaps: F02实际修复与F03
- anchors_touched: world/makeLeadDecision
- verification: latest_code_covered: yes/no
- active_findings: F02 unresolved
- scope_or_baseline_notes: 不是运行恢复通过
