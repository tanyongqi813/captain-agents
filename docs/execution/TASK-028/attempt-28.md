# Execution Capsule — TASK-028 / attempt-28

- handoff_contract: `1`
- capsule_schema: `2`
- dispatch_state: `CLOSED`
- planning_source: `docs/tasks/TASK-028.md`
- task_id: `TASK-028`
- attempt: `28`
- revision_reason: `changes_requested`
- priority: `P1`
- difficulty: `High`
- required_planning_lookup: `none`

## 本轮唯一目标
将纠偏派发使用的锁文件绑定到本次实际获取的锁实例。

## 本轮验收切片
当前校验只检查 PID、启动时间和非空 token，并未与 withLock 本次获取的 token 比对。首次采样前被替换且之后保持不变的 owner.json 仍能通过。请使用取锁时的权威凭证核对同一锁实例，并验证首次采样前替换 token 时零启动。

## 已确认事实（禁止重新推导）
保留现有事务租约核验、快照大小限制和脏文件准入。

## Active findings
- `F-14`: 当前校验只检查 PID、启动时间和非空 token，并未与 withLock 本次获取的 token 比对。首次采样前被替换且之后保持不变的 owner.json 仍能通过。请使用取锁时的权威凭证核对同一锁实例，并验证首次采样前替换 token 时零启动。

## 源码锚点（最多 5 个）
1. `src/core/fsx.ts` — withLock 获取的真实 token。
2. `src/core/autopilot-engine.ts` — 项目锁与派发校验。
3. `test/lead-runtime.test.ts` — 首次采样前替换 token。

## 修改白名单
- `src/core/fsx.ts`
- `src/core/autopilot-engine.ts`
- `test/lead-runtime.test.ts`
- max_modified_files: `3`

## 明确非目标
不开放生产服务或真实模型，不改变正式依赖。

## 定向验证（最多 5 条）
1. `node --test --test-name-pattern='正常纠偏|快照尺寸' test/lead-runtime.test.ts`
2. `npm run typecheck`
3. `git diff --check`

## 禁止验证
不运行全量测试、UI、构建或真实外部调用。

## 已知基线失败
源码复审确认 F-14，尚未新增复现用例。

## 单次执行预算
- budget_mode: `prompt_soft`
- soft_timebox_minutes: `30`
- soft_call_limit: `18`
- runner_limit_reference: `none`
- max_correction_rounds: `1`
- on_budget_stop: `return partial + checkpoint; do not claim completed or blocked`

## 停止条件
需要扩大修改范围或放宽现有准入时保存检查点。

## 精简 Implementation Report（固定格式）
- outcome: `completed | partial | blocked`
- handoff: `none | checkpoint`
- stop_reason: 记录停止原因
- workspace_branch: 记录工作区与分支
- changed_files: 列出改动文件
- completed_scope: 记录已完成范围
- remaining_gaps: 记录剩余缺口
- anchors_touched: 列出代码锚点
- verification: `latest_code_covered`
  逐条记录命令、PASS/FAIL/NOT_RUN 与最新代码是否已覆盖。
- active_findings: 记录发现项状态
- scope_or_baseline_notes: 记录范围或基线变化
