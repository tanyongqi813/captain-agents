# Review Record — TASK-028 / attempt-22

- handoff_contract: `1`
- task_id: `TASK-028`
- attempt: `22`
- capsule: `docs/execution/TASK-028/attempt-22.md`
- reviewed_at: `2026-11-03`
- verdict: `CHANGES_REQUESTED`
- reviewer_role: `lead-ai`

## 审查范围
- implementation_report: 用户在当前对话提交的 TASK-028 attempt-22 精简 Implementation Report
- diff_scope: `src/core/planning-snapshot.ts`、`src/core/dispatch.ts`、`test/plan-dispatch.test.ts`
- acceptance_slice: ADR-004 单文件内容寻址快照的写一次、绑定完整性与派发边界校验

## 验证证据
- `node --test --test-name-pattern="独立不可变规划快照|规划快照拒绝" test/plan-dispatch.test.ts` → `PASS`：2/2，已有正向、文本篡改、符号链接、跨项目和不同 base 用例通过。
- `git diff --check -- src/core/planning-snapshot.ts src/core/dispatch.ts test/plan-dispatch.test.ts` → `PASS`。
- 源码审查 → `FAIL`：`planningSnapshotDigest` 只哈希 `text`，快照绑定字段未进入引用摘要。

## Findings
- `F-10` — `active`; severity: `blocking`; anchor: `src/core/planning-snapshot.ts::planningSnapshotDigest/writePlanningSnapshot/readPlanningSnapshot`; 引用摘要只覆盖规划正文，未覆盖 version、项目实址、base、transaction 和 rel。磁盘上修改这些字段后文本摘要仍成立，若调用方同时提供被篡改的绑定即可通过；并发首次写入时，相同正文但不同绑定也会争用同一路径。必须对规范化的完整记录计算引用摘要，读取时重算同一摘要，并补绑定字段篡改与并发不同绑定用例。

## 架构与范围结论
- alignment: 独立快照与派发兼容方向正确，且没有自动修改 Git；但完整绑定未被内容寻址引用保护，不满足 ADR-004。
- scope: 实现修改严格位于三文件白名单；无范围外产品改动。
- preserved_behavior: 旧 Git 起点校验、源码锚点 blob 校验、注册前拒绝与零任务副作用保持。

## 优先级复核
- 已复核，无调整。

## 下一状态
- task_status: `READY_FOR_CORRECTION`
- next_action: `correction`
- next_capsule: `docs/execution/TASK-028/attempt-23.md`
- active_findings_for_next_attempt: `F-10`
