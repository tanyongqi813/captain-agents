# Execution Capsule — TASK-046 / attempt-01
- handoff_contract: `1`
- capsule_schema: `2`
- dispatch_state: `CLOSED`
- planning_source: `docs/tasks/TASK-046.md`
- task_id: `TASK-046`
- attempt: `01`
- revision_reason: `initial`
- priority: `P1`
- difficulty: `High`
- required_planning_lookup: `none`
## 本轮唯一目标
split纯编译产生稳定独立子Task/首轮Capsule与父子关系，不写磁盘。
## 本轮验收切片
- 复用既有compileLeadCapsules来源/完整边界/DAG资格验证；新函数接调用方明确writeSets，必须是父白名单精确子集，空/缺/未知节点与交叉写集整组拒绝（保守拒绝，不推断文本写集）。
- 子ID由父Task/源Capsule指纹/候选/node稳定摘要生成规范数字ID，碰撞已存在Spec/List/Capsule/Review拒绝；每个独立Spec与01胶囊，依赖映射子ID并保留原Task前置。
- child Spec为DRAFT，胶囊为未落盘READY提案，不发机器READY；父Task/当前attempt不动，返回只读关系与独立汇合复审条件。整组assemble无error且无子dispatchable。
- 重放确定、不改输入；环/ID/写集越界与冲突拒绝，correct路径保持。
## 已确认事实（禁止重新推导）
- 现有split仍同Task连续attempt，不能直接发布为独立任务；新函数仅离线模型，不接生产发布。
- 事务最多8制品，完整split发布后续处理，不另造事务；045正式依赖未解除。
## Active findings
- none
## 源码锚点（最多 5 个）
1. `src/core/lead-capsule.ts` — compileLeadCapsules/editMetadata/editSection。
2. `test/lead-capsule.test.ts` — files/model/capsule。
3. `src/core/task-plan.ts` — assembleHandoff（只读）。
## 修改白名单
- `src/core/lead-capsule.ts`
- `test/lead-capsule.test.ts`
- max_modified_files: `2`
## 明确非目标
- 不写制品、不改现有split运行/事务发布，不扩大父预算/写集，不启子任务或自动汇合。
## 定向验证（最多 5 条）
1. `node --test --test-name-pattern="独立子任务|correct 整份" test/lead-capsule.test.ts`
2. `npm run typecheck`
3. `git diff --check`
## 禁止验证
- 不重跑045/028矩阵、全量/UI/build或真实认证模型。
## 已知基线失败
- none confirmed
## 单次执行预算
- budget_mode: `prompt_soft`
- soft_timebox_minutes: `20`
- soft_call_limit: `18`
- runner_limit_reference: `none`
- max_correction_rounds: `1`
- on_budget_stop: `return partial + checkpoint; do not claim completed or blocked`
## 停止条件
- 白名单外/架构决策或一次纠偏仍失败停止。
## 精简 Implementation Report（固定格式）
- outcome: completed / partial / blocked
- handoff: checkpoint
- stop_reason: none / scope_conflict
- workspace_branch: 当前路径/分支
- changed_files: 实际白名单
- completed_scope: 独立子任务纯编译
- remaining_gaps: 发布/领取/汇合/正式依赖
- anchors_touched: 新编译函数
- verification: latest_code_covered: yes/no
- active_findings: 实际发现
- scope_or_baseline_notes: 未落盘提案非机器READY
