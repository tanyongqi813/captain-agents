# Execution Capsule — TASK-028 / attempt-27

- handoff_contract: `1`
- capsule_schema: `2`
- dispatch_state: `CLOSED`
- planning_source: `docs/tasks/TASK-028.md`
- task_id: `TASK-028`
- attempt: `27`
- revision_reason: `changes_requested`
- priority: `P1`
- difficulty: `High`
- required_planning_lookup: `none`

## 本轮唯一目标
修正 快照绑定、冷重读与精确脏文件边界 的复审缺口。

## 本轮验收切片
保持快照读写共用序列化字节限制。常规脏文件豁免仅允许当前 Capsule。平台事务文件须验证项目、当前运行的领取租约和 Capsule，锁文件须验证当前锁持有者。在同一项目锁内核验并执行最终脏文件检查，仅对核验通过、未被 Git 跟踪的普通平台状态文件单独放行。归属不明、内容变化或其他脏文件均拒绝。覆盖合法放行、同名异常拒绝及无关脏文件拒绝。

## 已确认事实（禁止重新推导）
原定向用例通过，尚未覆盖本轮复审缺口。

## Active findings
- `F-13`: 保持快照读写共用序列化字节限制。常规脏文件豁免仅允许当前 Capsule。平台事务文件须验证项目、当前运行的领取租约和 Capsule，锁文件须验证当前锁持有者。在同一项目锁内核验并执行最终脏文件检查，仅对核验通过、未被 Git 跟踪的普通平台状态文件单独放行。归属不明、内容变化或其他脏文件均拒绝。覆盖合法放行、同名异常拒绝及无关脏文件拒绝。

## 源码锚点（最多 5 个）
1. `src/core/planning-snapshot.ts::readPlanningSnapshot`
2. `test/lead-runtime.test.ts` — 增补边界断言。

## 修改白名单
- `src/core/planning-snapshot.ts`
- `src/core/autopilot-engine.ts`
- `src/core/dispatch.ts`
- `test/lead-runtime.test.ts`
- max_modified_files: `4`

## 明确非目标
不开放生产服务或真实模型，不改变正式依赖。

## 定向验证（最多 5 条）
1. `node --test --test-name-pattern='正常纠偏|快照尺寸' test/lead-runtime.test.ts`
2. `npm run typecheck`
3. `git diff --check`

## 禁止验证
不运行全量测试、UI、构建或真实外部调用。

## 已知基线失败
源码复审确认 F-13，尚未新增复现用例。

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
