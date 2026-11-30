# TASK-047 — 桌面白屏复现与恢复入口

- handoff_contract: `1`
- status: `DRAFT`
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

## 兼容要求
模型保存、刷新、历史记录兼容。

## 验收标准
验证双模型保存后的即时视图更新与冷启动；注入渲染异常时可见恢复入口；若无法复现原白屏，单独记录待取证信息。

## 依赖与排序
独立切片，可先行准备。

## 主要接口
- app/renderer/main.tsx

## 长期约束
错误提示应脱敏，恢复操作保留用户数据。

## 微批边界
- expected_primary_files: `1–3`
- exception_reason: `none`
