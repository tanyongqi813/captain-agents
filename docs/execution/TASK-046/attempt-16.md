# Execution Capsule — TASK-046 / attempt-16
- handoff_contract: `1`
- capsule_schema: `2`
- dispatch_state: `CLOSED`
- planning_source: `docs/tasks/TASK-046.md`
- task_id: `TASK-046`
- attempt: `16`
- revision_reason: `changes_requested`
- priority: `P1`
- difficulty: `High`
- required_planning_lookup: `none`
## 本轮唯一目标
只修F-17：旧Capsule关闭断言读取dispatch_state；重新完成此前被断言阻断的正向子correct验收。
## 本轮验收切片
- 保留completed/原兄弟attempt01/当前子attempt02/历史/6次共享调用与9次累计/7实际请求/旧副本不变/新正文实际收到/HEAD不变全部断言。
- 仅改测试属性名；不改生产、不弱化断言，不重复已过冷事务与第二次correct限制组。
## 已确认事实（禁止重新推导）
- 12–13正常双子与共享预算/隔离/独立汇合已过，F-15 resolved，不能重做旧层代替本缺口。
- 父协调Run使用kind=split原项目持有权；原受控继续标记私有，普通发布不能借此越权。
## Active findings
- F-17：旧Capsule断言误读status。
## 源码锚点（最多 5 个）
1. `test/lead-runtime.test.ts` — 正常独立子返工：只推进被纠正子任务。
## 修改白名单
- `test/lead-runtime.test.ts`
- max_modified_files: `1`
## 明确非目标
- 不恢复未知供应商session、不扩大费用/网络/密钥授权，不开放并行/F03/真实启用，不改其他任务。
## 定向验证（最多 5 条）
1. `node --test --test-name-pattern="正常独立子返工：只推进" test/lead-runtime.test.ts`
2. `git diff --check`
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
