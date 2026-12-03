# Execution Capsule — TASK-043 / attempt-01

- handoff_contract: `1`
- capsule_schema: `2`
- dispatch_state: `CLOSED`
- planning_source: `docs/tasks/TASK-043.md`
- task_id: `TASK-043`
- attempt: `01`
- revision_reason: `initial`
- priority: `P1`
- difficulty: `High`
- required_planning_lookup: `none`

## 本轮唯一目标

将一次性桌面授权到项目自动领取、执行、复审关闭与有序接续连成正常入口。按 TASK-043 验收 1–5 和 ADR-008 开发。

## 本轮验收切片

1. 使用持久桌面授权、权威首选任务和项目领取。项目同一时刻最多一台队列执行，不同项目受设置及原授权并发约束。继续使用原派活、用量及每日金额闸门。队列对已用分钟及调用按同一授权汇总，不新增一份本地或费用设置。旧授权和手动路径不变。CLI 只允许查看、暂停及撤销。桌面既有授权桥和应用启动需唤起正常队列扫描，重新打开时能恢复。该轮不做 TASK-069 的新页面。
2. DRAFT 从 TASK-075 取得首位和源指纹，用 TASK-082 拟定回包。规划选手只读、只能用授权允许且受信的审查者。模型调用亦先持久化请求及令牌，恢复根据原记录认领，同一份提案用 TASK-079 原请求重放。模糊、缺权限或无有效胶囊时保持 DRAFT，说明具体原因；忽略可选中文段落缺项对资格的影响。READY 必须走现有可派发名单；现成胶囊只可在同一项目事务内按原文比较补上平台的 Git 起点和补丁字段，其他内容按原样保留，并再次核对可派发。使用 TASK-081 在项目锁中领取，不能拿其它任务代替。
3. 领取后同一持有人按原绑定创建且首次启动唯一 run。使用原动作令牌、封存输入、推进器和证据核对。落库前后中断和派发缺回执要从同证据恢复，不重复创建或派发。外来登记不能用该领取。已存在的选手退出、暂时限流、会话丢失走有界恢复；只有明确从未启动、已终止且副本能对齐时，才可退避或用新选手。预算、权限和不确定的外部副作用保持硬停止。
4. 正常可用执行先重读 ADR-004 快照；严格使用授权 Git 起点。结合 TASK-080 的内容快照和 TASK-082 的头元数据，核对有序摘要再在隔离副本准备代码。只继承当前真实前置依赖链的未提交补丁。修正、拆分和复审仍使用原有事务、工作树、预算和资格。补丁是 Git 内容比较；对同样 Git 树产生的补丁不同排序，不误报内容冲突。快照错误或无法叠加保留副本，不自动处理冲突。当前任务写集相对于实际初始代码核对，沿用已校验白名单，不把上轮继承文件误算成本轮变更。
5. 收到已持久化且验收成功的原运行后，用其实际初始代码到已接受版本冻结当次增量。事务同时关闭当前 Capsule、添加 Review Record（记录验收摘要）、将 task/index 改为 PASSED 或 PASSED_WITH_NOTES，然后才允许释放领取和接续。以有效证据处理准备、发布、冻结、审查和归档之间的重启。项目未进新授权起点的验收项达到 3 件，显示“等你提交（已叠满 3 件）”。新授权起点的内容已包含时自动收缩。发现主人撤回或复审已改成非通过，尚未进入起点且继承该摘要的后续项标为需重做并停线。不自动提交，不覆盖主人手改的规划。

## 已确认事实（禁止重新推导）

- TASK-075、077、078、079 提供唯一候选、正式胶囊预检、有效授权和首轮事务；TASK-080～082 各有独立定向测试。规划题目也必须在既有 planningSnapshot 读屏障中取值，避免遇到半套规划。基准 ADR-004 的源码锚点仍须是授权 Git 提交里的普通文件，不能借补丁补齐锚点。
- 项目和登记锁顺序是登记锁再项目锁。已有回合级 claim 继续交给 TASK-028。TASK-081 的队列领取跨整个运行；终态回执须在核对同一落盘 run 与关闭规划后才能由平台写入，再归档。
- `makeAutopilotStore` 原入口从 `main` 或 `HEAD` 定基准。自动队列须走内部可信起点绑定，不增加命令行绕道。原 provider、隔离、额度、凭据、项目修正发布开关照旧核对。
- `dispatch` 的未提交保护不能一般性放开，只可用安全路径和原文逐项证实平台自己的规划制品。Git 历史、主工作区源码均不得修改。持有工作树或 `READY` 文件都不能单独授权启动。
- 两库测试在各自登记目录固定不同运行号，按登记库归属核对。不改变保护测试的鉴别条件。

## Active findings

- none

## 源码锚点（最多 5 个）

1. `src/core/autopilot-engine-step.ts` — 当前执行和恢复入口。
2. `src/core/autopilot-store.ts` — 可信持久执行创建。
3. `src/core/autopilot-flow.ts` — 现有只读复审和验收。
4. `src/core/planning-transaction.ts` — 项目互斥、原子发布与冷恢复。
5. `src/core/queue-planning.ts` — 权威首位与可派发重读。

## 修改白名单

- `src/core/queue-runtime.ts`
- `src/core/queue-acceptance.ts`
- `src/core/queue-consent.ts`
- `src/core/queue-claim.ts`
- `src/core/queue-planner.ts`
- `src/core/planning-transaction.ts`
- `src/core/accepted-patch.ts`
- `src/core/lead-runtime.ts`
- `src/core/autopilot-types.ts`
- `src/core/autopilot-validate.ts`
- `src/core/autopilot-store.ts`
- `src/core/autopilot-engine-step.ts`
- `src/core/autopilot-engine-actions.ts`
- `src/core/autopilot-worktree.ts`
- `src/core/autopilot-flow.ts`
- `src/core/dispatch.ts`
- `app/main/index.ts`
- `src/cli/cli.ts`
- `test/queue-runtime.test.ts`
- `test/lead-runtime.test.ts`
- max_modified_files: `20`

## 明确非目标

同项目并行、新权限或凭据、更换预算设置、桌面授权页面、自动提交、真实厂商测试。白名单最后一项只能修复历史两登记库夹具的固定编号与按库归属观察，保留所有并发安全断言。

## 定向验证（最多 5 条）

1. `XAGENTS_HOME=$(mktemp -d /tmp/captain-lead/043-tests.XXXXXX) node --test --test-timeout=180000 test/queue-runtime.test.ts test/queue-planning.test.ts test/queue-claim.test.ts test/accepted-patch.test.ts test/autopilot-engine.test.ts test/lead-runtime.test.ts` — 验收 1–5 的临时仓库和替身回归。
2. `XAGENTS_HOME=$(mktemp -d /tmp/captain-lead/043-types.XXXXXX) npm run typecheck` — 通过。

## 禁止验证

不跑真实供应商、不联网、不用真实工作台登记、不启动真实窗口。全套正式复跑由负责人执行。

## 已知基线失败

任务规划旧 TASK-033 交叉引用诊断。旧双登记库测试有按运行时间减一分钟生成身份的时钟抖动，TASK-043 验收 5 正式处理。

## 单次执行预算

- budget_mode: `prompt_soft`
- soft_timebox_minutes: `40`
- soft_call_limit: `38`
- runner_limit_reference: `none`
- max_correction_rounds: `1`
- on_budget_stop: `return partial + checkpoint; do not claim completed or blocked`

## 停止条件

仅在需要放宽权限、凭据、联网或预算，现有 ADR 无法满足，或任务说明和代码无法确定需求时报告。完成部分必须报告未接的入口与具体证据。

## 精简 Implementation Report（固定格式）

- outcome: `completed | partial | blocked`
- handoff: `none | checkpoint`
- stop_reason: 停止原因或 `none`
- workspace_branch: 绝对路径和分支
- changed_files: 仅列路径
- completed_scope: 逐条对应验收 1–5
- remaining_gaps: 具体缺口或 `none`
- anchors_touched: 符号与测试名
- verification: 命令、`PASS | FAIL | NOT_RUN` 和 `latest_code_covered: yes | no`
- active_findings: `none`
- scope_or_baseline_notes: 新事实
