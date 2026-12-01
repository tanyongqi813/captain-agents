# TASK-057 — 停滞看管接入生产

- handoff_contract: `1`
- status: `DRAFT`
- priority: `P1`
- difficulty: `High`
- dependencies: `TASK-053[PASSED|PASSED_WITH_NOTES]`
- current_attempt: `none`

## 业务结果
真实派活时，执行者长时间没有有效进展会被看管按策略停下、保存证据并回交，不需要主人盯着。

## 非目标
不改 TASK-037 的进展判定，不改 TASK-038 已验证的停止、回交和崩溃恢复逻辑。

## 架构设计
TASK-038 已有离线的判定、消费和回交（`src/core/execution-guard-loop.ts` 等），但缺省策略不动作，也没有生产消费者。本任务做三件事：给出保守的缺省阈值（并写明依据）；在设置里加开关，缺省关闭；把看管接进 runner 的生命周期（随任务启动和结束），出错时先停选手（AGENTS.md 安全底线）。

已确认的事实（2026-12-01）：
- `src/core/execution-guard-loop.ts::watchOfflineExecution` 现在只接受 `mode: 'offline_fixture'` 加替身执行者，文件开头注释写明“不从应用启动/runner定时器自动启用”；没有任何生产代码导入它。
- 进展判定在 `src/core/execution-progress.ts`（TASK-037），停止/回交在 `src/core/execution-guard-consumer.ts`（TASK-038），两者都已通过，不要改它们的判定和回交规则。
- 目前只有 Cursor 有进展观察器（`CursorProgressObserver`）。先只对 Cursor 开放，其他选手关着时零动作，在报告里写明。
- 主人策略在 `src/core/policy.ts`，设置在 `src/core/settings.ts`；新开关缺省关闭，只能收窄不能放宽。

## 兼容要求
关闭时行为和现在完全一样；Windows 上进程处理走 `platform.ts`。

## 验收标准
1. 开关打开时，替身执行者无有效进展超过阈值会被停下，报告和补丁保留，其他任务不受影响，不重派。
2. 开关关闭时零动作。
3. 看管进程出错时先停选手。
4. `npm run typecheck`、`npm test`、`npm run test:ui` 通过。真实通道停机挪到发布清单。

## 依赖与排序
TASK-053 之后。

## 主要接口
- `src/core/execution-guard-loop.ts`、`src/core/runner.ts`、`src/core/policy.ts`、设置页

## 长期约束
阈值只能由主人设置收窄，不能放宽到无限。

## 微批边界
- expected_primary_files: `4`
- exception_reason: `none`
