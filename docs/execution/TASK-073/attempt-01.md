# Execution Capsule — TASK-073 / attempt-01

- handoff_contract: `1`
- capsule_schema: `2`
- dispatch_state: `CLOSED`
- planning_source: `docs/tasks/TASK-073.md`
- task_id: `TASK-073`
- attempt: `01`
- revision_reason: `initial`
- priority: `P1`
- difficulty: `Medium`
- required_planning_lookup: `none`

## 本轮唯一目标

实现两个可复用的负责人本地脚本，固定派活与验证的命令和结果路径。

## 本轮验收切片

1. `scripts/lead/dispatch.sh <cursor|codex> <任务轮次>`；轮次用手册现有 `TASK-057-a03` 的格式。拆分参数使用安全引用。提示词读 `/tmp/captain-lead/<轮次>.prompt.md`，报告写 `.report.md`，退出码写 `.exit`，另保留手册对应的供应商日志文件。严格复用执行手册“派活步骤”两种命令的程序、模型、高档推理、隔离选项；保留后台执行和退出码，能从手动终端和工具管理会话观察。已在跑或已有该轮结果时拒绝重复启动。失败也留下确切结果。
2. `scripts/lead/verify.sh <任务轮次> [test/下的测试文件…]`；先核对所有路径，限定相对 `test/` 下存在的常规文件，名称按独立参数传给测试。对 `..`、绝对路径、参数注入、目录与指向外部的链接一律拒绝。只用现有 Node 24 和 npm/POSIX 命令，无新增依赖。顺序执行 `npm run typecheck`、可选 `node --test --test-timeout=180000` 指定文件、`npm test`、`npm run test:ui`。每套独立临时 `XAGENTS_HOME`。日志及各套退出码为 `/tmp/captain-lead/<轮次>.verify-<套件>.log`、`.exit`；单套失败后照样跑后面的，脚本总体返回非零。无指定文件时略过该套。
3. 两个脚本以脚本所在仓库为根目录，输入只限文档参数。拒绝不安全的临时文件目标和轮次，已有提示词保留。不要支持自定义命令、供应商选项、记录目录或新增网络放行。用最小进程与锁文件守住后台发起和名称范围。
4. 定向替身覆盖两种派活参数、报告与退出码、重复/坏输入、验证校验、含空格路径、失败继续及临时登记隔离。区别内部终端测试夹具和实际用户命令，禁止启动真实 CLI 会话。若验证硬编码绝对路径，测试可只在临时脚本副本替换成替身，生产脚本不给环境变量覆盖命令。报告记录两个固定调用、进程是否脱离和验证套件后缀。执行手册由负责人更新。

## 已确认事实（禁止重新推导）

- 仓库目前没有 `scripts/lead/`，当前 macOS 负责人使用 Node 24。原手册的提示词、报告和日志共用 `/tmp/captain-lead/`，绝对路径常含空格。
- 一次外层 shell 在写退出码时出错，留下报告但没有退出码。工具环境以前直接将 `nohup ... &` 作为短 command 时看不到持续进程，后续用工具管理的长命令会话解决。脚本应按真实进程行为验后台，不只比较字符串。
- 固定脚本供后续重复使用，未经主人确认不得修改。初次实现已由主人授权。不得改手册、其他任务或既有测试。

## Active findings

- none

## 源码锚点（最多 5 个）

1. `docs/implementation/2026-11-30-codex-runbook.md` — 只读“派活步骤”两条命令。
2. `package.json` — typecheck、test、test:ui。
3. `scripts/install-app.sh` — 仓库 shell 入口风格。

## 修改白名单

- `scripts/lead/dispatch.sh`
- `scripts/lead/verify.sh`
- `test/lead-scripts.test.ts`
- max_modified_files: `3`

## 明确非目标

不改产品、计划台账或手册。不清理已有 `/tmp/captain-lead` 的资料。无提交、push、stash。

## 定向验证（最多 5 条）

1. `sh -n scripts/lead/dispatch.sh` 与 `sh -n scripts/lead/verify.sh`。
2. `XAGENTS_HOME=$(mktemp -d) node --test --test-timeout=120000 test/lead-scripts.test.ts`。
3. `XAGENTS_HOME=$(mktemp -d) npm run typecheck`。

## 禁止验证

不调用真实选手、真实负责人、真实用户配置，不打开窗口或联网。定向的派活脚本只用进程替身，验证脚本的各子命令也用替身。

## 已知基线失败

无现成脚本或定向旧测试。全量已知 TASK-058 通道探测回收超时。

## 单次执行预算

- budget_mode: `prompt_soft`
- soft_timebox_minutes: `25`
- soft_call_limit: `25`
- runner_limit_reference: `none`
- max_correction_rounds: `1`
- on_budget_stop: `return partial + checkpoint; do not claim completed or blocked`

## 停止条件

需扩大白名单、改原手册启动约束、新增依赖、凭据或权限时停止报告。

## 精简 Implementation Report（固定格式）

- outcome: `completed | partial | blocked`
- handoff: `none | checkpoint`
- stop_reason: 停止原因或 `none`
- workspace_branch: `[绝对路径] @ [分支]`
- changed_files: 仅列路径
- completed_scope: 逐条说明可见结果
- remaining_gaps: 具体缺口或 `none`
- anchors_touched: 仅列符号和测试名
- verification: 命令、`PASS | FAIL | NOT_RUN`、`latest_code_covered: yes | no`
- active_findings: `none` 或逐条列出
- scope_or_baseline_notes: 只写新事实
