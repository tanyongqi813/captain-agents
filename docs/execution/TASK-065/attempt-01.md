# Execution Capsule — TASK-065 / attempt-01

- handoff_contract: `1`
- capsule_schema: `2`
- dispatch_state: `CLOSED`
- planning_source: `docs/tasks/TASK-065.md`
- task_id: `TASK-065`
- attempt: `01`
- revision_reason: `initial`
- priority: `P2`
- difficulty: `Medium`
- required_planning_lookup: `none`

## 本轮唯一目标

给仓库里的规划技能补齐权威契约，并用同一组文件夹具检验两种校验器可对照的行为。

## 本轮验收切片

1. 在 repository skill 的 `references/workbench-contract.md` 解释工作台权威、Python 补充；逐项列出现有 TypeScript 诊断码。补父子各自元数据、唯一归属、指纹及依赖，状态等待与独立汇合、完成证据、路径越界、截断和任务号不一致。以实际核心代码为准，旧格式与公开契约 1 不变。
2. 共享一个小夹具清单（相对文件路径到 Markdown 内容、预期 dispatchable 和完整诊断码）。TypeScript 用暂存的 Git 夹具目录调用 `readHandoffReport`，Python 用同一批文件调用 `validate_repository`；每个案例都校验预期，不靠两个实现互相生成期望。至少覆盖有效 READY、已通过带备注的前置、缺胶囊、状态或轮次冲突、编号不一致、缺依赖。工作台自己独有的诊断写明由它处理，不添加平行准入规则。
3. `docs/design-connect.md` 记录技能路径、Codex/Claude Code 链接、备份与恢复、如何将 `config.local.toml` 留机器本地以及如何运行两组测试，明确 `xagents connect` 不安装技能。
4. Python 保留原 41 项测试并加共用夹具。负责人用临时技能副本证明一边的规则故意偏移时测试失败，并在两边通过后核对实际工具链接。

## 已确认事实（禁止重新推导）

- 负责人已净复制公开的 22 个原技能文件到仓库，根忽略保护私有配置和缓存。现有本机真实技能及链接由负责人收尾；执行者只在仓库工作。
- 原公开版 Python 41/41，skill-creator 快速校验过。现有 8 项 fixture catalog 主要供迁移兼容；共用实际文档夹具从这里另加，不删旧测试。
- TypeScript 的 `assembleHandoff` 对应实际准入，`loadHandoffFiles` 拒绝路径越界并报告截断。拆分模型用 `split_relation`、`parent_task`、`parent_capsule` 与 `split_completion`；`split-join.ts` 核验独立复审及子项最新证据。Python 不是这些规则的第二权威。

## Active findings

- none

## 源码锚点（最多 5 个）

1. `src/core/task-plan.ts` — `assembleHandoff`、`loadHandoffFiles`、`splitRelations`（只读）。
2. `src/core/split-join.ts` — `validSplitCompletion`、`splitChildEvidence`（只读）。
3. `skills/architect-pm-handoff/references/workbench-contract.md` — 权威说明。
4. `skills/architect-pm-handoff/scripts/handoff_contract.py` — `validate_repository`（只读）。
5. `docs/design-connect.md` — 安装和恢复说明。

## 修改白名单

- `skills/architect-pm-handoff/references/workbench-contract.md`
- `skills/architect-pm-handoff/tests/fixtures/workbench/shared.json`
- `skills/architect-pm-handoff/tests/test_shared_workbench_contract.py`
- `test/workbench-skill-contract.test.ts`
- `docs/design-connect.md`
- max_modified_files: `5`

## 明确非目标

不改任何校验实现、派发脚本、工作台连接机制、运行时依赖、主人私有文件或本机链接。不重写技能入口和其他说明。

## 定向验证（最多 5 条）

1. `npm run typecheck`
2. `XAGENTS_HOME=$(mktemp -d) node --test --test-timeout=180000 test/workbench-skill-contract.test.ts`
3. `PYTHONDONTWRITEBYTECODE=1 python3 -m unittest discover -s skills/architect-pm-handoff/tests`
4. `git diff --check`

## 禁止验证

不跑全量 Node、构建、真实窗口或真实选手，不联网，不读主人的私有配置。

## 已知基线失败

- Python 41/41。工作台本仓库仅有已知 TASK-033 交叉引用，不是共用夹具。

## 单次执行预算

- budget_mode: `prompt_soft`
- soft_timebox_minutes: `24`
- soft_call_limit: `20`
- runner_limit_reference: `none`
- max_correction_rounds: `1`
- on_budget_stop: `return partial + checkpoint; do not claim completed or blocked`

## 停止条件

若需要改权威校验或发现共用用例有真实分歧，保留现场并报告两个观察值，不改规则硬凑一致。

## 精简 Implementation Report（固定格式）

- outcome: `completed | partial | blocked`
- handoff: `none | checkpoint`
- stop_reason: 原因或 `none`
- workspace_branch: 绝对路径和分支
- changed_files: 仅路径
- completed_scope: 实际结果
- remaining_gaps: 具体缺口或 `none`
- anchors_touched: 函数及测试名
- verification: 命令、`PASS | FAIL | NOT_RUN`、`latest_code_covered: yes | no`
- active_findings: `none`
- scope_or_baseline_notes: 新事实
