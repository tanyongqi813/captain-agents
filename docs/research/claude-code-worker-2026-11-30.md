# Claude Code 当选手：真机实测（2026-11-30）

TASK-060 的研究记录，给 TASK-061（Claude Code 选手接入）照着实现。

环境：macOS 15.7.3，Claude Code 2.1.332（`~/.local/bin/claude`，指向 `~/.local/share/claude/versions/2.1.332`），srt（`@anthropic-ai/sandbox-runtime`）0.0.77。主人的 Claude Code 通过第三方中转站登录（见第 4 节）。

可以重跑的探针：`node scripts/probe/claude-worker.mjs`，13 项检查，2026-11-30 13/13 通过。每项检查是一次很小的真实模型调用（缺省 haiku，整轮约 $0.01）。

标注：**实测**是本次在这台机器上跑出来的；**帮助**是来自 `claude --help` 的原文；**未查清**是还没验证的。

## 1. 结论：推荐的启动方式

```
srt -s <隔离设置> claude -p <题目>
  --output-format json
  --model <模型> --effort <medium|high|xhigh>
  --permission-mode acceptEdits
  --allowedTools "Bash Edit Write Read"
  --permission-prompts none
  [--resume <会话号>]
```

环境变量：

| 变量 | 值 | 作用 |
|---|---|---|
| `CLAUDE_CONFIG_DIR` | 每件活自己的状态目录（类似 `cursorStateDir`） | 不读主人 `~/.claude` 的规矩、技能、钩子、设置；会话也存在这里，续接要用同一个目录 |
| `TMPDIR`、`CLAUDE_CODE_TMPDIR` | 这件活自己的临时目录 | 不设 `CLAUDE_CODE_TMPDIR` 时，命令工具固定往 `/tmp/claude-<uid>` 写，被隔离挡住，所有命令都跑不了 |
| `CLAUDE_CODE_SUBPROCESS_ENV_SCRUB` | `1` | 选手执行的命令里看不到登录令牌 |
| `CLAUDE_CODE_DISABLE_NONESSENTIAL_TRAFFIC` | `1` | 不发遥测之类的非必要请求，隔离只需要放行接口主机 |
| 登录 | 只给这一个进程（第 4 节） | |

隔离设置草案（`__WT__` 等占位符和现有 `sandbox/*.json` 的写法相同；TASK-061 把它放进 `sandbox/claude.json`，同时更新 `test/workers.test.ts` 第 91 行对 `sandbox/` 目录内容的断言）：

```json
{"filesystem":{"denyRead":["~/.ssh","~/.npmrc","~/.codex","~/.cursor/cli-config.json","~/.kimi-code","~/.aws","~/.claude","~/.claude.json","~/.config/gh","~/Library/Keychains","/Library/Keychains"],
 "allowWrite":["__WT__","__CLAUDE_STATE__","__TMP__"],"denyWrite":[]},
 "network":{"allowedDomains":["api.anthropic.com","__CLAUDE_ENDPOINT_HOST__"],"deniedDomains":[]}}
```

`__CLAUDE_ENDPOINT_HOST__` 是主人登记的中转站主机名；没有中转站时去掉这一项。`sandbox.ts` 现有的 `HOME_DENY`、`deepseekHome`、项目禁读名单照常追加。

## 2. 不读主人的全局配置（实测）

- `CLAUDE_CONFIG_DIR` 指向放了一条“金丝雀规矩”的目录：模型能答出暗号。指向空目录：答不出。
- 不设 `CLAUDE_CONFIG_DIR` 时，问“你的规矩里有没有提到派活工作台或 xagents”，答 YES（读到了 `~/.claude/rules/xagents.md`）；设成空目录后答 NO。
- 隔离另外禁读 `~/.claude` 和 `~/.claude.json`，在沙箱层直接验证过：写不进 `~/.claude`，读不到 `~/.claude/settings.json`（不经过 Claude 自己的权限规则，直接在 srt 里用 `sh` 测）。两层都挡住。
- 其他可选参数（**帮助**，没有采用）：`--bare` 会跳过钩子、CLAUDE.md、钥匙串，但登录只认 `ANTHROPIC_API_KEY`，不支持订阅登录；`--safe-mode` 关掉全部自定义内容；`--setting-sources` 只选设置来源。`CLAUDE_CONFIG_DIR` 加隔离禁读已经覆盖了这些需求，所以没用它们。

## 3. 权限与隔离（实测）

- `--permission-mode acceptEdits --allowedTools "Bash Edit Write Read" --permission-prompts none`：能改副本里的文件，能跑命令；需要人工确认的操作会被自动拒绝，不会卡住等人。
- 写入 `~/.claude` 这类路径时，Claude 自己的保护规则也会先拦一道（会出现在 `permission_denials` 里）。这只是附加保护，边界靠的是 srt。
- 设了 `CLAUDE_CODE_SUBPROCESS_ENV_SCRUB=1` 但没有显式给 `--allowedTools` 时，权限模式会被强制改回 default，命令全部被拒（提示原文：“Permission mode forced to default — CLAUDE_CODE_SUBPROCESS_ENV_SCRUB is set … Declare allowedTools explicitly”）。所以 `--allowedTools` 必须显式给。
- 没有采用 `--dangerously-skip-permissions`。
- 隔离内实测结果：
  - 写不进副本以外的目录（`/tmp` 下另建的目录）。
  - 读不到 `~/.ssh`、`~/.claude.json`、`~/.claude/settings.json`。
  - 连不上 `example.com`（curl 退出码 56）。
  - 命令里 `env` 看不到 `ANTHROPIC_AUTH_TOKEN`（没设清理开关时能看到，设了以后看不到）。
- 这台 Mac 上即使在隔离外，`ps eww`、`ps -E` 也看不到别的进程的环境变量，所以选手无法从 Claude 主进程的环境里把令牌读出来（**实测**）。

## 4. 登录（实测 + 设计建议）

- 主人这台机器：`claude auth status` 显示 `authMethod: oauth_token`。凭据不在钥匙串里（`security find-generic-password -s "Claude Code-credentials"` 返回 44，表示找不到），也没有 `~/.claude/.credentials.json`；而是写在 `~/.claude/settings.json` 的 `env` 里：`ANTHROPIC_BASE_URL` 指向中转站 `code.heihuzi.ai`，令牌放在 `ANTHROPIC_AUTH_TOKEN`。本次没有读取或打印令牌内容。
- 把这两个变量交给选手进程即可登录（实测，经过中转站调用 haiku 和 sonnet 都成功）。
- **建议**：照 DeepSeek 的做法（`xagents login deepseek`），新增 `xagents login claude`，由主人粘贴接口地址和令牌，存在派活工作台自己的目录里，不去读主人的 `~/.claude/settings.json`（AGENTS.md：不让选手读登录文件，平台也尽量不碰别家的配置）。只用官方订阅的主人，可以用 `claude setup-token` 生成长期令牌，粘贴到同一个入口，变量名用 `CLAUDE_CODE_OAUTH_TOKEN`（**未查清**：本机没有订阅登录，没实测）。
- 看管进程在隔离外读出令牌，只放进这次 Claude 进程的环境，不写进任务记录，做法和 Cursor 的 `cursorToken` 相同。

## 5. 报告、会话号、续接、模型和强度（实测）

- `--output-format json` 的结果里有 `result`（最终回答）、`session_id`、`is_error`、`permission_denials`、`total_cost_usd`、`usage`、`modelUsage`（实际模型名，例如 `claude-haiku-5-5`、`claude-sonnet-5-5`）。
- `--resume <session_id>` 配合同一个 `CLAUDE_CONFIG_DIR`，能接上原来的上下文，会话号不变。
- `--model sonnet --effort high` 可用；`--effort` 的可选值是 low、medium、high、xhigh、max（**帮助**），按 `roster.ts` 底线只开 medium、high、xhigh。
- 不带 stdin 时会等 3 秒并打印一条警告，启动时把 stdin 接到空输入即可。
- `--max-budget-usd` 可以给单次调用设美元上限（**帮助**，只对 API 计费有意义，没实测）。

## 6. 额度

- **未查清**：主人走的是中转站，没有官方的用量接口可查。按现有规矩，“查不到只报查不到，不拦派活”。`total_cost_usd` 可以记进完成成本账本（TASK-017）。

## 7. 没覆盖的

- Windows：按 `selfcheck.ts::platformIsolations`，Claude Code 选手只在 macOS 开放，没在 Windows 上测。
- 官方订阅登录（`CLAUDE_CODE_OAUTH_TOKEN`）、Bedrock 和 Vertex 等第三方云：本机没有，没测。
- 隔离里的 `git` 操作、`npm install` 这类需要外网的准备命令：这些按现有设计由平台在隔离外跑 setup，不在选手进程里跑。
