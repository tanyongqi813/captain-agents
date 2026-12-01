# TASK-059 — 命令行按执行胶囊派活

- handoff_contract: `1`
- status: `PASSED_WITH_NOTES`
- priority: `P1`
- difficulty: `Medium`
- dependencies: `TASK-053[PASSED|PASSED_WITH_NOTES]`
- current_attempt: `none`

## 业务结果
在终端里指挥的负责人（Claude Code、Codex 或别的 AI）能用一条命令，按项目规划里当前 `READY` 的执行胶囊派活，校验和桌面应用的“派发”按钮完全一样。

## 非目标
不新增派发规则，不绕过任务状态、依赖、起点、白名单、额度或主人策略。

## 架构设计
`xagents plan dispatch <项目> <任务号> --who 选手:强度[:fast] [--who …] [--ro] [--extra "补充说明"]` 直接调用 `src/core/plan-dispatch.ts::planDispatch`，参数和 `PlanDispatchInput` 一一对应（和桌面派发相同）。核心不支持 `--force`，命令行也不加。输出任务号和批号，之后照常用 `xagents wait/collect`。指挥手册（`xagents guide` 的源文件）和 `help()` 同步加一行。

## 兼容要求
桌面应用的派发路径不变；`xagents run` 不变。

## 验收标准
1. 对 `READY` 任务派出，题目正文就是当前胶囊（和桌面派发同样的规则层加胶囊全文）。
2. 非 `READY`、依赖没满足、胶囊不存在或指纹不符、选手被主人禁用时，拒绝并给出中文原因，零派发。
3. 参数错误时打印用法，退出码非零。
4. `npm run typecheck`、`npm test` 通过。

## 依赖与排序
TASK-053 之后，优先做（主人要从 Claude Code 指挥）。

## 主要接口
- `src/cli/cli.ts`
- `src/core/plan-dispatch.ts`（只读复用）
- 指挥手册源文件（`xagents guide` 的输出来源）
- `test/plan-dispatch.test.ts` 或新的命令行测试

## 长期约束
规则只写在核心，命令行只做参数解析和转发。

## 微批边界
- expected_primary_files: `3`
- exception_reason: `none`
