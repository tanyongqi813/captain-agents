# Execution Capsule — TASK-083 / attempt-02

- handoff_contract: `1`
- capsule_schema: `2`
- dispatch_state: `CLOSED`
- planning_source: `docs/tasks/TASK-083.md`
- task_id: `TASK-083`
- attempt: `02`
- revision_reason: `changes_requested`
- priority: `P1`
- difficulty: `Low`
- required_planning_lookup: `none`

## 本轮唯一目标

同步同一个冒烟测试的选手列表与启用开关数，重新取得完整窗口证据。

## 本轮验收切片

1. 只将 `test/e2e/smoke.ts` 中固定窗口选手列表的 `kimi` 后补上 `claude-opus` 和 `claude-sonnet` 两项。
2. 将同一段的 `启用` 开关预期从 9 改为 11。保持精确比较和所有其他断言。

## 已确认事实（禁止重新推导）

- 负责人重跑最新真实窗口，四组通过，主烟测通过首轮桥名单后推进至选手名单。实际名单只比旧期望多两项 Claude Code，在 `src/core/roster.ts` 已有登记。
- 当前的首轮桥接口预期和 TASK-043 的所有改动均保留。

## Active findings

- `F-01`：同一冒烟在选手名单上用了早于 Claude Code 接入的旧预期，导致后续窗口验收走不到。

## 源码锚点（最多 5 个）

1. `test/e2e/smoke.ts` — 选手设置的固定名单和开关数。
2. `src/core/roster.ts` — 已有 Claude Code 的两席，只读核对。

## 修改白名单

- `test/e2e/smoke.ts`
- max_modified_files: `1`

## 明确非目标

修改实际选手、策略、产品实现或其它测试措施。

## 定向验证（最多 5 条）

1. `git diff --check -- test/e2e/smoke.ts` — 通过，窗口由负责人本机验证。

## 禁止验证

不启动真实窗口和模型，不联网。

## 已知基线失败

只确认了名单差异。其它主烟测后续步骤尚未跑到。

## 单次执行预算

- budget_mode: `prompt_soft`
- soft_timebox_minutes: `10`
- soft_call_limit: `8`
- runner_limit_reference: `none`
- max_correction_rounds: `1`
- on_budget_stop: `return partial + checkpoint; do not claim completed or blocked`

## 停止条件

实际名单与胶囊不符或需要改其它文件时报告。

## 精简 Implementation Report（固定格式）

- outcome: `completed | partial | blocked`
- handoff: `none | checkpoint`
- stop_reason: 停止原因或 `none`
- workspace_branch: 绝对路径和分支
- changed_files: 仅列路径
- completed_scope: 修改的固定期望
- remaining_gaps: 具体缺口或 `none`
- anchors_touched: 符号与测试名
- verification: 命令、`PASS | FAIL | NOT_RUN` 和 `latest_code_covered: yes | no`
- active_findings: `none`
- scope_or_baseline_notes: 新事实
