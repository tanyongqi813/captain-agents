# Execution Capsule — TASK-066 / attempt-01

- handoff_contract: `1`
- capsule_schema: `2`
- dispatch_state: `CLOSED`
- planning_source: `docs/tasks/TASK-066.md`
- task_id: `TASK-066`
- attempt: `01`
- revision_reason: `initial`
- priority: `P2`
- difficulty: `Medium`
- required_planning_lookup: `none`

## 本轮唯一目标

按胶囊从主人指定的 Git 分支或提交派活，把同一个完整提交号交给规划快照、源码锚点校验和工作副本。

## 本轮验收切片

1. `PlanDispatchInput.base` 可选，缺省才是 `main`。复用当前 `git rev-parse --verify --end-of-options <起点>^{commit}` 路径在核心解析一次所选值并固定完整哈希。空值、缺失引用、非提交对象等在生成快照、登记、开副本和启动前拒绝；提示中文。保留现有项目与胶囊权威重读流程。
2. `xagents plan dispatch` 的实现与帮助加入 `--base <分支或提交>`，只转发。桌面和旧调用沿用当前接口与默认值。
3. 用现有替身测试覆盖分支含独有锚点/代码时派至正确的提交，缺失引用和非提交零派发。现有默认 `main` 用例原样。用 CLI 夹具验证新参数确实转发。

## 已确认事实（禁止重新推导）

- 规划目前用 `main^{commit}`，随后把完整 `base` 给 `preparePlanningSnapshot` 和 `dispatch`。后者继续做脏文件、锚点、策略、额度、隔离检查，完整哈希不会改由分支解析。
- 只有既有胶囊快照例外；主工作区其他未提交源码不能成为起点。队列和无人看守继续沿用原授权分支规则。

## Active findings

- none

## 源码锚点（最多 5 个）

1. `src/core/plan-dispatch.ts` — `PlanDispatchInput`、`planDispatch`。
2. `src/cli/cli.ts` — 顶部帮助和 plan dispatch 入口。
3. `test/plan-dispatch.test.ts` — 定向夹具、锚点拒绝用例。
4. `test/plan-cli.test.ts` — 命令行替身和用法验证。

## 修改白名单

- `src/core/plan-dispatch.ts`
- `src/cli/cli.ts`
- `test/plan-dispatch.test.ts`
- `test/plan-cli.test.ts`
- max_modified_files: `4`

## 明确非目标

不改规划快照、胶囊规则、现有桌面界面、核心隔离、权限或脚本。

## 定向验证（最多 5 条）

1. `npm run typecheck`
2. `XAGENTS_HOME=$(mktemp -d) node --test --test-timeout=180000 test/plan-dispatch.test.ts test/plan-cli.test.ts`
3. `git diff --check`

## 禁止验证

不跑全量、构建、真实窗口、真实模型或联网查询。

## 已知基线失败

- none confirmed

## 单次执行预算

- budget_mode: `prompt_soft`
- soft_timebox_minutes: `20`
- soft_call_limit: `14`
- runner_limit_reference: `none`
- max_correction_rounds: `1`
- on_budget_stop: `return partial + checkpoint; do not claim completed or blocked`

## 停止条件

需改起点安全边界、非白名单文件或新增权限时停下说明。

## 精简 Implementation Report（固定格式）

- outcome: `completed | partial | blocked`
- handoff: `none | checkpoint`
- stop_reason: 原因或 `none`
- workspace_branch: 绝对路径及分支
- changed_files: 仅路径
- completed_scope: 可观察行为
- remaining_gaps: 具体缺口或 `none`
- anchors_touched: 函数与测试名
- verification: 命令、`PASS | FAIL | NOT_RUN`、`latest_code_covered: yes | no`
- active_findings: `none`
- scope_or_baseline_notes: 新事实
