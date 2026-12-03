# Review Record — TASK-043 / attempt-01

- task_id: `TASK-043`
- handoff_contract: `1`
- attempt: `01`
- capsule: `docs/execution/TASK-043/attempt-01.md`
- reviewed_at: `2026-12-03`
- verdict: `CHANGES_REQUESTED`
- reviewer_role: `lead-ai`

## 审查范围

- implementation_report: Codex 首轮接线，固定脚本退出码 0，执行者最终联合定向 273/273。
- diff_scope: 桌面启动和状态、命令行授权控制、候选规划、项目领取、运行、验收和补丁接续。
- acceptance_slice: TASK-043 验收 1–5 与 ADR-008。

## 验证证据

- 负责人在独立副本以 Node 24 跑固定脚本。类型检查 `PASS`，定向 28 项通过、1 项失败（F-01）。核心 1591 项通过、10 项跳过、2 项失败（F-01 和既有离线循环用例）。界面 `PASS`（396/396）。
- 已通过的定向覆盖替身规划、无效依据保持草稿、同一运行冷恢复、通过和补丁接续、写手确定退出后的有界重试、暂停和两库领取。
- 同一复核副本构建 `PASS`。真实窗口和真实选手 `NOT_RUN`。

## Findings

- `F-01` — `active`; severity: `blocking`; anchor: `src/core/autopilot-engine-planning.ts::startPlanningActionLocked`。验收 4。替身已经正常结束，纠偏原候选可核对，旧会话缺失时直接进入 `needs_owner`。新队列须在授权与原领取范围内走有证据的原有换新执行者路径。
- `F-02` — `active`; severity: `blocking`; anchor: `src/core/queue-runtime.ts::acceptedFor`。验收 2，ADR-008 第 7 条。起点曾确认已含的补丁，其后被主人用 Git 回退时，目前会重新出现在待叠列表。需要保存已纳入的内容证据，识别撤回并停止，标明未提交的受影响任务。
- `N-01` — `accepted_note`; severity: `non_blocking`; anchor: `test/execution-guard-loop.test.ts:8`。旧离线循环用例在这次并行全量中失败，同一用例在 Node 24 独立定向和三底座核心全量通过。

## 架构与范围结论

保留已完成的流程和旧入口。新一轮只补齐已确认的会话恢复和撤回证据。

## 优先级复核

维持 P1。

## 下一状态

- task_status: `READY_FOR_CORRECTION`
- next_action: `correction`
- next_capsule: `docs/execution/TASK-043/attempt-02.md`
- active_findings_for_next_attempt: `F-01, F-02`
