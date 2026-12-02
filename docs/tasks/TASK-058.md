# TASK-058 — 通道探测手动入口与审批时钟

- handoff_contract: `1`
- status: `DRAFT`
- priority: `P2`
- difficulty: `Medium`
- dependencies: `TASK-053[PASSED|PASSED_WITH_NOTES]`
- current_attempt: `none`

## 范围调整（2026-11-30、2026-12-02）
审批时钟缺陷已提前到 TASK-053 attempt-02 修复；进程回收失败的根因修复拆到 TASK-074。本任务只保留手动入口和补回单调时钟检查。

## 业务结果
主人可以在桌面应用里手动发起一次有界的执行通道探测；单次审批令牌的时间判断不受读写耗时影响。

## 非目标
不自动探测，不读凭据，不重启 IDE。

## 架构设计
`src/core/channel-probe-consent.ts` 判断审批时效时，把真实读写耗时叠加到了注入的时间上，测试「无审批/错误动作/身份变更零启动，过期与回退拒绝」在负载下会失败。改成整个判断只取一次“当前时间”。另外加一个默认关闭的手动入口，主人确认后才运行 TASK-036 已有的离线探测。

## 兼容要求
TASK-036 的离线探测行为不变。

## 验收标准
1. 审批测试在全量并发下稳定通过，并新增一个“签发前 1ms”的边界用例。
2. 手动入口没有主人确认时零启动；确认后只跑一次。
3. 手动入口调用审批时不传入时间（只用真实时钟），并补回“时钟倒退就拒绝”的单调检查（来源 TASK-053 N-01）。
4. 进程回收已由 TASK-074 修复。三类回收的四个原用例满载各连续通过 10 次，且全量核心通过。[TASK-074 复审](../reviews/TASK-074/attempt-01.md)
5. `npm run typecheck`、`npm test` 通过。

历史证据保留。2026-12-01 的全量复跑中，子孙已经退出，但 `cleanupFailed` 仍为 `true`。[TASK-054 复审](../reviews/TASK-054/attempt-01.md)

## 依赖与排序
P2，排在 P1 之后。

## 主要接口
- `src/core/channel-probe-consent.ts`、桌面入口

## 长期约束
探测有界，不联网、不收费，除非主人明确打开。

## 微批边界
- expected_primary_files: `3`
- exception_reason: `none`
