# Execution Capsule — TASK-028 / attempt-18
- handoff_contract: `1`
- capsule_schema: `2`
- dispatch_state: `CLOSED`
- planning_source: `docs/tasks/TASK-028.md`
- task_id: `TASK-028`
- attempt: `18`
- revision_reason: `initial`
- priority: `P1`
- difficulty: `High`
- required_planning_lookup: `none`
## 本轮唯一目标
修复正常resume/list/status在死推进器租约尚未到期时误报正在运行/立即可恢复，验证期限后受控恢复原动作。
## 本轮验收切片
- core统一提供等待期限判据，resume拒绝时区分活进程、未到期等待、并发变化后未启动；不能把false当成功或进程仍活。
- CLI list/status显示等待截止与原resume命令，到期后显示可恢复；reconcile仍保留原lease，不主动启动。
- 临时仓库实际死亡Node，正常launch未到期拒绝，CLI反馈准确；到期后受控resume通过原runAutopilot/替身find接回原job，无新start。活进程/终态拒绝不回归。
## 已确认事实（禁止重新推导）
- 17正常launch因死owner租约未到期返回false；resume目前一律声称推进器在跑。CLI progress忽略lease。原action认领和30秒期限保持。
## Active findings
- F-06: 正常恢复拒绝原因错误，需依据最新登记说明等待期限而非声称活进程。
## 源码锚点（最多 5 个）
1. `src/core/autopilot-engine.ts` — resumeAutopilot/engineAlive/reconcileAutopilot。
2. `src/cli/autopilot.ts` — progress/autopilotList/autopilotStatus。
3. `test/autopilot-engine.test.ts` — start/world/受控恢复。
## 修改白名单
- `src/core/autopilot-engine.ts`
- `src/cli/autopilot.ts`
- `test/autopilot-engine.test.ts`
- max_modified_files: `3`
## 明确非目标
- 不改lease领取/期限/停止、权限、基准、默认真实派发，不增加自动重试或新测试专用入口。
## 定向验证（最多 5 条）
1. `node --test --test-name-pattern="租约恢复反馈|受控恢复" test/autopilot-engine.test.ts`
2. `npm run typecheck`
3. `git diff --check`
## 禁止验证
- 不全量/UI/build/真实模型/认证网络，不重复未受影响旧组。
## 已知基线失败
- 源码确认F-06；未运行失败基线。
## 单次执行预算
- budget_mode: `prompt_soft`
- soft_timebox_minutes: `20`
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
