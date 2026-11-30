# Execution Capsule — TASK-028 / attempt-20
- handoff_contract: `1`
- capsule_schema: `2`
- dispatch_state: `CLOSED`
- planning_source: `docs/tasks/TASK-028.md`
- task_id: `TASK-028`
- attempt: `20`
- revision_reason: `initial`
- priority: `P1`
- difficulty: `High`
- required_planning_lookup: `none`
## 本轮唯一目标
实现项目级持久claim/lease并绑定现有发布和执行，验“发布领取→启动断点→冷恢复原job→终态”完整流程，不另造测试专用入口。
## 本轮验收切片
- 实际owner发布与五制品同一journal原子保存claim及reserved期限；旧无owner/无claim事务兼容，默认真实发布仍拒绝。
- claim含项目实址、登记库实址摘要、run/created/review/origin/目标Capsule；读坏记录/错归属/跨库拒绝。未终结claim保守阻止新事务，期限不释放归属或预算。
- 正常消费者核claim；原执行适配器使用同一消费接口，prepared同owner可续约，starting/running仅凭原action/job认领，未知不重派。终态按已验证原job保存ended；同项目锁与原动作锁保留。
- 自有Node实际落盘后断点，两冷消费者只接原job/start1；终态后lease ended，错误登记库/身份/坏claim拒绝且不改账。
## 已确认事实（禁止重新推导）
- Journal原子写并有pending恢复/历史，现有发布owner仅参与publicationId hash。19已有action→docs→run锁顺序。
- F03未决只限制真实基准/启用；默认关闭开发允许。原离线适配器仍用于外部worker替身，无新offline开关。
## Active findings
- none
## 源码锚点（最多 5 个）
1. `src/core/planning-transaction.ts` — Journal/commitPlanningFiles/parseJournal。
2. `src/core/lead-capsule.ts` — publicationId/publishLeadCorrection。
3. `src/core/autopilot-engine.ts` — stepAutopilot/startPlanningActionLocked。
4. `test/lead-runtime.test.ts` — world/唯一启动登记冷恢复。
## 修改白名单
- `src/core/planning-transaction.ts`
- `src/core/lead-capsule.ts`
- `src/core/autopilot-engine.ts`
- `test/lead-runtime.test.ts`
- max_modified_files: `4`
## 明确非目标
- 不实现跨run强制转移/并行队列，不改变F03或真实发布门，不把记录视为真实运行授权，不自动提交部署。
## 定向验证（最多 5 条）
1. `node --test --test-name-pattern="项目持久领取|唯一启动登记由真实假进程|绑定收据消费者" test/lead-runtime.test.ts`
2. `node --test test/planning-transaction.test.ts`
3. `npm run typecheck`
4. `git diff --check`
## 禁止验证
- 不全量/UI/build/真实模型网络，不重复已通过无影响旧组。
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
