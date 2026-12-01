# TASK-054 — 拆分子任务恢复现场失效时转交主人

- handoff_contract: `1`
- status: `DRAFT`
- priority: `P1`
- difficulty: `Medium`
- dependencies: `TASK-053[PASSED|PASSED_WITH_NOTES]`
- current_attempt: `none`

## 业务结果
拆分子任务恢复时，如果专用副本被移走、HEAD 或分支变了，推进器停在“需要主人”，并留下现场，不会反复报错退出。

## 非目标
不自动重建副本，不自动换基准，不改拆分模型。

## 架构设计
`src/core/split-execution.ts` 的 `assertTarget`（第 112 行定义，第 120、126、155 行调用；2026-12-01 核对）在恢复时抛错的地方，改为在记录锁内把这件活转成 `needs_owner`：保留原动作、用量和现场，零次新启动。来源 TASK-046 F-19。

## 兼容要求
副本内容变化的现有拒绝行为保持不变；正常恢复路径不受影响。

## 验收标准
1. 副本目录被移走、HEAD 变化、分支变化三种情况都转成 `needs_owner`，零次新启动，原动作和用量保留。
2. 冷启动重读后状态不变，推进器不再报错退出。
3. 原有 split 相关测试全部通过。

## 依赖与排序
TASK-053 之后，可以和 TASK-052 并行。

## 主要接口
- `src/core/split-execution.ts`
- `test/lead-runtime.test.ts`

## 长期约束
无法核对的现场一律交给主人，不猜。

## 微批边界
- expected_primary_files: `2`
- exception_reason: `none`
