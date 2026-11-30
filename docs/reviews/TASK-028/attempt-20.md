# Review Record — TASK-028 / attempt-20
- handoff_contract: `1`
- task_id: `TASK-028`
- attempt: `20`
- capsule: `docs/execution/TASK-028/attempt-20.md`
- reviewed_at: `2026-11-02`
- verdict: `PASSED_WITH_NOTES`
- reviewer_role: `lead-ai`
## 审查范围
- implementation_report: docs/implementation/TASK-028-attempt-20.md
- diff_scope: 四主要文件原子数据流，Spec先声明例外；审查本轮新增claim/lease与消费者，不把既有dirty整文件视为新验收。
- acceptance_slice: 发布领取→实际worker启动落盘断点→同owner冷认领→终态及终态保存断点补齐；不是整项/真实发布启用。
## 验证证据
- 合同planning PASS；全部验证无失败、无纠偏。
- 最新四工程typecheck PASS；git diff --check PASS。
- 最终最新集成19/19 PASS73.553秒：项目身份/登记缺失/坏记录/不同事务覆盖/启动未知/run保存窗口、发布0/3/6三断点双冷消费者、实际存活worker启动后冷认领与终态、原限流退避/进程异常恢复及两登记库竞争。实际worker仍活时starts1，冷认领原job；实际退出后终态收尾，两个正常无选项冷step仅补同一ended且重复字节不变。活worker不能释放归属。
- 受影响历史兼容/来源竞态等17/17 PASS59.537秒（其后生产仅增加登记缺失拒绝、run-gap回交及终态run身份重读；这些新增分支已由最终19覆盖）。历史测试增加新claim未结拒绝的断言，再用明确旧版格式收据验证原历史断言，未放宽预期。
- 原事务/历史/split13/13 PASS8.592秒覆盖新claim格式兼容及旧无claim路径；之后仅领取消费者/终态函数增强，事务/历史/split实现未再改，不重复该组。
## Findings
- none
## 架构与范围结论
- alignment: claim与五制品同journal落盘，绑定真实owner/run创建身份/项目与登记库来源摘要；mutable lease与不可变digest分离。正常step读取、正常无选项终态step补审计，既有启动消费者同接口消费，无新offline开关或无消费者模块。
- scope: 四白名单及规划/审查制品。原action→docs→run顺序保留；租约不代替原动作锁、权限、预算或执行基准。未知启动不重发不退款；项目lease先starting而run未保存时回交resume_unverified而不循环重派。
- preserved_behavior: 旧无claim事务/历史/split兼容，默认生产发布和启动拒绝不变；已保存会话与明确notStarted限流一次退避不被新状态机破坏。
- limitations: 目前一个未终结claim保守独占整个项目；到期只能同登记来源/同run按原动作证据续约或接回，不支持新run/跨库迁移。固定30秒是领取续约期限，不是worker独立硬截止。直接结束路径若worker仍活/证据不齐，保留项目归属，正常终态读取待证据齐全再补。手动stop/未启动取消/最后限流停止的释放尚待专项流程，不能冒称已完整回收。claim摘要不是认证签名，不能防同权限恶意篡改；没有任意OS子孙退出证明。F03及正常correct自动闭环/正式集成仍缺。
- task_rollup: Task IN_PROGRESS/current20/P1/High，045/046/043依赖不解除，不声称部署或收费授权。
## 优先级复核
- 已复核，无调整。
## 下一状态
- task_status: `PASSED`
- next_action: `none`
- next_capsule: `none`
- active_findings_for_next_attempt: `none`
- status_scope: 仅项目持久领取及同owner冷恢复完整流程，不是整Task通过。
