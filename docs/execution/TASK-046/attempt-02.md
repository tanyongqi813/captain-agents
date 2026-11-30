# Execution Capsule — TASK-046 / attempt-02
- handoff_contract: `1`
- capsule_schema: `2`
- dispatch_state: `CLOSED`
- planning_source: `docs/tasks/TASK-046.md`
- task_id: `TASK-046`
- attempt: `02`
- revision_reason: `checkpoint_resume`
- priority: `P1`
- difficulty: `High`
- required_planning_lookup: `none`
## 本轮唯一目标
父子关系嵌入文档提案，由assembleHandoff读取并给出待汇合资格。
## 本轮验收切片
- 父Spec头split_relation单行有界JSON schema1，含父Task/源attempt/源Capsule指纹/children(node,taskId,dependsOn)/join independent-review；子Spec头parent_task/parent_capsule反向绑定。只追加提案不落盘，父指针不动。
- assemble验证父源存在/指纹/唯一子ID/节点、反向引用/真实依赖/有向环/跨父归属；损坏关系error且阻止机器派发。无关系旧报告格式不变。
- 合法组输出waiting_children或awaiting_review；子全部通过也不改父状态、不绕过独立汇合复审。源胶囊在此阶段冻结，修改源必须重新规划关系。
- 编译输出父Spec及关系，组合测试经真实assemble消费者，不做孤立未调用helper。
## 已确认事实（禁止重新推导）
- 01只有内存parent关系，尚无持久文档消费者；旧activateFlowSplit只是run内部节点，不等价独立Task。
- 本批不接旧readTaskPlan界面展示/调度或磁盘发布；后续事务8制品限制保持，正式依赖未过。
## Active findings
- none
## 源码锚点（最多 5 个）
1. `src/core/task-plan.ts` — assembleHandoff/HandoffReport。
2. `src/core/lead-capsule.ts` — compileLeadChildTasks。
3. `test/lead-capsule.test.ts` — 独立子任务夹具。
## 修改白名单
- `src/core/task-plan.ts`
- `src/core/lead-capsule.ts`
- `test/lead-capsule.test.ts`
- max_modified_files: `3`
## 明确非目标
- 不发布/领取/汇合通过，不改变任务终态或真实授权；旧单节点不迁移。
## 定向验证（最多 5 条）
1. `node --test --test-name-pattern="父子关系消费|独立子任务|correct 整份" test/lead-capsule.test.ts`
2. `npm run typecheck`
3. `git diff --check`
## 禁止验证
- 不重跑045/028矩阵、全量/UI/build或真实认证模型。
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
- 白名单外/共享格式冲突或一次纠偏仍失败停止。
## 精简 Implementation Report（固定格式）
- outcome: completed / partial / blocked
- handoff: checkpoint
- stop_reason: none / scope_conflict
- workspace_branch: 当前路径/分支
- changed_files: 实际白名单
- completed_scope: 文档关系与assemble消费
- remaining_gaps: 发布/预算/调度/真实基准
- anchors_touched: assembleHandoff/compileLeadChildTasks
- verification: latest_code_covered: yes/no
- active_findings: 实际发现
- scope_or_baseline_notes: 子通过仅待复审
