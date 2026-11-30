# Execution Capsule — TASK-045 / attempt-13
- handoff_contract: `1`
- capsule_schema: `2`
- dispatch_state: `CLOSED`
- planning_source: `docs/tasks/TASK-045.md`
- task_id: `TASK-045`
- attempt: `13`
- revision_reason: `changes_requested`
- priority: `P1`
- difficulty: `High`
- required_planning_lookup: `none`
## 本轮唯一目标
只修F09：补齐正常会话拒绝的持久类型/严格校验/生产者与消费，完成既定替代worker独立复审闭环。
## 本轮验收切片
- Action.planning可选sessionRefusal={kind:session_unavailable,job,notStarted:true}精确字段，job必须原prior唯一job且等于fallback；禁止resume并存，prepared无jobs。无该证据的prepared fallback仍拒绝，不移除原保护。
- 只有12已校验的同run/token/空jobs原session明确未启动回包可写该证据，复用原fallback/lease，不另造重试层。
- 正向真实Node完整闭环通过，追加证据缺失/错job/notStarted=false/resume并存负例；已有12三拒绝负例不重复未变实现。
## 已确认事实（禁止重新推导）
- 12正向4项3通过1失败，原因是原validator禁止prepared fallback，非worker错误。
- 12types通过，未在白名单外偷改校验，13为必要接口delta不是重启同一失败长会话。
## Active findings
- F-09: 持久类型缺会话拒绝来源，需严格证据而非放宽prepared保护。
## 源码锚点（最多 5 个）
1. `src/core/autopilot.ts` — AutopilotAction/assertRun planning.fallback。
2. `src/core/autopilot-engine.ts` — session_unavailable保存分支。
3. `test/lead-runtime.test.ts` — unavailable正常闭环。
## 修改白名单
- `src/core/autopilot.ts`
- `src/core/autopilot-engine.ts`
- `test/lead-runtime.test.ts`
- max_modified_files: `3`
## 明确非目标
- 12已过三拒绝与project refused实现不改，不放宽默认门/旧断言，不增加真实供应商分类探测。
## 定向验证（最多 5 条）
1. `node --test --test-name-pattern="正常修正闭环：unavailable" test/lead-runtime.test.ts`
2. `npm run typecheck`
3. `git diff --check`
## 禁止验证
- 不full/UI/build/真实网络，不重复12未变负例。
## 已知基线失败
- 正向写登记被规划回退来源无效拒绝，见Review12。
## 单次执行预算
- budget_mode: `prompt_soft`
- soft_timebox_minutes: `13`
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
