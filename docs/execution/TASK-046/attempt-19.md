# Execution Capsule — TASK-046 / attempt-18

- handoff_contract: `1`
- capsule_schema: `2`
- dispatch_state: `CLOSED`
- planning_source: `docs/tasks/TASK-046.md`
- task_id: `TASK-046`
- attempt: `19`
- revision_reason: `changes_requested`
- priority: `P1`
- difficulty: `High`
- required_planning_lookup: `none`

## 本轮唯一目标
在恢复副本无法验证时可靠交给主人。

## 本轮验收切片
恢复时副本被移走、HEAD 或分支变化，assertTarget 会抛错，未进入 needs_owner；推进器退出，冷重读仍失败。两处恢复基准校验都应将无法验证的副本交给主人，保留原动作、用量与现场，且零次新启动。 补充副本不可访问或 HEAD 变化的定向用例。

## 已确认事实（禁止重新推导）
第 18 轮已验证两处内容变化拒绝，以及原动作和用量保留。

## Active findings
- `F-19`: 恢复时副本被移走、HEAD 或分支变化，assertTarget 会抛错，未进入 needs_owner；推进器退出，冷重读仍失败。两处恢复基准校验都应将无法验证的副本交给主人，保留原动作、用量与现场，且零次新启动。

## 源码锚点（最多 5 个）
1. `src/core/split-execution.ts::stepSplitExecution`
2. `test/lead-runtime.test.ts` — 增补边界断言。

## 修改白名单
- `src/core/split-execution.ts`
- `src/core/autopilot.ts`
- `test/lead-runtime.test.ts`
- max_modified_files: `3`

## 明确非目标
不开放生产服务或真实模型，不改变正式依赖。

## 定向验证（最多 5 条）
1. `node --test --test-name-pattern='纯运行故障' test/lead-runtime.test.ts`
2. `npm run typecheck`
3. `git diff --check`

## 禁止验证
不运行全量测试、UI、构建或真实外部调用。

## 已知基线失败
源码复审确认 F-19，尚未新增复现用例。

## 单次执行预算
- budget_mode: `prompt_soft`
- soft_timebox_minutes: `30`
- soft_call_limit: `18`
- runner_limit_reference: `none`
- max_correction_rounds: `1`
- on_budget_stop: `return partial + checkpoint; do not claim completed or blocked`

## 停止条件
需要扩大修改范围或放宽现有准入时保存检查点。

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
