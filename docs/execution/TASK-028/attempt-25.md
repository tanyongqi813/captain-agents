# Execution Capsule — TASK-028 / attempt-25

- handoff_contract: `1`
- capsule_schema: `2`
- dispatch_state: `CLOSED`
- planning_source: `docs/tasks/TASK-028.md`
- task_id: `TASK-028`
- attempt: `25`
- revision_reason: `changes_requested`
- priority: `P1`
- difficulty: `High`
- required_planning_lookup: `none`

## 本轮唯一目标
只修 F-11：将正常规划派发的“只豁免当前 Capsule 未提交”改为派发层权威重读的精确路径白名单，不再使用会跳过全部脏文件检查的 `dirtyOk: true`。

## 本轮验收切片
- `RunOptions` 新增仅供受控调用方传入的精确脏文件白名单（名称由实现按现有风格选定）；每项必须是规范仓库相对路径，数量受限、无绝对路径/反斜杠/空段/`.`/`..`。
- `dispatch` 在原 `uncommitted(project)` 权威重读结果上逐项比对：只有白名单中的当前 Capsule 可被忽略，其他任何未提交文件仍用原中文错误拒绝。`dirtyOk` 旧入口保持兼容，但 `planDispatch` 不得再使用它。
- 定向竞态用例在 `planDispatch` 快照写入/初检之后、`dispatch` 权威脏文件重读之前新增另一未提交文件，必须在注册任务前拒绝；只有 Capsule 未提交时仍能派发。

## 已确认事实（禁止重新推导）
- attempt-24 的 base 固定、快照生产/传递、冷重读和权威任务/Capsule/锚点校验保持不动。
- 缺口仅是精确脏文件豁免在两层之间被降级成了通用布尔开关；不需要修改快照存储或任务规划解析。

## Active findings
- `F-11`: `planDispatch` 将“只允许当前 Capsule”转为 `dirtyOk: true`，在检查到消费窗口可能放行新出现的其他脏文件。

## 源码锚点（最多 5 个）
1. `src/core/dispatch.ts` — `RunOptions` / `dispatch` 脏文件检查。
2. `src/core/plan-dispatch.ts` — `planDispatch` 快照后的精确 Capsule 豁免传递。
3. `test/plan-dispatch.test.ts` — 正常快照派发与检查到消费竞态。

## 修改白名单
- `src/core/dispatch.ts`
- `src/core/plan-dispatch.ts`
- `test/plan-dispatch.test.ts`
- max_modified_files: `3`

## 明确非目标
- 不修改快照摘要/存储、规划事务/claim、TASK-045 状态机或任何真实外部调用。
- 不删除或改变 `dirtyOk` 旧调用方的兼容语义；不将精确白名单暴露为用户自由 CLI 权限。
- attempt-24 已通过且未被 F-11 指向的快照、base 和权威重读逻辑保持不动。

## 定向验证（最多 5 条）
1. `node --test --test-name-pattern="正常规划派发自动生成不可变快照|精确脏文件豁免" test/plan-dispatch.test.ts` — 只有 Capsule 未提交可派发，竞态新增其他脏文件必须零任务拒绝。
2. `node --test --test-name-pattern="主目录有没提交的改动时派活被拦下" test/lifecycle.test.ts` — 旧 `dirtyOk` 兼容行为不变。
3. `npm run typecheck`
4. `git diff --check`

## 禁止验证
- 不运行全量 `npm test`、UI、build、e2e 或真实外部调用。
- 定向命令通过后，除非覆盖代码再变，不重复运行。

## 已知基线失败
- none confirmed；现有顺序用例会在 `planDispatch` 自己的检查前放入其他脏文件，未覆盖检查后新增的竞态窗口。

## 单次执行预算
- budget_mode: `prompt_soft`
- soft_timebox_minutes: `25`
- soft_call_limit: `16`
- runner_limit_reference: `none`
- max_correction_rounds: `1`
- on_budget_stop: `return partial + checkpoint; do not claim completed or blocked`

## 停止条件
- 需要修改白名单外文件、改变用户可见 CLI 参数或放宽任何现有脏文件拒绝时停止。
- 无法在 `dispatch` 权威重读结果上完成精确白名单比对，或需要跳过检查才能派发时停止。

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
- active_findings: [`F-11` → resolved/unresolved]
- scope_or_baseline_notes: [new fact only; no transcript]
