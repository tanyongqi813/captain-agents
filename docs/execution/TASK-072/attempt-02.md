# Execution Capsule — TASK-072 / attempt-02

- handoff_contract: `1`
- capsule_schema: `2`
- dispatch_state: `CLOSED`
- planning_source: `docs/tasks/TASK-072.md`
- task_id: `TASK-072`
- attempt: `02`
- revision_reason: `changes_requested`
- priority: `P1`
- difficulty: `Medium`
- required_planning_lookup: `none`

## 本轮唯一目标

保存 Cursor 停滞档位遇到后置刷新或回包失败时，设置界面仍按实际配置回读。

## 本轮验收切片

- 复现关→试行档已落盘后保存调用报错。界面必须回读权威设置并显示实际档位及试行提醒，不可回到旧值“关”。落盘前确实失败时仍退回实际旧值并显示原错误。读不到真实档位时说明未确认，不能显示一个已经确认的旧档位。沿用统一控件和保存队列。

## 已确认事实（禁止重新推导）

- `app/main/actions.ts` 的 `settingsActions().set` 在写配置后再调用 `updated()` 和 `get()`，两者任一抛错都会使渲染端收到拒绝。`Settings` 的 `save` 目前只用 `saved.current` 回退，没有调用权威读接口。回读走已有 `window.xa.getSettings`；最小修改可以放在渲染的这一个失败分支。
- 第一轮桥参数、三档、正常保存、记录投影和任务详情均已核对，保留这些实现和旧测试断言。保存一次、失败回读一次，保持已有串行保护。

## Active findings

- `F-01`：对应 TASK-072 验收 1。试行设置已落盘，刷新或回包失败却退回旧档位，会让用户看到“关”而下一轮按试行档停手。

## 源码锚点（最多 5 个）

1. `app/renderer/components/Settings.tsx` — `save` 的异常分支和 Cursor 停滞设置行。
2. `test/ui/settings-workers.test.tsx` — 停滞保存失败及保存队列用例；追加模拟已落盘后回包失败、权威回读失败的用例。
3. `app/main/actions.ts` — `settingsActions` 中确认落盘和后置刷新顺序，仅供对照。

## 修改白名单

- `app/renderer/components/Settings.tsx`
- `test/ui/settings-workers.test.tsx`
- max_modified_files: `2`

## 明确非目标

其他字段、设置桥、已通过的任务详情、核心策略和原测试断言保留。本轮不运行真实模型、窗口或全量测试。

## 定向验证（最多 5 条）

1. `XAGENTS_HOME=$(mktemp -d /tmp/captain-lead/072-ui.XXXXXX) npm run test:ui -- test/ui/settings-workers.test.tsx` — 复现落盘前、后失败及无法回读，验证不假报关。
2. `XAGENTS_HOME=$(mktemp -d /tmp/captain-lead/072-ts.XXXXXX) npm run typecheck` — 类型通过。

## 禁止验证

设置 `TMPDIR=/tmp/captain-lead`，仅用本地替身。禁止联网、真实账户、用户配置，禁止删除文件、目录或运行会丢改动的 Git 命令。

## 已知基线失败

第一轮类型检查、定向桥 22 项、全量核心 1544 项和全量界面 393 项均通过。

## 单次执行预算

- budget_mode: `prompt_soft`
- soft_timebox_minutes: `18`
- soft_call_limit: `14`
- runner_limit_reference: `none`
- max_correction_rounds: `1`
- on_budget_stop: `return partial + checkpoint; do not claim completed or blocked`

## 停止条件

需改白名单之外、新依赖、新权限或已有受保护断言时停止报告。

## 精简 Implementation Report（固定格式）

- outcome: `completed | partial | blocked`
- handoff: `none | checkpoint`
- stop_reason: 停止原因或 `none`
- workspace_branch: `[绝对路径] @ [分支]`
- changed_files: 仅列路径
- completed_scope: 可见结果和测试
- remaining_gaps: 具体缺口或 `none`
- anchors_touched: 符号与测试名
- verification: 命令、`PASS | FAIL | NOT_RUN` 与 `latest_code_covered: yes | no`
- active_findings: `F-01` 解决状态
- scope_or_baseline_notes: 只写新事实
