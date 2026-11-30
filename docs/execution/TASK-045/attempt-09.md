# Execution Capsule — TASK-045 / attempt-09
- handoff_contract: `1`
- capsule_schema: `2`
- dispatch_state: `CLOSED`
- planning_source: `docs/tasks/TASK-045.md`
- task_id: `TASK-045`
- attempt: `09`
- revision_reason: `changes_requested`
- priority: `P1`
- difficulty: `High`
- required_planning_lookup: `none`
## 本轮唯一目标
仅修F08冷发布重放测试脚本的JS字符串转义，实际证明发布退出73后双冷只启动一次，不改生产。
## 本轮验收切片
- 生成source中的appendFile one换行使用正确JS序列化，保留全部目标退出73/双冷/start1/任务数/次数/真实worker清理断言。
- 正常源码与两条已通过session/fallback完整链保持；不以types代替冷恢复证明。
## 已确认事实（禁止重新推导）
- 08生产四工程types通过；两实际完整链2/2 PASS11.178秒；能力缺失拒绝通过。
- 冷例当前生成raw换行导致Node语法失败/退出1，尚未到目标退出73。本批一次纠偏已用，不重复08长会话。
## Active findings
- F-08: test/lead-runtime.test.ts冷发布重放source的one换行语法错误；实际运行失败，不能称冷重放通过。
## 源码锚点（最多 5 个）
1. `test/lead-runtime.test.ts` — 正常修正闭环：发布落盘后实际退出，双冷消费者只启动同一任务一次。
2. `src/core/lead-runtime.ts` — consumeLeadCorrectionLocked（只读）。
3. `src/core/autopilot-engine.ts` — startPlanningActionLocked（只读）。
## 修改白名单
- `test/lead-runtime.test.ts`
- max_modified_files: `1`
## 明确非目标
- 不改生产实现/真实门/断言/默认权限，不重跑已覆盖未变session/fallback组。
## 定向验证（最多 5 条）
1. `node --test --test-name-pattern="正常修正闭环：发布落盘" test/lead-runtime.test.ts`
2. `git diff --check`
## 禁止验证
- 不全量/UI/build/真实网络；源码未改不重复types或原通过组。
## 已知基线失败
- 冷发布重放1项FAIL4.464秒（与能力拒绝共2项），生成JS语法错误，目标73变1。
## 单次执行预算
- budget_mode: `prompt_soft`
- soft_timebox_minutes: `09`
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
