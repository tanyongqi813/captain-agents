# TASK-047 — 桌面白屏复现与恢复入口

- handoff_contract: `1`
- status: `PASSED_WITH_NOTES`
- priority: `P1`
- difficulty: `Medium`
- dependencies: `none`
- current_attempt: `none`

## 业务结果
用户保存模型后若界面渲染失败，可以看到恢复入口并重读视图。

## 非目标
执行通道改造。

## 架构设计
在渲染入口设置错误边界，保留已保存配置。用双动态模型更新复现场景区分根因和兜底。

已确认的事实（2026-12-01）：
- 渲染入口是 `app/renderer/main.tsx`，第 12 行 `createRoot(root).render(<StrictMode><App /></StrictMode>)`，外面没有任何错误边界；`app/renderer` 里没有 `ErrorBoundary` 或 `componentDidCatch`。所以任何一处渲染抛错都会让整个窗口白屏。
- 错误边界只能用 class 组件写；恢复入口用统一部件（`app/renderer/ui/`），先在 `docs/ui-spec.md` 写清楚“出错页”长什么样（文案、按钮），再改代码（AGENTS.md：改界面先改规范）。
- 恢复动作只做“重新加载视图”，不清设置、不删数据；错误信息脱敏后显示，不显示文件路径和令牌。
- 复现线索：主人报告“保存模型后白屏”，怀疑和动态模型（Codex 目录刷新、DeepSeek 模型）更新时某个组件拿到不完整数据有关。先用界面测试复现：保存两个动态模型后立即更新视图。复现不了就只做兜底，并把待取证信息（应用日志位置、出错时的操作）写进复审记录。

## 兼容要求
模型保存、刷新、历史记录兼容。

## 验收标准
验证双模型保存后的即时视图更新与冷启动；注入渲染异常时可见恢复入口；若无法复现原白屏，单独记录待取证信息。

## 依赖与排序
独立切片，可先行准备。

## 主要接口
- `app/renderer/main.tsx`（套错误边界）
- 新的错误边界组件（放在 `app/renderer/ui/` 或 `app/renderer/components/`，按现有目录习惯）
- `docs/ui-spec.md`（先加出错页规范）
- `test/ui/` 下新测试：注入渲染异常后看得到恢复入口，点了能重新渲染

## 长期约束
错误提示应脱敏，恢复操作保留用户数据。

## 微批边界
- expected_primary_files: `3`
- exception_reason: `none`
