# TASK-053 — 测试基线修复

- handoff_contract: `1`
- status: `PASSED_WITH_NOTES`
- priority: `P1`
- difficulty: `Low`
- dependencies: `none`
- current_attempt: `none`

## 业务结果
`npm test` 和 `npm run test:ui` 在当前主仓重新全绿，`npm run verify` 不再被和功能无关的旧测试挡住。

## 非目标
不改任何产品行为，不放宽任何架构规则。

## 架构设计
只修测试和扫描器：显式 any 扫描器误把 `AbortSignal.any` 方法调用当成类型；桥白名单测试的期望列表没跟上已经存在的桥方法；`execution-guard-runner` 的一个用例在高负载下按固定时间判断 B 任务仍有进展，改为有上限的等待条件。

## 兼容要求
扫描器仍然要能抓到真正的 `: any`、`as any`、`<any>`。桥白名单测试要和 `app/preload/index.ts` 实际暴露的方法逐一对应，不能改成“只要包含”。

## 验收标准
1. `test/architecture.test.ts`「应用和核心源代码不使用显式 any」通过，并新增一个真正 `any` 类型仍被拦住的反例。
2. `test/ui/bridge.test.tsx` 通过，期望列表和 preload 实际方法完全一致。
3. `test/execution-guard-runner.test.ts` 在 `npm test` 全量并发下连续通过。
4. `npm test`、`npm run test:ui`、`npm run typecheck` 全部通过。

## 依赖与排序
排在所有任务之前，是后面每次整体验收的底子。

## 主要接口
- `test/architecture.test.ts`
- `test/ui/bridge.test.tsx`
- `test/execution-guard-runner.test.ts`

## 长期约束
只改测试。修测试时发现的产品问题记下来，另开任务。

## 微批边界
- expected_primary_files: `3`
- exception_reason: `none`
