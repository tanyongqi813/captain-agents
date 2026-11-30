# Execution Capsule — TASK-046 / attempt-15
- handoff_contract: `1`
- capsule_schema: `2`
- dispatch_state: `CLOSED`
- planning_source: `docs/tasks/TASK-046.md`
- task_id: `TASK-046`
- attempt: `15`
- revision_reason: `changes_requested`
- priority: `P1`
- difficulty: `High`
- required_planning_lookup: `none`
## 本轮唯一目标
正常子review返回correct后自动完成自身一次新Capsule/领取/实际新全文执行/再次独立复审，兄弟结果与共享预算保持，含冷事务重放。
## 本轮验收切片
- 仅同run/token/角色/专用副本/真实终结job/当前候选与Capsule绑定的实际correct触发；不从异常散文生成代码返工。
- 原子保存旧Capsule CLOSED、独立CHANGES_REQUESTED Review、仅本子current_attempt+1与新CLAIMED Capsule；复用compileLeadCapsules继承锚点/白名单/预算，不改兄弟Spec/Capsule/已接受文件。
- 保留旧job/补丁/Review历史，最多一次子correct；全集团调用/分钟/用量预算不重置。新合格worker在新专用副本实际收到新全文并继承该子未接受候选，不声称未测的供应商原session续接。
- 冷发布中断只恢复同一子next attempt，未知不重派/不退款，第三轮或最低预算不足停止。真实双子中第二子返工，第一子已过证据字节不变。
## 已确认事实（禁止重新推导）
- 12–13正常双子与共享预算/隔离/独立汇合已过，F-15 resolved，不能重做旧层代替本缺口。
- 父协调Run使用kind=split原项目持有权；原受控继续标记私有，普通发布不能借此越权。
## Active findings
- F-16：通用派发闸门拒绝，需要实际owner绑定编译入口；沿用14全功能一次纠偏上限。
## 源码锚点（最多 5 个）
1. `src/core/split-execution.ts` — 正常correct与历史操作消费者。
2. `src/core/autopilot.ts` — 严格历史/当前attempt/共享调用schema。
3. `src/core/planning-transaction.ts` — 子correct实际证据与原事务。
4. `src/core/split-join.ts` — 全部历史job退出及当前汇合快照。
5. `test/lead-runtime.test.ts` — 正常子correct/一次界限/真实冷事务。
## 修改白名单
- `src/core/split-execution.ts`
- `src/core/lead-capsule.ts`
- `src/core/planning-transaction.ts`
- `test/lead-runtime.test.ts`
- max_modified_files: `4`
## 明确非目标
- 不恢复未知供应商session、不扩大费用/网络/密钥授权，不开放并行/F03/真实启用，不改其他任务。
## 定向验证（最多 5 条）
1. `node --test --test-name-pattern="正常子任务返工" test/lead-runtime.test.ts`
2. `node --test --test-name-pattern="正常独立子执行" test/lead-runtime.test.ts`
3. `npm run typecheck`
4. `node --test test/planning-transaction.test.ts`
5. `git diff --check`
## 禁止验证
- 不真实模型/网络/收费，不重复已覆盖未变session或UI层。
## 已知基线失败
- none confirmed
## 单次执行预算
- budget_mode: `prompt_soft`
- soft_timebox_minutes: `25`
- soft_call_limit: `30`
- runner_limit_reference: `none`
- max_correction_rounds: `1`
- on_budget_stop: `return partial + checkpoint; do not claim completed or blocked`
## 停止条件
- 未知身份、source变化、范围或一次纠偏失败，保存真实partial，不放宽类型或断言。
## 精简 Implementation Report（固定格式）
- outcome: completed / partial / blocked
- handoff: none / checkpoint
- stop_reason: none / soft_budget
- workspace_branch: 实际分支和绝对路径
- changed_files: 实际路径
- completed_scope: 真实正常行为
- remaining_gaps: 未完验收
- anchors_touched: 实际符号
- verification: latest_code_covered
- active_findings: 实际结论
- scope_or_baseline_notes: 未改变真实权限
