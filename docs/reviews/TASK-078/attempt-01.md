# Review Record — TASK-078 / attempt-01

- task_id: `TASK-078`
- handoff_contract: `1`
- attempt: `01`
- capsule: `docs/execution/TASK-078/attempt-01.md`
- reviewed_at: `2026-12-03`
- verdict: `CHANGES_REQUESTED`
- reviewer_role: `lead-ai`

## 审查范围

- implementation_report: Cursor 报告 `/tmp/captain-lead/TASK-078-a91.report.md`。首次 TLS 连接未建立，a91 用同一胶囊重试并正常退出。
- diff_scope: `src/core/queue-consent.ts`、`app/main/autopilot-bridge.ts`、`app/shared/ipc.ts`、`test/autopilot-desktop.test.ts`。
- acceptance_slice: 确认、授权兼容、准确分支绑定、冷读取。

## 验证证据

- `scripts/lead/verify.sh TASK-078-a91 test/autopilot-desktop.test.ts test/execution-guard-loop.test.ts` → `PASS`。类型通过，定向 27/27，核心 1559 通过、10 跳过、0 失败，界面 396/396。TASK-077 备注中的旧离线用例两处通过。
- 临时 Git 仓库实测保存和读取 → `FAIL`。只有标签 `refs/heads/absent` 时，真实桌面桥保存了声称同名分支存在的授权，`readQueueActivation` 成功返回。

## Findings

- `F-01` — `active`; severity: `blocking`; anchor: `src/core/queue-consent.ts::branchTip`。验收 1、2。缺失本地分支时 `rev-parse` 会匹配名称对应的标签。保存和读取均须使用 Git 权威的精确引用查询，并确认对象是提交。

## 架构与范围结论

- alignment: 沿用桌面确认通道和原有锁、登记及政策。
- scope: 第二轮仅修复本地分支精确查询和回归。
- preserved_behavior: 既有字段、指纹、重放、撤销和返回未激活状态的用例通过。

## 优先级复核

- 已复核，无调整。TASK-078、TASK-043 保持 P1。

## 下一状态

- task_status: `READY_FOR_CORRECTION`
- next_action: `correction`
- next_capsule: `docs/execution/TASK-078/attempt-02.md`
- active_findings_for_next_attempt: `F-01`
