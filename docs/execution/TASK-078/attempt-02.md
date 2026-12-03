# Execution Capsule — TASK-078 / attempt-02

- handoff_contract: `1`
- capsule_schema: `2`
- dispatch_state: `CLOSED`
- planning_source: `docs/tasks/TASK-078.md`
- task_id: `TASK-078`
- attempt: `02`
- revision_reason: `changes_requested`
- priority: `P1`
- difficulty: `Medium`
- required_planning_lookup: `none`

## 本轮唯一目标

保存和重读授权时只认 Git 中确实存在的同名本地分支及其提交。

## 本轮验收切片

- `branchTip` 用 Git 的权威引用格式校验及精确查找。查 `refs/heads/<branch>` 本身，禁止短名补全、标签或远端回退。可用 `git check-ref-format` 和 `git show-ref --verify --hash`。核对返回对象本身是 commit。让保存和读取继续共用这一个入口。
- 临时 Git 仓库里只有名为 `refs/heads/<branch>` 的标签时，新授权须在写入前拒绝；真实分支获准后被删除、只剩该标签时，读取授权须拒绝。保留真实分支、旧记录和其他拒绝测试。

## 已确认事实（禁止重新推导）

- 第一轮 `rev-parse --verify --end-of-options refs/heads/<branch>` 会回退到 `refs/tags/refs/heads/<branch>`。负责人已用临时仓库复现经既有桌面桥保存成功并被 `readQueueActivation` 冷读接受。
- 现有 `git` 封装用参数数组。引用语法由 Git 校验，不另补一套规则；记录解析可保留类型和长度边界。

## Active findings

- `F-01`：验收 1、2，缺失本地分支时同名标签可取得或延续项目授权。

## 源码锚点（最多 5 个）

1. `src/core/queue-consent.ts` — `branchTip`、`parseActivation`。
2. `test/autopilot-desktop.test.ts` — 激活范围测试和临时项目夹具。

## 修改白名单

- `src/core/queue-consent.ts`
- `test/autopilot-desktop.test.ts`
- max_modified_files: `2`

## 明确非目标

本轮只修引用核对。保持现有桥、登记格式、锁、成效范围、旧测试行为及启动状态。

## 定向验证（最多 5 条）

1. `TMPDIR=/tmp/captain-lead XAGENTS_HOME=$(mktemp -d /tmp/captain-lead/078-a02-tests.XXXXXX) node --test --test-timeout=180000 test/autopilot-desktop.test.ts` — 通过。
2. `XAGENTS_HOME=$(mktemp -d /tmp/captain-lead/078-a02-types.XXXXXX) npm run typecheck` — 通过。

## 禁止验证

不跑全量套件、真实窗口、真实选手或联网。Git 标签和分支操作仅限测试自己创建的临时仓库。

## 已知基线失败

F-01 可在本地临时 Git 仓库稳定复现，原定向用例未覆盖此场景。

## 单次执行预算

- budget_mode: `prompt_soft`
- soft_timebox_minutes: `14`
- soft_call_limit: `10`
- runner_limit_reference: `none`
- max_correction_rounds: `1`
- on_budget_stop: `return partial + checkpoint; do not claim completed or blocked`

## 停止条件

需要调整授权记录格式、既有桥或白名单外文件时先报告。

## 精简 Implementation Report（固定格式）

- outcome: `completed | partial | blocked`
- handoff: `none | checkpoint`
- stop_reason: 原因或 `none`
- workspace_branch: 绝对路径和分支
- changed_files: 仅列路径
- completed_scope: 可见结果与覆盖
- remaining_gaps: 缺口或 `none`
- anchors_touched: 符号与测试名
- verification: 命令、`PASS | FAIL | NOT_RUN` 与 `latest_code_covered: yes | no`
- active_findings: `F-01` 结果
- scope_or_baseline_notes: 新事实
