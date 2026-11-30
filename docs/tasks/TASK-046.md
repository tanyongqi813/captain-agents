# TASK-046 — 拆分子任务模型与自动汇合

- handoff_contract: `1`
- status: `PASSED_WITH_NOTES`
- priority: `P1`
- difficulty: `High`
- dependencies: `TASK-045[PASSED|PASSED_WITH_NOTES]`
- current_attempt: `none`

## 业务结果
负责人给出明确 `split` 决定后，平台创建有独立 Task Spec、Capsule、状态和审计链的子任务，按依赖安全执行并汇合；父任务不再用多个“当前 Capsule”表达并行工作。

## 非目标
- 不在同一 Task Spec 上同时设置多个 `current_attempt`。
- 不实现跨项目队列，也不自动合并无法证明兼容的候选补丁。

## 架构设计
split 事务为每个节点分配稳定子任务 ID，生成独立 Task Spec 和首轮 Capsule，并在父任务保存只读子任务关系与汇合条件。子任务依赖形成无环图；只有依赖满足、写集不冲突且持有租约的节点可执行。全部子任务通过后，负责人对汇合结果做一次独立验收，再关闭父任务；任何子任务返工只推进自身 attempt。

## 兼容要求

离线关系提案格式schema1：父Task Spec头的split_relation为单行JSON，绑定parent/attempt/capsule、children数组（taskId/node/dependsOn）及join=independent-review；子Spec头parent_task/parent_capsule反向绑定。主人2026-10-31已批准20制品方案：发布时同事务CAS关闭父源，关系绑定关闭后的固定指纹；发布后仍冻结，变更需重新规划关系。assembleHandoff可选splitGroups仅报告waiting_children/awaiting_review，不修改父终态；无关系旧报告保持原格式。此格式已支持显式offline_fixture完整事务发布，尚未开放调度，不自动授予子任务预算/领取资格。
- handoff_contract 1 的单任务单 `current_attempt` 语义不变。
- 旧的单节点运行继续按原数据读取，不要求迁移成父子任务。

## 验收标准
1. split 产生多个独立任务和 Capsule，父子引用、依赖与 Review Record 可追溯。
2. 子任务 DAG 有环、ID 冲突、写集冲突或边界不完整时整组拒绝，不留下半套文件。
3. 并行节点分别领取，失败/返工不覆盖兄弟节点的状态或已接受成果。
4. 所有子任务通过且汇合验收通过后父任务才进入终态；重启不重复创建子任务。

## 依赖与排序
- TASK-045 先证明单 Capsule 自动返工稳定；split 复用 TASK-028 事务，不另造发布入口。

## 主要接口
- `src/core/lead-capsule.ts` — split 提案到子任务制品的事务编译。
- `src/core/task-plan.ts` — 父子任务与依赖 DAG 校验。
- `src/core/autopilot-flow.ts` — 子任务调度和父任务汇合状态。

## 长期约束
- 一个 Task 始终只有一个当前 attempt；并行单位必须是独立 Task。
- 子任务创建不扩大项目级授权、文件写集或预算总额。

## 微批边界

完整草稿发布为同一一致性数据流三文件批：既有事务存储扩至20写/committed序列化9MiB；源作为第20个CAS写目标关闭，不与同路径guard重叠；旧guard/无guard记录保持兼容。原模型回包绑定从源before取证，父子关系绑定CLOSED after固定指纹；发布消费者和故障验证一同实现。父保持IN_PROGRESS/current原attempt，子Spec DRAFT，父Review仅记录规划切片不表示父任务验收通过。该批不接预算/领取/实际执行。

依据开发策略纠正及028/045已过离线接口，允许独立纯编译切片；045正式依赖未解除，IN_PROGRESS不是机器READY或真实子任务授权。子节点写集须由调用方明确给出且为父精确子集，不从目标散文推断。纯提案保持子Spec DRAFT，不自动开放领取。
- expected_primary_files: `3`
- exception_reason: `none`

## 正常汇合收口接口
最终汇合必须由已 completed 且实际项目验收通过的父 run、最新独立 accept 审查和全部子任务当前 PASSED/CLOSED/通过 Review 共同证明；正常 ended 消费者自动落盘独立汇合 Capsule/Review 并关闭父 Task。冻结全部子制品摘要，变化拒绝，原事务重放幂等。此能力不授予子任务执行权。07 原子例外为四主要文件：正常终态消费者、新汇合事务、既有父子契约校验及实际流程测试；缺一会造成已关闭父任务无法被正常读取或恢复。

09必要原子接口例外：持久独立汇合审查快照、正常复审/验收消费者及completed接线、事务最终化与真实流程测试共5文件。独立accept必须绑定派发前冻结的子版本清单，旧父accept不得替代。

10正常推进器在verified返回ended后执行一次终态消费；若显式汇合服务预留新审查则继续原推进器循环，最终验收后直接完成汇合事务，不要求额外人工step。没有汇合证据的普通completed只读返回，不用旧accept关父任务。

## 子任务运行实施合同
独立子Task由一个父协调运行管理，状态/当前Capsule/审计仍各自独立，不复用旧flow细拆节点冒充子Task。默认关闭的正常split服务发布时使用原20制品事务保存kind=split的项目持有权，父协调运行在结束前独占项目；子任务按依赖保守串行。每次子领取与终态写入复用原事务，携同一项目持有权，拒绝其他run/登记库/未知来源；父源始终CLOSED且固定。原普通claim与无owner草稿格式保持兼容。11三文件批完成真实owner发布→子领取→冷重放及项目独占，随后同任务接共享预算/专用副本/实际worker与正常复审，不把仅有claim层称完整执行。

12不可分割原子数据流例外：新增正常集团协调器、Run严格schema/共享AI调用计数、正常flow/engine及停止、专用worktree准入、子终态事务与集团退出、原独立汇合复用、实际多子Node流程共8文件。所有子在一个父协调运行中按依赖串行，但各自独立Task/当前Capsule/审计，不复用旧细拆nodes。统一原run调用/分钟/用量/节点上限，先预扣再启动，不退款；每个子独立writer/reviewer副本，接受后只CAS复制自己的精确写集到父候选，不reset/clean旧副本。未知starting不重发、不释放claim；正常终态由真实job/用量/独立accept收口。自动子correct后继范围先保守停下，不覆盖兄弟已过成果。

14原子接口例外5文件：子correct只能从实际同身份只读review的结构化correct回包触发，复用原增量编译器/集团受控事务关闭旧子Capsule、保存独立CHANGES_REQUESTED Review、领取本子下一Capsule；Run保存至多一次旧轮历史/全集团调用不重置，新副本继承本子未接受补丁。原兄弟已过文件和当前attempt均不改。正常协调器、严格schema、事务和汇合历史证据必须同批，不能只改生产者而遗漏冷消费者。超过一次或剩余共享预算不足时保留失败证据，不造第三轮。生产基准与权限保持。

14→15 原子接口例外：增加lead-capsule实际集团owner验证编译入口，通用默认资格不变；实际写集lead-capsule.ts/planning-transaction.ts/split-execution.ts/test/lead-runtime.test.ts，沿用一次纠偏预算。

15 latest：F-16 resolved；F-17测试字段错误active，2/3运行通过但整批未过，16仅测试纠偏。仍IN_PROGRESS。

## 17 纯运行故障有界恢复（本轮切片）
只接可结构化确认的进程级退出（state=failed、termination=process_error、非手动停、整数非零 exit、ended 有值、pid>0 且进程已不在），且不改变任务目标；同一子任务恢复上限 1 次，重派只换执行令牌，保留子任务 attempt、兄弟成果、共享预算、历史证据与项目持有权。阶段未到 prepared、状态为 lost、证据不全或已用完恢复次数时一律停止转主人，不重复派发。本切片不开放真实并行/真实调用/网络/凭据/收费，不处理冻结中的 F03、生产基准与服务装配；三文件：split-execution.ts、autopilot.ts、test/lead-runtime.test.ts。attempt-17 已规划，但 TASK-045 正式依赖未解除，不构成机器可派发信号，也不代表 TASK-046 整体通过。

## 整项收口（2026-11-30，ADR-005）

已返工 19 轮，按 ADR-005 整项判为 `PASSED_WITH_NOTES`。F-19（恢复副本失效时没有转交主人）转到 TASK-054。真实子任务恢复与汇合挪到发布清单。
