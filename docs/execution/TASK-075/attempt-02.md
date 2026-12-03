# Execution Capsule — TASK-075 / attempt-02

- handoff_contract: `1`
- capsule_schema: `2`
- dispatch_state: `CLOSED`
- planning_source: `docs/tasks/TASK-075.md`
- task_id: `TASK-075`
- attempt: `02`
- revision_reason: `changes_requested`
- priority: `P1`
- difficulty: `Medium`
- required_planning_lookup: `none`

## 本轮唯一目标

拒绝权威校验未放行的候选和语义残缺的草稿边界，保留其余只读选择规则。

## 本轮验收切片

1. `READY` 必须是同一个 `assembleHandoff(files).dispatchable` 中的任务。保留可解释的拒绝原因，不自建或减免权威错误。当前轮有任意已经生效的审查记录也不能作为未审的新轮次重用。明确属于另一个任务的历史审查诊断仍不会阻挡候选。
2. `DRAFT` 不从坏事实猜边界。修改上限必须完整匹配十进制整数。可修改列表每一个条目都必须能解释成指定的相对文件；混杂未引用的路径、缺配对反引号或无效分隔时整项拒绝。候选自己的 Spec 契约不齐或有错误不得给出可继续的草稿结果。
3. 新增用例覆盖本轮反例；明确保留现有排序、待前置、无写入和锚点证据。

## 已确认事实（禁止重新推导）

- 第一轮 `inspectCandidate` 不读 `report.dispatchable`，`taskProblems` 忽略同任务旧轮次审查错误，`globalBlock` 也过滤了无归属的审查错误。第一轮测试显式断言权威可派发集合为空却返回 selected，需按上面要求纠正。`assembleHandoff` 本来能隔离其他明确有归属的局部诊断。
- `strictBoundary` 只抓反引号片段与数字开头，导致半句会被吞。例如合法文件后附未引用的越界项，或把 10.5 当 10。DRAFT 只过滤部分 diagnostic，漏掉自身契约字段和章节缺失。保持已有宽松解析行为。
- 负责人批准仅改本任务新建测试中与 F-01/F-02 冲突的预期和夹具。原来的其他任务用例及受保护断言保持。

## Active findings

- `F-01`：验收 2，返回选中 READY 时现有平台却明确判定不可派发，会绕过正式自动队列的规划准入。
- `F-02`：验收 2，草稿的非法边界或不完整契约可被悄悄当作完整事实，后续会自动消耗执行授权并改变规划状态。

## 源码锚点（最多 5 个）

1. `src/core/queue-planning.ts` — `inspectCandidate`、`globalBlock`、`taskProblems`。
2. `src/core/task-plan.ts` — `assembleHandoff`、`strictBoundary`。
3. `test/queue-planning.test.ts` — 历史审查、严格事实和完整草稿夹具。

## 修改白名单

- `src/core/queue-planning.ts`
- `src/core/task-plan.ts`
- `test/queue-planning.test.ts`
- max_modified_files: `3`

## 明确非目标

只改 F-01/F-02。保持已有 `assembleHandoff` 的资格规则、手动派发与历史兼容，不增加其他准入规则，不写真实规划，不接自动启动。

## 定向验证（最多 5 条）

1. `XAGENTS_HOME=$(mktemp -d /tmp/captain-lead/075-targeted.XXXXXX) node --test --test-timeout=180000 test/queue-planning.test.ts` — 核对两项回归。
2. `XAGENTS_HOME=$(mktemp -d /tmp/captain-lead/075-ts.XXXXXX) npm run typecheck` — 通过。

## 禁止验证

设置 `TMPDIR=/tmp/captain-lead`。不运行全量、构建、窗口、联网、真实配置和真实选手。禁止删除文件或目录、改工作区 Git 历史。

## 已知基线失败

第一轮定向用例与类型检查通过，但定向断言没有证明上述反例。

## 单次执行预算

- budget_mode: `prompt_soft`
- soft_timebox_minutes: `22`
- soft_call_limit: `16`
- runner_limit_reference: `none`
- max_correction_rounds: `1`
- on_budget_stop: `return partial + checkpoint; do not claim completed or blocked`

## 停止条件

需要触碰生产授权、修改白名单外或改受保护断言时，停止并报告。

## 精简 Implementation Report（固定格式）

- outcome: `completed | partial | blocked`
- handoff: `none | checkpoint`
- stop_reason: 停止原因或 `none`
- workspace_branch: `[绝对路径] @ [分支]`
- changed_files: 仅列路径
- completed_scope: 可见结果和测试
- remaining_gaps: 具体缺口或 `none`
- anchors_touched: 符号与测试名
- verification: 命令、`PASS | FAIL | NOT_RUN` 与 `latest_code_covered: yes | no`
- active_findings: `F-01` 和 `F-02` 的结论
- scope_or_baseline_notes: 只写新事实
