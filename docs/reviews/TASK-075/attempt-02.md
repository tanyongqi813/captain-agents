# Review Record — TASK-075 / attempt-02

- task_id: `TASK-075`
- handoff_contract: `1`
- attempt: `02`
- capsule: `docs/execution/TASK-075/attempt-02.md`
- reviewed_at: `2026-12-02`
- verdict: `CHANGES_REQUESTED`
- reviewer_role: `lead-ai`

## 审查范围

- implementation_report: Cursor，固定脚本退出码 0，报告 `/tmp/captain-lead/TASK-075-a02.report.md`。
- diff_scope: 白名单三处。复查准入诊断、严格列表和改过的本任务测试预期。
- acceptance_slice: READY 权威资格、草稿契约完整性和坏边界。

## 验证证据

- `scripts/lead/verify.sh TASK-075-a02 test/queue-planning.test.ts test/task-plan.test.ts` → 类型和定向 `PASS`，定向 87/87，界面 396/396。全量核心 `FAIL`，1552 通过、10 跳过、1 失败，详见 `N-01`。
- `git diff --check` → `PASS`。无窗口和构建改动，未跑两项。

## Findings

- `F-01` — `resolved`; severity: `blocking`; anchor: `src/core/queue-planning.ts::inspectCandidate`。READY 必须出现在权威名单，当前轮有审查拒绝，归属另一任务的历史诊断隔离。
- `F-02` — `active`; severity: `blocking`; anchor: `src/core/queue-planning.ts::inspectCandidate`、`src/core/task-plan.ts::strictBoundary`。验收 2。未引用路径和非整数字样已拒绝，草稿错误还经过重复枚举，漏掉 `DIFFICULTY`。上限正则只锚定末尾，将 `- 不采纳修改文件上限：2` 误作有效。复用候选自身全部权威错误、锚定标签整行后，方可给 TASK-043 使用。
- `N-01` — `accepted_note`; severity: `non_blocking`; anchor: `test/lead-runtime.test.ts:780`。全量「两个运行争同一规划」已通过一方 claimed、一方 refused 的断言，随后按不同 `id` 找输家得到 undefined。第一库实际创建与第二库用实际时间减一分钟之间跨过分钟时，两库分钟编号可相同。此次未改旧测试及其生产路径。观察用例归 TASK-043 验收 5，按登记库归属处理，保留单一认领断言。

## 架构与范围结论

- alignment: READY 查询依赖权威资格，而非人工过滤后的替代名单。
- scope: 下一轮只处理 F-02 剩余例子。旧运行测试的夹具问题单列。
- preserved_behavior: 优先级排序、依赖、Git 锚点和零写入证据保持。

## 优先级复核

- 已复核，无调整。TASK-075 和 TASK-043 为 P1，TASK-058 为 P2。

## 下一状态

- task_status: `READY_FOR_CORRECTION`
- next_action: `correction`
- next_capsule: `docs/execution/TASK-075/attempt-03.md`
- active_findings_for_next_attempt: `F-02`
