# Execution Capsule — TASK-026 / attempt-11
- handoff_contract: `1`
- capsule_schema: `2`
- dispatch_state: `CLOSED`
- planning_source: `docs/tasks/TASK-026.md`
- task_id: `TASK-026`
- attempt: `11`
- revision_reason: `initial`
- priority: `P1`
- difficulty: `High`
- required_planning_lookup: `none`
## 本轮唯一目标
补齐显式离线周期不可逆撤销，消费已有permit失败收尾，不打开真实授权/队列。
## 本轮验收切片
- 仅mode=offline_fixture及精确epoch引用可撤销，在既有账本锁内保存revokedAt，不改input/scope/fingerprint/原预扣；重复冷撤销只读幂等，不可恢复。
- 撤销拒绝新预留、新run绑定及执行permit。历史receipt replay仅只读、永远false，不能变启动许可。
- 撤销前已准入的任务不承诺瞬时杀停；已有engine下一step读取拒绝后停止已核己方job并移交owner，未知不重派不退款。撤销前未启动的run start0。pending start仍受原合作deadline约束，不新加计时器。
## 已确认事实（禁止重新推导）
- 09–10终态审计已过12项集成；06停止归属/08合作截止保持。offlineQueuePermit已在开始和starting前读账本，异常由engine end收尾，故无需新停止层。
## Active findings
- none
## 源码锚点（最多 5 个）
1. `src/core/offline-queue.ts` — Epoch/checked/reserveOfflineQueue/bindOfflineQueueRun/offlineQueuePermit。
2. `src/core/autopilot-engine.ts` — stepOfflineQueue::permit/end（只读）。
3. `test/task-plan.test.ts` — 离线授权周期预留与离线周期执行实际Node夹具。
## 修改白名单
- `src/core/offline-queue.ts`
- `test/task-plan.test.ts`
- max_modified_files: `2`
## 明确非目标
- 不改真实设置/派发/权限、engine停止层，不退款/释放、重新授权、公平并行，不承诺宿主退出后截止或任意子孙清理。
## 定向验证（最多 5 条）
1. `node --test --test-name-pattern="离线.*撤销|离线周期执行：revoked" test/task-plan.test.ts`
2. `node --test --test-name-pattern="离线周期终态|离线授权周期预留：race|离线预留绑定运行：cold|离线周期执行：cold-budget" test/task-plan.test.ts`
3. `npm run typecheck`
4. `git diff --check`
## 禁止验证
- 不全量/UI/build/真实模型网络；已过覆盖代码未变不重复。
## 已知基线失败
- none confirmed；09历史F03由10修复，不能再当active。
## 单次执行预算
- budget_mode: `prompt_soft`
- soft_timebox_minutes: `15`
- soft_call_limit: `14`
- runner_limit_reference: `none`
- max_correction_rounds: `1`
- on_budget_stop: `return partial + checkpoint; do not claim completed or blocked`
## 停止条件
- 新权限/白名单外或一次纠偏仍失败停止。
## 精简 Implementation Report（固定格式）
- outcome: completed / partial / blocked
- handoff: none / checkpoint
- stop_reason: none / soft_budget / scope_conflict
- workspace_branch: 实际绝对路径/分支
- changed_files: 实际路径
- completed_scope: 实际范围
- remaining_gaps: 真实缺口
- anchors_touched: 实际符号
- verification: 命令结果/latest_code_covered
- active_findings: 实际finding
- scope_or_baseline_notes: 真实边界
