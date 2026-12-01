# Review Record — TASK-061 / attempt-03

- task_id: `TASK-061`
- handoff_contract: `1`
- attempt: `03`
- capsule: `docs/execution/TASK-061/attempt-03.md`
- reviewed_at: `2026-12-01`
- verdict: `CHANGES_REQUESTED`
- reviewer_role: `lead-ai`

## 审查范围
- implementation_report: 没有。Codex 跑到一半用完了额度（日志末尾：“You've hit your usage limit … try again at 5:16 AM”），没有交报告。复审依据是工作区的实际改动和负责人复跑的结果。
- diff_scope: 本轮改了 `src/core/dispatch-advice.ts`、`models.ts`、`policy.ts`、`quota.ts`、`sandbox.ts`、`team-engine.ts`、`wake.ts`，以及 C 组的旧测试和界面测试数据。
- acceptance_slice: F-01～F-06 和 C 组测试更新。

## 验证证据
- `git diff -- test/autopilot-engine.test.ts test/limits.test.ts test/models-discovery.test.ts test/dispatch-advice.test.ts` → 没有改动（负责人复核，符合“这四个测试不许改”）。
- `npm run typecheck` → PASS。
- 胶囊定向验证 1、2 合跑（15 个文件）→ 268/272 通过（2 项跳过），失败的只有 `test/models-discovery.test.ts` 第 139、349 行的两项“至少保留一位”。`autopilot-engine`、`limits`、`dispatch-advice`、`quota` 都已通过，说明 F-02、F-03、F-05、F-06 已修好；`claude-worker` 通过，F-01 的断言在里面。
- `npx vitest run test/ui` → PASS 379/379。

## Findings
- `F-01`、`F-02`、`F-03`、`F-05`、`F-06` — `resolved`（以测试结果为证；根因说明要在下一轮报告里补上）。
- `F-04` — `active`; severity: `blocking`; anchor: `src/core/settings.ts`（第 322 行附近）; “至少保留一位选手”的检查对全部选手计数，缺省关闭的 Claude 两位被算作“还留着”，于是撤掉其他所有选手也不再被拒绝。主人实际用不了的选手不能让这条保护失效。

## 架构与范围结论
只剩 F-04。本轮没有报告，下一轮报告要把 attempt-02、03 的全部改动一起交代清楚。

## 优先级复核
已复核，无调整。

## 下一状态
- task_status: `READY_FOR_CORRECTION`
- next_action: `correction`
- next_capsule: `docs/execution/TASK-061/attempt-04.md`
- active_findings_for_next_attempt: `F-04`
