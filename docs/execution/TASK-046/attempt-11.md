# Execution Capsule — TASK-046 / attempt-11
- handoff_contract: `1`
- capsule_schema: `2`
- dispatch_state: `CLOSED`
- planning_source: `docs/tasks/TASK-046.md`
- task_id: `TASK-046`
- attempt: `11`
- revision_reason: `checkpoint_resume`
- priority: `P1`
- difficulty: `High`
- required_planning_lookup: `none`
## 本轮唯一目标
把项目持久持有权与split原20制品发布、实际子Task领取事务接通，为同任务后续预算与执行提供正常接口。
## 本轮验收切片
- 只有同run/created/原审查token/登记库/项目实址/原Capsule绑定的显式owner可取得kind=split claim；普通默认真实发布仍拒绝。
- 同owner按真实关系领取一个子Task，原事务修改该子Spec/Capsule/台账、父源同字节CAS并携持有权；其他任务写集/兄弟/新run不许借用。
- 冷重放同一事务不重建，冲突/错owner/错库失败关闭；有未终结split claim时其他发布拒绝。旧普通claim/无owner草稿兼容。
## 已确认事实（禁止重新推导）
- 028项目claim只绑定单run普通correct，不代表子Task集团租约。
- 04610已有实际独立汇合正常consumer，子领取/预算尚未实现，不能伪造READY。
## Active findings
- none
## 源码锚点（最多 5 个）
1. `src/core/planning-transaction.ts` — ProjectClaim/commitPlanningFiles与受控同owner子事务。
2. `src/core/lead-capsule.ts` — publishLeadSplit owner/原编译收据。
3. `test/lead-runtime.test.ts` — 正常父审查与真实split claim/子领取。
## 修改白名单
- `src/core/planning-transaction.ts`
- `src/core/lead-capsule.ts`
- `test/lead-runtime.test.ts`
- max_modified_files: `3`
## 明确非目标
- 本批不启动子worker、不释放未知claim，不开放真实模型/网络/付费、Git提交或F03基准选择。
## 定向验证（最多 5 条）
1. `node --test --test-name-pattern="子任务项目持有权" test/lead-runtime.test.ts`
2. `node --test test/planning-transaction.test.ts`
3. `npm run typecheck`
4. `git diff --check`
## 禁止验证
- 不重复未变session/旧提示层，不真实探测或安装部署。
## 已知基线失败
- none confirmed
## 单次执行预算
- budget_mode: `prompt_soft`
- soft_timebox_minutes: `25`
- soft_call_limit: `25`
- runner_limit_reference: `none`
- max_correction_rounds: `1`
- on_budget_stop: `return partial + checkpoint; do not claim completed or blocked`
## 停止条件
- 来源并发、未知数据或一次纠偏仍失败保留partial，不放宽断言。
## 精简 Implementation Report（固定格式）
- outcome: completed / partial / blocked
- handoff: none / checkpoint
- stop_reason: none / soft_budget
- workspace_branch: 绝对路径与分支
- changed_files: 实际文件
- completed_scope: 真实消费者
- remaining_gaps: 未完验收
- anchors_touched: 实际符号
- verification: latest_code_covered
- active_findings: 实际结论
- scope_or_baseline_notes: 权限不扩大
