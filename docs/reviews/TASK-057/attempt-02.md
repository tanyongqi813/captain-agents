# Review Record — TASK-057 / attempt-02

- task_id: `TASK-057`
- handoff_contract: `1`
- attempt: `02`
- capsule: `docs/execution/TASK-057/attempt-02.md`
- reviewed_at: `2026-12-02`
- verdict: `CHANGES_REQUESTED`
- reviewer_role: `lead-ai`

## 审查范围

- implementation_report: Codex，`/tmp/captain-lead/TASK-057-a02.report.md`，退出 0。
- diff_scope: 七个声明文件在白名单，定向检查测试增量和实际停止链。
- acceptance_slice: 停止意图后的冷读、全生命周期记录与同动作回交。

## 验证证据

- 在隔离外用临时登记复跑看管 27/27、无人看守 73/73、类型检查及 `git diff --check`，均通过。
- 已证明冷对账本身零信号、普通执行和续跑可回交。时长新增 `finalAwakeMs`，区分已确认恢复、停手和未确认，保留旧记录。
- 全量界面 387/387。全量核心在确认要修正后主动中断，已见 TASK-058 的外层取消回收超时；本轮无完整核心统计。真实通道证据由发布清单承接。

## Findings

- `F-01` — `active`；severity: `blocking`；anchor: `src/core/autopilot-engine-services.ts::stopByCommand`。验收 3。冷对账已去掉发信号，不过冷任务如今是 `lost`。独立审查和诊断的自动失败收尾会调用生产 `stopByCommand`。它直接调用 `commands.ts::stop`，而 `lost` 恰好绕过停止入口的跳过分支，经过旧组号补杀。若看管失联后的旧号已被复用，这两条生产路径仍可误停无关进程。需要共用自动停止入口在锁内保护，同时让当前归属的冷任务有界回交。
- 第一轮 `F-02` 已补齐并有定向回归。以异常间隔前最后可证实的时长作为未知结果下限。

## 架构与范围结论

- alignment: 冷对账只登记，runner 正常持有的进程树仍正常停止。其余自动失败收尾须共用相同约束。
- scope: 保留档位、阈值、现有落盘、手动任务停止和已通过的普通执行/续跑测试。
- preserved_behavior: 历史记录回读及其他通道、预算、隔离、联网上限保持。

## 优先级复核

- 已复核，无调整。TASK-057 P1，TASK-072 仍等待核心。

## 下一状态

- task_status: `READY_FOR_CORRECTION`
- next_action: `correction`
- next_capsule: `docs/execution/TASK-057/attempt-03.md`
- active_findings_for_next_attempt: `F-01`
