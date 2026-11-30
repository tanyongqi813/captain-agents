# Execution Capsule — TASK-029 / attempt-01
- handoff_contract: `1`
- capsule_schema: `2`
- dispatch_state: `CLOSED`
- planning_source: `docs/tasks/TASK-029.md`
- task_id: `TASK-029`
- attempt: `01`
- revision_reason: `initial`
- priority: `P1`
- difficulty: `High`
- required_planning_lookup: `none`
## 本轮唯一目标
显式离线handoff按平台队列切一位写手并由engine实际消费，不开真实通道。
## 本轮验收切片
- FlowDeps显式offlineHandoff提供1–6唯一有效候选，原写手为首位；不是模型回包字段。engine显式开关及start/find替身齐备才接受，默认owner不变。
- 仅明确handoff、原writer failed/process_error/非零exit/进程已退、绝对空候选/无副作用证据（只读副本核验）才切换；手动/未知/已有改动拒绝。
- run持久队列/index/固定原因结果，保存新token执行action与who同时切换，计预算/node retry上限。只进度切换不ownerEvent；候选用尽或不安全仍owner。
- engine消费handoff action：当前Capsule/空候选/旧任务退出再核，starting先存；find接回唯一新worker，未知启动不重派。实际Node收到原Capsule全文；默认引擎不得消费离线handoff。
## 已确认事实（禁止重新推导）
- 046发布契约等待此前20制品选择，本批不修改；027提供handoff，028/045有稳定离线资格/动作/保存接口，正式依赖不解除。
- shared run schema、flow保存及engine消费必须原子接线，已在Spec声明四主文件例外。
## Active findings
- none
## 源码锚点（最多 5 个）
1. `src/core/autopilot.ts` — run/action/parseRun。
2. `src/core/autopilot-flow.ts` — stepFlowReview。
3. `src/core/autopilot-engine.ts` — depsOf/recover/settle。
4. `test/lead-runtime.test.ts` — world/worker/next。
## 修改白名单
- `src/core/autopilot.ts`
- `src/core/autopilot-flow.ts`
- `src/core/autopilot-engine.ts`
- `test/lead-runtime.test.ts`
- max_modified_files: `4`
## 明确非目标
- 不应用端配置/真实换人，不调用登录额度探测，不推断session损坏或改安全模板，不接046发布。
## 定向验证（最多 5 条）
1. `node --test --test-timeout=30000 --test-name-pattern="有序写手离线回退" test/lead-runtime.test.ts`
2. `npm run typecheck`
3. `git diff --check`
## 禁止验证
- 不旧矩阵/全量/UI/build/真实认证网络模型。
## 已知基线失败
- none confirmed
## 单次执行预算
- budget_mode: `prompt_soft`
- soft_timebox_minutes: `20`
- soft_call_limit: `18`
- runner_limit_reference: `none`
- max_correction_rounds: `1`
- on_budget_stop: `return partial + checkpoint; do not claim completed or blocked`
## 停止条件
- 范围外/一次纠偏仍失败停止，真实权限不推定。
## 精简 Implementation Report（固定格式）
- outcome: completed / partial / blocked
- handoff: checkpoint
- stop_reason: none / scope_conflict
- workspace_branch: 当前路径/分支
- changed_files: 实际白名单
- completed_scope: 有序handoff队列及消费
- remaining_gaps: 更多分类/最终通知/正式依赖
- anchors_touched: flow/engine/run
- verification: latest_code_covered: yes/no
- active_findings: 实际发现
- scope_or_baseline_notes: 平台替身配置非真实授权
