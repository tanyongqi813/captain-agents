# Execution Capsule — TASK-082 / attempt-01

- handoff_contract: `1`
- capsule_schema: `2`
- dispatch_state: `CLOSED`
- planning_source: `docs/tasks/TASK-082.md`
- task_id: `TASK-082`
- attempt: `01`
- revision_reason: `initial`
- priority: `P1`
- difficulty: `Medium`
- required_planning_lookup: `none`

## 本轮唯一目标

提供只读负责人为当前草稿生成首轮 Capsule 的输入与回包协议。

## 本轮验收切片

1. `buildQueuePlanningPacket(repo,base,taskId)` 复用当前候选，读取同一源指纹的 Task Spec 原文。返回 prompt、taskId、specFingerprint、可重建的 requestId。限制超大输入并保留原文语义，明确提示模型仓库事实来自只读副本，依据不足时报告缺口。隔离不可信证据，避免其提前闭合协议标记。
2. `parseQueuePlanningReply(text,requestId)` 只接受唯一正确对应的有界回包，返回 capsule 文本或去敏缺口。不在此处编写平行 Capsule 解析器。测试成功、旧请求、空/双回包、附带指令或字段。
3. 提供 `bindQueueCapsule(text,base,acceptedPatches)` 和 `readQueueCapsuleBinding(text)`。平台写入唯一的英文头字段（建议 `queue_git_base`、`accepted_patches`），按顺序校验至多三项不同摘要。模型提交含这些字段的文本拒绝。保持统一换行和正常现有胶囊可读；既有非队列胶囊的读返回没有绑定。覆盖乱序、重复字段、伪造及普通胶囊。

## 已确认事实（禁止重新推导）

- `readNextQueuePlanningCandidate` 负责唯一候选和源指纹。用 `loadHandoffFiles` 及原有 `capsuleFingerprint` 做同源读取。
- `previewInitialCapsuleWrites`、`publishInitialCapsule` 是正式胶囊资格校验，不在本轮绕过或重写。
- `lead-review.ts` 有现有只读模型证据包装和去敏方式可参考。Task Spec 中文段落只辅助写作。

## Active findings

- none

## 源码锚点（最多 5 个）

1. `src/core/queue-planning.ts` — 当前 DRAFT 候选和准备提示。
2. `src/core/lead-capsule.ts` — 首轮预检。
3. `src/core/lead-review.ts` — 只读协议证据与去敏。
4. `src/core/task-plan.ts` — 规划文件与胶囊公共契约。

## 修改白名单

- `src/core/queue-planner.ts`
- `test/queue-planner.test.ts`
- max_modified_files: `2`

## 明确非目标

实际模型调用、自动发布和领取、接受补丁仓库检查、日程、生产接线、修改现有解析器。

## 定向验证（最多 5 条）

1. `XAGENTS_HOME=$(mktemp -d /tmp/captain-lead/082-tests.XXXXXX) node --test --test-timeout=180000 test/queue-planner.test.ts` — 通过。
2. `XAGENTS_HOME=$(mktemp -d /tmp/captain-lead/082-types.XXXXXX) npm run typecheck` — 通过。

## 禁止验证

不跑全量、构建、真实窗口、真实选手或联网。所有写入测试使用临时仓库与临时登记。

## 已知基线失败

无。

## 单次执行预算

- budget_mode: `prompt_soft`
- soft_timebox_minutes: `20`
- soft_call_limit: `20`
- runner_limit_reference: `none`
- max_correction_rounds: `1`
- on_budget_stop: `return partial + checkpoint; do not claim completed or blocked`

## 停止条件

需要调整现有准入、启用新依赖，或者改白名单外文件时先报告。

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
