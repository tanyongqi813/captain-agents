# Review Record — TASK-028 / attempt-29

- task_id: `TASK-028`
- handoff_contract: `1`
- attempt: `29`
- capsule: `docs/execution/TASK-028/attempt-29.md`
- reviewed_at: `2026-11-30`
- verdict: `PASSED_WITH_NOTES`
- reviewer_role: `lead-ai`

## 审查范围
- implementation_report: Codex 执行 attempt-29 的精简报告（2026-11-30）。
- diff_scope: `src/core/autopilot-engine.ts` 限流退避登记一行；`test/lead-runtime.test.ts` 第 241、285、870、1194 行附近的夹具。
- acceptance_slice: F-15，以及整项收口。

## 验证证据
- `npm run typecheck` → PASS（负责人复跑，覆盖最新代码）。
- `node --test test/planning-transaction.test.ts test/plan-dispatch.test.ts test/lead-capsule.test.ts test/lead-runtime.test.ts` → PASS 183/183（负责人复跑，临时 XAGENTS_HOME，覆盖最新代码）。
- `git diff --check` → PASS（执行者报告）。
- 全量 `npm test`、UI、build、e2e → NOT_RUN，留到提交前的整体验收。

## Findings
- `F-15` — `resolved`; severity: `blocking`; anchor: `src/core/autopilot-engine.ts`（限流退避） / `test/lead-runtime.test.ts`; 限流重试不再删除已确认的回退依据，这是真正的代码回归。其余 7 项是夹具没跟上“先续接原会话，拿到结构化的会话拒绝回执后才回退”的现行流程。原有断言全部保留：启动次数、新 Capsule 全文送达、活 worker 不释放归属、令牌错误和启动状态不明仍然拒绝。默认关闭的项目授权未放宽。
- `N-01` — `accepted_note`; severity: `non_blocking`; anchor: `dispatchClaimedWriter`; 回退新写手的验收归 TASK-045 验收 2。
- `N-02` — `accepted_note`; severity: `non_blocking`; anchor: 整项; 真实项目的自动发布冒烟列在 `docs/release-checklist.md`“无人看守真实冒烟”。
- `N-03` — `accepted_note`; severity: `non_blocking`; anchor: `planning-transaction.ts`; 同一项目同一时间只允许一个未结束的领取；不支持跨登记库迁移。属于已知限制，TASK-051 再评估。

## 架构与范围结论
验收 1～6 都有替身证据，按 ADR-005 收口。之后不再为 TASK-028 开新轮。

## 优先级复核
已复核。解除 TASK-045、TASK-029 的正式依赖，下一步做收口盘点，然后推进 TASK-045。

## 下一状态
- task_status: `PASSED_WITH_NOTES`
- next_action: `none`
- next_capsule: `none`
- active_findings_for_next_attempt: `none`
