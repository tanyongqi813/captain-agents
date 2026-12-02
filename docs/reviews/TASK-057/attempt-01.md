# Review Record — TASK-057 / attempt-01

- task_id: `TASK-057`
- handoff_contract: `1`
- attempt: `01`
- capsule: `docs/execution/TASK-057/attempt-01.md`
- reviewed_at: `2026-12-02`
- verdict: `CHANGES_REQUESTED`
- reviewer_role: `lead-ai`

## 审查范围

- implementation_report: Codex，`/tmp/captain-lead/TASK-057-a01.report.md`，退出 0。
- diff_scope: 与开工快照相比，八个实现和测试文件均在白名单，前序设置和自动负责人改动保留。
- acceptance_slice: 三档档位、固定试行时长、记录、runner 停止与无人看守回交。

## 验证证据

- 负责人用临时 `XAGENTS_HOME` 在隔离外复跑。看管生产及离线定向 25/25，推进器 71/71，类型检查及 `git diff --check` 通过。
- 定向覆盖同动作等待、旧轮次拒绝、仅本进程树停止和意图落盘故障。冷读测试直接构造已停止任务，未覆盖停止意图已落盘而看管先崩溃。
- 全量留给修正后收口。真 Cursor 尚未运行，发布清单跟踪。

## Findings

- `F-01` — `active`；severity: `blocking`；anchor: `src/core/job.ts::reconcile`。验收 3 要求只停本任务。看管已失联时，常规登记对账拿旧 `workerPid` 直接调用 `killTree`。macOS 直接使用进程组号，出生时间参数不做身份核对。重启或号被重用后可能停掉无关进程。这条自动对账在外部读取登记时也可执行。冷路径只能标记失联和留下回交，实际停手由持有进程归属的 runner 处理。
- `F-02` — `accepted_note`；severity: `non_blocking`；anchor: `src/core/execution-guard-runtime.ts::recordCursorStallTick`。验收 2 的记录字段目前只存发出警告时的时长，恢复时只换结果，校准读不到事件完整持续时长。与必改的收尾记录一起补齐，独立不启动返工。

## 架构与范围结论

- alignment: 通过设置锁、生产 runner 和既有的无人看守动作结算接入，离线看管规则未动。
- scope: 保留已通过的三档、固定阈值、与运行绑定的归档及不重派。修正异常冷读的进程归属和结算证据。
- preserved_behavior: 旧预算、费用、隔离、手动停止、前序执行者改动和旧断言保留。

## 优先级复核

- 已复核，无调整。TASK-057 仍是 P1，TASK-072 等待核心，TASK-058 仍是 P2。

## 下一状态

- task_status: `READY_FOR_CORRECTION`
- next_action: `correction`
- next_capsule: `docs/execution/TASK-057/attempt-02.md`
- active_findings_for_next_attempt: `F-01`
