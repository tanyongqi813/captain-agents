# Execution Capsule — TASK-028 / attempt-04
- handoff_contract: `1`
- capsule_schema: `2`
- dispatch_state: `CLOSED`
- planning_source: `docs/tasks/TASK-028.md`
- task_id: `TASK-028`
- attempt: `04`
- revision_reason: `changes_requested`
- priority: `P1`
- difficulty: `High`
- required_planning_lookup: `none`
## 本轮唯一目标
接完整五制品的离线事务发布、显式恢复和真实规划读取阻断，不开放真实自动续跑。
## 本轮验收切片
- journal先落盘，逐制品CAS后统一提交标记；任意中断点读侧拒绝半套状态，显式恢复完成全套，人工冲突拒绝且不覆盖。
- 旧Capsule关闭/旧Review追加/新Capsule/Task/List由编译入口同批提供。新Capsule为CLAIMED防公开READY，不冒充已实现租约。
- 普通publish无选项仍零IO拒绝；仅显式offline_fixture测试选项可调用事务路径，不接生产timer。
## 已确认事实（禁止重新推导）
- 03安全门和纯编译已过；原flow/engine未审dirty本批不改。
- loadHandoffFiles/readTaskPlan均直接读文件，必须同批加版本读屏障。
## Active findings
- `F-01`: 多文件发布尚无提交点、恢复和幂等。
## 源码锚点（最多 5 个）
1. `src/core/lead-capsule.ts` — publishLeadCorrection。
2. `src/core/task-plan.ts` — loadHandoffFiles/readTaskPlan。
3. `src/core/fsx.ts` — writeAtomic/withLock。
## 修改白名单
- `src/core/planning-transaction.ts`
- `src/core/lead-capsule.ts`
- `src/core/task-plan.ts`
- `test/planning-transaction.test.ts`
- max_modified_files: `4`
- atomic_exception: 事务存储、实际发布消费者、两个资格读入口及故障测试不可拆，四文件原子数据流；不改运行启动。
## 明确非目标
- 不实现F02租约/真实运行，不Git发布，不让fixture代替权限。显式恢复不是自动启动恢复；原其他dirty不重写。
## 定向验证（最多 5 条）
1. `node --test --test-timeout=20000 test/planning-transaction.test.ts`
2. `node --test --test-timeout=20000 test/lead-capsule.test.ts test/lead-publication-safety.test.ts test/task-plan.test.ts`
3. `npm run typecheck`
4. `git diff --check`
## 禁止验证
- 不全量/UI/build/真实模型，不重跑038。
## 已知基线失败
- 旧lead-runtime correct预期与03门不同，未作为已过兼容。
## 单次执行预算
- budget_mode: `prompt_soft`
- soft_timebox_minutes: `20`
- soft_call_limit: `20`
- runner_limit_reference: `none`
- max_correction_rounds: `1`
- on_budget_stop: `return partial + checkpoint; do not claim completed or blocked`
## 停止条件
- 白名单外/新权限/需要开放真实续跑则partial。
## 精简 Implementation Report（固定格式）
- outcome: completed / partial / blocked
- handoff: checkpoint
- stop_reason: none / soft_budget / scope_conflict
- workspace_branch: 当前绝对路径/分支
- changed_files: 白名单
- completed_scope: 事务/读取屏障
- remaining_gaps: F02/F03/实际启动恢复
- anchors_touched: 发布/读取
- verification: PASS/FAIL/latest_code_covered: yes/no
- active_findings: F01实际覆盖
- scope_or_baseline_notes: 仅离线，不解除正式依赖
