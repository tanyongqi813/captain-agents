# Execution Capsule — TASK-080 / attempt-01

- handoff_contract: `1`
- capsule_schema: `2`
- dispatch_state: `CLOSED`
- planning_source: `docs/tasks/TASK-080.md`
- task_id: `TASK-080`
- attempt: `01`
- revision_reason: `initial`
- priority: `P1`
- difficulty: `High`
- required_planning_lookup: `none`

## 本轮唯一目标

按 ADR-008 提供验收补丁的冻结、重读和按顺序重建原语。

## 本轮验收切片

1. 建议接口 `freezeAcceptedPatch({repo,base,taskId,attempt,inherited,startPatch,resultPatch})`，返回摘要。两个 patch 都是现有自治副本格式的相对同一 Git 起点完整差异。只冻结 start→result，保留二进制、删除、新增、模式变更；空改动行为写明。不要自动生成 Git 提交。
2. 建议 `readAcceptedPatch(repo,digest)` 返回精确验证后的项目、原起点、任务、轮次、继承顺序与正文。摘要覆盖全部规范字段。状态目录内独立文件只写一次，原子落盘；常规符号链接、非普通文件、坏摘要、项目或目录逃逸拒绝。不要把补丁塞进 ADR-004。
3. 建议 `planAcceptedPatches(repo,base,digests)` 返回按顺序的 pending 与 integrated 摘要以及相对 base 的完整差异。用 Git 内容证据判定是否已进 base（例如对内容执行严格核对）；先在纯索引工作中检测冲突，任何失败不改用户工作区、分支、已有副本或实际索引。对混合部分提交或无法判断的变动应明确停止。用来重建的补丁行为与现有 Git apply 路径兼容。
4. 只使用本仓库 Git 命令封装与 Node 标准库。可复用临时索引或等效的不改工作区方案，扩展 Git 命令封装时只允许本需求使用的受限选项。避免另写 diff 长度以外的 Git 补丁语言，复用 Git 权威的路径及适用性校验。

## 已确认事实（禁止重新推导）

- `autopilot-worktree.ts` 已保存相对于 run.base 的原始完整补丁。新格式只冻结相对于这次任务实际开始时的差异；结果前面继承过的文件不可再次作为新任务自己的改动。
- Git 只准读授权项目对象或用隔离索引，不能提交或修改主工作区。新起点的授权检查由后续接入复用现有入口。
- 快照独立于规划快照和执行中存放的候选补丁。

## Active findings

- none

## 源码锚点（最多 5 个）

1. `src/core/worktree.ts` — Git 调用与补丁格式。
2. `src/core/autopilot-worktree.ts` — 已有完整差异快照。
3. `src/core/planning-snapshot.ts` — 项目绑定、不可变快照及原子落盘参考。
4. `docs/decisions/ADR-008-accepted-patch-carryover.md` — 验收快照规则。

## 修改白名单

- `src/core/accepted-patch.ts`
- `src/core/worktree.ts`
- `test/accepted-patch.test.ts`
- max_modified_files: `3`

## 明确非目标

自动规划、引用审计字段、依赖选择、撤回传播、三件上限、生产接线和界面。

## 定向验证（最多 5 条）

1. `XAGENTS_HOME=$(mktemp -d /tmp/captain-lead/080-tests.XXXXXX) node --test --test-timeout=180000 test/accepted-patch.test.ts` — 覆盖只冻结当次、项目隔离、错误摘要/文件和路径、叠加顺序、已进起点、冲突及原工作区保持。
2. `XAGENTS_HOME=$(mktemp -d /tmp/captain-lead/080-types.XXXXXX) npm run typecheck` — 通过。

## 禁止验证

不跑全量、构建、真实窗口、真实选手或联网。所有写入测试使用临时仓库与临时登记。

## 已知基线失败

无。

## 单次执行预算

- budget_mode: `prompt_soft`
- soft_timebox_minutes: `25`
- soft_call_limit: `22`
- runner_limit_reference: `none`
- max_correction_rounds: `1`
- on_budget_stop: `return partial + checkpoint; do not claim completed or blocked`

## 停止条件

需要调整安全边界、启用新依赖，或者改白名单外文件时先报告。

## 精简 Implementation Report（固定格式）

- outcome: `completed | partial | blocked`
- handoff: `none | checkpoint`
- stop_reason: 停止原因或 `none`
- workspace_branch: 绝对路径和分支
- changed_files: 仅列路径
- completed_scope: 结果和接口
- remaining_gaps: 具体缺口或 `none`
- anchors_touched: 符号与测试名
- verification: 命令、`PASS | FAIL | NOT_RUN` 和 `latest_code_covered: yes | no`
- active_findings: `none`
- scope_or_baseline_notes: 新事实
