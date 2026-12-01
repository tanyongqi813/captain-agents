# TASK-056 — 本地预算双账本接入派发与运行

- handoff_contract: `1`
- status: `BLOCKED`
- priority: `P1`
- difficulty: `High`
- dependencies: `TASK-055[PASSED|PASSED_WITH_NOTES]`
- current_attempt: `none`

## 已取消（主人 2026-11-30）

现阶段不需要本地预算功能，本任务取消，不派发。契约里没有“已取消”状态，所以标为 `BLOCKED`；以后需要时重新评估再改回 `DRAFT`。

## 业务结果
额度未知时，派活按主人设的本地每日次数、时长、并发预算有限放行；本地预算和每日金额账本（TASK-033/034）同时生效，任何一边拒绝都不派，失败时两边都退还。

## 非目标
不改金额账本的算法，不改 TASK-028 的规划基准校验。

## 架构设计
按 [TASK-018 整合审查](../implementation/TASK-018-integration-audit.md) 第 3 条：`dispatch.ts` 的 costGate 用已解析的实际模型 ID，预占在 createJob 之前完成，失败时两本账都回滚；`job.ts` 只加可选的 cost 字段；`runner.ts` 在同一个 spawn 和外层 finally 里合并两本账，时限取较小值，spawn 成功才算一次尝试；`wake.ts` 的续接预占绑定当前轮，保留“收费续接禁止”。

## 兼容要求
旧任务记录可以冷读；非 DeepSeek 选手不会误入 DeepSeek 组；`assertCapsuleInStart` 原样保留。

## 验收标准
1. 本地预算通过、金额拒绝，以及反过来的情况，两边都不泄漏预占。
2. 多选手派发后面一项失败时全部退还。
3. spawn 失败、能力拒绝、认证失败都算零次本地尝试；金额停止后两本账都释放。
4. 续接时金额已结算的被拒，新预占回滚；非收费续接保持原行为。
5. `npm run typecheck`、`npm test` 通过。

## 依赖与排序
TASK-055 之后。

## 主要接口
- `src/core/dispatch.ts`、`src/core/job.ts`、`src/core/runner.ts`、`src/core/wake.ts`

## 长期约束
派发、运行、续接、收尾是不可分的启动收尾迁移，不能只接派发不接运行。

## 微批边界
- expected_primary_files: `4–5`
- exception_reason: `派发、运行、续接、收尾两本账必须同批接线（见整合审查第 3 条）。`
