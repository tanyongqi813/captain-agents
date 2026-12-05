# Execution Capsule — TASK-069 / attempt-03

- handoff_contract: `1`
- capsule_schema: `2`
- dispatch_state: `CLOSED`
- planning_source: `docs/tasks/TASK-069.md`
- task_id: `TASK-069`
- attempt: `03`
- revision_reason: `changes_requested`
- priority: `P1`
- difficulty: `Medium`
- required_planning_lookup: `none`

## 本轮唯一目标

旧设置测试按既定顺序验证已经添加的无人看守分页。

## 本轮验收切片

1. `settings-workers.test.tsx` 的有项目视图完整名单在“项目”和“选手与模型”之间加入“无人看守”，保留精确比较。
2. `switch-nav.test.tsx` 的键盘路径在第二次下移断言选中“无人看守”，再下移一次到“选手与模型”。保留焦点、Esc、记忆、存储不可用检查。

## 已确认事实（禁止重新推导）

- 当前有项目视图的顺序为通用 → 项目 → 无人看守 → 选手与模型 → 通知 → 联网 → 看板颜色 → 接入 AI。没有项目视图的名单保持原样。
- 负责人批准这两处旧断言同步。第二轮安全修正已通过，构建和本机窗口通过，核心全量零失败。

## Active findings

- `F-02`：旧分页断言与新增的正式分页顺序不符。

## 源码锚点（最多 5 个）

1. `test/ui/settings-workers.test.tsx` — 厂家分组测试的分页名单。
2. `test/ui/switch-nav.test.tsx` — 设置窗口下移、焦点和记忆。

## 修改白名单

- `test/ui/settings-workers.test.tsx`
- `test/ui/switch-nav.test.tsx`
- max_modified_files: `2`

## 明确非目标

生产代码、其他测试、已有通过用例和安全断言均不改。

## 定向验证（最多 5 条）

1. `XAGENTS_HOME=$(mktemp -d) npm run test:ui -- test/ui/settings-workers.test.tsx test/ui/switch-nav.test.tsx`
2. `git diff --check`

## 禁止验证

不跑核心全量、构建、窗口或联网。

## 已知基线失败

- 界面全量仅这两条旧分页断言失败。

## 单次执行预算

- budget_mode: `prompt_soft`
- soft_timebox_minutes: `10`
- soft_call_limit: `8`
- runner_limit_reference: `none`
- max_correction_rounds: `1`
- on_budget_stop: `return partial + checkpoint; do not claim completed or blocked`

## 停止条件

任何超过两处断言的改动先报告。

## 精简 Implementation Report（固定格式）

- outcome: `completed | partial | blocked`
- handoff: `none | checkpoint`
- stop_reason: 原因或 `none`
- workspace_branch: 绝对路径和分支
- changed_files: 仅路径
- completed_scope: 断言同步结果
- remaining_gaps: 缺口或 `none`
- anchors_touched: 测试名
- verification: 命令、`PASS | FAIL | NOT_RUN`、`latest_code_covered: yes | no`
- active_findings: `F-02 → resolved/unresolved`
- scope_or_baseline_notes: 新事实
