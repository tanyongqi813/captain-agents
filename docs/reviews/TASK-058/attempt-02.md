# Review Record — TASK-058 / attempt-02

- task_id: `TASK-058`
- handoff_contract: `1`
- attempt: `02`
- capsule: `docs/execution/TASK-058/attempt-02.md`
- reviewed_at: `2026-12-04`
- verdict: `CHANGES_REQUESTED`
- reviewer_role: `lead-ai`

## 审查范围

Cursor 把审批切换为显式测试时间或生产时钟，并增加入口回退的断言。探测仍由现有签发、持久单次消费和实际启动门管理。验证过程使用固定替身。

## 验证证据

- Cursor Node 24 类型检查 `PASS`，定向核心 22 通过、1 失败。新的回退和显式时间独立测试通过，旧签发前 1ms 通过。
- 本机构建和隔离真实窗口中的新探测流程 `PASS`。仓库真实窗口冒烟 4/5，唯一失败是精确名单漏了 `channelProbe`。
- TASK-074 四个受保护用例及 TASK-053 签发前 1ms 的文件指纹保持一致。

## Findings

- `F-01` — `resolved`; severity: `blocking`; anchor: `src/core/channel-probe-consent.ts::runApprovedChannelProbe`。生产入口回退时零执行，显式测试时间不受墙钟影响。
- `F-02` — `active`; severity: `non_blocking`; anchor: `test/channel-probe-spawn-consent.test.ts`。验收 3、5。负责人确认“准备跨过有效期”验证的是生产时钟，删除一次显式 `now=1000` 入参。保留模拟墙钟、真实启动门、无进程证据和已消费断言。
- `F-03` — `active`; severity: `non_blocking`; anchor: `test/e2e/smoke.ts`。验收 2。负责人批准精确预加载方法名单新增 `channelProbe`，其它项目和等值比较保留。

## 架构与范围结论

下一轮只同步两处测试。生产代码、原有受保护回收、签发前 1ms、原始安全断言和通过证据保持。

## 优先级复核

维持 P2。

## 下一状态

- task_status: `READY_FOR_CORRECTION`
- next_action: `correction`
- next_capsule: `docs/execution/TASK-058/attempt-03.md`
- active_findings_for_next_attempt: `F-02, F-03`
