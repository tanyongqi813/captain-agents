# Execution Capsule — TASK-083 / attempt-01

- handoff_contract: `1`
- capsule_schema: `2`
- dispatch_state: `CLOSED`
- planning_source: `docs/tasks/TASK-083.md`
- task_id: `TASK-083`
- attempt: `01`
- revision_reason: `initial`
- priority: `P1`
- difficulty: `Low`
- required_planning_lookup: `none`

## 本轮唯一目标

让原窗口冒烟的精确桥方法枚举覆盖先前已接受的五个接口。

## 本轮验收切片

1. 只改 `test/e2e/smoke.ts` 中 `Object.keys(window.xa).sort()` 的固定期望列表。新增 `deepseekCatalogConsent`、`setDeepseekCatalogConsent`、`queueConsentRead`、`queueConsentRecord`、`queueConsentRevoke`，按顺序放入。
2. 保留精确等值比较和所有现有条目。不要从 app 导出或运行时接口生成期望，不要改现有断言的条件，不新增其他测试。

## 已确认事实（禁止重新推导）

- 已确切检查 `app/preload/index.ts` 及独立本机窗口枚举。五项均来自此前已接受的桥变更，TASK-043 没有改预加载接口清单。
- Node 24 复核副本实际构建通过，真实窗口 4/5 通过。失败出在此精确名单比对。负责人会复验真实窗口，执行者只需按白名单改动。

## Active findings

- none

## 源码锚点（最多 5 个）

1. `test/e2e/smoke.ts` — 桥方法白名单断言。
2. `app/preload/index.ts` — 只读核对五个已批准的接口。

## 修改白名单

- `test/e2e/smoke.ts`
- max_modified_files: `1`

## 明确非目标

生产代码、渲染器隔离、任意新增的预加载桥方法和其他验收步骤。

## 定向验证（最多 5 条）

1. `git diff --check -- test/e2e/smoke.ts` — 通过。

## 禁止验证

不启动真实窗口和模型，不联网。负责人将在本机用替身重新验收。

## 已知基线失败

冒烟精确接口名单缺这五项，其余四组窗口用例通过。

## 单次执行预算

- budget_mode: `prompt_soft`
- soft_timebox_minutes: `10`
- soft_call_limit: `8`
- runner_limit_reference: `none`
- max_correction_rounds: `1`
- on_budget_stop: `return partial + checkpoint; do not claim completed or blocked`

## 停止条件

实际桥方法与报告不符或要修改现有安全断言时报告。

## 精简 Implementation Report（固定格式）

- outcome: `completed | partial | blocked`
- handoff: `none | checkpoint`
- stop_reason: 停止原因或 `none`
- workspace_branch: 绝对路径和分支
- changed_files: 仅列路径
- completed_scope: 添加的确切条目
- remaining_gaps: 具体缺口或 `none`
- anchors_touched: 符号与测试名
- verification: 命令、`PASS | FAIL | NOT_RUN` 和 `latest_code_covered: yes | no`
- active_findings: `none`
- scope_or_baseline_notes: 新事实
