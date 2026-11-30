# Execution Capsule — TASK-046 / attempt-03
- handoff_contract: `1`
- capsule_schema: `2`
- dispatch_state: `CLOSED`
- planning_source: `docs/tasks/TASK-046.md`
- task_id: `TASK-046`
- attempt: `03`
- revision_reason: `checkpoint_resume`
- priority: `P1`
- difficulty: `High`
- required_planning_lookup: `none`
## 本轮唯一目标
规划视图ready与真实派发共用父子关系闸。
## 本轮验收切片
- readTaskPlan复用splitRelations，合法父子组暂不可派，坏关系全局禁止ready；不再另算平行规则。
- 真实临时文档父/子READY时readTaskPlan.ready为空，readDispatchCapsule与readyTask均拒绝；无关系契约正例保持。
## 已确认事实（禁止重新推导）
- readDispatchCapsule已经assemble拒绝组，readyTask最终调用它；仅视图ready未接。
- 现有readyTask/autopilot/owner-notifications仅支持六位数字，01子ID更长；留下一独立微批纠正生成器，不扩大公共入口。
## Active findings
- none
## 源码锚点（最多 5 个）
1. `src/core/task-plan.ts` — readTaskPlanFiles/splitRelations。
2. `test/task-plan.test.ts` — fullContractSpec/legalCapsule/repoWith。
## 修改白名单
- `src/core/task-plan.ts`
- `test/task-plan.test.ts`
- max_modified_files: `2`
## 明确非目标
- 不发布/领取/改旧关系规则，不在本批改ID或运行接口。
## 定向验证（最多 5 条）
1. `node --test --test-name-pattern="父子关系派发入口|契约齐全时任务" test/task-plan.test.ts`
2. `npm run typecheck`
3. `git diff --check`
## 禁止验证
- 不全量/UI/build/旧矩阵/真实调用。
## 已知基线失败
- none confirmed
## 单次执行预算
- budget_mode: `prompt_soft`
- soft_timebox_minutes: `10`
- soft_call_limit: `10`
- runner_limit_reference: `none`
- max_correction_rounds: `1`
- on_budget_stop: `return partial + checkpoint; do not claim completed or blocked`
## 停止条件
- 白名单外或一次纠偏仍失败停止。
## 精简 Implementation Report（固定格式）
- outcome: completed / partial / blocked
- handoff: checkpoint
- stop_reason: none / scope_conflict
- workspace_branch: 当前路径/分支
- changed_files: 实际白名单
- completed_scope: 视图派发同闸
- remaining_gaps: ID接口/事务发布及预算
- anchors_touched: readTaskPlanFiles
- verification: latest_code_covered: yes/no
- active_findings: 实际发现
- scope_or_baseline_notes: 不授机器READY
