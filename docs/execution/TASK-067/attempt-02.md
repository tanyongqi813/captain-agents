# Execution Capsule — TASK-067 / attempt-02

- handoff_contract: `1`
- capsule_schema: `2`
- dispatch_state: `CLOSED`
- planning_source: `docs/tasks/TASK-067.md`
- task_id: `TASK-067`
- attempt: `02`
- revision_reason: `checkpoint_resume`
- priority: `P1`
- difficulty: `Medium`
- required_planning_lookup: `none`

## 本轮唯一目标
只更新 `test/models-discovery.test.ts` 第 150 行这一处断言，让它反映有意的变化：关闭的 Claude 两位选手留在运行中的名单里。

## 本轮验收切片
- 第 150 行现在是 `assert.deepEqual(keptWhos, ['deepseek-flash']);`。这个测试把 codex、grok、cursor、kimi 的模型全部撤掉、只留 deepseek-flash，再验证“撤掉最后一位”被拒绝，最后检查运行中的名单 `keptWhos` 没变。
- Claude 的两位选手（`claude-opus`、`claude-sonnet`）是固定名单，不参与模型保留，缺省关闭但仍在名单里，所以期望值要加上它们。顺序按 `keptWhos` 的实际顺序（来自 `whos` 的顺序），不要排序。
- 测试原意不变：保存被拒绝后，名单和 `config.json` 都保持原样。同一测试的其他断言不要动。

## 已确认事实（禁止重新推导）
- 负责人已决定更新这一行（复审记录 `docs/reviews/TASK-067/attempt-01.md`）。
- 上一轮实现已审阅合格，不要改 `src/` 下的任何文件。

## Active findings
- none

## 源码锚点（最多 5 个）
1. `test/models-discovery.test.ts` — 第 139～151 行。
2. `src/core/roster.ts` — `whos`、`keptWhos`（只读，确认顺序）。

## 修改白名单
- `test/models-discovery.test.ts`
- max_modified_files: `1`

## 明确非目标
不改其他测试、不改产品代码；不提交、不 push、不用 `git stash`，不联网。

## 定向验证（最多 5 条）
1. `XAGENTS_HOME=$(mktemp -d) node --test --test-timeout=180000 test/models-discovery.test.ts test/claude-worker.test.ts`

## 禁止验证
不运行 build、e2e。全量测试由负责人复审时跑。

## 已知基线失败
- 无。

## 单次执行预算
- budget_mode: `prompt_soft`
- soft_timebox_minutes: `15`
- soft_call_limit: `10`
- runner_limit_reference: `none`
- max_correction_rounds: `1`
- on_budget_stop: `return partial + checkpoint; do not claim completed or blocked`

## 停止条件
- 改完这一行测试仍然失败，并且原因不是 Claude 两位选手：停下，写清实际的名单内容。

## 精简 Implementation Report（固定格式）
- outcome: `completed | partial | blocked`
- handoff: `none | checkpoint`
- stop_reason: 记录停止原因
- workspace_branch: 记录工作区与分支
- changed_files: 列出改动文件
- completed_scope: 贴出改前、改后的那一行
- remaining_gaps: 记录剩余缺口
- anchors_touched: 列出代码锚点
- verification: `latest_code_covered`
  逐条记录命令、PASS/FAIL/NOT_RUN 与最新代码是否已覆盖。
- active_findings: 记录发现项状态
- scope_or_baseline_notes: 记录范围或基线变化
