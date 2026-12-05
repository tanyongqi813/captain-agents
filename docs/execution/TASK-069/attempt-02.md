# Execution Capsule — TASK-069 / attempt-02

- handoff_contract: `1`
- capsule_schema: `2`
- dispatch_state: `CLOSED`
- planning_source: `docs/tasks/TASK-069.md`
- task_id: `TASK-069`
- attempt: `02`
- revision_reason: `changes_requested`
- priority: `P1`
- difficulty: `Medium`
- required_planning_lookup: `none`

## 本轮唯一目标

阻止四个队列授权 IPC 的失败分支把本机路径、文件片段或凭据送进窗口。

## 本轮验收切片

- F-01：在主进程边界共同处理读取、保存、暂停、撤销中的错误。Node 文件系统错误、损坏 JSON、其他原始 I/O 失败只返回短中文提示，不保留原异常或 cause。用既有脱敏能力保留正常核心校验的中文理由，遇到含路径或其它内部资料的文本整条收敛成安全提示。渲染端文字过滤不是 IPC 安全边界。
- 加一个替身回归：未登记项目的真实 ENOENT 无法从桥拿到登记绝对路径，且仍零写入。正常参数拒绝提示和已有授权动作保持兼容。

## 已确认事实（禁止重新推导）

- 负责人用 Electron 替身窗口调用 `queueConsentRecord` 输入合法结构而项目名不存在。承诺拒绝且确实拒绝，但返回的 `Error.message` 含有临时登记的完整绝对路径。窗口截图及正常授权、暂停、撤销通过，数据成功响应已有投影。
- `autopilot-bridge.ts` 已导入 `redactText`；可收敛在 `queueConsentActions` 或 IPC 注册处共用一层。仍然复用核心参数及授权校验；不改记录格式和权限。

## Active findings

- `F-01`：兼容要求及验收 3。底层 ENOENT 等错误未经主进程脱敏跨 IPC。

## 源码锚点（最多 5 个）

1. `app/main/autopilot-bridge.ts` — `queueConsentActions` 的四个出错分支。
2. `app/main/index.ts` — 四个 `ipcMain.handle`，仍使用 `guard(event)`。
3. `test/autopilot-desktop.test.ts` — 队列授权窗口定向测试。

## 修改白名单

- `app/main/autopilot-bridge.ts`
- `app/main/index.ts`（只有确需在此收敛时）
- `test/autopilot-desktop.test.ts`
- max_modified_files: `3`

## 明确非目标

已通过的界面、成功结构、胶囊、核心记录和权限不变；不加新通道、依赖或校验器。

## 定向验证（最多 5 条）

1. `XAGENTS_HOME=$(mktemp -d) node --test --test-timeout=180000 test/autopilot-desktop.test.ts`
2. `npm run typecheck`
3. `git diff --check`

## 禁止验证

不跑全量、构建、真实窗口或联网，负责人另行复验。

## 已知基线失败

- 负责人本机窗口测试的 F-01 可复现。其他初版窗口流程通过。

## 单次执行预算

- budget_mode: `prompt_soft`
- soft_timebox_minutes: `15`
- soft_call_limit: `10`
- runner_limit_reference: `none`
- max_correction_rounds: `1`
- on_budget_stop: `return partial + checkpoint; do not claim completed or blocked`

## 停止条件

若发现必须改核心权限或增加接口，保留现场，报告给负责人。

## 精简 Implementation Report（固定格式）

- outcome: `completed | partial | blocked`
- handoff: `none | checkpoint`
- stop_reason: 原因或 `none`
- workspace_branch: 绝对路径和分支
- changed_files: 仅路径
- completed_scope: 实际结果
- remaining_gaps: 具体缺口或 `none`
- anchors_touched: 函数和测试名
- verification: 命令、`PASS | FAIL | NOT_RUN`、`latest_code_covered: yes | no`
- active_findings: `F-01 → resolved/unresolved`
- scope_or_baseline_notes: 新事实
