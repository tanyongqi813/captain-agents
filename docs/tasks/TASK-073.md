# TASK-073 — 固定负责人派活与验证脚本

- handoff_contract: `1`
- status: `PASSED_WITH_NOTES`
- priority: `P1`
- difficulty: `Medium`
- dependencies: `none`
- current_attempt: `none`

固定入口已通过独立复审并用于全量验证。执行手册已更新。[复审记录](../reviews/TASK-073/attempt-02.md)

## 业务结果

把手册里的派活和验证收成两个经过审查的固定入口，后续每轮只换任务轮次、提示词和定向文件。

## 非目标

不改工作台运行时、隔离、安全策略、登录、推理模型和执行预算。验证仍用替身与临时登记。

## 架构设计

`scripts/lead/dispatch.sh <cursor|codex> <任务轮次>` 从 `/tmp/captain-lead/<任务轮次>.prompt.md` 读取提示词，按手册在后台启动，对应输出报告、退出码和必要日志。每个轮次只启动一次。`scripts/lead/verify.sh <任务轮次> [test/下的测试文件…]` 在仓库根目录运行类型检查、指定测试、全量核心和界面测试，每项在独立的临时 `XAGENTS_HOME` 中，按轮次和套件写日志和退出码。

## 兼容要求

现有手册的模型、隔离参数、报告路径继续可读。无定向文件时跑其余三套。

## 验收标准

1. 两种派活命令保留既有模型/高档推理和隔离，调用者可离开前台并等报告和退出码。无效参数、缺提示词、同轮重复请求不会启动。
2. 验证先校验参数。只接收确实落在仓库 `test/` 的测试文件，拒绝参数注入和路径逃逸。各套件记录退出码，个别失败后仍给其他结果，总退出码能反映失败。
3. 用替身核对两类脚本和错误分支。不额外请求真实选手、重写历史轮次或扩大系统允许的权限。执行手册写明变更脚本先问主人。

## 依赖与排序

独立于 TASK-057，可并行。此任务通过后，负责人派活和验证只使用这两个脚本。

## 主要接口

`scripts/lead/dispatch.sh`、`scripts/lead/verify.sh`、执行手册、轮次日志。

## 长期约束

负责人只能调用脚本。修改 `scripts/lead/` 需先问主人，经授权后再由执行者改。

## 微批边界

- expected_primary_files: `3`
- exception_reason: `none`
