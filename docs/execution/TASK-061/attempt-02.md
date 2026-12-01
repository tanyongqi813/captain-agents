# Execution Capsule — TASK-061 / attempt-02

- handoff_contract: `1`
- capsule_schema: `2`
- dispatch_state: `CLOSED`
- planning_source: `docs/tasks/TASK-061.md`
- task_id: `TASK-061`
- attempt: `02`
- revision_reason: `checkpoint_resume`
- priority: `P1`
- difficulty: `High`
- required_planning_lookup: `none`

## 本轮唯一目标
上一轮（attempt-01）执行者在动手前查出白名单不够，零改动停下。本轮目标不变，白名单按它的清单扩大：
接通 Claude Code 选手通道的核心：名单、启动参数、隔离模板、自检、平台凭据读取，以及派活和续接时对 Claude 的显式处理。用替身证明能派、能收报告、能拿会话号；不做登录命令和订阅用量（下一轮）。

## 本轮验收切片
1. **名单**（`src/core/roster.ts`，唯一一张表）：新增厂商/隔离 `claude`，通道模板 `channelTemplates.claude`（名字“Claude Code”，图标 `claude`，没有快速版）。新增两位选手：`claude-opus`（模型 `claude-opus-5-5`，显示“Claude Code · Opus”）和 `claude-sonnet`（模型 `claude-sonnet-5-5`，显示“Claude Code · Sonnet”），强度只开 medium、high、xhigh（遵守 `floor`）。主人设置里缺省**关闭**（旧设置里没有这两位的，按关闭处理）。
2. **启动参数**（`src/core/workers.ts::command`）：新增 claude 分支，和 Grok、Kimi 一样跑在 srt 里：
   `srt --settings <sandbox.json> claude -p <题目> --output-format json --model <模型> --effort <强度> --permission-mode acceptEdits --allowedTools "Bash Edit Write Read" --permission-prompts none`（只读活不给 Edit、Write）。
   环境变量：`CLAUDE_CONFIG_DIR`=每件活自己的状态目录（新增 `claudeStateDir(job)`，写法照 `kimiStateDir`）；`TMPDIR` 和 `CLAUDE_CODE_TMPDIR`=任务临时目录；`CLAUDE_CODE_SUBPROCESS_ENV_SCRUB=1`；`CLAUDE_CODE_DISABLE_NONESSENTIAL_TRAFFIC=1`；stdin 接空输入。登录变量见第 4 条，只放进这一个进程。程序路径 `claudePath()`：`XAGENTS_CLAUDE` 可覆盖，缺省 `~/.local/bin/claude`。
   结果解析：从 JSON 里取 `result` 作为报告、`session_id` 作为会话号、`is_error` 判失败；`total_cost_usd`、`usage` 按现有用量字段记录（订阅折算的标注留到下一轮）。
3. **隔离模板**：新建 `sandbox/claude.json`，内容照研究文档第 1 节的草案（`__WT__`、`__CLAUDE_STATE__`、`__TMP__`，禁读 `~/.claude`、`~/.claude.json` 等）。`src/core/sandbox.ts::sandbox` 按隔离类型选模板时，Claude 必须用 `claude.json`；替换 `__CLAUDE_STATE__`；网络放行名单里的 `__CLAUDE_ENDPOINT_HOST__` 换成凭据里接口地址的主机名，没有接口地址（官方）时只留 `api.anthropic.com`。同步更新 `test/workers.test.ts` 第 91 行对 `sandbox/` 目录内容的断言。
4. **平台凭据**（新建 `src/core/claude-credentials.ts`）：平台自己的凭据文件 `~/.xagents/claude/credentials.json`（路径照 `deepseekHome` 的写法放在 `paths().home` 下，权限 0600，目录 0700），格式 `{ "schema": 1, "mode": "relay" | "api_key" | "subscription", "baseUrl"?: string, "token": string }`。看管进程在隔离外读取并转成环境变量：
   - `relay` → `ANTHROPIC_BASE_URL`、`ANTHROPIC_AUTH_TOKEN`；
   - `api_key` → `ANTHROPIC_API_KEY`；
   - `subscription` → 本轮一律拒绝派活，提示“订阅方式要先能查到用量才开放”（见 Task Spec）。
   没有凭据文件，或文件不安全（符号链接、权限过宽、格式不对）时，派 Claude 活前拒绝，提示“请先运行 xagents login claude”（命令下一轮做）。令牌不写进任务记录和日志，做法照 Cursor 的 `login`（`src/core/job.ts` 第 13 行注释）。
5. **其他隔离都读不到这份凭据**：把 `~/.xagents/claude` 加进所有隔离的禁读名单（照 `deepseekHome()` 在 `sandbox.ts` 和 Codex 权限表里的加法）。
6. **自检**（`src/core/selfcheck.ts`）：`expectedProbes` 支持 `claude`：它自己的状态目录可写，别家的登录、`~/.claude`、平台的 Claude 凭据目录都读不到；其他隔离也新增“读不到 Claude 凭据目录”的探针。`cacheVersion` 升到 10 并写注释。没装 Claude（`claudePath()` 不存在）时照 `ignoreGrok` 的做法，不让 Claude 拖垮其他隔离的自检。派活时 `ensureSelfcheck(used)` 只查用到的隔离，保持不变。
7. **不许掉进默认分支**：全仓有不少按隔离或厂商写的 if 链，最后的 `else` 默认当成 Cursor（例如 `sandbox.ts` 选模板、`workers.ts::command`、`dispatch.ts` 的登录检查、`wake.ts` 续接）。逐个检查，Claude 必须被显式处理，绝不能当成 Cursor。续接（`wake.ts` / `workers.ts::resumeCommand`）本轮先对 Claude **明确拒绝**，提示“Claude Code 选手暂不支持续接”，下一轮再接。
8. **Windows**：`platformIsolations` 不变（Windows 只开 codex），派 Claude 活在 Windows 上拒绝，并写明原因。

## 已确认事实（禁止重新推导）
- 上一轮执行者已经查清、负责人已核实，本轮直接照做：
  - `src/core/policy.ts` 第 10 行 `defaults` 对设置里没写到的选手缺省开启 → Claude 两位选手缺省改成关闭，其他选手不变。
  - 凭据注入照 Cursor 的做法：`src/core/job.ts` 的 `Command.login` 增加 `'claude'`；`src/core/runner.ts` 在环境变量过滤**之后**（第 214～221 行 Cursor 那段旁边）调用 `claude-credentials.ts` 读取凭据，只放进本次进程环境，不进 `job.json`。
  - `src/core/activity.ts::StreamParser` 的 `row`/`result` 末尾分支按 Cursor 解析 → Claude 显式解析（`--output-format json` 只在结束时输出一个 JSON：取 `result`、`session_id`、`is_error`、`usage`）。
  - `src/core/listed.ts::found` 非 Codex/Kimi/Grok 一律找 `cursor-agent` → Claude 用 `claudePath()`。
  - `src/core/models.ts::queryModels`、`normalizeModels` 末尾分支按 Cursor → Claude 不查模型目录，用名单里写死的两个模型，明确处理。
  - `src/core/wake.ts::sessionFromOutput` 显式从 Claude 输出取会话号；`workers.ts::resumeCommand` 对 Claude 明确拒绝，提示“Claude Code 选手暂不支持续接”。
  - `src/core/quota.ts`：Claude 一律“查不到”，不拦派活。
- 研究文档 `docs/research/claude-code-worker-2026-11-30.md` 的启动参数、环境变量、隔离草案都经过真机实测（探针 13/13）。偏离它就要说明理由。
- 不设 `CLAUDE_CODE_TMPDIR` 时，命令工具会去写 `/tmp/claude-<uid>`，在隔离里所有命令都会失败。
- 设了 `CLAUDE_CODE_SUBPROCESS_ENV_SCRUB=1` 时必须显式给 `--allowedTools`，否则权限模式会被强制改回 default，命令全部被拒。
- `ensureSelfcheck(used)` 派活时只检查用到的隔离；`evaluate` 缺省检查 `platformIsolations()` 里的全部隔离。
- 主人决定（2026-11-30）：登录用平台自己的凭据存储，不读主人的 `~/.claude` 配置。

## Active findings
- none

## 源码锚点（最多 5 个）
1. `src/core/roster.ts` — `Isolation`、`Vendor`、`channelTemplates`、选手表、`floor`。
2. `src/core/workers.ts` — `command`（第 159 行起，Kimi 和 Cursor 分支是参照）、`parseResult`、`resumeCommand`、`kimiPath`。
3. `src/core/sandbox.ts` — `sandbox`（第 182 行起）、`kimiStateDir`、`deepseekHome`、`codexPermissions`。
4. `src/core/selfcheck.ts` — `expectedProbes`（第 107 行）、`evaluate` 里的 `ignoreGrok`、`cacheVersion`。
5. `src/core/dispatch.ts` — 第 190～245 行的派活前检查（`ensurePlatform`、`ensureSelfcheck`、各家登录检查）。

## 修改白名单
- `src/core/roster.ts`
- `src/core/policy.ts`
- `src/core/workers.ts`
- `src/core/sandbox.ts`
- `sandbox/claude.json`
- `src/core/claude-credentials.ts`
- `src/core/selfcheck.ts`
- `src/core/dispatch.ts`
- `src/core/job.ts`
- `src/core/runner.ts`
- `src/core/activity.ts`
- `src/core/listed.ts`
- `src/core/models.ts`
- `src/core/wake.ts`
- `src/core/quota.ts`
- `test/workers.test.ts`
- `test/claude-worker.test.ts`
- max_modified_files: `17`

## 明确非目标
- 不做 `xagents login claude` 命令、不做订阅用量查询和停派线、不做 Claude 续接（下一轮）。
- 不做自动负责人（TASK-062）；不改界面（设置页的选手列表由名单派生，有现成测试固定界面的，报告里说明）。
- 不放宽任何现有隔离、自检、主人策略和强度底线；不开放 Windows。
- 不读、不打印主人的 `~/.claude` 和任何真实凭据；不启动真实 `claude`，不联网。
- 不提交、不 push、不用 `git stash`。

## 定向验证（最多 5 条）
1. `XAGENTS_HOME=$(mktemp -d) node --test --test-timeout=180000 test/claude-worker.test.ts test/workers.test.ts`
2. `XAGENTS_HOME=$(mktemp -d) node --test --test-timeout=180000 test/selfcheck*.test.ts test/dispatch*.test.ts test/wake*.test.ts test/roster*.test.ts test/listed.test.ts test/architecture.test.ts`（只跑实际存在的文件；隔离里 `ps` 报 EPERM 的单独列出）
3. `npm run typecheck`
4. `npx vitest run test/ui`（确认设置页没被新选手打乱）

新测试 `test/claude-worker.test.ts` 至少覆盖：
- 替身 claude 下启动参数和环境变量与研究文档逐条一致；令牌只在进程环境里，不在任务记录里。
- 隔离设置用的是 `claude.json`：禁读、可写、网络放行名单（中转站/官方两种）都正确。
- 没有凭据、凭据不安全、订阅方式时都拒绝派活，并且零启动。
- 主人设置里关着时拒绝，`--force` 也跳不过；Windows 上拒绝。
- 续接 Claude 活时明确拒绝。
- 其他隔离的禁读名单里有 Claude 凭据目录。

## 禁止验证
不运行 build、e2e、真实 `claude`、真实自检（`xagents selfcheck`）。全量 `npm test` 由负责人复审时跑。

## 已知基线失败
- 全量 `npm test` 在高负载下，`test/channel-probe-bounded-fixture.test.ts` 有 2 项可能失败（已转 TASK-058），与本任务无关。
- 隔离环境里 `ps` 可能报 EPERM。

## 单次执行预算
- budget_mode: `prompt_soft`
- soft_timebox_minutes: `120`
- soft_call_limit: `120`
- runner_limit_reference: `none`
- max_correction_rounds: `1`
- on_budget_stop: `return partial + checkpoint; do not claim completed or blocked`

## 停止条件
- 类型检查或“else 默认 Cursor”检查还要求改白名单外的文件：只允许为满足穷举类型做最小改动，最多 2 个文件，报告里逐一列出；超出就停下报告，不要零改动空停，先把白名单内能安全完成的部分做完。
- 发现某处 if 链对 Claude 的处理需要产品决定（例如额度、计价、打分怎么归类）：保持保守（拒绝或“查不到”），写进报告，不自己发明规则。
- 需要放宽任何隔离或自检规则才能通过：停下报告。

## 精简 Implementation Report（固定格式）
- outcome: `completed | partial | blocked`
- handoff: `none | checkpoint`
- stop_reason: 记录停止原因
- workspace_branch: 记录工作区与分支
- changed_files: 列出改动文件（白名单外的穷举类型改动单独列）
- completed_scope: 按验收切片 1～8 逐条写做了什么
- remaining_gaps: 记录剩余缺口
- anchors_touched: 列出代码锚点，以及检查过的每一处“else 默认 Cursor”的位置和处理结果
- verification: `latest_code_covered`
  逐条记录命令、PASS/FAIL/NOT_RUN 与最新代码是否已覆盖。
- active_findings: 记录发现项状态
- scope_or_baseline_notes: 记录范围或基线变化
