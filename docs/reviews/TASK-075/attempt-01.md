# Review Record — TASK-075 / attempt-01

- task_id: `TASK-075`
- handoff_contract: `1`
- attempt: `01`
- capsule: `docs/execution/TASK-075/attempt-01.md`
- reviewed_at: `2026-12-02`
- verdict: `CHANGES_REQUESTED`
- reviewer_role: `lead-ai`

## 审查范围

- implementation_report: Cursor，固定脚本退出码 0，报告 `/tmp/captain-lead/TASK-075-a01.report.md`。
- diff_scope: 白名单内三个文件。既有宽松解析、手动派活及测试保持；只有新增只读候选入口和测试。
- acceptance_slice: 规划权威资格、只读优先级选择、草稿证据、真实 Git 起点读取。

## 验证证据

- `scripts/lead/verify.sh TASK-075-a01 test/queue-planning.test.ts test/task-plan.test.ts` → `PASS`。类型检查通过、定向 85/85、全量核心 1551 通过 10 按平台跳过、全量界面 396/396。四个退出码均为 0。
- `git diff --check` → `PASS`。窗口和构建 → `NOT_RUN`，本轮只读核心件。

## Findings

- `F-01` — `active`; severity: `blocking`; anchor: `src/core/queue-planning.ts::inspectCandidate`。验收 2。当前 READY 路径重新挑选、忽略审查错误，未核对 `report.dispatchable`。首轮新测试明确断言权威可派发集合是 `[]`，随后还期望选中。若 TASK-043 使用该结论准入，就会绕过规划权限。第二轮允许改本任务新增测试里这条错误预期，重测无归属、同任务和另一任务的审查区别。已有审查的当前轮不重复选中。
- `F-02` — `active`; severity: `blocking`; anchor: `src/core/task-plan.ts::strictBoundary`。验收 2。名单只取反引号中的片段，夹在名单里的未引用越界文件被吞。上限从 `10.5` 取成 10。草稿自身缺契约也可被 `inspectCandidate` 放行。下游据此发布会把未确认的文件边界当授权事实。允许补齐本任务新增夹具的规范字段，追加原输入拒绝用例；既有其他用例不改。

## 架构与范围结论

- alignment: 按优先级和台账顺序，读取同一道事务屏障。规划指纹和验证命令只作证据，本轮全程无授权、无发布。
- scope: 只修两项准入差异，保留当前优先级、未满足依赖、Git 普通 blob 核对与零写入证据。
- preserved_behavior: 现有工作台全局校验、手动派活和旧台账读展示保持。

## 优先级复核

- 已复核，无调整。TASK-075、TASK-043 保持 P1，TASK-058 保持 P2。

## 下一状态

- task_status: `READY_FOR_CORRECTION`
- next_action: `correction`
- next_capsule: `docs/execution/TASK-075/attempt-02.md`
- active_findings_for_next_attempt: `F-01,F-02`
