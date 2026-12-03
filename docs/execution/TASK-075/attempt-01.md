# Execution Capsule — TASK-075 / attempt-01

- handoff_contract: `1`
- capsule_schema: `2`
- dispatch_state: `CLOSED`
- planning_source: `docs/tasks/TASK-075.md`
- task_id: `TASK-075`
- attempt: `01`
- revision_reason: `initial`
- priority: `P1`
- difficulty: `Medium`
- required_planning_lookup: `none`

## 本轮唯一目标

实现无人看守的单项目只读下一项核对，留下后续事务可核对的草稿事实，零规划写入。

## 本轮验收切片

1. 提供 `readNextQueuePlanningCandidate(repo, base, allowDraft)`。从 `loadHandoffFiles` 持事务读屏障取得文本，以 `assembleHandoff`、`parseTaskList` 取得状态和物理行序，按 P0→P3 再按台账顺序选一个前置已过的 READY，或在 allowDraft 为真时接纳 DRAFT。遇到全局错、重复/顺序不确定、拆分关系未就绪，或首候选缺事实，只报原因，不跳到另一项掩盖。正常等待前置的任务不入候选。历史上与候选无关的局部审查诊断不应阻断整个项目。
2. READY 必须在 dispatchable 集合，取同一快照的当前胶囊、指纹和 `sourceAnchors`。DRAFT 只做初次规划：当前 `none`、无既有胶囊/复审。使用 Task Spec 已有“业务结果”“验收标准”“精确锚点”“执行边界”“执行者验证”“已知基线”明确资料，缺项、标为未定、重复章节、非法条目及超限不部分接受。源码锚点不超过 5 个，复用 `sourceAnchors`；文件路径只接受不含歧义的仓库相对路径；验证最多 5 条，只给文字，不执行。保留原文或指纹供后续比对。未授权查草稿时只看 READY。
3. `base` 必须是实际完整提交。锚点在该提交中必须有普通文件，明确拒绝符号链接和目录。复用 `worktree.ts` 的参数化 `git` 查询，不运行配置/准备命令。定向 Git 夹具覆盖缺锚点、符号链接或文件只在工作区；前后读规划文件证明零写入。

## 已确认事实（禁止重新推导）

- `task-plan.ts` 有 `parseTaskSpec`、`executionContract`、`parseTaskList`、`assembleHandoff`、`sourceAnchors`。宽松解析为旧显示所用，会过滤或截断；新增严格路径复用常量和解析逻辑，禁止把静默截断的结果当完整。
- `loadHandoffFiles` 已经过 `planningSnapshot` 并报告跳过、越界、截断。`docs/tasks/TASK-024.md` 有四个执行章节的现成写法。验证命令字段从来只发给选手，可信后台不运行它。
- 本实现无生产消费者。负责人后续接授权、事务、启动、预算。不用选择或自动改动本项目实际计划文件。

## Active findings

- none

## 源码锚点（最多 5 个）

1. `src/core/task-plan.ts` — `loadHandoffFiles`、`assembleHandoff`、`executionContract`、`sourceAnchors`。
2. `src/core/worktree.ts` — 原有 `git` 查询入口，只读。
3. `docs/tasks/TASK-024.md` — “精确锚点”等执行章节写法。
4. `test/task-plan.test.ts` — 规划夹具用法，只读，另加测试文件。

## 修改白名单

- `src/core/task-plan.ts`
- `src/core/queue-planning.ts`
- `test/queue-planning.test.ts`
- max_modified_files: `3`

## 明确非目标

不修改授权、收费、策略、隔离、CLI、桌面及实际派活。既有解析器调用方与测试断言保持。禁止自动写 Spec、台账或胶囊。任务说明写了“待确认”时保持草稿并报告。

## 定向验证（最多 5 条）

1. `XAGENTS_HOME=$(mktemp -d /tmp/captain-lead/075-targeted.XXXXXX) node --test --test-timeout=180000 test/queue-planning.test.ts` — 确定排序、前置、坏事实、严格路径和 Git 只读检查。
2. `XAGENTS_HOME=$(mktemp -d /tmp/captain-lead/075-ts.XXXXXX) npm run typecheck` — 类型通过。

## 禁止验证

设置 `TMPDIR=/tmp/captain-lead`。不跑全量、构建、窗口、联网、供应商或真实用户配置。只用临时数据和 Git 夹具，不修改当前仓库的 Git 历史，禁止删除文件或目录。

## 已知基线失败

无已知失败。前一任务负责人全量核心 1544 通过、10 按平台跳过，界面 396 通过。

## 单次执行预算

- budget_mode: `prompt_soft`
- soft_timebox_minutes: `28`
- soft_call_limit: `26`
- runner_limit_reference: `none`
- max_correction_rounds: `1`
- on_budget_stop: `return partial + checkpoint; do not claim completed or blocked`

## 停止条件

需要授权写入、改白名单之外、新依赖或更改现有测试断言时停止报告。

## 精简 Implementation Report（固定格式）

- outcome: `completed | partial | blocked`
- handoff: `none | checkpoint`
- stop_reason: 停止原因或 `none`
- workspace_branch: `[绝对路径] @ [分支]`
- changed_files: 仅列路径
- completed_scope: 可见结果和测试
- remaining_gaps: 具体缺口或 `none`
- anchors_touched: 符号与测试名
- verification: 命令、`PASS | FAIL | NOT_RUN` 与 `latest_code_covered: yes | no`
- active_findings: `none` 或逐项
- scope_or_baseline_notes: 只写新事实
