# Review Record — TASK-053 / attempt-01

- task_id: `TASK-053`
- handoff_contract: `1`
- attempt: `01`
- capsule: `docs/execution/TASK-053/attempt-01.md`
- reviewed_at: `2026-11-30`
- verdict: `CHANGES_REQUESTED`
- reviewer_role: `lead-ai`

## 审查范围
- implementation_report: Codex 执行 attempt-01 的精简报告。
- diff_scope: `test/architecture.test.ts`、`test/ui/bridge.test.tsx`、`test/execution-guard-runner.test.ts`。
- acceptance_slice: 原定三项，以及 Task Spec 验收 4（全量 `npm test` 通过）。

## 验证证据
- 三项原定修复 → PASS。负责人在沙箱外复跑 `architecture` 与 `execution-guard-runner` 通过 5/5。
- 负责人补了一处：`execution-guard-runner` 在轮询前保留至少 1.2 秒的等待，否则“A 的子孙确实已经停止”这条断言会失去意义。
- `npm run test:ui` → PASS 379/379。
- 全量 `npm test`（沙箱外，临时 XAGENTS_HOME）→ FAIL 1456/1491，25 项失败。按文件单独复跑仍然失败的：`chat-engine` 12、`team-engine` 7、`lead-publication-safety` 2、`lifecycle` 1、`listed` 1、`channel-probe-consent` 1；`channel-probe-bounded-fixture` 单独跑通过（并发偶发）。
- 在上次提交（HEAD 2e8cb39）的干净副本里对比：`chat-engine`、`team-engine`、`lifecycle`、`listed` 同样失败，是早已存在的基线问题；`lead-publication-safety` 在 HEAD 通过，是工作区改动带来的。

## Findings
- `F-01` — `active`; severity: `blocking`; anchor: 旧测试夹具; `team-engine`、`lifecycle`、`listed` 以及部分 `chat-engine` 报“模型 deepseek-v4-pro 的高档推理能力尚未确认或不支持”。这是 TASK-032 的能力门（正确行为）拦住了没有声明能力的旧夹具。改夹具，让它像真实配置一样声明能力，或改用默认强度；不能放宽能力门。
- `F-02` — `active`; severity: `blocking`; anchor: `test/chat-engine.test.ts`; 另有报“名字只能包含字母、汉字、数字、下划线和连字符”、FIFO 等待超时、@ 链只派出第一位等失败，原因待查。
- `F-03` — `active`; severity: `blocking`; anchor: `test/lead-publication-safety.test.ts`; 现在先报“自动发布尚未具备项目授权”，测试还在期待旧的报错文字。行为正确，测试过时；改断言，“不写任何规划字节”的检查保留。
- `F-04` — `active`; severity: `blocking`; anchor: `src/core/channel-probe-consent.ts`; 审批时钟缺陷（原列在 TASK-058），现在单独跑也稳定失败，提前到本任务修。TASK-058 只保留手动入口部分。

## 架构与范围结论
原定三项接受。目标是全量变绿，所以下一轮把上面四条一起修。产品代码只允许改 `channel-probe-consent.ts`；如果别的失败必须改产品代码才能过，停下来报告。

## 优先级复核
已复核，无调整。

## 下一状态
- task_status: `READY_FOR_CORRECTION`
- next_action: `correction`
- next_capsule: `docs/execution/TASK-053/attempt-02.md`
- active_findings_for_next_attempt: `F-01, F-02, F-03, F-04`
