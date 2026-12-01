# Execution Capsule — TASK-052 / attempt-01

- planning_source: `docs/tasks/TASK-052.md`
- handoff_contract: `1`
- task_id: `TASK-052`
- attempt: `01`
- revision_reason: `initial`
- priority: `P2`
- difficulty: `Medium`
- required_planning_lookup: `none`
- capsule_schema: `2`
- dispatch_state: `CLOSED`

## 本轮唯一目标
按职责拆分运行登记模块 `src/core/autopilot.ts`，保留原路径作为公开入口。

## 本轮验收切片
- 原入口导出、调用行为、记录格式、写入原子性和锁边界保持一致。无循环导入。所有新模块和入口均不超过 30 KB。
- 原测试和其他调用方保持原样，由负责人跑全量对比。

## 已确认事实（禁止重新推导）
- 原模块约 66 KB，职责包括类型和常量、位置计算、校验、读写和创建、预算、状态推进。仓库已有 `autopilot-state.ts`，用新名字放本轮的状态推进。
- 拆分只搬现有实现及必要的导入导出，可对超长行分行。类型层不得倒过来依赖存储层。

## Active findings
- none

## 源码锚点（最多 5 个）
1. `src/core/autopilot.ts` — `parseRun`、`updateAutopilot`、`advance` 与现有导出。
2. `test/autopilot-record.test.ts` — 登记读写与状态推进的既有覆盖。

## 修改白名单
- `src/core/autopilot.ts`
- `src/core/autopilot-types.ts`
- `src/core/autopilot-paths.ts`
- `src/core/autopilot-validate.ts`
- `src/core/autopilot-store.ts`
- `src/core/autopilot-budget.ts`
- `src/core/autopilot-transition.ts`
- max_modified_files: `7`

## 明确非目标
- 引擎拆分留给后续轮次。禁止改测试、外部导入、依赖与配置。

## 定向验证（最多 5 条）
1. `XAGENTS_HOME=$(mktemp -d) npm run typecheck` — 类型检查。
2. `XAGENTS_HOME=$(mktemp -d) node --test --test-timeout=120000 test/autopilot-record.test.ts` — 登记与状态用例。
3. `wc -c src/core/autopilot{,-types,-paths,-validate,-store,-budget,-transition}.ts` — 每个已使用文件最多 30000 字节。

## 禁止验证
- 不跑全量、构建、窗口冒烟。定向命令已通过且覆盖的代码未变时不重跑。

## 已知基线失败
- 全量通道探测夹具的偶发超时归 TASK-058。定向测试没有已知基线失败。

## 单次执行预算
- budget_mode: `prompt_soft`
- soft_timebox_minutes: `35`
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
