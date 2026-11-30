# Execution Capsule — TASK-060 / attempt-01

- handoff_contract: `1`
- capsule_schema: `2`
- dispatch_state: `CLOSED`
- planning_source: `docs/tasks/TASK-060.md`
- task_id: `TASK-060`
- attempt: `01`
- revision_reason: `initial`
- priority: `P1`
- difficulty: `High`
- required_planning_lookup: `none`

## 本轮唯一目标
在主人的 macOS 上、隔离外实测 Claude Code 当选手的启动参数、配置隔离、权限、登录、续接和隔离模板，写成研究文档和可以重跑的探针脚本。

## 本轮验收切片
Task Spec 验收 1～3。

## 已确认事实（禁止重新推导）
- 这件活要在隔离外的真实 macOS 上跑，Codex 在它自己的隔离里做不了，由负责人直接执行。

## Active findings
- none

## 源码锚点（最多 5 个）
1. `scripts/probe/claude-worker.mjs` — 新探针。
2. `docs/research/claude-code-worker-2026-11-30.md` — 研究结论。

## 修改白名单
- `scripts/probe/claude-worker.mjs`
- `docs/research/claude-code-worker-2026-11-30.md`
- max_modified_files: `2`

## 明确非目标
不改 `roster.ts`、`workers.ts`、`sandbox/` 的生产内容；不动主人的 `~/.claude`；不读、不打印任何凭据。

## 定向验证（最多 5 条）
1. `node scripts/probe/claude-worker.mjs`

## 禁止验证
不派真实选手活，不改生产隔离。

## 已知基线失败
- none

## 单次执行预算
- budget_mode: `prompt_soft`
- soft_timebox_minutes: `60`
- soft_call_limit: `40`
- runner_limit_reference: `none`
- max_correction_rounds: `1`
- on_budget_stop: `return partial + checkpoint; do not claim completed or blocked`

## 停止条件
需要读取或打印凭据才能继续时停下。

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
