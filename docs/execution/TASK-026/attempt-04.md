# Execution Capsule — TASK-026 / attempt-04
- handoff_contract: `1`
- capsule_schema: `2`
- dispatch_state: `CLOSED`
- planning_source: `docs/tasks/TASK-026.md`
- task_id: `TASK-026`
- attempt: `04`
- revision_reason: `initial`
- priority: `P1`
- difficulty: `High`
- required_planning_lookup: `none`
## 本轮唯一目标
将显式离线周期唯一预留绑定实际临时run，生产引擎强制拒绝该run执行，冷恢复只认领不重复建。
## 本轮验收切片
- 新run离线归属字段绑定epoch/request/原Capsule来源，必须leadReview/网络关闭，创建沿既有政策/readyTask/Git基准；engine.step在动作前拒绝离线run，无find/start/worker。
- 全局周期锁内重验源/期限/登记busy/显式选手与审查者范围，保存preparing+选择绑定再createAutopilot；unknown preparing无run不得盲重建。
- 创建run后账本未保存异常时，下一冷消费者从真实listAutopilots按归属精确认领，唯一run/预算不重复；不同选手选择/损坏/源变/未提交起点拒绝。
- 四文件为已在Spec声明的不可拆类型/强制闸/消费者/测试原子例外，不真实启用或创建执行者进程。
## 已确认事实（禁止重新推导）
- 046完整AC剩领取/预算/汇合，运行绑定是先决；旧activateFlowSplit只是同Task内部节点，不可冒充独立子Task。
- 02603已有false预留与预算预扣；本批不把false收据改运行许可，不改实际秒数结算/释放退款。
## Active findings
- none
## 源码锚点（最多 5 个）
1. `src/core/offline-queue.ts` — 周期读取/预留消费。
2. `src/core/autopilot.ts` — createAutopilot/归属校验。
3. `src/core/autopilot-engine.ts` — stepAutopilot强制拒绝。
4. `test/task-plan.test.ts` — 临时真实文档/冷Node。
5. `src/core/dispatch.ts` — assertCapsuleInStart；只读。
## 修改白名单
- `src/core/offline-queue.ts`
- `src/core/autopilot.ts`
- `src/core/autopilot-engine.ts`
- `test/task-plan.test.ts`
- max_modified_files: `4`
## 明确非目标
- 不启用真实队列/worker，不退款/释放/自动处理未知准备，不绕起点，不声称完整领取或046可运行。
## 定向验证（最多 5 条）
1. `node --test --test-name-pattern="离线预留绑定运行" test/task-plan.test.ts`
2. `npm run typecheck`
3. `git diff --check`
## 禁止验证
- 不旧预览/旧02603矩阵/全量/UI/build/真实模型网络。
## 已知基线失败
- none；false预留当前未绑定run。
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
- completed_scope: 最终通知汇总与消费
- remaining_gaps: 其他失败分类/通知/正式依赖
- anchors_touched: 通知出箱/实际flow整合
- verification: latest_code_covered: yes/no
- active_findings: none
- scope_or_baseline_notes: 不真实联网
