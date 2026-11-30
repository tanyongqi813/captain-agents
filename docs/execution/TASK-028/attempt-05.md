# Execution Capsule — TASK-028 / attempt-05
- handoff_contract: `1`
- capsule_schema: `2`
- dispatch_state: `CLOSED`
- planning_source: `docs/tasks/TASK-028.md`
- task_id: `TASK-028`
- attempt: `05`
- revision_reason: `changes_requested`
- priority: `P1`
- difficulty: `High`
- required_planning_lookup: `none`
## 本轮唯一目标
顶层离线publish重启重放接管原事务，不因当前attempt已经前进而重复编译或丢失结果。
## 本轮验收切片
- 冻结并规范化请求指纹；publish先按同指纹恢复/取回已提交五制品，再返回原编译结果；不创建新attempt。
- 新冷进程直接重调publish即可完成中断事务；提交后重调返回相同结果，篡改候选/正文/finding或制品拒绝。
- 默认普通入口仍零IO拒绝，不启动worker，不把离线重放说成真实运行启动恢复。
## 已确认事实（禁止重新推导）
- 04事务模块/读取屏障已过，原七边界矩阵不重跑；顶层load先于重放导致pending和旧attempt拒绝。
- lead-runtime在publish后才保存decision，故必须先修publish稳定结果接管；lease/运行登记由下一原子批接线。
## Active findings
- `F-01`: 顶层发布成功/中断后的同请求重放尚不可用。
## 源码锚点（最多 5 个）
1. `src/core/planning-transaction.ts` — journal/complete/withLock。
2. `src/core/lead-capsule.ts` — publishLeadCorrection。
3. `test/planning-transaction.test.ts` — 离线编译夹具。
## 修改白名单
- `src/core/planning-transaction.ts`
- `src/core/lead-capsule.ts`
- `test/planning-transaction.test.ts`
- max_modified_files: `3`
## 明确非目标
- 不改原flow/engine/lead-runtime dirty，不lease/Git基准/真实启用；不把CLAIMED当权限。
## 定向验证（最多 5 条）
1. `node --test --test-timeout=20000 --test-name-pattern="publication" test/planning-transaction.test.ts`
2. `node --test --test-timeout=10000 test/lead-publication-safety.test.ts`
3. `npm run typecheck`
4. `git diff --check`
## 禁止验证
- 不重跑04七边界/旧52项/全量/UI/build/真实模型。
## 已知基线失败
- 旧lead-runtime correct组合尚未迁移，不声称其通过。
## 单次执行预算
- budget_mode: `prompt_soft`
- soft_timebox_minutes: `20`
- soft_call_limit: `18`
- runner_limit_reference: `none`
- max_correction_rounds: `1`
- on_budget_stop: `return partial + checkpoint; do not claim completed or blocked`
## 停止条件
- 需改白名单外或开放真实入口则partial。
## 精简 Implementation Report（固定格式）
- outcome: completed / partial / blocked
- handoff: checkpoint
- stop_reason: none / soft_budget / scope_conflict
- workspace_branch: 当前路径/分支
- changed_files: 白名单
- completed_scope: 顶层重放与恢复
- remaining_gaps: F02/F03/运行消费者
- anchors_touched: replay/publish
- verification: latest_code_covered: yes/no
- active_findings: 实际覆盖
- scope_or_baseline_notes: 仅离线，不标整Task通过
