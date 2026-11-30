# Execution Capsule — TASK-026 / attempt-13
- handoff_contract: `1`
- capsule_schema: `2`
- dispatch_state: `CLOSED`
- planning_source: `docs/tasks/TASK-026.md`
- task_id: `TASK-026`
- attempt: `13`
- revision_reason: `initial`
- priority: `P1`
- difficulty: `High`
- required_planning_lookup: `none`
## 本轮唯一目标
建立默认不执行的队列同意范围持久记录及专门桌面动作消费者，不接真实队列。
## 本轮验收切片
- 专门record动作必须单个严格参数、confirmed=true、request UUID、完整scope（projects/concurrency/attempts/minutes/writers/reviewers/expires/stopOnError=true），非普通SettingsPatch；项目repo由登记解析，不接受传入路径。
- 原子锁内最多64份历史/单文件256KiB，不淘汰；冻结项目实址/角色/预算/期限，checksum与严格schema，默认缺记录返回enabled=false，坏记录拒绝而非当空；同request同内容冷幂等、不同拒绝，撤销永久且重复不变，无退款重派。
- 专门桥实际消费核心记录/read/revoke，所有结果enabled=false/activation=blocked，绝不调用start/worker/网络或写config；本批无IPC暴露/UI开关，后续另合同接线。
## 已确认事实（禁止重新推导）
- SettingsPatch/core写设置与桌面settingsPatch已拒绝未知字段。autopilotActions仅单任务start/stop；无队列授权字段。11仅offline_fixture撤销，不能升级生产授权。
## Active findings
- none
## 源码锚点（最多 5 个）
1. `src/core/settings.ts` — readSettings/policy（只读）。
2. `src/core/project.ts` — findProject（只读项目实址）。
3. `src/core/fsx.ts` — withLock/writeJson（只读）。
4. `app/main/autopilot-bridge.ts` — 独立queueConsentActions消费者。
5. `test/autopilot-desktop.test.ts` — world/桥测试。
## 修改白名单
- `src/core/queue-consent.ts`
- `app/main/autopilot-bridge.ts`
- `test/autopilot-desktop.test.ts`
- max_modified_files: `3`
## 明确非目标
- 不改设置/真实派发/离线epoch权限，不启IPC/UI，不声称正式依赖/公平并行/撤销运行整链通过。
## 定向验证（最多 5 条）
1. `node --test --test-name-pattern="队列同意" test/autopilot-desktop.test.ts`
2. `npm run typecheck`
3. `git diff --check`
## 禁止验证
- 不全量/UI/build/真实凭据模型网络，不重复未影响旧矩阵。
## 已知基线失败
- none confirmed
## 单次执行预算
- budget_mode: `prompt_soft`
- soft_timebox_minutes: `20`
- soft_call_limit: `18`
- runner_limit_reference: `none`
- max_correction_rounds: `1`
- on_budget_stop: `return partial + checkpoint; do not claim completed or blocked`
## 停止条件
- 白名单外/新权限/来源不清/一次纠偏仍失败停止。
## 精简 Implementation Report（固定格式）
- outcome: completed / partial / blocked
- handoff: none / checkpoint
- stop_reason: none / soft_budget / scope_conflict
- workspace_branch: 绝对路径/分支
- changed_files: 实际路径
- completed_scope: 实际记录/桥范围
- remaining_gaps: 真实缺口
- anchors_touched: 实际符号
- verification: 命令与latest_code_covered
- active_findings: 实际finding
- scope_or_baseline_notes: 不授权真实启用
