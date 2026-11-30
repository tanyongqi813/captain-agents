# Execution Capsule — TASK-028 / attempt-17
- handoff_contract: `1`
- capsule_schema: `2`
- dispatch_state: `CLOSED`
- planning_source: `docs/tasks/TASK-028.md`
- task_id: `TASK-028`
- attempt: `17`
- revision_reason: `initial`
- priority: `P1`
- difficulty: `High`
- required_planning_lookup: `none`
## 本轮唯一目标
在正常推进器入口接入持久执行权期限与令牌栅栏，明确死推进器的冷接管边界，不新增offline专用入口。
## 本轮验收切片
- run可选engineLease(token/at/until)，旧登记兼容；固定30秒期限仅控制推进器接管，不是worker运行截止。正常runAutopilot原锁内领取、循环续期/核令牌、终态仅己方清理；旧所有者丢令牌不得再step或写用时/清新所有者。
- 活推进器无论期限是否过期都不可抢占；已死推进器在期限前拒绝，期限后锁内只一新owner接管。原action/token/job认领保留，不因lease到期重派/退款。launch正常入口同一检查，stop清租约；clock回退拒绝，不拿到线当可杀进程。
- 实际正常runAutopilot替身验证未到期/活但过期/死且过期/令牌被替换、旧登记和现有并发恢复。无真实模型/网络，不移除F03基准门，不称项目CLAIMED整体租约/整Task通过。
## 已确认事实（禁止重新推导）
- 正常runAutopilot/launch当前只有PID和进程活性检查，run已有原子update锁、action锁/持久动作token；inProcess已防同进程重复，不能重造该保护。F03只冻结真实重规划发布/基准，不阻止普通推进器默认路径安全实现。
## Active findings
- none
## 源码锚点（最多 5 个）
1. `src/core/autopilot.ts` — AutopilotRun/assertRun/updateAutopilot。
2. `src/core/autopilot-engine.ts` — runAutopilot/launchAutopilotEngine/markLost/stopAutopilot。
3. `test/autopilot-engine.test.ts` — start/world/现有并发恢复。
## 修改白名单
- `src/core/autopilot.ts`
- `src/core/autopilot-engine.ts`
- `test/autopilot-engine.test.ts`
- max_modified_files: `3`
## 明确非目标
- 不改planning事务格式/历史、未决Git基准或生产重规划门，不把推进器lease当Capsule项目唯一归属、停止任意worker或瞬时硬截止证明。
## 定向验证（最多 5 条）
1. `node --test --test-name-pattern="推进器租约|同一个进程里两个推进器|已有动作的并发恢复" test/autopilot-engine.test.ts`
2. `npm run typecheck`
3. `git diff --check`
## 禁止验证
- 不全量/UI/build/真实模型/认证网络；已过覆盖代码未变不重复。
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
