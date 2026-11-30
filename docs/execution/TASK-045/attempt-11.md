# Execution Capsule — TASK-045 / attempt-11
- handoff_contract: `1`
- capsule_schema: `2`
- dispatch_state: `CLOSED`
- planning_source: `docs/tasks/TASK-045.md`
- task_id: `TASK-045`
- attempt: `11`
- revision_reason: `initial`
- priority: `P1`
- difficulty: `High`
- required_planning_lookup: `none`
## 本轮唯一目标
补齐045 AC4正常发布服务数据流的限流与进程故障有界恢复证据，不新增恢复层。
## 本轮验收切片
- 将原有离线限流/进程恢复测试保留，并增加正常发布服务变体，正常变体不含offlinePlanning*标志。
- 明确notStarted仅一次退避，unknown/错token不重发；process_error有界一次恢复，manual/仍活拒绝；实际新Node观察新Capsule与原候选，不改旧结果/次数断言。
- 只运行新增正常组，不重跑未变旧离线组或types；如果发现生产问题先保存独立finding，不借此单测试合同改生产。
## 已确认事实（禁止重新推导）
- 08正常session/fallback两链已到accept/完成，09正常冷重放F08 resolved，10正常政策/预算及冷认领6项已过。
- AC4目前仅旧offline标志路径有证据；正常映射恢复能力需要独立验证，不能用旧证据假冒新集成。
## Active findings
- none
## 源码锚点（最多 5 个）
1. `test/lead-runtime.test.ts` — 规划限流退避/规划进程异常恢复。
2. `src/core/autopilot-engine.ts` — normal/recoveryEnabled/backoffEnabled（只读）。
## 修改白名单
- `test/lead-runtime.test.ts`
- max_modified_files: `1`
## 明确非目标
- 不改生产/类型/默认门，不改老组断言，不从异常文本造真实供应商分类。
## 定向验证（最多 5 条）
1. `node --test --test-name-pattern="正常恢复边界" test/lead-runtime.test.ts`
2. `git diff --check`
## 禁止验证
- 不重跑旧组/types/full/UI/build/真实网络。
## 已知基线失败
- none confirmed
## 单次执行预算
- budget_mode: `prompt_soft`
- soft_timebox_minutes: `11`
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
