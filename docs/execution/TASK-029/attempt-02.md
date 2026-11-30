# Execution Capsule — TASK-029 / attempt-02
- handoff_contract: `1`
- capsule_schema: `2`
- dispatch_state: `CLOSED`
- planning_source: `docs/tasks/TASK-029.md`
- task_id: `TASK-029`
- attempt: `02`
- revision_reason: `changes_requested`
- priority: `P1`
- difficulty: `High`
- required_planning_lookup: `none`
## 本轮唯一目标
网络副作用未知时禁止有序换人，不以空补丁代替无副作用证明。
## 本轮验收切片
- flow明确offlineHandoff接受前，run.network或原job.network为true一律owner，不保存新切换action/改变who，不触及start。
- engine消费已预留handoff前再次核run.network和原job.network，防预留后变化；拒绝不调用find/start，不改变候选权限。
- 补run network/原job network/预留后network变化负例，使用临时记录布尔，不真实联网；原switch/changed/exhausted三项保留组合验收。
## 已确认事实（禁止重新推导）
- 01四文件实施后3项PASS8.347秒；复审network负例1/1 FAIL2.497秒，network=true仍acted预留换人。仅临时标记，无新worker/网络。
- 候选由平台显式order，model不可改；默认engine不消费handoff，真实授权未增加。
## Active findings
- `F-01`: run/job网络开启时外部副作用未知，当前只核空补丁仍接受换人。
## 源码锚点（最多 5 个）
1. `src/core/autopilot-flow.ts` — stepFlowReview offlineHandoff。
2. `src/core/autopilot-engine.ts` — startWriterHandoff。
3. `test/lead-runtime.test.ts` — 有序写手离线回退。
## 修改白名单
- `src/core/autopilot-flow.ts`
- `src/core/autopilot-engine.ts`
- `test/lead-runtime.test.ts`
- max_modified_files: `3`
## 明确非目标
- 不改run schema/真实网络权限，不放宽独立审查，不接应用候选配置或046发布。
## 定向验证（最多 5 条）
1. `node --test --test-timeout=30000 --test-name-pattern="有序写手离线回退" test/lead-runtime.test.ts`
2. `npm run typecheck`
3. `git diff --check`
## 禁止验证
- 不旧矩阵/全量/UI/build/真实登录模型网络。
## 已知基线失败
- network负例FAIL，不能改预期为acted。
## 单次执行预算
- budget_mode: `prompt_soft`
- soft_timebox_minutes: `15`
- soft_call_limit: `12`
- runner_limit_reference: `none`
- max_correction_rounds: `1`
- on_budget_stop: `return partial + checkpoint; do not claim completed or blocked`
## 停止条件
- 白名单外/一次纠偏仍失败停止。
## 精简 Implementation Report（固定格式）
- outcome: completed / partial / blocked
- handoff: checkpoint
- stop_reason: none / scope_conflict
- workspace_branch: 当前路径/分支
- changed_files: 实际白名单
- completed_scope: F01安全阻断
- remaining_gaps: 其他失败分类/通知/正式依赖
- anchors_touched: handoff两侧网络闸
- verification: latest_code_covered: yes/no
- active_findings: F01 resolved/unresolved
- scope_or_baseline_notes: 不真实联网
