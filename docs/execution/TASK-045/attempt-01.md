# Execution Capsule — TASK-045 / attempt-01
- handoff_contract: `1`
- capsule_schema: `2`
- dispatch_state: `CLOSED`
- planning_source: `docs/tasks/TASK-045.md`
- task_id: `TASK-045`
- attempt: `01`
- revision_reason: `initial`
- priority: `P1`
- difficulty: `High`
- required_planning_lookup: `none`
## 本轮唯一目标
显式离线原会话续跑实际交付新Capsule全文，不新建写手任务。
## 本轮验收切片
- 复用02804–16发布/保存/启动资格接口，仅显式offlinePlanningStart+新offlinePlanningResume及start/find替身启用。
- 准备启动前核对原writer同run/node前一attempt、工作树、终态、session、候选补丁；保存rounds后只续原job，新token/轮次证据核对后登记。
- 实际临时假程序收到完整新胶囊，job数保持2、原job轮次增加，重复step只认领；补丁变化/无session拒绝start，不改真实模板。
## 已确认事实（禁止重新推导）
- StartIntent已有previous/rounds；真实startByDispatch消费它们并调用resumeMember，但本轮不启真实通道。
- 02816已保证过期历史不能推进run；03普通publish关闭、F03未决，正式依赖不解除，不标机器READY。
## Active findings
- none
## 源码锚点（最多 5 个）
1. `src/core/autopilot-engine.ts` — StartIntent/startPlanningAction/startByDispatch。
2. `test/lead-runtime.test.ts` — world/next/唯一启动登记。
## 修改白名单
- `src/core/autopilot-engine.ts`
- `test/lead-runtime.test.ts`
- max_modified_files: `2`
## 明确非目标
- 不开放生产、不改resumeMember/模板/Git基准；会话缺失回退与flow自动接线后续收口。
## 定向验证（最多 5 条）
1. `node --test --test-timeout=30000 --test-name-pattern="修复胶囊原会话" test/lead-runtime.test.ts`
2. `npm run typecheck`
3. `git diff --check`
## 禁止验证
- 不重跑028旧矩阵、全量/UI/build、真实认证模型或网络。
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
- 白名单外/需要真实基准或一次纠偏仍失败则partial。
## 精简 Implementation Report（固定格式）
- outcome: completed / partial / blocked
- handoff: checkpoint
- stop_reason: none / soft_budget / scope_conflict
- workspace_branch: 当前路径/分支
- changed_files: 实际白名单
- completed_scope: 离线原会话续跑
- remaining_gaps: 回退/flow/正式基准和整体验收
- anchors_touched: startPlanningAction
- verification: latest_code_covered: yes/no
- active_findings: 实际发现
- scope_or_baseline_notes: 显式替身协议不等于真实供应商续跑
