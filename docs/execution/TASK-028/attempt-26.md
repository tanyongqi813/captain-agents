# Execution Capsule — TASK-028 / attempt-26

- handoff_contract: `1`
- capsule_schema: `2`
- dispatch_state: `CLOSED`
- planning_source: `docs/tasks/TASK-028.md`
- task_id: `TASK-028`
- attempt: `26`
- revision_reason: `next_slice`
- priority: `P1`
- difficulty: `High`
- required_planning_lookup: `none`

## 本轮唯一目标
只打通正常纠偏链中“原会话被结构化证明不可续接后，回退到一个新写手”的不可变规划基准：新写手必须消费当前 `CLAIMED` Capsule 的内容寻址快照，不能再绕回只接受公开 `READY` 的 `planDispatch`。

## 本轮验收切片
- 为单个已权威核对的 Capsule 提供可复用的快照准备入口：固定 `run.base`、项目实址、稳定事务、Capsule 相对路径和原文；相同绑定重放返回同一引用。
- `startByDispatch` 仅在正常纠偏 action 已有有效项目 claim、`planning.fallback` 和结构化 `session_unavailable/notStarted` 证据时走新写手派发；传入当前 Capsule 的 `{rel,fingerprint,anchors,snapshot}`，并只以 `dirtyAllow` 豁免该 Capsule。普通初派、原会话 `continue` 与未知启动状态保持原逻辑。
- 冷重读测试证明：会话拒绝后用同一 action/token 派出一个归属正确的新 writer；正文来自当前 CLAIMED Capsule，未提交的其他文件仍拒绝，重复或未知启动状态不得再派第二个任务。

## 已确认事实（禁止重新推导）
- attempt-25 已证明 `dispatch` 的精确脏文件白名单和正常 READY 规划快照路径安全；不得改回 `dirtyOk`。
- 当前缺口位于 `autopilot-engine.ts::startByDispatch`：fallback 分支仍调用 `planDispatch`，而纠偏发布后的 Task/Capsule 是 `IN_PROGRESS/CLAIMED`。
- 原会话存在时继续 `resumeMember`；只有已持久化的结构化拒绝证据允许新写手回退。`starting/started` 无任务证据仍按现有规则回交主人。

## Active findings
- `F-12`: 正常纠偏的新写手 fallback 没有消费当前 CLAIMED Capsule 的不可变快照，默认入口会错误回到 READY-only `planDispatch`。

## 源码锚点（最多 5 个）
1. `src/core/plan-dispatch.ts` — 抽取/复用单 Capsule 快照准备逻辑。
2. `src/core/autopilot-engine.ts` — `startByDispatch` 的结构化 fallback 新写手分支。
3. `test/lead-runtime.test.ts` — 正常纠偏会话拒绝、冷重读与单次新写手派发。

## 修改白名单
- `src/core/plan-dispatch.ts`
- `src/core/autopilot-engine.ts`
- `test/lead-runtime.test.ts`
- max_modified_files: `3`

## 明确非目标
- 不修改 `lead-runtime.ts` 的发布事务、claim/lease 格式或 action schema；快照引用可由固定绑定确定性重建，不新增第二份可变指针。
- 不处理纠偏后独立 reviewer 的 Capsule 快照派发；不处理 TASK-046 split、运行故障恢复或真实并行。
- 不开放真实发布服务、真实供应商调用、网络、凭据、收费、F03/生产基准或服务装配。

## 定向验证（最多 5 条）
1. `node --test --test-name-pattern="正常纠偏.*会话不可续接.*快照.*新写手" test/lead-runtime.test.ts` — 结构化拒绝后冷重读，只派一个消费 CLAIMED Capsule 快照的新 writer。
2. `node --test --test-name-pattern="正常纠偏.*未知启动|正常纠偏.*重复" test/lead-runtime.test.ts` — starting/started 未知状态和同 token 重放不重复派发。
3. `node --test --test-name-pattern="正常规划派发自动生成不可变快照|精确脏文件豁免" test/plan-dispatch.test.ts` — READY 正常路径与精确豁免回归不变。
4. `npm run typecheck`
5. `git diff --check`

## 禁止验证
- 不运行全量 `npm test`、UI、build、e2e 或真实外部调用。
- 定向命令通过后，除非覆盖代码再变，不重复运行。

## 已知失败基线
- `startByDispatch` 的非 `continue` 分支统一调用 `planDispatch`；纠偏发布后的 Task/Capsule 为 `IN_PROGRESS/CLAIMED`，因此正常新写手 fallback 尚无可用生产替身路径。
- 当前定向测试以注入的 `deps.start` 证明控制器状态机，未覆盖默认 `startByDispatch` 对 CLAIMED Capsule 的真实离线派发。

## 单次执行预算
- budget_mode: `prompt_soft`
- soft_timebox_minutes: `30`
- soft_call_limit: `18`
- runner_limit_reference: `none`
- max_correction_rounds: `1`
- on_budget_stop: `return partial + checkpoint; do not claim completed or blocked`

## 停止条件
- 需要修改白名单外文件、放宽 claim/lease 或未知启动保护、或用 `dirtyOk`/临时提交绕过基准时停止。
- 无法用已有结构化 `session_unavailable/notStarted` 证据唯一限定 fallback，或会影响普通 READY 初派/原会话续跑时停止。

## 精简 Implementation Report（固定格式）
- outcome: `completed | partial | blocked`
- handoff: `none | checkpoint`
- stop_reason: `none | soft_budget | runner_limit | context_limit | external_decision | permission | scope_conflict`
- workspace_branch: `[绝对工作区或 worktree] @ [branch 或 detached SHA]`
- changed_files: [paths only]
- completed_scope: [observable work completed]
- remaining_gaps: [specific unfinished work]
- anchors_touched: [symbols/tests only]
- verification: [command → PASS/FAIL/NOT_RUN; latest_code_covered: yes/no]
- active_findings: [`F-12` → resolved/unresolved]
- scope_or_baseline_notes: [new fact only; no transcript]
