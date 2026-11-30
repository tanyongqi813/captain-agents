# Execution Capsule — TASK-045 / attempt-12
- handoff_contract: `1`
- capsule_schema: `2`
- dispatch_state: `CLOSED`
- planning_source: `docs/tasks/TASK-045.md`
- task_id: `TASK-045`
- attempt: `12`
- revision_reason: `initial`
- priority: `P1`
- difficulty: `High`
- required_planning_lookup: `none`
## 本轮唯一目标
正常原session存在但执行适配器明确返回“session不可恢复且未启动”时，持久一次回退并实际完成新worker/独立复审，不从错误散文猜测。
## 本轮验收切片
- start拒绝结构可表达session_unavailable，必须同run/token、notStarted=true、jobs空且当前确为原session续接；项目lease复用refused→prepared，保存原job fallback并删resume，不额外造token/重试层。
- 下一步只同Capsule/候选/权限/预算启动新job，不再次尝试该session；再次拒绝/错绑定/未知/缺notStarted保持starting并回交，不无限重派。
- 实际Node新worker收到新正文、修改候选、独立accept/完成；明确拒绝本身没有worker；原报告/次数不退款，默认真实适配器不自动产生新分类。
## 已确认事实（禁止重新推导）
- 08–11正常完整链、冷唯一、政策预算和有界恢复已过；会话字符串存在不保证可恢复，当前只有rate_limited结构化拒绝。
- Action.planning已有fallback；21项目lease已有已确认未启动refused阶段，可复用，无需新授权/令牌。
## Active findings
- none
## 源码锚点（最多 5 个）
1. `src/core/autopilot-engine.ts` — AutopilotDeps.start/startPlanningActionLocked。
2. `src/core/planning-transaction.ts` — projectClaimLease refused。
3. `test/lead-runtime.test.ts` — 正常修正闭环/normalCorrectionReady。
## 修改白名单
- `src/core/autopilot-engine.ts`
- `src/core/planning-transaction.ts`
- `test/lead-runtime.test.ts`
- max_modified_files: `3`
## 明确非目标
- 不修改供应商/CLI协议或从日志提取分类，不读取真实session/凭据，不启真实发布，不把会话不可恢复等同权限或额度故障。
## 定向验证（最多 5 条）
1. `node --test --test-name-pattern="正常修正闭环：unavailable|正常会话拒绝" test/lead-runtime.test.ts`
2. `npm run typecheck`
3. `git diff --check`
## 禁止验证
- 不重跑无影响旧组/full/UI/build/真实网络。
## 已知基线失败
- none confirmed
## 单次执行预算
- budget_mode: `prompt_soft`
- soft_timebox_minutes: `12`
- soft_call_limit: `16`
- runner_limit_reference: `none`
- max_correction_rounds: `1`
- on_budget_stop: `return partial + checkpoint; do not claim completed or blocked`
## 停止条件
- 白名单外/来源并发不清或一次纠偏仍失败即停止保存partial。
## 精简 Implementation Report（固定格式）
- outcome: completed / partial / blocked
- handoff: none / checkpoint
- stop_reason: none / scope_conflict / soft_budget
- workspace_branch: 绝对路径/分支
- changed_files: 实际路径
- completed_scope: 正常消费者真实范围
- remaining_gaps: 真实缺口
- anchors_touched: 实际符号
- verification: 命令/latest_code_covered
- active_findings: 实际finding
- scope_or_baseline_notes: 不宣称发布/真实运行
