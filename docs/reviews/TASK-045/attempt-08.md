# Review Record — TASK-045 / attempt-08
- handoff_contract: `1`
- task_id: `TASK-045`
- attempt: `08`
- capsule: `docs/execution/TASK-045/attempt-08.md`
- reviewed_at: `2026-11-02`
- verdict: `CHANGES_REQUESTED`
- reviewer_role: `lead-ai`
## 审查范围
- implementation_report: docs/implementation/TASK-045-attempt-08.md
- diff_scope: 四文件正常correct发布/执行/复审消费者及定向真实Node替身验证。
- acceptance_slice: 正常correct新正文→原session/缺失回退执行→独立accept验收，以及冷发布重放。
## 验证证据
- planning PASS，四工程types/diff PASS。
- 初5项3PASS/2FAIL18.875秒，worker生成脚本换行语法错误；一次纠偏后实际两条完整正常链2/2 PASS11.178秒，真实Node收到新正文、修改候选、独立复审绑定新Capsule、正常completed及claim ended，未用offlinePlanning*标志。初通过三个旧兼容例生产未再改不重复。
- 新增能力不全拒绝PASS；冷重放FAIL，子脚本appendFile的one换行未转义导致退出1，未到目标73断点。1/2 PASS4.464秒不能当冷恢复通过；本批一次纠偏已用，按边界停。
## Findings
- F-08 — active; severity: blocking; anchor: test/lead-runtime.test.ts::正常修正闭环：发布落盘后实际退出，双冷消费者只启动同一任务一次; 生成子进程脚本的one换行必须通过正确JS字符串序列化，保留73退出与两个冷消费者/start1断言。修后真实运行该用例；不可删例、降低断言或改生产门凑通过。
## 架构与范围结论
- alignment: 正常控制流使用显式发布服务与worker能力，缺省不启用；028claim必须成立才准入正常修正，来源/角色/候选校验保持。现有offline包装复用相同核心，不另造恢复层。
- scope: 四白名单及Spec原子例外，当前生产类型通过但冷恢复证据缺失，因此整体切片未通过。
- preserved_behavior: 默认发布仍拒绝，未改真实Git/模型安全启动参数；已有原session/回退例通过。
- limitations: 未向桌面/CLI配置开放新适配器；真实供应商和F03基准未批准。正常源码能力闭环有两条替身证据，不等同正式无人看守上线。冷发布进程唯一性尚待F08修复实际验证。
- task_rollup: IN_PROGRESS/current09/P1/High，046/043依赖不解除。
## 优先级复核
- 已复核，无调整。
## 下一状态
- task_status: `READY_FOR_CORRECTION`
- next_action: `correction`
- next_capsule: `docs/execution/TASK-045/attempt-09.md`
- active_findings_for_next_attempt: `F-08`
