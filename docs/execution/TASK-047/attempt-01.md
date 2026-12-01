# Execution Capsule — TASK-047 / attempt-01

- planning_source: `docs/tasks/TASK-047.md`
- handoff_contract: `1`
- task_id: `TASK-047`
- attempt: `01`
- revision_reason: `initial`
- priority: `P1`
- difficulty: `Medium`
- required_planning_lookup: `none`
- capsule_schema: `2`
- dispatch_state: `CLOSED`

## 本轮唯一目标
渲染出错时让桌面显示恢复入口，主人点一下重新读取视图，保留已保存设置。

## 本轮验收切片
- 用替身桥先尝试复现两个动态模型保存后的即时刷新和冷启动；交报告时写明观察到的结果。未复现原白屏则记录重现操作与待收集证据。
- 注入渲染异常后出现中文提示和可操作的恢复按钮。错误原文、路径和令牌不得显示。恢复重新读取视图，不改配置。

## 已确认事实（禁止重新推导）
- 当前 `main.tsx` 直接渲染 App，没有错误边界。先写界面规范，再用统一部件接入根错误边界。
- 原白屏根因尚未确认；测试中注入的异常只能证明兜底。

## Active findings
- none

## 源码锚点（最多 5 个）
1. `app/renderer/main.tsx` — 根渲染入口。
2. `app/renderer/ui/index.ts` — 统一部件出口。
3. `docs/ui-spec.md` — 第 3、7、8 节。
4. `test/ui/App.test.tsx` — App 测试与桥替身。
5. `test/ui/settings-models.test.tsx` — 模型设置交互。

## 修改白名单
- `docs/ui-spec.md`
- `app/renderer/main.tsx`
- `app/renderer/ui/RenderErrorBoundary.tsx`
- `app/renderer/ui/index.ts`
- `test/ui/render-error-boundary.test.tsx`
- `test/ui/settings-models.test.tsx`
- max_modified_files: `6`

## 明确非目标
- 不改主进程、桥接口、执行通道、模型存储和现有断言。发现白屏根因需动白名单外文件时先报告。
- 界面不写死颜色和尺寸。真实窗口浅色、深色、窄窗口及弹窗截图由负责人安排发布前检查。

## 定向验证（最多 5 条）
1. `XAGENTS_HOME=$(mktemp -d) npm run typecheck`
2. `XAGENTS_HOME=$(mktemp -d) npm run test:ui -- test/ui/render-error-boundary.test.tsx test/ui/settings-models.test.tsx`
3. `XAGENTS_HOME=$(mktemp -d) node --test test/ui-spec.test.ts`

## 禁止验证
- 不运行全量、构建、真实窗口或真实选手。

## 已知基线失败
- 当前定向用例无已知基线失败。

## 单次执行预算
- budget_mode: `prompt_soft`
- soft_timebox_minutes: `35`
- soft_call_limit: `none`
- runner_limit_reference: `none`
- max_correction_rounds: `1`
- on_budget_stop: `return partial + checkpoint; do not claim completed or blocked`

## 停止条件
- 需要改白名单外文件、改变行为、新权限或新依赖。
- 现有调用与胶囊的兼容约束冲突。

## 精简 Implementation Report（固定格式）
- outcome: `completed | partial | blocked`
- handoff: `none | checkpoint`
- stop_reason: 记录停止原因
- workspace_branch: 记录工作区与分支
- changed_files: 列出改动文件
- completed_scope: 按本轮验收切片逐条说明
- remaining_gaps: 记录剩余缺口
- anchors_touched: 列出代码锚点
- verification: `latest_code_covered`
  逐条记录命令、PASS/FAIL/NOT_RUN 与最新代码是否已覆盖。
- active_findings: 记录发现项状态
- scope_or_baseline_notes: 记录范围或基线变化
