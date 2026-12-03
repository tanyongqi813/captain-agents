# Execution Capsule — TASK-080 / attempt-02

- handoff_contract: `1`
- capsule_schema: `2`
- dispatch_state: `CLOSED`
- planning_source: `docs/tasks/TASK-080.md`
- task_id: `TASK-080`
- attempt: `02`
- revision_reason: `changes_requested`
- priority: `P1`
- difficulty: `High`
- required_planning_lookup: `none`

## 本轮唯一目标

新 Git 起点已精确包含连续、完整的验收补丁链时，识别已提交的那几份补丁并收缩。

## 本轮验收切片

1. 对经完整校验、按正确顺序、作用于相同路径的多个已验收补丁，若旧值、后续旧值和前序新值的全文件模式与对象 ID 可接起来，且新授权起点对整个链影响的每条路径都具有最终精确值，则按有序内容证据标记该链中已提交的摘要。
2. 在已有测试中把最后的“主人已提交前后两份，当前副本文件是第二份最终内容”用例改成成功收缩。另覆盖同一次提交两份，以及总结果只有一条路径匹配仍要挡住。保留逆序、部分提交、真冲突、全链复原至原内容至少仍可安全叠加、恶意路径、跨项目和防篡改断言。
3. 维持范围窄。证明不了的内容仍停住。无需近似匹配、寻找 Git 历史、三方合并、写 Git 记录或修改补丁摘要。

## 已确认事实（禁止重新推导）

- 第 1 轮的 `changes` 已包含由 Git 计算的条目与起止对象 ID，`inherited` 已固定快照依赖顺序。使用已验证记录能辨别在同一代码序列里发生的覆盖。
- `planAcceptedPatches` 当前按单份前后像作相等判断。第二份改同一路径时，旧实现的最后一条测试明确要求停止。此次只改变这个已证实完整的场景。
- 若净改动为空，Git 内容不能区分到底已提交还是根本没应用，允许仍按原序安全叠加，保持原测试。

## Active findings

- `F-01`：完整的多份验收补丁已提交，但前份中间值被后份覆盖时，队列停在等待。

## 源码锚点（最多 5 个）

1. `src/core/accepted-patch.ts` — `planAcceptedPatches`、`readSnapshot`。
2. `test/accepted-patch.test.ts` — 同文件前后两次改动及提交。
3. `docs/decisions/ADR-008-accepted-patch-carryover.md` — 第 4、6 条。

## 修改白名单

- `src/core/accepted-patch.ts`
- `test/accepted-patch.test.ts`
- max_modified_files: `2`

## 明确非目标

改补丁快照格式、放宽 Git 校验、改业务接线和改原任务范围。

## 定向验证（最多 5 条）

1. `XAGENTS_HOME=$(mktemp -d /tmp/captain-lead/080-tests.XXXXXX) node --test --test-timeout=180000 test/accepted-patch.test.ts` — 通过。
2. `XAGENTS_HOME=$(mktemp -d /tmp/captain-lead/080-types.XXXXXX) npm run typecheck` — 通过。

## 禁止验证

不跑全量、构建、真实窗口、真实选手或联网。所有测试用临时仓库和登记。

## 已知基线失败

无额外失败。

## 单次执行预算

- budget_mode: `prompt_soft`
- soft_timebox_minutes: `20`
- soft_call_limit: `22`
- runner_limit_reference: `none`
- max_correction_rounds: `1`
- on_budget_stop: `return partial + checkpoint; do not claim completed or blocked`

## 停止条件

需要变更 Git 或平台安全边界时停手说明。

## 精简 Implementation Report（固定格式）

- outcome: `completed | partial | blocked`
- handoff: `none | checkpoint`
- stop_reason: 停止原因或 `none`
- workspace_branch: 绝对路径和分支
- changed_files: 仅列路径
- completed_scope: 用户可见结果
- remaining_gaps: 具体缺口或 `none`
- anchors_touched: 符号与测试名
- verification: 命令、`PASS | FAIL | NOT_RUN` 和 `latest_code_covered: yes | no`
- active_findings: `none`
- scope_or_baseline_notes: 新事实
