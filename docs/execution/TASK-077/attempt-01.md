# Execution Capsule — TASK-077 / attempt-01

- handoff_contract: `1`
- capsule_schema: `2`
- dispatch_state: `CLOSED`
- planning_source: `docs/tasks/TASK-077.md`
- task_id: `TASK-077`
- attempt: `01`
- revision_reason: `initial`
- priority: `P1`
- difficulty: `Medium`
- required_planning_lookup: `none`

## 本轮唯一目标

只读核对当前下一份草稿的首轮执行说明，返回三份待发布规划变更。

## 本轮验收切片

1. 核对入口接收仓库、任务号、完整 Git 提交、任务说明指纹和首轮胶囊正文。只读一次 `loadHandoffFiles`，复用候选选择确认当前首位仍是对应 DRAFT 且指纹一致。`hints` 结果只供参考。
2. 复用现有完整胶囊、修改白名单和 Git 锚点检查，确认胶囊为该任务 READY / 01 / initial，优先级和难度一致。源码锚点须在所选提交中为普通文件。在内存把指定台账行、任务说明设为 READY / 01，加入胶囊，由 `assembleHandoff` 检查投影的 `dispatchable`。
3. 只返回三份 `PlanningWrite`，台账与任务说明的 `before` 是读取原文，胶囊的 `before` 为 null。临时仓库覆盖缺可选段落仍可核对、过期指纹或变了首选即拒绝、无效胶囊或白名单或锚点拒绝、零写入。

## 已确认事实（禁止重新推导）

- `readNextQueuePlanningCandidate` 已实现顺序、权威诊断、Git 提交和提示语义。抽取可接收同一 `HandoffFiles` 的内部逻辑供预检复用，保留现有入口和返回行为。
- `lead-capsule.ts` 已有 `editMetadata`、`editIndex`、`noErrors` 与 `buildLeadReviewPacket` 的完整胶囊检查调用，沿用这些规则。
- `task-plan.ts::offlineQueuePreview` 已有严格白名单规则，抽出同一实现供共用，保持原离线行为。`queue-planning.ts::anchorsInCommit` 已有 Git 普通文件核对。

## Active findings

- none

## 源码锚点（最多 5 个）

1. `src/core/lead-capsule.ts` — `editMetadata`、`editIndex`、`noErrors`、`compileCapsules`。
2. `src/core/queue-planning.ts` — `readNextQueuePlanningCandidate`、`anchorsInCommit`。
3. `src/core/task-plan.ts` — `assembleHandoff`、`offlineQueuePreview`。
4. `test/queue-planning.test.ts` — 临时 Git 仓库与只读校验。

## 修改白名单

- `src/core/lead-capsule.ts`
- `src/core/queue-planning.ts`
- `src/core/task-plan.ts`
- `test/queue-planning.test.ts`
- max_modified_files: `4`

## 明确非目标

保持现有测试的行为预期和授权、发布、领取、运行路径。胶囊中的命令只作为文字。全程无文件写入或供应商调用。

## 定向验证（最多 5 条）

1. `TMPDIR=/tmp/captain-lead XAGENTS_HOME=$(mktemp -d /tmp/captain-lead/077-tests.XXXXXX) node --test --test-timeout=180000 test/queue-planning.test.ts test/lead-capsule.test.ts` — 通过。
2. `XAGENTS_HOME=$(mktemp -d /tmp/captain-lead/077-types.XXXXXX) npm run typecheck` — 通过。

## 禁止验证

不跑全量套件、构建、真实窗口、真实选手或联网。测试只使用临时登记和自建 Git 仓库，保留工作区现有改动。

## 已知基线失败

无已知定向失败。TASK-075 已复跑核心 1555 通过、10 跳过、0 失败。

## 单次执行预算

- budget_mode: `prompt_soft`
- soft_timebox_minutes: `22`
- soft_call_limit: `16`
- runner_limit_reference: `none`
- max_correction_rounds: `1`
- on_budget_stop: `return partial + checkpoint; do not claim completed or blocked`

## 停止条件

需要更改既有校验语义、写入项目或增加授权时，保留现场并报告。

## 精简 Implementation Report（固定格式）

- outcome: `completed | partial | blocked`
- handoff: `none | checkpoint`
- stop_reason: 停止原因或 `none`
- workspace_branch: 绝对路径和分支
- changed_files: 仅列路径
- completed_scope: 可见结果与覆盖
- remaining_gaps: 具体缺口或 `none`
- anchors_touched: 符号与测试名
- verification: 命令、`PASS | FAIL | NOT_RUN` 和 `latest_code_covered: yes | no`
- active_findings: `none`
- scope_or_baseline_notes: 新事实
