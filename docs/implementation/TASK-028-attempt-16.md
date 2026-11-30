# TASK-028 attempt-16 实施报告
- outcome: completed（历史结果与实际运行保存整合）
- handoff: checkpoint
- stop_reason: none
- workspace_branch: /Users/yyw./Documents/ChatGPT/派活工作台/captain-agents @ codex/custom-requirements
- changed_files: src/core/lead-runtime.ts、test/lead-runtime.test.ts
- completed_scope: 首次实际复现A发布未存run、B关闭A后旧consume仍写决定/预留启动；纯历史结果读取合法但运行推进不合法。一次纠偏在项目docs锁内核对结果胶囊完整物理文本仍CLAIMED，持锁到候选再次核对及run保存，阻止合作发布者在核对到保存间替换。
- remaining_gaps: 正式期限/接管、F03基准和生产成组验收；不开放真实通道，不解除045正式依赖。
- anchors_touched: consumeOfflineLeadCorrectionLocked、历史收据与运行两项整合。
- verification: 初新2项1/2 FAIL（5.765秒），F05复现；一次纠偏后新2+受影响并发保存1共3/3 PASS（9.521秒），新增项目锁影响实际flow故补验correct/replay两项2/2 PASS（5.622秒）；四工程types/diff PASS，latest_code_covered: yes。
- active_findings: F05历史过期结果推进run → resolved。
- scope_or_baseline_notes: 实际假写手/审查各2job；未存决定在prepareStart与普通保存均拒绝，纯makeLeadDecision历史编译仍返回A；已存决定重复消费不变，实际step在find/start之前拒绝旧Capsule。run/marker字节、job总2、HEAD保持。不称OS崩溃或生产模型运行。

锁顺序复核：已有action锁→发布docs锁（释放）→保存docs锁→run锁；loadHandoffFiles是版本屏障读取不再取docs锁，capture只用临时工作树和补丁存储，未引入反向run→docs锁。本保证只约束合作事务发布者，外部直接编辑仍靠资格校验，不宣称文件系统物理多文件原子。

下一步选择：028已过离线功能不再加同义测试。F03真人选择仍未回复，只冻结真实基准/启用。按045现有Spec核对StartIntent.previous/rounds、runner.start session检查、flow.correct及已过02816稳定结果/启动接口；为默认关闭的显式离线原会话续跑切片建立合同并实际实现，验证真实假程序收到新Capsule全文/可用session原job续接及预算/令牌保留，不把DRAFT或正式依赖未通过当全局开发禁令，也不标机器READY。若实际接口不能隔离则精确报告缺口，不擅启真实恢复。
