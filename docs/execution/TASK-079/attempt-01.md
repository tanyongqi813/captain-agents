# Execution Capsule — TASK-079 / attempt-01

- handoff_contract: `1`
- capsule_schema: `2`
- dispatch_state: `CLOSED`
- planning_source: `docs/tasks/TASK-079.md`
- task_id: `TASK-079`
- attempt: `01`
- revision_reason: `initial`
- priority: `P1`
- difficulty: `High`
- required_planning_lookup: `none`

## 本轮唯一目标

把有效桌面授权下的首轮草稿预检接到既有规划事务和快照，发布并重读同一份 READY 胶囊。

## 本轮验收切片

1. 内部入口只接授权绑定编号、指纹、项目，以及任务号、源说明指纹和胶囊文本。使用 TASK-078 的同一授权核对，在现有登记锁保护下确认 `allowDraft`。仓库与起点以绑定为准。旧、失效、被撤销的授权或过期候选拒绝新发布。
2. 复用 `previewInitialCapsuleWrites` 生成三份变更。在既有项目规划锁和写入前复核当前预检与授权。在落笔前生成并核对 ADR-004 快照。用原有 `commitPlanningFiles`，保持原来的目标原文比较和同项目领取保护。提交后用 `readDispatchCapsule` 和快照重读核对；只返回当前同一轮及快照证据。
3. 同请求事务标识稳定，绑定项目、授权、起点、任务、源说明和胶囊内容。通过 `replayPlanningFiles` 接回同一已存在的请求，并重读当前产物。替身只在既有事务中断点注入失败，验证半套规划不可读、冷恢复只完成原申请。覆盖授权拒绝、成功、过期源或新冲突、重放，Git HEAD 和源码保持。

## 已确认事实（禁止重新推导）

- `readQueueActivation` 持登记锁读取并复核授权，撤销及设置共用该锁。可抽取同一已持锁查询供内部发布使用，保持公开读法。锁序为登记锁在外、项目规划锁在内，内部校验不重取登记锁。
- `commitPlanningFiles` 有项目锁、原文比较、挂起读屏障和重放。新写入的前置复核可加一个受控可选入口，保持既有调用和日志格式。
- `preparePlanningSnapshot`、`assertCapsuleInStart` 与 `readDispatchCapsule` 分别生成、校验快照及重读真正可派发胶囊。首轮的正式 Git 锚点仍以 TASK-077 为准。

## Active findings

- none

## 源码锚点（最多 5 个）

1. `src/core/lead-capsule.ts` — `previewInitialCapsuleWrites`、既有修正发布与快照用法。
2. `src/core/queue-consent.ts` — `readQueueActivation` 和撤销锁。
3. `src/core/planning-transaction.ts` — `commitPlanningFiles`、`replayPlanningFiles`。
4. `src/core/task-plan.ts` — `readDispatchCapsule`、`sourceAnchors`。
5. `test/queue-planning.test.ts` — 胶囊、临时仓库和只读夹具。

## 修改白名单

- `src/core/lead-capsule.ts`
- `src/core/queue-consent.ts`
- `src/core/planning-transaction.ts`
- `test/queue-planning.test.ts`
- max_modified_files: `4`

## 明确非目标

本项止于事务发布与重读。项目领取、创建执行登记、派发、预算代扣、队列生命周期、桌面和命令行超出范围。保留已有测试断言。

## 定向验证（最多 5 条）

1. `TMPDIR=/tmp/captain-lead XAGENTS_HOME=$(mktemp -d /tmp/captain-lead/079-tests.XXXXXX) node --test --test-timeout=180000 test/queue-planning.test.ts test/lead-capsule.test.ts test/autopilot-desktop.test.ts` — 通过。
2. `XAGENTS_HOME=$(mktemp -d /tmp/captain-lead/079-types.XXXXXX) npm run typecheck` — 通过。

## 禁止验证

不跑全量套件、构建、真实窗口、真实选手或联网。所有写入验证只用临时登记及测试仓库。

## 已知基线失败

无已知定向失败。全量曾有离线看管时序失败，TASK-078 第一轮的同用例已通过。

## 单次执行预算

- budget_mode: `prompt_soft`
- soft_timebox_minutes: `30`
- soft_call_limit: `22`
- runner_limit_reference: `none`
- max_correction_rounds: `1`
- on_budget_stop: `return partial + checkpoint; do not claim completed or blocked`

## 停止条件

需要新增授权、改变原事务恢复规则、调整既有领取或触碰白名单外文件时先报告。

## 精简 Implementation Report（固定格式）

- outcome: `completed | partial | blocked`
- handoff: `none | checkpoint`
- stop_reason: 停止原因或 `none`
- workspace_branch: 绝对路径和分支
- changed_files: 仅列路径
- completed_scope: 可见结果与覆盖
- remaining_gaps: 具体缺口或 `none`
- anchors_touched: 符号与测试名
- verification: 命令、`PASS | FAIL | NOT_RUN` 和 `latest_code_covered: yes | no`
- active_findings: `none`
- scope_or_baseline_notes: 新事实
