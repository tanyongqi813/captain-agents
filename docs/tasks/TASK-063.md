# TASK-063 — 进程回收测试在全量并发下稳定通过

- handoff_contract: `1`
- status: `PASSED_WITH_NOTES`
- priority: `P1`
- difficulty: `Low`
- dependencies: `none`
- current_attempt: `none`

## 业务结果
`npm test` 全绿，`npm run verify` 不再被这两项挡住。

## 非目标
不改进程回收的产品逻辑。

## 架构设计
`test/channel-probe-bounded-fixture.test.ts`「外层SIGTERM取消后先回收再删除目录」和 `test/channel-probe.test.ts`「回收自己启动的子孙：超时和父进程先正常退出均不遗留」单独跑稳定通过，但 2026-11-30 两次全量都失败。先确认失败的断言，再把按固定时间判断的地方改成有上限的等待，断言含义不变。如果查下来是产品代码在高负载下确实回收不干净，停下来报告，另开任务。

## 兼容要求
其他测试不变。

## 验收标准
1. 全量 `npm test` 连续两次，这两项都通过。
2. 断言含义不变（仍然证明子孙进程被回收、目录在回收后才删除）。

## 依赖与排序
小任务，随时可以做。

## 主要接口
- `test/channel-probe-bounded-fixture.test.ts`
- `test/channel-probe.test.ts`

## 长期约束
只改测试。

## 微批边界
- expected_primary_files: `2`
- exception_reason: `none`
