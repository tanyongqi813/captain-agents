# TASK028 attempt04 — 离线事务发布与机器读取屏障

- outcome: completed（有界离线事务切片）
- handoff: checkpoint
- stop_reason: none
- workspace_branch: /Users/yyw./Documents/ChatGPT/派活工作台/captain-agents @ codex/custom-requirements
- changed_files: src/core/planning-transaction.ts; src/core/lead-capsule.ts; src/core/task-plan.ts; test/planning-transaction.test.ts
- completed_scope: 真编译消费者产出旧Review/关闭旧Capsule/新CLAIMED Capsule/IN_PROGRESS Task与List五制品；先登记pending journal，再CAS写目标，最后committed标记。loadHandoffFiles/readTaskPlan前后版本屏障，pending/版本变化拒绝，不将半套状态交给机器派发。显式恢复先全体核对旧值或本事务新值，再确定性完成；同一当前transaction id/digest重放幂等，冲突保留证据。
- verification: 最终新5/5 PASS 2.699秒；受影响旧编译/03门/规划读取52/52 PASS10.537秒（在最后日期/事务终态核验纠偏前完成，task-plan生产之后未改；最终新5项覆盖纠偏）；四工程types覆盖最终代码PASS；diff PASS；latest_code_covered: yes（组合证据，非同次57项）。
- correction: 初4/4通过，源码复审一次纠偏增加提交前全体目标再CAS及冻结调用方数组，新增已写目标被人工改动的分支，修离线Review日期为有效日期后最终5/5；不再重复旧套件。
- active_findings: F01离线事务和机器读取安全已覆盖；F01完整生产入口/恢复接线仍缺，F02/F03未解决。
- remaining_gaps: 只显式offline_fixture发布；03普通入口拒绝保持，无生产自动续跑。CLAIMED仅公共契约状态，不是已实现有效租约。显式冷进程恢复不是启动自动恢复。重放幂等目前仅事务存储当前id，顶层publish重读旧attempt在提交后会拒绝，不能称端到端重放已完成。租约/启动登记、跨重启Git基准及旧lead-runtime组合迁移仍缺。
- scope_or_baseline_notes: 四文件不可拆例外先声明/校验后实现；未改原flow/engine/lead-runtime脏差异。故障是七个落盘边界独立子进程process.exit(73)，无finally；不是OS掉电，写文件fsync不等于目录掉电持久。外部编辑器可能看到中间文件，原子可见性只对带屏障工作台读入口成立。错误固定摘要，journal保存有界编译制品，不保存原始模型回包或命令。没有真实模型凭据网络/安装部署/提交push。

## 下一步
继续028，优先补顶层publish稳定请求ID重放/实际启动恢复消费者，再将唯一领取租约与运行启动登记按原子合同接上；不能接受仅状态CLAIMED就开自动续跑。需读autopilot transition/action token/runner.find已有幂等接口与原lead-runtime保存位置，避免发布成功但run落盘前重复派发。F03需独立明确项目授权/不可变基准合同，不能把本次主人手动提交请求当长期自动Git授权。
