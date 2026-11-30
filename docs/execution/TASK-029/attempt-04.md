# Execution Capsule — TASK-029 / attempt-04
- handoff_contract: `1`
- capsule_schema: `2`
- dispatch_state: `CLOSED`
- planning_source: `docs/tasks/TASK-029.md`
- task_id: `TASK-029`
- attempt: `04`
- revision_reason: `initial`
- priority: `P1`
- difficulty: `High`
- required_planning_lookup: `none`
## 本轮唯一目标
默认关闭离线换人在保存及启动前复用现有选手政策，预算中止保留已试证据并只通知一次。
## 本轮验收切片
- flow接受order及保存决定前用readSettings/checkChoice核候选，不把平台列表当政策许可。
- engine未找到启动证据且准备新启动前、starting保存前再核当前政策；已启动job的find认领不受新政策误判为未启动。
- 实际临时flow政策禁用/预留后禁用不启动；预算在预留后到线，无find/start，最终stopped摘要不称候选用尽，重复step/假投递不重复。
## 已确认事实（禁止重新推导）
- 01–03已有持久队列/显式离线唯一启动及最终汇总接口。
- dispatch真实路径已有checkChoice；本轮只让替身入口同样收窄，不新增真实登录/额度接口或启用权限。
## Active findings
- none
## 源码锚点（最多 5 个）
1. `src/core/autopilot-flow.ts` — handoff队列接受/锁内保存。
2. `src/core/autopilot-engine.ts` — startWriterHandoff，dispatchBudget/exhaust。
3. `test/lead-runtime.test.ts` — 有序写手实际夹具。
4. `src/core/policy.ts` — checkChoice；只读。
5. `src/core/settings.ts` — readSettings/writeSettings；只读。
## 修改白名单
- `src/core/autopilot-flow.ts`
- `src/core/autopilot-engine.ts`
- `test/lead-runtime.test.ts`
- max_modified_files: `3`
## 明确非目标
- 不更改政策底线/名单/真实登录额度，不跳过真实dispatch，不扩大预算，不做046发布。
## 定向验证（最多 5 条）
1. `node --test --test-name-pattern="有序写手离线回退 (switch|policy|policy-after|budget-after)$" test/lead-runtime.test.ts`
2. `npm run typecheck`
3. `git diff --check`
## 禁止验证
- 不全量/UI/build/真实网络模型认证。
## 已知基线失败
- none；替身换人未复用checkChoice，预算预留后通知尚未实际验。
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
