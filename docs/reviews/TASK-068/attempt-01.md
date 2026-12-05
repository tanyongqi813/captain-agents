# Review Record — TASK-068 / attempt-01

- task_id: `TASK-068`
- handoff_contract: `1`
- attempt: `01`
- capsule: `docs/execution/TASK-068/attempt-01.md`
- reviewed_at: `2026-12-05`
- verdict: `CHANGES_REQUESTED`
- reviewer_role: `lead-ai`

## 审查范围

Cursor 改为在最近 20 个文件中按事件时间读取 Codex 额度，并在当前派活和展示时投影过期状态。保留缓存原数和任务历史。首次连接失败无代码，重试完成。

## 验证证据

- Cursor Node 24 类型与额度、手册定向通过。负责人差异检查与构建 `PASS`。全量待下一轮。
- 核对真实入口发现 `quota --json` 直接输出原值，手册同样直接读缓存，建议仍会用旧百分比算余量。普通 CLI 文字和桌面已使用新投影。

## Findings

- `F-01` — `active`; severity: `non_blocking`; anchor: `src/cli/cli.ts`、`src/core/guide.ts`、`src/core/dispatch-advice.ts`。验收 2。补齐仍消费当前额度的入口，派活建议用同一个时间判断，同历史统计分开。
- `F-02` — `active`; severity: `blocking`; anchor: `src/core/quota.ts::projectCodexEntry`。验收 2。所有已知窗口均过期时，无可对应窗口的旧触顶仍会造成越过有效期的停派。对于混合窗口不删除仍有效或归属不明的触顶。

## 架构与范围结论

下一轮只接全当前额度的投影与触顶归属。保留已验收的读取、输出格式、历史点数与其他厂家行为。

## 优先级复核

维持 P2。

## 下一状态

- task_status: `READY_FOR_CORRECTION`
- next_action: `correction`
- next_capsule: `docs/execution/TASK-068/attempt-02.md`
- active_findings_for_next_attempt: `F-01, F-02`
