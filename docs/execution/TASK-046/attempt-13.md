# Execution Capsule — TASK-046 / attempt-13
- handoff_contract: `1`
- capsule_schema: `2`
- dispatch_state: `CLOSED`
- planning_source: `docs/tasks/TASK-046.md`
- task_id: `TASK-046`
- attempt: `13`
- revision_reason: `changes_requested`
- priority: `P1`
- difficulty: `High`
- required_planning_lookup: `none`
## 本轮唯一目标
只修F-15：集团释放必须重读确认当前Run终态，旧快照不产生释放权。
## 本轮验收切片
- 锁内当前真实Run仍活跃时返回false且journal字节不变，不因外部旧stopped参数释放。
- 实际completed/停止收尾仍依真实job退出证明释放，正常完整双子链及预算坏匹配保护保持。
## 已确认事实（禁止重新推导）
- 12五条新正常链通过，但新增旧快照反例FAIL；types不能代替恢复安全。
- 原普通correct claim分支已经重读状态，当前仅split分支漏查，不加新token/租约或重试层。
## Active findings
- F-15: split集团分支重读Run后缺当前终态判定。
## 源码锚点（最多 5 个）
1. `src/core/planning-transaction.ts` — recoverEndedProjectClaimLocked split branch。
2. `test/lead-runtime.test.ts` — 正常独立子执行旧快照/完整/预算。
## 修改白名单
- `src/core/planning-transaction.ts`
- `test/lead-runtime.test.ts`
- max_modified_files: `2`
## 明确非目标
- 不改12其他状态机、共享预算或正常服务，不借此开放真实派发/基准或自动重试。
## 定向验证（最多 5 条）
1. `node --test --test-name-pattern="正常独立子执行：旧终态快照|正常独立子执行：双子|正常独立子执行：共享分钟" test/lead-runtime.test.ts`
2. `npm run typecheck`
3. `git diff --check`
## 禁止验证
- 不重复12未变全组，不真实网络/模型/收费/部署。
## 已知基线失败
- F-15反例1/1 FAIL2.750秒。
## 单次执行预算
- budget_mode: `prompt_soft`
- soft_timebox_minutes: `12`
- soft_call_limit: `12`
- runner_limit_reference: `none`
- max_correction_rounds: `1`
- on_budget_stop: `return partial + checkpoint; do not claim completed or blocked`
## 停止条件
- 需要扩大生产文件或一次纠偏仍失败，保存真实partial。
## 精简 Implementation Report（固定格式）
- outcome: completed / partial / blocked
- handoff: none / checkpoint
- stop_reason: none / soft_budget
- workspace_branch: 绝对路径和分支
- changed_files: 实际路径
- completed_scope: 实际修复
- remaining_gaps: 剩余验收
- anchors_touched: 实际符号
- verification: latest_code_covered
- active_findings: 实际结论
- scope_or_baseline_notes: 无权限扩大
