# Execution Capsule — TASK-026 / attempt-15
- handoff_contract: `1`
- capsule_schema: `2`
- dispatch_state: `CLOSED`
- planning_source: `docs/tasks/TASK-026.md`
- task_id: `TASK-026`
- attempt: `15`
- revision_reason: `changes_requested`
- priority: `P1`
- difficulty: `High`
- required_planning_lookup: `none`
## 本轮唯一目标
修F04统一UI测试桥缺三项必填同意API，保留14真实接线与非执行边界。
## 本轮验收切片
- 只给默认夹具补queueConsentRead/Record/Revoke；read返回enabled=false/activation=blocked空记录，未配置的record/revoke拒绝，不造已保存或执行成功。
- 四工程types恢复；14三handler守卫及白名单逐段复审，不改生产或API可选性，不冒称窗口验收。
## 已确认事实（禁止重新推导）
- 14生产三文件已接线，类型唯一失败TS2322指向test/ui/fixtures.tsx::bridge缺必填方法；13专门动作/core两项通过证据不变。
## Active findings
- `F-04`: 默认桥缺queueConsent三个必填方法。
## 源码锚点（最多 5 个）
1. `test/ui/fixtures.tsx` — bridge默认返回。
2. `app/shared/ipc.ts` — XaBridge（只读）。
3. `app/main/index.ts` — 三handler guard（只读）。
## 修改白名单
- `test/ui/fixtures.tsx`
- max_modified_files: `1`
## 明确非目标
- 不改生产/断言/可选类型/真实调用或UI，不重跑13未变通过测试。
## 定向验证（最多 5 条）
1. `npm run typecheck`
2. `git diff --check`
## 禁止验证
- 不全量/UI/build/真实网络模型，不声称窗口通过。
## 已知基线失败
- types TS2322，F04。
## 单次执行预算
- budget_mode: `prompt_soft`
- soft_timebox_minutes: `5`
- soft_call_limit: `6`
- runner_limit_reference: `none`
- max_correction_rounds: `1`
- on_budget_stop: `return partial + checkpoint; do not claim completed or blocked`
## 停止条件
- 白名单外/并发不清/一次纠偏仍失败停止。
## 精简 Implementation Report（固定格式）
- outcome: completed / partial / blocked
- handoff: none / checkpoint
- stop_reason: none / scope_conflict
- workspace_branch: 绝对路径/分支
- changed_files: 实际路径
- completed_scope: 真实范围
- remaining_gaps: 真实缺口
- anchors_touched: 实际符号
- verification: PASS/FAIL/latest_code_covered
- active_findings: F04 resolved/unresolved
- scope_or_baseline_notes: 边界保持
