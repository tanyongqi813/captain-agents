# Execution Capsule — TASK-028 / attempt-22

- handoff_contract: `1`
- capsule_schema: `2`
- dispatch_state: `CLOSED`
- planning_source: `docs/tasks/TASK-028.md`
- task_id: `TASK-028`
- attempt: `22`
- revision_reason: `initial`
- priority: `P1`
- difficulty: `High`
- required_planning_lookup: `none`

## 本轮唯一目标
实现 ADR-004 的最小端到端切片：在平台状态目录生成内容寻址、写一次的规划快照引用，派发边界可用该引用校验当前 Capsule，无需自动提交项目 Git；源码仍只来自已选 Git base。

## 本轮验收切片
- 快照绑定项目实址、代码 base、事务标识与精确规划文件内容；引用为完整内容摘要，同内容重放幂等。
- 写入使用临时文件+原子替换；重启后可按引用重读。篡改、符号链接、路径逃逸、跨项目或不同 base 引用全部在注册任务和开副本前拒绝。
- `assertCapsuleInStart` 在显式快照引用存在时从快照核对 Capsule 原文/指纹；未携带引用时完全保留旧 Git `show base:path` 逻辑。两条路径都要求源码锚点是 base 中的普通 blob。

## 已确认事实（禁止重新推导）
- 主人 2026-11-03 选定“独立不可变规划快照/引用”，不授权平台自动提交项目代码。
- 现有 `assertCapsuleInStart` 只能从 Git base 读 Capsule，正是 F03 的未完成边界；它已有锚点 blob 校验，不得删除或降级。
- 项目规划事务、claim/lease、冷恢复与 TASK-045 正常 correct 离线链已有独立证据；本轮不重做这些层。

## Active findings
- `F-03`: 新 Capsule 仅存在工作区时，现有派发要求它进入项目 Git base；需实现 ADR-004 的独立不可变规划引用。

## 源码锚点（最多 5 个）
1. `src/core/planning-snapshot.ts` — 新增快照写入/重读/内容摘要与项目/base 绑定。
2. `src/core/dispatch.ts` — `RunOptions.capsule` / `assertCapsuleInStart`：显式快照引用和旧 Git 路径的兼容校验。
3. `test/plan-dispatch.test.ts` — 快照幂等、冷重读、篡改/跨库/base 拒绝与旧路径回归。

## 修改白名单
- `src/core/planning-snapshot.ts`
- `src/core/dispatch.ts`
- `test/plan-dispatch.test.ts`
- max_modified_files: `3`

## 明确非目标
- 不自动 commit/push/建 Git ref，不覆盖项目工作区，不把规划快照当作源码基准。
- 不在本轮开放默认生产自动发布、真实供应商、网络、凭据或收费。
- 不修改规划事务、claim/lease、TASK-045 恢复状态机或 TASK-046 split。

## 定向验证（最多 5 条）
1. `node --test --test-name-pattern="独立不可变规划快照" test/plan-dispatch.test.ts` — 写入、幂等、冷重读与快照派发通过。
2. `node --test --test-name-pattern="规划快照拒绝" test/plan-dispatch.test.ts` — 篡改、路径/符号链接、跨项目和不同 base 全部拒绝。
3. `node --test --test-name-pattern="起点不含当前 Capsule|起点缺 Capsule 明列的源码锚点" test/plan-dispatch.test.ts` — 旧 Git 路径与锚点安全回归不变。
4. `npm run typecheck`
5. `git diff --check`

## 禁止验证
- 不运行全量 `npm test`、UI、build、e2e；不进行真实模型/网络/凭据/收费请求。
- 定向命令通过后，除非其覆盖的代码再次改变，不重复运行。

## 已知基线失败
- none confirmed；现有定向用例明确要求未入 Git base 的 Capsule 拒绝派发，新快照分支尚未实现。

## 单次执行预算
- budget_mode: `prompt_soft`
- soft_timebox_minutes: `40`
- soft_call_limit: `24`
- runner_limit_reference: `none`
- max_correction_rounds: `1`
- on_budget_stop: `return partial + checkpoint; do not claim completed or blocked`

## 停止条件
- 需要修改第四个文件、项目 Git 历史、规划事务/claim 格式或 TASK-045 状态机时停止并返回 checkpoint。
- 无法同时证明项目实址、base、快照摘要和 Capsule 指纹绑定时，不得用可变路径或警告降级替代。
- 任何新权限、凭据、真实调用或破坏性操作需求都立即停止。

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
- active_findings: [`F-03` → resolved/unresolved]
- scope_or_baseline_notes: [new fact only; no transcript]
