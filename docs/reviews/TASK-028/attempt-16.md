# Review Record — TASK-028 / attempt-16
- handoff_contract: `1`
- task_id: `TASK-028`
- attempt: `16`
- capsule: `docs/execution/TASK-028/attempt-16.md`
- reviewed_at: `2026-10-31`
- verdict: `PASSED_WITH_NOTES`
- reviewer_role: `lead-ai`
## 审查范围
- implementation_report: docs/implementation/TASK-028-attempt-16.md
- diff_scope: 运行保存前的当前制品核对/项目锁与两项实际run整合，保留原dirty。
- acceptance_slice: 历史结果不产生过期运行决定/新启动资格，非整Task通过。
## 验证证据
- 首新两项 → FAIL，1/2，实际复现F05；一次纠偏后新2+受影响并发保存1 → PASS，3/3，9.521秒。
- 新锁影响的实际flow correct/replay → PASS，2/2，5.622秒；四工程types/diff → PASS。
- 未存A在B后拒绝保存且run字节不变，已存A只返原决定且实际step不触及find/start；job2/HEAD/当前marker保持。
## Findings
- `F-05` — `resolved`; severity: `blocking`; anchor: lead-runtime::consumeOfflineLeadCorrectionLocked; 历史A被B替代后仍可推进run，现以当前CLAIMED全文核验及项目锁保护保存窗口修复。
## 架构与范围结论
- alignment: 历史可查询但不授权新推进；与事务发布共用docs锁，action→docs→run无嵌套重复锁。
- scope: 两白名单；针对新锁必要补验现有并发保存/flow，未重跑无关历史矩阵。
- preserved_behavior: 当前A接回/并发单保存与现有flow仍通过；已存决定幂等返回，生产门保持。
- limitations: 只显式离线消费者，正式租约/不可变基准/全链验收未完成；不宣称外部直接编辑并发保证。
- task_rollup: IN_PROGRESS/P1/High，045正式依赖不解除。
## 优先级复核
- 已复核，无调整。
## 下一状态
- task_status: `PASSED`
- next_action: `none`
- next_capsule: `none`
- active_findings_for_next_attempt: `none`
- status_scope: 仅16历史结果运行安全切片通过。
