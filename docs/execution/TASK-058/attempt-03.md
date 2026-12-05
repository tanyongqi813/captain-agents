# Execution Capsule — TASK-058 / attempt-03

- handoff_contract: `1`
- capsule_schema: `2`
- dispatch_state: `CLOSED`
- planning_source: `docs/tasks/TASK-058.md`
- task_id: `TASK-058`
- attempt: `03`
- revision_reason: `changes_requested`
- priority: `P2`
- difficulty: `Medium`
- required_planning_lookup: `none`

## 本轮唯一目标

两条既有测试复用新的生产时钟入口和经批准的桌面桥名单。

## 本轮验收切片

1. `test/channel-probe-spawn-consent.test.ts` 的“消费后异步准备跨过有效期，实际spawn门拒绝且无选手”，删除 `runApprovedChannelProbe` 调用末尾的 `1000`。模拟的 Date.now、令牌签发时间 1000、跨过到期的时间、无出发文件及消费状态断言全部保持。
2. `test/e2e/smoke.ts` 的 `Object.keys(window.xa).sort()` 精确名单在 `autopilotStop` 和 `chatCreate` 之间增添 `channelProbe`。保持精确等值比较及其余全部方法。

## 已确认事实（禁止重新推导）

- 新核心只在显式传时间时用独立测试时钟；准备阶段到期要验证生产入口，调用时不传时间，原模拟仍可观察延迟后过期。
- 底层窗口已有受保护的 `channelProbe`，负责人本机验证通过。窗口冒烟唯一差异是未同步这个方法名。

## Active findings

- `F-02`：旧到期测试把人工注入的固定值误当生产时钟。
- `F-03`：精确窗口桥名单缺正在使用的已批准入口。

## 源码锚点（最多 5 个）

1. `test/channel-probe-spawn-consent.test.ts` — 异步准备跨过有效期的调用。
2. `test/e2e/smoke.ts` — `Object.keys(window.xa).sort()`。

## 修改白名单

- `test/channel-probe-spawn-consent.test.ts`
- `test/e2e/smoke.ts`
- max_modified_files: `2`

## 明确非目标

不改生产代码、受保护测试、既有断言范围或任何其它名单。负责人复跑真实窗口。

## 定向验证（最多 5 条）

1. `XAGENTS_HOME=$(mktemp -d) node --test --test-timeout=180000 test/channel-probe-spawn-consent.test.ts`
2. `git diff --check`

## 禁止验证

不跑全量、构建、真实窗口或真实选手，不联网。

## 已知基线失败

- 仅本轮列出的两项。第一项在 Cursor 定向出现，第二项由负责人本机观察到。

## 单次执行预算

- budget_mode: `prompt_soft`
- soft_timebox_minutes: `10`
- soft_call_limit: `8`
- runner_limit_reference: `none`
- max_correction_rounds: `1`
- on_budget_stop: `return partial + checkpoint; do not claim completed or blocked`

## 停止条件

任何需要改生产代码或已通过断言的差异都先报告。

## 精简 Implementation Report（固定格式）

- outcome: `completed | partial | blocked`
- handoff: `none | checkpoint`
- stop_reason: 原因或 `none`
- workspace_branch: 绝对路径及分支
- changed_files: 仅路径
- completed_scope: 两处测试的同步结果
- remaining_gaps: 具体缺口或 `none`
- anchors_touched: 用例名
- verification: 命令、`PASS | FAIL | NOT_RUN`、`latest_code_covered: yes | no`
- active_findings: `F-02/F-03 → resolved/unresolved`
- scope_or_baseline_notes: 新事实
