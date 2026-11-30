# Execution Capsule — TASK-045 / attempt-07
- handoff_contract: `1`
- capsule_schema: `2`
- dispatch_state: `CLOSED`
- planning_source: `docs/tasks/TASK-045.md`
- task_id: `TASK-045`
- attempt: `07`
- revision_reason: `checkpoint_resume`
- priority: `P1`
- difficulty: `High`
- required_planning_lookup: `none`
## 本轮唯一目标
06恢复新token的数据流完成必要整合，不重造恢复实现。
## 本轮验收切片
- 实际失败Node退出后，原attempt报告/patch/usage保存；恢复Node启动并落job但run未保存时，两独立冷Node只认领同一个新job，不触及start、不改原证据。
- 等待期间stop后不启动，候选变化后拒绝启动；job数/HEAD保持，所有自有Node回收。
## 已确认事实（禁止重新推导）
- 06三项已过/最终types覆盖生产；本轮只补新token保存窗口及硬停止组合。
- 默认关闭显式离线协议，不是OS强杀/供应商恢复验收，正式基准/依赖保持。
## Active findings
- none
## 源码锚点（最多 5 个）
1. `test/lead-runtime.test.ts` — 规划进程异常恢复/world/next。
2. `src/core/autopilot-engine.ts` — startPlanningAction/recordUsage（只读）。
## 修改白名单
- `test/lead-runtime.test.ts`
- max_modified_files: `1`
## 明确非目标
- 不改生产/状态层/已有用例，不重做06同义测试；新生产finding另立合同。
## 定向验证（最多 5 条）
1. `node --test --test-timeout=30000 --test-name-pattern="恢复新令牌整合" test/lead-runtime.test.ts`
2. `git diff --check`
## 禁止验证
- 不重跑最终生产已覆盖types、旧矩阵/全量/UI/build或真实调用。
## 已知基线失败
- none confirmed
## 单次执行预算
- budget_mode: `prompt_soft`
- soft_timebox_minutes: `20`
- soft_call_limit: `16`
- runner_limit_reference: `none`
- max_correction_rounds: `1`
- on_budget_stop: `return partial + checkpoint; do not claim completed or blocked`
## 停止条件
- 新finding/白名单外/一次纠偏仍失败停止。
## 精简 Implementation Report（固定格式）
- outcome: completed / partial / blocked
- handoff: checkpoint
- stop_reason: none / scope_conflict
- workspace_branch: 当前路径/分支
- changed_files: 测试
- completed_scope: 恢复新token整合
- remaining_gaps: 真实适配器/基准与集成
- anchors_touched: 新整合测试
- verification: latest_code_covered: yes/no
- active_findings: 实际发现
- scope_or_baseline_notes: 不重复旧证据
