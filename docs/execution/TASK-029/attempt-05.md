# Execution Capsule — TASK-029 / attempt-05
- handoff_contract: `1`
- capsule_schema: `2`
- dispatch_state: `CLOSED`
- planning_source: `docs/tasks/TASK-029.md`
- task_id: `TASK-029`
- attempt: `05`
- revision_reason: `checkpoint_resume`
- priority: `P1`
- difficulty: `High`
- required_planning_lookup: `none`
## 本轮唯一目标
把已有有序回退接到正常显式候选配置与CLI，实际正常flow消费，不重做离线层。
## 本轮验收切片
- fallbackWriters只能在明确负责人/独立角色/关网下登记，最多5个，全部当前政策允许且无别名重复；初始写手固定首位。
- configured队列持久化由正常flow和engine消费；未知/活worker/非空补丁等原保护不放宽，旧无configured记录不获真实权限。
- 正常核心配置→明确process_error假记录→handoff→自有Node实际收原正文，未知starting不得重发；CLI实际识别专门参数。
## 已确认事实（禁止重新推导）
- 01–04已经过安全/预算/通知切片；当前真实候选配置没有入口，engine拒绝无offlineWriterHandoff。
## Active findings
- none
## 源码锚点（最多 5 个）
1. `src/core/autopilot.ts` — 启动配置与队列解析。
2. `src/core/autopilot-flow.ts` — handoff决策消费。
3. `src/core/autopilot-engine.ts` — 原启动与冷认领。
4. `src/cli/cli.ts` — 专门候选参数。
5. `test/lead-runtime.test.ts` — 正常有序回退实测。
## 修改白名单
- `src/core/autopilot.ts`
- `src/core/autopilot-flow.ts`
- `src/core/autopilot-engine.ts`
- `src/cli/cli.ts`
- `test/lead-runtime.test.ts`
- max_modified_files: `5`
## 明确非目标
- 不改供应商启动模板、不从散文分类、不启网络收费，不代答F03，不改桌面UI。
## 定向验证（最多 5 条）
1. `node --test --test-name-pattern="正常有序回退" test/lead-runtime.test.ts`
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
