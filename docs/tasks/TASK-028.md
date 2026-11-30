# TASK-028 — 规划事务、审计链与认领租约

- handoff_contract: `1`
- status: `PASSED_WITH_NOTES`
- priority: `P1`
- difficulty: `High`
- dependencies: `TASK-027[PASSED|PASSED_WITH_NOTES]`
- current_attempt: `none`

## 业务结果

负责人生成的新规划能以可恢复、可重放的事务发布；Task Spec、TASK_LIST、Execution Capsule、Review Record 和领取租约始终指向同一轮次，不会因崩溃或多工作台并发留下半套规划或重复派发。

## 非目标

- 不决定 `correct` 如何选择或恢复执行器，由 TASK-045 负责。
- 不在同一任务下发布多个并行当前 Capsule，由 TASK-046 负责拆分模型。
- 不实现 DRAFT 自动规划、队列选择或历史界面归档。

## 架构设计

建立唯一的规划事务入口。事务先以稳定 transaction id、候选指纹和预期文件摘要登记意图，再在同一项目锁内以内容哈希 CAS 重读并校验，写入暂存制品，最后通过提交标记或单一权威指针一次切换可见状态。启动时检测未完成事务并确定性完成或回滚；同一指纹重放应接管既有结果，不创建新 attempt。

修正发布必须同时追加上一轮 Review Record、关闭旧 Capsule、发布新 Capsule，并更新 Task Spec/TASK_LIST。若新执行将立即由当前无人看守领取，事务直接把新 Capsule 置为 `CLAIMED` 并保存唯一租约，不经过可被其他调度器领取的公开 `READY` 窗口。执行基准按 ADR-004 采用平台状态目录内的内容寻址规划快照：绑定项目实址、代码 base、事务和精确规划内容，不自动提交或覆盖项目 Git。

## 兼容要求

- 保持 handoff_contract 1 的公开字段和值；历史 Capsule 与 Review Record 不覆写。
- 未采用自动 Git 发布的旧项目保持现有手动同步行为，不能静默提交。
- 未携带规划快照引用的旧派发继续要求 Capsule 已存在于 Git base；快照不能代替源码锚点的 Git blob 校验。

## 验收标准

1. 在事务的每个落盘边界模拟进程退出，恢复后都只出现完整的旧轮次或完整的新轮次。
2. 相同 transaction id/候选指纹重复执行只返回已发布结果；不同内容占用同一 attempt 时拒绝并保留证据。
3. Review Record、旧 Capsule 关闭、新 Capsule、Task Spec、TASK_LIST 和租约成组一致，结构校验通过。
4. 两个工作台并发领取时只有一个持有有效租约；租约过期与接管有确定规则，不重复启动执行器。
5. 规划文件发生并发人工修改时 CAS 拒绝覆盖；错误和恢复记录不包含凭据或原始模型文本。
6. 新规划在所选 Git/规划基准中可跨进程重启读取；未获项目级授权时停止在安全状态。

## 收口范围（2026-11-30，ADR-005）

- 验收 1～6 都已有替身证据，见 [验收矩阵](../implementation/TASK-028-acceptance.md)；验收 6 由「后台入口：项目自动发布授权 关闭/开启/发布后重启」覆盖。
- attempt-29 是最后一轮，只修 F-15（`lead-runtime` 9 项回归）。四组定向测试全绿就判 `PASSED_WITH_NOTES`，不再开新轮。
- “回退到新写手”（attempt-26～28 的 `dispatchClaimedWriter`）归 TASK-045 验收 2。
- 平台锁文件和事务文件属于可信状态，不再为本机伪造加防护。真实供应商和长时间运行的证据移到发布清单。

## 依赖与排序

- TASK-027 已建立唯一负责人复审环；本任务是 TASK-045、TASK-046 和 TASK-043 的一致性底座，在当前 P1 自动化链中最先处理。

## 主要接口

- `src/core/lead-capsule.ts` — 规划事务、CAS、幂等恢复与完整制品集合。
- `src/core/autopilot.ts` — 领取租约和跨重启恢复登记。
- `src/core/dispatch.ts` — 执行基准与 Capsule 起点校验。
- `docs/decisions/` — 自动规划发布的 Git/不可变基准 ADR。

## 长期约束

- 锁不是事务；不得用“持锁后依次改名”宣称多文件原子发布。
- 不覆盖用户未提交的规划修改，不自动扩大 Git 提交范围，不让租约替代权限与预算校验。

## 微批边界

- expected_primary_files: `3–4`
- exception_reason: `事务存储、领取租约与起点基准必须作为一个不可分割的一致性切片验证；ADR 为同一决策的必要制品。`

离线事务实施允许四文件原子批：事务存储、发布消费者、规划资格读屏障、故障测试必须一起接线。读屏障仅约束工作台机器读取，不声称外部编辑器看到多文件物理原子替换；真实自动发布须待租约及执行基准一起满足。

离线启动登记允许四文件原子批：运行action结构校验、决定保存时预留、engine启动/证据恢复消费和实际假进程测试必须同时接线。启动前持久化starting；starting无证据保守回交，不因超时自动重派。该批只在显式替身依赖注入时运行，不启用生产通道。


项目级领取的首个原子实现允许四主要文件：planning-transaction.ts保存与事务同存的claim/lease、lead-capsule.ts将实际运行归属绑定发布、autopilot-engine.ts消费及收尾、test/lead-runtime.test.ts验证完整冷恢复。claim绑定当前项目实址、登记库实址摘要、run创建身份、审查token、来源及目标Capsule；lease仅允许同归属运行的原动作重接，不允许跨登记库/新run抢占。为避免历史收据被可变租约修改，首版同项目只保留一个未终结claim；其结束前不同事务发布拒绝，不声称支持并行。租约到期不是重派权：prepared可同owner续约，starting/started必须找回原任务，未知启动仍保守停在现场。可变lease与不可变claim/writes分开校验，历史归档后不再改变。真实发布/基准门保持。
