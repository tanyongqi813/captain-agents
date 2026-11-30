# Execution Capsule — TASK-045 / attempt-02
- handoff_contract: `1`
- capsule_schema: `2`
- dispatch_state: `CLOSED`
- planning_source: `docs/tasks/TASK-045.md`
- task_id: `TASK-045`
- attempt: `02`
- revision_reason: `checkpoint_resume`
- priority: `P1`
- difficulty: `High`
- required_planning_lookup: `none`
## 本轮唯一目标
现有review flow显式离线correct自动预留并由engine续原会话。
## 本轮验收切片
- FlowDeps.offlineCorrection增加显式resumeOriginal，必须engine确认offlinePlanningStart/Resume及start/find替身齐备才可发布/预留；无依赖时发布前安全停止。
- flow已持action锁，调用锁内消费者prepareStart后返回acted；下一step通过01现有协议给原job送新Capsule全文，不重复加锁。
- 临时真实假选手复审→事务→run预留→真实自有Node观察全文，round2/job2/start1，重复步进不再启动。现有default/correct/accept行为定向核验。
## 已确认事实（禁止重新推导）
- 01原会话协议与02804–16稳定离线接口已通过；普通publish03拒绝不变，正式依赖/基准未过，不标READY或生产启用。
## Active findings
- none; 继续实际flow接线缺口。
## 源码锚点（最多 5 个）
1. `src/core/autopilot-flow.ts` — FlowDeps/FlowRunner/stepFlowReview。
2. `src/core/autopilot-engine.ts` — depsOf/startPlanningAction。
3. `test/lead-runtime.test.ts` — world/next与原会话测试。
## 修改白名单
- `src/core/autopilot-flow.ts`
- `src/core/autopilot-engine.ts`
- `test/lead-runtime.test.ts`
- max_modified_files: `3`
## 明确非目标
- 不改runtime/安全模板/基准，不启真实供应商，不实现缺session回退。
## 定向验证（最多 5 条）
1. `node --test --test-timeout=30000 --test-name-pattern="自动复审续原会话|复审流事务接线 (default|correct|accept)" test/lead-runtime.test.ts`
2. `npm run typecheck`
3. `git diff --check`
## 禁止验证
- 不重跑028旧矩阵/01直接调用/全量/UI/build或真实模型。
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
- 白名单外、真实权限或一次纠偏仍失败停止。
## 精简 Implementation Report（固定格式）
- outcome: completed / partial / blocked
- handoff: checkpoint
- stop_reason: none / soft_budget / scope_conflict
- workspace_branch: 当前路径/分支
- changed_files: 白名单实际修改
- completed_scope: flow到原会话接线
- remaining_gaps: 回退/退避/正式基准和集成
- anchors_touched: stepFlowReview/depsOf
- verification: latest_code_covered: yes/no
- active_findings: 实际发现
- scope_or_baseline_notes: 离线适配器不是供应商恢复
