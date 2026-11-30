# Execution Capsule — TASK-028 / attempt-14
- handoff_contract: `1`
- capsule_schema: `2`
- dispatch_state: `CLOSED`
- planning_source: `docs/tasks/TASK-028.md`
- task_id: `TASK-028`
- attempt: `14`
- revision_reason: `changes_requested`
- priority: `P1`
- difficulty: `High`
- required_planning_lookup: `none`
## 本轮唯一目标
实际离线job结束但补丁不允许归档时，证明只回交blocked、不接受成果、不重派。
## 本轮验收切片
- 自有假进程结束前在临时写手副本写入禁止的任务台账，触发真实captureAutopilotPatch拒绝，不mock抛错。
- attempt blocked且无patch/candidate接受，报告/用量保留，needs_owner，重复推进字节不变/start1/job3。
## 已确认事实（禁止重新推导）
- 10正常done/failed已过，blocked分支仅源码审查；13 flow接线已过，不重跑。
- 045 Spec已读，依赖028正式基准/租约；仅已过离线接口可支持后续有界开发，不解除正式依赖。
## Active findings
- `F-02`: 补丁异常保守收尾分支尚缺实际定向证据。
## 源码锚点（最多 5 个）
1. `test/lead-runtime.test.ts` — 规划终态消费夹具。
2. `src/core/autopilot-engine.ts` — startPlanningAction补丁catch/blocked（只读）。
## 修改白名单
- `test/lead-runtime.test.ts`
- max_modified_files: `1`
## 明确非目标
- 不改生产门/安全模板，不重复done/failed、冷读或归属测试，不擅选F03基准。
## 定向验证（最多 5 条）
1. `node --test --test-timeout=30000 --test-name-pattern="规划终态消费 blocked" test/lead-runtime.test.ts`
2. `git diff --check`
## 禁止验证
- 不types/04–13旧矩阵/全量/UI/build/真实模型。
## 已知基线失败
- none confirmed（新分支）。
## 单次执行预算
- budget_mode: `prompt_soft`
- soft_timebox_minutes: `15`
- soft_call_limit: `10`
- runner_limit_reference: `none`
- max_correction_rounds: `1`
- on_budget_stop: `return partial + checkpoint; do not claim completed or blocked`
## 停止条件
- 生产缺陷另建合同，不越界修。
## 精简 Implementation Report（固定格式）
- outcome: completed / partial / blocked
- handoff: checkpoint
- stop_reason: none / soft_budget / scope_conflict
- workspace_branch: 当前路径/分支
- changed_files: 单测试
- completed_scope: 补丁异常安全收尾
- remaining_gaps: 正式基准/启用
- anchors_touched: blocked夹具
- verification: latest_code_covered: yes/no
- active_findings: F02范围
- scope_or_baseline_notes: 非整任务通过
