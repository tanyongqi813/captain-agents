# Execution Capsule — TASK-045 / attempt-03
- handoff_contract: `1`
- capsule_schema: `2`
- dispatch_state: `CLOSED`
- planning_source: `docs/tasks/TASK-045.md`
- task_id: `TASK-045`
- attempt: `03`
- revision_reason: `checkpoint_resume`
- priority: `P1`
- difficulty: `High`
- required_planning_lookup: `none`
## 本轮唯一目标
原session明确缺失时，显式离线路径使用同一新胶囊和已核验候选启动唯一新任务。
## 本轮验收切片
- 新offlinePlanningFallback默认关闭并要求原离线替身依赖；只在缺session且原任务归属/终态/补丁/不可变base/预算已核验时回退，快照校验后复用已含候选的原专用工作树，不reset/clean。
- action.planning持久化原job回退来源，严格结构校验，starting先存后start；mode retry交同一新Capsule全文。找到新token任务后只认领，不重复start；回退不能返回原job或不同工作树/选手。
- 实际flow假审查及自有Node观察全文和候选文件；post-start注入错误后再step接回唯一新job。补丁变化/快照损坏不触发start，未确认启动无证据仍owner。
## 已确认事实（禁止重新推导）
- 01–02原会话和flow接线已过；当前缺session拒绝。readAutopilotPatch验证存储哈希、assertAutopilotWorktree验证base；不必重建或回滚现有候选副本。
- 028正式依赖/基准仍未过，仅显式替身协议，不启用真实startByDispatch。
## Active findings
- none
## 源码锚点（最多 5 个）
1. `src/core/autopilot-engine.ts` — startPlanningAction/AutopilotDeps。
2. `src/core/autopilot.ts` — planning类型与parseRun绑定。
3. `test/lead-runtime.test.ts` — world/自动复审续原会话。
4. `src/core/autopilot-worktree.ts` — readAutopilotPatch/capture/assert（只读）。
## 修改白名单
- `src/core/autopilot-engine.ts`
- `src/core/autopilot.ts`
- `test/lead-runtime.test.ts`
- max_modified_files: `3`
## 明确非目标
- 不换选手名单/权限/安全模板，不实现真实供应商回退或多次重试，不重建工作树，不改flow。
## 定向验证（最多 5 条）
1. `node --test --test-timeout=30000 --test-name-pattern="缺会话离线回退|自动复审续原会话接实际flow" test/lead-runtime.test.ts`
2. `npm run typecheck`
3. `git diff --check`
## 禁止验证
- 不重跑028矩阵/全量/UI/build或真实认证模型网络。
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
- stop_reason: none / soft_budget / scope_conflict
- workspace_branch: 当前路径/分支
- changed_files: 白名单实际修改
- completed_scope: 缺session离线回退
- remaining_gaps: 损坏session/退避/生产基准与集成
- anchors_touched: startPlanningAction/parseRun
- verification: latest_code_covered: yes/no
- active_findings: 实际发现
- scope_or_baseline_notes: 自有Node不是供应商通道
