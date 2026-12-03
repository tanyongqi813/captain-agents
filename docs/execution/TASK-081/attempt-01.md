# Execution Capsule — TASK-081 / attempt-01

- handoff_contract: `1`
- capsule_schema: `2`
- dispatch_state: `CLOSED`
- planning_source: `docs/tasks/TASK-081.md`
- task_id: `TASK-081`
- attempt: `01`
- revision_reason: `initial`
- priority: `P1`
- difficulty: `High`
- required_planning_lookup: `none`

## 本轮唯一目标

提供可重读、跨登记库互斥的项目队列领取底座，限定在项目锁与已有资格校验内。

## 本轮验收切片

1. 内部 `claimQueueProject` 接收授权引用（编号、指纹和项目）、任务号、轮次、所见胶囊指纹与稳定运行号。复用 `withQueueActivation` 和 `readNextQueuePlanningCandidate`。新领取只允许授予当前首位且现有校验认定为可派发的 READY 项。先登记锁后项目锁，内部重读不递归取锁。
2. 在 TASK-028 的同一项目锁内，检查已有未结束规划事务/尝试领取，生成一份绑定项目实址、授权、基准、任务、轮次、胶囊指纹、登记库实址指纹及运行号的项目级持有证据。用既有安全路径和原子写法。记录属于整个队列运行，后续修正或拆分可有自己的轮次级领取；不要改原有轮次 lease 语义，不要推进原有事务或创建 run。
3. 同一请求幂等，冷读找回原企图，变更证据或非原持有者拒绝。提供后续恢复可使用的严格读与已持锁比较入口，许可检查仍应重读 grant，不允许外部传入假的有效授权。选择一个简单的同持有人终态归档接口给后续接入，实际释放须由后续以可信已终结 run 和已关闭规划为凭证，不能公开无证据释放。任何自动过期不造成易主。
4. 同一真实仓库、两个独立临时 `XAGENTS_HOME` 的进程竞争测试。固定两库不同运行号，为以后副本独立留出身份；赢家输家按各自登记库归属核对。覆盖过期绑定、非当前项、错误胶囊、同库恢复、坏项目记录和原有规划事务占用。保留 Git 源码和已有事务。

## 已确认事实（禁止重新推导）

- 项目级互斥要跨独立登记库，`registryLockDir()` 只适用本库。
- 初始发布没有项目领取；已通过发布必须再读真正的 `dispatchable` 才能领取。
- 项目路径、安全规划标记和 TASK-028 锁入口已在 `planning-transaction.ts`。若需要新的窄接口，则在该文件复用已有只读事务判断或封装锁；不得给已有入口增添任何绕过路。

## Active findings

- none

## 源码锚点（最多 5 个）

1. `src/core/planning-transaction.ts` — 项目事务和领取。
2. `src/core/queue-consent.ts` — 授权读与锁序。
3. `src/core/queue-planning.ts` — READY 首选项校验。
4. `test/queue-planning.test.ts` — 临时仓库与规划制品参考。

## 修改白名单

- `src/core/queue-claim.ts`
- `src/core/planning-transaction.ts`
- `test/queue-claim.test.ts`
- max_modified_files: `3`

## 明确非目标

创建 run、开启执行者、写明预算、改 Capsule 状态、补丁和通过后接续。已有调用方与已有测试断言照旧。

## 定向验证（最多 5 条）

1. `XAGENTS_HOME=$(mktemp -d /tmp/captain-lead/081-tests.XXXXXX) node --test --test-timeout=180000 test/queue-claim.test.ts test/queue-planning.test.ts` — 通过。
2. `XAGENTS_HOME=$(mktemp -d /tmp/captain-lead/081-types.XXXXXX) npm run typecheck` — 通过。

## 禁止验证

不跑全量、构建、真实窗口、真实选手或联网。所有写入测试使用临时仓库与临时登记。

## 已知基线失败

无。

## 单次执行预算

- budget_mode: `prompt_soft`
- soft_timebox_minutes: `25`
- soft_call_limit: `22`
- runner_limit_reference: `none`
- max_correction_rounds: `1`
- on_budget_stop: `return partial + checkpoint; do not claim completed or blocked`

## 停止条件

需要调整安全边界、启用新依赖，或者改白名单外文件时先报告。

## 精简 Implementation Report（固定格式）

- outcome: `completed | partial | blocked`
- handoff: `none | checkpoint`
- stop_reason: 停止原因或 `none`
- workspace_branch: 绝对路径和分支
- changed_files: 仅列路径
- completed_scope: 结果和接口
- remaining_gaps: 具体缺口或 `none`
- anchors_touched: 符号与测试名
- verification: 命令、`PASS | FAIL | NOT_RUN` 和 `latest_code_covered: yes | no`
- active_findings: `none`
- scope_or_baseline_notes: 新事实
