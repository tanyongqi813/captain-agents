# Execution Capsule — TASK-026 / attempt-08
- handoff_contract: `1`
- capsule_schema: `2`
- dispatch_state: `CLOSED`
- planning_source: `docs/tasks/TASK-026.md`
- task_id: `TASK-026`
- attempt: `08`
- revision_reason: `initial`
- priority: `P1`
- difficulty: `High`
- required_planning_lookup: `none`
## 本轮唯一目标
验证并修复合作start等待回包时的预算取消窗口，实际停止自有Node并保存终态，不能因AbortSignal拒绝而绕过end。
## 本轮验收切片
- 仅controller.signal.aborted的明确取消事实进入预算收尾，不从异常文字猜分类；未取消未知throw保留starting冷认领语义。
- 一秒预扣、自有Node已启动且job落盘、start Promise等待AbortSignal后拒绝，实际step最终ended/owner、己方Node退出、job与attempt证据保存且start1。
- 保留07终态及06归属，默认生产通道仍关闭；每批最多一次纠偏。
## 已确认事实（禁止重新推导）
- 06 F01已过，07终态证据已过；当前Promise.race的abort回调可能先拒绝start Promise，须实际验证，不以正向替代。
## Active findings
- none
## 源码锚点（最多 5 个）
1. `src/core/autopilot-engine.ts` — Promise.race/controller/end。
2. `test/task-plan.test.ts` — 实际Node/cold-budget与终态夹具。
## 修改白名单
- `src/core/autopilot-engine.ts`
- `test/task-plan.test.ts`
- max_modified_files: `2`
## 明确非目标
- 不推断供应商取消/未登记子孙，不授权结算/退款/领取或真实启用。
## 定向验证（最多 5 条）
1. `node --test --test-name-pattern="离线周期取消" test/task-plan.test.ts`
2. `npm run typecheck`
3. `git diff --check`
## 禁止验证
- 不旧矩阵/全量/UI/build/真实模型网络。
## 已知基线失败
- none confirmed；取消竞态尚未实际验证。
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
