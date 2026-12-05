# TASK-069 — 桌面应用里的无人看守授权页

- handoff_contract: `1`
- status: `PASSED_WITH_NOTES`
- priority: `P1`
- difficulty: `Medium`
- dependencies: `TASK-043[PASSED|PASSED_WITH_NOTES]`
- current_attempt: `none`

## 业务结果
主人在桌面应用里给一个或多个项目开启无人看守：选项目，看清并确认范围（尝试次数、时长、是否允许负责人自动把草稿改成可派发），点一次确认就生效；随时能在同一页看到哪些项目在跑、暂停或撤销。

## 非目标
不在命令行提供新建或放宽授权的入口；不做项目内并行；不改授权记录的核心规则（规则在 TASK-043 和 `src/core/queue-consent.ts`）。

## 架构设计
- 先在 `docs/ui-spec.md` 写授权页的规范（放在哪个页面、表单字段、确认文案、撤销和暂停按钮、状态颜色），再改代码（AGENTS.md：改界面先改规范）。
- 复用已有的桌面通道 `queueConsentRead`、`queueConsentRecord`、`queueConsentRevoke`（`app/main/autopilot-bridge.ts`、`app/preload/index.ts`、`app/shared/ipc.ts`），TASK-043 若给授权记录加了字段，这里同步。桥的参数先检查（AGENTS.md：窗口只能通过白名单函数做事，参数先检查）。
- 只用统一部件（`app/renderer/ui/`）；文案中文大白话，不写猜测，状态用颜色表达。

## 兼容要求
没有授权的项目照旧，不会自动开跑；授权页不显示令牌、路径等敏感信息。

## 验收标准
1. 主人在桌面能为多个项目分别开启授权，确认后生效；不确认不生效。
2. 同一页能看到各项目的授权和运行状态，可以暂停、撤销，撤销后不再自动激活新任务（正在跑的那件按 TASK-043 的规则收尾）。
3. 界面测试覆盖：开启、取消、撤销、参数不合法时拒绝；桥只接受合法参数。
4. `npm run typecheck`、`npm run test:ui` 通过；浅色、深色、窄窗口截图交给主人验收（列进发布清单）。

## 依赖与排序
TASK-043 先定好授权记录的字段和核心规则，本任务再做界面。

2026-12-04 带备注收口。Cursor 交付代码，负责人在临时登记处验过类型、定向核心、全量界面和真实 Electron 替身窗口。截图已进入本机发布验收清单。第三轮仅同步界面测试，复跑核心有一项通道探测超时，已交 TASK-058 复测。[第三轮复审](../reviews/TASK-069/attempt-03.md)

## 主要接口
- `docs/ui-spec.md`
- `app/renderer/`（授权页组件、所在页面）
- `app/main/autopilot-bridge.ts`、`app/preload/index.ts`、`app/shared/ipc.ts`
- `test/ui/` 下的新测试

## 长期约束
授权只能主人在桌面给；负责人和命令行只能收紧（暂停、撤销），不能放宽。

## 微批边界
- expected_primary_files: `6`
- exception_reason: `设置接线和页面、主进程与共享类型、预加载、复用分支校验的只读候选必须一并就绪；规范、定向测试和冒烟名单随验收整理。`
