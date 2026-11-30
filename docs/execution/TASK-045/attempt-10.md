# Execution Capsule — TASK-045 / attempt-10
- handoff_contract: `1`
- capsule_schema: `2`
- dispatch_state: `CLOSED`
- planning_source: `docs/tasks/TASK-045.md`
- task_id: `TASK-045`
- attempt: `10`
- revision_reason: `initial`
- priority: `P1`
- difficulty: `High`
- required_planning_lookup: `none`
## 本轮唯一目标
将当前选手政策与最新预算复核接入正常自动修正的新启动准入，形成“发布→政策撤销/预算到线→不启动→归属取消”的完整流程。
## 本轮验收切片
- 只针对normal correction服务，新启动starting持久化前在run锁内读当前Settings/checkChoice(writer/reviewer)并dispatchBudget；拒绝则结构化owner/budget终态，原claim按21收尾，不产生job或退款，不伪造outcome。
- find期间政策禁用/预算到线也拒绝；已有同归属任务即使政策后来禁用仍可冷认领、不再start。原session/角色/来源、默认真实关闭及旧offline路径保持。
- 正常流实际角色禁用/分钟或usage到线/冷认领验证，不用真实模型或凭据。
## 已确认事实（禁止重新推导）
- 08正常startPlanningAction是注入start/find，未经过生产dispatch的checkChoice；现有预算检查在外部find前run快照，不能证明find之后。
- 09 F08已解决且冷发布1/1通过，正常原session/缺失回退两条完成证据保持。21可安全取消prepared且不退款。
## Active findings
- none
## 源码锚点（最多 5 个）
1. `src/core/autopilot-engine.ts` — startPlanningActionLocked/dispatchBudget/checkChoice。
2. `src/core/policy.ts` — checkChoice（只读）。
3. `test/lead-runtime.test.ts` — world/正常修正闭环。
## 修改白名单
- `src/core/autopilot-engine.ts`
- `test/lead-runtime.test.ts`
- max_modified_files: `2`
## 明确非目标
- 不新增授权/token/停止层，不改真实权限/基准/供应商分类，不放宽断言，不能把政策设置写到真实home。
## 定向验证（最多 5 条）
1. `node --test --test-name-pattern="正常修正准入" test/lead-runtime.test.ts`
2. `npm run typecheck`
3. `git diff --check`
## 禁止验证
- 不全量/UI/build/真实网络；已覆盖未变原正常链不重复。
## 已知基线失败
- none confirmed
## 单次执行预算
- budget_mode: `prompt_soft`
- soft_timebox_minutes: `10`
- soft_call_limit: `16`
- runner_limit_reference: `none`
- max_correction_rounds: `1`
- on_budget_stop: `return partial + checkpoint; do not claim completed or blocked`
## 停止条件
- 白名单外/来源并发不清或一次纠偏仍失败即停止保存partial。
## 精简 Implementation Report（固定格式）
- outcome: completed / partial / blocked
- handoff: none / checkpoint
- stop_reason: none / scope_conflict / soft_budget
- workspace_branch: 绝对路径/分支
- changed_files: 实际路径
- completed_scope: 正常消费者真实范围
- remaining_gaps: 真实缺口
- anchors_touched: 实际符号
- verification: 命令/latest_code_covered
- active_findings: 实际finding
- scope_or_baseline_notes: 不宣称发布/真实运行
