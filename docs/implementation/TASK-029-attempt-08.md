# TASK-029 attempt-08 实施记录
- outcome: partial
- changed_files: src/core/autopilot-flow.ts、test/lead-runtime.test.ts
- completed_scope: handoff改为候选下标+exceededBudget，不调用canRetry也不增加node.retries，原节点retry上限不变。
- verification: 三候选实际顺序/最终用尽与分钟上限通过；原正常cold/unknown/network/配置、exhausted/budget-after通过。最新10项8PASS/2FAIL28.229秒；旧switch断言匹配旧错误文案，新attempts夹具非法修改long预设被严格解析拒绝。第一次夹具返回数组而非jobs对象已纠正；生产未再改。四工程types/diff PASS。
- active_findings: F-18生产修复有正向证据；F-19 两处测试夹具需修，不能放宽解析或授权。
- remaining_gaps: 09只改测试，用真实short预设耗尽次数，精确匹配现授权拒绝；保留全部断言。
