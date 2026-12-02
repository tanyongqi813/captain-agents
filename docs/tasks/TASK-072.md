# TASK-072 — 桌面设置 Cursor 停滞处理

- handoff_contract: `1`
- status: `DRAFT`
- priority: `P1`
- difficulty: `Medium`
- dependencies: `TASK-057[PASSED|PASSED_WITH_NOTES]`
- current_attempt: `none`

## 业务结果

主人从桌面切换 Cursor 的三档停滞处理，在任务详情查看警告和每次记录，能区分自行恢复、停手和未确认恢复。

## 架构设计

按 `docs/ui-spec.md` 第 10 节“Cursor 停滞处理”。受信后台校验只接受本任务三档，复用 TASK-057 核心的存取和落盘记录。复用设置保存、详情区和统一组件。失败时按本页规则回读。只显示结构化原因和时长。

## 验收标准

1. 缺省关；三档可保存和回读；坏输入不写入；试行档明确提示未经真实校准；界面无时长输入。
2. Cursor 任务详情显示当前警告及历史结果；旧记录和其他通道没有该区。
3. 定向桥和界面测试采用临时数据和替身。负责人检查浅色、深色、窄窗口及设置弹出菜单。

## 非目标

范围为桌面和桥。

## 兼容要求

旧视图无停滞记录时不出现该区。

## 依赖与排序

TASK-057 核心存取和记录契约通过后执行。

## 主要接口

设置页、主进程受信设置桥、任务详情。

## 长期约束

只有三档，阈值和选手权限由核心维护。

## 微批边界

- expected_primary_files: `4`
- exception_reason: `none`
