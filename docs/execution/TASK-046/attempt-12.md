# Execution Capsule — TASK-046 / attempt-12
- handoff_contract: `1`
- capsule_schema: `2`
- dispatch_state: `CLOSED`
- planning_source: `docs/tasks/TASK-046.md`
- task_id: `TASK-046`
- attempt: `12`
- revision_reason: `checkpoint_resume`
- priority: `P1`
- difficulty: `High`
- required_planning_lookup: `none`
## 本轮唯一目标
接通正常split发布/集团claim→共享预算→独立子Task依赖串行/专用副本/实际worker与独立复审→原独立汇合/项目验收/终态；默认真实服务缺省仍关闭。
## 本轮验收切片
- 正常显式splitExecution服务代替外部发布/worker边界，不添加offline入口；能力不完整或最少调用/节点预算不足在发布前拒绝。
- 全集团共用原run预算，子写手/审查调用先计数；冷认领原job不重扣，unknown starting不重派。每个子独立Task与状态，依赖未通过不领取。
- 专用子writer/reviewer工作副本仅继承前序已接受快照；非本精确写集变化拒绝；不reset/clean既有副本。接受后有界CAS合并，仅写本子允许文件。
- 正常owner claim保持至集团全部登记worker可证明退出；预算/停止收尾仅本集团job，不伪造子通过、outcome或退款。最后独立汇合/项目验收走10正常消费者。
- 完整双子实际Node链、共享预算不足/到线、兄弟隔离、启动落盘后冷认领/幂等；失败先保存证据，子correct暂不自动扩轮。
## 已确认事实（禁止重新推导）
- 11已通过实际owner发布/子领取与受控原事务继续；10正常独立汇合已可自动最终化。
- F03/真实供应商和正式依赖未解除。只允许显式测试替身，真实默认发布无选项仍拒绝。
## Active findings
- none
## 源码锚点（最多 5 个）
1. `src/core/split-execution.ts` — 新正常集团协调消费者与副本/证据。
2. `src/core/autopilot.ts` — 持久schema/共享计数；`src/core/autopilot-worktree.ts` — 集团专用副本准入。
3. `src/core/autopilot-flow.ts` / `src/core/autopilot-engine.ts` — 正常分支/预算/停止消费者。
4. `src/core/planning-transaction.ts` / `src/core/split-join.ts` — 子终态/集团释放/独立汇合。
5. `test/lead-runtime.test.ts` — 真实双子执行及冷恢复/拒绝。
## 修改白名单
- `src/core/split-execution.ts`
- `src/core/autopilot.ts`
- `src/core/autopilot-worktree.ts`
- `src/core/autopilot-flow.ts`
- `src/core/autopilot-engine.ts`
- `src/core/planning-transaction.ts`
- `src/core/split-join.ts`
- `test/lead-runtime.test.ts`
- max_modified_files: `8`
## 明确非目标
- 不改真实供应商模板/生产基准，不自动提交或部署，不开放并行，不将用户开发授权当真实运行许可。
## 定向验证（最多 5 条）
1. `node --test --test-name-pattern="正常独立子执行" test/lead-runtime.test.ts`
2. `node --test --test-name-pattern="独立子任务汇合|子任务项目持有权" test/lead-runtime.test.ts`
3. `npm run typecheck`
4. `node --test test/planning-transaction.test.ts test/autopilot-record.test.ts`
5. `git diff --check`
## 禁止验证
- 不真实模型/网络/收费，不重跑无影响旧层，不扩大源码授权或人工决定。
## 已知基线失败
- none confirmed
## 单次执行预算
- budget_mode: `prompt_soft`
- soft_timebox_minutes: `25`
- soft_call_limit: `35`
- runner_limit_reference: `none`
- max_correction_rounds: `1`
- on_budget_stop: `return partial + checkpoint; do not claim completed or blocked`
## 停止条件
- 未知身份/启动/工作区冲突或一次纠偏仍失败，保存partial，不放宽断言，不无限续同一长会话。
## 精简 Implementation Report（固定格式）
- outcome: completed / partial / blocked
- handoff: none / checkpoint
- stop_reason: none / soft_budget
- workspace_branch: 实际绝对路径与分支
- changed_files: 实际路径
- completed_scope: 正常消费者真实行为
- remaining_gaps: 真正未完范围
- anchors_touched: 实际符号
- verification: latest_code_covered
- active_findings: 实际finding
- scope_or_baseline_notes: 不冒称正式发布/全任务完成
