# Execution Capsule — TASK-028 / attempt-29

- handoff_contract: `1`
- capsule_schema: `2`
- dispatch_state: `CLOSED`
- planning_source: `docs/tasks/TASK-028.md`
- task_id: `TASK-028`
- attempt: `29`
- revision_reason: `changes_requested`
- priority: `P1`
- difficulty: `High`
- required_planning_lookup: `none`

## 本轮唯一目标
修好 `test/lead-runtime.test.ts` 里正常修正/恢复路径的 9 项回归，让 TASK-028 的四组定向测试全部通过。这是本任务最后一轮（ADR-005），不加新功能，也不加新防护。

## 本轮验收切片
`test/lead-runtime.test.ts` 里这 9 项现在失败，要让它们通过：
- 第 241 行：`正常恢复边界：进程 process_error|manual|alive`
- 第 285 行：`正常恢复边界：限流 retry|again|unknown|wrong`
- 第 870 行：`负责人运行：correct 决定与整组增量胶囊受控处理`
- 第 1194 行：`正常修正闭环：fallback新正文实际执行并再次独立复审`

现象：推进器在“自动发布尚未具备项目授权”处提前返回 `ended`，没有进入预期的重试、等待或回退。

逐项先判断原因，再动手：
- **夹具缺授权**：这条路径按现在的设计默认关闭，本来就应该拦。那就在夹具里用 `setProjectCorrectionPublication('demo', true)` 打开授权，或者显式注入发布服务；断言改成新行为，但测试原本要证明的东西（只启动一次、新 Capsule 全文送达、活 worker 不释放归属等）一条都不能删。
- **代码回归**：代码在不该拦的地方拦了，比如已经显式注入 `flow.correction.publish` 却仍然要求项目授权。那就改代码，让行为符合 `src/core/autopilot-entry.ts` 的装配方式。

改完后，其余 132 项必须仍然通过。

## 已确认事实（禁止重新推导）
- 生产入口 `src/core/autopilot-entry.ts`：项目 `autoPublishCorrections === true`，或者运行已带 `action.planning` 时，才装配事务发布器；启动前还要再核对一次项目授权。缺省关闭，不能放宽。
- 「后台入口：项目自动发布授权 关闭/开启/发布后重启」三项已经通过，代表正确的生产行为。
- F-14 已解决（`matchesHeldLock`）。按 ADR-005，平台自己的锁文件和事务文件属于可信状态，不再为它们加伪造防护。
- `planning-transaction`、`plan-dispatch`、`lead-capsule` 三组测试已全部通过，不要改它们覆盖的行为。

## Active findings
- `F-15`: 上面 9 项正常修正/恢复路径回归；不许放宽默认关闭的项目授权。

## 源码锚点（最多 5 个）
1. `src/core/autopilot-engine.ts` — `runAutopilot` / `stepAutopilot` 里修正发布与项目授权的判断位置，`structuredClaimedFallback` / `dispatchClaimedWriter`。
2. `src/core/autopilot-flow.ts` — `stepFlowReview` 的 correct 分支。
3. `src/core/lead-runtime.ts` — `makeLeadDecision` 的发布服务注入。
4. `test/lead-runtime.test.ts` — 第 241、285、870、1194 行的用例及其共用夹具 `world` / `prepareNormalBoundary`。

## 修改白名单
- `src/core/autopilot-engine.ts`
- `src/core/autopilot-flow.ts`
- `src/core/lead-runtime.ts`
- `test/lead-runtime.test.ts`
- max_modified_files: `4`

## 明确非目标
- 不改项目授权的缺省值，不改 `autopilot-entry.ts`、`project.ts`、`planning-transaction.ts`、`fsx.ts`。
- 不重构，不拆文件，不加新的校验或防护层。
- 不提交、不 push、不用 `git stash`，不启动真实选手或真实负责人。

## 定向验证（最多 5 条）
1. `XAGENTS_HOME=$(mktemp -d) node --test --test-timeout=180000 test/lead-runtime.test.ts` — 141/141 通过（大约 8 分钟）。
2. `XAGENTS_HOME=$(mktemp -d) node --test test/planning-transaction.test.ts test/plan-dispatch.test.ts test/lead-capsule.test.ts` — 全部通过。
3. `npm run typecheck`
4. `git diff --check`

## 禁止验证
不运行全量 `npm test`、UI、build、e2e，不做真实外部调用。

## 已知基线失败
- 2026-11-30 负责人复跑：lead-runtime 132/141，失败项就是上面这 9 项；其余三组全部通过；typecheck 通过。

## 单次执行预算
- budget_mode: `prompt_soft`
- soft_timebox_minutes: `60`
- soft_call_limit: `40`
- runner_limit_reference: `none`
- max_correction_rounds: `1`
- on_budget_stop: `return partial + checkpoint; do not claim completed or blocked`

## 停止条件
- 某一项要通过，就必须放宽项目授权，或者必须改白名单外的文件：停下来，写清楚是哪一项、为什么。
- 判断不出是夹具问题还是代码回归：保持原样，写进报告。

## 精简 Implementation Report（固定格式）
- outcome: `completed | partial | blocked`
- handoff: `none | checkpoint`
- stop_reason: 记录停止原因
- workspace_branch: 记录工作区与分支
- changed_files: 列出改动文件
- completed_scope: 逐项写明 9 个用例各自属于“夹具缺授权”还是“代码回归”，以及怎么改的
- remaining_gaps: 记录剩余缺口
- anchors_touched: 列出代码锚点
- verification: `latest_code_covered`
  逐条记录命令、PASS/FAIL/NOT_RUN 与最新代码是否已覆盖。
- active_findings: 记录发现项状态
- scope_or_baseline_notes: 记录范围或基线变化
