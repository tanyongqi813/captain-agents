# TASK-029 attempt-04 实施报告
- outcome: completed（现有候选政策预检与预算硬停通知离线切片）
- handoff: checkpoint
- stop_reason: none
- workspace_branch: /Users/yyw./Documents/ChatGPT/派活工作台/captain-agents @ codex/custom-requirements
- changed_files: src/core/autopilot-flow.ts、src/core/autopilot-engine.ts、test/lead-runtime.test.ts
- completed_scope: flow在候选接受和run锁内保存前以readSettings/checkChoice复用既有政策；engine只在find未发现已启动任务、准备新启动及starting锁内复核当前写手政策。禁用候选不启动；后禁用不会把已存在任务当未启动重复派发或阻止认领。
- remaining_gaps: 真实登录/额度/并发隔离与候选配置接入，更多有可靠结构证据的失败类别，正式027/028依赖与整链验收仍缺。
- verification: 初switch/policy/policy-after通过，budget-after失败（合计3/4 PASS10.480秒）；一次纠偏修预算夹具对find的错误假设，新增policy-found兼容证据，最终budget-after/policy-found 2/2 PASS5.571秒；前3项生产和对应分支代码未变证据保持。四工程types覆盖最终源码，diff PASS；不称同次5/5。
- active_findings: none
- scope_or_baseline_notes: 未增加真实运行入口或放宽选手/网络政策。预算预留后时间到线原queue/outcomes保持，无新worker/start0/job2，重复step字节保持；真实本地outbox唯一事件/attempts1/delivered，仅固定已试codex摘要，stopped不称用尽、不含尚未启动grok。policy-found实际自有Node收到原全文，回包后落job未存run时故障，禁用grok后两个冷Node仍认领原job/start1/job3/HEAD保持、零通知。自有Node回收，未真实调用供应商。

合同偏差：04原句“预算到线无find/start”中无find不符合既有exhaust安全收尾。exhaust必须find一次确认可能已启动任务并停止，避免未知worker遗留；没有改变该生产逻辑。一次纠偏只将该测试改为精确find1/start0并继续验证最终通知，审查不以禁止必要查找作为功能要求。原Capsule保留原文，历史初失败不覆盖。

复审：政策读使用原设置/名单接口，没有授权新能力；设置可在复核后再次变化，真实dispatch仍须执行其既有最终检查，不能宣称跨设置文件和run文件的原子授权。真实入口仍默认关闭。未跑旧矩阵/UI/build，无真实认证网络模型收费/提交部署。

下一步：029离线既有安全闭环已覆盖process_error、改动/网络/政策硬停、唯一启动与最终通知；其余登录额度/供应商分类必须先确认结构化来源，不从异常散文造未启动证据。转核TASK026既有Spec的独立离线队列规划：读取task-plan可派发投影/写集、dispatch-advice候选及engine唯一启动契约，形成显式项目授权/预算/并发/执行者范围输入与只读候选选择的有界模型合同；不写授权、不领取、不启动、不解除依赖。确认范围能由已过稳定接口支撑才实施；不因DRAFT全局冻结，也不为开发制造无消费者模型。
