# Review Record — TASK-069 / attempt-01

- task_id: `TASK-069`
- handoff_contract: `1`
- attempt: `01`
- capsule: `docs/execution/TASK-069/attempt-01.md`
- reviewed_at: `2026-12-04`
- verdict: `CHANGES_REQUESTED`
- reviewer_role: `lead-ai`

## 审查范围

Cursor 实现多项目授权及暂停、撤销。负责人检查实际改动，允许把 `test/ui/fixtures.tsx` 和 `test/ui/bridge.test.tsx` 的必要接线随本任务一起收口。既有精确桥名单只增加 `queueConsentPause`。

## 验证证据

- Cursor 报告类型检查、定向核心 25 项、定向界面 4 项均通过，使用 Node 26。负责人用 Node 24 构建通过。
- 负责人本机 Electron 替身验证取消无写入、两个项目一次确认、暂停、撤销、无选手登记及响应字段脱敏。浅色、深色、窄窗口截图已检查。
- 在同一离线窗口加测未登记项目，后台正确拒绝，窗口收到带登记绝对路径的 ENOENT，断言失败。全量未跑。

## Findings

- `F-01` — `active`; severity: `blocking`; anchor: `app/main/autopilot-bridge.ts::queueConsentActions`。验收 3 及兼容要求。成功响应经过脱敏，底层文件访问和解析异常仍直达窗口。已在替身窗口复现登记路径泄露，需在主进程发送错误前处理。
- `N-01` — `accepted_note`; severity: `non_blocking`; anchor: `src/core/queue-consent.ts::queueConsentCandidates`。Git 同名分支和标签会令 `symbolic-ref --short HEAD` 返回 `heads/main`，候选遗漏，核心仍拒绝不符的分支。登记授权可工作在没有同名标签的本地分支。
- `N-02` — `accepted_note`; severity: `non_blocking`; anchor: `app/renderer/components/QueueConsentSettings.tsx`。暂停或撤销作用于单份授权；同项目其他仍有效的授权可继续生效，依最新刷新结果为准。

## 架构与范围结论

保留界面、已通过测试和核心规则。下一轮只处理出错路径的 IPC 文本边界。

## 优先级复核

维持 P1。

## 下一状态

- task_status: `READY_FOR_CORRECTION`
- next_action: `correction`
- next_capsule: `docs/execution/TASK-069/attempt-02.md`
- active_findings_for_next_attempt: `F-01`
