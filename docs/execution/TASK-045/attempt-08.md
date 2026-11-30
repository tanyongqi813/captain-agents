# Execution Capsule — TASK-045 / attempt-08
- handoff_contract: `1`
- capsule_schema: `2`
- dispatch_state: `CLOSED`
- planning_source: `docs/tasks/TASK-045.md`
- task_id: `TASK-045`
- attempt: `08`
- revision_reason: `initial`
- priority: `P1`
- difficulty: `High`
- required_planning_lookup: `none`
## 本轮唯一目标
把正常correct复审→发布领取→原会话/缺失回退执行→独立复审接通，外部发布与worker用显式服务适配器，默认仍关闭。
## 本轮验收切片
- 正常FlowDeps correction服务必须配齐start/find能力；缺少服务保持原拒绝。统一消费者复用028事务/claim/保存窗口，历史offline包装保持兼容，不新增offline标志。
- 正常执行保留原session优先/缺失回退/有界退避恢复，实际worker收新Capsule全文；成功执行继续reviewing而不是机械needs_owner。
- 当前CLAIMED来源仅在同归属claim与指针精确核对后可用于只读复审；证据包使用当前Capsule而非旧origin。真实发布与Git基准门不变。
- 两条完整实际Node替身流（原session/缺失回退）到独立accept/验收，非真实模型/收费；冷发布断点不重派，预算和角色保持。
## 已确认事实（禁止重新推导）
- 02820–21的项目持久领取、冷认领及停止释放有最新证据；F03仅冻结真实基准和启用。
- 正常flow目前仅offlineCorrection可消费，执行后统一owner；leadPacket误用旧origin，readyTask不能读取当前CLAIMED，需要同owner受控只读来源。
## Active findings
- none
## 源码锚点（最多 5 个）
1. `src/core/lead-runtime.ts` — makeLeadDecision/consumeOfflineLeadCorrectionLocked/assertLeadOrigin/leadPacket。
2. `src/core/autopilot-flow.ts` — FlowDeps/stepFlowReview。
3. `src/core/autopilot-engine.ts` — depsOf/startPlanningActionLocked。
4. `test/lead-runtime.test.ts` — world/原session与回退测试。
## 修改白名单
- `src/core/lead-runtime.ts`
- `src/core/autopilot-flow.ts`
- `src/core/autopilot-engine.ts`
- `test/lead-runtime.test.ts`
- max_modified_files: `4`
## 明确非目标
- 不启真实发布/模型网络，不新增Git/ref策略，不改真实供应商会话协议，不解除正式依赖。
## 定向验证（最多 5 条）
1. `node --test --test-name-pattern="正常修正闭环|自动复审续原会话|缺会话离线回退" test/lead-runtime.test.ts`
2. `npm run typecheck`
3. `git diff --check`
## 禁止验证
- 不全量/UI/build/真实模型网络，不重复028旧矩阵。
## 已知基线失败
- none confirmed
## 单次执行预算
- budget_mode: `prompt_soft`
- soft_timebox_minutes: `08`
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
