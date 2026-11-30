# TASK-046 完整验收矩阵

2026-11-03；Task IN_PROGRESS/current13/P1/High，045/028正式依赖未解除。主人要求剩余开发完成后统一复审，内部范围通过不是主人最终批准。

| AC | 最新源码与实际证据 | 尚缺 |
|---|---|---|
| 1 独立Task/当前Capsule/审计 | 01–06稳定独立ID和20制品；11真实owner发布/子领取；12每子各自Spec/Capsule/实际writer与reviewer/PASSED Review，父协调Run不复用旧细拆nodes | 生产发布服务与基准装配仍未开放 |
| 2 DAG/冲突/原子性 | 06源关闭固定指纹；11携原集团claim的受控原事务；12发布前最低调用/节点预算和精确写集/NFC/前缀相交拒绝 | 未证明未知共享资源可并行；继续保守串行 |
| 3 领取/隔离/返工 | 12完整双子依赖串行、共用父调用/分钟/用量/节点预算、独立writer/reviewer副本、精确CAS合并；越界停止不覆盖已过兄弟，cold不重扣/重派；分钟到线停己方Node且坏匹配外来Node未受损 | 子复审correct尚未自动生成并执行自身下一attempt；纯运行故障恢复目前停在负责人；实际并行/共享资源协议及租约未开放 |
| 4 独立汇合/重启 | 07–10正常独立汇合冻结子版本→新只读审查→实际项目验收→4写+有界只读guards关闭父；12真实两个子均执行并进入同一正常推进器自动收口；13修旧终态快照错误释放集团 | child注册后异常+两个真实冷消费者已验，尚未新增该窗口真实process.exit73/宿主退出硬截止/任意OS子孙证明 |

最新：12新五场景5/5 PASS26.693秒；旧汇合/claim8/8 PASS28.335秒；事务/Run31/31 PASS10.768秒；13受影响三场景3/3 PASS13.517秒；4工程types/diff通过。12 F-15反例失败保留、13 resolved；07 F-10/09 F-11历史与修复保持。不得重做已过编译/提示/领取/汇合层来替代剩余子correct与正常装配。

主接口：src/core/split-execution.ts、autopilot.ts、autopilot-flow.ts、autopilot-engine.ts、planning-transaction.ts、split-join.ts。splitExecution服务必须有显式publish/start与独立splitJoin服务，缺省仍不执行；测试通过回调替代外部发布/worker边界，实际只运行自有Node。真实供应商分类、F03基准选择、生产配置/发布尚未启用；无真实费用/网络/凭据或提交部署。

2026-11-03 14–15：正常独立子correct主流程已实现，真实冷事务/一次限制2项通过；正向运行completed后测试误用status断言FAIL，F-17 active，16待单测试纠偏，不称全部子返工验收通过。原6项/编译事务29项及types最新通过。

2026-11-03修复审查：仅将旧Capsule关闭断言status改为dispatch_state，保留后续全部断言。 正向子correct完整验收1/1 PASS11.072秒，实际completed/子02与兄弟01/历史/总调用/实际新全文/旧副本/HEAD断言全部执行。15未变冷事务与第二次correct限制两项证据保持，不重复。diff PASS；本批无生产修改。 F-17 resolved；自动纯运行故障恢复、真实并行资源协议、生产服务/F03装配等仍缺，Task IN_PROGRESS。
