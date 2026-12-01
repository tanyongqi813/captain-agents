# TASK-062 — 自动负责人可选 Claude Code

- handoff_contract: `1`
- status: `DRAFT`
- priority: `P1`
- difficulty: `High`
- dependencies: `TASK-061[PASSED|PASSED_WITH_NOTES], TASK-067[PASSED|PASSED_WITH_NOTES], TASK-052[PASSED|PASSED_WITH_NOTES]`
- current_attempt: `none`

## 业务结果
无人看守运行时，主人可以选 Codex 或 Claude Code 当自动负责人，复审、返工、换人、拆分的判断由所选负责人做。

## 非目标
不允许同一次运行里有两位负责人；不改五动作协议和结构化回复格式。

## 架构设计
按 ADR-007：
- `lead-runtime.ts::trustedLead` 从“只认 codex 厂商”改成“认主人设置里允许当负责人的厂商（codex、claude）”。
- 负责人选择在运行登记时冻结（记进 `flow.lead.authority`），中途不换；旧记录仍按 Codex 读。
- `autopilot start --lead-review` 加 `--lead 选手:强度`，缺省仍是 Codex。
- 桌面应用的启用入口（TASK-041）加一个选择项，按 `docs/ui-spec.md` 先改规范再改界面。
- 负责人提示词和回复解析不分厂商；如果 Claude Code 的报告格式需要适配，只在 `workers.ts` 的输出读取层处理。

已确认的事实（2026-12-01）：
- 只认 Codex 的地方：`src/core/lead-runtime.ts` 第 43 行 `trustedLead`（`vendorOf(...) === 'codex'`）。
- 负责人身份在启动时写进 `flow.lead.authority`（`makeLeadRuntime`），复审活由 `src/core/autopilot-flow.ts` 第 84 行附近 `reviewByJobs` 核对选手、强度、快速版、只读、角色。
- Claude Code 选手已可用（TASK-061/067）：只读活只给 `Bash Read` 工具；会话号、续接都已接好；不能进小队。
- 负责人复审活是只读的单件活，不需要小队。

## 兼容要求
旧运行、缺省行为、“负责人不可用时求助”的规则都不变；不换其他 AI 冒充负责人的测试继续成立。

## 验收标准
1. 替身 Claude Code 当负责人时，accept、correct、handoff、split、owner 五种决定都能走通，和 Codex 负责人的测试对称。
2. 运行中途改设置，不影响已在跑的运行的负责人。
3. 主人禁用 Claude Code 后，以它为负责人的运行停在需要主人，不自动换成 Codex。
4. `npm run typecheck`、`npm test`、`npm run test:ui` 通过；真实无人看守冒烟放进发布清单。

## 依赖与排序
TASK-061、TASK-052 之后（拆分后的推进器更好改）。

## 主要接口
- `src/core/lead-runtime.ts`、`src/core/autopilot.ts`、`src/cli/autopilot.ts`、桌面启用入口、`docs/decisions/ADR-003-codex-lead-orchestration.md`（标注被 ADR-007 修订）

## 长期约束
只有一位受信负责人；负责人输出仍是不可信数据，只接受白名单动作。

## 微批边界
- expected_primary_files: `4–5`
- exception_reason: `none`
