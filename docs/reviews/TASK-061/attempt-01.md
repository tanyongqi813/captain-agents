# Review Record — TASK-061 / attempt-01

- task_id: `TASK-061`
- handoff_contract: `1`
- attempt: `01`
- capsule: `docs/execution/TASK-061/attempt-01.md`
- reviewed_at: `2026-12-01`
- verdict: `CHANGES_REQUESTED`
- reviewer_role: `lead-ai`

## 审查范围
- implementation_report: Codex 执行 attempt-01 的精简报告（outcome `blocked`，handoff `checkpoint`，零改动）。
- diff_scope: 无代码改动；复审执行者列出的白名单外必改位置。
- acceptance_slice: 胶囊验收切片 1～8。

## 验证证据
- `git status` / `git diff` → 白名单内零改动（负责人复核）。
- 负责人核对源码，确认执行者指出的缺口属实：`src/core/policy.ts` 第 10 行对设置里没写到的选手缺省开启；`src/core/runner.ts` 第 214～221 行要在环境变量过滤之后才注入登录（照 Cursor 的 `login` 做法），这需要同时改 `src/core/job.ts` 的 `Command.login`。
- 其余定向测试 → NOT_RUN（没有实现）。

## Findings
- 无执行者问题。白名单缺口是负责人写胶囊时漏查的规划问题：漏了 `policy.ts`、`job.ts`、`runner.ts`、`activity.ts`、`listed.ts`、`models.ts`，以及类型检查必改的 `quota.ts`。执行者按停止条件停下，没有扩大范围，处理正确。

## 架构与范围结论
新增选手通道必须一次接完所有“else 默认 Cursor”的位置，不能拆成半套。下一轮按执行者给出的清单扩大白名单，其余要求不变。

## 优先级复核
已复核，无调整。

## 下一状态
- task_status: `READY_FOR_CORRECTION`
- next_action: `checkpoint_resume`
- next_capsule: `docs/execution/TASK-061/attempt-02.md`
- active_findings_for_next_attempt: `none`
