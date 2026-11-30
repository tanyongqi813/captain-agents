# Execution Capsule — TASK-053 / attempt-01

- handoff_contract: `1`
- capsule_schema: `2`
- dispatch_state: `CLOSED`
- planning_source: `docs/tasks/TASK-053.md`
- task_id: `TASK-053`
- attempt: `01`
- revision_reason: `initial`
- priority: `P1`
- difficulty: `Low`
- required_planning_lookup: `none`

## 本轮唯一目标
只修测试，让 `npm test` 和 `npm run test:ui` 在当前主仓全绿。

## 本轮验收切片
- `test/architecture.test.ts`「应用和核心源代码不使用显式 any」：扫描器把 `src/core/deepseek-catalog-loop.ts` 里的 `AbortSignal.any(...)` 方法调用误判成显式 any。修扫描器的匹配规则，不改源码；新增反例，证明真正的 `: any`、`as any`、`<any>` 仍被拦住。
- `test/ui/bridge.test.tsx`「桥只开放白名单…」：期望列表少了 5 个已经存在的桥方法。按 `app/preload/index.ts` 实际暴露的方法补齐，保持逐一完全相等的断言。
- `test/execution-guard-runner.test.ts`「真实runner假进程持续输出仍按请求停A…B继续且无重派」：单独跑能通过，并发负载下 `B` 的 tick 没增长就判失败。把固定时间判断改成有上限的轮询等待（例如最多 10 秒，等到 tick 增长为止），断言含义不变。

## 已确认事实（禁止重新推导）
- 2026-11-30 负责人在沙箱外复跑：上面三项在全量或并发时失败；`execution-guard-runner` 单独跑两次都通过。
- 在隔离环境里 `ps` 会报 EPERM，`execution-guard*` 有几项会因此失败，那不是本任务要修的。如果你的环境也这样，在报告里注明，不要为此改测试。

## Active findings
- none

## 源码锚点（最多 5 个）
1. `test/architecture.test.ts` — 显式 any 扫描器。
2. `test/ui/bridge.test.tsx` — 桥白名单期望列表。
3. `test/execution-guard-runner.test.ts` — B 继续运行的断言。
4. `app/preload/index.ts` — 只读参考，不改。

## 修改白名单
- `test/architecture.test.ts`
- `test/ui/bridge.test.tsx`
- `test/execution-guard-runner.test.ts`
- max_modified_files: `3`

## 明确非目标
不改 `src/`、`app/` 下任何产品代码；不放宽任何架构规则；不提交、不 push、不用 `git stash`。

## 定向验证（最多 5 条）
1. `XAGENTS_HOME=$(mktemp -d) node --test test/architecture.test.ts`
2. `npx vitest run test/ui/bridge.test.tsx`
3. `XAGENTS_HOME=$(mktemp -d) node --test test/execution-guard-runner.test.ts`（隔离环境里 `ps` 不可用时记 NOT_RUN 并说明）
4. `npm run typecheck`

## 禁止验证
不运行 build、e2e，不做真实外部调用。

## 已知基线失败
- 上面三项。

## 单次执行预算
- budget_mode: `prompt_soft`
- soft_timebox_minutes: `30`
- soft_call_limit: `25`
- runner_limit_reference: `none`
- max_correction_rounds: `1`
- on_budget_stop: `return partial + checkpoint; do not claim completed or blocked`

## 停止条件
- 要让测试通过就必须改产品代码：停下来，写清楚原因。

## 精简 Implementation Report（固定格式）
- outcome: `completed | partial | blocked`
- handoff: `none | checkpoint`
- stop_reason: 记录停止原因
- workspace_branch: 记录工作区与分支
- changed_files: 列出改动文件
- completed_scope: 记录已完成范围
- remaining_gaps: 记录剩余缺口
- anchors_touched: 列出代码锚点
- verification: `latest_code_covered`
  逐条记录命令、PASS/FAIL/NOT_RUN 与最新代码是否已覆盖。
- active_findings: 记录发现项状态
- scope_or_baseline_notes: 记录范围或基线变化
