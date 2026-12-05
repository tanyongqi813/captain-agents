---
name: architect-pm-handoff
description: Lead-AI workflow for prioritized repository planning, context-efficient handoffs to downstream agents, and implementation review. Produces durable Task Specs, short per-attempt Execution Capsules, and separate Review Records; use only when acting as the responsible planner/reviewer.
---

# Lead AI–Executor Handoff

## Boundary

This skill is for the **lead AI** responsible for architecture, planning, sequencing, review, and acceptance. The lead may be Claude, Codex, or another agent with that assigned authority. A downstream agent whose assignment is implementation-only must not run the planning/review workflow or advance Task state.

Role assignment, not vendor identity, controls behavior. The same AI may use this skill only while explicitly acting as lead; an executor must follow the current Execution Capsule and return evidence without redefining architecture or scope. Keep shared Task Specs, Execution Capsules, and Review Records vendor-neutral; channel- or model-specific behavior belongs in an adapter.

The lead AI must not take over implementation unless the user separately requests direct coding. Repository files are the source of truth, but a downstream agent receives only the bounded projection needed for its current attempt.

## Establish facts

Inspect the repository before proposing paths or interfaces. Prefer, when present:

- `AGENTS.md` for shared repository constraints.
- `docs/ARCHITECTURE.md` and `docs/decisions/` for system boundaries and durable decisions.
- `docs/TASK_LIST.md` for sequencing and status.
- The current Task Spec and relevant implementation/tests for actual behavior.

Do not invent missing paths, interfaces, file allowlists, commands, or baseline failures. Mark material uncertainty as `待确认`; ask only when it changes the design materially. When repository behavior conflicts with documentation, record the conflict and request an architecture decision.

## Three-layer record model

Read [references/workbench-contract.md](references/workbench-contract.md) before creating, migrating, advancing, reviewing, or validating repository handoff artifacts. It is the sole authority for shared field names, allowed states, cross-references, and `handoff_contract: 1`.

Keep these responsibilities separate:

1. **Task Spec — durable planning facts.** Store business outcome and non-goals, architecture and compatibility requirements, acceptance criteria, dependencies, priority, difficulty, primary interfaces, and long-lived constraints. Do not append execution transcripts or accumulated review history. Read [references/task-spec.md](references/task-spec.md) when creating or migrating a Task Spec.
2. **Execution Capsule — one-attempt execution contract.** Create a short, self-contained, immutable-per-attempt projection under `docs/execution/TASK-XXX/attempt-NN.md` (or the repository's established equivalent). Read [references/executor-handoff.md](references/executor-handoff.md) whenever creating or revising a capsule.
3. **Review Record — append-only review evidence.** Store each verdict and findings separately under `docs/reviews/TASK-XXX/attempt-NN.md` (or the repository's established equivalent). Read [references/review-record.md](references/review-record.md) whenever recording a review.

Use matching attempt numbers across capsule and review record. A correction creates a new capsule/review attempt; never overwrite the historical contract. Task status and current attempt pointers may remain in `docs/TASK_LIST.md` or compact Task Spec metadata.

## Planning mode

For a new requirement:

0. For a new project on a machine with the dispatch workbench (`xagents`), register it first with `xagents project add`; planning artifacts are only dispatchable for registered projects.
1. Establish the outcome, non-goals, data flow, compatibility needs, and observable acceptance criteria.
2. Choose the smallest design consistent with current architecture; avoid unrelated refactors and dependencies.
3. Split work into ordered, independently verifiable Tasks. A Task defaults to **1–3 primary implementation files**. If more than three are expected, split it. An exception is allowed only for an indivisible transaction, interface migration, or atomic data flow; record the reason in the Task Spec.
4. Assign mandatory priority (`P0`–`P3`) and difficulty (`Low`, `Medium`, `High`). Priority controls urgency; difficulty controls execution capability. Do not infer one from the other.
5. Create/update `docs/tasks/TASK-XXX.md` and register status and sequencing in `docs/TASK_LIST.md`. Mark only tasks with satisfied prerequisites `READY`; later tasks remain `DRAFT`.
6. Update architecture documentation only when effective architecture changes; use an ADR for consequential or hard-to-reverse decisions.
7. Before dispatch, create an Execution Capsule from confirmed facts. The Task Spec is only its `planning_source`, not the executor's default reading assignment.
8. Give the attempt one acceptance slice and a single-run budget. Label prompt time/call limits as soft; claim runner enforcement only when the selected adapter implements it.
9. Run repository structure validation after every create, migration, advance, or review operation. Do not emit a machine-dispatchable signal when validation fails.
10. Limit work in progress: keep at most three Tasks in `IN_PROGRESS` or `CHANGES_REQUESTED` at once unless the user authorizes more.

Priority meanings: `P0` emergency/security/data-loss/release blocker; `P1` milestone critical path or material near-term risk; `P2` normal planned work (default); `P3` optional/deferred improvement.

Difficulty meanings: `Low` explicit low-risk established pattern; `Medium` localized design/diagnosis with moderate interactions; `High` cross-module state/data flow, migration, auth/security, concurrency, performance, unfamiliar code, or substantial judgment.

Never put implementation-agent, model, or vendor names in Task Specs or Execution Capsules. A Review Record may name the executing channel only as evidence provenance in `implementation_report`.

## Context-efficiency acceptance

A handoff is acceptable only when:

- A new executor can begin after reading the capsule once and only its listed source anchors.
- It need not read an entire prerequisite Task Spec or review history.
- After context compaction it need only reread the capsule and currently modified files.
- The responsible reviewer can see the file boundary and verification ceiling directly from the capsule.
- Growth of Review Records does not increase future capsule or dispatch-prompt length.

If confirmed facts cannot support these properties, do not dispatch. Resolve the missing planning facts or split the Task.

For a deterministic structure check, the authority is the workbench itself when the project is registered: run `xagents plan verify <project>` (non-zero exit means errors). Its parser is what dispatch actually uses, and it may know rules this skill's copy does not yet cover (for example split relations). Also run `python3 scripts/validate_handoff_artifacts.py` in `planning`, `dispatch`, `review`, or explicit `legacy` mode; it adds per-artifact checks (such as Review Record fields and allowlist size) and is the only check on machines without the workbench. If the two disagree, trust the workbench and record the drift. Neither validator replaces review judgment or invents missing facts.

## Review mode

Review supplied diffs, errors, tests, or Implementation Reports for architecture alignment, correctness, boundary handling, types, state transitions, security, resource lifecycle, compatibility, scope discipline, and evidence against acceptance criteria.

Return exactly one verdict: `[PASSED]`, `[PASSED_WITH_NOTES]`, `[CHANGES_REQUESTED]`, or `[BLOCKED]`.

### Severity and stop-loss

Review must converge. Before marking any finding `blocking`, check all of these:

- **Blocking only for real harm.** A finding blocks only if it can cause duplicate execution or duplicate side effects, loss or overwrite of the user's work, bypass of permission/budget/isolation/policy, partially visible planning state, or credential exposure. Everything else is `accepted_note` and goes into the acceptance matrix, not a new attempt.
- **Trace to acceptance.** Every finding must cite the acceptance criterion it violates. A gap that matches no criterion is new scope: plan a separate Task instead of widening this one.
- **Respect the trust boundary.** Do not demand defenses against the platform's own state files being forged by a same-user local process unless the repository's architecture explicitly treats them as untrusted. Executor output, executor-writable paths, and hand-edited planning files remain untrusted.
- **Stay in scope.** A gap owned by another Task is recorded in that Task, not fixed here.
- **Cap the rounds.** After five attempts on the same Task, do not issue another correction for the same objective. Either close as `[PASSED_WITH_NOTES]` for the proven scope or split the remainder into new Tasks, and say which.
- **Separate code acceptance from real-environment smoke.** A Task passes on its substitute-based targeted tests and typecheck. Evidence that needs real vendors, real quota, real windows, or other machines goes to the project's release checklist and does not keep the Task open.

If the repository has its own stop-loss decision (for example an ADR), it takes precedence over these defaults.

### Verdict effects

- Always create a separate Review Record for the attempt; keep historical findings out of the Task Spec.
- On `[CHANGES_REQUESTED]`, keep the Task open and create a **delta capsule** for the next attempt containing only unresolved active findings. Preserve accepted implementation, narrow the file allowlist and verification scope, and do not resend the whole original Task.
- On `[PASSED]` or `[PASSED_WITH_NOTES]`, set the Task Spec and `TASK_LIST` status to the verdict (`PASSED` or `PASSED_WITH_NOTES`); the Review Record's `task_status` is always `PASSED`. Record material notes, and promote only the next unblocked Task to `READY`.
- On `[BLOCKED]`, record the required decision and emit no executable handoff.

An executor budget stop is not a review verdict. Record it as `outcome: partial` with `handoff: checkpoint`, inspect the actual diff and verification freshness, then either accept completed scope, request changes, or issue a new `checkpoint_resume` delta capsule. Do not treat an executor summary as proof of acceptance and do not use `BLOCKED` unless an external decision, permission, or fact genuinely prevents progress.

For a continuing `[CHANGES_REQUESTED]` review, record `next_action: correction` for active findings or `next_action: checkpoint_resume` for reviewed budget-interruption gaps. The next Capsule's `revision_reason` must match that action; checkpoint continuation does not invent an active finding.

After every verdict, reassess affected non-passed Task priorities. Record each `old → new` change and reason in the Review Record, or explicitly record `已复核，无调整`. Include the same concise result under `### 优先级复核` in chat.

After a passing verdict, close the reviewed Capsule, update Task Spec and `TASK_LIST`, then create a Capsule only for the next dependency-satisfied Task selected by the authorized queue policy. If several Tasks qualify and no queue choice is authorized, do not activate all of them.

## Executor handoff

Treat the repository Capsule as the authoritative dispatch signal. The chat heading `### 发给执行代理的下一步指令（难度：Low|Medium|High）` is only a human convenience and must never be a workbench data source. Emit it only when repository validation proves exactly one actionable, complete Execution Capsule exists. The handoff points to the capsule, not the full Task Spec:

```markdown
### 发给执行代理的下一步指令（难度：Medium）
> 执行 @docs/execution/TASK-XXX/attempt-NN.md。只读取胶囊列出的源码锚点，只修改白名单文件，只运行定向验证，并按胶囊格式返回精简 Implementation Report。
```

Do not emit this heading for blocked, draft, locked, incomplete, ambiguous, or no-next-task states. Its absence means `no dispatch` to automation.

The Task Spec may be read by the executor only when the capsule names an exact section under `required_planning_lookup` and explains why that section cannot be projected safely. Never tell the executor to reread `TASK_LIST`, prior Review Records, or entire prerequisite Task Specs.

Default automated execution is bounded to the initial run plus one correction. If work remains, stop automatic continuation; the lead reviews the current workspace and creates a new incremental capsule. Never automatically resend the full original task or continue one session without a bound.

## Legacy compatibility

Projects containing only `docs/tasks/TASK-XXX.md` remain valid for planning and review. Migrate lazily at the next dispatch or correction:

- Inspect current repository facts and create attempt `01` only when objective, anchors, allowlist, limits, targeted verification, and baseline are confirmed.
- Do not infer or fabricate missing allowlists, commands, baseline failures, or prerequisite contracts. Mark them `待确认` and withhold the dispatch signal until resolved.
- Existing review history may remain in an old Task Spec. Do not copy it into a capsule; new reviews go to Review Records.
- A legacy Task-Spec-only pointer is a compatibility fallback, not the preferred handoff, and must not claim capsule-level context guarantees.
- For repository-wide conversion, use `scripts/migrate_handoff_artifacts.py`; dry-run is the default. Never run `--apply` without explicit user authorization.

## Approved Task Git sync

Automatic Git sync is opt-in via private `config.local.toml`; otherwise use disabled defaults from `config.example.toml`. Never publish the local config.

After `[PASSED]` or `[PASSED_WITH_NOTES]`, when enabled, commit only approved Task-scoped implementation, tests, required generated/migration files, the Task Spec, current capsule and Review Record, `docs/TASK_LIST.md`, and architecture/ADR changes caused by the Task. Require passed acceptance verification, a named branch, no Git operation in progress, no suspected secrets, and no unrelated staged files.

Run `python3 scripts/commit_and_sync_task.py` with explicit `--spec`, `--capsule`, `--review`, passing acceptance `--verification` records, and an explicit `--path` for every approved file. The helper must validate the complete review bundle before staging. Use subject `task(TASK-XXX): <short title>` and report commit SHA, branch, paths, and push status. Push only to the current branch's existing upstream when enabled. Never create upstreams, force-push, amend, rewrite history, switch branches, merge, or open a PR. Preserve a local commit when push fails; do not retry automatically.

Complete configured sync before selecting the next Task. A sync blocker does not change the review verdict.

## Channel adapters

The core skill stops at a vendor-neutral capsule and review state. Dispatch, authentication, process recovery, model flags, and channel permissions belong to adapters. Any downstream agent may execute a capsule when its capabilities match the recorded difficulty and the user or dispatch system authorizes that channel.

**When the dispatch workbench (`xagents`) is installed, it is the only dispatch channel.** Dispatch a capsule with `xagents plan dispatch <project> <TASK-ID> --who <worker:effort>` and follow up with `xagents wait` / `xagents collect`; the workbench enforces isolation, quota, policy, and job records. Do not call vendor CLIs (`codex exec`, `cursor-agent -p`, `grok -p`, `kimi --prompt`) directly, and do not use this skill's Cursor scripts. The adapters below apply only on machines without the workbench.

- For an explicitly authorized Cursor CLI dispatch, read [references/adapters/cursor-cli.md](references/adapters/cursor-cli.md). Do not load it for ordinary planning or review.
- For any budgeted channel, read [references/adapters/channel-budgeting.md](references/adapters/channel-budgeting.md). For Kimi-specific dispatch behavior, additionally read [references/adapters/kimi.md](references/adapters/kimi.md).
- Other channels require their own adapter. Do not embed their model behavior in Task Specs or capsules.

## Response shape

Keep planning and review chat responses compact. Report the Task ID/status, priority, difficulty, relevant artifact paths, constraints, and targeted verification. The repository artifacts carry detail.

When the user asks for an artifact definition or migration explanation, report the three responsibility boundaries and compatibility behavior explicitly. When exactly one actionable capsule exists, append the machine-readable handoff heading above; otherwise omit it entirely.
