# Workbench handoff contract

- handoff_contract: `1`

This is the single authoritative shared format contract between the lead-AI skill and a dispatch workbench. Other references link here instead of redefining these fields.

## Responsibility boundary

- `docs/TASK_LIST.md` is an index for ordering, status, dependencies, and eligibility checks. It is never executor prompt content.
- `docs/tasks/TASK-XXX.md` stores durable planning facts. A workbench may read it to qualify work, but must not send the whole file downstream.
- `docs/execution/TASK-XXX/attempt-NN.md` is the only shared execution body. A workbench may add a channel adapter around it without replacing or expanding it.
- `docs/reviews/TASK-XXX/attempt-NN.md` stores immutable review evidence and is not executor prompt content.

## TASK_LIST

The first three columns and the full canonical header are fixed:

```markdown
| ID | 标题 | 状态 | 优先级 | 难度 | 前置任务 | 当前执行 |
|---|---|---|---|---|---|---|
| [TASK-002](tasks/TASK-002.md) | 后端公共基建 | READY | P0 | High | TASK-001 | attempt-01 |
```

The ID cell is exactly `[TASK-N](tasks/TASK-N.md)`. One row represents one Task; mixed micro-batch states are invalid. Allowed states are `DRAFT`, `READY`, `IN_PROGRESS`, `CHANGES_REQUESTED`, `PASSED`, `PASSED_WITH_NOTES`, and `BLOCKED`.

## Task Spec metadata

```markdown
# TASK-XXX — 标题

- handoff_contract: `1`
- status: `DRAFT | READY | IN_PROGRESS | CHANGES_REQUESTED | PASSED | PASSED_WITH_NOTES | BLOCKED`
- priority: `P0 | P1 | P2 | P3`
- difficulty: `Low | Medium | High`
- dependencies: `TASK-YYY[PASSED|PASSED_WITH_NOTES], TASK-ZZZ[PASSED] | none`
- current_attempt: `NN | none`
```

The durable sections remain defined by `task-spec.md`. Attempt reports, logs, and review history are forbidden.

## Execution Capsule additions

Schema 2 Capsules add:

```markdown
- handoff_contract: `1`
- capsule_schema: `2`
- dispatch_state: `READY | CLAIMED | CLOSED`
```

A Task is dispatchable only when its Task Spec and TASK_LIST row are `READY`, declared dependencies meet their accepted terminal states, `current_attempt` resolves to a Capsule, Task ID/attempt/planning source agree, `dispatch_state` is `READY`, and structural validation passes.

## Review Record addition

Every new Review Record includes `handoff_contract: 1`. A passing verdict closes the current Capsule. A requested correction creates the next immutable delta Capsule; old Capsules and Review Records are never overwritten.

## Machine result

Repository verification returns stable JSON with at least:

```json
{"contractVersion": 1, "tasks": [], "ready": [], "dispatchable": [], "diagnostics": []}
```

Diagnostics have stable `code`, `severity`, `taskId`, `path`, and `message` fields. Structural success proves format and cross-reference consistency, not source-anchor semantics or runner-enforced budgets.

## Legacy migration parsing

The migration parser accepts common legacy Chinese metadata written with either `:` or `：`, including `状态`, `优先级`, `难度` / `难度等级`, `前置任务`, `当前执行`, and `下一轮`. It also recognizes dependency prose only when the accepted terminal state is explicit, such as “评审为 `PASSED` 或 `PASSED_WITH_NOTES`” or “已通过”. Ambiguous dependency prose remains an error; the migrator must not guess.

When `current_attempt` is absent, an explicit `下一轮` Capsule path is authoritative. Otherwise the latest existing Capsule may be inferred only for an active Task (`READY`, `IN_PROGRESS`, or `CHANGES_REQUESTED`). TASK_LIST migration replaces only its Markdown table and preserves surrounding project notes. Missing durable Task Spec sections are appended as `待确认`; no source anchor, file whitelist, validation command, baseline, or dispatchable Capsule is invented.

## 工作台权威与 Python 补充

公开字段仍是上面的 `handoff_contract: 1`。旧中文台账、旧元数据和迁移规则保持上一节，不另起一套格式。

工作台的 `readHandoffReport`（`loadHandoffFiles` 读文件，`assembleHandoff` 汇总，`splitRelations` 认父子关系）是准入权威。技能里的 `validate_repository` 只复核对齐过的文档形状：契约版本、章节、状态、优先级、难度、七列表、交叉引用、依赖和胶囊元数据。它不是拆分、路径越界、截断或标题编号的第二套准入。两边诊断句语言不同（工作台中文，Python 英文）；共用夹具只对照 `dispatchable` 和完整诊断码，不对照句子。

Python 会多报一个工作台不发的 `TASK_LIST_ID`（台账行里认不出任务编号）。工作台对这种行是直接跳过。不要为了这句话去改任何一边。

机器结果仍然至少包含 `contractVersion`、`tasks`、`ready`、`dispatchable`、`diagnostics`。关系有效时工作台可以另外带上 `splitGroups`。`severity: info` 的诊断不单独把任务算进错误集；`taskId` 为 `null` 的错误会让整份 `dispatchable` 变空。

## 工作台诊断码

下列代码都来自 `src/core/task-plan.ts` 的现有诊断。除注明外，严重级别是 `error`。

读取边界（只在 `loadHandoffFiles`，随 `readHandoffReport` 进入结果；Python 不报这些码）：

- `TASK_LIST_ESCAPE`：任务台账的真实路径跑到仓库外，不读内容。文本按缺失继续汇总，所以还会带上 `TASK_LIST_MISSING` 和 `TASK_LIST_COLUMNS`。
- `TASK_LIST_MISSING`：没有台账，或台账不是普通文件。
- `TASK_LIST_TRUNCATED`：台账超过 512 KiB。截断后的文本仍进入汇总。
- `SPEC_ESCAPE`：任务说明的真实路径跑到仓库外，不读内容。台账里仍有这一行时，汇总再报 `SPEC_MISSING`。
- `SPEC_MISSING`：任务说明不是普通文件，或台账有这一行但没有对应说明。
- `SPEC_TRUNCATED`：任务说明超过 256 KiB。截断后的文本仍进入汇总，不能据此迁移。
- `CAPSULE_ESCAPE` / `REVIEW_ESCAPE`：执行说明或审查记录的真实路径跑到仓库外，不读内容。
- `CAPSULE_TRUNCATED` / `REVIEW_TRUNCATED`：执行说明或审查记录超过 256 KiB。截断后的文本仍进入汇总。

台账、任务说明和依赖（`assembleHandoff`）：

- `TASK_LIST_COLUMNS`：表头不是约定的七列。
- `TASK_LIST_DUPLICATE`：台账里任务编号重复。
- `TASK_LIST_LINK`：编号格不是 `[TASK-数字](tasks/TASK-数字.md)`。
- `AMBIGUOUS_STATUS` / `UNKNOWN_STATUS`：台账或任务说明的状态含糊，或无法识别。同一码用于两处。
- `SPEC_ID_MISSING`：交给汇总的文件名里没有任务编号。按目录读取时只收 `TASK-数字.md`，正常读取不会走到这里。
- `SPEC_ID_MISMATCH`：标题里的任务编号和文件名不一致。以文件名为准，不改名。Python 不报这个码，它改用标题里的编号当任务身份。
- `DUPLICATE_TASK_ID`：同一个编号有多份任务说明。
- `CONTRACT_VERSION`：任务说明的 `handoff_contract` 不是 `1`。
- `TASK_SECTIONS`：任务说明缺少耐久章节。
- `PRIORITY` / `DIFFICULTY`：优先级或难度无法识别。
- `TASK_LIST_ENTRY_MISSING`：任务说明没有出现在台账里。
- `STATUS_MISMATCH`：台账状态和任务说明不一致。
- `INDEX_FACT_MISMATCH`：台账里的优先级或难度和任务说明不一致。
- `ATTEMPT_MISMATCH`：台账里的当前执行和任务说明不一致。
- `DEPENDENCY_UNPARSEABLE`：前置任务写了但认不出来。
- `DEPENDENCY_MISSING`：前置任务不存在。
- `DEPENDENCY_UNSATISFIED`：前置任务还没到写明的终态。严重级别是 `info`。
- `DEPENDENCY_CYCLE`：依赖成环。`taskId` 为 `null`。
- `READY_ATTEMPT_MISSING`：`READY` 没有当前执行指针。
- `READY_CAPSULE_MISSING`：`READY` 找不到当前这一轮执行说明。
- `CAPSULE_CROSS_REFERENCE`：执行说明的契约版本、结构版本、派发状态、任务编号、轮次或规划来源和任务对不上。
- `CAPSULE_SECTIONS`：执行说明缺少章节。
- `CAPSULE_METADATA`：执行说明缺少 `revision_reason`、`priority`、`difficulty` 或 `required_planning_lookup`。缺几项报几条。

审查记录：

- `REVIEW_CONTRACT`：审查记录的 `handoff_contract` 不是 `1`。
- `REVIEW_PATH`：审查记录的路径和里面的任务、轮次不一致。
- `REVIEW_CROSS_REFERENCE`：指向的执行说明不存在，或路径不一致。
- `PASSED_CAPSULE_OPEN`：结论已是 `PASSED` 或 `PASSED_WITH_NOTES`，对应执行说明却不是 `CLOSED`。
- `REVIEW_NEXT_CAPSULE`：`CHANGES_REQUESTED` 时，下一轮执行说明没有按顺序接上。
- `REVIEW_NEXT_ACTION`：审查记录的 `next_action` 和下一轮 `revision_reason` 不一致。`correction` 对应 `changes_requested`，`checkpoint_resume` 对应 `checkpoint_resume`。

拆分（只由工作台判定；无效时一条 `SPLIT_RELATION_INVALID`，`taskId` 为 `null`，整份都不可派发）：

- `SPLIT_RELATION_INVALID`：父子关系、胶囊指纹或子项依赖无效。

## 父子任务

父任务说明用 `split_relation` 写一条 JSON，最长 32768 字符。子任务说明各自写 `parent_task` 和 `parent_capsule`。通过后的汇合证据写在父任务的 `split_completion`。这些字段不改变上面的公开契约 1。

`split_relation` 的形状：

```json
{
  "schema": 1,
  "parent": "TASK-100",
  "attempt": "01",
  "capsule": "<64 位十六进制指纹>",
  "join": "independent-review",
  "children": [
    { "taskId": "TASK-101", "node": "child-a", "dependsOn": [] }
  ]
}
```

`splitRelations` 同时要求：

- 这份说明的路径就是 `docs/tasks/<parent>.md`，`join` 只能是 `independent-review`，`attempt` 是 2 到 4 位数字。
- `capsule` 等于 `docs/execution/<parent>/attempt-<attempt>.md` 那一份正文的 `capsuleFingerprint`：只把换行收成 `\n`，其余一字不改，再取 SHA-256 十六进制。
- 父任务要么 `current_attempt` 等于该轮次且状态是 `READY`、`IN_PROGRESS` 或 `CHANGES_REQUESTED`，要么状态已是 `PASSED` 或 `PASSED_WITH_NOTES` 并且 `validSplitCompletion` 认当前汇合证据。
- 子项 1 到 16 个。`taskId` 互不相同，也不能是父任务；`node` 互不相同，并且匹配 `^[a-z][a-z0-9-]{0,31}$`。
- `dependsOn` 里的编号互不相同，每个都必须是别的子项。子项说明里的依赖要覆盖这些边，并且接受状态含 `PASSED`；反过来，子项依赖里指向兄弟的边也必须写进 `dependsOn`。子项之间不能成环。
- 每个子项说明的 `parent_task` 是父编号，`parent_capsule` 是上面的指纹。一个子项只能属于一个父任务。说明里写了 `parent_task` 或 `parent_capsule`，却对不上这张归属表，整组无效。父任务自己也不能通过子项串成环。

组状态记在 `splitGroups`：父任务已是 `PASSED` 或 `PASSED_WITH_NOTES` 时为 `completed`；否则子项全都已是这两种状态时为 `awaiting_review`；再否则为 `waiting_children`。关系有效时，父任务和全部子项都不进入 `dispatchable`。子项全部通过不等于父任务通过。

`splitChildEvidence` 只认每个子项当前的说明、已 `CLOSED` 的执行说明，以及 `reviewer_role` 为 `lead-ai`、结论为 `PASSED` 或 `PASSED_WITH_NOTES` 的审查记录，并记下这三份正文的指纹。`validSplitCompletion` 要求 `split_completion` 的键正好是 `attempt`、`candidate`、`children`、`reviewCapsule`、`reviewJob`、`run`、`schema`、`source`：`schema` 为 `1`，`attempt` 比关系里的轮次大 1 且等于父任务当前轮次，`source` 是关系里的指纹，`children` 与当前证据逐字相同，父任务这一轮的执行说明已 `CLOSED`、审查记录由 `lead-ai` 给出通过结论，并且 `reviewCapsule` 是把该执行说明的 `dispatch_state` 改成 `CLAIMED` 之后的指纹。旧的“全部通过”摘要不能代替这三份当前文件。

## 共用夹具

`tests/fixtures/workbench/shared.json` 把每个案例写成相对路径到 Markdown 正文，并手写 `expectedDispatchable` 和完整的 `expectedCodes`。工作台测试把这些文件写进临时 Git 仓库、放进暂存区，再调用 `readHandoffReport`。Python 用同一批文件调用 `validate_repository`。谁也不用对方的输出当期望。

`authority: shared` 的案例两边都必须对上。`authority: workbench` 的案例只由工作台测试核对，用来固定 `SPEC_ID_MISMATCH` 和 `SPLIT_RELATION_INVALID`；不在 Python 里加平行规则。路径越界和截断依赖符号链接或超限文件，不能收成小段 Markdown，所以只在上面列码，不放进这批夹具。原有 `cases.json` 仍只服务迁移兼容。
