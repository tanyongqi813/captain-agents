# Execution Capsule — TASK-075 / attempt-03

- handoff_contract: `1`
- capsule_schema: `2`
- dispatch_state: `CLOSED`
- planning_source: `docs/tasks/TASK-075.md`
- task_id: `TASK-075`
- attempt: `03`
- revision_reason: `changes_requested`
- priority: `P1`
- difficulty: `Medium`
- required_planning_lookup: `none`

## 本轮唯一目标

草稿复用候选自身的权威诊断，将可选中文段落的提取结果作为准备提示。

## 本轮验收切片

- `DRAFT` 复用现成的 `taskProblems(report, task)`，去掉单列的错误名单。用 `difficulty: Unknown` 且台账难度相同的用例验证候选自身的 `DIFFICULTY` 仍会挡住，保留另一任务的局部审查兼容。
- `strictDraftFacts` 的提取结果或缺项放在 `hints`。缺可选段落、无效写法或提示锚点问题都保留为只读候选，真实 Git 起点和 READY 胶囊原有检查继续生效。

## 已确认事实（禁止重新推导）

- `taskProblems(report, task)` 返回候选自身的全部 error，包含原 `DRAFT_BLOCKING` 漏掉的 `DIFFICULTY`。
- 未引用路径和非整数的解析回归继续保留。带否定词的说明和其余自然语言边角记入复审备注。

## Active findings

- `F-02`：验收 2，草稿应复用权威结构诊断。可选事实提取仅提供起草提示。

## 源码锚点（最多 5 个）

1. `src/core/queue-planning.ts` — `taskProblems` 与 DRAFT 路径。
2. `src/core/task-plan.ts` — `strictDraftFacts` 的提取结果。
3. `test/queue-planning.test.ts` — 权威拒绝、提示和零写入。

## 修改白名单

- `src/core/queue-planning.ts`
- `src/core/task-plan.ts`
- `test/queue-planning.test.ts`
- max_modified_files: `3`

## 明确非目标

放宽硬性结构检查、补强中文解析器、写入或启动执行均超出本轮。现有定向测试只调整可选段落由阻塞变成提示的预期。

## 定向验证（最多 5 条）

1. `XAGENTS_HOME=$(mktemp -d /tmp/captain-lead/075-targeted.XXXXXX) node --test --test-timeout=180000 test/queue-planning.test.ts` — 通过。
2. `XAGENTS_HOME=$(mktemp -d /tmp/captain-lead/075-ts.XXXXXX) npm run typecheck` — 通过。

## 禁止验证

设置 `TMPDIR=/tmp/captain-lead`。不跑全量套件、构建、真实窗口、真实选手或联网。禁止删除文件、目录及改动 Git 历史。

## 已知基线失败

第二轮定向和类型检查通过。全量核心曾遇到 `test/lead-runtime.test.ts` 跨分钟夹具问题，归 TASK-043。

## 单次执行预算

- budget_mode: `prompt_soft`
- soft_timebox_minutes: `15`
- soft_call_limit: `12`
- runner_limit_reference: `none`
- max_correction_rounds: `1`
- on_budget_stop: `return partial + checkpoint; do not claim completed or blocked`

## 停止条件

需要改其它验证器、白名单外文件或既有断言时先停下报告。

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
- active_findings: `F-02` 的结论
- scope_or_baseline_notes: 只写新事实
