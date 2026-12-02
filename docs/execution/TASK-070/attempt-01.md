# Execution Capsule — TASK-070 / attempt-01

- handoff_contract: `1`
- capsule_schema: `2`
- dispatch_state: `CLOSED`
- planning_source: `docs/tasks/TASK-070.md`
- task_id: `TASK-070`
- attempt: `01`
- revision_reason: `initial`
- priority: `P1`
- difficulty: `Medium`
- required_planning_lookup: `none`

## 本轮唯一目标

把已通过的自动负责人核心设置接到桌面，主人可在设置选择或清空缺省人选，也可在启动弹窗显式选择受信负责人。

## 本轮验收切片

1. “选手与模型”放统一设置行和下拉框，展示具体型号、强度和“未设置”。候选由核心出具，仅限已开启、保留、平台支持、未确认下架的 Codex 或 Claude Code 及其允许的强度。保存和清空沿用现有受信窗口 `setSettings`、主进程字段校验和核心原子写入。写入时再核对平台/程序、主人策略、下架和强度，坏输入、未知字段零写入。
2. 认可目录确认下架时，保留并显示原名称和强度，加 `warn`“已下架，请重选”。撤下、关闭、强度失效或平台不可用显示“已不可用，请重选”。原值只供查看，候选里可选的仍按同一资格计算。查询报错既不误报下架，也不改存别的值。刷新视图即更新警告。
3. 无人看守启动弹窗只在显式勾负责人复审后用后台受信候选。允许 Codex 或 Claude Code，排除本次写手，既有审查者字段、强度和确认流程保留。候选失效时禁启动。后台仍检查所有条件；普通审查模式不变，已运行负责人不受本设置改动影响。
4. 定向桥和组件测试覆盖上述三项。扩展现有离线 Electron 冒烟，在浅色、深色、窄窗口截图新设置行和启动弹窗，截图落到已忽略的 `output/playwright`，执行者不打开窗口，负责人在批准后运行。

## 已确认事实（禁止重新推导）

- `readSettings` 返回 `defaultLead`，`writeSettings` 已按主人策略核对并支持 `null`。`isLeadWho`、`checkChoice`、`modelGone`、`listedWho` 是现成资格来源；现在单独存缺省还少平台/程序检查，可在原子保存内复用现成列表。
- `buildView` 已取已装/平台名单、完整选手展示和模型目录。用顶层只读投影提供选项及原选择状态，供两个界面共用。不要改 `View.settings` 形状里的其他字段，或增加跨桥方法。旧视图缺少新字段时保留旧兼容；生产使用新投影。
- `Settings` 已有合并保存、回读与失败回滚。主进程设置、模型刷新和撤下后都会发布新 `View`。`AutopilotStartDialog` 现有独立审查者控件不用改 IPC 字段。核心已经接受受信 Claude Code，桥的错误文案仍写“Codex”。
- 开工前 `test/autopilot-desktop.test.ts` 18/18，两个定向界面文件 30/30 通过。`test/e2e/lead-review.ts` 已有隔离的数据目录、替身和浅深窄窗口截图。使用测试缓存模拟下架，不请求真实模型目录。
- 界面文案和控件已在 `docs/ui-spec.md` 第 10 节“缺省自动负责人”与第 20 节第二项定好，核对这两处即可。

## Active findings

- none

## 源码锚点（最多 5 个）

1. `src/core/view.ts` — `buildView` 的目录、`listed`、`policy` 和返回视图。
2. `src/core/settings.ts` — `writeSettings` 对 `defaultLead` 的核对与落盘。
3. `app/main/actions.ts` — `settingsPatch` 与 `settingsActions`。
4. `app/renderer/components/Settings.tsx` — 单一保存队列与选手页。
5. `app/renderer/components/Autopilot.tsx` — `AutopilotStartDialog` 的候选和启动条件。

## 修改白名单

- `src/core/view.ts`
- `src/core/view-types.ts`
- `src/core/settings.ts`
- `app/shared/ipc.ts`
- `app/main/actions.ts`
- `app/main/autopilot-bridge.ts`
- `app/renderer/components/Settings.tsx`
- `app/renderer/components/Autopilot.tsx`
- `test/autopilot-desktop.test.ts`
- `test/ui/settings-workers.test.tsx`
- `test/ui/autopilot.test.tsx`
- `test/e2e/lead-review.ts`
- max_modified_files: `12`

## 明确非目标

- 不改 CLI 及核心运行身份，不改模型发现、授权、网络、预算、隔离和通知。沿用现有统一部件与变量。禁止改旧断言和其他任务的改动，不提交、不推送、不 stash。

## 定向验证（最多 5 条）

1. `XAGENTS_HOME=$(mktemp -d) node --test --test-timeout=180000 test/autopilot-desktop.test.ts` — 验证成功落盘、冷读、拒绝、目录、平台和核心启动资格。
2. `XAGENTS_HOME=$(mktemp -d) npm run test:ui -- test/ui/settings-workers.test.tsx test/ui/autopilot.test.tsx` — 验证选择、警告、过期候选、清空和保存失败。
3. `XAGENTS_HOME=$(mktemp -d) npm run typecheck` — 通过。
4. 负责人窗口验证 `XAGENTS_HOME=$(mktemp -d) npm run build` 后 `XAGENTS_HOME=$(mktemp -d) node --test test/e2e/lead-review.ts`。

## 禁止验证

- 执行者不跑全量、构建或真实窗口。测试全程使用临时 `XAGENTS_HOME`、临时用户数据和本地替身，禁止联网、读写真实设置或启动真实选手。

## 已知基线失败

- 定向未见失败。全量 TASK-058 通道探测回收问题已有记录。

## 单次执行预算

- budget_mode: `prompt_soft`
- soft_timebox_minutes: `35`
- soft_call_limit: `30`
- runner_limit_reference: `none`
- max_correction_rounds: `1`
- on_budget_stop: `return partial + checkpoint; do not claim completed or blocked`

## 停止条件

- 需改白名单外、改旧受保护断言、新依赖、新权限或真实凭据时停止并报告。

## 精简 Implementation Report（固定格式）

- outcome: `completed | partial | blocked`
- handoff: `none | checkpoint`
- stop_reason: 停止原因或 `none`
- workspace_branch: `[绝对路径] @ [分支]`
- changed_files: 仅列路径
- completed_scope: 逐条说明可见的结果和测试
- remaining_gaps: 具体缺口或 `none`
- anchors_touched: 仅列符号与测试名
- verification: 命令、`PASS | FAIL | NOT_RUN` 与 `latest_code_covered: yes | no`
- active_findings: `none` 或逐条列出
- scope_or_baseline_notes: 只写新事实
