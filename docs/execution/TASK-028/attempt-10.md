# Execution Capsule — TASK-028 / attempt-10
- handoff_contract: `1`
- capsule_schema: `2`
- dispatch_state: `CLOSED`
- planning_source: `docs/tasks/TASK-028.md`
- task_id: `TASK-028`
- attempt: `10`
- revision_reason: `changes_requested`
- priority: `P1`
- difficulty: `High`
- required_planning_lookup: `none`
## 本轮唯一目标
离线规划执行jobs结束后确定性收尾，不永久waiting或重派。
## 本轮验收切片
- 真实job running等待，done/failed核对归属后保存本次attempt outcome/jobs/补丁/用量，原报告保持，固定owner检查点一次落盘。
- 实际自有假进程从running到done/failed；再次步进不重复记账/通知事件/启动，无法取得补丁标blocked不冒称成果接受。
## 已确认事实（禁止重新推导）
- 08–09预留/start/find与活动资格已实现，startPlanningAction末尾当前总返回waiting。
- 只显式offline依赖可启动；现有inspectJobs/captureAutopilotPatch/recordUsage提供本地消费，不调用模型。
## Active findings
- `F-02`: 已启动离线jobs终态没有消费，完整生命周期未闭合。
## 源码锚点（最多 5 个）
1. `src/core/autopilot-engine.ts` — startPlanningAction/inspectJobs/recordUsage/settle。
2. `test/lead-runtime.test.ts` — world/唯一启动登记夹具。
## 修改白名单
- `src/core/autopilot-engine.ts`
- `test/lead-runtime.test.ts`
- max_modified_files: `2`
## 明确非目标
- 不自动复审/下一worker、不真实启用、不F03/Git、不改其他dirty或生产模板。
## 定向验证（最多 5 条）
1. `node --test --test-timeout=30000 --test-name-pattern="规划终态消费|唯一启动登记由真实" test/lead-runtime.test.ts`
2. `npm run typecheck`
3. `git diff --check`
## 禁止验证
- 不04–07/09负例旧矩阵/全量/UI/build/真实模型。
## 已知基线失败
- none confirmed（此新范围）；旧correct生产拒绝不运行。
## 单次执行预算
- budget_mode: `prompt_soft`
- soft_timebox_minutes: `20`
- soft_call_limit: `16`
- runner_limit_reference: `none`
- max_correction_rounds: `1`
- on_budget_stop: `return partial + checkpoint; do not claim completed or blocked`
## 停止条件
- 超白名单/需要真实程序或一次纠偏仍失败，保存partial。
## 精简 Implementation Report（固定格式）
- outcome: completed / partial / blocked
- handoff: checkpoint
- stop_reason: none / soft_budget / scope_conflict
- workspace_branch: 当前绝对路径/分支
- changed_files: 两白名单
- completed_scope: 实际终态消费
- remaining_gaps: 生产/F03
- anchors_touched: startPlanningAction终态
- verification: latest_code_covered: yes/no
- active_findings: F02覆盖范围
- scope_or_baseline_notes: 无人看守整链未过
