# Execution Capsule — TASK-057 / attempt-01

- handoff_contract: `1`
- capsule_schema: `2`
- dispatch_state: `CLOSED`
- planning_source: `docs/tasks/TASK-057.md`
- task_id: `TASK-057`
- attempt: `01`
- revision_reason: `initial`
- priority: `P1`
- difficulty: `High`
- required_planning_lookup: `none`

## 本轮唯一目标

给 Cursor 的真实 runner 接三档停滞处理，试行停手留下检查点并回到负责人，无自动重派。

## 本轮验收切片

1. 在核心提供 `readCursorStallMode`、`setCursorStallMode`，复用现有 config 锁和原子写入。档位仅 `off | warn | trial-stop`，缺失或未知读成关，非法设置拒绝写，保留其他键。只对 Cursor 启用，runner 开始时取档位。关闭及其他通道不增加看管写入和动作，已有工作时限、费用、停止规则保留。
2. 用现有 `guardTick` 与来自 `LiveProgress.observationSnapshot()` 的观察做判定。固定 10 分钟等首事件、15 分钟等读取结束，再给 5 分钟连续有效观察宽限，核心注释“未经真实校准”。只警告档无停止权限。试行档只停首事件等待或读取未完，反复读仍只警告。睡眠扣除；观察缺失、积压、序列不完整、退出后不触发。旧警告消失后再次出现是新事件，不能沿用旧宽限。不要改变原纯判定与离线入口。
3. 用现有任务锁及原子写保存平台可核对的按轮次警告历史，内容仅原因、时间、清醒持续时间、结果。当前警告可读，发一次中文警告到看管日志。可信观察证实条件消失才记自行恢复，退出、暂缺或看管失败不能伪造恢复。历史有界，截断计数；不落原始工具数据、路径、会话盐或日志片段。把字段契约写清给桌面后续接入。
4. 停手前确认本轮、未退出、未收尾；通过现有 runner 的进程树停止和报告/补丁归档。用按轮次的受信任务标记区分普通停手与试行回交；保留已有停手语义，标记不得被下轮旧值误用。停止意图须在外放终态前可核验，异常时优先保障自有树停止及证据，不能把故障降级为可自动续跑的普通错误。检查无人看守常规和续跑 settlement，根据已核验的终态、动作令牌和当前任务轮次到 `needs_owner`，在同一运行锁内保存能核对的摘要及补丁，不启动诊断、复审选手、替补、新轮。原动作仍有其他活动任务时不要提前结算。无自动运行的任务留检查点给负责人。单列已经天然暂停的其他消费路径。
5. 用离线替身和可控时钟覆盖三档、其他通道、出错、重复读、睡眠、警告自行恢复再发生、自然退出、停止时报告/改动保留及另一个任务继续；用无人看守回归证明冷读和重复推进无重派。生产阈值不从环境或测试替身配置读取。

## 已确认事实（禁止重新推导）

- `LiveProgress` 已按选手协议创建现成观察器，现有纯 `guardTick` 返回警告、解除和仅试行使用的停止计划，不发信号。其校准字符串槽只是纯判定绑定，标记本次为未校准试行。它只因新有效进展清旧警告；生产适配需按可信观察判断原条件确实消失，处理同种原因复发及观察盲区。
- runner 已有启动归属和 Windows 平台适配、已知任务组收尾、报告/补丁归档、结束态写入。使用现有真实故障路径，不碰隔离和进程权限。已有旧预算的警告/停机独立，新增记录不要与旧 `stallWarning` 互相覆盖。
- `settle` 可收到普通写手、续跑和替补动作，默认失败会进复审或诊断。生产停手先在这条路径截住。现有规划和拆分恢复只重派 `process_error` 且无 `stopRequested` 的任务，普通 Team 停止已回交人工。保持这些约束，报告核对结果。
- 开工前现有执行看管判定、离线消费、回交定向 13/13。全量另有 TASK-058 已记录的通道探测回收超时。

## Active findings

- none

## 源码锚点（最多 5 个）

1. `src/core/runner.ts` — watch、runWorker、stop/fatal、归档顺序。
2. `src/core/live.ts` — sample、observationSnapshot。
3. `src/core/settings.ts` — config 锁、专用设置存取。
4. `src/core/job.ts` — 任务记录、锁与失联修正。
5. `src/core/autopilot-engine-actions.ts` — settle，检查回交与重复推进。

## 修改白名单

- `src/core/settings.ts`
- `src/core/runner.ts`
- `src/core/live.ts`
- `src/core/job.ts`
- `src/core/autopilot-engine-actions.ts`
- `src/core/execution-guard-runtime.ts`
- `test/execution-guard-runtime.test.ts`
- `test/autopilot-engine.test.ts`
- max_modified_files: `8`

## 明确非目标

不改旧测试的断言，只补必要回归。界面另有任务。无新权限、依赖或真实调用，不提交、不 push、不 stash。

## 定向验证（最多 5 条）

1. `XAGENTS_HOME=$(mktemp -d) node --test --test-timeout=180000 test/execution-guard-runtime.test.ts test/execution-guard.test.ts test/execution-guard-consumer.test.ts test/execution-guard-handoff.test.ts` — 三档行为与之前离线契约。
2. `XAGENTS_HOME=$(mktemp -d) node --test --test-timeout=180000 test/autopilot-engine.test.ts` — 回交和不重派。
3. `XAGENTS_HOME=$(mktemp -d) npm run typecheck` — 类型。
4. 负责人隔离外复跑上述定向和全量核心、界面。执行者如遇隔离下进程探针受限，如实列出。

## 禁止验证

执行者不跑全量、窗口或真实通道。全部定向用临时数据、替身和临时副本。

## 已知基线失败

定向 13/13 已过。全量另有 TASK-058 已登记的探测回收超时。

## 单次执行预算

- budget_mode: `prompt_soft`
- soft_timebox_minutes: `45`
- soft_call_limit: `45`
- runner_limit_reference: `none`
- max_correction_rounds: `1`
- on_budget_stop: `return partial + checkpoint; do not claim completed or blocked`

## 停止条件

需改白名单外、增依赖、权限、真实凭据或改受保护断言时停止并报告。

## 精简 Implementation Report（固定格式）

- outcome: `completed | partial | blocked`
- handoff: `none | checkpoint`
- stop_reason: 停止原因或 `none`
- workspace_branch: `[绝对路径] @ [分支]`
- changed_files: 仅列路径
- completed_scope: 逐条说明可见结果和测试
- remaining_gaps: 具体缺口或 `none`
- anchors_touched: 仅列符号与测试名
- verification: 命令、`PASS | FAIL | NOT_RUN` 与 `latest_code_covered: yes | no`
- active_findings: `none` 或逐条列出
- scope_or_baseline_notes: 只写新事实
