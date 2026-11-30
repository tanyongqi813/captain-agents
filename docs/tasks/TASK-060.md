# TASK-060 — Claude Code 选手真机探针

- handoff_contract: `1`
- status: `PASSED_WITH_NOTES`
- priority: `P1`
- difficulty: `High`
- dependencies: `none`
- current_attempt: `none`

## 业务结果
弄清 Claude Code 命令行在派活工作台的隔离里怎样安全地跑：用哪些启动参数、哪套隔离模板、读写哪些状态目录、登录凭据在哪、额度能不能查。每条结论都有真机实测证据，供 TASK-061 照着实现。

## 非目标
不改 `roster.ts`、`workers.ts`、`sandbox/` 的生产内容；不接入派活。

## 架构设计
照 `docs/research/codex-permissions-2026-09-29.md`、`global-config-writes-2026-09-30.md`、`keychain-2026-10-02.md`、`worker-env-2026-10-02.md` 的做法，在本机 macOS 上对 `claude -p`（本机 2.1.332，`~/.local/bin/claude`）逐项实测，结果写进 `docs/research/claude-code-worker-2026-11-30.md`，探针脚本放 `scripts/probe/claude-worker.mjs`。

必须查清：
1. 非交互运行的参数：`-p`、输出格式（要拿到最终报告和会话号）、模型和推理强度怎么指定、怎么续接会话（`--resume`）。
2. 权限：怎样让它在副本里可以改文件、跑命令，又不弹确认（`--permission-mode`、`--allowedTools` 等），以及这些参数会不会放宽到副本以外。
3. 全局配置：怎样让它不加载主人 `~/.claude` 下的 CLAUDE.md、rules（尤其是 `rules/xagents.md`）、skills、hooks、settings（比如 `--setting-sources`、单独的配置目录环境变量），并实测确认。
4. 登录：凭据存在哪里（钥匙串还是文件），隔离里怎样只给这一个进程用，参考 Cursor 的做法。
5. 隔离：基于 `@anthropic-ai/sandbox-runtime` 写一份 `sandbox/claude.json` 草案，实测只能写副本和本活临时目录、写不进 `/tmp` 和 `~/.claude`、读不到 `~/.ssh` 等密钥、联网关时只通 Anthropic 接口。
6. 额度：订阅用户的用量能不能查、从哪里查；查不到就写明“查不到”。

## 兼容要求
不动主人现有的 `~/.claude` 配置；探针只用临时目录和临时仓库。

## 验收标准
1. 研究文档里每条结论都标明“实测 / 文档 / 未查清”，并附命令和输出摘要。
2. 探针脚本可以重跑，所有检查通过或明确失败。
3. 给出 TASK-061 要用的最终启动参数和 `sandbox/claude.json` 草案。

## 依赖与排序
可以和 TASK-053 并行（只写新文件）。要在隔离外的真实 macOS 上跑，Codex 在自己的隔离里跑不了；由负责人（Claude Code）在主人电脑上执行，或交给主人验收。

## 主要接口
- `docs/research/claude-code-worker-2026-11-30.md`（新）
- `scripts/probe/claude-worker.mjs`（新）
- 隔离模板草案写在研究文档第 1 节（`test/workers.test.ts` 会核对 `sandbox/` 目录的内容，所以正式文件由 TASK-061 放进去）

## 长期约束
探针中不打印、不保存任何凭据内容。

## 微批边界
- expected_primary_files: `3`
- exception_reason: `none`

## 完成情况（2026-11-30）

负责人（Claude Code）在主人的 Mac 上、隔离外完成。探针 13/13 通过，结论见 [研究文档](../research/claude-code-worker-2026-11-30.md)。
