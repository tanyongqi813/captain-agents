# TASK-074 — macOS 回收进程组时把只剩僵尸的组当成已回收

- handoff_contract: `1`
- status: `PASSED`
- priority: `P1`
- difficulty: `Medium`
- dependencies: `none`
- current_attempt: `none`

2026-12-02 再验通过。三类回收的四个原用例在满载下各连续通过 10 次，全量核心零失败。[复审记录](../reviews/TASK-074/attempt-01.md)

## 业务结果
机器忙时，停选手、跑验收和准备命令、通道探测都不再因为“回收进程组失败”而偶发出错；全量 `npm test` 稳定通过，不再有归到 TASK-058 的三项回收失败。

## 非目标
不改 `alive()` 的判断（僵尸仍算活着）；不改 Windows 的回收逻辑；不做通道探测的手动入口（仍归 TASK-058）。

## 架构设计
根因见 [排查报告](../implementation/2026-12-02-task-058-cleanup-root-cause.md)：macOS 上给只剩僵尸的进程组发信号返回 `EPERM`，`src/core/platform.ts::killTree` 的 POSIX 分支（第 117～123 行）只把 `ESRCH` 当成已经没了，于是抛错。`channel-probe.ts` 回收两次，第二次碰上僵尸组就把 `cleanupFailed` 设成 true；夹具看到后故意保留目录，测试因此超时。
修法：POSIX 分支遇到 `EPERM` 时，查这个进程组还剩哪些成员（`ps -A -o pid=,pgid=,stat=`，筛 pgid）。没有成员，或者全是僵尸（状态以 `Z` 开头），就当作已回收正常返回；还有非僵尸成员时照旧抛出原错误。查询成员的函数可注入，测试不用真的跑 `ps`。

## 兼容要求
`killTree` 的签名和其他调用方（`verify.ts`、`worktree.ts`、`runner.ts`、`quota.ts`、`channel-probe.ts`）不变；真正没权限的情况（组里还有活着的、不归自己的进程）仍然报错；Linux、Windows 行为不变。

## 验收标准
1. 新的单元测试（注入成员查询）覆盖：`EPERM` 且组里只剩僵尸 → 不抛错；`EPERM` 且组里没有成员 → 不抛错；`EPERM` 且还有非僵尸成员 → 抛出原错误；`ESRCH` → 不抛错；其他错误 → 抛出。
2. macOS 上有一个真实复现测试：造出“只剩僵尸的进程组”（参考报告附录的做法，例如用不回收子进程的父进程），`killTree` 不抛错；其他系统上明确跳过并写原因。
3. 受保护的两份测试文件一个字都不改。`test/channel-probe.test.ts` 的子孙回收、`test/channel-probe-bounded-fixture.test.ts` 的执行阶段总时限回收和外层取消这三类均须满负载连续通过 10 次。外层取消包含 SIGTERM、abort 两个用例，两种分别验收。
4. `npm run typecheck`、`npm test`、`npm run test:ui` 通过，全量核心不再有这三项失败。

## 依赖与排序
没有前置，P1，下一个就做。修好后 TASK-058 的验收里关于回收的那一条随之满足。

## 主要接口
- `src/core/platform.ts`（`killTree`，可能新增成员查询函数）
- `test/platform.test.ts` 和 `test/stress/channel-probe-cleanup.ts`，专用负载验证由固定验证脚本定向运行
- 只读参考：`src/core/channel-probe.ts` 第 80～90、136 行，`src/core/channel-probe-bounded-fixture.ts` 第 40～57 行

## 长期约束
宁可报错也不能把真没权限当成已回收：只有确认组里只剩僵尸或已空，才视为成功。

## 微批边界
- expected_primary_files: `3`
- exception_reason: `none`
