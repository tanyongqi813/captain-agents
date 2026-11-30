# TASK-052 — 拆分无人看守推进器

- handoff_contract: `1`
- status: `DRAFT`
- priority: `P2`
- difficulty: `Medium`
- dependencies: `TASK-045[PASSED|PASSED_WITH_NOTES]`
- current_attempt: `none`

## 业务结果
`src/core/autopilot-engine.ts`（约 100KB）和 `src/core/autopilot.ts`（约 66KB）拆成职责单一的模块，每次复审只需要读相关的那一块。

## 非目标
不改任何行为、参数、记录格式或对外导出的函数签名。

## 架构设计
按职责拆开：启动/找回执行者、修正发布与领取、恢复与退避、复审与验收接线、运行记录读写。原文件只保留对外入口并转出。纯搬移，同时把过长的单行代码按仓库习惯分行，每个模块配一段说明注释。

## 兼容要求
所有现有测试不改断言即通过；`app/` 和 `src/cli/` 的导入路径不变。

## 验收标准
1. `npm run typecheck`、`npm test`、`npm run test:ui` 全部通过，测试文件不改断言。
2. 拆分后单个模块不超过 30KB。

## 依赖与排序
在 TASK-045 收口后、TASK-046 下一轮之前做，避免和功能改动冲突。

## 主要接口
- `src/core/autopilot-engine.ts`
- `src/core/autopilot.ts`

## 长期约束
只搬移，不改逻辑；发现的问题记下来，另开任务。

## 微批边界
- expected_primary_files: `6–10`
- exception_reason: `纯搬移重构，需要一次性完成拆分才能保持导入一致；不改行为。`
