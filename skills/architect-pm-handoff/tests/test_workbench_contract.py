from __future__ import annotations

import importlib.util
import json
from pathlib import Path
from unittest import mock
import subprocess
import sys
import tempfile
import unittest


ROOT = Path(__file__).parents[1]
SCRIPTS = ROOT / "scripts"
sys.path.insert(0, str(SCRIPTS))
from handoff_contract import find_specs, metadata, parse_dependencies, validate_repository  # noqa: E402
import migrate_handoff_artifacts as migrate  # noqa: E402


TASK_TEMPLATE = """# {task_id} — {title}

- handoff_contract: `1`
- status: `{status}`
- priority: `P1`
- difficulty: `Medium`
- dependencies: `{dependencies}`
- current_attempt: `{attempt}`

## 业务结果
Result.
## 非目标
- none
## 架构设计
Design.
## 兼容要求
- compatible
## 验收标准
- observable
## 依赖与排序
- {dependencies}
## 主要接口
- `src/app.py` — `run`
## 长期约束
- stable
## 微批边界
- expected_primary_files: `1`
- exception_reason: `none`
"""

CAPSULE_TEMPLATE = """# Execution Capsule — {task_id} / attempt-{attempt}

- planning_source: `docs/tasks/{task_id}.md`
- handoff_contract: `1`
- task_id: `{task_id}`
- attempt: `{attempt}`
- revision_reason: `{reason}`
- priority: `P1`
- difficulty: `Medium`
- required_planning_lookup: `none`
- capsule_schema: `2`
- dispatch_state: `{dispatch_state}`

## 本轮唯一目标
Implement one result.
## 本轮验收切片
- one result
## 已确认事实（禁止重新推导）
- fact
## Active findings
- none
## 源码锚点（最多 5 个）
1. `src/app.py` — `run`
## 修改白名单
- `src/app.py`
- max_modified_files: `1`
## 明确非目标
- none
## 定向验证（最多 5 条）
1. `python -m unittest test_app` — PASS
## 禁止验证
- no full suite
## 已知基线失败
- none confirmed
## 单次执行预算
- budget_mode: `prompt_soft`
- soft_timebox_minutes: `20`
- soft_call_limit: `8`
- runner_limit_reference: `none`
- max_correction_rounds: `1`
- on_budget_stop: `return partial + checkpoint`
## 停止条件
- scope expands
## 精简 Implementation Report（固定格式）
- outcome: completed | partial | blocked
- handoff: none | checkpoint
- stop_reason: none | soft_budget
- workspace_branch: workspace @ branch
- changed_files: paths
- completed_scope: scope
- remaining_gaps: gaps
- anchors_touched: symbols
- verification: result; latest_code_covered: yes/no
- active_findings: status
- scope_or_baseline_notes: notes
"""

REVIEW_TEMPLATE = """# Review Record — TASK-002 / attempt-01

- task_id: `TASK-002`
- handoff_contract: `1`
- attempt: `01`
- capsule: `docs/execution/TASK-002/attempt-01.md`
- reviewed_at: `2026-10-20`
- verdict: `CHANGES_REQUESTED`
- reviewer_role: `lead-ai`

## 审查范围
- current diff
## 验证证据
- targeted check → FAIL
## Findings
- F-01 active
## 架构与范围结论
- scoped
## 优先级复核
- 已复核，无调整
## 下一状态
- task_status: `READY_FOR_CORRECTION`
- next_action: `correction`
- next_capsule: `docs/execution/TASK-002/attempt-02.md`
- active_findings_for_next_attempt: `F-01`
"""


class WorkbenchContractTests(unittest.TestCase):
    def setUp(self) -> None:
        self.temp = tempfile.TemporaryDirectory()
        self.repo = Path(self.temp.name)
        subprocess.run(["git", "init", "-q"], cwd=self.repo, check=True)
        (self.repo / "docs/tasks").mkdir(parents=True)
        self.cases = json.loads((ROOT / "tests/fixtures/workbench/cases.json").read_text())["cases"]

    def tearDown(self) -> None:
        self.temp.cleanup()

    def write_task(self, task_id="TASK-002", status="READY", dependencies="none", attempt="01", suffix="") -> None:
        path = self.repo / f"docs/tasks/{task_id}{suffix}.md"
        path.write_text(TASK_TEMPLATE.format(task_id=task_id, title="Task", status=status,
            dependencies=dependencies, attempt=attempt), encoding="utf-8")

    def write_capsule(self, task_id="TASK-002", attempt="01", reason="initial", state="READY") -> None:
        path = self.repo / f"docs/execution/{task_id}/attempt-{attempt}.md"
        path.parent.mkdir(parents=True, exist_ok=True)
        path.write_text(CAPSULE_TEMPLATE.format(task_id=task_id, attempt=attempt,
            reason=reason, dispatch_state=state), encoding="utf-8")

    def write_list(self, status="READY", dependency="none") -> None:
        (self.repo / "docs/TASK_LIST.md").write_text(
            "| ID | 标题 | 状态 | 优先级 | 难度 | 前置任务 | 当前执行 |\n"
            "|---|---|---|---|---|---|---|\n"
            f"| [TASK-002](tasks/TASK-002.md) | Task | {status} | P1 | Medium | {dependency} | attempt-01 |\n",
            encoding="utf-8",
        )

    def test_fixture_catalog_covers_required_cases(self) -> None:
        self.assertEqual(len(self.cases), 8)

    def test_ready_task_is_dispatchable(self) -> None:
        self.write_task(); self.write_capsule(); self.write_list()
        report = validate_repository(self.repo)
        self.assertEqual(report["contractVersion"], 1)
        self.assertEqual(report["dispatchable"], ["TASK-002"])

    def test_passed_with_notes_dependency_is_accepted(self) -> None:
        self.write_task("TASK-001", "PASSED_WITH_NOTES", "none", "01")
        self.write_task(dependencies="TASK-001[PASSED|PASSED_WITH_NOTES]")
        self.write_capsule()
        self.write_list(dependency="TASK-001")
        with (self.repo / "docs/TASK_LIST.md").open("a", encoding="utf-8") as stream:
            stream.write("| [TASK-001](tasks/TASK-001.md) | Task | PASSED_WITH_NOTES | P1 | Medium | none | attempt-01 |\n")
        self.assertEqual(validate_repository(self.repo)["dispatchable"], ["TASK-002"])

    def test_missing_capsule_and_status_conflict_are_diagnostic(self) -> None:
        self.write_task(); self.write_list(status="DRAFT")
        codes = {item["code"] for item in validate_repository(self.repo)["diagnostics"]}
        self.assertIn("READY_CAPSULE_MISSING", codes)
        self.assertIn("STATUS_MISMATCH", codes)

    def test_changes_requested_delta_metadata(self) -> None:
        self.write_task(status="CHANGES_REQUESTED", attempt="02")
        self.write_capsule(attempt="01", reason="initial", state="CLAIMED")
        self.write_capsule(attempt="02", reason="changes_requested", state="READY")
        self.write_list(status="CHANGES_REQUESTED")
        (self.repo / "docs/TASK_LIST.md").write_text(
            (self.repo / "docs/TASK_LIST.md").read_text().replace("attempt-01", "attempt-02"),
            encoding="utf-8",
        )
        review = self.repo / "docs/reviews/TASK-002/attempt-01.md"
        review.parent.mkdir(parents=True)
        review.write_text(REVIEW_TEMPLATE, encoding="utf-8")
        report = validate_repository(self.repo)
        codes = {item["code"] for item in report["diagnostics"]}
        self.assertNotIn("REVIEW_NEXT_CAPSULE", codes)
        self.assertNotIn("REVIEW_NEXT_ACTION", codes)

    def test_chinese_fields_and_suffix_migrate_idempotently(self) -> None:
        legacy = TASK_TEMPLATE.format(task_id="TASK-002", title="Task", status="READY",
            dependencies="none", attempt="01")
        legacy = legacy.replace("- handoff_contract: `1`\n", "").replace("- status:", "- 状态:")
        legacy = legacy.replace("- dependencies:", "- 前置任务:")
        path = self.repo / "docs/tasks/TASK-002-description.md"
        path.write_text(legacy, encoding="utf-8")
        self.write_list()
        writes, removals, reconciliation, refusals = migrate.migration_plan(self.repo)
        self.assertTrue(reconciliation["semanticEqual"])
        self.assertIn("docs/tasks/TASK-002-description.md", removals)
        self.assertEqual(refusals, [])
        for relative, content in writes.items():
            migrate.atomic_write(self.repo / relative, content)
        path.unlink()
        second = migrate.migration_plan(self.repo)
        self.assertEqual(migrate.diff(self.repo, second[0], second[1]), "")

    def test_legacy_status_column_order_is_parsed(self) -> None:
        self.write_task()
        (self.repo / "docs/TASK_LIST.md").write_text(
            "| 标题 | ID | 优先级 | 状态 | 难度 | 依赖 | 当前执行 |\n"
            "|---|---|---|---|---|---|---|\n"
            "| Task | TASK-002 | P1 | READY | Medium | none | attempt-01 |\n",
            encoding="utf-8",
        )
        *_, refusals = migrate.migration_plan(self.repo)
        self.assertEqual(refusals, [])

    def test_real_world_chinese_metadata_dependencies_and_attempt_are_parsed(self) -> None:
        legacy = """# TASK-018：修复任务

- 状态：`CHANGES_REQUESTED`
- 优先级：`P0`
- 难度等级：`High`
- 前置任务：`TASK-006` 与 `TASK-008` 评审为 `PASSED` 或 `PASSED_WITH_NOTES`
- 下一轮：`docs/execution/TASK-018/attempt-06.md`

## 现状与设计
保留。
"""
        (self.repo / "docs/tasks/TASK-018.md").write_text(legacy, encoding="utf-8")
        tasks, diagnostics = find_specs(self.repo)
        self.assertEqual(diagnostics, [])
        task = tasks["TASK-018"]
        self.assertEqual(task.title, "修复任务")
        self.assertEqual(task.difficulty, "High")
        self.assertEqual(task.current_attempt, "06")
        self.assertEqual(task.dependencies, [
            ("TASK-006", ("PASSED", "PASSED_WITH_NOTES")),
            ("TASK-008", ("PASSED", "PASSED_WITH_NOTES")),
        ])

    def test_legacy_dependency_prose_is_conservative(self) -> None:
        self.assertEqual(parse_dependencies("无；首个任务"), [])
        self.assertEqual(parse_dependencies("`TASK-020`、`TASK-021` 已通过"), [
            ("TASK-020", ("PASSED",)), ("TASK-021", ("PASSED",)),
        ])
        with self.assertRaises(ValueError):
            parse_dependencies("TASK-020 完成后")

    def test_migration_preserves_task_list_surrounding_prose(self) -> None:
        self.write_task()
        (self.repo / "docs/TASK_LIST.md").write_text(
            "# 任务列表\n\n说明文字。\n\n"
            "| ID | 标题 | 状态 | 优先级 | 难度 | 前置任务 |\n"
            "|---|---|---|---|---|---|\n"
            "| TASK-002 | Task | READY | P1 | Medium | none |\n\n"
            "## 当前阶段\n\n阶段说明不得丢失。\n", encoding="utf-8")
        writes, _, reconciliation, refusals = migrate.migration_plan(self.repo)
        self.assertTrue(reconciliation["semanticEqual"])
        self.assertEqual(refusals, [])
        migrated = writes["docs/TASK_LIST.md"]
        self.assertIn("说明文字。", migrated)
        self.assertIn("## 当前阶段", migrated)
        self.assertIn("阶段说明不得丢失。", migrated)
        self.assertIn("| ID | 标题 | 状态 | 优先级 | 难度 | 前置任务 | 当前执行 |", migrated)

    def test_cli_dry_run_does_not_write(self) -> None:
        self.write_task(); self.write_list()
        before = {path: path.read_bytes() for path in self.repo.rglob("*") if path.is_file() and ".git" not in path.parts}
        result = subprocess.run(
            [sys.executable, str(SCRIPTS / "migrate_handoff_artifacts.py"), str(self.repo), "--dry-run"],
            text=True, stdout=subprocess.PIPE, stderr=subprocess.PIPE, check=False,
        )
        self.assertEqual(result.returncode, 0, result.stdout + result.stderr)
        after = {path: path.read_bytes() for path in self.repo.rglob("*") if path.is_file() and ".git" not in path.parts}
        self.assertEqual(before, after)

    def test_mixed_microbatch_status_refuses_apply(self) -> None:
        self.write_task(status="A READY；B DRAFT"); self.write_list(status="A READY；B DRAFT")
        *_, refusals = migrate.migration_plan(self.repo)
        self.assertTrue(any("unknown or mixed status" in item for item in refusals))

    def test_migration_marks_legacy_layers_without_inventing_execution_facts(self) -> None:
        self.write_task(); self.write_list()
        legacy_capsule = CAPSULE_TEMPLATE.format(
            task_id="TASK-002", attempt="01", reason="initial", dispatch_state="READY"
        ).replace("- handoff_contract: `1`\n", "").replace("- dispatch_state: `READY`\n", "")
        capsule = self.repo / "docs/execution/TASK-002/attempt-01.md"
        capsule.parent.mkdir(parents=True)
        capsule.write_text(legacy_capsule, encoding="utf-8")
        review = self.repo / "docs/reviews/TASK-002/attempt-01.md"
        review.parent.mkdir(parents=True)
        review.write_text(REVIEW_TEMPLATE.replace("- handoff_contract: `1`\n", ""), encoding="utf-8")
        writes, _, _, _ = migrate.migration_plan(self.repo)
        migrated_capsule = writes["docs/execution/TASK-002/attempt-01.md"]
        migrated_review = writes["docs/reviews/TASK-002/attempt-01.md"]
        self.assertEqual(metadata(migrated_capsule)["handoff_contract"], "1")
        self.assertEqual(metadata(migrated_capsule)["dispatch_state"], "READY")
        self.assertEqual(metadata(migrated_review)["handoff_contract"], "1")
        self.assertNotIn("源码锚点: `", migrated_capsule)

    def test_atomic_write_uses_replace(self) -> None:
        target = self.repo / "atomic.txt"
        with mock.patch.object(migrate.os, "replace", wraps=migrate.os.replace) as replace:
            migrate.atomic_write(target, "value\n")
            replace.assert_called_once()
        self.assertEqual(target.read_text(), "value\n")

    def test_verify_detects_manual_damage_and_json_shape(self) -> None:
        self.write_task(); self.write_capsule(); self.write_list()
        (self.repo / "docs/tasks/TASK-002.md").write_text("# damaged\n", encoding="utf-8")
        report = validate_repository(self.repo)
        self.assertEqual(set(("contractVersion", "tasks", "ready", "dispatchable", "diagnostics")) - set(report), set())
        self.assertTrue(report["diagnostics"])

    def test_verify_cli_emits_stable_machine_result(self) -> None:
        self.write_task(); self.write_capsule(); self.write_list()
        result = subprocess.run(
            [sys.executable, str(SCRIPTS / "migrate_handoff_artifacts.py"), str(self.repo), "--verify"],
            text=True, stdout=subprocess.PIPE, stderr=subprocess.PIPE, check=False,
        )
        self.assertEqual(result.returncode, 0, result.stdout + result.stderr)
        report = json.loads(result.stdout)
        self.assertEqual(
            set(("contractVersion", "tasks", "ready", "dispatchable", "diagnostics")) - set(report),
            set(),
        )
        self.assertEqual(report["dispatchable"], ["TASK-002"])


if __name__ == "__main__":
    unittest.main()
