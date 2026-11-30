# Execution Capsule — TASK-029 / attempt-03
- handoff_contract: `1`
- capsule_schema: `2`
- dispatch_state: `CLOSED`
- planning_source: `docs/tasks/TASK-029.md`
- task_id: `TASK-029`
- attempt: `03`
- revision_reason: `initial`
- priority: `P1`
- difficulty: `High`
- required_planning_lookup: `none`
## 本轮唯一目标
最终求助通知消费持久写手队列的受控汇总，实际离线证明成功换人无通知、候选用尽单事件单次成功投递。
## 本轮验收切片
- 通知只保存最多6个经现有名单解析的候选及固定process_error分类，不复制模型日志/路径/自由note。
- 终态汇总区分候选用尽与预算/安全停止；旧无队列通知格式保持。
- 实际flow switch/exhausted接本地通知账本与假sender，重复step/同步/并发消费不重复成功投递。
## 已确认事实（禁止重新推导）
- 02网络安全九项通过；writerQueue已有固定outcomes，ownerEvent仅最终生成。
- 既有通知消费者按事件锁/TTL/退避投递；回包成功但落盘前退出仍可能同事件重投，不承诺网络exactly-once。
## Active findings
- none
## 源码锚点（最多 5 个）
1. `src/core/owner-notifications.ts` — NoticeSource/syncNotices/ownerNoticeText。
2. `test/lead-runtime.test.ts` — 实际有序写手离线回退switch/exhausted。
3. `test/owner-notifications.test.ts` — 安全格式与旧通知。
## 修改白名单
- `src/core/owner-notifications.ts`
- `test/lead-runtime.test.ts`
- `test/owner-notifications.test.ts`
- max_modified_files: `3`
## 明确非目标
- 不真实发送，不改候选政策/重试预算/flow状态机，不声称整Task通过。
## 定向验证（最多 5 条）
1. `node --test --test-name-pattern="有序写手离线回退 (switch|exhausted)$" test/lead-runtime.test.ts`
2. `node --test --test-name-pattern="汇总|固定正文|后来连接|并发消费者" test/owner-notifications.test.ts`
3. `npm run typecheck`
4. `git diff --check`
## 禁止验证
- 不全量/build/窗口/真实网络模型。
## 已知基线失败
- none；当前最终通知没有队列摘要。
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
