# Execution Capsule — TASK-071 / attempt-01

- handoff_contract: `1`
- capsule_schema: `2`
- dispatch_state: `CLOSED`
- planning_source: `docs/tasks/TASK-071.md`
- task_id: `TASK-071`
- attempt: `01`
- revision_reason: `initial`
- priority: `P1`
- difficulty: `Low`
- required_planning_lookup: `none`

## 本轮唯一目标

把两项旧设置回归的完整对象预期补上已经通过复审的新缺省字段。

## 本轮验收切片

- `test/d3-core.test.ts` 的“读一次设置不建锁”和“设置默认开启”共有五处完整设置对象的预期。仅在这些对象加入 `defaultLead: 'codex-6-2-sol:high'`，相关两项通过。原测试流程、其它字段和断言保留。

## 已确认事实（禁止重新推导）

- 新旧配置未写入 `defaultLead` 时，`readSettings()` 返回初始值 `codex-6-2-sol:high`。空配置、部分并发写入和现有坏文件用例都未提供这个字段，预期应读到初始值。
- 负责人隔离外的 TASK-062 全量测试中，两项均在精确对象对比报出多一个 `defaultLead`。负责人已在 TASK-062 复审记录批准本轮只加此预期。

## Active findings

- none

## 源码锚点（最多 5 个）

1. `test/d3-core.test.ts` — “读一次设置不建锁，也不动登记处目录里的任何文件”与“设置默认开启；部分写入、并发修改和旧颜色兼容，保留未知配置；损坏可恢复”。
2. `src/core/settings.ts` — `initialDefaultLead` 和 `settings`，只读。

## 修改白名单

- `test/d3-core.test.ts`
- max_modified_files: `1`

## 明确非目标

- 实现及其他测试不改。完整对象核对、目录不写、并发更新、非法设置和坏文件恢复断言均保留。禁止用部分匹配代替完整对象核对。

## 定向验证（最多 5 条）

1. `XAGENTS_HOME=$(mktemp -d) node --test --test-timeout=180000 --test-name-pattern='读一次设置不建锁|设置默认开启' test/d3-core.test.ts` — 两项通过。

## 禁止验证

- 禁止运行全量、构建、界面或窗口冒烟，负责人统一复跑。只用临时登记目录和本地替身。

## 已知基线失败

- 两项定向旧预期因缺少 `defaultLead` 失败，本轮处理。全量另有 TASK-058 通道探测回收问题。

## 单次执行预算

- budget_mode: `prompt_soft`
- soft_timebox_minutes: `12`
- soft_call_limit: `10`
- runner_limit_reference: `none`
- max_correction_rounds: `1`
- on_budget_stop: `return partial + checkpoint; do not claim completed or blocked`

## 停止条件

- 若还有与 `defaultLead` 无关的差异、需要改其它断言或超出白名单，保留现场并报告。

## 精简 Implementation Report（固定格式）

- outcome: `completed | partial | blocked`
- handoff: `none | checkpoint`
- stop_reason: `none | soft_budget | runner_limit | context_limit | external_decision | permission | scope_conflict`
- workspace_branch: `[绝对路径] @ [分支]`
- changed_files: 仅列路径
- completed_scope: 五处预期及旧检查保留情况
- remaining_gaps: 具体缺口或 `none`
- anchors_touched: 仅列测试名
- verification: 命令、`PASS | FAIL | NOT_RUN` 与 `latest_code_covered: yes | no`
- active_findings: `none` 或逐条列出
- scope_or_baseline_notes: 只写新事实
