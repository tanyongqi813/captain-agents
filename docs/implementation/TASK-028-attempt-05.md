# TASK028 attempt05 — 顶层离线发布的冷重放接管

- outcome: completed（本合同切片）
- handoff: checkpoint
- stop_reason: none
- workspace_branch: /Users/yyw./Documents/ChatGPT/派活工作台/captain-agents @ codex/custom-requirements
- changed_files: src/core/planning-transaction.ts; src/core/lead-capsule.ts; test/planning-transaction.test.ts
- completed_scope: 顶层冻结请求，以任务/旧轮次/候选/回包/finding固定顺序生成请求ID，不受对象键顺序影响。加载旧规划/编译之前按同ID锁内恢复或回取；已提交的旧attempt重调不再编译，复原原返回结果。pending属于其他ID拒绝，不替别请求恢复；已提交制品被人工改动时拒绝且不覆盖。普通无选项入口仍零IO拒绝。
- verification: 新顶层提交重放/篡改拒绝、冷调用恢复两项+受影响既有离线发布一项，实际选择3/3 PASS1.138秒；03默认拒绝受影响2/2 PASS0.191秒；四工程types/diff PASS；latest_code_covered: yes。
- correction: 无纠偏。未重跑04七落盘矩阵、旧52项或全量/UI/build。
- remaining_gaps: F02租约/实际运行登记/启动消费者仍缺，不能声称端到端worker崩溃恢复；F03项目授权执行基准仍缺；原lead-runtime correct组合未迁移。
- scope_or_baseline_notes: 两个中断位置为publish实际第3文件后/commit后子进程exit73，另冷Node直接调同publish（不先手调recover）得到原02，无03/新Review重复；不是整应用启动恢复或真实模型测试。仅保留当前journal请求收据，较旧被后继事务替换的历史请求仍安全拒绝、不保证历史全序列结果查询。输入原回包只用于请求摘要，journal不新增原回包字段；编译制品保持有界。未修改原flow/engine/lead-runtime dirty，未真实调用/提交同步/部署。

## 下一步
继续028 F02，不再把顶层重放说成未实现。读取autopilot transition/action token、makeLeadDecision后updateAutopilot窗口及runner.find/启动登记，确定租约与运行身份的原子数据流；同run/action token才能取得对应已提交胶囊，同决策重放仅认领原结果，无有效租约不得发起下一worker。先有界合同，再同批接实际消费者和离线临时run测试，不能只加孤立lease对象或把CLAIMED字符串当租约。F03 Git/规划ref授权不由本批代答，普通真实发布仍拒绝。
