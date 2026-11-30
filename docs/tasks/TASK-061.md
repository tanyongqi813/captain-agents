# TASK-061 — Claude Code 选手接入

- handoff_contract: `1`
- status: `DRAFT`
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
- 登录：新增 `xagents login claude`，主人粘贴接口地址和令牌，存在工作台自己的目录；看管进程在隔离外取出，只放进这次进程的环境（研究文档第 4 节）。
- `sandbox/claude.json` 放入后同步 `test/workers.test.ts` 对 `sandbox/` 目录内容的断言。
- 额度：查得到就接 `quota.ts`，查不到就照“查不到只报不拦”的规矩处理。
- 界面：设置页的选手列表由名单派生，图标在安装时从本机导出，不进仓库。

## 兼容要求
其他选手行为不变；旧设置里没有 claude 的，缺省关闭。

## 验收标准
1. 替身 `claude` 命令下：派发、收报告、读会话号、续接、停止都走通；启动参数和 TASK-060 结论逐条一致（测试固定参数）。
2. 自检在 macOS 上通过才能派；在 Windows 上派 claude 直接拒绝并写明原因。
3. 主人策略禁用时拒绝，`--force` 也跳不过。
4. `npm run typecheck`、`npm test`、`npm run test:ui` 通过。真实派一件小活放进发布清单，由主人验收。

## 依赖与排序
TASK-060 之后。

## 主要接口
- `src/core/roster.ts`、`src/core/workers.ts`、`src/core/sandbox.ts`、`src/core/selfcheck.ts`、`sandbox/claude.json`

## 长期约束
AGENTS.md 的安全底线全部适用；启动参数和隔离模板改动必须附新的探针结果。

## 微批边界
- expected_primary_files: `5–6`
- exception_reason: `新增一个选手通道需要名单、启动参数、隔离模板、自检一起接线，否则会出现能选却派不出或绕过自检的半成品。`
