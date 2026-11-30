# Execution Capsule — TASK-026 / attempt-16
- handoff_contract: `1`
- capsule_schema: `2`
- dispatch_state: `CLOSED`
- planning_source: `docs/tasks/TASK-026.md`
- task_id: `TASK-026`
- attempt: `16`
- revision_reason: `initial`
- priority: `P1`
- difficulty: `High`
- required_planning_lookup: `none`
## 本轮唯一目标
接通显式离线的同意来源绑定→权威重验→原预留/run/实际Node→预算或撤销收尾→终态审计整合链。
## 本轮验收切片
- 给既有offline_fixture epoch可选绑定consent(id/fingerprint)，纳入原scope指纹和checksum；创建、预留、绑定、permit均权威读同意与当前项目/政策/期限/撤销，scope必须精确一致，不能扩大。旧无绑定fixture兼容，不成为普通生产旁路。
- 每份consent最多一个epoch，冷重复同输入认同一epoch，不以新epoch重置预算；异项目或内容拒绝，不删除/退款。记录view.enabled=false/activation=blocked不变，helper只接受显式offline_fixture。
- 使用专门桥创建范围、实际临时仓库/原API预留及唯一run、自有Node；验证自然结束/预算截止/记录撤销后的下一step归属停止，冷认领/终态审计/预扣不变。错误指纹/过期/范围变化/政策禁用/项目变更/坏记录在准入前拒绝。
- 不宣称跨同意/epoch/项目原子事务；每阶段重验，撤销在snapshot准入之后仍按下一step与原deadline收尾，不能承诺瞬时取消。
## 已确认事实（禁止重新推导）
- 13–15已过非执行记录和专门IPC，06–11已有实际Node/冷认领/截止/终态审计/撤销接口；12诊断不能授权并行。当前无consent到epoch绑定。
## Active findings
- none
## 源码锚点（最多 5 个）
1. `src/core/queue-consent.ts` — readQueueConsents/项目和policy校验。
2. `src/core/offline-queue.ts` — Epoch/scope/create/reserve/bind/permit。
3. `src/core/autopilot-engine.ts` — stepOfflineQueue/end（只读消费者）。
4. `app/main/autopilot-bridge.ts` — queueConsentActions（只读消费者）。
5. `test/task-plan.test.ts` — readyRepo/离线周期终态与执行夹具。
## 修改白名单
- `src/core/queue-consent.ts`
- `src/core/offline-queue.ts`
- `test/task-plan.test.ts`
- max_modified_files: `3`
## 明确非目标
- 不新造token/租约/授权层，不接UI/真实worker/网络/密钥，不把blocked记录升级生产许可，不解除正式依赖或并行。
## 定向验证（最多 5 条）
1. `node --test --test-name-pattern="同意绑定离线整链" test/task-plan.test.ts`
2. `node --test --test-name-pattern="离线授权周期预留：race|离线预留绑定运行：cold|离线周期终态：done" test/task-plan.test.ts`
3. `npm run typecheck`
4. `git diff --check`
## 禁止验证
- 不全量/UI/build/真实调用，不重跑未影响通过矩阵。
## 已知基线失败
- none confirmed
## 单次执行预算
- budget_mode: `prompt_soft`
- soft_timebox_minutes: `22`
- soft_call_limit: `20`
- runner_limit_reference: `none`
- max_correction_rounds: `1`
- on_budget_stop: `return partial + checkpoint; do not claim completed or blocked`
## 停止条件
- 白名单外/新权限/来源不清或一次纠偏仍失败停止，保存真实partial。
## 精简 Implementation Report（固定格式）
- outcome: completed / partial / blocked
- handoff: none / checkpoint
- stop_reason: none / soft_budget / scope_conflict
- workspace_branch: 绝对路径/分支
- changed_files: 实际路径
- completed_scope: 实际端到端范围
- remaining_gaps: 真实缺口
- anchors_touched: 实际符号
- verification: 命令与latest_code_covered
- active_findings: 实际finding
- scope_or_baseline_notes: 不声称生产启用
