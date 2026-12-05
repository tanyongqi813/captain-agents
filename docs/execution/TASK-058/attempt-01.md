# Execution Capsule — TASK-058 / attempt-01

- handoff_contract: `1`
- capsule_schema: `2`
- dispatch_state: `CLOSED`
- planning_source: `docs/tasks/TASK-058.md`
- task_id: `TASK-058`
- attempt: `01`
- revision_reason: `initial`
- priority: `P2`
- difficulty: `Medium`
- required_planning_lookup: `docs/ui-spec.md#10-设置页 — 离线通道探测行`

## 本轮唯一目标

桌面能手动确认后执行一次固定离线探测，过期或时钟回退的审批不能启动。

## 本轮验收切片

1. 在“设置 → 通用”增加“离线通道探测”入口。默认不跑，点开统一确认框后才调用守卫内的新 IPC，一次确认只跑一次，等待时不重复提交。确认说明仅检查本机的启动、读取和退出。只显示完成、失败、超时及有限测量数据。不传命令、路径、账户、审批令牌或原始输出。
2. 主进程只接收确认形状，用现有 `issueProbeApproval` 签发并通过 `runApprovedChannelProbe` 消费，生产不传入时间。把必经的 `authorizeSpawn` 交给 TASK-036 的现有 `runPreparedChannelProbe`。复用 `scripts/channel-probe-offline.ts` 的已有 `success` 小程序，把固定只读及回显内容提取成一处，CLI 与桌面共用。可信 Node 子程序只读自有临时目录里的固定文件并回传校验值；使用 `nodeRunner` 支持 Electron 的 Node 模式及最小环境。进程上限沿用有界探测，退出取消并等待已启动的探测正常收尾。无真实 Cursor CLI、账户、联网和收费路径。
3. 在生产的审批路径上记录最新实时时钟与单调经过时长；每个启动门发现倒退、已经到期或经过有效时限就拒绝，已消费记录不退回。显式传入的测试时间保持独立、保留签发前 1ms 边界。原来 Date mock 又传显式时间的 expiry 测试应改为模拟生产入口的真实调用方式并补一个仍在有效期内却回退的用例。
4. 测试确认参数不是 true 时零启动、确认与重复调用、简要结果、坏审批、生产回退。TASK-074 的受保护进程回收测试和实现一字不改。精确桥接口名单只加新入口。

## 已确认事实（禁止重新推导）

- TASK-036 的体检核心和 TASK-074 的回收已可复用。原 `runBoundedWorkerProbeFixture` 是依赖测试环境的 Cursor 替身验证，不把该函数改成实际供应商入口。可安全复用它底层的 `runPreparedChannelProbe`。
- `runApprovedChannelProbe` 当前用 1 秒差值区分注入与生产；真实调用未接入。TIME 界限及锁后再校验现成，继续用它，不写第二个审批器。
- 仅用现有统一界面部件，无外部权限和新依赖。

## Active findings

- none

## 源码锚点（最多 5 个）

1. `src/core/channel-probe-consent.ts` — `runApprovedChannelProbe`。
2. `src/core/channel-probe.ts` — `runPreparedChannelProbe` 只读参照，现有关闭门与固定文件结果。
3. `app/main/index.ts` — `ipcMain.handle`、`guard(event)`、退出等待。
4. `app/renderer/components/Settings.tsx` — 通用设置。
5. `test/channel-probe-expiry.test.ts` — 生产时间和锁的回归夹具。

## 修改白名单

- `src/core/channel-probe-consent.ts`
- `src/core/channel-probe.ts`（只提取固定离线替身常量）
- `scripts/channel-probe-offline.ts`（只引用共用常量）
- `app/main/channel-probe-bridge.ts`
- `app/main/index.ts`
- `app/preload/index.ts`
- `app/shared/ipc.ts`
- `app/renderer/components/Settings.tsx`
- `app/renderer/components/ChannelProbeSettings.tsx`
- `test/channel-probe-expiry.test.ts`
- `test/channel-probe-desktop.test.ts`
- `test/ui/settings-channel-probe.test.tsx`
- `test/ui/fixtures.tsx`
- `test/ui/bridge.test.tsx`
- `test/e2e/smoke.ts`
- max_modified_files: `15`

## 明确非目标

保留所有 TASK-074 受保护断言和 TASK-053 的签发前 1ms 用例，不改通道底层、联网、账户、自动探测或真实供应商授权。

## 定向验证（最多 5 条）

1. `npm run typecheck`
2. `XAGENTS_HOME=$(mktemp -d) node --test --test-timeout=180000 test/channel-probe-consent.test.ts test/channel-probe-expiry.test.ts test/channel-probe-desktop.test.ts test/channel-probe-cli.test.ts`
3. `XAGENTS_HOME=$(mktemp -d) npm run test:ui -- test/ui/settings-channel-probe.test.tsx test/ui/bridge.test.tsx`
4. `git diff --check`

## 禁止验证

不跑全量、构建、真实窗口或真实供应商，不联网。

## 已知基线失败

- none confirmed。TASK-074 四项回收已修，不能将再次失败记成旧基线。

## 单次执行预算

- budget_mode: `prompt_soft`
- soft_timebox_minutes: `45`
- soft_call_limit: `30`
- runner_limit_reference: `none`
- max_correction_rounds: `1`
- on_budget_stop: `return partial + checkpoint; do not claim completed or blocked`

## 停止条件

若只能依赖真实 CLI、联网、凭据、破坏原审批边界或修改受保护用例，停下报告。

## 精简 Implementation Report（固定格式）

- outcome: `completed | partial | blocked`
- handoff: `none | checkpoint`
- stop_reason: 原因或 `none`
- workspace_branch: 绝对路径及分支
- changed_files: 仅路径
- completed_scope: 实际结果
- remaining_gaps: 具体缺口或 `none`
- anchors_touched: 函数及测试名
- verification: 命令、`PASS | FAIL | NOT_RUN`、`latest_code_covered: yes | no`
- active_findings: `none`
- scope_or_baseline_notes: 新事实
