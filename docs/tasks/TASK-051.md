# TASK-051 — 规划存储收敛为单一权威记录

- handoff_contract: `1`
- status: `DRAFT`
- priority: `P2`
- difficulty: `High`
- dependencies: `TASK-028[PASSED|PASSED_WITH_NOTES]`
- current_attempt: `none`

## 业务结果
平台判断“当前是哪一轮”只读一份记录，项目里的 Task Spec、TASK_LIST、Capsule、Review Record 都由这份记录导出。多文件发布、恢复和执行基准三件事合成一套，代码更少，复审面更小。

## 非目标
不改 handoff_contract 1 的公开字段，不改人工编辑规划文件的流程，不改租约语义。

## 架构设计
平台状态目录里放每个项目一份追加式规划记录（轮次、内容哈希、领取）。发布只追加一条记录，再原子替换“当前指针”文件，这样一次改名就是提交点。项目 `docs/` 下的文件改为按记录导出、可以重建的副本；导出不一致时，以记录为准并报告差异，不覆盖人工改动。ADR-004 的规划快照直接由记录内容充当。实施前先写 ADR-006，替代 ADR-004 和 `planning-transaction.ts` 的相应条款，由主人确认。

## 兼容要求
没有记录的旧项目继续按现在的文件和事务日志工作；迁移只读校对，不静默改写。

## 验收标准
1. 发布、恢复、重放、快照都只依赖一份记录和一次原子替换，现有 `planning-transaction`、`plan-dispatch`、`lead-capsule`、`lead-runtime` 的行为测试全部保持通过。
2. 删掉导出的项目文件后可以从记录重建；人工改了导出文件时拒绝覆盖并报告。
3. `planning-transaction.ts` 和 `planning-snapshot.ts` 的代码量明显减少，并说明删掉了哪些机制。

## 依赖与排序
在 TASK-045 和 TASK-046 收口之后做，不和功能任务混在同一批。

## 主要接口
- `src/core/planning-transaction.ts`
- `src/core/planning-snapshot.ts`
- `src/core/lead-capsule.ts`
- `docs/decisions/`（ADR-006）

## 长期约束
不自动提交项目 Git，不扩大选手可写范围。

## 微批边界
- expected_primary_files: `3–4`
- exception_reason: `none`
