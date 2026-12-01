# Execution Capsule — TASK-063 / attempt-01

- handoff_contract: `1`
- capsule_schema: `2`
- dispatch_state: `CLOSED`
- planning_source: `docs/tasks/TASK-063.md`
- task_id: `TASK-063`
- attempt: `01`
- revision_reason: `initial`
- priority: `P1`
- difficulty: `Low`
- required_planning_lookup: `none`

## 本轮唯一目标
让两项进程回收测试在全量 `npm test` 下稳定通过，只改测试；如果查下来是产品代码真的回收不干净，就停下报告。

## 本轮验收切片
- `test/channel-probe.test.ts`「回收自己启动的子孙：超时和父进程先正常退出均不遗留」：全量时失败在 `assert.equal(alive(pid), false, …)`，子孙进程在最多 40×25ms≈1 秒的等待后还活着。
- `test/channel-probe-bounded-fixture.test.ts`「外层SIGTERM取消后先回收再删除目录」：全量时失败在 `gone(c)` 里的 `assert.rejects`（Missing expected rejection），回收完成后要删除的东西还在。
- 两项单独跑都稳定通过，两次全量都失败。
- 先判断原因：
  - 负载高时操作系统回收得慢 → 把等待改成有上限的轮询，例如最多 10 秒，等到条件成立为止。断言含义不变，仍然要证明子孙进程被回收、目录在回收之后才删除。
  - 等到 10 秒仍然失败，说明产品代码在负载下确实没回收干净 → 不改测试，停下，在报告里写清证据。

## 已确认事实（禁止重新推导）
- 2026-11-30 负责人在隔离外跑了两次全量，这两项都失败，其余 1484 项通过；单独跑三次都是 14/14 通过。
- 隔离环境里 `ps` 可能报 EPERM；这两项用的是 `alive(pid)`，不依赖 `ps`。

## Active findings
- none

## 源码锚点（最多 5 个）
1. `test/channel-probe.test.ts` — 第 52 行附近的用例。
2. `test/channel-probe-bounded-fixture.test.ts` — 第 51 行附近的用例和 `gone` 辅助函数。
3. `src/core/channel-probe.ts`、`src/core/channel-probe-bounded-fixture.ts` — 只读，用来判断原因。

## 修改白名单
- `test/channel-probe.test.ts`
- `test/channel-probe-bounded-fixture.test.ts`
- max_modified_files: `2`

## 明确非目标
- 不改任何产品代码，不删用例，不放宽断言含义。
- 不提交、不 push、不用 `git stash`，不联网。

## 定向验证（最多 5 条）
1. `XAGENTS_HOME=$(mktemp -d) node --test test/channel-probe.test.ts test/channel-probe-bounded-fixture.test.ts`
2. 制造负载再跑一次，例如同时跑 `XAGENTS_HOME=$(mktemp -d) node --test test/lead-runtime.test.ts` 和上一条。
3. `npm run typecheck`

## 禁止验证
不运行 build、e2e。全量 `npm test` 由负责人复审时跑。

## 已知基线失败
- 就是这两项。

## 单次执行预算
- budget_mode: `prompt_soft`
- soft_timebox_minutes: `30`
- soft_call_limit: `25`
- runner_limit_reference: `none`
- max_correction_rounds: `1`
- on_budget_stop: `return partial + checkpoint; do not claim completed or blocked`

## 停止条件
- 有上限的等待也救不回来，或必须改产品代码：停下，写清楚证据。

## 精简 Implementation Report（固定格式）
- outcome: `completed | partial | blocked`
- handoff: `none | checkpoint`
- stop_reason: 记录停止原因
- workspace_branch: 记录工作区与分支
- changed_files: 列出改动文件
- completed_scope: 两项各自的原因和改法
- remaining_gaps: 记录剩余缺口
- anchors_touched: 列出代码锚点
- verification: `latest_code_covered`
  逐条记录命令、PASS/FAIL/NOT_RUN 与最新代码是否已覆盖。
- active_findings: 记录发现项状态
- scope_or_baseline_notes: 记录范围或基线变化
