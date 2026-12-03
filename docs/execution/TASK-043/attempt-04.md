# Execution Capsule — TASK-043 / attempt-04

- handoff_contract: `1`
- capsule_schema: `2`
- dispatch_state: `CLOSED`
- planning_source: `docs/tasks/TASK-043.md`
- task_id: `TASK-043`
- attempt: `04`
- revision_reason: `changes_requested`
- priority: `P1`
- difficulty: `High`
- required_planning_lookup: `none`

## 本轮唯一目标

恢复旧手动纠偏丢会话后的既有审核和派发路径，同时保留已验证的队列纠偏入口。

## 本轮验收切片

1. `dispatchClaimedWriter` 根据已读到的可信运行登记分流。存在 `run.queue` 才调用 `dispatchClaimedQueueWriter`。没有队列领取的原调用继续使用 `dispatch` 及已经存在的锁、证据、脏文件检查。
2. 只改这一处选择。定向复跑现有冷重读换写手、替换负责人锁令牌、重复启动拒绝和新队列换写手用例。禁止放宽测试断言。

## 已确认事实（禁止重新推导）

- 第三轮临时替身和复审通过 88 项定向，类型和构建以及 5 项真实窗口都已通过。F-01、F-02 已解决。
- 全量复跑才覆盖 `test/lead-runtime.test.ts` 的正常纠偏隐含路径。当前 `dispatchClaimedWriter` 对所有运行调用队列专用派发，专用入口正确拒绝没有队列记录的调用。应在原共同调用处选择，不能放松队列专用闸门。

## Active findings

- `F-03`：兼容要求及验收 4。无队列登记的旧纠偏跑错派发入口，复用已经验收的旧流程失败。

## 源码锚点（最多 5 个）

1. `src/core/autopilot-engine-services.ts` — `dispatchClaimedWriter`。
2. `src/core/dispatch.ts` — 只读核对两个派发入口。
3. `test/lead-runtime.test.ts` — 既有纠偏受控派发。
4. `test/queue-runtime.test.ts` — 新队列纠偏。

## 修改白名单

- `src/core/autopilot-engine-services.ts`
- max_modified_files: `1`

## 明确非目标

改派发闸门、队列运行、测试、其它模块或现有决定记录。

## 定向验证（最多 5 条）

1. `XAGENTS_HOME=$(mktemp -d /tmp/captain-lead/043-tests.XXXXXX) node --test --test-timeout=180000 --test-name-pattern='正常纠偏|负责人复核' test/lead-runtime.test.ts test/queue-runtime.test.ts` — 通过。
2. `XAGENTS_HOME=$(mktemp -d /tmp/captain-lead/043-types.XXXXXX) npm run typecheck` — 通过。

## 禁止验证

不运行真实选手、真实窗口、全量或联网，不改实际登记。

## 已知基线失败

第三轮旧手动纠偏相关失败，见 F-03。其他验证由负责人随后复跑。

## 单次执行预算

- budget_mode: `prompt_soft`
- soft_timebox_minutes: `10`
- soft_call_limit: `10`
- runner_limit_reference: `none`
- max_correction_rounds: `1`
- on_budget_stop: `return partial + checkpoint; do not claim completed or blocked`

## 停止条件

要修改此处之外的文件或改变主要权限约定时报告。

## 精简 Implementation Report（固定格式）

- outcome: `completed | partial | blocked`
- handoff: `none | checkpoint`
- stop_reason: 停止原因或 `none`
- workspace_branch: 绝对路径和分支
- changed_files: 仅列路径
- completed_scope: 分流行为
- remaining_gaps: 具体缺口或 `none`
- anchors_touched: 符号与测试名
- verification: 命令、`PASS | FAIL | NOT_RUN` 和 `latest_code_covered: yes | no`
- active_findings: `none`
- scope_or_baseline_notes: 新事实
