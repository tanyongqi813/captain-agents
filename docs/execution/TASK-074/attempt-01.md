# Execution Capsule — TASK-074 / attempt-01

- handoff_contract: `1`
- capsule_schema: `2`
- dispatch_state: `CLOSED`
- planning_source: `docs/tasks/TASK-074.md`
- task_id: `TASK-074`
- attempt: `01`
- revision_reason: `initial`
- priority: `P1`
- difficulty: `Medium`
- required_planning_lookup: `none`

## 本轮唯一目标

让 macOS 上的 `killTree` 正确认出已经没有活成员的进程组，仍把真实权限错误报给调用方。

## 本轮验收切片

1. 维持 `killTree` 公开签名与正常调用路径。仅 macOS 进程组信号返回 `EPERM` 时查询组成员，只有成功取得可靠快照、目标组为空或所有成员状态以 `Z` 开头时才视作回收成功。组中还有活成员或查询失败、超时、输出不完整、解析不明，抛原始 `EPERM`。保留 `ESRCH`、其他错误、Linux、Windows 及 `alive()` 行为。查询走进程模块，固定命令和参数，有界，不用 shell。使用可注入的信号和查询边界写无需真 `ps` 的单元测试。
2. 增加仅 macOS 运行的真实僵尸组回归。用明确归属的辅助父进程建立自己的新组，只查自己的 PID，等待看到 Z，证明系统原始信号确实返回 EPERM 后验证生产 `killTree` 不抛错。结束时让辅助父进程回收自己创建的子进程。有界且明确跳过其他系统。可用 macOS 已内置的 Perl 作为测试夹具，不增运行依赖。
3. 受保护的两个测试文件一字不改。原说明的三类验收实际对应以下四个用例，取消类两种都跑，满负载下每个连续通过 10 次：
   - `test/channel-probe.test.ts` 的“回收自己启动的子孙：超时和父进程先正常退出均不遗留”。
   - `test/channel-probe-bounded-fixture.test.ts` 的“执行阶段总时限回收helper、假选手及子孙，不留下独立进程组”“外层abort取消后先回收再删除目录”“外层SIGTERM取消后先回收再删除目录”。
4. 新的定向压测入口 `test/stress/channel-probe-cleanup.ts` 由负责人在隔离外通过固定验证脚本运行。用本进程持有、可完整收尾的负载工作线程（2×Node 可用 CPU 核数），先核对已在忙循环，再在负载持续存在时按轮次运行原测试。检查实际命中用例、通过和零跳过，不能把空匹配当通过。输出每轮和各用例累计结果、负载线程数及实际忙碌证据。十轮必须连续，失败照实记录，不能自动跳过或补齐。保持有界并清理自己启动的负载。全量核心随后按平常负载运行。

## 已确认事实（禁止重新推导）

- macOS 真机报告已证实，只有僵尸的组收到组信号会返回 EPERM，父进程回收后才变为 ESRCH。通道探测曾因第二次回收产生 `cleanupFailed`，有意保留目录。旧全量中三类失败实际出现过，扩大测试等待没有修复。
- 两个受保护文件与 HEAD 一致。Git 对象指纹依次为 `c698ffccb09d9822f5ffd296031fc0a1d8af704b` 与 `a71b856e7883ff26231ddd04270ae026094d56f8`。负责人收口时再比较。
- 现有固定验证脚本只接收 `test/` 文件，且全量只含 `test/*.test.ts`。因此把专用压力入口放在子目录，不修改任何脚本，也不把满负载测试塞入日常全量。
- 已有 `test/platform.test.ts` 和 `finalTreeCleanup` 行为需要保留。隔离内 `ps` 不具备真机证据，由负责人补跑。

## Active findings

- none

## 源码锚点（最多 5 个）

1. `src/core/platform.ts` — `killTree`、`finalTreeCleanup`。
2. `test/platform.test.ts` — 平台用例结构与原进程验证。
3. `test/channel-probe.test.ts` — 只读，第 52 行回收子孙。
4. `test/channel-probe-bounded-fixture.test.ts` — 只读，执行时限及两种取消用例。
5. `docs/implementation/2026-12-02-task-058-cleanup-root-cause.md` — 仅查询第 2、5 节与复现附录。

## 修改白名单

- `src/core/platform.ts`
- `test/platform.test.ts`
- `test/stress/channel-probe-cleanup.ts`
- max_modified_files: `3`

## 明确非目标

不改受保护测试、其他已有断言、探测器和调用方、`scripts/lead/`、隔离、信号权限或进程身份规则。不提交、不 push、不 stash。

## 定向验证（最多 5 条）

1. `XAGENTS_HOME=$(mktemp -d) npm run typecheck`。
2. 执行者在隔离内用临时 `XAGENTS_HOME` 跑新单元测试名称范围，报告中区分未执行的真实 macOS 用例。
3. 负责人在隔离外运行 `scripts/lead/verify.sh TASK-074-a01 test/platform.test.ts test/stress/channel-probe-cleanup.ts`，复核真实 EPERM、满载四用例各 10 次、通常负载全量核心和界面结果。
4. 负责人核对两份受保护文件的 Git 指纹与开工前完全一致。

## 禁止验证

执行者隔离内不运行真实进程表复现、满载压测、全量或真实供应商。只使用临时登记和测试自建进程。

## 已知基线失败

上一轮全量 1548 条中 3 条回收失败。`channel-probe` 的子孙回收、执行阶段总时限与 SIGTERM 取消失败均对应该任务。不得按历史基线接受这三类失败。

## 单次执行预算

- budget_mode: `prompt_soft`
- soft_timebox_minutes: `25`
- soft_call_limit: `25`
- runner_limit_reference: `none`
- max_correction_rounds: `1`
- on_budget_stop: `return partial + checkpoint; do not claim completed or blocked`

## 停止条件

需要扩大白名单、修改受保护测试或固定脚本、改生产权限或增依赖时，保留改动并报告。

## 精简 Implementation Report（固定格式）

- outcome: `completed | partial | blocked`
- handoff: `none | checkpoint`
- stop_reason: 停止原因或 `none`
- workspace_branch: `[绝对路径] @ [分支]`
- changed_files: 仅列路径
- completed_scope: 逐条说明已实现结果和证据
- remaining_gaps: 具体缺口或 `none`
- anchors_touched: 仅列符号和测试名
- verification: 命令、`PASS | FAIL | NOT_RUN`、`latest_code_covered: yes | no`
- active_findings: `none` 或逐条列出
- scope_or_baseline_notes: 只写新事实
