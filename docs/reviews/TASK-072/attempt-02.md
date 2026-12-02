# Review Record — TASK-072 / attempt-02

- task_id: `TASK-072`
- handoff_contract: `1`
- attempt: `02`
- capsule: `docs/execution/TASK-072/attempt-02.md`
- reviewed_at: `2026-12-02`
- verdict: `CHANGES_REQUESTED`
- reviewer_role: `lead-ai`

## 审查范围

- implementation_report: Cursor，固定脚本退出码 0，报告 `/tmp/captain-lead/TASK-072-a02.report.md`。
- diff_scope: 白名单两处。核对原用例和新增的先落盘、后置失败以及回读失败用例。
- acceptance_slice: 档位回读与设置保存并发。

## 验证证据

- `scripts/lead/verify.sh TASK-072-a02 test/autopilot-desktop.test.ts` → `PASS`。类型检查通过，定向桥 22/22，全量核心 1544 通过、10 跳过，全量界面 395/395。四个退出码均为 0。
- `git diff --check` → `PASS`。真实窗口与构建 → `NOT_RUN`。

## Findings

- `F-01` — `resolved`; severity: `blocking`; anchor: `app/renderer/components/Settings.tsx::save`。已有测试覆盖落盘后回包失败、落盘前失败、真实回读失败。
- `F-02` — `active`; severity: `blocking`; anchor: `app/renderer/components/Settings.tsx::save`。验收 1。回读中 `queued.current` 已清空但 `saving.current` 仍占用。用户这时的下一次修改可以再写入队列，旧 promise 结束时没有处理。后续一次无关保存可能把滞留的试行开启或关闭意图一起落盘。下一轮只修这段回读窗口，并补一个挂住回读后再尝试修改的回归用例。

## 架构与范围结论

- alignment: 首次落盘和异常回读仍走同一组受信设置桥，界面按真实值显示。
- scope: 保留 F-01，下一轮只补排队边界。
- preserved_behavior: 原有三档、正常保存队列、详情和核心运行策略保留。

## 优先级复核

- 已复核，无调整。TASK-072 保持 P1，TASK-058 保持 P2。

## 下一状态

- task_status: `READY_FOR_CORRECTION`
- next_action: `correction`
- next_capsule: `docs/execution/TASK-072/attempt-03.md`
- active_findings_for_next_attempt: `F-02`
