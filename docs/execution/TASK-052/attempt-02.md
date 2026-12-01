# Execution Capsule — TASK-052 / attempt-02

- planning_source: `docs/tasks/TASK-052.md`
- handoff_contract: `1`
- task_id: `TASK-052`
- attempt: `02`
- revision_reason: `checkpoint_resume`
- priority: `P2`
- difficulty: `Medium`
- required_planning_lookup: `none`
- capsule_schema: `2`
- dispatch_state: `CLOSED`

## 本轮唯一目标
拆分约 100 KB 的 `autopilot-engine.ts`。每个文件不超过 30,000 字节，现有入口和行为原样保留。

## 本轮验收切片
- 按职责移动逻辑，不改行为、接口、记录、隔离或预算。调用方和既有测试逐字保留。不存在新循环导入。
- 涉及进程回收和现场恢复的完整测试由负责人在隔离外复跑。

## 已确认事实（禁止重新推导）
- 运行登记模块已验证，留在上一轮白名单文件。本轮只动引擎。
- 引擎里已有可区分的职责，包括派发和证据默认依赖、行动恢复、规划接线、诊断、单步调度及进程生命周期。允许仍用原入口接线以保留既有依赖图和公开出口。

## Active findings
- none

## 源码锚点（最多 5 个）
1. `src/core/autopilot-engine.ts` — `AutopilotDeps`、`depsOf`、`stepAutopilot`、`runAutopilot`、`reconcileAutopilot`。
2. `src/core/autopilot-flow.ts` — 既有拆分协作、负责人复审与验收接线，保持不动。
3. `test/autopilot-record.test.ts` — 登记兼容验证。
4. `test/autopilot-engine.test.ts` — 推进器行为和互斥验证。

## 修改白名单
- `src/core/autopilot-engine.ts`
- `src/core/autopilot-engine-types.ts`
- `src/core/autopilot-engine-services.ts`
- `src/core/autopilot-engine-evidence.ts`
- `src/core/autopilot-engine-actions.ts`
- `src/core/autopilot-engine-planning.ts`
- `src/core/autopilot-engine-diagnose.ts`
- `src/core/autopilot-engine-step.ts`
- `src/core/autopilot-engine-process.ts`
- max_modified_files: `9`

## 明确非目标
- 第一轮文件、其他公开调用方、测试、依赖与配置全部保持原样。既有行为问题包括 TASK-054，另做。

## 定向验证（最多 5 条）
1. `XAGENTS_HOME=$(mktemp -d) npm run typecheck` — 类型检查。
2. `XAGENTS_HOME=$(mktemp -d) node --test --test-timeout=120000 test/autopilot-record.test.ts test/autopilot-engine.test.ts` — 原测试；如出现隔离所致 EPERM，记录具体用例。
3. `wc -c src/core/autopilot-engine*.ts` — 每个不超过 30000 字节。

## 禁止验证
- 不跑全量、构建、窗口冒烟或真实选手。

## 已知基线失败
- 全量已知的通道探测清理超时归 TASK-058。隔离内无权调用 ps，负责人补跑。

## 单次执行预算
- budget_mode: `prompt_soft`
- soft_timebox_minutes: `50`
- soft_call_limit: `none`
- runner_limit_reference: `none`
- max_correction_rounds: `1`
- on_budget_stop: `return partial + checkpoint; do not claim completed or blocked`

## 停止条件
- 需要改白名单外文件、改变行为、新权限或新依赖。
- 现有调用与胶囊的兼容约束冲突。

## 精简 Implementation Report（固定格式）
- outcome: `completed | partial | blocked`
- handoff: `none | checkpoint`
- stop_reason: 记录停止原因
- workspace_branch: 记录工作区与分支
- changed_files: 列出改动文件
- completed_scope: 按本轮验收切片逐条说明
- remaining_gaps: 记录剩余缺口
- anchors_touched: 列出代码锚点
- verification: `latest_code_covered`
  逐条记录命令、PASS/FAIL/NOT_RUN 与最新代码是否已覆盖。
- active_findings: 记录发现项状态
- scope_or_baseline_notes: 记录范围或基线变化
