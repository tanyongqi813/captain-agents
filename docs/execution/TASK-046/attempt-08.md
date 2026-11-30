# Execution Capsule — TASK-046 / attempt-08
- handoff_contract: `1`
- capsule_schema: `2`
- dispatch_state: `CLOSED`
- planning_source: `docs/tasks/TASK-046.md`
- task_id: `TASK-046`
- attempt: `08`
- revision_reason: `changes_requested`
- priority: `P1`
- difficulty: `High`
- required_planning_lookup: `none`
## 本轮唯一目标
只修F-10：原事务增加有界只读guard，汇合所有子证据不再占写目标，验证8子组与变化拒绝。
## 本轮验收切片
- 当前子任务全部 PASSED/CLOSED/通过 Review，父实际独立 accept、项目验收通过且登记 worker 终结，才关闭父 Task。
- 汇合冻结子制品摘要，使用原规划事务，冷竞争只关闭一次；变化、坏证据及提前通过拒绝。子任务调度门保持关闭。
## 已确认事实（禁止重新推导）
- 06 已发布关闭父源与 DRAFT 子制品；正常 ended 目前只收尾项目 claim。
- 用户要求剩余功能实际实施后统一复审，不逐片请求许可。
## Active findings
- F-10: 合法8子组汇合超20写限制。
## 源码锚点（最多 5 个）
1. `src/core/split-join.ts` — 正常父汇合与事务。
2. `src/core/planning-transaction.ts` — 只读guard边界与冷恢复。
3. `test/planning-transaction.test.ts` — 原事务guard验证。
4. `test/lead-runtime.test.ts` — 真实父运行及冷恢复。
## 修改白名单
- `src/core/split-join.ts`
- `src/core/planning-transaction.ts`
- `test/planning-transaction.test.ts`
- `test/lead-runtime.test.ts`
- max_modified_files: `4`
## 明确非目标
- 本合同不开放子任务派发，不代答 F03，不启真实模型或网络，不自动提交部署。
## 定向验证（最多 5 条）
1. `node --test --test-name-pattern="独立子任务汇合" test/lead-runtime.test.ts`
2. `node --test --test-name-pattern="多证据guard" test/planning-transaction.test.ts`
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
