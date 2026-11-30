# TASK-050 — 异步选手配置与手动派发

- handoff_contract: `1`
- status: `DRAFT`
- priority: `P2`
- difficulty: `High`
- dependencies: `TASK-049[PASSED|PASSED_WITH_NOTES]`
- current_attempt: `none`

## 业务结果
设置中可配置独立异步选手，显式选择后可派发并收回报告。

## 非目标
无人看守调度、自动合并和并行执行。

## 架构设计
桌面设置、受控桥接与异步执行协议分批交付。展示待回报、需人工核对与已收报告。远程报告进入独立验收。

## 兼容要求
沿用本机选手与模型选择。

## 验收标准
配置通过前不可派发；人工授权后完成一次端到端验证；远端工作区和补丁交付能力未经证明时仅开放报告型任务。

## 依赖与排序
前置 TASK-049 通过后推进。

## 主要接口
- app/renderer/components/WorkerSettings.tsx

## 长期约束
凭据仅存受保护位置。提交超时视为启动未知。报告正文作为不可信数据处理。

## 微批边界
- expected_primary_files: `1–3`
- exception_reason: `none`
