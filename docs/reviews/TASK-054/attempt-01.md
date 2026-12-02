# Review Record — TASK-054 / attempt-01

- task_id: `TASK-054`
- handoff_contract: `1`
- attempt: `01`
- capsule: `docs/execution/TASK-054/attempt-01.md`
- reviewed_at: `2026-12-01`
- verdict: `PASSED_WITH_NOTES`
- reviewer_role: `lead-ai`

## 审查范围

- implementation_report: Cursor，`/tmp/captain-lead/TASK-054-a01.report.md`，退出码 0。
- diff_scope: `src/core/split-execution.ts`、`test/lead-runtime.test.ts`。对照基线 `a2d61ff` 核对状态写回、启动前检查、原动作和预算记录、测试断言。
- acceptance_slice: Task Spec 验收 1～3。

## 验证证据

- `node --test --test-timeout=180000 --test-name-pattern='纯运行故障' test/lead-runtime.test.ts` → `PASS`，12/12。六个新用例覆盖两处恢复时点的目录被移走、HEAD 变化、分支变化，确认没有新启动，原任务号、令牌、用量、兄弟状态和现场保留。独立 Node 进程冷重读并推进后返回 `ended`，运行登记逐字节一致。
- `npm run typecheck` → `PASS`。
- `npm run test:ui` → `PASS`，382/382。
- `npm test` → `FAIL`，1514 条中 1501 通过、10 跳过、3 失败。拆分相关用例全部通过。两条 `channel-probe-bounded-fixture` 回收超时已在 TASK-058 登记。`channel-probe` 的子孙退出断言通过，随后 `cleanupFailed` 标记为 `true`，已把该现象补到 TASK-058。两份探测测试及其实现均未改动。
- 上述四项由负责人在隔离外用临时 `XAGENTS_HOME` 和替身复跑。源码和测试文件与执行者报告所对应的版本一致。
- 构建、真实窗口冒烟、Windows 真机 → `NOT_RUN`。真实恢复场景已列入发布清单。

## Findings

- `F-01` — `accepted_note`；severity: `non_blocking`；anchor: `src/core/split-execution.ts::stepSplitExecution`。验收 1 的时序边界：若副本恰好在目标核对通过之后、读取补丁之前被移走，读取异常仍会上抛。此时尚未进入启动，且不会写回副本或更换基准。六个用例均已验证推进时已存在的三种失效场景。

## 架构与范围结论

- alignment: 恢复副本校验失败复用已有转交状态，锁内写回。核对在预留恢复之前以及实际启动之前执行，原动作和已计用量可从登记继续读到。
- scope: 源码及测试只改胶囊白名单内两份文件，既有测试断言保留。
- preserved_behavior: 正常恢复、内容变化拒绝、规划与任务归属核验、项目锁、预算和权限门保持原有行为。

## 优先级复核

- 已复核，无调整。TASK-058 仍为 P2，按原顺序处理探测回收。下一项为 TASK-062。

## 下一状态

- task_status: `PASSED`
- next_action: `none`
- next_capsule: `none`
- active_findings_for_next_attempt: `none`
