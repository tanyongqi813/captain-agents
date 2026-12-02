# Execution Capsule — TASK-072 / attempt-03

- handoff_contract: `1`
- capsule_schema: `2`
- dispatch_state: `CLOSED`
- planning_source: `docs/tasks/TASK-072.md`
- task_id: `TASK-072`
- attempt: `03`
- revision_reason: `changes_requested`
- priority: `P1`
- difficulty: `Medium`
- required_planning_lookup: `none`

## 本轮唯一目标

失败后的权威回读期间，新的设置请求不会丢失、滞留或混进后续无关保存。

## 本轮验收切片

- 保留现有串行保存、真实落盘读回及失败提醒。回读尚未返回时，不能把新改动乐观显示后留在 `queued.current`。可以在这段失败恢复期间明确禁用设置输入并在 `save` 层挡住事件；或保证新改动确实按顺序保存并具有正确反馈。一次失败的补丁不得重发。
- 补延迟回读的回归测试：首次保存报错，回读未决，尝试改另一档，恢复后再改无关设置，确认不存在埋在下一次保存里的停手模式。原来的正常保存队列、落盘前失败、落盘后失败和回读失败断言都保留。

## 已确认事实（禁止重新推导）

- 第二轮 F-01 已修：保存拒绝后会 `getSettings`，读成功显示实际档位，读失败明确未确认并禁用停滞选择。现有三条新增测试均通过。
- 第二轮 `save` 在 `catch` 中清空 `queued.current`，再等待 `getSettings()`。如果此时有另一次 `save`，会先合并补丁并共享旧 `saving.current`。旧 promise 随回读结束而返回，未再处理新补丁。复现只需一个未决 get，不需 Electron 或真实设置。

## Active findings

- `F-02`：对应 TASK-072 验收 1。回读阶段遗留档位补丁会在下一次无关设置保存时被悄悄写入，造成延迟启用试行停手或丢失关停意图。

## 源码锚点（最多 5 个）

1. `app/renderer/components/Settings.tsx` — `save`、`queued`、`saving` 和失败回读阶段。
2. `test/ui/settings-workers.test.tsx` — 延迟保存和停滞档位回读的用例。

## 修改白名单

- `app/renderer/components/Settings.tsx`
- `test/ui/settings-workers.test.tsx`
- max_modified_files: `2`

## 明确非目标

只修 F-02，维持三档及说明、F-01 回读和旧用例。任务详情、运行策略和 IPC 保留。

## 定向验证（最多 5 条）

1. `XAGENTS_HOME=$(mktemp -d /tmp/captain-lead/072-ui.XXXXXX) npm run test:ui -- test/ui/settings-workers.test.tsx` — 覆盖回读未决时的改动和后续无关保存。
2. `XAGENTS_HOME=$(mktemp -d /tmp/captain-lead/072-ts.XXXXXX) npm run typecheck` — 通过。

## 禁止验证

执行者设置 `TMPDIR=/tmp/captain-lead`。定向替身之外不跑全量、构建、联网、真实窗口、账户或选手。禁止删除文件、目录或运行会丢改动的 Git 命令。

## 已知基线失败

第二轮定向 18/18、类型检查通过；现有测试没有回读期间的新设置请求。

## 单次执行预算

- budget_mode: `prompt_soft`
- soft_timebox_minutes: `18`
- soft_call_limit: `14`
- runner_limit_reference: `none`
- max_correction_rounds: `1`
- on_budget_stop: `return partial + checkpoint; do not claim completed or blocked`

## 停止条件

需要改白名单外、旧回归断言、权限或依赖时停止报告。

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
- active_findings: `F-02` 解决状态
- scope_or_baseline_notes: 只写新事实
