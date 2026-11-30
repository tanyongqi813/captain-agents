# Execution Capsule — TASK-028 / attempt-15
- handoff_contract: `1`
- capsule_schema: `2`
- dispatch_state: `CLOSED`
- planning_source: `docs/tasks/TASK-028.md`
- task_id: `TASK-028`
- attempt: `15`
- revision_reason: `changes_requested`
- priority: `P1`
- difficulty: `High`
- required_planning_lookup: `none`
## 本轮唯一目标
后继B提交后历史A请求可返回原结果且不回滚当前制品。
## 本轮验收切片
- 在替换当前已提交journal前持锁归档其有界完整收据；同id内容冲突拒绝。已有replay消费者实际读历史结果，不另建无人消费目录。
- 历史只读返回，不重写A制品/当前marker，不是新启动许可；当前收据仍核对当前字节，pending其他事务拒绝。
- 历史目录最多64收据、总32MiB、每份沿用9MiB界限；到限拒绝新替换，不删除历史或静默淘汰，属于保守资源上限而非自动保留策略。
- 实际顶层publish A→B→A原结果/当前03保持；新增归档落盘边界冷进程恢复、历史篡改/路径/容量拒绝。
## 已确认事实（禁止重新推导）
- 05只支持当前收据；lead-capsule已调用replayPlanningFiles，无需新公开历史查询权限。
- F03未选，不生产启用/提交Git；旧矩阵不重跑。
## Active findings
- `F-01`: 完整AC2历史结果重放未支持。
## 源码锚点（最多 5 个）
1. `src/core/planning-transaction.ts` — commit/replay/validate/safePath。
2. `test/planning-transaction.test.ts` — publicationFixture。
3. `src/core/lead-capsule.ts` — replayLeadCorrection（只读消费者）。
## 修改白名单
- `src/core/planning-transaction.ts`
- `test/planning-transaction.test.ts`
- max_modified_files: `2`
## 明确非目标
- 不无限历史/自动清理，不改lease/启动资格/真实入口，不改旧模板。
## 定向验证（最多 5 条）
1. `node --test --test-timeout=20000 --test-name-pattern="history" test/planning-transaction.test.ts`
2. `npm run typecheck`
3. `git diff --check`
## 禁止验证
- 不旧七边界/05–14旧矩阵/全量/UI/build/真实模型。
## 已知基线失败
- A被B替换后此前只能安全拒绝，非历史通过。
## 单次执行预算
- budget_mode: `prompt_soft`
- soft_timebox_minutes: `20`
- soft_call_limit: `18`
- runner_limit_reference: `none`
- max_correction_rounds: `1`
- on_budget_stop: `return partial + checkpoint; do not claim completed or blocked`
## 停止条件
- 新保留/权限决策或白名单外即partial；一次纠偏仍失败停。
## 精简 Implementation Report（固定格式）
- outcome: completed / partial / blocked
- handoff: checkpoint
- stop_reason: none / soft_budget / scope_conflict
- workspace_branch: 当前路径/分支
- changed_files: 两白名单
- completed_scope: 有界历史消费
- remaining_gaps: 正式基准/启用
- anchors_touched: archive/replay
- verification: latest_code_covered: yes/no
- active_findings: F01历史范围
- scope_or_baseline_notes: 历史结果非新启动许可
