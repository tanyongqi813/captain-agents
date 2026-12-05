# Execution Capsule — TASK-065 / attempt-02

- handoff_contract: `1`
- capsule_schema: `2`
- dispatch_state: `CLOSED`
- planning_source: `docs/tasks/TASK-065.md`
- task_id: `TASK-065`
- attempt: `02`
- revision_reason: `changes_requested`
- priority: `P2`
- difficulty: `Medium`
- required_planning_lookup: `none`

## 本轮唯一目标

Python 共用夹具只写入其自身新建的临时目录。

## 本轮验收切片

- 把夹具的相对路径解析为实际目标，在建目录、写正文前拒绝空目标、绝对路径或逃出临时目录的路径。核对入口与目标的实际位置，继续支持合法 `docs/...`。
- 新增小回归让含 `..` 的越界路径被拒，确认没有尝试写入目录外。六个共用方案和原 Python 41 项仍通过。

## 已确认事实（禁止重新推导）

- 现有的 `path.is_relative_to(repo)` 是字面路径判断，`repo / '..' / ...` 返回真。使用解析后的临时目录及目标就可解决，不改任何生产校验。

## Active findings

- `F-01`：Python 夹具在写之前没有核对解析后的位置。

## 源码锚点（最多 5 个）

1. `skills/architect-pm-handoff/tests/test_shared_workbench_contract.py` — `test_shared_cases_match_handwritten_expectations`。

## 修改白名单

- `skills/architect-pm-handoff/tests/test_shared_workbench_contract.py`
- max_modified_files: `1`

## 明确非目标

不改夹具数据、生产校验、契约、其它测试或本机安装。

## 定向验证（最多 5 条）

1. `PYTHONDONTWRITEBYTECODE=1 python3 -m unittest discover -s skills/architect-pm-handoff/tests`
2. `git diff --check`

## 禁止验证

不跑 Node 全量、构建、真实窗口、真实选手或联网，不读私人配置。

## 已知基线失败

- 路径判断由负责人纯逻辑复现；原 44 项已通过。

## 单次执行预算

- budget_mode: `prompt_soft`
- soft_timebox_minutes: `10`
- soft_call_limit: `8`
- runner_limit_reference: `none`
- max_correction_rounds: `1`
- on_budget_stop: `return partial + checkpoint; do not claim completed or blocked`

## 停止条件

需要修改其它文件时停下报告。

## 精简 Implementation Report（固定格式）

- outcome: `completed | partial | blocked`
- handoff: `none | checkpoint`
- stop_reason: 原因或 `none`
- workspace_branch: 绝对路径和分支
- changed_files: 仅路径
- completed_scope: 实际结果
- remaining_gaps: 具体缺口或 `none`
- anchors_touched: 函数和测试名
- verification: 命令、`PASS | FAIL | NOT_RUN`、`latest_code_covered: yes | no`
- active_findings: `F-01 → resolved/unresolved`
- scope_or_baseline_notes: 新事实
