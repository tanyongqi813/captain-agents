# Review Record — TASK-061 / attempt-02

- task_id: `TASK-061`
- handoff_contract: `1`
- attempt: `02`
- capsule: `docs/execution/TASK-061/attempt-02.md`
- reviewed_at: `2026-12-01`
- verdict: `CHANGES_REQUESTED`
- reviewer_role: `lead-ai`

## 审查范围
- implementation_report: Codex 执行 attempt-02 的精简报告（outcome `partial`，handoff `checkpoint`）。
- diff_scope: 白名单 17 个文件，加上白名单外的 `src/cli/models.ts`、`src/core/view-types.ts`（穷举类型各一行）。
- acceptance_slice: 胶囊验收切片 1～8。

## 验证证据
- `npm run typecheck` → PASS（负责人复跑）。
- `test/claude-worker.test.ts`、`test/workers.test.ts` → PASS 28/28（执行者报告）。
- 负责人在隔离外跑核心测试：失败的有 `autopilot-engine` 1、`dispatch-advice` 2、`lifecycle` 1、`limits` 1、`listed` 5、`models-discovery` 2、`network-wire` 1、`policy` 1、`probe` 4、`quota` 2、`selfcheck` 4、`selfcheck-windows` 1，另有 `channel-probe*` 2 项是已知问题（转 TASK-058）。
- `npx vitest run test/ui` → 18 项失败（`settings-workers` 8、`settings-models` 7、`limits-intro` 2、`switch-nav` 1）。
- 负责人逐个审阅了凭据、隔离模板、注入、自检、启动参数的代码：凭据权限和格式检查严格，令牌在环境过滤之后注入、不进任务记录，Claude 显式用自己的模板，所有隔离都禁读平台的 Claude 凭据目录，Claude 缺省关闭，未知选手类型直接报错，没有放宽现有隔离。

## Findings
- `F-01` — `active`; severity: `blocking`; anchor: `src/core/sandbox.ts::sandbox`; 违反验收 4（每种登录方式只放行对应主机）。中转站模式同时放行了 `api.anthropic.com` 和中转主机，应该只放行中转主机；官方方式只放行 `api.anthropic.com`。
- `F-02` — `active`; severity: `blocking`; anchor: `src/core/wake.ts::sessionFromOutput`（待确认）; 违反兼容要求（其他选手行为不变）。`test/autopilot-engine.test.ts`「评审回归：续接前过闸门——额度到了停派线」现在报“没有从 review-job 的日志里找到会话号”，疑似会话号解析的改动波及了非 Claude 选手。查清根因，修代码，不改这个测试。
- `F-03` — `active`; severity: `blocking`; anchor: 额度停派检查（`src/core/quota.ts` / `limits` 相关）; 越过额度规则。`test/limits.test.ts`「额度停派线读设置：60% 时拒绝 65%……」现在没拦住（拒绝数 0，期望 1）。查清根因，修代码，不改这个测试。
- `F-04` — `active`; severity: `blocking`; anchor: `src/core/models.ts`（待确认）; 越过主人设置的保护。`test/models-discovery.test.ts` 两项“至少保留一位”的拒绝不再触发。查清是不是新增的 Claude 选手被算进了“还剩的选手”，修代码，不改这个测试。
- `F-05` — `active`; severity: `non_blocking`; anchor: `src/core/dispatch-advice.ts`（待确认）; `test/dispatch-advice.test.ts` 两项建议结果变了。主人没打开的选手（包括缺省关闭的 Claude）不应影响派活建议。修代码，不改这个测试。
- `F-06` — `active`; severity: `non_blocking`; anchor: `src/core/quota.ts::queryQuota`; Claude 的“查不到用量”被算成查询失败。应当像“自定义接口不查额度”那样作为中性说明，不算失败；`test/quota.test.ts` 第 191 行“四家替身查询都应成功”的断言保持原意。

## 架构与范围结论
通道核心实现合格；剩下的是上面 6 条，再加上为反映有意变化而更新的旧测试（通道数量、缺省关闭、探针清单、Codex 权限快照、界面测试数据）。`team-engine.ts` 开队前提前拒绝 Claude 一并做掉。

## 优先级复核
已复核，无调整。

## 下一状态
- task_status: `READY_FOR_CORRECTION`
- next_action: `correction`
- next_capsule: `docs/execution/TASK-061/attempt-03.md`
- active_findings_for_next_attempt: `F-01,F-02,F-03,F-04,F-05,F-06`
