# Execution Capsule — TASK-067 / attempt-01

- handoff_contract: `1`
- capsule_schema: `2`
- dispatch_state: `CLOSED`
- planning_source: `docs/tasks/TASK-067.md`
- task_id: `TASK-067`
- attempt: `01`
- revision_reason: `initial`
- priority: `P1`
- difficulty: `Medium`
- required_planning_lookup: `none`

## 本轮唯一目标
做完 Claude Code 选手剩下的三件事：`xagents login claude` 命令、Claude 活的续接、保存模型后设置页里 Claude 消失的问题。

## 本轮验收切片
1. **登录命令**（`src/cli/cli.ts` 第 192 行附近的 `login` 分支，加上 `src/core/claude-credentials.ts`）：
   - `xagents login claude`：先问方式（中转站 / 官方 API key / 订阅）。选订阅时提示“订阅方式要先能查到用量才开放。”，什么都不保存，退出码非零。
   - 中转站：再问接口地址（必须是 https），然后用 `readSecret` 读令牌（屏幕上不显示）；API key：只读令牌。
   - `claude-credentials.ts` 新增写入函数：先用现有的 `checked` 规则校验，不合格就报错、不保存；合格就建目录（0700），先写临时文件（0600）再改名，整体替换旧凭据。成功后提示一句，不回显令牌。
   - 原来 `login` 只认 deepseek 的报错文案改成两家都列出；`help()` 和 `guide/commander.md` 各加一行。
2. **续接**（`src/core/workers.ts::resumeCommand`、`src/core/wake.ts`）：
   - 去掉 `resumeCommand` 第 268 行和 `wakeGate` 第 211 行对 Claude 的拒绝。
   - Claude 续接照 Kimi 的做法（提示词跟在参数里）：沿用第 1 轮命令，加 `--resume <会话号>`，提示词换成本轮续接的内容；状态目录仍是 `claudeStateDir(job)`（按任务号固定，续接能找到原会话）。命令不像预期的样子、会话号缺失时拒绝。
   - 先弄清 Kimi 续接时提示词是怎么换成新内容的，Claude 用同样的机制，不另造一套。
3. **名单修正**（`src/core/settings.ts::keepModels`，TASK-061 F-07）：去掉第 324、330 行把 `closedClaude` 并进 `loadRoster` 的写法，让运行中的名单 `keptWhos` 保持“关闭的 Claude 也在名单里”（和启动时第 57 行一致）。第 323 行“至少保留一位”的计数条件保持不变。
4. **测试**（`test/claude-worker.test.ts`）：
   - 登录：中转站、API key 各写出合格文件（权限 0600/0700、内容正确、第二次登录整体替换）；订阅、http 地址、空或带空白的令牌都不保存。
   - 续接：替身下第二轮命令带原会话号和续接提示词，状态目录不变；会话号缺失时拒绝。
   - 名单：保存一次模型选择后，`keptWhos` 和设置页视图里仍有两位 Claude；Claude 关着时撤掉其他全部选手仍被拒绝。

## 已确认事实（禁止重新推导）
- TASK-061 已收口：凭据格式 `{ schema: 1, mode, baseUrl?, token }`，路径 `~/.xagents/claude/credentials.json`，读取函数 `readClaudeCredentials` 和校验 `checked` 都已存在并通过测试。
- 研究文档 `docs/research/claude-code-worker-2026-11-30.md` 第 5 节实测过：同一个 `CLAUDE_CONFIG_DIR` 加 `--resume <session_id>` 能接上原上下文，会话号不变。
- 设置页的选手列表来自 `keptWhos`（`src/core/view.ts` 第 137 行）。
- 2026-12-01 负责人隔离外复跑：全量 `npm test` 1495/1505 通过、0 失败；界面 379/379。

## Active findings
- none

## 源码锚点（最多 5 个）
1. `src/cli/cli.ts` — `login` 分支（第 192 行附近）、`readSecret`、`help()`。
2. `src/core/claude-credentials.ts` — `checked`、`readClaudeCredentials`。
3. `src/core/workers.ts` — `resumeCommand`（第 266 行起，Kimi 分支是参照）。
4. `src/core/wake.ts` — `wakeGate`（第 209 行附近）、`sessionFromOutput`。
5. `src/core/settings.ts` — `keepModels` 第 320～331 行。

## 修改白名单
- `src/cli/cli.ts`
- `src/core/claude-credentials.ts`
- `src/core/workers.ts`
- `src/core/wake.ts`
- `src/core/settings.ts`
- `guide/commander.md`
- `test/claude-worker.test.ts`
- max_modified_files: `7`

## 明确非目标
- 不开放订阅方式；不改小队拒绝（`team-engine.ts`）；不做自动负责人。
- 不改 `test/models-discovery.test.ts` 等现有测试的断言；不放宽任何规则。
- 不读 `~/.claude`，不启动真实 `claude`，不联网；测试里不碰真实的 `~/.xagents`。
- 不提交、不 push、不用 `git stash`。

## 定向验证（最多 5 条）
1. `XAGENTS_HOME=$(mktemp -d) node --test --test-timeout=180000 test/claude-worker.test.ts test/workers.test.ts test/models-discovery.test.ts test/listed.test.ts`
2. `XAGENTS_HOME=$(mktemp -d) node --test --test-timeout=180000 test/wake*.test.ts test/autopilot-engine.test.ts`（只跑实际存在的文件）
3. `npm run typecheck`

## 禁止验证
不运行 build、e2e、真实 `claude`。全量测试由负责人复审时跑。

## 已知基线失败
- `channel-probe-bounded-fixture`、`channel-probe` 在高负载下可能失败（TASK-058）。

## 单次执行预算
- budget_mode: `prompt_soft`
- soft_timebox_minutes: `60`
- soft_call_limit: `60`
- runner_limit_reference: `none`
- max_correction_rounds: `1`
- on_budget_stop: `return partial + checkpoint; do not claim completed or blocked`

## 停止条件
- 需要改白名单外的文件：先把白名单内能做的做完，再报告缺口。
- Claude 续接需要和 Kimi 不同的提示词机制、必须改 `runner.ts` 或 `run-package.ts`：停下，写清原因。

## 精简 Implementation Report（固定格式）
- outcome: `completed | partial | blocked`
- handoff: `none | checkpoint`
- stop_reason: 记录停止原因
- workspace_branch: 记录工作区与分支
- changed_files: 列出改动文件
- completed_scope: 按验收切片 1～4 逐条说明；写明 Kimi 续接时提示词是怎么换的
- remaining_gaps: 记录剩余缺口
- anchors_touched: 列出代码锚点
- verification: `latest_code_covered`
  逐条记录命令、PASS/FAIL/NOT_RUN 与最新代码是否已覆盖。
- active_findings: 记录发现项状态
- scope_or_baseline_notes: 记录范围或基线变化
