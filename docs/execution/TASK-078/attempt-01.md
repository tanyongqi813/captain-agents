# Execution Capsule — TASK-078 / attempt-01

- handoff_contract: `1`
- capsule_schema: `2`
- dispatch_state: `CLOSED`
- planning_source: `docs/tasks/TASK-078.md`
- task_id: `TASK-078`
- attempt: `01`
- revision_reason: `initial`
- priority: `P1`
- difficulty: `Medium`
- required_planning_lookup: `none`

## 本轮唯一目标

在已有桌面同意记录中保存并重新核对主人确认的项目激活范围。

## 本轮验收切片

1. `queueConsentRecord` 原确认请求增加可选 `activation`，形状为 `{ allowDraft: boolean, network: boolean, projects: { project: string, branch: string, base: string }[] }`。项目与旧 scope 的顺序及集合一致。branch 为本地分支名，base 是该分支实际完整提交。复用已登记仓库真路径和原有预算/选手范围。
2. 复用现有锁、指纹和原子写。仅新记录有 activation 时纳入指纹；旧记录指纹与旧接口兼容。同请求同范围幂等，变化拒绝。成功保存也不启动。
3. 增加核心读取校验，按授权编号、指纹和项目重读并返回绑定。拒绝旧记录、到期、撤销、换址、分支或起点变化、归档、联网变化和现行选手策略变化。时间与项目状态由平台读取。测试覆盖确认、记录重放、有效冷读和拒绝路径，旧预期保持。

## 已确认事实（禁止重新推导）

- `queue-consent.ts` 已有受限 schema、写锁、项目绑定、现行政策检查和撤销。保持一个登记文件。
- `queueConsentActions` 运行在桌面主进程，既有桥要求 `confirmed: true`。预加载透传同一接口。
- `worktree.ts::git` 使用参数数组。用 `refs/heads/` 和现有 Git 入口核对真实分支。

## Active findings

- none

## 源码锚点（最多 5 个）

1. `src/core/queue-consent.ts` — `scope`、`checked`、`recordQueueConsent`、`assertOfflineQueueConsent`。
2. `app/main/autopilot-bridge.ts` — `queueConsentActions`。
3. `app/shared/ipc.ts` — 既有队列授权 IPC 类型。
4. `src/core/worktree.ts` — `git`。
5. `test/autopilot-desktop.test.ts` — 已有桌面授权锁、重放及坏记录用例。

## 修改白名单

- `src/core/queue-consent.ts`
- `app/main/autopilot-bridge.ts`
- `app/shared/ipc.ts`
- `test/autopilot-desktop.test.ts`
- max_modified_files: `4`

## 明确非目标

保留返回的未激活状态。桌面页面、后台启动、快照、规划写入、领取、CLI 授权入口与选手策略超出本轮。已有测试行为不改。

## 定向验证（最多 5 条）

1. `TMPDIR=/tmp/captain-lead XAGENTS_HOME=$(mktemp -d /tmp/captain-lead/078-tests.XXXXXX) node --test --test-timeout=180000 test/autopilot-desktop.test.ts` — 通过。
2. `XAGENTS_HOME=$(mktemp -d /tmp/captain-lead/078-types.XXXXXX) npm run typecheck` — 通过。

## 禁止验证

不跑全量套件、真实窗口、真实选手或联网。使用临时登记和临时 Git 仓库。保留现有工作区。

## 已知基线失败

无已知定向失败。

## 单次执行预算

- budget_mode: `prompt_soft`
- soft_timebox_minutes: `22`
- soft_call_limit: `16`
- runner_limit_reference: `none`
- max_correction_rounds: `1`
- on_budget_stop: `return partial + checkpoint; do not claim completed or blocked`

## 停止条件

需要改变既有确认口径、启动行为或白名单时先报告。

## 精简 Implementation Report（固定格式）

- outcome: `completed | partial | blocked`
- handoff: `none | checkpoint`
- stop_reason: 停止原因或 `none`
- workspace_branch: 绝对路径和分支
- changed_files: 仅列路径
- completed_scope: 可见结果与覆盖
- remaining_gaps: 具体缺口或 `none`
- anchors_touched: 符号与测试名
- verification: 命令、`PASS | FAIL | NOT_RUN` 和 `latest_code_covered: yes | no`
- active_findings: `none`
- scope_or_baseline_notes: 新事实
