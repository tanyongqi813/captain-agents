# TASK-026 attempt-02 实施报告
- outcome: completed（实际登记只读收窄离线预览切片）
- handoff: checkpoint
- stop_reason: none
- workspace_branch: /Users/yyw./Documents/ChatGPT/派活工作台/captain-agents @ codex/custom-requirements
- changed_files: src/core/task-plan.ts、src/core/queue-observation.ts、test/task-plan.test.ts
- completed_scope: 现有readHandoffReport仅显式草案已满足静态条件时调用观察；读取listAutopilots/listJobs(false)，非隐藏目录/普通有界JSON文件清单与成功列表对账，捕捉跳过坏项/缺文件；源项目登记realpath绑定。两次读取一致才接受，活动自治run或queued/running普通job（全登记范围）均busy；坏/未知/错repo/符号链接无候选。只展示选定项目run历史attempt/elapsed合计，budgetScope恒unbound，不修改草案used或充当授权周期账本。
- remaining_gaps: 持久授权周期/预算记账、原子领取、并行共享资源证明与跨项目公平尚未实现，正式依赖未解除；两次读取是保守观察，不是运行登记全局事务。
- verification: 初旧预览1/1 PASS0.520秒；一次源码复审补根/条目/JSON符号链接与大小拒绝，新增实际登记用例后最终2/2 PASS0.844秒，四工程types/diff PASS，latest_code_covered: yes。
- active_findings: none
- scope_or_baseline_notes: 临时home在ensureHome/addProject之前隔离并恢复；使用实际createAutopilot创建planning登记（没有启动worker），空activeTasks仍busy；原run字节不变，updateAutopilot正常stop后历史12秒展示且草案used=0保持。临时普通running job阻断；坏job JSON、未知项目/错repo、缺job文件、坏run、run JSON符号链接均observation拒绝。修复夹具后candidate恢复。未修lost/停止进程/接触真实home/真实密钥模型网络收费，无提交部署。

复审：新增observer通过既有读取入口被消费，不独立出无人消费分类器。静态草案不合格时不扫描，默认报告无queuePreview且不受无关坏运行登记影响。统计仅涵盖run已有明确登记量，不计算供应商费用、不推导普通job与run的去重计费；旧listJobs最低字段校验不是完整Job schema验真。活动判断基于登记状态，未声称核清所有OS进程/脱离父进程子孙。两次读取之外仍可变化，因此永远executable=false；未来实际领取必须锁内重验，不能复用预览当许可。

下一步同026收口真正未完数据流：先读既有配置/预算持久化与registry锁、run/job所属字段，设计默认关闭的离线授权周期记账/唯一预留合同，授权草案必须有不可混淆scope/epoch与预算来源。不得拿02全历史统计扣某次授权，也不得自行打开真实队列；可以在临时登记用明确离线授权夹具实际消费并验证不重复预留。若真实授权创建/关闭产品语义超Spec，明确提出范围问题，不把所有安全开发冻结。跨项目公平与共享资源并行仍后续，不继续重复忙闲/状态/符号链接门。
