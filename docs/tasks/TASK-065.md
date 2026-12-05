# TASK-065 — 规划技能纳入仓库并与工作台契约同步

- handoff_contract: `1`
- status: `PASSED_WITH_NOTES`
- priority: `P2`
- difficulty: `Medium`
- dependencies: `none`
- current_attempt: `none`

## 业务结果
负责人用的规划技能 `architect-pm-handoff` 有版本记录；它说明的契约和工作台实际识别的规则始终一致，不会出现“技能说通过、工作台不认”。

## 非目标
不改 handoff_contract 1 的公开字段；不改工作台的校验逻辑；不把 Python 校验器改写成 TypeScript。

## 架构设计
- 把技能从 `~/.codex/skills/architect-pm-handoff`（不在任何 Git 仓库里）搬进本仓库 `skills/architect-pm-handoff/`，`~/.codex/skills` 和 `~/.claude/skills` 都改成链接到仓库这一份。`config.local.toml` 是主人的私有配置，不进仓库（加进 `.gitignore`），`__pycache__` 也不进。
- 契约文档 `references/workbench-contract.md` 补上工作台后来加的规则：拆分子任务关系（TASK-046 的 `split_*` 字段和汇合规则）、路径越界、截断、任务编号不一致。
- 新增一组共用样例（一批小型规划目录，每个附带“应当可派发的任务 / 应当报出的诊断码”）。工作台测试用 `src/core/task-plan.ts` 跑这批样例；技能测试用 Python 校验器跑同一批。两边对同一样例的结论不一致，测试就失败。
- 安装和链接步骤写进 `docs/design-connect.md` 或单独说明，`xagents connect` 不负责装技能（本任务不改 connect）。

## 兼容要求
链接搬完后，Codex 和 Claude Code 都能继续使用技能；技能自带的 41 项测试保持通过。

## 验收标准
1. 技能文件在仓库里有版本记录，主人私有配置不进仓库。
2. 契约文档覆盖工作台现有的全部诊断码，以及拆分子任务的写法。
3. 共用样例的一致性测试在工作台 `npm test` 和技能测试里都跑，并且都通过；故意改一边的规则时测试会失败。
4. `npm run typecheck`、`npm test` 通过。

## 依赖与排序
P2，排在 P1 功能任务之后。

2026-12-05 带备注收口。公共技能已纳入仓库工作区，两处本机技能入口已切换到同一份。42 个权威诊断码和拆分规则写入契约，6 个共用案例由工作台与 Python 一起核对。临时副本故意改偏一边规则时检测到差异。类型、全量核心、界面和 Python 均通过。私有配置仍留本机，提交按手册留给主人。[复审记录](../reviews/TASK-065/attempt-02.md)

## 主要接口
- `skills/architect-pm-handoff/`（新）
- `src/core/task-plan.ts`（只读，对照）
- `test/` 下新的一致性测试和共用样例

## 长期约束
工作台的解析器是唯一权威；技能的 Python 校验器只是补充，分叉时以工作台为准。

## 微批边界
- expected_primary_files: `4–6`
- exception_reason: `搬迁技能、补契约文档、共用样例和两边的一致性测试要一起完成，否则会出现一边改了、另一边没跟上的中间状态。`
