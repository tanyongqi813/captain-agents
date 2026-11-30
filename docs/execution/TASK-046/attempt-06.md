# Execution Capsule — TASK-046 / attempt-06
- handoff_contract: `1`
- capsule_schema: `2`
- dispatch_state: `CLOSED`
- planning_source: `docs/tasks/TASK-046.md`
- task_id: `TASK-046`
- attempt: `06`
- revision_reason: `checkpoint_resume`
- priority: `P1`
- difficulty: `High`
- required_planning_lookup: `none`
## 本轮唯一目标
按主人明确批准20制品方案收口离线完整split发布，修复源关闭/Review契约冲突F03。
## 本轮验收切片
- 事务上限20，单目标512KiB/committed总9MiB不变，21写和字节超限落盘前拒绝。
- 父源CAS由CLAIMED关闭为CLOSED，与父Spec/16子Spec+Capsule/List/规划Review共20制品原子恢复；不传同路径guard。
- 保留原模型回包来源before验证、稳定子ID；关系和子反向绑定使用closed after指纹，父IN_PROGRESS/子DRAFT/组继续禁派。
- 顶层先回放，回放从新增源before验证原回包、after核固定关系；重放不重复创建。
- 真实8节点20制品正常assemble/机器入口禁派，关键冷恢复、人工冲突/源CAS/超限零写与旧correct兼容。
## 已确认事实（禁止重新推导）
- 主人本次真人明确答复“批准20制品方案”；只批准该方案，不批准真实执行、子任务领取或额外预算。
- 05最新安全门固定拒绝，初19制品冷恢复不能冒充最新发布证据；05历史保留。
## Active findings
- `F-03`: 父源未关闭与通过Review契约冲突；批准后实施CAS关闭与after关系绑定。
## 源码锚点（最多 5 个）
1. `src/core/planning-transaction.ts` — validate/commit/recover/replay。
2. `src/core/lead-capsule.ts` — publishLeadSplit/splitReceipt/compileLeadChildTasks。
3. `test/planning-transaction.test.ts` — splitFixture/冷子进程。
## 修改白名单
- `src/core/planning-transaction.ts`
- `src/core/lead-capsule.ts`
- `test/planning-transaction.test.ts`
- max_modified_files: `3`
## 明确非目标
- 不真实启用/预算/领取/汇合，不解除045/043依赖，不改旧correct语义，不接026。
## 定向验证（最多 5 条）
1. `node --test --test-timeout=30000 --test-name-pattern="split草稿事务|history top-level" test/planning-transaction.test.ts`
2. `npm run typecheck`
3. `git diff --check`
## 禁止验证
- 不旧028七边界/045/全量/UI/build/真实模型网络。
## 已知基线失败
- 05正常split被共享Review契约安全门拒绝，原正向未通过。
## 单次执行预算
- budget_mode: `prompt_soft`
- soft_timebox_minutes: `20`
- soft_call_limit: `18`
- runner_limit_reference: `none`
- max_correction_rounds: `1`
- on_budget_stop: `return partial + checkpoint; do not claim completed or blocked`
## 停止条件
- 白名单外/一次纠偏仍失败停止并partial。
## 精简 Implementation Report（固定格式）
- outcome: completed / partial / blocked
- handoff: checkpoint
- stop_reason: none / scope_conflict
- workspace_branch: 当前路径/分支
- changed_files: 实际白名单
- completed_scope: 完整草稿发布
- remaining_gaps: 预算/领取/汇合/正式基准
- anchors_touched: 事务与发布
- verification: latest_code_covered: yes/no
- active_findings: 实际发现
- scope_or_baseline_notes: 父Review仅规划切片
