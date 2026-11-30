# Execution Capsule — TASK-028 / attempt-07
- handoff_contract: `1`
- capsule_schema: `2`
- dispatch_state: `CLOSED`
- planning_source: `docs/tasks/TASK-028.md`
- task_id: `TASK-028`
- attempt: `07`
- revision_reason: `changes_requested`
- priority: `P1`
- difficulty: `High`
- required_planning_lookup: `none`
## 本轮唯一目标
实现显式离线修正消费者，在规划发布后run未保存的窗口按同运行/审查令牌接回并登记原决定，不启动下一worker。
## 本轮验收切片
- 发布请求指纹加入run/token/node/attempt/旧origin绑定；只读重放先于readyTask，但只接受精确收据与旧origin匹配。
- 实际消费者持动作锁重读run，核对候选、review jobs及终态，发布后原子保存决定/changes并交owner；并发同请求幂等、不重派，旧令牌拒绝。
- 发布完成后注入中断、重新读取消费者保存原02；默认生产入口保持拒绝。此批不声称完整租约或自动启动已完成。
## 已确认事实（禁止重新推导）
- 06已定位旧origin资格阻断，05存储重放保持；action锁和run锁分离，不嵌套同一锁。
- 原engine/flow续跑未经本批开启。现有run校验支持token唯一决定及changes审查。
## Active findings
- `F-02`: 收据未绑定运行且发布后决定未保存，实际恢复消费者缺失。
## 源码锚点（最多 5 个）
1. `src/core/lead-capsule.ts` — publishLeadCorrection/replayPlanningFiles。
2. `src/core/lead-runtime.ts` — makeLeadDecision/assertLeadRuntime。
3. `test/lead-runtime.test.ts` — world/next真实离线夹具。
4. `src/core/autopilot.ts` — updateAutopilot/actionLockDir/advance（只读）。
## 修改白名单
- `src/core/lead-capsule.ts`
- `src/core/lead-runtime.ts`
- `test/lead-runtime.test.ts`
- max_modified_files: `3`
## 明确非目标
- 不启真实publish、不自动worker、不改flow/engine/模板；F02启动租约及F03基准仍需后续合同。
- 保留原dirty和06诊断历史；不放宽readyTask或将CLAIMED公开READY。
## 定向验证（最多 5 条）
1. `node --test --test-timeout=30000 --test-name-pattern="绑定收据消费者" test/lead-runtime.test.ts`
2. `node --test --test-timeout=10000 test/lead-publication-safety.test.ts`
3. `npm run typecheck`
4. `git diff --check`
## 禁止验证
- 不重跑04–06旧矩阵/全量/UI/build/真实模型。
## 已知基线失败
- 原correct旧组合未适配生产拒绝门，不改其断言。
## 单次执行预算
- budget_mode: `prompt_soft`
- soft_timebox_minutes: `20`
- soft_call_limit: `20`
- runner_limit_reference: `none`
- max_correction_rounds: `1`
- on_budget_stop: `return partial + checkpoint; do not claim completed or blocked`
## 停止条件
- 需要放宽真实入口或改白名单外则partial，不代答Git授权。
## 精简 Implementation Report（固定格式）
- outcome: completed / partial / blocked
- handoff: checkpoint
- stop_reason: none / soft_budget / scope_conflict
- workspace_branch: 当前路径/分支
- changed_files: 三白名单
- completed_scope: 绑定收据及实际run消费者
- remaining_gaps: F02启动租约/F03
- anchors_touched: replay/publish/consume
- verification: latest_code_covered: yes/no
- active_findings: 实际范围
- scope_or_baseline_notes: 只离线，不标整任务通过
