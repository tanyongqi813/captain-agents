# Execution Capsule — TASK-073 / attempt-02

- handoff_contract: `1`
- capsule_schema: `2`
- dispatch_state: `CLOSED`
- planning_source: `docs/tasks/TASK-073.md`
- task_id: `TASK-073`
- attempt: `02`
- revision_reason: `checkpoint_resume`
- priority: `P1`
- difficulty: `Medium`
- required_planning_lookup: `none`

## 本轮唯一目标

从尚未写文件的检查点完成固定派活及验证脚本。

## 本轮验收切片

1. `scripts/lead/dispatch.sh <cursor|codex> <TASK-xxx-aNN>`，读 `/tmp/captain-lead/<轮次>.prompt.md`，沿用手册的后台 Cursor/Grok 和 Codex 启动参数及隔离，按轮次留 `.report.md`、`.exit` 及相应日志。同轮只启动一次，失败保留退出码。参数和路径安全，拒绝重用已在跑或已有结果的轮次。允许调用方用工具会话在后台看进度，验证结束码可读。
2. `scripts/lead/verify.sh <TASK-xxx-aNN> [test/下文件…]`，所有参数先校验。相对路径必须是 `test/` 内存在的文件，拒绝参数注入、绝对路径、父目录和越界链接。按顺序跑 `npm run typecheck`、指定时运行 `node --test --test-timeout=180000`、`npm test`、`npm run test:ui`。每套独立临时 `XAGENTS_HOME`，输出 `<轮次>.verify-*.log` 与相同套件的 `.exit`。有失败继续跑余下套件并返回非零。
3. 从脚本目录定位仓库。引用带空格的路径和输入，不引入自定义命令、环境覆盖供应商命令或新增依赖。保护现有提示词和结果免遭覆盖。离线测试用替身检查启动参数、同轮拒绝、输出和退出码、失败续跑、参数逃逸和登记隔离。只在测试临时副本替换绝对 CLI 路径。与真实运行目录分开；Windows 仅在适用时测。

## 已确认事实（禁止重新推导）

- 上轮程序退出且白名单零改动。启动命令的参数依据在手册“派活步骤”中保留。仓库的 Node 24 可实现清晰的验证和后台启停。手册已由负责人补固定入口和脚本改动须问主人的规定。
- 工作路径可能带空格。工具环境的简单 `nohup ... &` 曾在外层会话结束后没有留住进程，需确认实际后台运行和退出码路径。可复用工具管理的长命令会话维持外层，内部后台不应丢退出码。
- TASK-057 有其他未提交改动，保留。没有现成脚本。

## Active findings

- none

## 源码锚点（最多 5 个）

1. `docs/implementation/2026-11-30-codex-runbook.md` — 只读“派活步骤”里的原命令。
2. `package.json` — typecheck、test、test:ui。
3. `scripts/install-app.sh` — shell 入口惯例。

## 修改白名单

- `scripts/lead/dispatch.sh`
- `scripts/lead/verify.sh`
- `test/lead-scripts.test.ts`
- max_modified_files: `3`

## 明确非目标

不改运行时、手册或其它文件，不启动真实选手，不联网，不提交、不 push、不 stash。

## 定向验证（最多 5 条）

1. `sh -n scripts/lead/dispatch.sh` 与 `sh -n scripts/lead/verify.sh`。
2. `XAGENTS_HOME=$(mktemp -d) node --test --test-timeout=120000 test/lead-scripts.test.ts`。
3. `XAGENTS_HOME=$(mktemp -d) npm run typecheck`。

## 禁止验证

执行者不跑全量。只用终端替身和临时数据，不打开窗口。

## 已知基线失败

脚本未建。全量 TASK-058 已记录通道探测回收超时。

## 单次执行预算

- budget_mode: `prompt_soft`
- soft_timebox_minutes: `25`
- soft_call_limit: `25`
- runner_limit_reference: `none`
- max_correction_rounds: `1`
- on_budget_stop: `return partial + checkpoint; do not claim completed or blocked`

## 停止条件

需扩大白名单或改原手册启动约束、新增依赖、权限、凭据时停止报告。

## 精简 Implementation Report（固定格式）

- outcome: `completed | partial | blocked`
- handoff: `none | checkpoint`
- stop_reason: 停止原因或 `none`
- workspace_branch: `[绝对路径] @ [分支]`
- changed_files: 仅列路径
- completed_scope: 逐条说明可见结果和测试
- remaining_gaps: 具体缺口或 `none`
- anchors_touched: 仅列符号和测试名
- verification: 命令、`PASS | FAIL | NOT_RUN`、`latest_code_covered: yes | no`
- active_findings: `none` 或逐条列出
- scope_or_baseline_notes: 只写新事实
