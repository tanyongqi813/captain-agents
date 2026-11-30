# Execution Capsule — TASK-028 / attempt-08
- handoff_contract: `1`
- capsule_schema: `2`
- dispatch_state: `CLOSED`
- planning_source: `docs/tasks/TASK-028.md`
- task_id: `TASK-028`
- attempt: `08`
- revision_reason: `changes_requested`
- priority: `P1`
- difficulty: `High`
- required_planning_lookup: `none`
## 本轮唯一目标
显式离线修正决定保存时预留唯一执行action，engine真正消费启动意图与任务证据，崩溃不重复start。
## 本轮验收切片
- 同一run/token绑定review决定、候选、CLAIMED指纹与下一执行token；默认07仍交owner，不复活终态。
- 四文件不可拆：类型校验/预留/engine消费者/实际假进程一起验证；prepared才允许start，先落starting；starting无证据回交而非重派。
- start与find返回的真实任务记录核对run/token/角色；物理制品和当前指针核验，不将历史决定当新启动权限。
- 实际临时run+假进程启动后模拟未写回，独立冷Node按find接回，不再次启动；无显式离线依赖拒绝。
## 已确认事实（禁止重新推导）
- 07绑定收据/保存已过；当前engine缺下一执行资格，普通publish仍03拒绝。
- 终态不复活，不重置预算，不借F03缺失阻止替身开发。
## Active findings
- `F-02`: 唯一启动意图未被实际启动/恢复消费。
## 源码锚点（最多 5 个）
1. `src/core/autopilot.ts` — AutopilotAction/assertRun。
2. `src/core/lead-runtime.ts` — consumeOfflineLeadCorrection。
3. `src/core/autopilot-engine.ts` — recover/depsOf。
4. `test/lead-runtime.test.ts` — world/next。
## 修改白名单
- `src/core/autopilot.ts`
- `src/core/lead-runtime.ts`
- `src/core/autopilot-engine.ts`
- `test/lead-runtime.test.ts`
- max_modified_files: `4`
## 明确非目标
- 不选择新执行器、不接真实模板、不生产启用或Git基准；不自动期限接管，不声称045完成。
## 定向验证（最多 5 条）
1. `node --test --test-timeout=30000 --test-name-pattern="唯一启动登记" test/lead-runtime.test.ts`
2. `npm run typecheck`
3. `git diff --check`
## 禁止验证
- 不重跑04–07旧矩阵/全量/UI/build/真实模型。
## 已知基线失败
- 原correct旧组合与生产拒绝门不同，不改旧断言。
## 单次执行预算
- budget_mode: `prompt_soft`
- soft_timebox_minutes: `20`
- soft_call_limit: `18`
- runner_limit_reference: `none`
- max_correction_rounds: `1`
- on_budget_stop: `return partial + checkpoint; do not claim completed or blocked`
## 停止条件
- 需真实凭据或白名单外则partial；一次纠偏仍失败停止。
## 精简 Implementation Report（固定格式）
- outcome: completed / partial / blocked
- handoff: checkpoint
- stop_reason: none / soft_budget / scope_conflict
- workspace_branch: 当前路径/分支
- changed_files: 四白名单
- completed_scope: 实际启动登记消费
- remaining_gaps: F02生产/期限规则/F03
- anchors_touched: action/consume/recover
- verification: latest_code_covered: yes/no
- active_findings: F02范围
- scope_or_baseline_notes: 仅替身，不造整Task通过
