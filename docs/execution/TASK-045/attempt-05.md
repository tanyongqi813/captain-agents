# Execution Capsule — TASK-045 / attempt-05
- handoff_contract: `1`
- capsule_schema: `2`
- dispatch_state: `CLOSED`
- planning_source: `docs/tasks/TASK-045.md`
- task_id: `TASK-045`
- attempt: `05`
- revision_reason: `checkpoint_resume`
- priority: `P1`
- difficulty: `High`
- required_planning_lookup: `none`
## 本轮唯一目标
明确未启动的结构化限流拒绝可离线退避一次，未知启动不得重派。
## 本轮验收切片
- start替身可返回绑定run/token、notStarted:true、kind:rate_limited且jobs空的拒绝；只显式offlinePlanningBackoff接受，不解析异常文字。
- starting先落盘，拒绝再保存同token retry count1/until一秒后与prepared；持久结构严格校验，时间门前不再start，门后最多一次，再拒绝owner。
- 冷重读重试状态、实际自有准入Node输出拒绝，实际执行Node收新全文；重复step不启动第二worker。未知throw仍starting→无find→owner。
## 已确认事实（禁止重新推导）
- 01–04离线执行/回退已过，start返回jobs是现有接口，可加可选refusal保持旧成功返回兼容。
- 真实适配器无此拒绝证据，本轮不接真实供应商；限流识别正则quotaSignal不作为未启动证明。
## Active findings
- none
## 源码锚点（最多 5 个）
1. `src/core/autopilot-engine.ts` — AutopilotDeps.start/startPlanningAction。
2. `src/core/autopilot.ts` — planning类型与parseRun。
3. `test/lead-runtime.test.ts` — world/next。
## 修改白名单
- `src/core/autopilot-engine.ts`
- `src/core/autopilot.ts`
- `test/lead-runtime.test.ts`
- max_modified_files: `3`
## 明确非目标
- 不启真实调用、不自动猜session损坏，不改权限/模板/基准；未知异常不重试。
## 定向验证（最多 5 条）
1. `node --test --test-timeout=30000 --test-name-pattern="规划限流退避" test/lead-runtime.test.ts`
2. `npm run typecheck`
3. `git diff --check`
## 禁止验证
- 不重跑01–04/028旧矩阵、全量/UI/build或真实认证网络模型。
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
- 白名单外/真实权限/一次纠偏仍失败停止。
## 精简 Implementation Report（固定格式）
- outcome: completed / partial / blocked
- handoff: checkpoint
- stop_reason: none / scope_conflict
- workspace_branch: 当前路径/分支
- changed_files: 实际白名单
- completed_scope: 明确未启动退避
- remaining_gaps: 真实适配器/基准/整体验收
- anchors_touched: startPlanningAction/parseRun
- verification: latest_code_covered: yes/no
- active_findings: 实际发现
- scope_or_baseline_notes: 拒绝信号只离线注入
