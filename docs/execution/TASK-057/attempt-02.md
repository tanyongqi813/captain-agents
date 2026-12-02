# Execution Capsule — TASK-057 / attempt-02

- handoff_contract: `1`
- capsule_schema: `2`
- dispatch_state: `CLOSED`
- planning_source: `docs/tasks/TASK-057.md`
- task_id: `TASK-057`
- attempt: `02`
- revision_reason: `changes_requested`
- priority: `P1`
- difficulty: `High`
- required_planning_lookup: `none`

## 本轮唯一目标

保证试行停手从看管异常中恢复时只可信地回交，不能误停无关进程；补齐该收尾使用的警告时长。

## 本轮验收切片

1. 正常试行停手仍由持有子进程归属的 runner 实施，日志、报告和改动的落盘顺序保留。意图已落盘而看管失联时，只保留意图、原副本、已写证据，标记失联并请负责人核对残留进程，不自动发信号或推断已成功停手。已有手动停止不受影响。
2. 无人看守的正常轮和续跑能识别同轮同动作的上述失联，核对身份后落“需要主人”；标识、同动作其他活等待、证据不完整、过期轮和重复推进仍安全；不能读取仍在运行的副本当成已核对补丁。无人看守使用生产检查路径时也能看到账本失联，避免无限等待或误启诊断、复审和替补。回交不盖掉已有归档。替身回归模拟旧组号和看管失联，证明不会发信号。
3. 顺手补齐同一收尾记录的计时。保存每条警告触发时长，以及在可信观察中恢复或发出停手意图时的最后观测时长（清醒时间）。历史区会读取最终已知时长，未确认时保留最近可证实的时长；不使用墙钟相减，不把缺观察的时段算成确认恢复。不用每次轮询都写入。

## 已确认事实（禁止重新推导）

- 第一轮 setting、三档 runner、阈值和进程树收尾已经通过。负责人已在隔离外复跑看管 25/25、无人看守 71/71、类型检查，保留这些成果。
- `job.ts::reconcile` 的新分支调用 `killTree`。现有平台函数在 macOS 按进程组号发送信号，不能在冷读中凭该号证明归属；不扩平台进程探针或权限。
- `inspectJobs` 默认只读取任务状态；只对带当轮试行意图且看管失联的任务做可核对的对账。普通 settlement 和 recoverContinue 在执行锁内；继续使用当前动作、项目、Git 仓库和目标轮的核对。其他流程只以 `process_error` 且无停止请求作重派条件。
- `CursorStallWarning.awakeMs` 当前存触发时长，工具源标识和会话盐不上盘。可用新增可选字段记录观察结束时长，保留已写记录的回读兼容。看管首次写停手意图失败时的既有替身验证保留。

## Active findings

- `F-01` 第一次复审。验收 3；冷对账不能给已经丢失归属的历史进程信号。

## 源码锚点（最多 5 个）

1. `src/core/job.ts` — interruption、reconcile、已保存的停手意图、记录形状。
2. `src/core/autopilot-engine-evidence.ts` — 生产 inspectJobs。
3. `src/core/autopilot-engine-actions.ts` — recoverContinue、trialStopForAction、settleCursorTrial。
4. `src/core/execution-guard-runtime.ts` — cursorStallTick 和落盘记录。
5. `src/core/runner.ts` — finishTrial 和自有树停止。

## 修改白名单

- `src/core/job.ts`
- `src/core/autopilot-engine-evidence.ts`
- `src/core/autopilot-engine-actions.ts`
- `src/core/execution-guard-runtime.ts`
- `src/core/runner.ts`
- `test/execution-guard-runtime.test.ts`
- `test/autopilot-engine.test.ts`
- max_modified_files: `7`

## 明确非目标

保留前轮通过结果，不改三档设置、阈值、解析器、旧预算、隔离和授权。不提交、不 push、不 stash。不改本轮前已有测试的断言。

## 定向验证（最多 5 条）

1. `XAGENTS_HOME=$(mktemp -d) node --test --test-timeout=180000 test/execution-guard-runtime.test.ts test/execution-guard.test.ts test/execution-guard-consumer.test.ts test/execution-guard-handoff.test.ts` — 模拟失联、时长证据与既有停手。
2. `XAGENTS_HOME=$(mktemp -d) node --test --test-timeout=180000 test/autopilot-engine.test.ts` — 真实任务状态读取、正常和续跑回交、兄弟任务与零重派。
3. `XAGENTS_HOME=$(mktemp -d) npm run typecheck`。
4. 负责人隔离外复跑定向和全量核心、界面。

## 禁止验证

执行者不跑全量、真实窗口或真实通道。定向一律使用临时数据和离线替身。

## 已知基线失败

第一轮负责人定向全通过；全量有 TASK-058 已登记的通道探测回收超时。

## 单次执行预算

- budget_mode: `prompt_soft`
- soft_timebox_minutes: `30`
- soft_call_limit: `30`
- runner_limit_reference: `none`
- max_correction_rounds: `1`
- on_budget_stop: `return partial + checkpoint; do not claim completed or blocked`

## 停止条件

如需白名单外、新权限或依赖，或改受保护断言，停下报告。额度或时间不足则交检查点。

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
