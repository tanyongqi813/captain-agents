#!/usr/bin/env python3
"""Dry-run, apply, or verify handoff contract v1 repository migrations."""

from __future__ import annotations

import argparse
import difflib
import json
import os
from pathlib import Path
import re
import sys
import tempfile

from handoff_contract import (
    CANONICAL_HEADERS, CONTRACT_VERSION, STATUSES, blocking, dependency_text,
    detect_cycles, find_specs, metadata, parse_task_list, validate_repository,
)


def args() -> argparse.Namespace:
    parser = argparse.ArgumentParser()
    parser.add_argument("repo", help="Repository root")
    mode = parser.add_mutually_exclusive_group()
    mode.add_argument("--dry-run", action="store_true", help="Show changes without writing (default)")
    mode.add_argument("--apply", action="store_true", help="Apply an approved migration")
    mode.add_argument("--verify", action="store_true", help="Validate current repository only")
    return parser.parse_args()


def semantic(tasks: dict) -> dict[str, object]:
    return {
        "taskCount": len(tasks),
        "ids": sorted(tasks),
        "titles": {key: tasks[key].title for key in sorted(tasks)},
        "statuses": {key: tasks[key].status for key in sorted(tasks)},
        "dependencyEdges": sorted(
            [f"{key}->{dep}[{'|'.join(states)}]" for key, task in tasks.items() for dep, states in task.dependencies]
        ),
        "ready": sorted(key for key, task in tasks.items() if task.status == "READY"),
        "specPaths": {key: tasks[key].spec_path for key in sorted(tasks)},
        "currentAttempts": {key: tasks[key].current_attempt for key in sorted(tasks)},
    }


def normalize_attempt(value: str) -> str:
    value = value.strip()
    match = re.fullmatch(r"attempt-(\d+)", value)
    return match.group(1) if match else value


def upsert_metadata(text: str, key: str, value: str) -> str:
    line = f"- {key}: `{value}`"
    pattern = re.compile(rf"^-\s*{re.escape(key)}:\s*.+?$", re.M)
    if pattern.search(text):
        return pattern.sub(line, text, count=1)
    title = re.search(r"^#.+?$", text, re.M)
    if not title:
        return text
    position = title.end()
    return text[:position] + "\n\n" + line + "\n" + text[position:].lstrip("\n")


def rewrite_spec(text: str, task) -> str:
    lines = text.splitlines()
    first_section = next((i for i, line in enumerate(lines) if line.startswith("## ")), len(lines))
    body = lines[first_section:]
    block = [
        f"# {task.task_id} — {task.title}", "",
        f"- handoff_contract: `{CONTRACT_VERSION}`",
        f"- status: `{task.status}`", f"- priority: `{task.priority}`",
        f"- difficulty: `{task.difficulty}`",
        f"- dependencies: `{', '.join(dep + '[' + '|'.join(states) + ']' for dep, states in task.dependencies) or 'none'}`",
        f"- current_attempt: `{normalize_attempt(task.current_attempt)}`", "",
    ]
    existing = {match.group(1).strip() for match in re.finditer(r"^##\s+(.+?)\s*$", text, re.M)}
    required = ("业务结果", "非目标", "架构设计", "兼容要求", "验收标准", "依赖与排序", "主要接口", "长期约束", "微批边界")
    migrated = "\n".join(block + body).rstrip()
    for name in required:
        if name not in existing:
            migrated += f"\n\n## {name}\n\n待确认（旧文档未提供独立字段；迁移器未推断内容）。"
    return migrated + "\n"


def canonical_task_list(tasks: dict, original: str = "") -> str:
    rows = ["| " + " | ".join(CANONICAL_HEADERS) + " |", "|---|---|---|---|---|---|---|"]
    for key in sorted(tasks, key=lambda item: int(item.split("-")[1])):
        task = tasks[key]
        deps = ", ".join(dep for dep, _ in task.dependencies) or "none"
        attempt = "none" if task.current_attempt == "none" else f"attempt-{normalize_attempt(task.current_attempt)}"
        rows.append(
            f"| [{key}](tasks/{key}.md) | {task.title} | {task.status} | "
            f"{task.priority} | {task.difficulty} | {deps} | {attempt} |"
        )
    table = "\n".join(rows)
    lines = original.splitlines()
    table_lines = [i for i, line in enumerate(lines) if line.strip().startswith("|")]
    if not table_lines:
        return table + "\n"
    start, end = min(table_lines), max(table_lines)
    return "\n".join(lines[:start] + table.splitlines() + lines[end + 1:]).rstrip() + "\n"


def refusal_reasons(repo: Path, tasks: dict, diagnostics: list[dict[str, object]]) -> list[str]:
    reasons: list[str] = []
    if not (repo / ".git").exists():
        reasons.append("repository is not Git")
    blocked_codes = {
        "DUPLICATE_TASK_ID", "DEPENDENCY_UNPARSEABLE", "TASK_LIST_DUPLICATE",
        "SPEC_MISSING", "STATUS_MISMATCH", "AMBIGUOUS_STATUS", "UNKNOWN_STATUS",
    }
    reasons.extend(str(item["message"]) for item in diagnostics if item["code"] in blocked_codes)
    cycle = detect_cycles(tasks)
    if cycle:
        reasons.append("dependency cycle: " + " -> ".join(cycle))
    for key, task in tasks.items():
        if task.status not in STATUSES:
            reasons.append(f"{key} has unknown or mixed status: {task.status}")
        canonical = repo / f"docs/tasks/{key}.md"
        original = repo / task.spec_path
        if canonical.exists() and canonical.resolve() != original.resolve():
            reasons.append(f"path conflict for {key}: {canonical.relative_to(repo)}")
    return sorted(set(reasons))


def atomic_write(path: Path, content: str) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    handle, temp_name = tempfile.mkstemp(prefix=f".{path.name}.", dir=path.parent)
    try:
        with os.fdopen(handle, "w", encoding="utf-8", newline="\n") as stream:
            stream.write(content)
            stream.flush(); os.fsync(stream.fileno())
        os.replace(temp_name, path)
    finally:
        if os.path.exists(temp_name):
            os.unlink(temp_name)


def migration_plan(repo: Path) -> tuple[dict[str, str], dict[str, str], dict[str, object], list[str]]:
    tasks, diagnostics = find_specs(repo)
    old_index, _, index_diagnostics = parse_task_list(repo)
    diagnostics.extend(index_diagnostics)
    for key, row in old_index.items():
        if key not in tasks:
            diagnostics.append({
                "code": "SPEC_MISSING", "severity": "error", "taskId": key,
                "path": "docs/TASK_LIST.md", "message": "TASK_LIST entry has no Task Spec",
            })
        elif row.get("状态") and row["状态"] != tasks[key].status:
            diagnostics.append({
                "code": "STATUS_MISMATCH", "severity": "error", "taskId": key,
                "path": "docs/TASK_LIST.md", "message": "Task Spec and TASK_LIST status differ",
            })
    before = semantic(tasks)
    writes: dict[str, str] = {}
    removals: dict[str, str] = {}
    for key, task in tasks.items():
        original = repo / task.spec_path
        target = f"docs/tasks/{key}.md"
        writes[target] = rewrite_spec(original.read_text(encoding="utf-8"), task)
        if task.spec_path != target:
            removals[task.spec_path] = target
            task.spec_path = target
        task.current_attempt = normalize_attempt(task.current_attempt)
    for capsule in sorted((repo / "docs/execution").glob("TASK-*/attempt-*.md")) if (repo / "docs/execution").is_dir() else []:
        relative = str(capsule.relative_to(repo))
        text = capsule.read_text(encoding="utf-8")
        cap = metadata(text)
        cap_task = cap.get("task_id") or capsule.parent.name
        cap_attempt = cap.get("attempt") or capsule.stem.removeprefix("attempt-")
        text = upsert_metadata(text, "handoff_contract", str(CONTRACT_VERSION))
        planning = cap.get("planning_source")
        if planning in removals:
            text = upsert_metadata(text, "planning_source", removals[planning])
        if "dispatch_state" not in cap:
            task = tasks.get(cap_task)
            if task and normalize_attempt(task.current_attempt) == cap_attempt and task.status == "READY":
                state = "READY"
            elif task and normalize_attempt(task.current_attempt) == cap_attempt and task.status in {"PASSED", "PASSED_WITH_NOTES"}:
                state = "CLOSED"
            else:
                state = "待确认"
            text = upsert_metadata(text, "dispatch_state", state)
        writes[relative] = text.rstrip() + "\n"
    for review in sorted((repo / "docs/reviews").glob("TASK-*/attempt-*.md")) if (repo / "docs/reviews").is_dir() else []:
        relative = str(review.relative_to(repo))
        text = upsert_metadata(review.read_text(encoding="utf-8"), "handoff_contract", str(CONTRACT_VERSION))
        writes[relative] = text.rstrip() + "\n"
    task_list_path = repo / "docs/TASK_LIST.md"
    original_task_list = task_list_path.read_text(encoding="utf-8") if task_list_path.is_file() else ""
    writes["docs/TASK_LIST.md"] = canonical_task_list(tasks, original_task_list)
    after = semantic(tasks)
    semantic_equal = all(before[name] == after[name] for name in (
        "taskCount", "ids", "titles", "statuses", "dependencyEdges", "ready", "currentAttempts"
    ))
    reconciliation = {"before": before, "after": after, "semanticEqual": semantic_equal}
    return writes, removals, reconciliation, refusal_reasons(repo, tasks, diagnostics)


def diff(repo: Path, writes: dict[str, str], removals: dict[str, str]) -> str:
    output: list[str] = []
    for relative, new in sorted(writes.items()):
        old_path = repo / relative
        old = old_path.read_text(encoding="utf-8") if old_path.is_file() else ""
        output.extend(difflib.unified_diff(old.splitlines(True), new.splitlines(True),
            fromfile=f"a/{relative}", tofile=f"b/{relative}"))
    for old, new in sorted(removals.items()):
        output.append(f"rename {old} -> {new}\n")
    return "".join(output)


def main() -> int:
    options = args()
    repo = Path(options.repo).expanduser().resolve()
    if options.verify:
        report = validate_repository(repo)
        print(json.dumps(report, ensure_ascii=False, indent=2))
        return 2 if blocking(report) else 0
    writes, removals, reconciliation, refusals = migration_plan(repo)
    result = {
        "contractVersion": CONTRACT_VERSION, "mode": "apply" if options.apply else "dry-run",
        "reconciliation": reconciliation, "refusals": refusals,
        "changedPaths": sorted(set(writes) | set(removals)), "diff": diff(repo, writes, removals),
    }
    if options.apply:
        if refusals or not reconciliation["semanticEqual"]:
            print(json.dumps(result, ensure_ascii=False, indent=2)); return 2
        for relative, content in sorted(writes.items()):
            atomic_write(repo / relative, content)
        for old, new in sorted(removals.items()):
            old_path = repo / old
            if old_path.exists() and old != new:
                old_path.unlink()
        result["verification"] = validate_repository(repo)
        result["applied"] = True
    print(json.dumps(result, ensure_ascii=False, indent=2))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
