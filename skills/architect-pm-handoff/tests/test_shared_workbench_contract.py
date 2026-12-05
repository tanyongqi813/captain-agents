from __future__ import annotations

import json
from pathlib import Path
import sys
import tempfile
import unittest


ROOT = Path(__file__).parents[1]
sys.path.insert(0, str(ROOT / "scripts"))
from handoff_contract import validate_repository  # noqa: E402


REQUIRED = {
    "ready_valid",
    "passed_with_notes_dependency",
    "ready_missing_capsule",
    "status_mismatch",
    "attempt_mismatch",
    "dependency_missing",
    "spec_id_mismatch",
}
WORKBENCH_ONLY = {"spec_id_mismatch", "split_relation_invalid"}


def resolve_shared_fixture(repo: Path, relative: str) -> Path:
    """Resolve a catalog path against the real temporary directory.

    Refuse an empty target, an absolute path, or a path that leaves the
    directory. Callers must do this before creating directories or writing.
    """
    if relative == "":
        raise ValueError("fixture path is empty")
    raw = Path(relative)
    if raw.is_absolute():
        raise ValueError("fixture path must be temporary-directory-relative")
    root = repo.resolve()
    target = (root / raw).resolve()
    if target == root:
        raise ValueError("fixture path is empty")
    try:
        target.relative_to(root)
    except ValueError as exc:
        raise ValueError("fixture path escapes the temporary directory") from exc
    return target


def write_shared_fixture(repo: Path, relative: str, content: str) -> None:
    target = resolve_shared_fixture(repo, relative)
    target.parent.mkdir(parents=True, exist_ok=True)
    target.write_text(content, encoding="utf-8")


class SharedWorkbenchContractTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls) -> None:
        catalog = json.loads((ROOT / "tests/fixtures/workbench/shared.json").read_text(encoding="utf-8"))
        cls.cases = catalog["cases"]

    def test_catalog_covers_required_cases(self) -> None:
        names = {case["name"] for case in self.cases}
        self.assertTrue(REQUIRED <= names)
        self.assertIn("split_relation_invalid", names)

    def test_workbench_only_cases_are_labeled(self) -> None:
        for case in self.cases:
            if case["name"] in WORKBENCH_ONLY:
                self.assertEqual(case["authority"], "workbench")
            else:
                self.assertEqual(case["authority"], "shared")
            self.assertIsInstance(case["expectedCodes"], list)
            self.assertIsInstance(case["files"], dict)

    def test_shared_cases_match_handwritten_expectations(self) -> None:
        for case in self.cases:
            if case["authority"] != "shared":
                continue
            with self.subTest(case=case["name"]):
                with tempfile.TemporaryDirectory() as directory:
                    repo = Path(directory)
                    for relative, content in case["files"].items():
                        write_shared_fixture(repo, relative, content)
                    report = validate_repository(repo)
                self.assertEqual(report["dispatchable"], case["expectedDispatchable"])
                self.assertEqual(
                    sorted(item["code"] for item in report["diagnostics"]),
                    sorted(case["expectedCodes"]),
                )

    def test_parent_escape_is_rejected_before_write(self) -> None:
        with tempfile.TemporaryDirectory() as directory:
            repo = Path(directory)
            relative = f"docs/../../outside-{repo.name}.md"
            root = repo.resolve()
            outside = (root / relative).resolve()
            self.assertFalse(outside.is_relative_to(root))
            self.assertFalse(outside.exists())
            legal = resolve_shared_fixture(repo, "docs/TASK_LIST.md")
            self.assertTrue(legal.is_relative_to(root))
            try:
                with self.assertRaises(ValueError):
                    write_shared_fixture(repo, relative, "should-not-land")
                with self.assertRaises(ValueError):
                    write_shared_fixture(repo, "", "should-not-land")
                with self.assertRaises(ValueError):
                    write_shared_fixture(repo, str(outside), "should-not-land")
                self.assertFalse(outside.exists())
                self.assertEqual(list(root.iterdir()), [])
            finally:
                if outside.is_file():
                    outside.unlink()


if __name__ == "__main__":
    unittest.main()
