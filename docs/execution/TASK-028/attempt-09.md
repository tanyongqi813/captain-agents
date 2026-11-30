# Execution Capsule — TASK-028 / attempt-09
- handoff_contract: `1`
- capsule_schema: `2`
- dispatch_state: `CLOSED`
- planning_source: `docs/tasks/TASK-028.md`
- task_id: `TASK-028`
- attempt: `09`
- revision_reason: `changes_requested`
- priority: `P1`
- difficulty: `High`
- required_planning_lookup: `none`
## 本轮唯一目标
修复启动前任务活动资格遗漏，不允许已通过或不一致台账触及start。
## 本轮验收切片
- Spec/List均为同任务IN_PROGRESS、轮次/指纹一致才消费；PASSED或任一不一致拒绝并不调用start。
- 保留08唯一启动及冷认领；补证starting无find证据只交owner、不重复启动，停止后不复活。
## 已确认事实（禁止重新推导）
- 08已实现action.planning prepared→starting→started，实际start/find写回action/attempt；正向1/1通过。
- 当前负例稳定FAIL：任务改PASSED而current_attempt不变，start被触及。只修该活动资格，不重构租约。
## Active findings
- `F-04`: startPlanningAction未检查Spec/List活动状态。
## 源码锚点（最多 5 个）
1. `src/core/autopilot-engine.ts` — startPlanningAction资格if。
2. `test/lead-runtime.test.ts` — 唯一启动登记两个用例。
## 修改白名单
- `src/core/autopilot-engine.ts`
- `test/lead-runtime.test.ts`
- max_modified_files: `2`
## 明确非目标
- 不改08结构/原dirty/安全模板，不真实启动，不F03或生产启用。
## 定向验证（最多 5 条）
1. `node --test --test-timeout=30000 --test-name-pattern="唯一启动登记" test/lead-runtime.test.ts`
2. `npm run typecheck`
3. `git diff --check`
## 禁止验证
- 不重跑04–07/全量/UI/build/真实通道。
## 已知基线失败
- 已通过后必须拒绝的新用例FAIL；旧correct组合仍不运行。
## 单次执行预算
- budget_mode: `prompt_soft`
- soft_timebox_minutes: `20`
- soft_call_limit: `15`
- runner_limit_reference: `none`
- max_correction_rounds: `1`
- on_budget_stop: `return partial + checkpoint; do not claim completed or blocked`
## 停止条件
- 白名单外或一次纠偏仍失败即partial。
## 精简 Implementation Report（固定格式）
- outcome: completed / partial / blocked
- handoff: checkpoint
- stop_reason: none / soft_budget / scope_conflict
- workspace_branch: 当前路径/分支
- changed_files: 两白名单
- completed_scope: F04资格修复
- remaining_gaps: 完整F02/F03
- anchors_touched: 启动资格
- verification: latest_code_covered: yes/no
- active_findings: F04 resolved/unresolved
- scope_or_baseline_notes: 不标整Task通过
