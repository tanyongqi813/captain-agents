# Execution Capsule — TASK-046 / attempt-09
- handoff_contract: `1`
- capsule_schema: `2`
- dispatch_state: `CLOSED`
- planning_source: `docs/tasks/TASK-046.md`
- task_id: `TASK-046`
- attempt: `09`
- revision_reason: `changes_requested`
- priority: `P1`
- difficulty: `High`
- required_planning_lookup: `none`
## 本轮唯一目标
修F-11：正常汇合必须先冻结当前子制品并发起新的独立审查，再验收与终态事务；旧父accept不能替代。
## 本轮验收切片
- 当前子任务全部 PASSED/CLOSED/通过 Review，父实际独立 accept、项目验收通过且登记 worker 终结，才关闭父 Task。
- 汇合冻结子制品摘要，使用原规划事务，冷竞争只关闭一次；变化、坏证据及提前通过拒绝。子任务调度门保持关闭。
## 已确认事实（禁止重新推导）
- 06 已发布关闭父源与 DRAFT 子制品；正常 ended 目前只收尾项目 claim。
- 用户要求剩余功能实际实施后统一复审，不逐片请求许可。
## Active findings
- F-11: 父旧accept未绑定子版本清单，不能作独立汇合证据。
## 源码锚点（最多 5 个）
1. `src/core/split-join.ts` — 正常父汇合与事务。
2. `src/core/task-plan.ts` — splitRelations 终态契约消费。
3. `src/core/autopilot-engine.ts` — 正常 ended 消费。
4. `test/lead-runtime.test.ts` — 真实父运行及冷恢复。
## 修改白名单
- `src/core/split-join.ts`
- `src/core/autopilot-engine.ts`
- `test/lead-runtime.test.ts`
- `src/core/autopilot.ts`
- `src/core/autopilot-flow.ts`
- max_modified_files: `5`
## 明确非目标
- 本合同不开放子任务派发，不代答 F03，不启真实模型或网络，不自动提交部署。
## 定向验证（最多 5 条）
1. `node --test --test-name-pattern="独立子任务汇合" test/lead-runtime.test.ts`
2. `node --test --test-name-pattern="父子关系派发入口" test/task-plan.test.ts`
3. `npm run typecheck`
4. `git diff --check`
## 禁止验证
- 不调用真实模型，不重跑无关旧 session/编译矩阵。
## 已知基线失败
- none confirmed
## 单次执行预算
- budget_mode: `prompt_soft`
- soft_timebox_minutes: `25`
- soft_call_limit: `30`
- runner_limit_reference: `none`
- max_correction_rounds: `1`
- on_budget_stop: `return partial + checkpoint; do not claim completed or blocked`
## 停止条件
- 同文件新增并发或不明改动、一次纠偏后失败保存事实，不扩大真实权限。
## 精简 Implementation Report（固定格式）
- outcome: completed / partial / blocked
- handoff: none / checkpoint
- stop_reason: none / soft_budget
- changed_files: 实际路径
- completed_scope: 实际正常消费者
- remaining_gaps: 真正未完范围
- verification: latest_code_covered
- active_findings: 实际结论
- workspace_branch: 绝对路径及分支
- anchors_touched: 实际符号
- scope_or_baseline_notes: 不宣称全部功能通过
