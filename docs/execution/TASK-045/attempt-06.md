# Execution Capsule — TASK-045 / attempt-06
- handoff_contract: `1`
- capsule_schema: `2`
- dispatch_state: `CLOSED`
- planning_source: `docs/tasks/TASK-045.md`
- task_id: `TASK-045`
- attempt: `06`
- revision_reason: `checkpoint_resume`
- priority: `P1`
- difficulty: `High`
- required_planning_lookup: `none`
## 本轮唯一目标
明确process_error且原进程退出、候选未变时，离线限一次恢复新任务。
## 本轮验收切片
- 显式offlinePlanningRecovery与原离线替身开关配合；只failed/process_error/非零exit/ended且有效pid已退出，worker/setup/排队进程也不活才恢复。manual/timed_out/stalled、未知退出/仍活不恢复。
- 原attempt保存失败jobs/patch/usage，再持久新token/attempt、node.retries+1及一秒后restart意图；依既有预算/MAX_RETRIES最多一次。
- 启动前再次核对同项目/新Capsule/快照/候选及旧任务退出；沿用同专用工作树，新任务得全文。重复step只认领；候选变化硬停，不reset/clean。
- 真实临时自有Node非零退出后新Node读全文/原候选，第二次异常不再恢复；手动停止记录不恢复。
## 已确认事实（禁止重新推导）
- job有process_error/exit/ended及pid；没有可靠session损坏字段，不解析错误文字。
- 01–05接口已过，实际供应商仍关闭，正式基准/租约不解除。
## Active findings
- none
## 源码锚点（最多 5 个）
1. `src/core/autopilot-engine.ts` — startPlanningAction终态/启动。
2. `src/core/autopilot.ts` — planning结构/parseRun/canRetry。
3. `test/lead-runtime.test.ts` — world/next。
4. `src/core/platform.ts` — stillRunning（只读）。
## 修改白名单
- `src/core/autopilot-engine.ts`
- `src/core/autopilot.ts`
- `test/lead-runtime.test.ts`
- max_modified_files: `3`
## 明确非目标
- 不猜session损坏，不恢复手动/超时/权限/未知启动，不改真实模板或Git基准。
## 定向验证（最多 5 条）
1. `node --test --test-timeout=30000 --test-name-pattern="规划进程异常恢复" test/lead-runtime.test.ts`
2. `npm run typecheck`
3. `git diff --check`
## 禁止验证
- 不重跑旧矩阵/全量/UI/build或真实认证网络模型。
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
- 白名单外/真实权限/一次纠偏仍失败停止。
## 精简 Implementation Report（固定格式）
- outcome: completed / partial / blocked
- handoff: checkpoint
- stop_reason: none / scope_conflict
- workspace_branch: 当前路径/分支
- changed_files: 实际白名单
- completed_scope: process_error唯一恢复
- remaining_gaps: 供应商/基准/集成/session证据
- anchors_touched: startPlanningAction/parseRun
- verification: latest_code_covered: yes/no
- active_findings: 实际发现
- scope_or_baseline_notes: 仅显式离线
