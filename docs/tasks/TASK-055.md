# TASK-055 — 成本资料页面与专用桥迁入主仓

- handoff_contract: `1`
- status: `BLOCKED`
- priority: `P1`
- difficulty: `High`
- dependencies: `TASK-053[PASSED|PASSED_WITH_NOTES]`
- current_attempt: `none`

## 已取消（主人 2026-11-30）

现阶段不需要成本资料和本地预算这条线（TASK-056 同时取消），本任务不派发。每日金额账本和上限（TASK-033～035）已经完成，不受影响。契约里没有“已取消”状态，所以标为 `BLOCKED`；以后需要时重新评估。

## 业务结果
主人能在桌面应用的设置里看到并保存成本资料（价格、人工经验、额度未知时的本地预算）。保存走核心的整份比对写入（CAS），两处同时保存只有一份成功。

## 非目标
不接派发、运行、续跑的预算预占（那是 TASK-056）。不重写原副本已审过的算法。

## 架构设计
TASK-018 的成果在原副本 `.worktrees/task-018`，迁移边界见 [TASK-018 整合审查](../implementation/TASK-018-integration-audit.md)：`cost-settings.ts` 只加 CAS 函数；`cost-budget.ts` 原样迁入；`CostSettings.tsx`、`Settings.tsx` 只加三处增量；`ipc.ts`、`preload`、`main` 只加 cost 专用的 status/save 方法和可信来源检查，不覆盖 031 目录授权、`leadReview` 等现有内容；夹具和桥白名单同步。

## 兼容要求
TASK-017 已有的计价消费者不变；没有成本资料的旧安装照常运行；界面按 `docs/ui-spec.md`，只用统一部件。

## 验收标准
1. 同一基线并发保存只有一份成功；坏输入不改原文件。
2. 桥对错误参数和不可信来源拒绝；白名单测试同步。
3. 设置页原有分页和入口保持，成本页可见可存（界面测试）。
4. `npm run typecheck`、`npm test`、`npm run test:ui` 通过。浅色、深色、窄窗口截图交给主人（列在发布清单）。

## 依赖与排序
TASK-053 之后；TASK-056 依赖本任务。

## 主要接口
- `src/core/cost-settings.ts`、`src/core/cost-budget.ts`
- `app/renderer/` 设置页、`app/shared/ipc.ts`、`app/preload/index.ts`、`app/main/index.ts`

## 长期约束
桥和类型、夹具、页面是不可分的接口迁移，必须一批完成，不能留下界面能点、桥却没有的半成品。

## 微批边界
- expected_primary_files: `6–8`
- exception_reason: `桥、类型、夹具、页面属于不可分的接口迁移（见整合审查第 2 条）。`
