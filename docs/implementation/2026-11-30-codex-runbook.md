# Codex 执行手册（2026-11-30 起）

给 Codex 用：照着这份手册，一次推进一个任务。规矩来自 [ADR-005](../decisions/ADR-005-review-stop-loss.md)，顺序来自 [TASK_LIST.md](../TASK_LIST.md)“当前阶段”。

## 执行顺序

同时在做的任务不超过 3 个；排在前面的没有收口，后面的不开工，除非下表写了可以并行。

| 顺序 | 任务 | 说明 |
|---|---|---|
| 1 | TASK-053 测试基线修复 | 全量 `npm test` 变绿，是后面每次验收的底子 |
| 2 | TASK-059 命令行按执行胶囊派活 | 主人要从 Claude Code 指挥，优先 |
| 2 | TASK-052 拆分推进器 | 只搬移代码，不改行为；可以和 054、057 并行 |
| 2 | TASK-054 拆分子任务恢复现场失效时转交主人 | |
| 2 | TASK-057 停滞看管接入生产 | |
| 3 | TASK-055 成本资料页面与专用桥迁入主仓 | 从 `.worktrees/task-018` 迁入 |
| 4 | TASK-056 本地预算双账本接入派发与运行 | |
| 5 | TASK-043 前置解除后的自动规划与激活 | |
| 6 | TASK-026 项目内与跨项目授权并行队列 | |
| 7 | TASK-061 Claude Code 选手接入 | 等 TASK-060 真机探针完成；060 Codex 在隔离里跑不了，由负责人做 |
| 8 | TASK-062 自动负责人可选 Claude Code | 等 061、052 |
| 9 | TASK-058 通道探测手动入口 | P2 |
| 之后 | TASK-051 单一权威记录 | 动手前先写 ADR-006，等主人确认 |

## 每个任务一轮的流程

1. **找当前胶囊**：读 `docs/tasks/TASK-0xx.md` 的 `current_attempt`。
   - 对应的 `docs/execution/TASK-0xx/attempt-NN.md` 存在且是 `READY`：直接执行它。
   - 任务还是 `DRAFT`：先按 `docs/tasks/TEMPLATE.md` 和现有胶囊的格式写第一轮胶囊（`attempt-01.md`，`READY`）。修改白名单、定向验证、停止条件都要写清楚。然后把任务改成 `READY`、`current_attempt: 01`，同步 TASK_LIST 那一行。
2. **执行**：只改胶囊白名单里的文件。最小改动，不顺手重构。
3. **验证**：跑胶囊里的定向验证，一律带临时 `XAGENTS_HOME`。收口前再跑一次 `npm run typecheck`、`npm test`、`npm run test:ui`。隔离里 `ps` 报 EPERM 造成的失败单独列出，不算本任务失败。
4. **自查**：按 ADR-005 判断。
   - 只有会重复启动执行者、丢失或覆盖主人的改动、越过权限/预算/隔离、让规划半套可见、泄露凭据的问题才算阻塞。
   - 其余写成 `accepted_note`。
   - 新发现、但属于别的任务范围的缺口，写进那个任务，不在这里修。
5. **写记录**：写 `docs/reviews/TASK-0xx/attempt-NN.md`，格式照抄最近的复审记录，`reviewer_role` 写 `executor-self-check`。
   - 通过：verdict 写 `PASSED_WITH_NOTES`；胶囊改成 `CLOSED`；任务改成 `PASSED_WITH_NOTES`、`current_attempt: none`；同步 TASK_LIST；验收矩阵补一段。
   - 没通过：verdict 写 `CHANGES_REQUESTED`；写下一轮胶囊 `attempt-(NN+1).md`（`revision_reason: changes_requested`）；同步任务和 TASK_LIST。
6. **停**：一个任务一轮做完就停，输出报告，等主人或负责人复审。不要接着做下一个任务。

## 硬性禁止

- 不提交、不 push、不用 `git stash`、不回滚别人的未提交改动、不整文件覆盖。
- 不放宽任何安全规则：AGENTS.md 安全底线、能力门、项目自动发布授权（缺省关闭）、预算、隔离。
- 不联网，不启动真实选手或真实负责人，不做收费调用。需要真实环境的验证，写进 `docs/release-checklist.md`。
- 同一任务返工满 5 轮：停下，不再开新轮，在报告里给出“按已证明范围收口”或“拆分”的建议。

## 什么时候必须停下来问主人

- 要改白名单外的文件，或者改动文件数超过胶囊上限。
- 要改产品行为才能让测试通过，而胶囊没允许。
- 碰到架构选择（例如 TASK-051 的 ADR-006）、新依赖、新权限或凭据。

## 报告格式（每轮结束输出，中文）

- 做了哪个任务、哪一轮，结果是 `completed`、`partial` 还是 `blocked`。
- 改了哪些文件；每个修复的原因和改法。
- 每条验证命令的结果（PASS / FAIL / NOT_RUN），以及是否覆盖了最新代码。
- 写了或改了哪些文档（复审记录、胶囊、任务状态）。
- 下一步建议：下一个该做的任务，或者需要主人决定的事。
