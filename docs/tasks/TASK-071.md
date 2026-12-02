# TASK-071 — 缺省自动负责人设置回归预期

- handoff_contract: `1`
- status: `PASSED_WITH_NOTES`
- priority: `P1`
- difficulty: `Low`
- dependencies: `TASK-062[PASSED|PASSED_WITH_NOTES]`
- current_attempt: `none`

## 业务结果

设置回归测试继续逐项核对 `readSettings()` 的完整返回值，并验证新缺省字段在空配置、旧配置、并发保存和坏配置下的预期结果。

## 非目标

不更改实现、界面或测试边界，不放松只读、并发、保留未知字段或损坏恢复断言。

## 架构设计

沿用 TASK-062 的读配置契约。配置没有 `defaultLead` 字段时，读取结果为 `codex-6-2-sol:high`。全量套件中的两项旧用例仍逐项核对完整对象，把新字段纳入原有预期。

## 兼容要求

原来两项测试里记录目录未变、无临时锁目录、并发保存、坏文件不被读操作覆盖等断言保持原样。

## 验收标准

1. `test/d3-core.test.ts` 的“读一次设置不建锁”和“设置默认开启”两项通过，完整对象断言包含新字段。
2. 改动只更新这两项用例的设置预期。定向和类型检查通过。

## 依赖与排序

在 TASK-062 行为经复审确认后执行，先收完本轮核心和命令行验证，再进入桌面 TASK-070。

## 主要接口

- `test/d3-core.test.ts`（两项设置回归）。

## 长期约束

测试走临时登记目录，不读写主人实际设置。

## 微批边界

- expected_primary_files: `1`
- exception_reason: `none`
