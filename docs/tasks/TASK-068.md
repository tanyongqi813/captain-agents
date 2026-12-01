# TASK-068 — Codex 额度显示读到旧数据

- handoff_contract: `1`
- status: `DRAFT`
- priority: `P2`
- difficulty: `Medium`
- dependencies: `none`
- current_attempt: `none`

## 业务结果
`xagents quota` 和桌面看板显示的 Codex 额度反映最新情况；重置时间已经过去的窗口，不再拿旧的百分比拦派活或误导主人。

## 非目标
不改其他厂家的额度查询；不改停派线规则本身。

## 架构设计
现象（2026-12-01 00:13 实测）：Codex 5 小时额度在 00:06 已经重置，`xagents quota` 仍显示“5 小时额度 32%，10-22 16:12 重置；周额度 69%，10-27 16:39 重置（数据时间 11-30 23:42）”，重置时间是一个多月前，百分比和当时真实情况也对不上（当时实际已经用完）。
`src/core/quota.ts::queryCodexQuota` 从 `~/.codex/sessions` 里找会话文件，用 `parseCodexQuota` 读最后的 `rate_limits`，`at` 取文件修改时间。可能的原因（先查证再改）：按修改时间挑文件，挑中的文件最后一条 `rate_limits` 是很久以前的；或者 ChatGPT 桌面应用自带的 Codex 写会话的位置或格式不同。
修法方向：按 `rate_limits` 所在事件的时间（而不是文件修改时间）取最新的一条；窗口的重置时间已经过去时，把这一项当作“已过重置时间、用量未知”，不按旧百分比拦派活，显示上说明。

## 兼容要求
查不到时仍按“查不到只报不拦”；测试不读主人真实的 `~/.codex`，用夹具。

## 验收标准
1. 夹具里有多个会话文件、修改时间和事件时间顺序不一致时，取事件时间最新的 `rate_limits`。
2. 重置时间已过的窗口不再用旧百分比拦派活，显示“已过重置时间”。
3. `npm run typecheck`、`npm test` 通过。

## 依赖与排序
P2，不急；工作台正式启用前修好。

## 主要接口
- `src/core/quota.ts`（`queryCodexQuota`、`parseCodexQuota`、`keepPrevious`）
- `test/quota.test.ts` 或新的 Codex 额度测试

## 长期约束
只读会话文件里的额度字段，不读、不打印会话内容。

## 微批边界
- expected_primary_files: `2`
- exception_reason: `none`
