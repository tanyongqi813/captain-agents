# Execution Capsule — TASK-026 / attempt-02
- handoff_contract: `1`
- capsule_schema: `2`
- dispatch_state: `CLOSED`
- planning_source: `docs/tasks/TASK-026.md`
- task_id: `TASK-026`
- attempt: `02`
- revision_reason: `initial`
- priority: `P1`
- difficulty: `High`
- required_planning_lookup: `none`
## 本轮唯一目标
离线预览接现有运行/任务登记的严格只读观察，只用真实登记收窄草案，不再仅信自报activeTasks。
## 本轮验收切片
- 现有listAutopilots/listJobs(false)与非隐藏登记目录清单对账；坏JSON/丢文件/符号链接/未知项目或repo错配拒绝候选，不能因旧列表静默跳过坏项而误判空闲。
- 记录重复读取一致才接受观察；任何项目有活动run或queued/running job均保守串行busy，不改变原登记、不修lost或停止进程。
- 已用尝试/秒数只展示选定项目run的历史登记合计，明确budgetScope=unbound，不能据此伪装授权周期预算已绑定；input.used仍草案条件。
- 现有readHandoffReport实际消费观察；临时createAutopilot原run活动/终态、手工临时普通job/损坏登记及跨项目repo绑定证明，默认报告不读运行源或改格式。
## 已确认事实（禁止重新推导）
- 01预览始终executable=false，登记repo绑定/当前dispatchable/精确写集已接；不扩授权或领取。
- listJobs(false)会跳过坏JSON，listAutopilots会跳过缺run文件，需清单对账；不能把两列表空当健康。
## Active findings
- none
## 源码锚点（最多 5 个）
1. `src/core/task-plan.ts` — readHandoffReport显式离线入口。
2. `src/core/queue-observation.ts` — 新增严格只读登记观察。
3. `test/task-plan.test.ts` — 临时home/readyRepo合法文档。
4. `src/core/autopilot.ts` — listAutopilots/isActiveState/aiAttempts；只读。
5. `src/core/job.ts` — listJobs(false)；只读。
## 修改白名单
- `src/core/task-plan.ts`
- `src/core/queue-observation.ts`
- `test/task-plan.test.ts`
- max_modified_files: `3`
## 明确非目标
- 不修登记/跑进程/保存授权/领取/预算周期绑定/费用推断/并行或公平，不解除正式依赖。
## 定向验证（最多 5 条）
1. `node --test --test-name-pattern="离线授权队列预览" test/task-plan.test.ts`
2. `npm run typecheck`
3. `git diff --check`
## 禁止验证
- 不全量/UI/build/真实网络模型认证。
## 已知基线失败
- none；当前观察来源仍为草案自报。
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
