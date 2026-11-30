# TASK-028 attempt-07 实施报告

- outcome: completed（仅绑定收据消费与保存切片；整任务未完成）
- handoff: checkpoint
- stop_reason: none
- workspace_branch: /Users/yyw./Documents/ChatGPT/派活工作台/captain-agents @ codex/custom-requirements
- changed_files: src/core/lead-capsule.ts, src/core/lead-runtime.ts, test/lead-runtime.test.ts
- completed_scope: 显式offline发布指纹绑定run/token/node/执行attempt/旧origin；精确重放先于旧ready资格，校验旧origin；实际消费者持动作锁重读运行，核对review任务归属/完成、候选双侧补丁前后哈希，保存changes决定并needs_owner。无新worker/nextPrompt。
- remaining_gaps: F02完整唯一启动租约、租约过期/接管规则、生产flow集成与F03不可变基准未完成；本批不解锁045。
- anchors_touched: publicationId/replayLeadCorrection/makeLeadDecision/consumeOfflineLeadCorrection/checkCompilation
- verification: 首新测试FAIL（CLAIMED制品被旧登记校验拒绝），首次types PASS；一次纠偏接受单correct的精确CLAIMED头（不等于权限），补充完成状态/候选前后核对后新用例PASS3.489秒、默认拒绝2/2 PASS0.161秒、四工程types PASS。随后仅测试改为两个独立冷Node并发接回同一已发布窗口，最终1/1 PASS3.611秒；生产未再改，不重跑types。diff PASS。latest_code_covered: yes。
- active_findings: F02发布后保存窗口离线切片已修，启动租约及生产完整F02仍unresolved；F03 unresolved。
- scope_or_baseline_notes: 规划提交边界抛测试错误而非kill崩溃；两个后继独立Node实际冷读并串行认领同一结果，决定完全相同、仅1次、run needs_owner、总job2、HEAD不变。过期token与篡改回包拒绝且run字节不变。原dirty及06诊断保留，无真实认证网络模型收费/提交部署。

## 下一步

不再重做窗口诊断/收据存储。对当前已保存CLAIMED决定定义唯一启动资格，必须绑定原review token与下一执行token、同run/任务/候选/新Capsule指纹；实际启动与runner.find恢复共同消费，过期或不匹配禁止启动，不能仅加lease字段。停止/过期接管不得靠时间自动重派。需新原子合同先规划校验，生产03拒绝门与F03基准保持；已保存历史决定的幂等返回不构成现场制品核验或新启动许可。
