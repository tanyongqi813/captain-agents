# Execution Capsule — TASK-026 / attempt-01
- handoff_contract: `1`
- capsule_schema: `2`
- dispatch_state: `CLOSED`
- planning_source: `docs/tasks/TASK-026.md`
- task_id: `TASK-026`
- attempt: `01`
- revision_reason: `initial`
- priority: `P1`
- difficulty: `High`
- required_planning_lookup: `none`
## 本轮唯一目标
在现有readHandoffReport实际读取入口消费显式离线授权草案，提供默认关闭、不可执行的有限候选预览。
## 本轮验收切片
- options显式offline_fixture；项目范围、并发上限、尝试/时间预算、写手/审查者与停止条件完整且有效，否则零候选；无输入旧报告无新增字段。
- 使用同一assembleHandoff.dispatchable，不从视图READY猜资格；当前Capsule精确写集/指纹，未知写集拒绝，首批已有活动任务则串行等待、至多一个候选。
- 输入在await前冻结，重复读取不改文档/登记/授权；候选executable=false，不改变原dispatchable、不发新READY/领取。
- 真实临时仓库验证默认关闭、有效读取、错项目/到期/预算/角色冲突/活动任务/坏写集/状态变化拒绝。
## 已确认事实（禁止重新推导）
- readHandoffReport为既有文档契约读取入口，assemble负责依赖/源指针/父子禁派；不新增平行资格规则。
- 正式028/029依赖未解除；本轮不调用dispatch-advice当运行授权，也不启engine。
## Active findings
- none
## 源码锚点（最多 5 个）
1. `src/core/task-plan.ts` — HandoffReport/readHandoffReport/loadHandoffFiles/assemble。
2. `test/task-plan.test.ts` — readyRepo/legalCapsule/fullContractSpec临时文档。
## 修改白名单
- `src/core/task-plan.ts`
- `test/task-plan.test.ts`
- max_modified_files: `2`
## 明确非目标
- 不保存授权/领取/并行/跨项目公平、不派发或真实政策认证，不解除依赖，不宣称整Task通过。
## 定向验证（最多 5 条）
1. `node --test --test-name-pattern="离线授权队列预览" test/task-plan.test.ts`
2. `npm run typecheck`
3. `git diff --check`
## 禁止验证
- 不全量/UI/build/真实网络模型认证。
## 已知基线失败
- none；当前无队列预览。
## 单次执行预算
- budget_mode: `prompt_soft`
- soft_timebox_minutes: `15`
- soft_call_limit: `12`
- runner_limit_reference: `none`
- max_correction_rounds: `1`
- on_budget_stop: `return partial + checkpoint; do not claim completed or blocked`
## 停止条件
- 白名单外/一次纠偏仍失败停止。
## 精简 Implementation Report（固定格式）
- outcome: completed / partial / blocked
- handoff: checkpoint
- stop_reason: none / scope_conflict
- workspace_branch: 当前路径/分支
- changed_files: 实际白名单
- completed_scope: 最终通知汇总与消费
- remaining_gaps: 其他失败分类/通知/正式依赖
- anchors_touched: 通知出箱/实际flow整合
- verification: latest_code_covered: yes/no
- active_findings: none
- scope_or_baseline_notes: 不真实联网
