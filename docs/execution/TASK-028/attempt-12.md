# Execution Capsule — TASK-028 / attempt-12
- handoff_contract: `1`
- capsule_schema: `2`
- dispatch_state: `CLOSED`
- planning_source: `docs/tasks/TASK-028.md`
- task_id: `TASK-028`
- attempt: `12`
- revision_reason: `checkpoint_resume`
- priority: `P1`
- difficulty: `High`
- required_planning_lookup: `none`
## 本轮唯一目标
续11跨工作台整合，纠正未来时间夹具并真正执行唯一归属/停止断言。
## 本轮验收切片
- 独立临时登记库同项目两个有效run；第二创建时间不在未来且副本身份不同，不改生产时序校验。
- 两冷Node并发consume，一claimed一refused，赢家prepared唯一决定、输家不认他人收据；stop赢家后start0，总原任务4/HEAD不变。
## 已确认事实（禁止重新推导）
- 11测试已写但未来一分钟导致更新时间早于创建，未到争领断言；同登记库重复run本来就禁止。
- inSecond仅顺序准备/读取切环境，真正并发必须独立Node各自env。
## Active findings
- none; reviewed checkpoint gap only。
## 源码锚点（最多 5 个）
1. `test/lead-runtime.test.ts` — 两个运行争同一规划/inSecond/second创建日期。
## 修改白名单
- `test/lead-runtime.test.ts`
- max_modified_files: `1`
## 明确非目标
- 不改生产/真实时钟，不绕过时间或创建保护，不F03/真实调用。
## 定向验证（最多 5 条）
1. `node --test --test-timeout=30000 --test-name-pattern="两个运行争同一规划" test/lead-runtime.test.ts`
2. `git diff --check`
## 禁止验证
- 不types/旧矩阵/全量/UI/build/真实模型。
## 已知基线失败
- 当前该测试未来时间夹具FAIL，不声称生产争领失败。
## 单次执行预算
- budget_mode: `prompt_soft`
- soft_timebox_minutes: `20`
- soft_call_limit: `12`
- runner_limit_reference: `none`
- max_correction_rounds: `1`
- on_budget_stop: `return partial + checkpoint; do not claim completed or blocked`
## 停止条件
- 需生产修改另建合同，超一次纠偏保存partial。
## 精简 Implementation Report（固定格式）
- outcome: completed / partial / blocked
- handoff: checkpoint
- stop_reason: none / soft_budget / scope_conflict
- workspace_branch: 当前路径/分支
- changed_files: 单测试
- completed_scope: 跨工作台验证
- remaining_gaps: 真实生产/F03
- anchors_touched: 时间夹具/争领
- verification: latest_code_covered: yes/no
- active_findings: 仅实际事实
- scope_or_baseline_notes: 仅测试，不造Task通过
