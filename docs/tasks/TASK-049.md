# TASK-049 — 公开 HTTPS 中继与例程回报联调

- handoff_contract: `1`
- status: `DRAFT`
- priority: `P2`
- difficulty: `High`
- dependencies: `TASK-048[PASSED|PASSED_WITH_NOTES]`
- current_attempt: `none`

## 业务结果
工作台离线时，中继可持久接收报告并在上线后供领取。

## 非目标
无人看守调度、自动合并和并行执行。

## 架构设计
以 n8n 编排提交、回报、领取和确认。持久存储须具备原子唯一登记与首个终态写入，必要时使用数据库约束。回报与领取分权，验证时效与派发绑定。

## 兼容要求
沿用异步协议，报告确认不等于任务验收。

## 验收标准
用无敏感内容验证并发重复提交只触发一次、早到回报可领取、冲突终态拒绝覆盖、工作台离线恢复及凭据不进入执行历史。

## 依赖与排序
前置 TASK-048 通过后推进。

## 主要接口
- n8n 工作流及结果存储

## 长期约束
凭据仅存受保护位置。提交超时视为启动未知。报告正文作为不可信数据处理。

## 微批边界
- expected_primary_files: `1–3`
- exception_reason: `none`
