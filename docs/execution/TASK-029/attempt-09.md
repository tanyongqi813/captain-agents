# Execution Capsule — TASK-029 / attempt-09
- handoff_contract: `1`
- capsule_schema: `2`
- dispatch_state: `CLOSED`
- planning_source: `docs/tasks/TASK-029.md`
- task_id: `TASK-029`
- attempt: `09`
- revision_reason: `changes_requested`
- priority: `P1`
- difficulty: `High`
- required_planning_lookup: `none`
## 本轮唯一目标
仅修F-19两处测试：次数预算从创建时选择short真实预设，不修改预设数值；授权拒绝匹配现有精确文案。
## 本轮验收切片
- 全部三候选/次数与分钟上限/原重试0断言保留。
- 重跑失败的attempts与switch两项；其他通过且源码未变不重跑。
## 已确认事实（禁止重新推导）
- 08生产改动已过三候选、分钟上限及正常冷接等8项，四工程types/diff通过。
## Active findings
- F-19：long预设不能改；旧授权错误文案匹配过期。
## 源码锚点（最多 5 个）
1. `test/lead-runtime.test.ts` — 正常多候选attempts和有序离线switch。
## 修改白名单
- `test/lead-runtime.test.ts`
- max_modified_files: `1`
## 明确非目标
- 不改供应商启动模板、不从散文分类、不启网络收费，不代答F03，不改桌面UI。
## 定向验证（最多 5 条）
1. `node --test --test-name-pattern="正常多候选回退|正常有序回退|有序写手离线回退 (switch|exhausted|budget-after)" test/lead-runtime.test.ts`
2. `npm run typecheck`
3. `git diff --check`
## 禁止验证
- 不调用真实模型/网络，不重复无影响旧矩阵。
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
- 来源并发/真实授权边界或白名单不足保留partial。
## 精简 Implementation Report（固定格式）
- outcome: completed / partial / blocked
- handoff: none / checkpoint
- stop_reason: none / soft_budget
- workspace_branch: 绝对路径与分支
- changed_files: 实际文件
- completed_scope: 正常能力
- remaining_gaps: 实际缺口
- anchors_touched: 实际符号
- verification: latest_code_covered
- active_findings: 实际结论
- scope_or_baseline_notes: 无真实启用
