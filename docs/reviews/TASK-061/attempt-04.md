# Review Record — TASK-061 / attempt-04

- task_id: `TASK-061`
- handoff_contract: `1`
- attempt: `04`
- capsule: `docs/execution/TASK-061/attempt-04.md`
- reviewed_at: `2026-12-01`
- verdict: `PASSED_WITH_NOTES`
- reviewer_role: `lead-ai`

## 审查范围
- implementation_report: Codex 执行 attempt-04 的精简报告，补交了 attempt-02、03 的全部说明。
- diff_scope: attempt-02～04 的全部改动（选手通道核心、F-01～F-06 修复、旧测试更新）。
- acceptance_slice: Task Spec 验收 1～5 中已证明的部分，并按 ADR-005 做收口评估（第 4 轮）。

## 验证证据
- `npm test`（负责人在隔离外跑全量，临时 XAGENTS_HOME）→ PASS 1495/1505（10 项按平台跳过），0 失败。
- `npm run test:ui` → PASS 379/379。
- `npm run typecheck` → PASS。
- 受保护的 4 个测试（`autopilot-engine`、`limits`、`models-discovery`、`dispatch-advice`）从头到尾没被改过，全部通过：说明额度停派线、续接闸门、派活建议、“至少保留一位”的行为都和改动前一致。
- 负责人逐个审阅了代码：凭据只在环境过滤之后注入、不进任务记录；凭据文件和目录的权限、格式检查严格；Claude 用自己的隔离模板，中转站模式只放行中转主机；所有隔离都禁读平台的 Claude 凭据目录；Claude 缺省关闭；未知选手类型直接报错；Windows 上拒绝。

## Findings
- `F-01`～`F-06` — `resolved`（根因和改法见执行者报告；F-02 是 F-03 的下游症状：旧额度缓存因缺 Claude 项被当成不完整，停派证据被替换掉了）。
- `F-07` — `accepted_note`; severity: `non_blocking`; anchor: `src/core/settings.ts::keepModels`（第 324、330 行）; F-04 的修法在保存模型选择时，把关闭的 Claude 当成“已撤下”重新加载运行中的名单 `keptWhos`。设置页的选手列表来自 `keptWhos`（`src/core/view.ts` 第 137 行），所以桌面应用里保存一次模型后，Claude 会从设置页消失，要重启才回来，期间主人没法打开它。计数条件本身是对的，只需去掉这两处 `closedClaude` 的重新加载。不属于 ADR-005 的五类阻塞问题，转给 TASK-067 作为必修项。
- `N-01` — `accepted_note`; severity: `non_blocking`; anchor: Task Spec 验收 1、4; 还没做的：`xagents login claude` 命令、Claude 续接、订阅方式（现在一律拒绝）。按 ADR-005，第 4 轮做收口评估：通道核心已证明可用，剩下的拆到 TASK-067，不在本任务继续返工。
- `N-02` — `accepted_note`; severity: `non_blocking`; anchor: `src/core/team-engine.ts::startTeam`; Claude 暂时不能进小队（开队前就拒绝）。等续接做好后再评估。

## 架构与范围结论
选手通道核心合格，没有放宽任何隔离、自检、主人策略、额度或强度底线。本任务按已证明的范围收口。

## 优先级复核
新立 TASK-067（P1）：Claude Code 选手的登录命令、续接和设置页名单修正。TASK-062 的前置条件加上 TASK-067。

## 下一状态
- task_status: `PASSED`
- next_action: `none`
- next_capsule: `none`
- active_findings_for_next_attempt: `none`
