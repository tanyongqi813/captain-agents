# TASK-067 — Claude Code 选手登录、续接与设置页名单修正

- handoff_contract: `1`
- status: `PASSED_WITH_NOTES`
- priority: `P1`
- difficulty: `Medium`
- dependencies: `TASK-061[PASSED|PASSED_WITH_NOTES]`
- current_attempt: `none`

## 业务结果
主人用一条命令登记 Claude Code 的登录，就能在设置里打开 Claude 选手并派活；派出去的活可以续接；桌面应用保存模型选择后，设置页里仍然看得到 Claude。

## 非目标
不开放订阅方式（仍然拒绝，等能查订阅用量再做）；不让 Claude 进小队；不做自动负责人（TASK-062）。

## 架构设计
- `xagents login claude`：先选方式（中转站 / 官方 API key；选订阅时提示“订阅方式要先能查到用量才开放”并退出），中转站再填接口地址，然后粘贴令牌（屏幕上不显示，复用 `login deepseek` 的 `readSecret`）。由 `src/core/claude-credentials.ts` 新增的写入函数先写临时文件再改名，整体替换旧凭据，目录 0700、文件 0600；写之前用现有的 `checked` 规则校验，不合格就不保存。
- 续接：照 Kimi 的做法（提示词跟在参数里），用同一个状态目录 `claudeStateDir(job)` 加 `--resume <会话号>`，提示词换成本轮续接的内容。去掉 `workers.ts::resumeCommand`、`wake.ts::wakeGate` 里对 Claude 的拒绝。
- 名单修正（TASK-061 F-07）：`src/core/settings.ts::keepModels` 去掉两处把 `closedClaude` 并进重新加载名单的写法，“至少保留一位”的计数条件保持不变。

## 兼容要求
其他选手的登录、续接、名单行为不变；凭据文件格式和 TASK-061 一致。

## 验收标准
1. `xagents login claude` 的中转站和 API key 两种方式都能写出合格的凭据文件（权限、格式正确，整体替换）；选订阅或输入不合格时不保存。
2. Claude 活续接：替身下第二轮用的是同一状态目录和原会话号，提示词是续接内容；会话号缺失时拒绝。
3. 保存模型选择后，运行中的名单和设置页仍包含关闭的 Claude；“至少保留一位”的保护仍然有效（`test/models-discovery.test.ts` 不改且通过）。
4. `npm run typecheck`、`npm test`、`npm run test:ui` 通过。

## 依赖与排序
TASK-061 之后。TASK-062 依赖本任务。

## 主要接口
- `src/cli/cli.ts`、`src/core/claude-credentials.ts`、`src/core/workers.ts`、`src/core/wake.ts`、`src/core/settings.ts`、`guide/commander.md`
- `test/claude-worker.test.ts`

## 长期约束
令牌不进任务记录、日志和屏幕；平台不读主人的 `~/.claude`。

## 微批边界
- expected_primary_files: `5–7`
- exception_reason: `登录、续接、名单修正共用同一份凭据和状态目录约定，测试集中在同一文件；拆开会出现能登录却不能续接、或设置页看不到的半成品。`
