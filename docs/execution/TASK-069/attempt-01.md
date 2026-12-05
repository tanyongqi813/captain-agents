# Execution Capsule — TASK-069 / attempt-01

- handoff_contract: `1`
- capsule_schema: `2`
- dispatch_state: `CLOSED`
- planning_source: `docs/tasks/TASK-069.md`
- task_id: `TASK-069`
- attempt: `01`
- revision_reason: `initial`
- priority: `P1`
- difficulty: `Medium`
- required_planning_lookup: `docs/ui-spec.md#20-无人看守控制台 — 开头三条列出授权界面约定`

## 本轮唯一目标

让主人在设置中明确授权一个或多个项目无人看守，看到授权和运行状态，并能暂停或撤销。

## 本轮验收切片

1. 加“设置 → 无人看守”。新建用现成控件选择已登记项目、写手及独立受信负责人（用当前 `view.leadChoices`、选手设置及现成名单）、尝试次数、时长和并发。展示分支、起点、联网、失败停止，草稿开关缺省关。核对后确认一次才调用记录通道；取消不写，提交防重。时长按确认时计算到期；失败留在界面。
2. 复用现有三个 `queueConsent*` 通道及核心档案。读响应增加登记项目的当前分支与真实头提交（仅名称、分支、哈希；复用 `branchTip`，跳过归档、无分支、不可读仓库），记录投影去掉 `repos`、`fingerprint`、`request`；保存和撤销的 IPC 响应也只传所需字段，保留桥内部原返回兼容测试。记录按现有参数校验和确认传入真实 `activation`；若依据 `trustedLead` 为新激活要求受信负责人，复用函数，旧无 activation 的保存仍兼容。新增一个白名单 `queueConsentPause(id)`，核心 `pauseQueueConsent` 校验，和撤销同样受 `guard(event)` 保护。窗口交入数字、选手、已查看的分支和提交，路径一律从登记解析。
3. 按项目显示各授权的状态，列表能刷新。暂停和撤销是按单份授权，确认框列出受影响项目。运行列用后台 `listAutopilots` 的队列运行与状态投影，区分当前授权、旧任务收尾和普通单次运行；不传路径、底层错误、令牌、签名或原始日志。没有在跑时可显示“暂无运行”。后台复用 `readQueueStatus` 的现有运行证据仅在确有需要且有安全投影时。
4. 组件覆盖多项目、取消确认、成功保存后回读、拒绝非法参数、暂停和撤销；桥测试覆盖参数、防绕过确认、暂停及源记录不暴露到窗口。既有窗口冒烟方法清单只加入 `queueConsentPause` 一项。扩展离线夹具截图步骤留给负责人打开真实窗口复验即可，不影响现有冒烟安全断言。

## 已确认事实（禁止重新推导）

- 043 已提供 `recordQueueConsent`、`pauseQueueConsent` 和 `scanQueue`。核心绑定项目真实仓库、精确本地分支 SHA、当前联网设置及选择底线；已有任务由核心收尾。读 `enabled:false/activation:blocked` 是旧接口兼容常量，不能据此显示所有新授权关闭。
- `app/main/index.ts` 保存后会扫描；`guard(event)` 已限制受信窗口。桥响应可在注册处投影；不将历史档案路径或安全指纹送给窗口。老无激活记录可撤销，但不能当已授权。
- 界面规范已先补在第 20 节；发布清单已有真人验收项。真实授权、真实选手、联网验证由本轮排除。

## Active findings

- none

## 源码锚点（最多 5 个）

1. `app/renderer/components/Settings.tsx` — `Settings` 分页及 `view.leadChoices`。
2. `app/main/autopilot-bridge.ts` — `queueConsentActions`，限制输入。
3. `app/main/index.ts` — `queueConsents` 的 IPC 注册与回读投影。
4. `src/core/queue-consent.ts` — `branchTip`、`pauseQueueConsent`，原授权复用。
5. `app/renderer/components/Autopilot.tsx` — `AutopilotStartDialog` 只读参考，组件与状态用法。

## 修改白名单

- `app/renderer/components/Settings.tsx`
- `app/renderer/components/QueueConsentSettings.tsx`
- `app/main/autopilot-bridge.ts`
- `app/main/index.ts`
- `app/preload/index.ts`
- `app/shared/ipc.ts`
- `src/core/queue-consent.ts`（仅增加复用现有分支校验的只读候选投影）
- `test/autopilot-desktop.test.ts`
- `test/ui/settings-queue-consent.test.tsx`
- `test/e2e/smoke.ts`
- max_modified_files: `10`

## 明确非目标

无新权限、依赖、CLI 授权入口、项目内并行、规划改动、核心权限放宽或测试豁免。

## 定向验证（最多 5 条）

1. `npm run typecheck`
2. `XAGENTS_HOME=$(mktemp -d) node --test --test-timeout=180000 test/autopilot-desktop.test.ts`
3. `XAGENTS_HOME=$(mktemp -d) npm run test:ui -- test/ui/settings-queue-consent.test.tsx`
4. `git diff --check`

## 禁止验证

不跑全套、构建、真实窗口或真实选手，不联网。负责人复跑并检查截图。

## 已知基线失败

- none confirmed（最近 TASK-043 核心、界面、构建、冒烟均通过）。

## 单次执行预算

- budget_mode: `prompt_soft`
- soft_timebox_minutes: `45`
- soft_call_limit: `30`
- runner_limit_reference: `none`
- max_correction_rounds: `1`
- on_budget_stop: `return partial + checkpoint; do not claim completed or blocked`

## 停止条件

发现必须改核心权限或范围超白名单，保留改动并报告。

## 精简 Implementation Report（固定格式）

- outcome: `completed | partial | blocked`
- handoff: `none | checkpoint`
- stop_reason: 原因或 `none`
- workspace_branch: 绝对路径及分支
- changed_files: 仅路径
- completed_scope: 实际行为
- remaining_gaps: 具体缺口或 `none`
- anchors_touched: 函数和测试名
- verification: 命令、`PASS | FAIL | NOT_RUN`、`latest_code_covered: yes | no`
- active_findings: `none`
- scope_or_baseline_notes: 新事实
