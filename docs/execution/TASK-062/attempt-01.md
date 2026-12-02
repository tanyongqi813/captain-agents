# Execution Capsule — TASK-062 / attempt-01

- handoff_contract: `1`
- capsule_schema: `2`
- dispatch_state: `CLOSED`
- planning_source: `docs/tasks/TASK-062.md`
- task_id: `TASK-062`
- attempt: `01`
- revision_reason: `initial`
- priority: `P1`
- difficulty: `High`
- required_planning_lookup: `none`

## 本轮唯一目标

打通命令行自动负责人的选择、冻结及不可用时的停手通知。桌面设置与弹窗由 TASK-070 单做。

## 本轮验收切片

1. `autopilot start --lead-review --lead 选手:强度` 显式优先。保留既有显式 `--reviewer` 用法，同时提供两者时拒绝冲突；单独 `--lead` 不开启协议。只传 `--lead-review` 取核心设置 `defaultLead`，新旧配置缺项取初始值 `codex-6-2-sol:high`，显式 `null` 或坏字段按未设置并提示加 `--lead`。保存具体选手和允许的强度，`null` 可清空。不可用的保存值不改写。缺省型号不存在、下架、撤下、关闭或强度失效，启动前拒绝，提示“缺省自动负责人已不可用，请在设置里重新选，或用 --lead 指定”。显式不可用提示用 `xagents workers`。只用 Codex 或 Claude Code 受信通道，遵守现有平台门，写手和负责人仍独立。
2. 启动冻结 `flow.lead.authority`。以后更改缺省只影响新运行。推进时已下架、已撤下或禁用的原负责人使运行锁内停手，沿用有归属核验的停止与 `needs_owner` 通知；保留任务、报告、预算和副本，冷重读不重派、不换人。离线 Claude Code 替身的 accept、correct、handoff、split、owner 均验证协议绑定及现有处理。
3. `LEAD_RULE` 和指挥手册各补一处，要求先用 `xagents workers` 查当前可用型号，从负责人自己这一家选已开启的高档型号填 `--lead`，说明命令行可用主人缺省。两处均不写死型号。`workers` 现有输出应能辨别已下架型号，沿用已有目录判定。

## 已确认事实（禁止重新推导）

- `specFor` 已把已发现并保留的 `gpt-6.2-sol` 映射为 `codex-6-2-sol`。它不是内置项，缺省值不得替它加入名单或自动改选。`readSettings` 装载名单、主人开关和模型缓存，`checkChoice` 已拦下下架、撤下、关停与超出强度；历史选手仍留在名单供登记读取。查询失败不能当作下架。
- 只有运行时资格检查用最新设置。`trustedLead` 和登记读校验不套用可变的开关/目录判定，否则会使要停的记录读不出来。现有 `reviewByJobs` 已核对负责人身份、强度、只读角色和令牌。Claude Code 已有 JSON 报告读取。可用临时凭据和本地替身，禁止调用真实端点。
- `stepAutopilot` 的动作锁和现有预算收尾能处理该运行的已登记或按令牌找回的任务。停手仍要核对归属，保留离线队列专用结算和既有通知发件箱。CLI 与旧入口最终走同一个启动登记。
- 旧 CLI 测试断言“缺少负责人不能启动”。允许只给这个用例加空设置的前置条件，保留其退出码和“受信”断言；新用例另外验证缺省可用时启动。负责人基线定向 3/3 通过。

## Active findings

- none

## 源码锚点（最多 5 个）

1. `src/core/settings.ts` — `settings`、`readSettings`、`writeSettings`。
2. `src/core/autopilot-store.ts` — `createAutopilot` 的资格、独立性、登记顺序。
3. `src/core/autopilot-engine-step.ts` — `stepAutopilot` 的动作锁和既有 `exhaust` 调用。
4. `src/cli/cli.ts` — `autopilot start`、帮助、`workers`。
5. `test/lead-runtime.test.ts` — `world`、负责人 CLI 和禁用用例。

## 修改白名单

- `src/core/settings.ts`
- `src/core/roster.ts`
- `src/core/lead-runtime.ts`
- `src/core/autopilot-store.ts`
- `src/core/autopilot-engine-step.ts`
- `src/core/autopilot-engine-actions.ts`
- `src/cli/cli.ts`
- `src/core/intro.ts`
- `guide/commander.md`
- `test/lead-runtime.test.ts`
- max_modified_files: `10`

## 明确非目标

- 桌面代码、桥、模型发现命令、报告协议、环境变量识别调用方、凭据、隔离、预算和权限门都不改。`roster.ts` 如需改，仅用于共用通道资格，不增减选手。
- 禁止改 TASK-054 已通过的源码及用例，禁止改其他旧断言。不提交、不推送、不 stash。

## 定向验证（最多 5 条）

1. `XAGENTS_HOME=$(mktemp -d) node --test --test-timeout=180000 --test-name-pattern='自动负责人|负责人运行 CLI|只允许受信负责人|负责人不可用|主人禁用负责人|正常修正准入' test/lead-runtime.test.ts` — 含新增用例（测试名带“自动负责人”）及相关既有回归。
2. `XAGENTS_HOME=$(mktemp -d) npm run typecheck` — 通过。

## 禁止验证

- 只用临时 `XAGENTS_HOME` 和替身，不启动真实选手、刷新真实模型目录或调用真实通知。全量、界面、构建和窗口冒烟由负责人安排。

## 已知基线失败

- 定向基线无失败。全量通道探测回收问题已记 TASK-058。

## 单次执行预算

- budget_mode: `prompt_soft`
- soft_timebox_minutes: `45`
- soft_call_limit: `45`
- runner_limit_reference: `none`
- max_correction_rounds: `1`
- on_budget_stop: `return partial + checkpoint; do not claim completed or blocked`

## 停止条件

- 涉及白名单外文件、新依赖、权限、真实凭据，或必须修改旧断言时报告并保留现场。
- 如果有别的改动与本轮重叠，核对归属，保留现场，不回滚或覆盖。

## 精简 Implementation Report（固定格式）

- outcome: `completed | partial | blocked`
- handoff: `none | checkpoint`
- stop_reason: `none | soft_budget | runner_limit | context_limit | external_decision | permission | scope_conflict`
- workspace_branch: `[绝对路径] @ [分支]`
- changed_files: 仅列路径
- completed_scope: 每条验收点的结果
- remaining_gaps: 具体缺口或 `none`
- anchors_touched: 仅列符号与测试名
- verification: 命令、`PASS | FAIL | NOT_RUN` 与 `latest_code_covered: yes | no`
- active_findings: `none` 或逐条列出
- scope_or_baseline_notes: 只写新事实
