# Execution Capsule — TASK-054 / attempt-01

- handoff_contract: `1`
- capsule_schema: `2`
- dispatch_state: `CLOSED`
- planning_source: `docs/tasks/TASK-054.md`
- task_id: `TASK-054`
- attempt: `01`
- revision_reason: `initial`
- priority: `P1`
- difficulty: `Medium`
- required_planning_lookup: `none`

## 本轮唯一目标

拆分子任务纯运行故障后，发现原专用副本无法核对时，把整台执行转交主人并保留现场。

## 本轮验收切片

1. 覆盖失败用量刚结算、尚未预留恢复，以及恢复已预留、实际启动前两个时点。副本目录被移走、HEAD 变化、分支变化三种情况都转为 `needs_owner`。每种均确认零次新启动、原任务号和令牌仍在当前动作或 `recovered`、原用量只计一次、副本现场及兄弟状态保留。
2. 独立 Node 进程冷读并推进一步，返回 `ended`，仍为 `needs_owner`，无新增启动。常规恢复和副本内容变化的既有用例继续通过。

## 已确认事实（禁止重新推导）

- `assertTarget` 同时核对目录、HEAD、分支、Git 副本登记。失败会抛错。恢复前 `stepSplitExecution` 已持整台执行的动作锁，`updateAutopilot` 再用记录锁读取并原子写回。
- `if(processError...)` 前已经在锁内结算并保留原任务用量。成功预留恢复才把旧动作归入 `recovered` 并计一次共享调用。已经预留的恢复在 `!job` 分支先检查目标，项目锁内还会在 `service.start` 前检查副本。两处都不能让现场错误逃逸或绕过检查。
- 复用现有转交状态的写法。只接住恢复副本核对失败，不吞规划、实际启动、任务归属或写盘错误。目录、HEAD、分支失效时，不写文件、不调整基准、不退回已记预算。副本内容变化的原路径和旧断言保留。
- `independentSplitWorld(t, 'runtime')` 已有临时 Git 仓库、本地替身和启动计数。负责人隔离内跑过同文件名含“纯运行故障”的既有用例，6/6 通过。

## Active findings

- none

## 源码锚点（最多 5 个）

1. `src/core/split-execution.ts` — `assertTarget`、`halt`、`stepSplitExecution` 中的 `processError` 恢复分支及 `!job` 启动分支。
2. `test/lead-runtime.test.ts` — `independentSplitWorld`、既有“纯运行故障”用例，以及“原worker落盘后两个冷消费者”里的独立进程写法。
3. `src/core/autopilot-engine-step.ts` — `stepAutopilot` 的终态和动作锁入口，只读。

## 修改白名单

- `src/core/split-execution.ts`
- `test/lead-runtime.test.ts`
- max_modified_files: `2`

## 明确非目标

- 禁止自动重建、换基准、扩展拆分模型，或修改其他阶段的启动与校验行为。
- 禁止改动既有测试断言、规划文件、安全规则或依赖。新增用例只动替身的临时仓库。

## 定向验证（最多 5 条）

1. `XAGENTS_HOME=$(mktemp -d) node --test --test-timeout=180000 --test-name-pattern='纯运行故障' test/lead-runtime.test.ts` — 原有及新加恢复用例通过，新用例标题包含“纯运行故障”。
2. `XAGENTS_HOME=$(mktemp -d) npm run typecheck` — 通过。

## 禁止验证

- 全量测试、界面测试、构建和窗口冒烟交给负责人。执行者只跑定向验证，不重复已通过且代码未变的命令。
- 一律用临时 `XAGENTS_HOME` 和替身。禁止联网、调用真实选手或负责人，禁止读写真实登记目录。

## 已知基线失败

- 定向 `纯运行故障` 无已知失败。全量 `npm test` 的通道探测退出回收时序问题已登记在 TASK-058。

## 单次执行预算

- budget_mode: `prompt_soft`
- soft_timebox_minutes: `35`
- soft_call_limit: `30`
- runner_limit_reference: `none`
- max_correction_rounds: `1`
- on_budget_stop: `return partial + checkpoint; do not claim completed or blocked`

## 停止条件

- 需要改白名单外文件、放宽规则、新增权限、凭据或依赖时，保留现场并报告。
- 定向验证遇到隔离限制或任务外回归时，记录原因，交负责人补验。禁止改旧测试规避。

## 精简 Implementation Report（固定格式）

- outcome: `completed | partial | blocked`
- handoff: `none | checkpoint`
- stop_reason: `none | soft_budget | runner_limit | context_limit | external_decision | permission | scope_conflict`
- workspace_branch: `[绝对路径] @ [分支]`
- changed_files: 仅列路径
- completed_scope: 两个恢复时点以及三种失效证据
- remaining_gaps: 具体缺口或 `none`
- anchors_touched: 仅列符号和测试名
- verification: 逐条记录命令、`PASS | FAIL | NOT_RUN` 和 `latest_code_covered: yes | no`
- active_findings: `none` 或逐条列出
- scope_or_baseline_notes: 只写新事实
