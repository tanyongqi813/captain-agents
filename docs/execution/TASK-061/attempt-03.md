# Execution Capsule — TASK-061 / attempt-03

- handoff_contract: `1`
- capsule_schema: `2`
- dispatch_state: `CLOSED`
- planning_source: `docs/tasks/TASK-061.md`
- task_id: `TASK-061`
- attempt: `03`
- revision_reason: `changes_requested`
- priority: `P1`
- difficulty: `High`
- required_planning_lookup: `none`

## 本轮唯一目标
修好复审记录里的 F-01～F-06，并把为反映有意变化而失败的旧测试更新到新现状，让核心测试和界面测试除已知的两项探测夹具外全部通过。上一轮已经做好的通道核心不要重写。

## 本轮验收切片
**A. 必须修代码、不许改测试来过的（回归）**
- F-02：`test/autopilot-engine.test.ts`「评审回归：续接前过闸门——额度到了停派线」报“没有从 review-job 的日志里找到会话号”。疑似 `src/core/wake.ts::sessionFromOutput` 的改动影响了非 Claude 选手。查清根因并修复。
- F-03：`test/limits.test.ts`「额度停派线读设置：60% 时拒绝 65%……」不再拒绝。查清为什么停派线没生效（例如 Claude 的“查不到”混进了额度判断），修复后其他选手的停派线行为必须和改动前完全一样。
- F-04：`test/models-discovery.test.ts` 第 139、349 行附近两项“至少保留一位”的拒绝不再触发。查清是不是 Claude 选手被算进了“还剩的选手”，修复。
- F-05：`test/dispatch-advice.test.ts` 第 148、488 行附近两项建议结果变了。主人没打开的选手（包括缺省关闭的 Claude）不能影响派活建议。
- 以上四组测试文件**一个字都不许改**。

**B. 小修正**
- F-01：`src/core/sandbox.ts` 网络放行名单：中转站模式只放行中转主机（模板里的 `api.anthropic.com` 不能留下），官方 API key 模式只放行 `api.anthropic.com`。`test/claude-worker.test.ts` 补两种模式的断言。
- F-06：`src/core/quota.ts` 中 Claude 的“查不到用量”作为中性说明（参照“自定义接口不查额度”的写法），不算查询失败；`test/quota.test.ts` 第 191 行“四家替身查询都应成功”的断言原意保留，只在必要时把 Claude 的中性结果纳入期望。
- `src/core/team-engine.ts::startTeam`：开队前就拒绝 Claude（参照现在对 Cursor 的提前拒绝），提示“Claude Code 选手暂不能进小队”。

**C. 有意变化带来的旧测试更新（只改期望，不删检查）**
- `test/listed.test.ts`（通道列表多了 `claude`、Windows 提示多一家）、`test/lifecycle.test.ts`（同批派发的数量）、`test/policy.test.ts`（Claude 缺省关闭）、`test/probe.test.ts`（各隔离多了 `login-claude-user`、`login-claude-platform` 探针）、`test/selfcheck.test.ts`、`test/selfcheck-windows.test.ts`（探针清单和 `cacheVersion` 10）、`test/network-wire.test.ts`（Codex 权限快照多了一条禁读平台 Claude 凭据目录，确认只多这一条）。
- 界面：`test/ui/fixtures.tsx` 补 Claude 两位选手的数据（缺省关闭）；`test/ui/settings-workers.test.tsx`、`test/ui/settings-models.test.tsx`、`test/ui/limits-intro.test.tsx`、`test/ui/switch-nav.test.tsx` 只按新增的一家更新期望。如果界面测试暴露出设置页显示上的真实问题（例如 Claude 关着却显示开着），修代码而不是改测试，并在报告里说明。
- 每一处测试更新都在报告里写清“原来期望什么、现在期望什么、为什么是有意变化”。

## 已确认事实（禁止重新推导）
- 上一轮实现已经过负责人审阅、确认合格的部分：凭据模块（权限、格式、订阅拒绝）、环境过滤之后注入令牌、`sandbox/claude.json`、所有隔离禁读 `~/.xagents/claude`、Claude 缺省关闭、续接拒绝、自检 `cacheVersion` 10、未知选手类型报错。不要重写这些。
- 负责人隔离外复跑的失败清单见复审记录 `docs/reviews/TASK-061/attempt-02.md`。
- `channel-probe-bounded-fixture`、`channel-probe` 的失败是已知问题（TASK-058），不要管。

## Active findings
- `F-01`: 中转站模式多放行了 `api.anthropic.com`。
- `F-02`: 复审那一步找不到会话号（疑似 `wake.ts` 改动波及其他选手）。
- `F-03`: 额度停派线不生效。
- `F-04`: “至少保留一位”的保护不生效。
- `F-05`: 关着的选手影响了派活建议。
- `F-06`: Claude 的“查不到用量”被算成查询失败。

## 源码锚点（最多 5 个）
1. `src/core/wake.ts` — `sessionFromOutput`（F-02）。
2. `src/core/quota.ts` — `queryQuota`、`quotaPool` 和停派判断（F-03、F-06）。
3. `src/core/models.ts` — 至少保留一位的检查（F-04）。
4. `src/core/dispatch-advice.ts` — 候选选手的来源（F-05）。
5. `src/core/sandbox.ts` — `sandbox` 网络名单（F-01）。

## 修改白名单
- `src/core/wake.ts`
- `src/core/quota.ts`
- `src/core/models.ts`
- `src/core/dispatch-advice.ts`
- `src/core/sandbox.ts`
- `src/core/team-engine.ts`
- `src/core/policy.ts`
- `test/claude-worker.test.ts`
- `test/quota.test.ts`
- `test/listed.test.ts`
- `test/lifecycle.test.ts`
- `test/policy.test.ts`
- `test/probe.test.ts`
- `test/selfcheck.test.ts`
- `test/selfcheck-windows.test.ts`
- `test/network-wire.test.ts`
- `test/ui/fixtures.tsx`
- `test/ui/settings-workers.test.tsx`
- `test/ui/settings-models.test.tsx`
- `test/ui/limits-intro.test.tsx`
- `test/ui/switch-nav.test.tsx`
- max_modified_files: `21`

## 明确非目标
- 不改 `test/autopilot-engine.test.ts`、`test/limits.test.ts`、`test/models-discovery.test.ts`、`test/dispatch-advice.test.ts`。
- 不做登录命令、订阅用量、Claude 续接（后续）；不改界面样式。
- 不放宽任何隔离、自检、主人策略、额度规则；不读 `~/.claude`，不启动真实 `claude`，不联网。
- 不提交、不 push、不用 `git stash`。

## 定向验证（最多 5 条）
1. `XAGENTS_HOME=$(mktemp -d) node --test --test-timeout=180000 test/autopilot-engine.test.ts test/limits.test.ts test/models-discovery.test.ts test/dispatch-advice.test.ts test/quota.test.ts`
2. `XAGENTS_HOME=$(mktemp -d) node --test --test-timeout=180000 test/claude-worker.test.ts test/workers.test.ts test/listed.test.ts test/lifecycle.test.ts test/policy.test.ts test/probe.test.ts test/selfcheck.test.ts test/selfcheck-windows.test.ts test/network-wire.test.ts test/team-engine.test.ts`
3. `XAGENTS_HOME=$(mktemp -d) npx vitest run test/ui`
4. `npm run typecheck`

## 禁止验证
不运行 build、e2e、真实 `claude`、真实自检。全量 `npm test` 由负责人复审时跑。

## 已知基线失败
- `channel-probe-bounded-fixture`、`channel-probe` 在高负载下的失败（TASK-058）。
- 隔离环境里 `ps` 可能报 EPERM。

## 单次执行预算
- budget_mode: `prompt_soft`
- soft_timebox_minutes: `120`
- soft_call_limit: `120`
- runner_limit_reference: `none`
- max_correction_rounds: `1`
- on_budget_stop: `return partial + checkpoint; do not claim completed or blocked`

## 停止条件
- A 组任何一项要通过就必须改那四个测试文件，或必须放宽规则：停下，写清根因。
- 还需要改白名单外的文件：先把白名单内能做的做完，再报告缺口，不要零改动空停。

## 精简 Implementation Report（固定格式）
- outcome: `completed | partial | blocked`
- handoff: `none | checkpoint`
- stop_reason: 记录停止原因
- workspace_branch: 记录工作区与分支
- changed_files: 列出改动文件
- completed_scope: F-01～F-06 逐条写根因和改法；C 组每处测试更新写“原期望 → 新期望 → 为什么是有意变化”
- remaining_gaps: 记录剩余缺口
- anchors_touched: 列出代码锚点
- verification: `latest_code_covered`
  逐条记录命令、PASS/FAIL/NOT_RUN 与最新代码是否已覆盖。
- active_findings: 记录发现项状态
- scope_or_baseline_notes: 记录范围或基线变化
