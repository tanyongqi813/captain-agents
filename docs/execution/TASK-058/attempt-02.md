# Execution Capsule — TASK-058 / attempt-02

- handoff_contract: `1`
- capsule_schema: `2`
- dispatch_state: `CLOSED`
- planning_source: `docs/tasks/TASK-058.md`
- task_id: `TASK-058`
- attempt: `02`
- revision_reason: `changes_requested`
- priority: `P2`
- difficulty: `Medium`
- required_planning_lookup: `none`

## 本轮唯一目标

生产审批在入口及启动前发现时钟倒退一律拒绝；只有调用方显式传时间才用独立的测试时钟。

## 本轮验收切片

1. `runApprovedChannelProbe` 用 `now?: number` 是否传入区分测试与生产。生产在入口只采样一次墙钟作为上一时间，之后每道门和前一次采样比较。去掉“一秒差值”的推断。已到期和单调时限仍拒绝，保留实际 spawn 门，消费后仍不恢复。
2. 补真实逻辑的替身回归：签于 10000，生产入口读 20000，后续读 18000（仍在有效期），必须零执行器、零启动，未消费。另验证显式时间与墙钟接近也维持独立。调整第一轮基于 Date.now 调用次数的生产夹具以保留“落盘后拒绝 ”覆盖，受保护测试原样。

## 已确认事实（禁止重新推导）

- 负责人用临时登记、合法令牌和替身启动回调复现了上面的早期回退。默认参数和入口各读了一次 Date.now，差值超过 1 秒时误走测试时钟，启动门通过 1 次。实际未启动真实子程序。
- 真实桌面调用没有传入时间，现有单次批准、真实 spawn 回调和权限范围均保持。

## Active findings

- `F-01`：验收 3。早期的真实墙钟回退把生产请求误判为显式测试时钟，从而启用过时批准。

## 源码锚点（最多 5 个）

1. `src/core/channel-probe-consent.ts` — `runApprovedChannelProbe`。
2. `test/channel-probe-expiry.test.ts` — 过期、墙钟回退和单调计时。

## 修改白名单

- `src/core/channel-probe-consent.ts`
- `test/channel-probe-expiry.test.ts`
- max_modified_files: `2`

## 明确非目标

已通过的页面和桥不变；不修改 TASK-053 签发前 1ms 用例或 TASK-074 的受保护回收用例。文件格式、批准来源、时间上限、进程控制范围不变。

## 定向验证（最多 5 条）

1. `XAGENTS_HOME=$(mktemp -d) node --test --test-timeout=180000 test/channel-probe-consent.test.ts test/channel-probe-expiry.test.ts test/channel-probe-spawn-consent.test.ts test/channel-probe-desktop.test.ts`
2. `npm run typecheck`
3. `git diff --check`

## 禁止验证

不跑全量、构建、真实窗口、真实选手或联网。

## 已知基线失败

- 负责人用替身可复现 F-01。

## 单次执行预算

- budget_mode: `prompt_soft`
- soft_timebox_minutes: `18`
- soft_call_limit: `12`
- runner_limit_reference: `none`
- max_correction_rounds: `1`
- on_budget_stop: `return partial + checkpoint; do not claim completed or blocked`

## 停止条件

若要更改时间签发语义或受保护用例，保留已完成改动后报告。

## 精简 Implementation Report（固定格式）

- outcome: `completed | partial | blocked`
- handoff: `none | checkpoint`
- stop_reason: 原因或 `none`
- workspace_branch: 绝对路径和分支
- changed_files: 仅路径
- completed_scope: 实际结果
- remaining_gaps: 具体缺口或 `none`
- anchors_touched: 函数及测试名
- verification: 命令、`PASS | FAIL | NOT_RUN`、`latest_code_covered: yes | no`
- active_findings: `F-01 → resolved/unresolved`
- scope_or_baseline_notes: 新事实
