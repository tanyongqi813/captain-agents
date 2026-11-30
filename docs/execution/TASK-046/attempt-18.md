# Execution Capsule — TASK-046 / attempt-18

- handoff_contract: `1`
- capsule_schema: `2`
- dispatch_state: `CLOSED`
- planning_source: `docs/tasks/TASK-046.md`
- task_id: `TASK-046`
- attempt: `18`
- revision_reason: `changes_requested`
- priority: `P1`
- difficulty: `High`
- required_planning_lookup: `none`

## 本轮唯一目标
修正 一次恢复、历史证据与共享预算 的复审缺口。

## 本轮验收切片
恢复分支在用量检查和累计之前覆盖旧动作。旧令牌与任务号从 splitOperations 枚举中消失，已知用量也未计入父预算，缺失用量仍会启动。替换动作前持久保留原任务及归属，按既有门槛核对并幂等累计用量，同时校验复用副本仍符合启动基准。

## 已确认事实（禁止重新推导）
原定向用例通过，尚未覆盖本轮复审缺口。

## Active findings
- `F-18`: 恢复分支在用量检查和累计之前覆盖旧动作。旧令牌与任务号从 splitOperations 枚举中消失，已知用量也未计入父预算，缺失用量仍会启动。替换动作前持久保留原任务及归属，按既有门槛核对并幂等累计用量，同时校验复用副本仍符合启动基准。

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
源码复审确认 F-18，尚未新增复现用例。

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
