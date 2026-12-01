# 负责人交接说明（2026-12-01，Claude Code → Codex）

接手的负责人先读这份，再读 [执行手册](2026-11-30-codex-runbook.md)。这里只记录仓库文件里不容易看出来的现状和决定。

## 1. 2026-11-30～12-01 做了什么

- **TASK-028 卡 28 轮的原因和处理**：目标被复审不断扩大，防护标准高于实际威胁，又要求真实证据却禁止真实调用。处理办法是写了 [ADR-005](../decisions/ADR-005-review-stop-loss.md)（复审止损、信任边界、验收分层、在制品上限），按它把 028 收口。
- **收口盘点**：045、029、046、031～035、036 和 038 的离线部分、037 整项收为 `PASSED_WITH_NOTES`；剩余缺口拆成 053～058。
- **Claude Code 当选手**（[ADR-007](../decisions/ADR-007-claude-code-lead.md)）：060 真机探针 → 061 通道核心 → 067 登录、续接和名单修正，都已收口。自动负责人可选 Claude Code 是 TASK-062，还没做。
- 其他已收口：053（测试基线）、059（`xagents plan dispatch`）、063（进程回收测试）、064（新项目规划必须过 `xagents plan verify`，写进了共享常驻规矩）。
- 规划技能 `architect-pm-handoff`：Claude Code 和 Codex 共用一份（`~/.claude/skills/architect-pm-handoff` 链接到 `~/.codex/skills/architect-pm-handoff`）；自动提交和自动 push 已关；技能里补了复审止损。纳入仓库见 TASK-065。

## 2. 主人的决定（都已写进对应文档）

- 工作台完整落地前，开发只用 Codex 和 Cursor，由负责人直接调命令行，不走 xagents。
- 提交和 push 由主人自己做，负责人和执行者都不提交。
- 成本资料和本地预算这条线取消（018 结束，055、056 取消）；每日金额上限（033～035）保留。
- 026 并行队列冻结回草稿，030 保持草稿。043 按主人 12-01 的决定：多项目同时开发、每个项目一条线；授权只能在桌面应用给（TASK-069 做授权页），命令行只能查看、暂停、撤销；负责人可以在授权范围内、事实齐全时自动把草稿改成可派发。
- Claude Code 登录用平台自己的凭据存储（`xagents login claude`），不读主人的 `~/.claude`；订阅方式要等能查到订阅用量才开放。

## 3. 当前基线（2026-12-01，隔离外）

- `npm run typecheck` 通过；`npm run test:ui` 379/379。
- `npm test` 1497/1508：10 项按平台跳过；可能失败的只有 `test/channel-probe-bounded-fixture.test.ts` 的三项（「外层SIGTERM…」「外层abort…」「执行阶段总时限…」），机器忙时偶发，都是等满 10 秒才失败，属于产品代码的清理问题，已写进 TASK-058 验收。复审时把这三项当已知问题。
- `xagents plan verify captain-agents` 返回 2，唯一的错误是 `REVIEW_CROSS_REFERENCE TASK-033`：`docs/reviews/TASK-033/attempt-01.md` 的 `capsule` 写的是 `legacy-task-spec-only`。这是早期旧记录，按“历史记录不覆写”的规矩没有改；只要没有别的错误，就当作通过。
- 执行者在自己的隔离里跑不了 `ps`，`execution-guard*` 和进程类测试要由负责人在隔离外复跑。

## 4. 工作区

- 当前分支 `codex/custom-requirements`；`main` 落后很多（`xagents plan dispatch` 写死从 `main` 建副本，见 TASK-066），所以现在不能用工作台派活。
- 059～067 的代码改动和 11-30 以来的规划文档都还没提交，等主人处理。

## 5. 接下来

顺序见执行手册：052、054、047 可以先开（052 建议一轮只拆一个文件）；然后 062、057；再 043，然后 069（桌面授权页）；正式启用前做 066、058、068。

### 5.1 并行时要避开的冲突

所有执行者都在同一个工作区里改文件、跑测试。只有文件和测试都不重叠的任务才能同时派：

- **052 和 054 不要同时跑**：054 的测试（`test/lead-runtime.test.ts`）会导入 052 正在拆的推进器，拆到一半时测试会出现莫名其妙的失败。先做 052 第 1 轮，收口后再开 054。
- **052 和 047 可以同时跑**：047 只改界面（`app/renderer`、`docs/ui-spec.md`、`test/ui`），跑的是界面测试，不碰推进器。
- 052 的每一轮都要跑全量测试，期间不要再开其他会改 `src/core` 的任务。

### 5.2 第一批任务的已知事实（2026-12-01 负责人查过，写胶囊时直接用）

**TASK-052 第 1 轮：只拆 `src/core/autopilot.ts`**
- 文件 902 行、约 66KB，一行常常塞了好几个语句。对外导出按职责大致分成：
  - 第 32～180 行：类型和常量（`AutopilotState`、`AutopilotRun`、`AutopilotAction`、各种 `MAX_*`、`PRESETS` 等）；
  - 第 180～209 行：目录和文件位置（`autopilotsDir`、`autopilotDir`、`runFile`、`actionLockDir` 等）；
  - 第 210～562 行：登记文件的解析和校验（`parseRun`、`assertRun`），最大的一块；
  - 第 563～736 行：读写和创建（`readAutopilot`、`listAutopilots`、`updateAutopilot`、`guardAutopilotJob`、`transition`、`createAutopilot`）；
  - 第 737～763 行：预算（`aiAttempts`、`budgetUsed`、`exceededBudget`、`dispatchBudget`）；
  - 第 764～876 行：状态推进（`AutopilotEvent`、`ownerReason`、`advance`）；
  - 第 877～902 行：小工具（`newToken`、`canRetry`、`canContinue`、`diagnosesLeft` 等）。
- 仓库里的核心模块都是平铺在 `src/core/` 下（例如 `autopilot-flow.ts`、`autopilot-engine.ts`），新文件照这个习惯命名（例如 `autopilot-types.ts`、`autopilot-validate.ts`、`autopilot-store.ts`、`autopilot-state.ts`），`autopilot.ts` 保留并全部转出，其他文件的导入路径一个都不改。
- 拆的时候注意别造成循环导入（类型模块不能反过来导入读写模块）。
- 验收：拆分前后 `npm run typecheck`、`npm test`、`npm run test:ui` 的通过数完全一样（基线见第 3 节），测试文件一行不改；单个新文件不超过 30KB。

**TASK-047：桌面白屏的兜底和恢复入口**
- `app/renderer/main.tsx` 只有 12 行，第 12 行 `createRoot(root).render(<StrictMode><App /></StrictMode>)`，外面没有任何错误边界。
- 统一部件在 `app/renderer/ui/`（`Button`、`Card`、`Panel` 等，`ui/index.ts` 统一导出）。按 `docs/ui-spec.md` 第 7 节，新部件要放进 `app/renderer/ui/` 并在第 3 节登记；第 8 节列了 `test/ui-spec.test.ts` 会检查的规则：不许写死颜色、像素，`ui/index.ts` 导出的每个部件都必须在规范里出现等等。
- 先在 `docs/ui-spec.md` 加“出错页”一节（文案、按钮、状态颜色），再写代码。改完要截图检查浅色、深色、窄窗口；执行者在隔离里截不了图的话，写进发布清单交给主人。
- 界面测试放 `test/ui/`，参照现有的 `test/ui/App.test.tsx`；`test/ui/main.test.tsx` 测的是后台动作，和渲染入口无关，不要误改。

## 6. 剩下的任务一览

| 任务 | 状态 | 前置 | 要点 |
|---|---|---|---|
| 052 拆分推进器 | DRAFT | 045 已过 | 只搬代码；062 等它 |
| 054 子任务恢复现场失效时交给主人 | DRAFT | 053 已过 | 小活；等 052 第 1 轮收口再开 |
| 047 白屏兜底 | DRAFT | 无 | 只动界面，可和 052 并行 |
| 062 自动负责人可选 Claude Code | DRAFT | 061、067 已过；等 052 | 事实见任务说明 |
| 057 停滞看管接入生产 | DRAFT | 053 已过 | 先只对 Cursor 开放，缺省关闭 |
| 043 自动规划与激活 | DRAFT | 045、046 已过 | 多项目同时、每项目一条线；复用 `queue-consent.ts` |
| 069 桌面授权页 | DRAFT | 等 043 | 授权只能在桌面给 |
| 066 派活起点可选 | DRAFT | 无 | 工作台正式启用前完成 |
| 058 通道探测手动入口 | DRAFT | 053 已过 | 顺带修三项探测夹具失败，修好后全量才稳定全绿 |
| 068 Codex 额度显示读到旧数据 | DRAFT | 无 | P2 |
| 065 规划技能纳入仓库 | DRAFT | 无 | P2；会改 `~/.codex/skills` 的链接，动之前先备份 |
| 051 规划存储单一权威记录 | DRAFT | 028 已过 | P2；动手前先写 ADR-006，等主人确认 |
| 026 并行队列 | DRAFT（冻结） | — | 不要开 |
| 030、044、048～050 | DRAFT | — | 暂不排期 |
| 018、055、056 | BLOCKED | — | 主人已取消，不要开 |

## 7. 负责人自己怎么跑验证

- 两套规划校验每次改完文档都要跑，命令见执行手册第“每个任务一轮的流程”第 2 步。
- 全量测试要在隔离外跑（`ps` 和进程类测试在隔离里会报 EPERM）。如果负责人自己也运行在隔离里，就请主人在终端里跑 `XAGENTS_HOME=$(mktemp -d) npm test`，把结果贴回来；不要把隔离里的 EPERM 失败当成代码问题，也不要当成“已通过”。
- 全量 `npm test` 大约要 10～15 分钟，放后台跑，跑完再看结果；`test/lead-runtime.test.ts` 单独跑也要 8 分钟左右。

## 8. 等主人做的事

- 提交工作区里的改动（059～067 的代码和规划文档）。
- 发布清单 `docs/release-checklist.md` 末尾的真实冒烟：Claude 选手（`xagents login claude` → `xagents selfcheck` → 设置里打开 → 派一件小活并续接）等。
- 规矩更新：`xagents connect claude` 可以重跑一次同步新规矩；`xagents connect codex` 等工作台落地后再做（规矩里“派活一律用 xagents”和现阶段直接调命令行的约定冲突）。

## 9. 踩过的坑

- 写胶囊漏列文件：新增一种选手要改的地方远比想象的多（TASK-061 第 1 轮执行者零改动停下）。写胶囊前 grep 全仓按厂商/隔离写的 if 链。
- 返工轮的任务状态要写回 `READY`，写成 `CHANGES_REQUESTED` 平台就不认为可派发。
- 复审记录里通过时 `task_status` 一律写 `PASSED`（`PASSED_WITH_NOTES` 写在 verdict 和任务说明里），否则技能校验器会报错，工作台的校验不查这一项。
- 修一个问题可能引出另一个：TASK-061 修“至少保留一位”时，顺手把关闭的 Claude 从运行中的名单里删了，结果设置页看不到它（067 修好）。复审要看改动对其他调用方的影响，不只看测试通过。
- Codex 额度显示会读到旧数据（TASK-068），派活前别只信 `xagents quota`。
- 执行者跑到一半额度用完时不会交报告（TASK-061 第 3 轮），这时按工作区的实际 diff 和复跑结果写复审，下一轮胶囊要求它补交上一轮的说明。
- 只改一两行的小活（例如更新一处断言）交给 Cursor 就行，省 Codex 的额度。
- 不要用真命令去“试一下拒绝效果”：如果任务当时是 READY，命令真的会派出活（TASK-059 复审时被权限检查拦下过）。用替身测试覆盖。
