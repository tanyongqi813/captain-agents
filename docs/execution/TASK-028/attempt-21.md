# Execution Capsule — TASK-028 / attempt-21
- handoff_contract: `1`
- capsule_schema: `2`
- dispatch_state: `CLOSED`
- planning_source: `docs/tasks/TASK-028.md`
- task_id: `TASK-028`
- attempt: `21`
- revision_reason: `initial`
- priority: `P1`
- difficulty: `High`
- required_planning_lookup: `none`
## 本轮唯一目标
闭合正常停止、未启动取消与最后限流停止的项目归属释放及冷审计，证明释放后后继事务可发布。
## 本轮验收切片
- 正常stop结束run后消费项目收尾，正常无选项冷step/重复stop可幂等补齐；不得伪造attempt.outcome/patch/费用。
- 扩展lease cancelled（确定未启动）/stopped（已知任务已终结且进程退出）终态，原ended保持；来源身份与当前五制品、登记清单严格核对，终态归档允许后继事务。
- reserved/prepared且所有己方登记任务已终结可cancelled；starting未知且无确切job仍保留归属。运行中停止需核原token的真实job/角色/项目/专用副本，活PID/未知/坏记录一律不释放；不重派退款。
- 实际worker手动停止→真实退出→原报告保持→冷幂等→后继事务发布，以及prepared取消/最后明确notStarted/unknown/活进程负例。
## 已确认事实（禁止重新推导）
- advance stop/owner会删action，attempt仍保留；20正常终态冷审计只消费outcome+patch，手动停止并不提供这些成果，不能捏造。
- 20的claim绑定与normal step已通过；现有lease prepared可由明确notStarted返回，不代表未知starting已恢复。
## Active findings
- none
## 源码锚点（最多 5 个）
1. `src/core/planning-transaction.ts` — validate/commitPlanningFiles/recoverEndedProjectClaim。
2. `src/core/autopilot-engine.ts` — stopAutopilot/限流终态。
3. `test/lead-runtime.test.ts` — world/规划限流/项目持久领取。
## 修改白名单
- `src/core/planning-transaction.ts`
- `src/core/autopilot-engine.ts`
- `test/lead-runtime.test.ts`
- max_modified_files: `3`
## 明确非目标
- 不修改真实启用/F03/跨库转移，不重做20记录层，不以缺job推断未知未启动，不伪造工作成果或自动退款。
## 定向验证（最多 5 条）
1. `node --test --test-name-pattern="项目领取释放|规划限流退避|唯一启动登记由真实假进程" test/lead-runtime.test.ts`
2. `node --test test/planning-transaction.test.ts`
3. `npm run typecheck`
4. `git diff --check`
## 禁止验证
- 不全量/UI/build/真实模型网络，已覆盖未变代码不重复测试。
## 已知基线失败
- none confirmed
## 单次执行预算
- budget_mode: `prompt_soft`
- soft_timebox_minutes: `21`
- soft_call_limit: `16`
- runner_limit_reference: `none`
- max_correction_rounds: `1`
- on_budget_stop: `return partial + checkpoint; do not claim completed or blocked`
## 停止条件
- 白名单外/来源并发不清或一次纠偏仍失败即停止保存partial。
## 精简 Implementation Report（固定格式）
- outcome: completed / partial / blocked
- handoff: none / checkpoint
- stop_reason: none / scope_conflict / soft_budget
- workspace_branch: 绝对路径/分支
- changed_files: 实际路径
- completed_scope: 正常消费者真实范围
- remaining_gaps: 真实缺口
- anchors_touched: 实际符号
- verification: 命令/latest_code_covered
- active_findings: 实际finding
- scope_or_baseline_notes: 不宣称发布/真实运行
