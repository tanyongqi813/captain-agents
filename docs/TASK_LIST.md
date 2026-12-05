# 功能任务清单

这里登记经过架构拆分、可交给实现代理执行的功能任务。状态以各 Task Spec 为准；Codex 负责规划与评审，实现代理只执行当前 `READY` 或被要求修正的任务。

| ID | 标题 | 状态 | 优先级 | 难度 | 前置任务 | 当前执行 |
|---|---|---|---|---|---|---|
| [TASK-001](tasks/TASK-001.md) | 原生文件夹选择与安全项目登记桥 | PASSED | P1 | High | none | none |
| [TASK-002](tasks/TASK-002.md) | 设置页可视化登记项目 | PASSED | P1 | Medium | TASK-001 | none |
| [TASK-003](tasks/TASK-003.md) | 已登记项目的管理与高级配置 | PASSED | P2 | Medium | TASK-002 | none |
| [TASK-004](tasks/TASK-004.md) | 负责人规则接入项目任务台账 | PASSED | P1 | Low | none | none |
| [TASK-005](tasks/TASK-005.md) | 安全识别 TASK_LIST 与 Task Spec | PASSED | P1 | High | TASK-004 | none |
| [TASK-006](tasks/TASK-006.md) | 工作台任务规划视图与受控派发 | PASSED_WITH_NOTES | P1 | High | TASK-005 | none |
| [TASK-007](tasks/TASK-007.md) | 项目群聊支持 Cursor 成员 | PASSED_WITH_NOTES | P1 | High | none | none |
| [TASK-008](tasks/TASK-008.md) | 执行预算、停滞判定与可靠收尾 | PASSED | P1 | High | none | none |
| [TASK-009](tasks/TASK-009.md) | 自治执行记录与确定性推进器 | PASSED | P1 | High | TASK-006, TASK-008 | none |
| [TASK-010](tasks/TASK-010.md) | 负责人 AI 诊断与有界恢复协议 | PASSED | P1 | High | TASK-009 | none |
| [TASK-011](tasks/TASK-011.md) | 安全细拆、专用副本与自动验收闭环 | PASSED | P1 | High | TASK-010 | none |
| [TASK-012](tasks/TASK-012.md) | 无人看守控制台与恢复证据展示 | PASSED | P2 | Medium | TASK-011, TASK-013 | none |
| [TASK-013](tasks/TASK-013.md) | 需要主人事件与飞书可靠投递底座 | PASSED | P1 | High | TASK-010 | none |
| [TASK-014](tasks/TASK-014.md) | 设置页接入飞书机器人 | PASSED | P2 | High | TASK-013 | none |
| [TASK-015](tasks/TASK-015.md) | 按完成总成本生成派活参考 | PASSED | P2 | High | TASK-017 | none |
| [TASK-016](tasks/TASK-016.md) | 正常复审沉淀评分与难度证据 | PASSED | P2 | High | TASK-011, TASK-017 | none |
| [TASK-017](tasks/TASK-017.md) | 完成成本账本与中转站计价依据 | PASSED | P2 | High | none | none |
| [TASK-018](tasks/TASK-018.md) | 设置成本资料与额度未知时的预算 | BLOCKED | P1 | High | TASK-017 | none |
| [TASK-019](tasks/TASK-019.md) | Kimi 套餐查询与多窗口派发检查 | PASSED | P2 | High | none | none |
| [TASK-020](tasks/TASK-020.md) | Task Spec 执行边界进入派活题目 | PASSED | P1 | Medium | none | none |
| [TASK-021](tasks/TASK-021.md) | DeepSeek/Kimi 上下文节流适配 | PASSED | P1 | Medium | TASK-020 | none |
| [TASK-022](tasks/TASK-022.md) | 负责人提示词与执行胶囊解耦 | PASSED | P1 | Low | TASK-020, TASK-021 | none |
| [TASK-023](tasks/TASK-023.md) | 负责人切换与诊断角色澄清 | PASSED | P1 | Medium | TASK-022 | none |
| [TASK-024](tasks/TASK-024.md) | 规划共享契约与安全迁移校对 | PASSED | P1 | High | TASK-023 | none |
| [TASK-025](tasks/TASK-025.md) | 直接消费执行胶囊派活 | PASSED | P1 | High | TASK-024 | none |
| [TASK-026](tasks/TASK-026.md) | 项目内与跨项目授权并行队列（冻结） | DRAFT | P1 | High | TASK-025, TASK-027, TASK-028, TASK-029, TASK-030 | none |
| [TASK-027](tasks/TASK-027.md) | 单负责人复审与人工等价交接 | PASSED | P1 | High | TASK-025, TASK-039, TASK-040 | none |
| [TASK-028](tasks/TASK-028.md) | 规划事务、审计链与认领租约 | PASSED_WITH_NOTES | P1 | High | TASK-027 | none |
| [TASK-029](tasks/TASK-029.md) | 有序写手回退与最终失败通知 | PASSED_WITH_NOTES | P1 | High | TASK-027, TASK-028 | none |
| [TASK-030](tasks/TASK-030.md) | 任务能力画像与初始执行者选择 | DRAFT | P2 | High | TASK-016, TASK-025 | none |
| [TASK-031](tasks/TASK-031.md) | 连接模型目录与实际运行身份同步 | PASSED_WITH_NOTES | P1 | High | TASK-025 | none |
| [TASK-032](tasks/TASK-032.md) | 连接推理强度默认值与能力校验 | PASSED_WITH_NOTES | P1 | High | TASK-031 | none |
| [TASK-033](tasks/TASK-033.md) | 每日预估金额账本与双阈值 | PASSED_WITH_NOTES | P1 | High | TASK-031 | none |
| [TASK-034](tasks/TASK-034.md) | 金额看管与达到上限独立停机 | PASSED_WITH_NOTES | P1 | High | TASK-033 | none |
| [TASK-035](tasks/TASK-035.md) | 连接编辑中的每日费用配置与状态展示 | PASSED_WITH_NOTES | P1 | High | TASK-032, TASK-034 | none |
| [TASK-036](tasks/TASK-036.md) | 执行通道有界读取探测与阶段证据 | PASSED_WITH_NOTES | P1 | High | none | none |
| [TASK-037](tasks/TASK-037.md) | 执行进度与重复读取的确定性检测 | PASSED_WITH_NOTES | P1 | High | TASK-036 | none |
| [TASK-038](tasks/TASK-038.md) | 停滞看管接入与有界停机证据 | PASSED_WITH_NOTES | P1 | High | TASK-037 | none |
| [TASK-039](tasks/TASK-039.md) | 负责人有界证据包与五动作协议底座 | PASSED | P1 | High | TASK-025 | none |
| [TASK-040](tasks/TASK-040.md) | 增量执行胶囊编译与边界继承 | PASSED | P1 | High | TASK-039 | none |
| [TASK-041](tasks/TASK-041.md) | 桌面显式启用负责人复审流程 | PASSED | P1 | High | TASK-027 | none |
| [TASK-042](tasks/TASK-042.md) | 负责人决定与待处理胶囊的只读展示 | PASSED | P1 | High | TASK-027, TASK-041 | none |
| [TASK-043](tasks/TASK-043.md) | 前置解除后的自动规划与激活（多项目、每项目一条线） | PASSED_WITH_NOTES | P1 | High | TASK-045, TASK-046, TASK-075, TASK-077, TASK-078, TASK-079, TASK-080, TASK-081, TASK-082 | none |
| [TASK-044](tasks/TASK-044.md) | 已通过任务的旧无人看守记录归档 | DRAFT | P2 | Medium | TASK-042 | none |
| [TASK-045](tasks/TASK-045.md) | 修复胶囊自动续跑与执行器回退 | PASSED_WITH_NOTES | P1 | High | TASK-028 | none |
| [TASK-046](tasks/TASK-046.md) | 拆分子任务模型与自动汇合 | PASSED_WITH_NOTES | P1 | High | TASK-045 | none |
| [TASK-047](tasks/TASK-047.md) | 桌面白屏复现与恢复入口 | PASSED_WITH_NOTES | P1 | Medium | none | none |
| [TASK-048](tasks/TASK-048.md) | 异步执行登记与报告领取协议 | DRAFT | P2 | High | none | none |
| [TASK-049](tasks/TASK-049.md) | 公开 HTTPS 中继与例程回报联调 | DRAFT | P2 | High | TASK-048 | none |
| [TASK-050](tasks/TASK-050.md) | 异步选手配置与手动派发 | DRAFT | P2 | High | TASK-049 | none |
| [TASK-051](tasks/TASK-051.md) | 规划存储收敛为单一权威记录 | DRAFT | P2 | High | TASK-028 | none |
| [TASK-052](tasks/TASK-052.md) | 拆分无人看守推进器 | PASSED_WITH_NOTES | P2 | Medium | TASK-045 | none |
| [TASK-053](tasks/TASK-053.md) | 测试基线修复 | PASSED_WITH_NOTES | P1 | Low | none | none |
| [TASK-054](tasks/TASK-054.md) | 拆分子任务恢复现场失效时转交主人 | PASSED_WITH_NOTES | P1 | Medium | TASK-053 | none |
| [TASK-055](tasks/TASK-055.md) | 成本资料页面与专用桥迁入主仓（主人已取消） | BLOCKED | P1 | High | TASK-053 | none |
| [TASK-056](tasks/TASK-056.md) | 本地预算双账本接入派发与运行（主人已取消） | BLOCKED | P1 | High | TASK-055 | none |
| [TASK-057](tasks/TASK-057.md) | Cursor 停滞看管接入生产 | PASSED_WITH_NOTES | P1 | High | TASK-053 | none |
| [TASK-058](tasks/TASK-058.md) | 通道探测手动入口与审批时钟 | PASSED_WITH_NOTES | P2 | Medium | TASK-053 | none |
| [TASK-059](tasks/TASK-059.md) | 命令行按执行胶囊派活 | PASSED_WITH_NOTES | P1 | Medium | TASK-053 | none |
| [TASK-060](tasks/TASK-060.md) | Claude Code 选手真机探针 | PASSED_WITH_NOTES | P1 | High | none | none |
| [TASK-061](tasks/TASK-061.md) | Claude Code 选手接入 | PASSED_WITH_NOTES | P1 | High | TASK-060, TASK-053 | none |
| [TASK-062](tasks/TASK-062.md) | 自动负责人可选 Claude Code（核心和命令行） | PASSED_WITH_NOTES | P1 | High | TASK-061, TASK-067, TASK-052 | none |
| [TASK-063](tasks/TASK-063.md) | 进程回收测试在全量并发下稳定通过 | PASSED_WITH_NOTES | P1 | Low | none | none |
| [TASK-064](tasks/TASK-064.md) | 新项目规划必须通过工作台校验 | PASSED_WITH_NOTES | P1 | Low | none | none |
| [TASK-065](tasks/TASK-065.md) | 规划技能纳入仓库并与工作台契约同步 | PASSED_WITH_NOTES | P2 | Medium | none | none |
| [TASK-066](tasks/TASK-066.md) | 按胶囊派活可以选派活起点 | PASSED | P2 | Medium | none | none |
| [TASK-067](tasks/TASK-067.md) | Claude Code 选手登录、续接与设置页名单修正 | PASSED_WITH_NOTES | P1 | Medium | TASK-061 | none |
| [TASK-068](tasks/TASK-068.md) | Codex 额度显示读到旧数据 | PASSED_WITH_NOTES | P2 | Medium | none | none |
| [TASK-069](tasks/TASK-069.md) | 桌面应用里的无人看守授权页 | PASSED_WITH_NOTES | P1 | Medium | TASK-043 | none |
| [TASK-070](tasks/TASK-070.md) | 桌面选择缺省自动负责人 | PASSED_WITH_NOTES | P1 | Medium | TASK-062 | none |
| [TASK-071](tasks/TASK-071.md) | 缺省自动负责人设置回归预期 | PASSED_WITH_NOTES | P1 | Low | TASK-062 | none |
| [TASK-072](tasks/TASK-072.md) | 桌面设置 Cursor 停滞处理 | PASSED_WITH_NOTES | P1 | Medium | TASK-057 | none |
| [TASK-073](tasks/TASK-073.md) | 固定负责人派活与验证脚本 | PASSED_WITH_NOTES | P1 | Medium | none | none |
| [TASK-074](tasks/TASK-074.md) | macOS 回收进程组时把只剩僵尸的组当成已回收 | PASSED | P1 | Medium | none | none |
| [TASK-075](tasks/TASK-075.md) | 无人看守下一项和草稿事实核对 | PASSED_WITH_NOTES | P1 | Medium | TASK-045, TASK-046 | none |
| [TASK-077](tasks/TASK-077.md) | 首轮执行说明与待发布规划核对 | PASSED_WITH_NOTES | P1 | Medium | TASK-075 | none |
| [TASK-078](tasks/TASK-078.md) | 保存与核对无人看守的项目授权 | PASSED_WITH_NOTES | P1 | Medium | TASK-077 | none |
| [TASK-079](tasks/TASK-079.md) | 授权后发布草稿的首轮规划 | PASSED_WITH_NOTES | P1 | High | TASK-077, TASK-078 | none |
| [TASK-080](tasks/TASK-080.md) | 冻结与重建验收补丁 | PASSED_WITH_NOTES | P1 | High | TASK-079 | none |
| [TASK-081](tasks/TASK-081.md) | 无人看守队列的项目级领取 | PASSED_WITH_NOTES | P1 | High | TASK-079 | none |
| [TASK-082](tasks/TASK-082.md) | 无人看守草稿规划的负责人回包 | PASSED_WITH_NOTES | P1 | Medium | TASK-079 | none |
| [TASK-083](tasks/TASK-083.md) | 核对桌面冒烟测试的桥接口清单 | PASSED | P1 | Low | TASK-078 | none |

## 当前阶段

- **收口调整（2026-11-30，[ADR-005](decisions/ADR-005-review-stop-loss.md)）**：TASK-028 返工 28 轮没收口，原因是目标被复审不断扩大、防护标准高于实际威胁、要求真实证据却不允许真实调用。从今天起：
  - 复审只把会重复启动、丢改动、越权、半套规划、泄露凭据的问题算阻塞，其余记注记。
  - 同一任务返工满 5 轮必须做收口评估。
  - 真实供应商证据移到 `release-checklist.md`。
  - 同时在做的任务不超过 3 个，每通过一个就单独提交一次。
- 执行顺序：
  1. ~~TASK-028 attempt-29~~：2026-11-30 已收口为 `PASSED_WITH_NOTES`，定向测试 183/183 通过。[复审记录](reviews/TASK-028/attempt-29.md)
  2. ~~收口盘点~~（2026-11-30 完成）：045、029、046、031～035、036（离线部分）、037、038（离线部分）整项收为 `PASSED_WITH_NOTES`。018 的成果还在原副本，拆成 055、056 接替，原任务标 `BLOCKED`。剩余缺口另开 053～058。
  3. 接下来（同时最多 3 个）：TASK-053 测试基线 → TASK-052 拆分推进器 / TASK-054 / TASK-057 → TASK-043 → TASK-058。（2026-11-30 主人定：成本这条线 018/055/056 取消；026 冻结回草稿，030 保持草稿。）
  4. TASK-051（单一权威记录）在 052 之后做，动手前先写 ADR-006，由主人确认。
  - Claude Code 当负责人（[ADR-007](decisions/ADR-007-claude-code-lead.md)，2026-11-30 主人定两种都要）：已用 `xagents connect claude` 接入。053 之后先做 059（命令行按胶囊派活）；060 真机探针可以并行，由负责人在隔离外跑；接着 061 → 062（062 等 052 拆完）。
  - 规划技能（2026-11-30）：`~/.claude/skills/architect-pm-handoff` 是指向 Codex 那份的链接，两边共用；技能的自动提交和自动 push 已关闭，由主人提交。新项目规划必须通过 `xagents plan verify`，写进共享规矩见 TASK-064。同日给技能补了复审止损（与 ADR-005 一致）、通过后的状态写法、有工作台时只走 xagents 派活；技能纳入仓库并与契约同步见 TASK-065。
  - **开发通道（主人 2026-11-30 定）**：工作台完整落地前，本项目的开发只用 Codex 和 Cursor，由负责人直接调用命令行（`codex exec` 加 `workspace-write`、`cursor-agent -p` 加 `--sandbox enabled`），在主工作区改动，负责人复审并在隔离外复跑测试。这是对常驻规矩“派活一律用 xagents”的明确例外；落地后再切到 xagents。Cursor 只用主人设置里开着的模型（目前是 Grok 4.7）。
  - **2026-12-02 排查**：全量测试反复出现的三项通道探测回收失败是同一个产品缺陷（macOS 给只剩僵尸的进程组发信号返回 EPERM），也影响正式派活；修复立为 TASK-074（P1，下一个做），见 [排查报告](implementation/2026-12-02-task-058-cleanup-root-cause.md)。
  - **2026-12-01 交接**：负责人从 Claude Code 交给 Codex，先读 [交接说明](implementation/2026-12-01-lead-handoff.md)。
  - Codex 按 [执行手册](implementation/2026-11-30-codex-runbook.md) 一次推进一个任务。
  - **本轮进度**：047、052、054 已带备注收口。054 定向恢复测试 12/12 通过，真机冒烟待验。后续按手册推进 TASK-062。[054 复审记录](reviews/TASK-054/attempt-01.md)
  - TASK-062 核心和命令行、TASK-071 设置回归、TASK-070 桌面设置与启动弹窗均已带备注收口。最新全量核心只剩 TASK-058 已登记的执行阶段回收超时。[070 复审记录](reviews/TASK-070/attempt-01.md)
  - TASK-057 已带备注收口。Cursor 三档的核心和回交证据已核对，默认关。桌面 TASK-072 依更新后的界面规范后续接入。真实校准和通道冒烟仍待验。[057 复审记录](reviews/TASK-057/attempt-03.md)
  - TASK-073 已带备注收口。固定脚本已用于隔离外复跑，后续派活和验证统一用它们。修改脚本先问主人。本轮联合定向 265/265、全量界面 387/387、全量核心 1535 通过 10 跳过，3 项失败均归 TASK-058。[073 复审记录](reviews/TASK-073/attempt-02.md)
  - TASK-074 已收口。macOS 进程组回收修复后，四个受保护用例满载各连续通过 10 次。全量核心 1542 通过、10 跳过、0 失败，界面 387/387。TASK-058 保留手动入口和单调时钟检查。[074 复审记录](reviews/TASK-074/attempt-01.md)
  - TASK-072 已带备注收口。核对 Cursor 停滞三档、失败回读和任务详情，核心 1544 通过、10 跳过，界面 396/396。浅色、深色和窄窗已看图，系统展开菜单留发布验收。[072 复审记录](reviews/TASK-072/attempt-03.md)
  - TASK-075 已带备注收口。草稿沿用权威结构诊断，可选中文段落只提供准备提示。联合定向 89/89，核心 1555 通过、10 跳过，界面 396/396。TASK-043 后续沿用现有首轮胶囊校验和可派发名单。[075 复审记录](reviews/TASK-075/attempt-03.md)
  - TASK-077 已带备注收口。首轮胶囊只读预检复用现有规则。类型通过，联合定向 107/107、界面 396/396，全量核心有一项旧离线看管计时用例失败。下一项 TASK-078 补桌面确认的项目范围。[077 复审记录](reviews/TASK-077/attempt-01.md)
  - TASK-078 已带备注收口。真实分支与提交用 Git 精确查询，只有同名标签时拒绝保存和读取。定向 28/28，核心 1560 通过、10 跳过，界面 396/396。下一项 TASK-079 接规划事务。[078 复审记录](reviews/TASK-078/attempt-02.md)
  - TASK-079 已带备注收口。首轮事务在有效授权下发布并重读，冷进程只恢复同一申请。定向 135/135，核心 1564 通过、10 跳过，界面 396/396。TASK-043 仍需接领取、启动和接续；未纳入 Git 起点的已验收改动按 [ADR-008](decisions/ADR-008-accepted-patch-carryover.md) 叠给下一项，最多 3 件（主人 2026-12-03 定）。[079 复审记录](reviews/TASK-079/attempt-01.md)
  - TASK-043 已带备注收口。桌面授权后自动规划、跨登记库领取、崩溃恢复和通过后接续已接通。最后一版 Node 24 的定向 88/88，核心 1594 通过、10 跳过、0 失败，界面 396/396，构建和本机替身窗口 5/5 通过。真实供应商验证进发布清单。[043 复审记录](reviews/TASK-043/attempt-04.md)

- 2026-11-03实际恢复推进：046 current13正常独立子执行/共享预算/安全隔离/独立汇合已接，F-15已修；029 current07正常CLI候选回退与网络快照保持。整体未完成，不标整Task PASSED。剩余范围和统一复审检查点见 implementation/2026-11-03-remaining-delivery.md；下一首要子correct/有界运行恢复，再按真实依赖推进043/026。

- 负责人闭环进度（2026-10-27）：TASK-041/042 已完成只读复审入口和决定展示。后续按安全优先级执行：TASK-028（P1 链中最先，规划事务/审计链/租约）→ TASK-045（P1，correct 自动续跑与新执行器回退）→ TASK-046（P1，split 子任务模型）→ TASK-043（P1，DRAFT 自动规划、一次性授权与通过后晋级）→ TASK-044（P2，旧运行归档与通知协调）。TASK-044 与 TASK-043 无技术依赖，只按产品优先级后置。

- 直接实施检查点（2026-10-26）：主人授权负责人直接开发。TASK-031 的 F-03 已修正并补双进程测试，手动目录查询已接持久缓存，界面与实际任务使用保存模型 ID；任务冻结模型与连接。TASK-032 已加默认推理强度；TASK-033～035 已实现共享人民币账本、原子预留、软/上限与无用量停止、编辑界面。均先标 IN_PROGRESS，不能等同发布验收通过；之前全量旧自治回归问题已修正，历史基线通过，最新模块定向验收和剩余事项见 implementation/2026-10-26-first-usable.md。未启动真实收费任务，未发布安装包。

- 执行通道稳定性（2026-10-22）：TASK-036 有界诊断 → TASK-037 有效进展与重复读取检测 → TASK-038 独立看管停止；安排在费用配置可用后、无人看守开放前。若优先使用 Cursor 通道，则在该通道试用前前移。真实探测不自动执行，不重启 IDE；样本不足不声称经常卡顿。该链与 TASK-028 的负责人重规划职责分开。

- 最早可用路线（2026-10-22）：先安全整合已通过的 TASK-024/025；随后 TASK-031 → TASK-032 → TASK-033 → TASK-034 → TASK-035，完成单任务受控派发与金额保护，再进行一次完整集成验收和小额真人冒烟。TASK-027 暂缓（保留未执行 Capsule）；TASK-028/029/030/026 属于后续无人看守阶段。派活流程日志请求数与未知值两项复审问题须在成本试用前修正。自动目录定时刷新可后置，首版必须先保证手动刷新、真实 ID 和默认强度正确。

- 可执行：P1 TASK-020/021/022/023 已完成，规划派发生成短执行胶囊，DeepSeek/Kimi 按 job 获得上下文节流规则，负责人接入、切换、选手执行合同与自动故障诊断已明确分层。TASK-015/016 本轮遗留修正已通过，状态 PASSED / P2，尚待安全整合与完整集成验收；TASK-018 复审为 CHANGES_REQUESTED / P1，F-01/F-03/F-04/F-06 已解决，下一轮修复 F-08/F-09，见 `execution/TASK-018/attempt-06.md`。保留已有独立副本，禁止整文件覆盖其他任务的新改动。
- 项目登记链：先打通安全、可测试的后台登记能力；界面和后续管理不能绕过该能力直接操作路径或登记文件。
- 规划驱动链：先统一负责人对任务台账的理解，再实现解析，最后接入工作台界面和派发；Task Spec 的推荐执行者不约束工作台选手。
- 无人看守链：先让每次执行都能有界停止并留下证据，再建自治执行台账和推进器，然后接负责人 AI 诊断/恢复，最后开放细拆、审查、验收和界面；任何阶段都不得无限重试。
- 主人通知链：TASK-010 先产出稳定的 `needs_owner` 原因；TASK-013 再把原因变成不依赖 AI 的持久通知事件并可靠投递；TASK-014 提供安全连接和测试入口。负责人 AI 额度耗尽本身也必须触发通知，不能让通知依赖同一个 AI。
- 成本与评价链：默认单家实现，负责人在正常复审后评分；以能达标为门槛，优先考虑完整任务成本，结合期限，最后检查剩余额度与预算。TASK-017 先提供失败/返工/复审/换人的成本依据，TASK-015 再给派活参考；TASK-018 接入价格、人工经验与额度未知时的本地预算；TASK-016 补齐难度/角色证据与幂等补评。不得为评分重复派题，不把轮换同池模型误当额度分流，也不把主人关于 DS 成本的经验写成固定供应商倍率。
- 群聊能力：主人已按 ADR-002 接受 Cursor 续接轮使用共享锁目录的有限风险；权限已收窄到 macOS Cursor 群聊续接轮并通过复审，真实窗口冒烟仍作为通过注记保留。
- Kimi 额度：TASK-019 已通过并整合；多窗口触顶、失败缓存、金额与统计口径已修正。集成补查修正了缺 Kimi 缓存时误刷新其他厂家停派依据的问题；账户来源未知单独落盘，其他家的有效事实保持不变。最终集成验收见 TASK-014 报告。
- 执行节流链：TASK-020 把精确锚点、可修改文件、修改上限、执行者验证和已知基线从 Task Spec 受限提取为短执行胶囊；TASK-021 按 roster 的 vendor 事实为 DeepSeek/Kimi 附加上下文节流提示；TASK-022 把负责人长期规划提示与选手本轮合同明确解耦。执行者只做定向验证，负责人在整合后做一次全量验收；平台不执行 Task Spec 里的命令。
- 自动领取链：TASK-024 先与 Architect PM Handoff 统一版本化契约并提供只读诊断、dry-run、原子迁移和语义对账；TASK-025 再让派活正文直接读取当前 Execution Capsule，模型适配保持为平台外层；TASK-026 最后增加主人显式授权、有限并发、跨项目的 READY 队列领取，不因打开应用擅自启动 backlog。
- 负责人与并行链：ADR-003 固定 Codex 单负责人。TASK-027 建立报告/证据回交，TASK-028 接入主动中断与重规划，TASK-029 实现单任务串行换人和最终通知，TASK-030 用能力画像选新任务的初始执行者；修订后的 TASK-026 最后开放项目内无写集冲突的多任务并行和跨项目公平领取。
