# Execution Capsule — TASK-059 / attempt-01

- handoff_contract: `1`
- capsule_schema: `2`
- dispatch_state: `READY`
- planning_source: `docs/tasks/TASK-059.md`
- task_id: `TASK-059`
- attempt: `01`
- revision_reason: `initial`
- priority: `P1`
- difficulty: `Medium`
- required_planning_lookup: `none`

## 本轮唯一目标
新增命令 `xagents plan dispatch <项目> <任务号> --who 选手:强度[:fast] [--who …] [--ro] [--extra "补充说明"]`，直接调用核心 `planDispatch`，让在终端里指挥的 AI 也能按当前执行胶囊派活。

## 本轮验收切片
- `src/cli/cli.ts` 的 `plan` 分支加 `dispatch` 子命令：解析参数，组成 `PlanDispatchInput`（`project`、`taskId`、`who`、`ro`、`extra`），调用 `src/core/plan-dispatch.ts::planDispatch`；成功后打印派出的任务号（和 `xagents run` 的输出风格一致，便于接着 `xagents wait/collect`）。
- 缺 `--who`、任务号格式不对、参数多余时打印用法并以非零退出码结束；核心抛出的中文错误原样显示，零派发。
- `help()` 的 plan 那几行加一条说明；指挥手册 `guide/commander.md` 在讲“从任务规划视图派发”的地方加一句：终端里用 `xagents plan dispatch`。
- 新测试证明：
  1. 对 `READY` 任务派出后，选手收到的题目正文包含当前胶囊全文（和桌面派发同样的规则）。
  2. 非 `READY`、依赖未满足、选手被主人禁用时拒绝，零派发。
  3. 参数错误时退出码非零。
  测试一律用替身选手和临时 `XAGENTS_HOME`，参照 `test/plan-dispatch.test.ts` 和 `test/chat-cli.test.ts` 已有的夹具写法。

## 已确认事实（禁止重新推导）
- `PlanDispatchInput = { project; taskId; who: string[]; ro?; autopilot?; extra? }`，`planDispatch` 已经做了全部校验（状态、依赖、胶囊指纹、规划快照、选手策略），命令行不能重复写规则（AGENTS.md：规则只写在核心）。
- 核心不支持 `--force`，命令行也不加。`autopilot` 字段只给无人看守内部用，命令行不暴露。
- 桌面应用的派发入口在 `app/main/index.ts` 第 406 行附近（`planActions`），只读参考，不改。

## Active findings
- none

## 源码锚点（最多 5 个）
1. `src/cli/cli.ts` — `cmd === 'plan'` 分支（约第 300 行）与 `help()`。
2. `src/core/plan-dispatch.ts` — `planDispatch`、`PlanDispatchInput`（只读）。
3. `guide/commander.md` — 规划派发说明。
4. `test/plan-dispatch.test.ts` — 夹具参考，新命令的测试可以加在这里或新建 `test/plan-cli.test.ts`。

## 修改白名单
- `src/cli/cli.ts`
- `guide/commander.md`
- `test/plan-dispatch.test.ts`
- `test/plan-cli.test.ts`
- max_modified_files: `3`

## 明确非目标
- 不改 `src/core/` 和 `app/` 下任何文件，不新增派发规则，不放宽任何检查。
- 不提交、不 push、不用 `git stash`，不启动真实选手，不联网。

## 定向验证（最多 5 条）
1. `XAGENTS_HOME=$(mktemp -d) node --test test/plan-dispatch.test.ts test/plan-cli.test.ts`（只跑实际存在的文件）
2. `XAGENTS_HOME=$(mktemp -d) node --test test/architecture.test.ts test/listed.test.ts`（核对命令清单和手册相关的现有断言）
3. `npm run typecheck`

## 禁止验证
不运行 build、e2e，不做真实外部调用。全量 `npm test` 由负责人复审时跑。

## 已知基线失败
- 隔离环境里 `ps` 会报 EPERM，与本任务无关。

## 单次执行预算
- budget_mode: `prompt_soft`
- soft_timebox_minutes: `45`
- soft_call_limit: `30`
- runner_limit_reference: `none`
- max_correction_rounds: `1`
- on_budget_stop: `return partial + checkpoint; do not claim completed or blocked`

## 停止条件
- 需要改 `src/core/` 才能实现：停下，写清楚原因。
- 有现有测试固定了 `help()` 或手册全文、必须改白名单外的测试：停下报告。

## 精简 Implementation Report（固定格式）
- outcome: `completed | partial | blocked`
- handoff: `none | checkpoint`
- stop_reason: 记录停止原因
- workspace_branch: 记录工作区与分支
- changed_files: 列出改动文件
- completed_scope: 记录已完成范围
- remaining_gaps: 记录剩余缺口
- anchors_touched: 列出代码锚点
- verification: `latest_code_covered`
  逐条记录命令、PASS/FAIL/NOT_RUN 与最新代码是否已覆盖。
- active_findings: 记录发现项状态
- scope_or_baseline_notes: 记录范围或基线变化
