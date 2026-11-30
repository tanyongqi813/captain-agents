# Review Record — TASK-028 / attempt-24

- handoff_contract: `1`
- task_id: `TASK-028`
- attempt: `24`
- capsule: `docs/execution/TASK-028/attempt-24.md`
- reviewed_at: `2026-11-03`
- verdict: `CHANGES_REQUESTED`
- reviewer_role: `lead-ai`

## 审查范围
- implementation_report: 用户在当前对话提交的 TASK-028 attempt-24 精简 Implementation Report
- diff_scope: `src/core/plan-dispatch.ts`、`test/plan-dispatch.test.ts`
- acceptance_slice: 正常规划派发自动生成/传递快照引用，且只允许当前 Capsule 未提交

## 验证证据
- `node --test --test-name-pattern="正常规划派发自动生成不可变快照|DRAFT、依赖未过|缺 Capsule|起点缺 Capsule 明列的源码锚点|派发后规划文件原样未动" test/plan-dispatch.test.ts` → `PASS`：5/5。
- `npm run typecheck` → `PASS`：四工程类型检查通过。
- `git diff --check -- src/core/plan-dispatch.ts test/plan-dispatch.test.ts` → `PASS`。
- 源码审查 → `FAIL`：精确脏文件检查结果被转换为派发层的通用 `dirtyOk: true`，存在检查到消费竞态。

## Findings
- `F-11` — `active`; severity: `blocking`; anchor: `src/core/plan-dispatch.ts::planDispatch` / `src/core/dispatch.ts::RunOptions dirty check`; `planDispatch` 检查当时只有 Capsule 未提交后传入通用 `dirtyOk: true`。若其他文件在该检查后、`dispatch` 检查前变脏，将被整体跳过。派发层必须支持并权威重读“只允许这一个仓库相对路径”的精确白名单；其他任何未提交文件仍拒绝。

## 架构与范围结论
- alignment: 固定 base、稳定事务标识、快照生产/传递和权威任务重读方向正确。
- scope: 修改位于两文件白名单，但要安全表达精确脏文件豁免需要派发层类型/校验作为下一轮不可分割接口修正。
- preserved_behavior: READY/依赖/Capsule/锚点校验、旧派发正文和不自动提交保持。

## 优先级复核
- 已复核，无调整。

## 下一状态
- task_status: `READY_FOR_CORRECTION`
- next_action: `correction`
- next_capsule: `docs/execution/TASK-028/attempt-25.md`
- active_findings_for_next_attempt: `F-11`
