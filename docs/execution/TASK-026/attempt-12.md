# Execution Capsule — TASK-026 / attempt-12
- handoff_contract: `1`
- capsule_schema: `2`
- dispatch_state: `CLOSED`
- planning_source: `docs/tasks/TASK-026.md`
- task_id: `TASK-026`
- attempt: `12`
- revision_reason: `initial`
- priority: `P1`
- difficulty: `High`
- required_planning_lookup: `none`
## 本轮唯一目标
让实际显式离线队列报告给出有界、绑定当前Capsule的写集相交诊断，仍保守串行。
## 本轮验收切片
- 只从同一planningSnapshot中的report.dispatchable及当前Capsule精确白名单取证；既有单候选形状/次序、executable=false、活动busy和默认无options报告不变。
- 诊断最多20个合法合同、20个无法解析任务和190对相交；到限明确truncated，不把省略当无冲突。每份合同携task/attempt/路径/fingerprint/files，大小写/Unicode规范化相等或目录前缀为相交。
- 不猜新的共享资源字段，固定parallel=false/sharedResources=unproven；静态不交也不称独占或安全并行。非法/缺失/glob白名单只记未证明，不混入合法合同。
- 真实readHandoffReport临时项目测试覆盖相交/不相交/失效来源/资格过滤/上限，保留默认/候选/预留消费者兼容。
## 已确认事实（禁止重新推导）
- 11离线撤销及09–10终态审计已过；当前preview在首个合法写集直接返回；契约无生成输出/共享资源机器字段。046子任务编译已拒绝大小写/前缀相交，不重复该编译器。
## Active findings
- none
## 源码锚点（最多 5 个）
1. `src/core/task-plan.ts` — OfflineQueuePreview/offlineQueuePreview/readHandoffReport。
2. `src/core/lead-capsule.ts` — compileLeadChildTasks（只读相交规则）。
3. `test/task-plan.test.ts` — readyRepo/contractSpec/legalCapsule/离线授权队列预览。
## 修改白名单
- `src/core/task-plan.ts`
- `test/task-plan.test.ts`
- max_modified_files: `2`
## 明确非目标
- 不新建并行租约/写集授权协议，不解除真实领取/全局串行/父子禁派，不改旧胶囊、历史Review或真实设置/worker。
## 定向验证（最多 5 条）
1. `node --test --test-name-pattern="离线队列写集|离线授权队列预览|离线授权周期预留：race" test/task-plan.test.ts`
2. `npm run typecheck`
3. `git diff --check`
## 禁止验证
- 不全量/UI/build/真实认证模型网络；不重复已覆盖代码未变验证。
## 已知基线失败
- none confirmed
## 单次执行预算
- budget_mode: `prompt_soft`
- soft_timebox_minutes: `20`
- soft_call_limit: `16`
- runner_limit_reference: `none`
- max_correction_rounds: `1`
- on_budget_stop: `return partial + checkpoint; do not claim completed or blocked`
## 停止条件
- 新权限/白名单外/来源不清或一次纠偏仍失败即停止。
## 精简 Implementation Report（固定格式）
- outcome: completed / partial / blocked
- handoff: none / checkpoint
- stop_reason: none / soft_budget / scope_conflict
- workspace_branch: 绝对路径/分支
- changed_files: 实际路径
- completed_scope: 实际诊断
- remaining_gaps: 真实缺口
- anchors_touched: 实际符号
- verification: 命令与latest_code_covered
- active_findings: 实际finding
- scope_or_baseline_notes: 真实边界
