# Execution Capsule — TASK-053 / attempt-02

- handoff_contract: `1`
- capsule_schema: `2`
- dispatch_state: `CLOSED`
- planning_source: `docs/tasks/TASK-053.md`
- task_id: `TASK-053`
- attempt: `02`
- revision_reason: `changes_requested`
- priority: `P1`
- difficulty: `Low`
- required_planning_lookup: `none`

## 本轮唯一目标
让全量 `npm test` 变绿：修好 [复审记录](../../reviews/TASK-053/attempt-01.md) 里 F-01～F-04 对应的失败用例。

## 本轮验收切片
- F-01：`team-engine`（7 项）、`lifecycle`（「选手一律看不到名字带密钥字样的环境变量…」）、`listed`（「没找到程序直接拒绝…」）以及 `chat-engine` 中同类失败，都报“模型 deepseek-v4-pro 的高档推理能力尚未确认或不支持”。TASK-032 的能力门是正确行为。修测试夹具，让它们像真实配置那样声明该模型的高档能力（看 `src/core/` 里能力声明从哪里读，在测试的临时 XAGENTS_HOME 里写好），或者在不影响用例本意的前提下改用默认强度。优先在共用夹具（例如 `test/helpers.ts`）里一处解决。
- F-02：`chat-engine` 其余失败（「续接重建两种隔离…」「联网总开关关掉以后…」报“名字只能包含…”；「两位同时 @ FIFO 串行…」超时；「主人 @ 派出…」只派出第一位等）。先查清原因，夹具问题就改夹具。
- F-03：`test/lead-publication-safety.test.ts` 两项，把期待的报错改成现在“自动发布尚未具备项目授权”的文字；“没有写入任何规划字节、没有创建仓库”的检查必须保留。
- F-04：`src/core/channel-probe-consent.ts` 判断审批时效时，把读写耗时叠加到了注入的时间上。改成整个判断只取一次“当前时间”，让「无审批/错误动作/身份变更零启动，过期与回退拒绝」稳定通过，并新增一个“签发前 1ms”的边界用例。

## 已确认事实（禁止重新推导）
- 在 HEAD 2e8cb39 的干净副本里，`chat-engine`、`team-engine`、`lifecycle`、`listed` 同样失败，是早就存在的基线问题，不是工作区改动造成的。
- `lead-publication-safety` 在 HEAD 通过，是工作区里默认关闭的项目授权门造成的。授权门是对的，不能放宽。
- 隔离环境里 `ps` 会报 EPERM，`execution-guard*` 的个别用例会因此失败，不属于本轮范围，报告里注明即可。
- 原定三项（any 扫描器、桥白名单、runner 等待）已经修好，不要再动。

## Active findings
- `F-01`: 旧夹具没有声明 DeepSeek 高档能力。
- `F-02`: chat-engine 其余失败，原因待查。
- `F-03`: lead-publication-safety 断言过时。
- `F-04`: 审批时钟缺陷。

## 源码锚点（最多 5 个）
1. `test/helpers.ts` — 共用夹具与临时设置。
2. `test/chat-engine.test.ts`、`test/team-engine.test.ts` — 失败用例。
3. `test/lead-publication-safety.test.ts` — 过时断言。
4. `src/core/channel-probe-consent.ts` 与 `test/channel-probe-consent.test.ts` — 审批时钟。
5. `src/core/` 里推理能力声明的读取处 — 只读参考。

## 修改白名单
- `test/helpers.ts`
- `test/chat-engine.test.ts`
- `test/team-engine.test.ts`
- `test/lifecycle.test.ts`
- `test/listed.test.ts`
- `test/lead-publication-safety.test.ts`
- `test/channel-probe-consent.test.ts`
- `src/core/channel-probe-consent.ts`
- max_modified_files: `8`

## 明确非目标
- 除了 `channel-probe-consent.ts`，不改任何产品代码；不放宽能力门、授权门或其他规则。
- 不提交、不 push、不用 `git stash`。

## 定向验证（最多 5 条）
1. `XAGENTS_HOME=$(mktemp -d) node --test --test-timeout=120000 test/chat-engine.test.ts test/team-engine.test.ts test/lifecycle.test.ts test/listed.test.ts`
2. `XAGENTS_HOME=$(mktemp -d) node --test test/lead-publication-safety.test.ts test/channel-probe-consent.test.ts`
3. `XAGENTS_HOME=$(mktemp -d) npm test`（全量，大约十几分钟；隔离导致的 `ps` 失败单独列出）
4. `npm run typecheck`

## 禁止验证
不运行 build、e2e，不做真实外部调用。

## 已知基线失败
- 见复审记录的验证证据。

## 单次执行预算
- budget_mode: `prompt_soft`
- soft_timebox_minutes: `60`
- soft_call_limit: `50`
- runner_limit_reference: `none`
- max_correction_rounds: `1`
- on_budget_stop: `return partial + checkpoint; do not claim completed or blocked`

## 停止条件
- 某项失败必须改 `channel-probe-consent.ts` 以外的产品代码才能修：停下，写清楚是哪一项、产品哪里不对。

## 精简 Implementation Report（固定格式）
- outcome: `completed | partial | blocked`
- handoff: `none | checkpoint`
- stop_reason: 记录停止原因
- workspace_branch: 记录工作区与分支
- changed_files: 列出改动文件
- completed_scope: 逐条写明每个失败用例的原因和改法
- remaining_gaps: 记录剩余缺口
- anchors_touched: 列出代码锚点
- verification: `latest_code_covered`
  逐条记录命令、PASS/FAIL/NOT_RUN 与最新代码是否已覆盖。
- active_findings: 记录发现项状态
- scope_or_baseline_notes: 记录范围或基线变化
