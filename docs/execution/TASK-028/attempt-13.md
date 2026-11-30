# Execution Capsule — TASK-028 / attempt-13
- handoff_contract: `1`
- capsule_schema: `2`
- dispatch_state: `CLOSED`
- planning_source: `docs/tasks/TASK-028.md`
- task_id: `TASK-028`
- attempt: `13`
- revision_reason: `changes_requested`
- priority: `P1`
- difficulty: `High`
- required_planning_lookup: `none`
## 本轮唯一目标
现有stepFlowReview显式离线correct实际消费绑定发布事务与run保存，不停留独立导出函数。
## 本轮验收切片
- 公共入口仍动作锁；提取明确锁内消费者供已持锁flow调用，不嵌套同锁。
- FlowDeps显式offline_fixture才走correct消费，固定owner不自动下一worker；默认生产03门不变，accept等仍原流程。
- 发布完成未存run时，既有review jobs可沿精确收据恢复；发新审查前仍核对origin，不重新派模型。
- 实际假写手/审查证明显式correct、默认拒绝、accept兼容和流内接回窗口，任务数/决定幂等。
## 已确认事实（禁止重新推导）
- 07–12单消费者/启动/归属已过；flow顶部assertLeadOrigin会先于重放拒绝，必须有界调整。
- 终态不复活，F03未获真人选择不生产启用。
## Active findings
- `F-02`: 现有review流未调用已验证事务消费者。
## 源码锚点（最多 5 个）
1. `src/core/autopilot-flow.ts` — FlowDeps/stepFlowReview。
2. `src/core/lead-runtime.ts` — consumeOfflineLeadCorrection/makeLeadDecision。
3. `test/lead-runtime.test.ts` — world/next/finish。
## 修改白名单
- `src/core/autopilot-flow.ts`
- `src/core/lead-runtime.ts`
- `test/lead-runtime.test.ts`
- max_modified_files: `3`
## 明确非目标
- 不改engine/模板、不真实CLI、不生产启用或F03/Git；不重做旧争领/终态矩阵。
## 定向验证（最多 5 条）
1. `node --test --test-timeout=30000 --test-name-pattern="复审流事务接线" test/lead-runtime.test.ts`
2. `npm run typecheck`
3. `git diff --check`
## 禁止验证
- 不04–12旧矩阵/全量/UI/build/真实认证网络模型。
## 已知基线失败
- 旧correct组合期待生产自动发布，与03门不符，不运行/不改断言。
## 单次执行预算
- budget_mode: `prompt_soft`
- soft_timebox_minutes: `20`
- soft_call_limit: `18`
- runner_limit_reference: `none`
- max_correction_rounds: `1`
- on_budget_stop: `return partial + checkpoint; do not claim completed or blocked`
## 停止条件
- 白名单外或需生产授权即partial；一次纠偏仍失败停。
## 精简 Implementation Report（固定格式）
- outcome: completed / partial / blocked
- handoff: checkpoint
- stop_reason: none / soft_budget / scope_conflict
- workspace_branch: 当前路径/分支
- changed_files: 三白名单
- completed_scope: flow真实消费
- remaining_gaps: 正式启用/F03
- anchors_touched: 锁内消费/flow
- verification: latest_code_covered: yes/no
- active_findings: F02范围
- scope_or_baseline_notes: 不标整Task通过
