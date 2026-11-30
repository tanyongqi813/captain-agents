# Execution Capsule — TASK-028 / attempt-23

- handoff_contract: `1`
- capsule_schema: `2`
- dispatch_state: `CLOSED`
- planning_source: `docs/tasks/TASK-028.md`
- task_id: `TASK-028`
- attempt: `23`
- revision_reason: `changes_requested`
- priority: `P1`
- difficulty: `High`
- required_planning_lookup: `none`

## 本轮唯一目标
只修 F-10：让规划快照引用摘要覆盖完整规范记录，使项目/base/事务/路径/正文任一字段变化都会改变引用或在重读时被拒绝，并消除相同正文不同绑定的文件名冲突。

## 本轮验收切片
- 使用唯一、明确的规范序列化计算 `version + project + base + transaction + rel + text` 的 sha256；`digest` 本身不参与输入。
- 写入和读取重算必须使用同一函数；完全相同输入仍幂等，相同正文但不同项目/base/事务/路径产生不同引用。
- 测试逐一篡改项目、base、事务和 rel，即使调用方也使用篡改值，旧引用仍必须因摘要不符被拒绝；并发不同绑定不得相互覆盖。

## 已确认事实（禁止重新推导）
- attempt-22 的快照派发、旧 Git 兼容、锚点 blob 校验和注册前拒绝已通过，保持不动。
- 缺口仅在快照摘要输入不完整及对应测试未覆盖；`dispatch.ts` 无需修改。

## Active findings
- `F-10`: 快照引用摘要只覆盖 `text`，未覆盖项目实址、base、transaction 和 rel，可导致绑定字段篡改不改摘要及同正文路径冲突。

## 源码锚点（最多 5 个）
1. `src/core/planning-snapshot.ts` — `planningSnapshotDigest` / `writePlanningSnapshot` / `readPlanningSnapshot`。
2. `test/plan-dispatch.test.ts` — `独立不可变规划快照`、`规划快照拒绝`。

## 修改白名单
- `src/core/planning-snapshot.ts`
- `test/plan-dispatch.test.ts`
- max_modified_files: `2`

## 明确非目标
- 不修改 `src/core/dispatch.ts`、Git 起点逻辑、源码锚点校验、规划事务或生产入口。
- 不开放真实模型、网络、凭据、收费或自动 Git 提交。
- attempt-22 已通过且未被 F-10 指向的实现保持不动。

## 定向验证（最多 5 条）
1. `node --test --test-name-pattern="独立不可变规划快照|规划快照拒绝" test/plan-dispatch.test.ts` — 完整绑定摘要、篡改拒绝、并发不冲突及原正向均通过。
2. `npm run typecheck` — 摘要函数签名与调用点类型一致。
3. `git diff --check`

## 禁止验证
- 不运行全量 `npm test`、UI、build、e2e 或真实外部调用。
- 定向命令通过后，除非覆盖代码再次变化，不重复运行。

## 已知基线失败
- none confirmed；现有两条用例通过，但未篡改记录的绑定字段，因此没有覆盖 F-10。

## 单次执行预算
- budget_mode: `prompt_soft`
- soft_timebox_minutes: `20`
- soft_call_limit: `12`
- runner_limit_reference: `none`
- max_correction_rounds: `1`
- on_budget_stop: `return partial + checkpoint; do not claim completed or blocked`

## 停止条件
- 需要修改白名单外文件、改变快照公开引用形状或放宽现有拒绝时停止。
- 无法用同一规范序列化同时满足幂等重放和完整绑定时停止，不得改用时间戳或可变路径。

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
- active_findings: [`F-10` → resolved/unresolved]
- scope_or_baseline_notes: [new fact only; no transcript]
