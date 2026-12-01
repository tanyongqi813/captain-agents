# TASK-052 — 拆分无人看守推进器

- handoff_contract: `1`
- status: `PASSED_WITH_NOTES`
- priority: `P2`
- difficulty: `Medium`
- dependencies: `TASK-045[PASSED|PASSED_WITH_NOTES]`
- current_attempt: `none`

## 业务结果
`src/core/autopilot-engine.ts`（约 100KB）和 `src/core/autopilot.ts`（约 66KB）拆成职责单一的模块，每次复审只需要读相关的那一块。

## 非目标
不改任何行为、参数、记录格式或对外导出的函数签名。

## 已确认事实（2026-12-01）
- `src/core/autopilot-engine.ts` 约 100KB，`src/core/autopilot.ts` 约 66KB；不少代码一行塞了多个语句。
- 这两个文件被 `app/main`、`src/cli`、`src/core` 其他模块和大量测试导入；测试主要通过 `stepAutopilot`、`runAutopilot`、`readAutopilot`、`updateAutopilot` 等对外函数验证行为。
- 2026-12-01 全量基线：`npm test` 1497/1508 通过（10 项按平台跳过，失败的 1 项是 `channel-probe-bounded-fixture` 的已知问题，转 TASK-058）；`npm run test:ui` 379/379。拆分后必须保持同样的结果。

## 架构设计
按职责拆开：启动/找回执行者、修正发布与领取、恢复与退避、复审与验收接线、运行记录读写。原文件只保留对外入口并转出。纯搬移，同时把过长的单行代码按仓库习惯分行，每个模块配一段说明注释。

## 兼容要求
所有现有测试不改断言即通过；`app/` 和 `src/cli/` 的导入路径不变。

## 验收标准
1. `npm run typecheck`、`npm test`、`npm run test:ui` 的结果和拆分前完全一样（通过数相同），测试文件不改任何断言，只允许改导入路径（最好连导入路径也不改，原文件继续转出）。
2. 拆分后单个模块不超过 30KB。

## 依赖与排序
在 TASK-045 收口后、TASK-046 下一轮之前做，避免和功能改动冲突。

## 主要接口
- `src/core/autopilot-engine.ts`
- `src/core/autopilot.ts`

## 建议分轮
一轮只拆一个文件：先 `autopilot.ts`（运行记录读写、校验），再 `autopilot-engine.ts`（启动/找回执行者、修正发布与领取、恢复与退避、复审接线）。每轮结束都跑全量测试对比通过数。

## 长期约束
只搬移，不改逻辑；发现的问题记下来，另开任务。

## 微批边界
- expected_primary_files: `6–10`
- exception_reason: `纯搬移重构，需要一次性完成拆分才能保持导入一致；不改行为。`
