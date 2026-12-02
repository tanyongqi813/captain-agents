# Execution Capsule — TASK-057 / attempt-03

- handoff_contract: `1`
- capsule_schema: `2`
- dispatch_state: `CLOSED`
- planning_source: `docs/tasks/TASK-057.md`
- task_id: `TASK-057`
- attempt: `03`
- revision_reason: `changes_requested`
- priority: `P1`
- difficulty: `High`
- required_planning_lookup: `none`

## 本轮唯一目标

堵住试行停手冷记录的剩余自动发信号路径，保留检查点并回交。

## 本轮验收切片

1. 在自动停止的共用控制点下，在任务锁内重读本轮停止意图，交持有进程的 runner 收尾。冷对账的 `lost` 不能进入任何按旧 PID 补杀的自动分支，记录、工作树、已写报告补丁不动。手动明确停止单个任务的现有入口保留。预算等其他任务处理保留；自动停止的等待范围排除交由 runner 的试行任务。
2. 生产独立审查和诊断查询在当前归属核对后可把已有试行意图、看管失联的任务对账为 `lost`，并经已有失败出口到“需要主人”，保留提示与原材料。普通执行、续跑、规划和已存在的拆分消费不得重派或使用冷现场算作已验证成果。拆分碰到已核对的冷记录可直接安全回交，无需改规划或合并兄弟成果。若对应入口只在既有替身条件下工作，保留该门。
3. 补一个从真实生产自动停止入口到替身 `process.kill` 的回归，证明冷任务即使在自动失败收尾中也零信号；一个审查或诊断冷检查进入有界失败的定向回归。同时覆盖旧手动/普通自动停止行为。不要删除前轮测试。

## 已确认事实（禁止重新推导）

- 第二轮验证已在隔离外通过看管 27/27、推进 73/73 和类型检查。保留三档、时长和归档。正常、续跑的停手回交已通过；`reconcile` 不再直接发信号。
- `autopilot-flow.ts::stepFlowReview` 及 `autopilot-engine-diagnose.ts::recoverDiagnosis` 的失败路径当前调用 `depsOf` 默认的 `stopByCommand`。`commands.ts::stop` 对 `lost` 会按历史进程号停止，是剩余缺口。进入任务锁后再检查，防止并发落下一条停手意图。
- `readCursorStallRecord(job).stop` 已核对当前轮次和停止意图。已有 `reconcile(job, { cursorTrialOnly: true })` 可复用。当前 `inspectJobs` 已使用。只处理已进入该模式的任务。
- 拆分的普通重派只接受 `process_error` 且没有停止请求，但 `terminal` 不承认 `lost`。检查已核对的子任务能否独立回交。规划恢复也基于 `process_error`，失联无需再采集现跑副本。

## Active findings

- `F-01` 第二次复审，验收 3。独立审查和诊断冷失败收尾仍能用旧组号自动发信号。

## 源码锚点（最多 5 个）

1. `src/core/commands.ts` — stop 及两套信号路径和等待。
2. `src/core/autopilot-engine-services.ts` — stopByCommand、现有服务适配。
3. `src/core/autopilot-flow.ts` — reviewByJobs、失败收尾。
4. `src/core/autopilot-engine-evidence.ts` — inspectJobs、diagnoseByJobs。
5. `src/core/split-execution.ts` — 已核对子任务终态和回交。

## 修改白名单

- `src/core/commands.ts`
- `src/core/autopilot-engine-services.ts`
- `src/core/autopilot-flow.ts`
- `src/core/autopilot-engine-evidence.ts`
- `src/core/split-execution.ts`
- `src/core/autopilot-engine-planning.ts`
- `test/execution-guard-runtime.test.ts`
- `test/autopilot-engine.test.ts`
- max_modified_files: `8`

## 明确非目标

只修冷归属、自动停止和回交。现有档位、观测时长、停止阈值、归档、权限、隔离、费用和前轮断言保留。无提交、推送、stash。

## 定向验证（最多 5 条）

1. `XAGENTS_HOME=$(mktemp -d) node --test --test-timeout=180000 test/execution-guard-runtime.test.ts test/autopilot-engine.test.ts`。
2. 如修改拆分或规划消费，`XAGENTS_HOME=$(mktemp -d) node --test --test-timeout=180000 test/lead-runtime.test.ts`。
3. `XAGENTS_HOME=$(mktemp -d) npm run typecheck`。
4. 负责人隔离外复跑定向与全量核心、界面。

## 禁止验证

执行者不跑全量、真实窗口、真实通道或费用测试。仅临时登记和本地替身。

## 已知基线失败

全量 TASK-058 已登记通道探测回收超时。

## 单次执行预算

- budget_mode: `prompt_soft`
- soft_timebox_minutes: `25`
- soft_call_limit: `30`
- runner_limit_reference: `none`
- max_correction_rounds: `1`
- on_budget_stop: `return partial + checkpoint; do not claim completed or blocked`

## 停止条件

需改白名单外、改旧断言、新依赖、新权限或真实凭据时停止并报告。

## 精简 Implementation Report（固定格式）

- outcome: `completed | partial | blocked`
- handoff: `none | checkpoint`
- stop_reason: 停止原因或 `none`
- workspace_branch: `[绝对路径] @ [分支]`
- changed_files: 仅列路径
- completed_scope: 逐条说明实际结果和测试
- remaining_gaps: 具体缺口或 `none`
- anchors_touched: 仅列符号与测试名
- verification: 命令、`PASS | FAIL | NOT_RUN` 与 `latest_code_covered: yes | no`
- active_findings: `none` 或逐条列出
- scope_or_baseline_notes: 只写新事实
