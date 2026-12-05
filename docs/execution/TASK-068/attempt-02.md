# Execution Capsule — TASK-068 / attempt-02

- handoff_contract: `1`
- capsule_schema: `2`
- dispatch_state: `CLOSED`
- planning_source: `docs/tasks/TASK-068.md`
- task_id: `TASK-068`
- attempt: `02`
- revision_reason: `changes_requested`
- priority: `P2`
- difficulty: `Medium`
- required_planning_lookup: `none`

## 本轮唯一目标

所有当前用量入口复用同一份 Codex 到期判断，历史仍能统计原点数。

## 本轮验收切片

1. `xagents quota --json` 输出 `withCurrentCodexWindows` 投影。手册额度附录读缓存后也投影，显示状态。派活建议先用 `input.now` 对当前额度投影，窗口、余量和 `checkQuota` 都用同一时间，不改变历史样本。保留其他厂家的行为及命令行输出字段。
2. `projectCodexEntry`：一条触顶已明确指向过期窗口，或有窗口且每个窗口都确认过期时，去掉旧触顶；其余保守保留。新版有 `windowKey` 则只用实际键识别来源，旧版才按旧数组顺序兼容。未过期、时间未知、其它厂商的停派规则照旧。
3. 复用离线夹具证明 JSON 和建议不含过期历史比例，过期建议的余量未知，全部已过则旧触顶不拦，混合窗口有效触顶仍拒绝。既有历史点数测试保留。

## 已确认事实（禁止重新推导）

- 第一轮定向已通过。`queryQuota` 和 `readQuotaCache` 原样保存历史百分比是预期，由已有核心 `withCurrentCodexWindows` 生成当前副本。缺口仅在 JSON、手册及建议未复用投影，以及触顶归属。
- `dispatchAdvice` 已传 `input.now` 并将它解析为毫秒。`quotaGate` 当前调用 `checkQuota` 没传时间，造成夹具和建议使用不同时间。

## Active findings

- `F-01`：当前 JSON、手册与建议仍读旧快照。
- `F-02`：全部窗口已重置时，来源未知的旧触顶仍误拦派活。

## 源码锚点（最多 5 个）

1. `src/core/quota.ts` — `projectCodexEntry` 与 `withCurrentCodexWindows`。
2. `src/core/dispatch-advice.ts` — `dispatchAdvice`、`quotaGate`、`windowsOf`。
3. `src/core/guide.ts` — `quotaSection`。
4. `src/cli/cli.ts` — `quota --json`。
5. `test/quota.test.ts` — 过期、触顶和历史额度夹具。

## 修改白名单

- `src/core/quota.ts`
- `src/core/dispatch-advice.ts`
- `src/core/guide.ts`
- `src/cli/cli.ts`
- `test/quota.test.ts`
- `test/dispatch-advice.test.ts`
- `test/guide.test.ts`
- max_modified_files: `7`

## 明确非目标

保留已通过的桌面展示、会话读取、缓存原文、历史记录、已有政策与其他厂商。不得联网或读真实用户会话。

## 定向验证（最多 5 条）

1. `npm run typecheck`
2. `XAGENTS_HOME=$(mktemp -d) node --test --test-timeout=180000 test/quota.test.ts test/dispatch-advice.test.ts test/guide.test.ts`
3. `git diff --check`

## 禁止验证

不跑全量、构建、真实窗口或真实供应商。

## 已知基线失败

- 已确认的 F-01、F-02。

## 单次执行预算

- budget_mode: `prompt_soft`
- soft_timebox_minutes: `20`
- soft_call_limit: `16`
- runner_limit_reference: `none`
- max_correction_rounds: `1`
- on_budget_stop: `return partial + checkpoint; do not claim completed or blocked`

## 停止条件

需要修改授权策略、历史数据格式或白名单外文件时停下报告。

## 精简 Implementation Report（固定格式）

- outcome: `completed | partial | blocked`
- handoff: `none | checkpoint`
- stop_reason: 原因或 `none`
- workspace_branch: 绝对路径和分支
- changed_files: 仅路径
- completed_scope: 已完成行为
- remaining_gaps: 具体缺口或 `none`
- anchors_touched: 函数和测试名
- verification: 命令、`PASS | FAIL | NOT_RUN`、`latest_code_covered: yes | no`
- active_findings: `F-01/F-02 → resolved/unresolved`
- scope_or_baseline_notes: 新事实
