# Execution Capsule — TASK-072 / attempt-01

- handoff_contract: `1`
- capsule_schema: `2`
- dispatch_state: `CLOSED`
- planning_source: `docs/tasks/TASK-072.md`
- task_id: `TASK-072`
- attempt: `01`
- revision_reason: `initial`
- priority: `P1`
- difficulty: `Medium`
- required_planning_lookup: `none`

## 本轮唯一目标

把 Cursor 停滞核心记录接入桌面的设置和任务详情。

## 本轮验收切片

1. 按 `docs/ui-spec.md` 第 10 节现有“Cursor 停滞处理”完成设置行。三档依序为“关”“只警告并记录”“试行自动停手”；缺省关，切档成功可冷读，试行档显示未经真实校准的原定提示。坏输入零写入，保存失败回读，沿用保存队列。界面无时长输入。
2. 只对拥有停滞记录的 Cursor 任务投影结构化警告和历史。当前警告用 warn 显示理由和已持续时长；保留每条历史及其轮次、原因、时长、结果。已确认自行恢复、已停手与未确认恢复各用规范中文，`stop-requested` 不能展示为已停手。`readCursorStallRecord` 已处理跨轮和异常退出。旧记录与其他通道无该区。复用核心的理由、现有中文时长及通用界面部件。
3. 桥和界面定向测试用临时配置与替身，覆盖三个档位、非法补丁零写入、界面保存失败、当前与历史、缺字段兼容。有原测试断言的地方只追加用例。窗口四种截图交负责人按发布清单验收。

## 已确认事实（禁止重新推导）

- `settings.ts` 的 `readCursorStallMode` / `setCursorStallMode` 已共用配置锁。`getSettings` / `setSettings` 已处理普通字段的读、合并保存、刷新和回读。复用一个档位校验，加入同一次 `writeSettings` 配置事务，保留专用核心入口和旧配置兼容。无需加桥方法。
- `readCursorStallRecord` 在 `src/core/job.ts`，原因翻译 `cursorStallLabel` 在 `src/core/execution-guard-runtime.ts`。`publicJob` 是公开任务投影，通道来源复用 roster。只把展示所需字段送进窗口，使用核心观察的清醒时长，不拿墙钟估计。

## Active findings

- none

## 源码锚点（最多 5 个）

1. `src/core/settings.ts` — `settings`、`writeSettings`、`readCursorStallMode`。
2. `app/main/actions.ts` — `settingsPatch`、`settingsActions`。
3. `src/core/view.ts` — `publicJob`，公开任务记录。
4. `app/renderer/components/Settings.tsx` — `save`、“选手与模型”。
5. `app/renderer/components/Detail.tsx` — `JobBody`。

## 修改白名单

- `src/core/settings.ts`
- `app/shared/ipc.ts`
- `app/main/actions.ts`
- `src/core/view.ts`
- `src/core/view-types.ts`
- `app/renderer/components/Settings.tsx`
- `app/renderer/components/Detail.tsx`
- `test/autopilot-desktop.test.ts`
- `test/ui/settings-workers.test.tsx`
- `test/ui/detail.test.tsx`
- max_modified_files: `10`

## 明确非目标

沿用运行时档位与停止策略、权限、隔离、阈值及统一界面部件，不加依赖、真实探测或新 IPC 方法。不要改其他任务的文件或测试断言。

## 定向验证（最多 5 条）

1. `XAGENTS_HOME=$(mktemp -d /tmp/captain-lead/072-bridge.XXXXXX) node --test --test-timeout=180000 test/autopilot-desktop.test.ts` — 桌面受信桥、文件冷读、任务投影。
2. `XAGENTS_HOME=$(mktemp -d /tmp/captain-lead/072-ui.XXXXXX) npm run test:ui -- test/ui/settings-workers.test.tsx test/ui/detail.test.tsx` — 设置和详情组件。
3. `XAGENTS_HOME=$(mktemp -d /tmp/captain-lead/072-ts.XXXXXX) npm run typecheck` — 类型检查。

## 禁止验证

执行者不运行全量套件、构建、窗口冒烟或真实选手。设置 `TMPDIR=/tmp/captain-lead`，用本地替身，禁止联网、读写真实设置。不要删除文件、目录或运行会丢改动的 Git 命令。

## 已知基线失败

无已知失败。TASK-074 收口时核心 1542 通过、10 跳过；界面 387 通过。

## 单次执行预算

- budget_mode: `prompt_soft`
- soft_timebox_minutes: `30`
- soft_call_limit: `28`
- runner_limit_reference: `none`
- max_correction_rounds: `1`
- on_budget_stop: `return partial + checkpoint; do not claim completed or blocked`

## 停止条件

需碰白名单之外、增加权限或依赖、调整受保护旧断言、调用真实通道时停下报告。

## 精简 Implementation Report（固定格式）

- outcome: `completed | partial | blocked`
- handoff: `none | checkpoint`
- stop_reason: 停止原因或 `none`
- workspace_branch: `[绝对路径] @ [分支]`
- changed_files: 仅列路径
- completed_scope: 可见结果和测试
- remaining_gaps: 具体缺口或 `none`
- anchors_touched: 符号与测试名
- verification: 命令、`PASS | FAIL | NOT_RUN` 与 `latest_code_covered: yes | no`
- active_findings: `none` 或逐条列出
- scope_or_baseline_notes: 只写新事实
