# TASK-026 attempt-05 实施报告
- outcome: partial
- handoff: checkpoint
- stop_reason: max_correction_rounds_reached
- workspace_branch: /Users/yyw./Documents/ChatGPT/派活工作台/captain-agents @ codex/custom-requirements
- changed_files: src/core/offline-queue.ts、src/core/queue-observation.ts、src/core/autopilot-engine.ts、test/task-plan.test.ts
- completed_scope: 已实施显式offlineQueueExecution+start/find/stopJob齐备才进入的独立离线执行分支，不走生产dispatchFlow。周期账本核run/角色/源/基准/真实登记（仅排除本run及所属jobs），持久一次execution token/startedAt/starting与seconds截止；专用副本准备后再准入，原全文给替身。starting先落，冷find有job只认领，无job不重发。start可选AbortSignal/计时器到线收尾；轮询step到线也停止登记job并固定budget owner。
- remaining_gaps: F-01收尾未核find任务归属，独立Review不通过；硬截止合作适配器/异常返回与完整结算尚需后续整合，不称完成。
- verification: 初types FAIL（permit闭包隐式any）；一次纠偏仅明确ReturnType类型并新增实际Node测试。正向cold-budget/source 2/2 PASS2.045秒、四工程types/diff PASS。独立复审新增foreign-stop负例1/1 FAIL1.619秒：预期只停止己方job，实际另调用stopJob('unrelated-job')。最终types/diff仍PASS，不能代替隔离失败。
- active_findings: F-01 active；06 delta已建，不越过。
- scope_or_baseline_notes: 临时home/Git/自有Node，实际Node stdin观察原Capsule全文；启动job保存后故障（非OS强杀），两个独立冷Node仅认领/start1/job1；31秒注入时钟到线实际停自有Node、needs_owner/minutes，重复step字节不变，execution时钟不重置；source变和默认缺选项0启动。foreign-stop只将未知字符串交假stop回调并记录，没有真实他任务或外部进程被停止。自有Node均退出或回收，未真实认证模型网络收费/提交部署。

复审：当前end收尾合并action.jobs和find结果后不核readJob.run/token/项目/来源；即使显式离线替身也不能允许跨任务停止。按每批至多一次纠偏已用于类型问题，本轮停止，不放宽负例或继续改生产。默认无offlineQueueExecution及显式依赖仍原门拒绝，未启真实队列。计时器只覆盖等待合作start，持久截止由后续step/推进循环执行，不能声称宿主退出后仍有独立OS硬计时器或任意未登记子孙清理。

下一步严格执行06，先修F-01：停止每个目标前读取实际Job，只有同run/动作token/writer角色/项目repo/选手/专用worktree全部相符才调用stop；未知、坏、别任务返回一律不停止，保留证据/固定owner，不把查不到当未启动。覆盖foreign-stop（应止己方）、真实另一job与损坏/错token负例，保留cold-budget/source；白名单engine/test，先校验新合同，最多一次纠偏。05完整功能尚未通过，不能越过做公平/预算退款或046启用。
