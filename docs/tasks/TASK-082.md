# TASK-082 — 无人看守草稿规划的负责人回包

- handoff_contract: `1`
- status: `PASSED_WITH_NOTES`
- priority: `P1`
- difficulty: `Medium`
- dependencies: `TASK-079[PASSED|PASSED_WITH_NOTES]`
- current_attempt: `none`

## 业务结果

只读负责人收到当前草稿的事实与回复格式，可以返回一份首轮胶囊或具体缺口，供 TASK-043 按现有发布规则处理。

## 非目标

预算、排队、模型调用、发布、执行者领取和接续由 TASK-043 接入。

## 架构设计

输入使用现有草稿投影、同一说明指纹和明确的上下文。回包仅接受有界封装和请求标识。胶囊的业务校验统一交给现有首轮预检和发布。

## 兼容要求

沿用现有胶囊格式、草稿准备提示和 Git 锚点规则。

## 验收标准

1. 只为权威当前草稿生成只读规划题目。规划工作树是调用方预先给定的授权起点。输入分开标记指令与不可信证据。
2. 回包只含相同请求标识与胶囊文本，或包含具体缺口的说明。回包不会直接改文件或授予权限。
3. 授权起点和已验收补丁有序摘要由平台写入 Capsule；模型不能选择、增加或替换。无效提案保留原草稿。

## 依赖与排序

在 TASK-079 后，供 TASK-043 接入。

## 主要接口

- `src/core/queue-planner.ts` — 规划题目与有界回包。
- `src/core/lead-capsule.ts` — 现有首轮预检和发布。

## 长期约束

草稿可选段落只提示准备。发布或派发前的正式准入由现有权威校验执行。

## 微批边界

- expected_primary_files: `1`
- exception_reason: `none`
