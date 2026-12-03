# Execution Capsule — TASK-043 / attempt-03

- handoff_contract: `1`
- capsule_schema: `2`
- dispatch_state: `CLOSED`
- planning_source: `docs/tasks/TASK-043.md`
- task_id: `TASK-043`
- attempt: `03`
- revision_reason: `changes_requested`
- priority: `P1`
- difficulty: `High`
- required_planning_lookup: `none`

## 本轮唯一目标

收口两个正式接续边界。原写手退出且会话确实丢失时安全恢复。主人撤回已验收改动后停线并明确受影响任务。

## 本轮验收切片

1. 重现并修复 F-01。桌面队列授权有效且既有项目自动发布修正开关开启，已有真实匹配的前轮写手登记、已停进程、候选快照和原动作证据时，原会话不可取得不会立即停给主人。复用 TASK-045 的动作、项目领取、原候选、会话拒绝和新执行者路径。明确可证明没有启动时，原有有界退避照用。仍拒绝未知启动状态、违反联网或预算、归属不符、改动不能精确恢复。不改变旧手动路径对缺会话的处理。
2. 确认既有纠偏启动器触发的真实 `dispatchClaimedWriter` 接得到队列许可。该路径有已核对的 `dirtyAllow` 和 `verifiedPlanningState`，不能因队列初派的默认限制错误拒绝，也不能把它们放宽给普通调用。队列授权、原轮次 claim、项目唯一持有与预算最后一刻都有效。避免在已经合法持有的库锁或项目锁中重复锁自身。原会话续接和新写手都不得引入新权限或重复派发。
3. 新增端到端替身回归。可从负责人临时复核树取得失败夹具 `../task-043-review-043a01/test/queue-runtime.test.ts`，仅移植或重写最后的纠偏测试。覆盖原会话缺失后按同一运行/新轮次受控开始、通过复审、主工作区源文件原样以及重启只认领、不重复计数、不突破授权。旧 TASK-045 的不明启动证据继续拒绝。
4. 修复 F-02。按原内容核对确认某份补丁已进入新的授权 Git 起点时，保留项目绑定的已纳入凭证。后来授权分支通过 Git 回退移掉这份已纳入改动时，把它当成撤回处理，禁止又叠回来。原 Review Record 改成非通过、被撤回或消失的旧入口继续停线。只标明按冻结摘要实际继承该补丁、且自身未进入起点的下游任务需重做。用固定替身测试证明由「已纳入」到「新起点不含」会停线；未可靠观察过的未知状态按原冲突规则处理。不改 Git 历史和主人工作区。

## 已确认事实（禁止重新推导）

- 按主人 2026-12-03 的指示从 Codex 切换到 Cursor。第二轮退出码 143，已有会话分支、队列锁重入与派发边界的半成品留在工作树。先读实际变更，核对已有部分，接着完成 F-01 和 F-02。
- 首轮实现已接通新授权、DRAFT/READY、队列运行、验收快照与下一项。不要重写候选、权限、胶囊验证、补丁或桌面入口。
- 复核真实临时仓库路径失败，`startPlanningActionLocked` 的 normal 分支发现原写手没有会话时立即转 `needs_owner`，没有进入已经存在的 `structuredClaimedFallback`。只有经过严格的未启动与原候选绑定核对才能走该入口。
- `dispatchClaimedWriter` 自带两层证据和脏路径保护。现行 `dispatch` 的新队列限制检出任意 `dirtyAllow` 或 `verifiedPlanningState` 均拒绝，相关分支须协调。已持有登记锁与项目锁的调用点必须复用原持锁授权证据，不能移动锁序。

## Active findings

- `F-01`：验收 4，已核实原写手退出、候选仍可用且原会话缺失的队列纠偏，复核替身停到 `needs_owner`。
- `F-02`：验收 2 和 ADR-008 第 7 条。当通过状态仍在，但主人在 Git 新授权起点撤回先前已纳入的补丁时，现实现只看本次内容，会把该补丁放回待叠列表。

## 源码锚点（最多 5 个）

1. `src/core/autopilot-engine-planning.ts` — 修正动作领取与会话回退。
2. `src/core/autopilot-engine-services.ts` — `startByDispatch` 与已领取修正胶囊的真实派发。
3. `src/core/dispatch.ts` — 队列派发许可与既有通道。
4. `src/core/queue-runtime.ts` — 授权、预算与不同副本身份。
5. `test/queue-runtime.test.ts` — 首轮替身与断点。

## 修改白名单

- `src/core/autopilot-engine-planning.ts`
- `src/core/autopilot-engine-services.ts`
- `src/core/autopilot-engine-step.ts`
- `src/core/dispatch.ts`
- `src/core/queue-runtime.ts`
- `src/core/queue-claim.ts`
- `src/core/queue-consent.ts`
- `test/queue-runtime.test.ts`
- max_modified_files: `8`

## 明确非目标

不扩大许可、预算、联网、工作树边界。不更换原项目事务、授权或胶囊验证。不放宽既有测试断言。首轮其余实现保留。

## 定向验证（最多 5 条）

1. `XAGENTS_HOME=$(mktemp -d /tmp/captain-lead/043-tests.XXXXXX) node --test --test-timeout=180000 test/queue-runtime.test.ts` — 正常发布/领取/通过接续和本轮修正回归和 Git 撤回回归全通过。
2. `XAGENTS_HOME=$(mktemp -d /tmp/captain-lead/043-types.XXXXXX) npm run typecheck` — 通过。

## 禁止验证

不跑真实厂商、真实窗口、不联网、不使用真实登记。全量另由负责人复跑。

## 已知基线失败

首轮领导者添加的冷纠偏场景失败，见 F-01。其他已观察的队列定向用例通过。

## 单次执行预算

- budget_mode: `prompt_soft`
- soft_timebox_minutes: `25`
- soft_call_limit: `24`
- runner_limit_reference: `none`
- max_correction_rounds: `1`
- on_budget_stop: `return partial + checkpoint; do not claim completed or blocked`

## 停止条件

需要扩权、提高预算、打开联网、修改凭据或更改现有决定记录时停止并报告。

## 精简 Implementation Report（固定格式）

- outcome: `completed | partial | blocked`
- handoff: `none | checkpoint`
- stop_reason: 停止原因或 `none`
- workspace_branch: 绝对路径和分支
- changed_files: 仅列路径
- completed_scope: 具体闭环和验证
- remaining_gaps: 缺口或 `none`
- anchors_touched: 符号与测试名
- verification: 命令、`PASS | FAIL | NOT_RUN` 和 `latest_code_covered: yes | no`
- active_findings: `none`
- scope_or_baseline_notes: 新事实
