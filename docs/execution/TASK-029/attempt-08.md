# Execution Capsule — TASK-029 / attempt-08
- handoff_contract: `1`
- capsule_schema: `2`
- dispatch_state: `CLOSED`
- planning_source: `docs/tasks/TASK-029.md`
- task_id: `TASK-029`
- attempt: `08`
- revision_reason: `changes_requested`
- priority: `P1`
- difficulty: `High`
- required_planning_lookup: `none`
## 本轮唯一目标
修复审查指出的多候选只尝试首个备选：队列换人不占用节点retry额度，全部总预算与失败/退出/空补丁/网络/政策核查保持。
## 本轮验收切片
- 三候选真实替身顺序尝试，第三位实际收到原Capsule，最终用尽才owner；队列有界且原节点retry上限不变。
- 总次数或分钟不足时不派下一位，不重置已有预算或退次数。
## 已确认事实（禁止重新推导）
- 07已有正常configured队列与冷认领证据。本轮仅修flow消费计数，不改供应商或默认启用门。
## Active findings
- F-18：handoff误用canRetry并递增node.retries，导致第二次候选切换永远拒绝。
## 源码锚点（最多 5 个）
1. `src/core/autopilot-flow.ts` — handoff分支。
2. `test/lead-runtime.test.ts` — 正常多候选回退。
## 修改白名单
- `src/core/autopilot-flow.ts`
- `test/lead-runtime.test.ts`
- max_modified_files: `2`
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
