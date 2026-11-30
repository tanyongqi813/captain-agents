# Execution Capsule — TASK-026 / attempt-06
- handoff_contract: `1`
- capsule_schema: `2`
- dispatch_state: `CLOSED`
- planning_source: `docs/tasks/TASK-026.md`
- task_id: `TASK-026`
- attempt: `06`
- revision_reason: `changes_requested`
- priority: `P1`
- difficulty: `High`
- required_planning_lookup: `none`
## 本轮唯一目标
修复F-01：离线队列收尾只停止实际归属己方的writer任务，绝不停止find返回未知/别任务。
## 本轮验收切片
- 停止每目标前readJob核同run/当前动作token/writer角色/项目repo/选择/专用worktree；未知/坏/外来不调用stop。
- 不能因坏find丢掉action.jobs里己方任务的收尾；保留证据，固定owner，不推断未启动或重派。
- foreign-stop只止己方；补实际其他job/错token或损坏负例，cold-budget/source继续通过，不放宽断言。
## 已确认事实（禁止重新推导）
- 05两正向PASS2.045秒，但独立foreign-stop 1/1 FAIL1.619秒；types/diff通过不能覆盖安全失败。
- 默认真实路径关闭，负例只记录假stop，未真实停止他任务；一次类型纠偏后按预算停止。
## Active findings
- `F-01`: stepOfflineQueue::end未核find返回任务归属便停止。
## 源码锚点（最多 5 个）
1. `src/core/autopilot-engine.ts` — stepOfflineQueue end/任务正向归属检查。
2. `test/task-plan.test.ts` — 离线周期执行foreign-stop/cold-budget/source。
## 修改白名单
- `src/core/autopilot-engine.ts`
- `test/task-plan.test.ts`
- max_modified_files: `2`
## 明确非目标
- 不重构周期/观察层、不启动真实通道、不退款/公平/046启用。
## 定向验证（最多 5 条）
1. `node --test --test-name-pattern="离线周期执行" test/task-plan.test.ts`
2. `npm run typecheck`
3. `git diff --check`
## 禁止验证
- 不旧矩阵/全量/UI/build/真实模型网络。
## 已知基线失败
- foreign-stop未知任务被假stop，不能改预期。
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
