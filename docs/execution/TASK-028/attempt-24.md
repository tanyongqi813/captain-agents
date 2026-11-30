# Execution Capsule — TASK-028 / attempt-24

- handoff_contract: `1`
- capsule_schema: `2`
- dispatch_state: `CLOSED`
- planning_source: `docs/tasks/TASK-028.md`
- task_id: `TASK-028`
- attempt: `24`
- revision_reason: `initial`
- priority: `P1`
- difficulty: `High`
- required_planning_lookup: `none`

## 本轮唯一目标
让正常 `planDispatch` 入口在不自动提交项目 Git 的前提下，为当前 Execution Capsule 生成 ADR-004 不可变快照引用并传给 `dispatch`，使工作区已发布但尚未进入 Git base 的 Capsule 可以按固定代码起点安全派发。

## 本轮验收切片
- `planDispatch` 先解析并固定完整 Git `base`，快照绑定项目实址、该 base、当前 Task/attempt/Capsule 指纹生成的稳定事务标识、Capsule 相对路径和原文。
- 将同一 `base` 和 `{digest, transaction}` 显式传给 `dispatch`；快照重放幂等，冷进程重读后派发正文仍是当前 Capsule 原文。
- 快照写入后若任务状态、Capsule 指纹或源码锚点变化，现有权威重读/派发校验必须拒绝；不能因快照而绕过 READY、依赖、政策、预算、dirty 或锚点 blob 检查。

## 已确认事实（禁止重新推导）
- attempt-22/23 已提供完整绑定、内容寻址的 `writePlanningSnapshot` 和 `dispatch` 显式快照消费，无需再修改这两个模块。
- 当前 `planDispatch` 只传 Capsule 路径/指纹/锚点，不传 base 或快照引用，因此正常入口仍要求 Capsule 已进入 Git base。
- 本轮只接正常手动/工作台规划派发入口；负责人 correct 规划事务的自动快照产生与 TASK-045 恢复接线仍是后续独立切片。

## Active findings
- none

## 源码锚点（最多 5 个）
1. `src/core/plan-dispatch.ts` — `readyTask` / `planDispatch`：固定 base、生成快照引用并传递给 `dispatch`。
2. `test/plan-dispatch.test.ts` — 正常规划派发、快照冷重读、来源竞态与旧安全回归。

## 修改白名单
- `src/core/plan-dispatch.ts`
- `test/plan-dispatch.test.ts`
- max_modified_files: `2`

## 明确非目标
- 不修改 `planning-snapshot.ts`、`dispatch.ts`、规划事务/claim 格式、autopilot correct 或 TASK-045 状态机。
- 不自动 commit/push，不开放真实供应商、网络、凭据或收费。
- 不在本轮扩展多文件快照、保留/清理策略或自动队列。

## 定向验证（最多 5 条）
1. `node --test --test-name-pattern="正常规划派发自动生成不可变快照" test/plan-dispatch.test.ts` — Capsule 不在 base 也能通过正常入口派发，快照绑定和正文正确。
2. `node --test --test-name-pattern="DRAFT、依赖未过|缺 Capsule|起点缺 Capsule 明列的源码锚点|派发后规划文件原样未动" test/plan-dispatch.test.ts` — 权威状态、胶囊、锚点和只读保护不变。
3. `npm run typecheck`
4. `git diff --check`

## 禁止验证
- 不运行全量 `npm test`、UI、build、e2e 或真实外部调用。
- 定向命令通过后，除非覆盖代码再变，不重复运行。

## 已知基线失败
- none confirmed；现有 `planDispatch` 没有快照生产者，对未进入 Git base 的 Capsule 仍会由 `assertCapsuleInStart` 拒绝。

## 单次执行预算
- budget_mode: `prompt_soft`
- soft_timebox_minutes: `25`
- soft_call_limit: `16`
- runner_limit_reference: `none`
- max_correction_rounds: `1`
- on_budget_stop: `return partial + checkpoint; do not claim completed or blocked`

## 停止条件
- 需要修改白名单外文件、改变快照公开格式或绕过现有权威重读/派发安全检查时停止。
- 无法在快照写入与 `dispatch` 之间固定同一完整 base，或必须用可变 HEAD 重读代替时停止。
- 出现新权限、凭据、真实调用或破坏性操作需求时停止。

## 精简 Implementation Report（固定格式）
- outcome: `completed | partial | blocked`
- handoff: `none | checkpoint`
- stop_reason: `none | soft_budget | runner_limit | context_limit | external_decision | permission | scope_conflict`
- workspace_branch: `[绝对工作区或 worktree] @ [branch 或 detached SHA]`
- changed_files: [paths only]
- completed_scope: [observable work completed]
- remaining_gaps: [specific unfinished work]
- anchors_touched: [symbols/tests only]
- verification: [command → PASS/FAIL/NOT_RUN; latest_code_covered: yes/no]
- active_findings: `none`
- scope_or_baseline_notes: [new fact only; no transcript]
