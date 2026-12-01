# Execution Capsule — TASK-061 / attempt-04

- handoff_contract: `1`
- capsule_schema: `2`
- dispatch_state: `CLOSED`
- planning_source: `docs/tasks/TASK-061.md`
- task_id: `TASK-061`
- attempt: `04`
- revision_reason: `changes_requested`
- priority: `P1`
- difficulty: `High`
- required_planning_lookup: `none`

## 本轮唯一目标
修好 F-04，并补交上一轮因额度用完而没交的报告。其他都已通过，不要再动。

## 本轮验收切片
- F-04：`src/core/settings.ts` 第 322 行附近的“至少保留一位选手，请先保留另一位。”检查，目前对全部选手计数，缺省关闭的两位 Claude 被算作“还留着”，导致 `test/models-discovery.test.ts` 第 139、349 行两项“至少保留一位”的拒绝不再触发。修法要求：主人实际用不了的选手（缺省关闭、没有被主人打开的 Claude）不能让这条保护失效；已有通道的行为必须和改动前完全一样。先确认根因，再选最小改法（例如这条检查不算“缺省关闭且主人没打开”的选手），并在报告里说明为什么这样改不影响其他通道。
- `test/models-discovery.test.ts` 一个字都不许改。必要时在 `test/claude-worker.test.ts` 补一条：Claude 关着时，撤掉其他所有选手会被拒绝；Claude 被主人打开后，可以只留它。
- 报告：上一轮 Codex 额度用完，没交报告。本轮报告要把 attempt-02、03 的改动一起交代：F-01～F-06 逐条写根因和改法；C 组每处测试更新写“原期望 → 新期望 → 为什么是有意变化”（看 `git diff` 即可）。

## 已确认事实（禁止重新推导）
- 负责人 2026-12-01 隔离外复跑：类型检查通过；界面测试 379/379；定向验证 1、2 合跑 268/272，只有 F-04 的两项失败。`autopilot-engine`、`limits`、`dispatch-advice`、`quota`、`claude-worker` 都已通过。
- `test/autopilot-engine.test.ts`、`test/limits.test.ts`、`test/models-discovery.test.ts`、`test/dispatch-advice.test.ts` 至今没被改过，继续保持。

## Active findings
- `F-04`: “至少保留一位选手”的检查把缺省关闭的 Claude 也算作还留着。

## 源码锚点（最多 5 个）
1. `src/core/settings.ts` — 第 300～330 行，保留模型和“至少保留一位”的检查。
2. `src/core/policy.ts` — `effectiveWorkers`、`defaults`（只读参考，Claude 缺省关闭的来源）。
3. `test/models-discovery.test.ts` — 第 139、349 行（只读）。

## 修改白名单
- `src/core/settings.ts`
- `test/claude-worker.test.ts`
- max_modified_files: `2`

## 明确非目标
- 不改 `test/models-discovery.test.ts` 和其他三个受保护的测试；不改上一轮已通过的代码。
- 不放宽任何规则；不读 `~/.claude`，不启动真实 `claude`，不联网。
- 不提交、不 push、不用 `git stash`。

## 定向验证（最多 5 条）
1. `XAGENTS_HOME=$(mktemp -d) node --test --test-timeout=180000 test/models-discovery.test.ts test/claude-worker.test.ts test/policy.test.ts test/listed.test.ts`
2. `npm run typecheck`

## 禁止验证
不运行 build、e2e。全量测试由负责人复审时跑。

## 已知基线失败
- `channel-probe-bounded-fixture`、`channel-probe` 在高负载下的失败（TASK-058）。

## 单次执行预算
- budget_mode: `prompt_soft`
- soft_timebox_minutes: `30`
- soft_call_limit: `30`
- runner_limit_reference: `none`
- max_correction_rounds: `1`
- on_budget_stop: `return partial + checkpoint; do not claim completed or blocked`

## 停止条件
- 修 F-04 需要改白名单外的文件，或者需要改受保护的测试：停下，写清根因。

## 精简 Implementation Report（固定格式）
- outcome: `completed | partial | blocked`
- handoff: `none | checkpoint`
- stop_reason: 记录停止原因
- workspace_branch: 记录工作区与分支
- changed_files: 本轮改动，以及 attempt-02、03 的改动清单
- completed_scope: F-01～F-06 逐条根因和改法；C 组测试更新逐处说明
- remaining_gaps: 记录剩余缺口
- anchors_touched: 列出代码锚点
- verification: `latest_code_covered`
  逐条记录命令、PASS/FAIL/NOT_RUN 与最新代码是否已覆盖。
- active_findings: 记录发现项状态
- scope_or_baseline_notes: 记录范围或基线变化
