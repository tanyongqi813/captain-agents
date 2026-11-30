# Execution Capsule — TASK-046 / attempt-05
- handoff_contract: `1`
- capsule_schema: `2`
- dispatch_state: `CLOSED`
- planning_source: `docs/tasks/TASK-046.md`
- task_id: `TASK-046`
- attempt: `05`
- revision_reason: `checkpoint_resume`
- priority: `P1`
- difficulty: `High`
- required_planning_lookup: `none`
## 本轮唯一目标
显式离线8子任务完整草稿事务落盘与冷重放，不开放执行。
## 本轮验收切片
- 事务上限19写，单目标512KiB、实际序列化committed journal总9MiB；超限在落盘前拒绝。增加最多1条源Capsule只读guard并参与digest/恢复，旧无guard事务兼容。
- 父Spec关系+16子Spec/Capsule+List+父规划Review19写成组；源Capsuleguard冻结不关闭，子DRAFT/组禁派。普通无offline_fixture在零IO拒绝。
- 请求split域/写集规范顺序绑定且await前冻结，顶层先replay再编译；重放恢复原结果，不因已有关系重复创建。
- 真实8节点/19目标、关键中断子进程冷重放、异内容/人工冲突/guard变化拒绝、字节超限零写。
## 已确认事实（禁止重新推导）
- MAX_SPLIT_NODES8，现有上限8不足19，复用028入口不另造事务。F01/F02在04 resolved；正式依赖/基准不解除。
- guard只验证既有docs/execution源，不多写第20目标；不得保存原始模型日志。
## Active findings
- none
## 源码锚点（最多 5 个）
1. `src/core/planning-transaction.ts` — validate/commit/complete/replay。
2. `src/core/lead-capsule.ts` — compileLeadChildTasks/publicationId。
3. `test/planning-transaction.test.ts` — publicationFixture。
## 修改白名单
- `src/core/planning-transaction.ts`
- `src/core/lead-capsule.ts`
- `test/planning-transaction.test.ts`
- max_modified_files: `3`
## 明确非目标
- 不预算/领取/汇合，不启子任务或真实模型，不改旧correct语义。
## 定向验证（最多 5 条）
1. `node --test --test-timeout=30000 --test-name-pattern="split草稿事务|默认无选项" test/planning-transaction.test.ts`
2. `npm run typecheck`
3. `git diff --check`
## 禁止验证
- 不重跑028七边界/045/全量/UI/build/真实调用。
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
