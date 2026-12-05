# Execution Capsule — TASK-068 / attempt-01

- handoff_contract: `1`
- capsule_schema: `2`
- dispatch_state: `CLOSED`
- planning_source: `docs/tasks/TASK-068.md`
- task_id: `TASK-068`
- attempt: `01`
- revision_reason: `initial`
- priority: `P2`
- difficulty: `Medium`
- required_planning_lookup: `none`

## 本轮唯一目标

Codex 额度按最新事件读取，窗口已经重置时显示用量未知且不用旧数拦派活。

## 本轮验收切片

1. `queryCodexQuota` 读取目录内既有 JSONL 会话路径，只解析有 `rate_limits` 的完整行。按合法的事件 `timestamp` 比较会话及文件内事件，保留现有按文件修改时间限制到 20 份的扫描范围；在范围内选真实事件时间最新。夹具含旧的无 timestamp 格式，允许仅在没有合法时间事件时以 mtime 兼容，不能盖过带时间的记录。仍跳过图片、日志原文、读取中的残行和目录外文件；读取范围保留可解释的上限。只有查不到合法样本时走既有未查询路径，不用失败掩盖其他有效会话。
2. 中央处理 Codex 已过 `resets_at` 的窗口，把该窗口的用量变为未知并保留可显示状态。用到同一数据的读缓存、查询成功和保留上次窗口路径都要正确。到期窗口关联的触顶信号不再拦；其余仍有效的窗口、额度停派线语义原样。把当前派活和缓存展示的判断留在核心，历史快照的 `quotaBar` 和花费口径保留，只对当前额度做过期投影。用可注入时间固定历史夹具；历史用量差值的测试仍执行。
3. CLI 与桌面额度卡使用核心窗口状态显示“已过重置时间”。顶栏提示从同一字段写明原因，旧比例不进额度环。界面复用当前部件。
4. 临时夹具覆盖 mtime 和事件时间颠倒、末尾截断、已过和未过窗口混合、缓存回读及停派。不能读主人的 `~/.codex`；普通核心测试不用真实通道。

## 已确认事实（禁止重新推导）

- `src/core/quota.ts` 目前按文件的 mtime 排序，只返回第一份能解析的末次记录，显示时间用 mtime。`checkQuota` 另消费 Codex 的 `reached`，只落空旧百分比仍可能拦派。
- `QuotaOptions.now` 已有测试可注入时间。快照是已发布文件格式，旧记录缺少新状态字段时继续可读。CLI 用 `src/cli/quota.ts`，桌面由 `boardQuota` 投影到 `Pages.tsx`。

## Active findings

- none

## 源码锚点（最多 5 个）

1. `src/core/quota.ts` — `queryCodexQuota`、`readQuotaCache`、`keepPrevious`、`checkQuota`。
2. `src/cli/quota.ts` — 配额条文字。
3. `app/renderer/components/Pages.tsx` — 配额卡片。
4. `src/core/view-types.ts` — 只读投影。
5. `test/quota.test.ts` — Codex 临时会话与缓存夹具。

## 修改白名单

- `src/core/quota.ts`
- `src/core/view-types.ts`
- `src/cli/quota.ts`
- `app/renderer/components/Pages.tsx`
- `app/renderer/lib/quota.ts`（只同步顶栏提示的状态词）
- `test/quota.test.ts`
- `test/guide.test.ts`（只让已有格式验证使用未到期的 Codex 夹具时间）
- max_modified_files: `7`

## 明确非目标

不改其他厂家、新额度政策、凭据目录、联网或支持的选手。

## 定向验证（最多 5 条）

1. `npm run typecheck`
2. `XAGENTS_HOME=$(mktemp -d) node --test --test-timeout=180000 test/quota.test.ts test/guide.test.ts`
3. `git diff --check`

## 禁止验证

不跑全量、真实账户查询、真实窗口或联网，不读用户日志。

## 已知基线失败

- none confirmed

## 单次执行预算

- budget_mode: `prompt_soft`
- soft_timebox_minutes: `25`
- soft_call_limit: `20`
- runner_limit_reference: `none`
- max_correction_rounds: `1`
- on_budget_stop: `return partial + checkpoint; do not claim completed or blocked`

## 停止条件

要求修改无关渠道、扩大读取范围或调整停派权限时停下说明。

## 精简 Implementation Report（固定格式）

- outcome: `completed | partial | blocked`
- handoff: `none | checkpoint`
- stop_reason: 原因或 `none`
- workspace_branch: 绝对路径和分支
- changed_files: 仅路径
- completed_scope: 实际结果
- remaining_gaps: 具体缺口或 `none`
- anchors_touched: 函数及测试名
- verification: 命令、`PASS | FAIL | NOT_RUN`、`latest_code_covered: yes | no`
- active_findings: `none`
- scope_or_baseline_notes: 新事实
