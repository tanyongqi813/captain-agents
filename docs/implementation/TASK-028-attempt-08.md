# TASK-028 attempt-08 实施报告
- outcome: partial
- handoff: checkpoint
- stop_reason: scope_conflict（复审新finding，本批一次纠偏已用，不再重试）
- workspace_branch: /Users/yyw./Documents/ChatGPT/派活工作台/captain-agents @ codex/custom-requirements
- changed_files: src/core/autopilot.ts, src/core/lead-runtime.ts, src/core/autopilot-engine.ts, test/lead-runtime.test.ts
- completed_scope: 四文件原子合同先planning PASS；显式prepareStart在原活跃run保存决定同时预留下一action，绑定review/candidate/CLAIMED指纹，预算/次数不重置。engine实际核对制品、持久starting后才调替身start；starting无find证据交owner不重派。find/start的真实job核对run/token/角色/项目/仓库，结果同时写action及attempt.jobs。默认07仍owner，生产无替身拒绝，终态不复活。
- remaining_gaps: F-04活动资格核验不完整；F02生产接线/期限规则及F03基准未齐。
- anchors_touched: AutopilotAction/assertRun/consumeOfflineLeadCorrection/recover/startPlanningAction
- verification: 初types FAIL（PlanRow误用currentAttempt），一次纠偏为attempt并加旧flow拒绝后，四工程types PASS、正向新测试1/1 PASS3.369秒、diff PASS。随后复审新增PASSED状态回归1/1 FAIL2.823秒：实际触及禁止start替身。latest_code_covered: no（最新负例失败，不宣称验收通过）。
- active_findings: F-04 active；F02 partial，F03 unresolved。
- scope_or_baseline_notes: 正向由实际独立Node写启动标记及临时任务记录，启动后抛错误模拟未保存窗口，两个冷Node仅find认领，同一标记只1次，总job3，HEAD不变。不是OS强杀/生产选手/真实续接生命周期。负例只抛禁止启动错误，无真实调用。保留原dirty，无提交push/部署；未重跑旧矩阵。

## 检查点
09只修活动资格：当前指针与指纹相等不足以授权，必须当前Spec/List均IN_PROGRESS、任务身份匹配；拒绝PASSED/停止或不一致，再覆盖starting无证据不重派。08正向不改语义，保留失败历史。未修复前不能称08通过或解除045。
