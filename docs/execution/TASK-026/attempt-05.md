# Execution Capsule — TASK-026 / attempt-05
- handoff_contract: `1`
- capsule_schema: `2`
- dispatch_state: `CLOSED`
- planning_source: `docs/tasks/TASK-026.md`
- task_id: `TASK-026`
- attempt: `05`
- revision_reason: `initial`
- priority: `P1`
- difficulty: `High`
- required_planning_lookup: `none`
## 本轮唯一目标
绑定run仅在显式离线替身依赖齐备时执行一轮原Capsule；持久同epoch一次启动意图/硬截止，冷认领不重启，生产默认仍拒绝。
## 本轮验收切片
- 周期账本核已绑定run/角色/当前源/真实登记（忽略本run及其jobs）、网络关闭；预扣尝试仅一执行token，持久startedAt和seconds硬截止，不重置时钟。
- engine独立离线分支，显式offlineQueueExecution+start/find/stopJob齐备才进入；起点/政策/专用副本与原全文交付保持，绕不开普通默认拒绝。
- starting先存；unknown starting无job不得重发。found真实归属job只认领，deadline到线停止已登记自有进程并固定owner，不进入真实审查/自动续跑。
- start替身接受可选AbortSignal，计时器到线取消并查找停止登记job；该接口仅合作式离线适配器，不声称供应商任意未登记子孙可清理。
- 实际临时Node观察原全文，启动后保存前异常冷认领仅一次，预算到线实际停止；源变化/default缺依赖零启动。
## 已确认事实（禁止重新推导）
- startFlowWriter直接dispatch，不能仅删除04默认拒绝后沿生产路径执行；本批独立受控离线分支不调用dispatchFlow。
- 02603–04已有预扣/唯一run绑定；不增加尝试，不改normal政策预设，真实队列仍关闭。
## Active findings
- none
## 源码锚点（最多 5 个）
1. `src/core/offline-queue.ts` — 周期执行准入与一次状态。
2. `src/core/queue-observation.ts` — 排除精确本run的只读观察。
3. `src/core/autopilot-engine.ts` — step离线分支/start/find/stop。
4. `test/task-plan.test.ts` — 临时Git/绑定run/自有Node。
5. `src/core/autopilot-worktree.ts` — 准备专用副本；只读。
## 修改白名单
- `src/core/offline-queue.ts`
- `src/core/queue-observation.ts`
- `src/core/autopilot-engine.ts`
- `test/task-plan.test.ts`
- max_modified_files: `4`
## 明确非目标
- 不供应商/真实队列/审查续跑/费用结算/释放退款/并行，未知适配器事实不推断未启动。
## 定向验证（最多 5 条）
1. `node --test --test-name-pattern="离线周期执行" test/task-plan.test.ts`
2. `npm run typecheck`
3. `git diff --check`
## 禁止验证
- 不旧矩阵/全量/UI/build/真实模型网络。
## 已知基线失败
- none；04标记run当前一律拒绝执行。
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
