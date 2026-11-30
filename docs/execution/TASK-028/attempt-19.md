# Execution Capsule — TASK-028 / attempt-19
- handoff_contract: `1`
- capsule_schema: `2`
- dispatch_state: `CLOSED`
- planning_source: `docs/tasks/TASK-028.md`
- task_id: `TASK-028`
- attempt: `19`
- revision_reason: `initial`
- priority: `P1`
- difficulty: `High`
- required_planning_lookup: `none`
## 本轮唯一目标
修复CLAIMED来源核对与启动starting保存之间的项目发布竞态，确保冷消费者find期间来源变化不获得新启动权。
## 本轮验收切片
- 现有action锁内启动消费者与发布共用项目docs锁；find后、starting保存前再次权威核对同一Capsule字节/指纹、Task与台账指针。
- find期间外部改动当前来源，拒绝start且保留prepared与次数，不退款/重派；已启动后冷认领仍原job/start1。
- 项目锁保护期间平台发布不穿过启动准入；不声称外部编辑器物理原子性或完整项目租约。
## 已确认事实（禁止重新推导）
- startPlanningAction目前只在find前核来源且仅持run action锁；发布使用docs锁。find为外部等待窗口，之后直接写starting并启动。
- 原独立登记库唯一发布及cold任务认领已有证据，不能重复实现token/租约层。
## Active findings
- F-07: 项目CLAIMED来源可在find等待期间改变，旧核对结果仍准入start；需锁内最新核对并拒绝。
## 源码锚点（最多 5 个）
1. `src/core/autopilot-engine.ts` — startPlanningAction及stepAutopilot动作锁。
2. `src/core/lead-runtime.ts` — consumeOfflineLeadCorrectionLocked项目docs锁（只读）。
3. `test/lead-runtime.test.ts` — world/唯一启动冷认领。
## 修改白名单
- `src/core/autopilot-engine.ts`
- `test/lead-runtime.test.ts`
- max_modified_files: `2`
## 明确非目标
- 不新增lease/token/接管层，不改F03、真实启用、停止、预算或生产门，不称完整AC3/4通过。
## 定向验证（最多 5 条）
1. `node --test --test-name-pattern="项目认领启动竞态|唯一启动登记由真实假进程" test/lead-runtime.test.ts`
2. `npm run typecheck`
3. `git diff --check`
## 禁止验证
- 不全量/UI/build/真实模型网络；不重复旧完整矩阵。
## 已知基线失败
- 源码确认F-07，尚未运行失败用例。
## 单次执行预算
- budget_mode: `prompt_soft`
- soft_timebox_minutes: `20`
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
