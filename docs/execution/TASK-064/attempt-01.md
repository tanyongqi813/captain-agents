# Execution Capsule — TASK-064 / attempt-01

- handoff_contract: `1`
- capsule_schema: `2`
- dispatch_state: `CLOSED`
- planning_source: `docs/tasks/TASK-064.md`
- task_id: `TASK-064`
- attempt: `01`
- revision_reason: `initial`
- priority: `P1`
- difficulty: `Low`
- required_planning_lookup: `none`

## 本轮唯一目标
在共享常驻规矩 `LEAD_RULE` 和指挥手册里，补上“给新项目做规划”的做法：先登记、按契约生成、必须通过 `xagents plan verify`、派活走 `xagents`、提交由主人决定。

## 本轮验收切片
- `src/core/intro.ts::LEAD_RULE`：在“已登记项目根目录有 `docs/TASK_LIST.md` 时……”那一段之后、“如果你是派活工作台派来干活的选手……”那一句之前，加一段（2～3 句，中文大白话，和现有文风一致），意思是：
  - 给新项目做规划时，先用 `xagents project add` 登记项目；
  - 按 handoff_contract 1 生成任务台账、Task Spec 和执行胶囊（装了规划技能 `architect-pm-handoff` 就用它）；
  - 每次新建、修改或复审规划后运行 `xagents plan verify <项目>`，有错误就不算完成、不派活；
  - 派活一律走 `xagents`（包括按胶囊派活的 `xagents plan dispatch`），不用技能里直接调用别家命令行的脚本；
  - 提交和 push 由主人决定。
  规矩只写“记得做什么”，细则交给手册，长度尽量短。
- `guide/commander.md` 第 29 行附近“项目里有任务台账（docs/TASK_LIST.md）时”这一节：加一小段“新项目怎么规划”，内容同上，可以稍详细（例如说明 `xagents plan verify` 退出码非零表示有错误）。
- 测试：在 `test/intro.test.ts` 补断言，确认 `LEAD_RULE` 包含 `xagents project add`、`xagents plan verify` 和派活走 `xagents` 的要求；现有断言（台账、Task Spec、胶囊那几句）保持不变。

## 已确认事实（禁止重新推导）
- `LEAD_RULE` 是全平台唯一一份，`xagents connect` 写进各家常驻规矩文件，`INTRO_TEXT` 末尾原样内嵌它，设置页也原样显示它（`test/ui/connect.test.tsx` 第 55 行用 `toBe(LEAD_RULE)` 比较，不需要改）。
- `test/connect.test.ts` 用 `LEAD_RULE` 拼装期望内容，规矩变了它会自动跟上，不需要改。
- 规矩改了以后，已接入的 AI 会显示“内容不是最新”，由主人重新运行 `xagents connect <ai>` 更新。本任务不去改任何人的家目录文件。

## Active findings
- none

## 源码锚点（最多 5 个）
1. `src/core/intro.ts` — `LEAD_RULE`。
2. `guide/commander.md` — 第 29 行附近的任务台账一节。
3. `test/intro.test.ts` — 第 13～15 行附近的断言。

## 修改白名单
- `src/core/intro.ts`
- `guide/commander.md`
- `test/intro.test.ts`
- max_modified_files: `3`

## 明确非目标
- 不改 `connect.ts`、不改契约、不改校验逻辑，不改别的测试。
- 不运行 `xagents connect`，不碰 `~/.claude`、`~/.codex` 等家目录。
- 不提交、不 push、不用 `git stash`，不联网。

## 定向验证（最多 5 条）
1. `XAGENTS_HOME=$(mktemp -d) node --test test/intro.test.ts test/connect.test.ts`
2. `npx vitest run test/ui/connect.test.tsx`
3. `npm run typecheck`

## 禁止验证
不运行 build、e2e。全量测试由负责人复审时跑。

## 已知基线失败
- 全量 `npm test` 在高负载下「外层SIGTERM取消后先回收再删除目录」可能失败（已转 TASK-058），与本任务无关。

## 单次执行预算
- budget_mode: `prompt_soft`
- soft_timebox_minutes: `30`
- soft_call_limit: `20`
- runner_limit_reference: `none`
- max_correction_rounds: `1`
- on_budget_stop: `return partial + checkpoint; do not claim completed or blocked`

## 停止条件
- 需要改白名单外的文件才能让测试通过：停下报告。

## 精简 Implementation Report（固定格式）
- outcome: `completed | partial | blocked`
- handoff: `none | checkpoint`
- stop_reason: 记录停止原因
- workspace_branch: 记录工作区与分支
- changed_files: 列出改动文件
- completed_scope: 贴出新增的规矩原文
- remaining_gaps: 记录剩余缺口
- anchors_touched: 列出代码锚点
- verification: `latest_code_covered`
  逐条记录命令、PASS/FAIL/NOT_RUN 与最新代码是否已覆盖。
- active_findings: 记录发现项状态
- scope_or_baseline_notes: 记录范围或基线变化
