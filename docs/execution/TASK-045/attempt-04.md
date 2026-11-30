# Execution Capsule — TASK-045 / attempt-04
- handoff_contract: `1`
- capsule_schema: `2`
- dispatch_state: `CLOSED`
- planning_source: `docs/tasks/TASK-045.md`
- task_id: `TASK-045`
- attempt: `04`
- revision_reason: `checkpoint_resume`
- priority: `P1`
- difficulty: `High`
- required_planning_lookup: `none`
## 本轮唯一目标
完成03缺会话回退最后结构断言的真实验证，不重写已实施生产逻辑。
## 本轮验收切片
- test现有parseRun(bad)缺id，改为parseRun(bad,bad.id)；先证明合法run能解析，再证明把fallback改为新job违反原来源绑定。
- 仅运行缺会话离线回退定点，必须完整通过候选/快照拒绝、实际新Node全文/候选、启动后错误接回一次、job3/HEAD与最后来源结构断言。
## 已确认事实（禁止重新推导）
- 03一次纠偏已用：快照先读再capture、生产types通过；最终1/2 FAIL6.982秒，仅末尾parseRun缺id，非生产finding。
- 原会话flow正向保持PASS，其他默认门未改。真实通道仍关闭，正式依赖/基准未解除。
## Active findings
- none; 续真实测试调用检查点，不制造生产finding。
## 源码锚点（最多 5 个）
1. `test/lead-runtime.test.ts` — 缺会话离线回退测试末尾。
2. `src/core/autopilot.ts` — parseRun(value,id)/规划回退来源校验（只读）。
## 修改白名单
- `test/lead-runtime.test.ts`
- max_modified_files: `1`
## 明确非目标
- 不改生产/放宽断言，不重做回退层或启动状态。
## 定向验证（最多 5 条）
1. `node --test --test-timeout=30000 --test-name-pattern="缺会话离线回退" test/lead-runtime.test.ts`
2. `git diff --check`
## 禁止验证
- 不重跑已覆盖最终生产的types、旧原会话/028矩阵、全量/UI/build或真实调用。
## 已知基线失败
- 上述定点目前FAIL：parseRun缺第二参数导致目录名校验先拒绝，未命中回退来源断言。
## 单次执行预算
- budget_mode: `prompt_soft`
- soft_timebox_minutes: `10`
- soft_call_limit: `8`
- runner_limit_reference: `none`
- max_correction_rounds: `1`
- on_budget_stop: `return partial + checkpoint; do not claim completed or blocked`
## 停止条件
- 新生产finding/白名单外停止，另建实现合同；一次纠偏仍失败停止。
## 精简 Implementation Report（固定格式）
- outcome: completed / partial / blocked
- handoff: checkpoint
- stop_reason: none / scope_conflict
- workspace_branch: 当前路径/分支
- changed_files: 测试
- completed_scope: 回退末尾验证
- remaining_gaps: 正式依赖/重试退避
- anchors_touched: parseRun调用
- verification: latest_code_covered: yes/no
- active_findings: none
- scope_or_baseline_notes: 不把03失败历史改通过
