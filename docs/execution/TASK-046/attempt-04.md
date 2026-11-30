# Execution Capsule — TASK-046 / attempt-04
- handoff_contract: `1`
- capsule_schema: `2`
- dispatch_state: `CLOSED`
- planning_source: `docs/tasks/TASK-046.md`
- task_id: `TASK-046`
- attempt: `04`
- revision_reason: `changes_requested`
- priority: `P1`
- difficulty: `High`
- required_planning_lookup: `none`
## 本轮唯一目标
修复临时登记隔离和稳定子ID与既有六位入口不兼容。
## 本轮验收切片
- 新父子关系入口测试在任何ensureHome/addProject前沿用本文件既有模式保存process.env.XAGENTS_HOME、设c.home、t.after恢复；严禁真实~/.xagents/提权。addProject第三参数{}已补保持。
- 子ID从相同稳定摘要映射现有六位数字范围（例如100000+摘要模900000）；原碰撞检查拒绝，不探号/自动换ID/改已有制品，不扩大readyTask/autopilot/通知正则。
- 定点真实临时文档证明readTaskPlan/readDispatchCapsule/readyTask同拒绝，旧契约正例保持；稳定/碰撞/子关系测试证明生成ID符合实际入口六位范围，输入不变。
## 已确认事实（禁止重新推导）
- 03生产readTaskPlan已复用splitRelations，但新测试未通过：首缺addProject参数，一次纠偏后锁写真实home被EPERM拒绝；未成功写项目登记，不申请提权。
- readyTask、autopilot两处、owner-notifications实际限制1–6数字；01生成可达29数字，不能只靠task-plan宽正则称兼容。
## Active findings
- `F-01`: 稳定子ID超过实际运行入口六位限制。
- `F-02`: 新入口测试未切临时XAGENTS_HOME。
## 源码锚点（最多 5 个）
1. `test/task-plan.test.ts` — 父子关系派发入口及现有353/392附近临时home模式。
2. `src/core/lead-capsule.ts` — compileLeadChildTasks ids。
3. `test/lead-capsule.test.ts` — 独立子任务稳定/碰撞/关系。
## 修改白名单
- `test/task-plan.test.ts`
- `src/core/lead-capsule.ts`
- `test/lead-capsule.test.ts`
- max_modified_files: `3`
## 明确非目标
- 不改03生产task-plan规则，不放宽ID入口、不写真实home、不接磁盘发布。
## 定向验证（最多 5 条）
1. `node --test --test-name-pattern="父子关系派发入口|契约齐全时任务" test/task-plan.test.ts`
2. `node --test --test-name-pattern="独立子任务|父子关系消费" test/lead-capsule.test.ts`
3. `npm run typecheck`
4. `git diff --check`
## 禁止验证
- 不全量/UI/build/旧矩阵/真实认证模型，不提权修测试。
## 已知基线失败
- 新入口测试FAIL EPERM真实home锁，必须先修隔离再运行。
## 单次执行预算
- budget_mode: `prompt_soft`
- soft_timebox_minutes: `15`
- soft_call_limit: `12`
- runner_limit_reference: `none`
- max_correction_rounds: `1`
- on_budget_stop: `return partial + checkpoint; do not claim completed or blocked`
## 停止条件
- 白名单外/一次纠偏仍失败停止；不得越过finding。
## 精简 Implementation Report（固定格式）
- outcome: completed / partial / blocked
- handoff: checkpoint
- stop_reason: none / scope_conflict
- workspace_branch: 当前路径/分支
- changed_files: 实际白名单
- completed_scope: F01/F02纠正
- remaining_gaps: 发布/预算/汇合
- anchors_touched: ids与隔离夹具
- verification: latest_code_covered: yes/no
- active_findings: F01/F02 resolved/unresolved
- scope_or_baseline_notes: 不覆盖03失败
