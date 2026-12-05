# TASK-066 — 按胶囊派活可以选派活起点

- handoff_contract: `1`
- status: `PASSED`
- priority: `P2`
- difficulty: `Medium`
- dependencies: `none`
- current_attempt: `none`

## 业务结果
按分支开发的项目，也能用 `xagents plan dispatch` 和桌面派发按钮，按执行胶囊派活；选手拿到的是所选分支的最新代码，而不是固定的 `main`。

## 非目标
不改规划快照和胶囊校验的规则；不允许派活起点包含未提交的改动。

## 架构设计
`src/core/plan-dispatch.ts::planDispatch` 现在写死用 `main^{commit}` 当起点（约第 86 行）。改成：`PlanDispatchInput` 可以带一个起点（分支名或提交号），缺省仍是 `main`；解析成完整提交号后照原流程做快照和派发。命令行 `xagents plan dispatch` 加 `--base`；桌面派发入口沿用缺省值（界面要不要加选择项另议，按 `docs/ui-spec.md` 先改规范）。

## 兼容要求
不带起点时行为和现在完全一样。

## 验收标准
1. 带 `--base <分支>` 时，选手副本从该分支的最新提交建出，胶囊和源码锚点按这个起点校验。
2. 起点不存在、不是提交时拒绝，零派发。
3. 不带起点时仍用 `main`，现有测试不变。
4. `npm run typecheck`、`npm test` 通过。

## 依赖与排序
P2。2026-11-30 发现：本项目在 `codex/custom-requirements` 分支开发，`main` 落后 43 个提交，按胶囊派活会拿到旧代码。工作台落地、开始用 xagents 派活之前要完成。

2026-12-04 收口。命令行通过 `--base` 指定分支或提交，省略时 CLI 和桌面仍用 `main`。类型、核心、界面、构建、本机窗口冒烟均通过。[复审记录](../reviews/TASK-066/attempt-01.md)

## 主要接口
- `src/core/plan-dispatch.ts`
- `src/cli/cli.ts`
- `test/plan-dispatch.test.ts`、`test/plan-cli.test.ts`

## 长期约束
规则只写在核心，命令行只转发参数。

## 微批边界
- expected_primary_files: `3`
- exception_reason: `none`
