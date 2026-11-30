# Execution Capsule — TASK-026 / attempt-03
- handoff_contract: `1`
- capsule_schema: `2`
- dispatch_state: `CLOSED`
- planning_source: `docs/tasks/TASK-026.md`
- task_id: `TASK-026`
- attempt: `03`
- revision_reason: `initial`
- priority: `P1`
- difficulty: `High`
- required_planning_lookup: `none`
## 本轮唯一目标
显式offline_fixture授权周期内持久预算预扣与源指纹绑定的唯一预留，实际消费现有权威预览，默认不执行。
## 本轮验收切片
- 新离线周期保存不可变scope/epoch/草案来源指纹、attempts/minutes预算；每预留明确预扣1次及调用者显式seconds额度，不从历史run/普通job猜费用；额度不是已实际运行用时。
- 同一全局离线周期锁内校验账本/范围/期限/时钟不回退/当前预览/指定候选源指纹，再原子保存预扣+预留；只返回executable=false，未知状态不退额、不启动。
- request幂等同内容返回原只读收据；异内容/另一请求抢同Task拒绝；所有周期有限数量/字节，坏记录不覆盖或当空。无默认授权或真实队列开关。
- 临时home真实文档+两个冷Node并发仅一预留，冷重放不重复扣预算，源变/预算不足/坏账本拒绝且原文不变。
## 已确认事实（禁止重新推导）
- 01–02 readHandoffReport显式草案/当前dispatchable/登记repo/真实忙闲观察可消费，正式依赖未过；预览恒false不是运行许可。
- fsx.withLock/writeJson为既有原子锁写入口；不新造真实派发事务，不改安全模板。
## Active findings
- none
## 源码锚点（最多 5 个）
1. `src/core/offline-queue.ts` — 新离线周期/预留消费者。
2. `test/task-plan.test.ts` — 真实临时文档/冷Node夹具。
3. `src/core/task-plan.ts` — readHandoffReport/OfflineQueueInput；只读。
4. `src/core/fsx.ts` — withLock/writeJson；只读。
5. `src/core/paths.ts` — home路径；只读。
## 修改白名单
- `src/core/offline-queue.ts`
- `test/task-plan.test.ts`
- max_modified_files: `2`
## 明确非目标
- 不真实保存运行授权/创建run/启动任务/关闭或回收预留，不发机器READY；不称实际运行时长/费用记账、并行或公平已实现。
## 定向验证（最多 5 条）
1. `node --test --test-name-pattern="离线授权周期预留" test/task-plan.test.ts`
2. `npm run typecheck`
3. `git diff --check`
## 禁止验证
- 不全量/UI/build/真实网络模型认证。
## 已知基线失败
- none；当前没有授权周期预扣/预留。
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
