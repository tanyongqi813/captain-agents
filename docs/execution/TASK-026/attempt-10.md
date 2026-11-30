# Execution Capsule — TASK-026 / attempt-10
- handoff_contract: `1`
- capsule_schema: `2`
- dispatch_state: `CLOSED`
- planning_source: `docs/tasks/TASK-026.md`
- task_id: `TASK-026`
- attempt: `10`
- revision_reason: `changes_requested`
- priority: `P1`
- difficulty: `High`
- required_planning_lookup: `none`
## 本轮唯一目标
修复终态审计中断夹具共享引用F-03，完成09最新运行验收，不改生产逻辑。
## 本轮验收切片
- 模拟账本未写的pending必须深拷贝，与原receipt期望独立；保留真实Node、坏job/错token/worktree/network/usage/缺usage负例、两冷进程补账、默认无写、重复字节不变、终态halt拒绝新预留及审计后篡改拒绝。
- 最终done/failed/blocked三项完整通过；再以受影响执行七项和取消两项集成验收，不以历史通过替代。
## 已确认事实（禁止重新推导）
- 09生产与types/diff已有证据，运行验收未过；首错exec结果类型已修。当前失败在delete pending.reservations[0].terminal使receipt.terminal也消失，0/3 FAIL6.485秒。不能再次执行09合同。
## Active findings
- `F-03`: 中断夹具浅拷贝删除不可变预期；只修深拷贝或预先保存期望，不删除/放宽任何断言。
## 源码锚点（最多 5 个）
1. `test/task-plan.test.ts` — 离线周期终态 audited/receipt/pending/cold。
2. `src/core/offline-queue.ts` — finalizeOfflineQueueRun（只读核对）。
3. `src/core/autopilot-engine.ts` — stepAutopilot终态分支（只读核对）。
## 修改白名单
- `test/task-plan.test.ts`
- max_modified_files: `1`
## 明确非目标
- 不改生产/类型/安全门，不放宽断言；保留09实现与06–08已通过行为，不真实启用、退款、释放或重派。
## 定向验证（最多 5 条）
1. `node --test --test-name-pattern="离线周期(终态|取消|执行)" test/task-plan.test.ts`
2. `npm run typecheck`
3. `git diff --check`
## 禁止验证
- 不全量/UI/build/真实模型网络；代码未变不重复通过命令。
## 已知基线失败
- 离线周期终态三项TypeError receipt.terminal.evidence，F-03。
## 单次执行预算
- budget_mode: `prompt_soft`
- soft_timebox_minutes: `15`
- soft_call_limit: `12`
- runner_limit_reference: `none`
- max_correction_rounds: `1`
- on_budget_stop: `return partial + checkpoint; do not claim completed or blocked`
## 停止条件
- 需生产改动或来源不清须新合同；一次纠偏后仍失败停止。
## 精简 Implementation Report（固定格式）
- outcome: completed / partial / blocked
- handoff: none / checkpoint
- stop_reason: none / soft_budget / scope_conflict
- workspace_branch: 绝对路径/分支
- changed_files: 实际路径
- completed_scope: 实际通过范围
- remaining_gaps: 真实缺口
- anchors_touched: 实际符号
- verification: PASS/FAIL/latest_code_covered
- active_findings: F-03 resolved/unresolved
- scope_or_baseline_notes: 真实边界
