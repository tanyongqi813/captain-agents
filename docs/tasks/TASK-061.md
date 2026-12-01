# TASK-061 — Claude Code 选手接入

- handoff_contract: `1`
- status: `PASSED_WITH_NOTES`
- priority: `P1`
- difficulty: `High`
- dependencies: `TASK-060[PASSED|PASSED_WITH_NOTES], TASK-053[PASSED|PASSED_WITH_NOTES]`
- current_attempt: `none`

## 业务结果
主人可以在设置里打开 Claude Code 选手（例如 Claude Opus 5.5、Claude Sonnet 5.5），把活派给它；它在隔离里干活，规矩和 Codex、Grok 一样。

## 非目标
不做自动负责人（那是 TASK-062）；不开放 Windows；不开最高推理档。

## 架构设计
按 TASK-060 的探针结果（[研究文档](../research/claude-code-worker-2026-11-30.md)，探针 `scripts/probe/claude-worker.mjs`）：
- `roster.ts`：新增 `claude` 通道和选手。这是唯一的名单表；强度只开中档、高档、超高档。
- `workers.ts`：启动参数、读报告和会话号、续接。
- `sandbox/claude.json`：隔离模板。
- `selfcheck.ts`：自检项，`platformIsolations` 只在 macOS 开放 claude。
- `connect.ts` / `intro.ts`：确认选手进程读不到 `~/.claude/rules/xagents.md`。
- 登录（主人 2026-11-30 定：方案 B，平台不读主人的 `~/.claude` 配置）：新增 `xagents login claude`，先选登录方式，再粘贴（屏幕上不显示），存在工作台自己的目录，权限 0600；看管进程在隔离外取出，只放进这次进程的环境，不写进任务记录（研究文档第 4 节）。
  - 中转站：接口地址和令牌 → `ANTHROPIC_BASE_URL`、`ANTHROPIC_AUTH_TOKEN`；隔离只放行该主机。
  - 官方订阅（Pro / Max 套餐）：订阅登录默认存在钥匙串里，隔离禁读钥匙串，所以由主人运行 `claude setup-token` 生成长期令牌再粘贴 → `CLAUDE_CODE_OAUTH_TOKEN`；隔离只放行 `api.anthropic.com`。
    - 选手和主人自己的 Claude Code（包括指挥会话）共用同一份 5 小时额度和每周额度。启用订阅方式前必须做到：能查到订阅用量（实测查询方式，接进 `quota.ts`，显示方式和 Codex 一致），主人设的停派线对 Claude 选手生效，用来给指挥留余量。查不到用量时，订阅方式缺省不开放，主人在设置里明确确认后才开。
    - 订阅模式下 `total_cost_usd` 只是折算价，记进完成成本账本时标明“订阅折算”，不算实际扣费。
    - 可用模型以套餐为准，名单只列实际能用的。
  - 官方 API key → `ANTHROPIC_API_KEY`；隔离只放行 `api.anthropic.com`。
  - 重新登记就整体替换，旧凭据删除；切换登录方式不需要改代码。官方两种方式还没有实测，第一次启用前先用 `scripts/probe/claude-worker.mjs` 补测，并把结果补进研究文档。
- `sandbox/claude.json` 放入后同步 `test/workers.test.ts` 对 `sandbox/` 目录内容的断言。
- 额度：查得到就接 `quota.ts`，查不到就照“查不到只报不拦”的规矩处理。
- 界面：设置页的选手列表由名单派生，图标在安装时从本机导出，不进仓库。

## 兼容要求
其他选手行为不变；旧设置里没有 claude 的，缺省关闭。

## 验收标准
1. 替身 `claude` 命令下：派发、收报告、读会话号、续接、停止都走通；启动参数和 TASK-060 结论逐条一致（测试固定参数）。
2. 自检在 macOS 上通过才能派；在 Windows 上派 claude 直接拒绝并写明原因。
3. 主人策略禁用时拒绝，`--force` 也跳不过。
4. 三种登录方式各自只注入对应的变量、只放行对应的主机（替身测试）；没登记就拒绝派活，并提示运行 `xagents login claude`。订阅方式下，用量达到停派线就拒绝派 Claude 选手；查不到用量且主人没有确认时，不允许启用订阅方式。
5. `npm run typecheck`、`npm test`、`npm run test:ui` 通过。真实派一件小活放进发布清单，由主人验收。

## 依赖与排序
TASK-060 之后。

## 主要接口
- `src/core/roster.ts`、`src/core/workers.ts`、`src/core/sandbox.ts`、`src/core/selfcheck.ts`、`sandbox/claude.json`

## 长期约束
AGENTS.md 的安全底线全部适用；启动参数和隔离模板改动必须附新的探针结果。

## 微批边界
- expected_primary_files: `15–17`
- exception_reason: `新增一个选手通道需要名单、启动参数、隔离模板、凭据、自检、派活检查和续接拒绝一起接线，否则会出现能选却派不出、掉进 Cursor 默认分支或绕过自检的半成品。`

分两轮：attempt-01 做通道核心（名单、启动参数、隔离模板、平台凭据读取、自检、派活和续接的显式处理，订阅方式先拒绝）；attempt-02 做 `xagents login claude`、续接和订阅用量。

## 收口（2026-12-01，ADR-005）

选手通道核心（名单、启动参数、隔离模板、平台凭据读取、自检、派活检查、各处显式处理）已经完成，全量测试全绿。登录命令、续接和设置页名单修正（F-07）拆到 TASK-067；订阅方式和进小队暂不开放。
