# Review Record — TASK-028 / attempt-28

- task_id: `TASK-028`
- handoff_contract: `1`
- attempt: `28`
- capsule: `docs/execution/TASK-028/attempt-28.md`
- reviewed_at: `2026-11-30`
- verdict: `CHANGES_REQUESTED`
- reviewer_role: `lead-ai`

## 审查范围
- implementation_report: 工作区现有改动（`src/core/fsx.ts::matchesHeldLock`、`src/core/autopilot-engine.ts::dispatchClaimedWriter`、`test/lead-runtime.test.ts` 首次采样前替换锁令牌用例）。
- diff_scope: 本轮锚点，以及 TASK-028 全部定向测试。
- acceptance_slice: F-14，以及按 [ADR-005](../../decisions/ADR-005-review-stop-loss.md) 做整项收口评估。

## 验证证据
- `npm run typecheck` → PASS（2026-11-30 负责人复跑）。
- `node --test test/planning-transaction.test.ts` → PASS 15/15；`test/plan-dispatch.test.ts` → PASS 14/14；`test/lead-capsule.test.ts` → PASS 13/13。
- `node --test test/lead-runtime.test.ts` → FAIL 132/141。失败的 9 项：`正常恢复边界：进程 process_error|manual|alive`、`正常恢复边界：限流 retry|again|unknown|wrong`、`负责人运行：correct 决定与整组增量胶囊受控处理`、`正常修正闭环：fallback新正文实际执行并再次独立复审`。
- 「正常纠偏：首次采样前替换锁令牌，拒绝启动」→ PASS。

## Findings
- `F-14` — `resolved`; severity: `blocking`; anchor: `src/core/fsx.ts::matchesHeldLock` / `src/core/autopilot-engine.ts::dispatchClaimedWriter`; 已用取锁时的同一份 owner 内容核对锁实例，替换令牌时零启动。按 ADR-005，平台锁文件属于可信状态，以后同类本机伪造场景不再算阻塞项。
- `F-15` — `active`; severity: `blocking`; anchor: `test/lead-runtime.test.ts:241,285,870,1194`; 上面 9 项正常修正/恢复路径回归。报错显示推进器在“自动发布尚未具备项目授权”处提前结束（`ended`），没有进入预期的重试、等待或回退。需要逐项分清是测试夹具缺授权（行为变化本来就是对的，改夹具和断言），还是代码回归（改代码）。不许放宽默认关闭的项目授权。
- `N-01` — `accepted_note`; severity: `non_blocking`; anchor: `src/core/autopilot-engine.ts::dispatchClaimedWriter`; attempt-26～28 的“回退到新写手”属于 TASK-045 验收 2，越出本任务范围。代码保留，验收算在 TASK-045 名下。
- `N-02` — `accepted_note`; severity: `non_blocking`; anchor: 整项; 真实供应商会话、真实项目长时间运行等证据按 ADR-005 移到 `docs/release-checklist.md`，不阻塞本任务状态。

## 架构与范围结论
验收 1～6 都已有替身证据，其中验收 6 由「后台入口：项目自动发布授权 关闭/开启/发布后重启」三项覆盖。剩下的只有 F-15 回归。按 ADR-005，attempt-29 是最后一轮：F-15 修好、四组定向测试全绿，就判 `PASSED_WITH_NOTES`，不再开新轮；新发现的非阻塞问题一律记成注记。

## 优先级复核
已复核，无调整。028 收口后解除 TASK-045、TASK-029 的正式依赖。

## 下一状态
- task_status: `READY_FOR_CORRECTION`
- next_action: `correction`
- next_capsule: `docs/execution/TASK-028/attempt-29.md`
- active_findings_for_next_attempt: `F-15`
