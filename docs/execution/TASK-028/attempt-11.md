# Execution Capsule — TASK-028 / attempt-11
- handoff_contract: `1`
- capsule_schema: `2`
- dispatch_state: `CLOSED`
- planning_source: `docs/tasks/TASK-028.md`
- task_id: `TASK-028`
- attempt: `11`
- revision_reason: `changes_requested`
- priority: `P1`
- difficulty: `High`
- required_planning_lookup: `none`
## 本轮唯一目标
两个真实临时run并发争同一修正规划时，最多一个取得下一action资格；停止后不得启动。
## 本轮验收切片
- 同项目/任务/原胶囊创建两个有效run，各自实际假写手/审查完毕，独立冷Node并发消费同一规划。
- 唯一发布02/唯一决定/唯一prepared，另一run不认领他人收据；停止赢家再步进不得触及start，总任务不增加。
## 已确认事实（禁止重新推导）
- 07–10单运行消费/启动/终态已过，本批只补完整AC4跨run归属整合证据，不加新门。
- 普通生产入口仍拒绝，F03等待首次基准选择答复，不重复问。
## Active findings
- `F-02`: 多有效run争同一规划的实际整合证据缺失。
## 源码锚点（最多 5 个）
1. `test/lead-runtime.test.ts` — world/next/consume离线夹具。
2. `src/core/lead-runtime.ts` — consumeOfflineLeadCorrection（只读）。
3. `src/core/planning-transaction.ts` — commit/replay（只读）。
## 修改白名单
- `test/lead-runtime.test.ts`
- max_modified_files: `1`
## 明确非目标
- 不生产修改、不新lease模块、不真实启用、不重新验证单run矩阵或Git基准。
## 定向验证（最多 5 条）
1. `node --test --test-timeout=30000 --test-name-pattern="两个运行争同一规划" test/lead-runtime.test.ts`
2. `git diff --check`
## 禁止验证
- 不types/旧矩阵/全量/UI/build/真实调用。
## 已知基线失败
- none confirmed；新用例发现生产finding则保存，不改白名单外。
## 单次执行预算
- budget_mode: `prompt_soft`
- soft_timebox_minutes: `20`
- soft_call_limit: `12`
- runner_limit_reference: `none`
- max_correction_rounds: `1`
- on_budget_stop: `return partial + checkpoint; do not claim completed or blocked`
## 停止条件
- 新生产缺陷另建合同，不越界改生产。
## 精简 Implementation Report（固定格式）
- outcome: completed / partial / blocked
- handoff: checkpoint
- stop_reason: none / soft_budget / scope_conflict
- workspace_branch: 当前路径/分支
- changed_files: 单测试
- completed_scope: 跨run整合证据
- remaining_gaps: 生产/F03
- anchors_touched: 并发消费
- verification: latest_code_covered: yes/no
- active_findings: F02范围
- scope_or_baseline_notes: 不标整Task通过
