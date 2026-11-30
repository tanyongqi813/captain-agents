# Execution Capsule — TASK-046 / attempt-17

- handoff_contract: `1`
- capsule_schema: `2`
- dispatch_state: `CLOSED`
- planning_source: `docs/tasks/TASK-046.md`
- task_id: `TASK-046`
- attempt: `17`
- revision_reason: `initial`
- priority: `P1`
- difficulty: `High`
- required_planning_lookup: `none`

## 本轮唯一目标
给子任务执行加纯运行故障的有界恢复：只接可结构化确认、且不改变任务目标的进程级退出；同一子任务最多恢复一次，重派只换执行令牌，保留当前子任务 attempt、兄弟成果、共享预算、历史证据和项目持有权；启动事实不明一律不重派。

## 本轮验收切片
- 替身证明同一子任务同一角色在一次 process_error 后用新令牌重派，attempt、子胶囊正文、兄弟状态、共享预算、历史证据和持有权全部不变；第二次故障与未知启动状态直接转主人，不再启动。

## 已确认事实（禁止重新推导）
- 既有 `endedPlanningProcess` 已给出可结构化确认的进程退出判据：state=failed、termination=process_error、非手动停、整数非零 exit、ended 有值、pid>0 且相关进程都已不在。
- 子任务失败分支现在一律 `halt(worker_failed)`，没有任何恢复计数；`SplitChild` 也没有恢复次数字段。
- 子任务预算与调用次数由 `dispatchBudget`/`aiAttempts`（含 `splitExecution.calls`）统一核算；恢复不得退款、重置或绕过它们。
- 未知启动状态保护已存在：`op.stage!=='prepared'` 与 `!job` 直接停，不重派；本轮只补“进程退出后一次有界恢复”，不放宽该保护。
- 项目持有权由 `readSplitProjectClaim` 在每次推进前复核；恢复路径不得释放或重写它。

## Active findings
- none

## 源码锚点（最多 5 个）
1. `src/core/split-execution.ts` — 终止分支前加纯运行故障判定、一次上限与新令牌重派；不动兄弟、预算、历史与持有权。
2. `src/core/autopilot.ts` — `SplitChild` 增加受限 `resumes` 计数，并在严格 schema 校验里限定为 0 或 1。
3. `test/lead-runtime.test.ts` — 补有界恢复与未知启动不重派两条真实流程测试。

## 修改白名单
- `src/core/split-execution.ts`
- `src/core/autopilot.ts`
- `test/lead-runtime.test.ts`
- max_modified_files: `3`

## 明确非目标
- 不开放真实并行、真实供应商调用、网络、凭据或收费。
- 不处理冻结中的 F03、生产基准与服务装配。
- 不扩大共享预算/节点/调用上限，不新增第三轮 correct，不改汇合与项目持有权协议。
- 不提交、不 push。

## 定向验证（最多 5 条）
1. `node --test --test-timeout=180000 --test-name-pattern="纯运行故障" test/lead-runtime.test.ts`
2. `npm run typecheck`
3. `node --test --test-timeout=180000 --test-name-pattern="纯运行故障：一次恢复" test/lead-runtime.test.ts` — 同一子任务同一角色用新令牌重派；`resumes=1`，attempt、胶囊正文、兄弟成果、共享预算、历史与项目持有权不变。
4. `node --test --test-timeout=180000 --test-name-pattern="纯运行故障：拒绝重复或未知启动" test/lead-runtime.test.ts` — 第二次 process_error、非 process_error 和启动事实不明都不再启动，原证据保留并转主人。
5. `git diff --check`

## 禁止验证
- 不真实模型/网络/收费/凭据；不跑全量 `npm test`、UI、build、e2e；不重复 attempt-16 已过的冷事务与第二次 correct 组。

## 已知基线失败
- none confirmed；当前代码审查已确认 process_error 会直接进入 `halt(worker_failed)`，本轮新用例尚未创建，不伪称已跑出基线失败。

## 单次执行预算
- budget_mode: `prompt_soft`
- soft_timebox_minutes: `45`
- soft_call_limit: `24`
- runner_limit_reference: `none`
- max_correction_rounds: `1`
- on_budget_stop: `return partial + checkpoint; do not claim completed or blocked`

## 停止条件
- 需要第四文件、真实并行/真实调用/网络/凭据，或要改汇合与持有权协议时停止并报告。
- 无法在不改 attempt、不重置预算、不动兄弟与历史的前提下表达“恢复一次”时停止，给出所需字段与兼容方案。
- 进程级退出证据不完整（不是 process_error、pid/exit/ended 缺失、仍存活、手动停）时不得恢复，必须转主人。
- 完成本切片不代表 TASK-046 整体通过；真实并行与生产装配仍缺，按 checkpoint 报告。

## 精简 Implementation Report（固定格式）
- outcome: `completed | partial | blocked`
- handoff: `none | checkpoint`
- stop_reason: `none | soft_budget | runner_limit | context_limit | external_decision | permission | scope_conflict`
- workspace_branch: `[absolute workspace or worktree] @ [branch or detached SHA]`
- changed_files: [paths only]
- completed_scope: [observable work completed]
- remaining_gaps: [specific unfinished work]
- anchors_touched: [symbols/tests only]
- verification: [command → PASS/FAIL/NOT_RUN; latest_code_covered: yes/no]
- active_findings: none
- scope_or_baseline_notes: [new fact only; no transcript]
