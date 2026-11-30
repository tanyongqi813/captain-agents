# Execution Capsule — TASK-028 / attempt-16
- handoff_contract: `1`
- capsule_schema: `2`
- dispatch_state: `CLOSED`
- planning_source: `docs/tasks/TASK-028.md`
- task_id: `TASK-028`
- attempt: `16`
- revision_reason: `checkpoint_resume`
- priority: `P1`
- difficulty: `High`
- required_planning_lookup: `none`
## 本轮唯一目标
历史发布结果不能让已过期的运行保存新决定或预留启动。
## 本轮验收切片
- 真实临时run经假写手/审查发布A后，B关闭A胶囊，未保存A的消费者拒绝且run字节不变；历史makeLeadDecision仍可只读返回A。
- 已保存A决定/预留后B发布，重复消费只返原决定且run不变；实际step拒绝过期Capsule，find/start均不触及，总job2和HEAD不变。
- 若复现未保存消费者接回过期制品，保存前核对编译新胶囊仍是当前物理CLAIMED内容；不限制纯历史结果读取，不改生产入口。
## 已确认事实（禁止重新推导）
- 15历史归档已过；consume目前makeLeadDecision后直接updateAutopilot，engine另有当前Capsule资格门。
- 原dirty属于已授权028，保留所有既有hunk。真实publish关闭，F03未决。
## Active findings
- none; 继续15新增历史消费整合检查点，复现缺陷须记录独立finding。
## 源码锚点（最多 5 个）
1. `src/core/lead-runtime.ts` — consumeOfflineLeadCorrectionLocked/makeLeadDecision。
2. `src/core/autopilot-engine.ts` — startPlanningAction（只读）。
3. `test/lead-runtime.test.ts` — world/next及启动登记。
## 修改白名单
- `src/core/lead-runtime.ts`
- `test/lead-runtime.test.ts`
- max_modified_files: `2`
## 明确非目标
- 不改历史事务/租约层、真实模板、Git基准或启动通道。
## 定向验证（最多 5 条）
1. `node --test --test-timeout=30000 --test-name-pattern="历史收据与运行" test/lead-runtime.test.ts`
2. `npm run typecheck` — 仅生产改动时。
3. `git diff --check`
## 禁止验证
- 不重跑15历史存储/04–14旧矩阵、全量、UI、build或真实调用。
## 已知基线失败
- none confirmed
## 单次执行预算
- budget_mode: `prompt_soft`
- soft_timebox_minutes: `20`
- soft_call_limit: `18`
- runner_limit_reference: `none`
- max_correction_rounds: `1`
- on_budget_stop: `return partial + checkpoint; do not claim completed or blocked`
## 停止条件
- 白名单外/一次纠偏仍失败则停止，保留真实partial。
## 精简 Implementation Report（固定格式）
- outcome: completed / partial / blocked
- handoff: checkpoint
- stop_reason: none / soft_budget / scope_conflict
- workspace_branch: 当前路径与分支
- changed_files: 白名单实际修改
- completed_scope: 历史到运行整合
- remaining_gaps: 正式基准/启用
- anchors_touched: consume与新测试
- verification: latest_code_covered: yes/no
- active_findings: 实际发现才记录
- scope_or_baseline_notes: 历史结果不是启动资格
