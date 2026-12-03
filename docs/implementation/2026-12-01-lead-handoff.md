# 负责人交接说明（2026-12-01）

接手的负责人先读这份，再读 [执行手册](2026-11-30-codex-runbook.md)。这里只记录仓库文件里不容易看出来的现状和决定。

## 0. 本轮暂停点和恢复入口

2026-12-02 更新。TASK-054、062、071、070、057、073 已收口。下一项是 TASK-072 桌面停滞设置及任务详情，随后按执行手册推进。派活和验证改用 `scripts/lead/dispatch.sh` 和 `scripts/lead/verify.sh`。修改脚本先问主人。本轮定向 265 项与全量界面 387 项通过，全量核心的 3 项失败都已在 TASK-058 登记。[待办台账](../TASK_LIST.md)

TASK-072 已由 Cursor 三轮完成并收口。最后一轮类型检查、定向桥 22/22、核心 1544 通过 10 跳过、界面 396/396、构建和两种弹窗六张替身截图通过。TASK-043 先做 TASK-075，只读核对项目下一项和草稿资料，再接授权与实际启动。[TASK-072 复审](../reviews/TASK-072/attempt-03.md)

TASK-074 已随后修复上述回收失败。四个原用例满载各通过十次，全量核心 1542 通过、10 跳过、0 失败。TASK-058 仍保留手动入口和单调时钟检查。[TASK-074 复审](../reviews/TASK-074/attempt-01.md)

2026-12-03，TASK-075 第三轮已带备注收口。草稿复用权威任务诊断，中文段落只提供准备提示。类型检查、联合定向 89/89、核心 1555 通过和 10 跳过、界面 396/396。TASK-043 保持草稿，后续以现有胶囊校验和可派发名单为准。[TASK-075 复审](../reviews/TASK-075/attempt-03.md)

2026-12-03，TASK-077 首轮胶囊预检、TASK-078 桌面授权核对、TASK-079 授权后规划事务均已收口。最后一轮类型通过，定向 135/135、核心 1564 通过和 10 跳过、界面 396/396。TASK-043 仍需接项目领取、实际启动及下一项接续，待确认前一项改动尚未纳入授权 Git 起点时的接续方式。[TASK-079 复审](../reviews/TASK-079/attempt-01.md)

2026-12-01 暂停时，主人要求在 TASK-052 验收完后重启终端、把负责人的推理强度设为 `high` 再恢复。当时 TASK-054 仍为 `DRAFT`，两位执行者和负责人测试均已退出。

- **TASK-047 已带备注收口，可独立提交。** 加了渲染出错页和“重新读取”。负责人复跑定向界面 14 条、全量界面 382 条，均通过。替身模拟两个动态模型保存及冷启动未复现原白屏；注入异常能恢复，已保存设置保留。原白屏仍待取证，浅色、深色、窄窗口与弹窗截图在发布清单。提交范围是 047 的渲染入口、统一部件、界面规范、两份界面测试、任务说明、胶囊、复审、TASK_LIST 对应条目和发布清单的 047 条目。[复审记录](../reviews/TASK-047/attempt-01.md)
- **TASK-052 已带备注收口，可独立提交。** 两轮分别拆运行登记和推进引擎，保留原入口。负责人在隔离外复跑类型检查、定向 84 条和全量界面 382 条，均通过；核心 1508 条中 1496 通过、10 跳过、2 项为 TASK-058 已登记的外层 abort/SIGTERM 回收超时。两轮文件均少于 30,000 字节。构建、窗口冒烟未跑。提交范围是两轮复审列出的核心文件、任务说明、两轮胶囊和复审、TASK_LIST 对应条目。[第一轮复审](../reviews/TASK-052/attempt-01.md) · [第二轮复审](../reviews/TASK-052/attempt-02.md)
- **恢复从 TASK-054 开始。** 先查 `src/core/split-execution.ts` 的故障恢复和已经预留过的重启分支，以及 `test/lead-runtime.test.ts` 的“纯运行故障”用例。旧说明的行号会漂移，以当前函数和分支为准。之后按手册推进 062、057、043、069、066、058、068。065 和 051 排在后面，051 要先请主人确认 ADR-006。
- **现场和校验。** 分支仍是 `codex/custom-requirements`。负责人和执行者均未提交或推送，两项改动共用 TASK_LIST，请按条目分开归入各自提交。两套胶囊和复审校验已跑；工作台校验唯一已知错误仍为 TASK-033 的旧交叉引用。运行日志在 `/tmp/captain-lead/`，可能随重启清理，永久证据以复审记录为准。
- **执行通道。** Codex 两轮启动日志均确认 `reasoning effort: high` 和 `workspace-write`，Cursor 用 `grok-4.7-high` 和启用的隔离。本会话的 `nohup` 启动没有留下进程；确认无重复运行后，改用工具管理的命令会话，保留手册规定的提示词、报告、日志与退出码，仍按工具请求批准。新终端按手册优先操作。

## 1. 上一任负责人完成的工作（2026-11-30～12-01）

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

## 3. 接手时的历史基线（2026-12-01，隔离外）

- `npm run typecheck` 通过；`npm run test:ui` 379/379。
- `npm test` 1497/1508：10 项按平台跳过；可能失败的只有 `test/channel-probe-bounded-fixture.test.ts` 的三项（「外层SIGTERM…」「外层abort…」「执行阶段总时限…」），机器忙时偶发，都是等满 10 秒才失败，属于产品代码的清理问题，已写进 TASK-058 验收。复审时把这三项当已知问题。**2026-12-02 更新**：三项是同一个产品缺陷（macOS 给只剩僵尸的进程组发信号返回 EPERM，`killTree` 当成失败），修复是 TASK-074，见 [排查报告](2026-12-02-task-058-cleanup-root-cause.md)；074 收口后全量应当稳定全绿，届时不能再把这三项当已知问题。
- `xagents plan verify captain-agents` 返回 2，唯一的错误是 `REVIEW_CROSS_REFERENCE TASK-033`：`docs/reviews/TASK-033/attempt-01.md` 的 `capsule` 写的是 `legacy-task-spec-only`。这是早期旧记录，按“历史记录不覆写”的规矩没有改；只要没有别的错误，就当作通过。
- 执行者在自己的隔离里跑不了 `ps`，`execution-guard*` 和进程类测试要由负责人在隔离外复跑。

## 4. 工作区

- 当前分支 `codex/custom-requirements`；`main` 落后很多（`xagents plan dispatch` 写死从 `main` 建副本，见 TASK-066），所以现在不能用工作台派活。
- 接手时工作区干净。当前工作区含 047、052 和本次交接文档改动，提交由主人处理。

## 5. 接下来

本次恢复顺序看第 0 节。以下保留首批任务的现场说明，供需要查旧轮次时参照。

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

## 6. 任务状态一览

| 任务 | 状态 | 前置 | 要点 |
|---|---|---|---|
| 052 拆分推进器 | PASSED_WITH_NOTES | 045 已过 | 两轮已收口 |
| 054 子任务恢复现场失效时交给主人 | DRAFT | 053 已过 | 恢复后第一项 |
| 047 白屏兜底 | PASSED_WITH_NOTES | 无 | 代码已验收，真实截图留待发布前 |
| 062 自动负责人可选 Claude Code | DRAFT | 061、067、052 已过 | 054 后按手册推进 |
| 057 停滞看管接入生产 | DRAFT | 053 已过 | 先只对 Cursor 开放，缺省关闭 |
| 043 自动规划与激活 | DRAFT | 045、046、075、077～079 已过 | 领取、实际启动和接续待接；未纳入 Git 的已验收改动如何接续待确认 |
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

- 按第 0 节的范围提交工作区里的 047、052 和交接文档。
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
