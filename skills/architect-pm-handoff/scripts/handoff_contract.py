#!/usr/bin/env python3
"""Shared parser and repository-level contract validation for handoff artifacts."""

from __future__ import annotations

from dataclasses import dataclass
from pathlib import Path
import re
from typing import Iterable


CONTRACT_VERSION = 1
STATUSES = {
    "DRAFT", "READY", "IN_PROGRESS", "CHANGES_REQUESTED", "PASSED",
    "PASSED_WITH_NOTES", "BLOCKED",
}
PRIORITIES = {"P0", "P1", "P2", "P3"}
DIFFICULTIES = {"Low", "Medium", "High"}
DISPATCH_STATES = {"READY", "CLAIMED", "CLOSED"}
TASK_SECTIONS = {"业务结果", "非目标", "架构设计", "兼容要求", "验收标准", "依赖与排序", "主要接口", "长期约束", "微批边界"}
CAPSULE_SECTIONS = {"本轮唯一目标", "本轮验收切片", "已确认事实（禁止重新推导）", "Active findings", "源码锚点（最多 5 个）", "修改白名单", "明确非目标", "定向验证（最多 5 条）", "禁止验证", "已知基线失败", "单次执行预算", "停止条件", "精简 Implementation Report（固定格式）"}
CANONICAL_HEADERS = ["ID", "标题", "状态", "优先级", "难度", "前置任务", "当前执行"]
HEADER_ALIASES = {
    "id": "ID", "任务": "ID", "任务id": "ID", "标题": "标题", "名称": "标题",
    "状态": "状态", "status": "状态", "优先级": "优先级", "priority": "优先级",
    "难度": "难度", "difficulty": "难度", "前置任务": "前置任务", "依赖": "前置任务",
    "dependencies": "前置任务", "当前执行": "当前执行", "current_attempt": "当前执行",
}
FIELD_ALIASES = {
    "handoff_contract": "handoff_contract", "status": "status", "状态": "status",
    "priority": "priority", "优先级": "priority", "difficulty": "difficulty",
    "难度": "difficulty", "难度等级": "difficulty", "dependencies": "dependencies", "依赖": "dependencies",
    "前置任务": "dependencies", "current_attempt": "current_attempt",
    "当前执行": "current_attempt", "当前评审": "current_review", "下一轮": "next_capsule",
    "推荐执行者": "recommended_executor",
}
AMBIGUOUS_STATUS = re.compile(r"WAITING_|[；;]|\b[A-Z]\s+(?:READY|DRAFT|BLOCKED)\b")


def strip_ticks(value: str) -> str:
    value = value.strip()
    return value[1:-1].strip() if len(value) >= 2 and value[0] == "`" and value[-1] == "`" else value


def metadata(text: str) -> dict[str, str]:
    result: dict[str, str] = {}
    for match in re.finditer(r"^-\s*([^:：\n]+)\s*[:：]\s*(.+?)\s*$", text, re.M):
        raw = match.group(1).strip()
        key = FIELD_ALIASES.get(raw.lower(), FIELD_ALIASES.get(raw, raw))
        result[key] = strip_ticks(match.group(2))
    return result


def heading(text: str) -> tuple[str | None, str]:
    match = re.search(r"^#\s+(TASK-\d+)\s*(?:—|-|：|:)\s*(.+?)\s*$", text, re.M)
    return (match.group(1), match.group(2).strip()) if match else (None, "")


def section_names(text: str) -> set[str]:
    return {match.group(1).strip() for match in re.finditer(r"^##\s+(.+?)\s*$", text, re.M)}


def markdown_rows(text: str) -> tuple[list[str], list[list[str]]]:
    lines = [line.strip() for line in text.splitlines() if line.strip().startswith("|")]
    if len(lines) < 2:
        return [], []
    split = lambda line: [cell.strip() for cell in line.strip().strip("|").split("|")]
    headers = split(lines[0])
    rows = [split(line) for line in lines[2:] if not re.match(r"^\|?\s*:?-+", line)]
    return headers, rows


def canonical_header(value: str) -> str:
    return HEADER_ALIASES.get(value.strip().lower(), HEADER_ALIASES.get(value.strip(), value.strip()))


def task_id_from_cell(value: str) -> str | None:
    match = re.search(r"\b(TASK-\d+)\b", value)
    return match.group(1) if match else None


def parse_task_list(repo: Path) -> tuple[dict[str, dict[str, str]], list[str], list[dict[str, object]]]:
    path = repo / "docs/TASK_LIST.md"
    if not path.is_file():
        return {}, [], [diagnostic("TASK_LIST_MISSING", "docs/TASK_LIST.md is missing", path="docs/TASK_LIST.md")]
    headers, rows = markdown_rows(path.read_text(encoding="utf-8"))
    canonical = [canonical_header(item) for item in headers]
    positions = {name: canonical.index(name) for name in CANONICAL_HEADERS if name in canonical}
    index: dict[str, dict[str, str]] = {}
    diags: list[dict[str, object]] = []
    for row in rows:
        if "ID" not in positions or positions["ID"] >= len(row):
            diags.append(diagnostic("TASK_LIST_ID", "TASK_LIST row has no task ID", path="docs/TASK_LIST.md")); continue
        task_id = task_id_from_cell(row[positions["ID"]])
        if not task_id:
            diags.append(diagnostic("TASK_LIST_ID", "TASK_LIST row has no task ID", path="docs/TASK_LIST.md")); continue
        if task_id in index:
            diags.append(diagnostic("TASK_LIST_DUPLICATE", "TASK_LIST contains duplicate ID", task=task_id, path="docs/TASK_LIST.md")); continue
        index[task_id] = {name: row[pos] for name, pos in positions.items() if pos < len(row)}
        status = index[task_id].get("状态", "")
        if status not in STATUSES:
            code = "AMBIGUOUS_STATUS" if AMBIGUOUS_STATUS.search(status) else "UNKNOWN_STATUS"
            diags.append(diagnostic(code, f"Invalid TASK_LIST status: {status}", task=task_id, path="docs/TASK_LIST.md"))
    return index, canonical, diags


def parse_dependencies(value: str) -> list[tuple[str, tuple[str, ...]]]:
    value = strip_ticks(value)
    if not value or value.lower() == "none" or re.match(r"^无(?:\s*[；;，,。]|$)", value):
        return []
    # Canonical contract form remains the first-class representation.
    found: list[tuple[str, tuple[str, ...]]] = []
    for chunk in re.split(r"[,，]", value):
        match = re.fullmatch(r"\s*(TASK-\d+)(?:\[([A-Z_|]+)\])?\s*", chunk)
        if not match:
            found = []
            break
        allowed = tuple(match.group(2).split("|")) if match.group(2) else ("PASSED",)
        found.append((match.group(1), allowed))
    if found:
        return found

    # Deterministic legacy Chinese forms. Every dependency receives the same
    # explicitly stated acceptance condition; prose without one is rejected.
    task_ids = list(dict.fromkeys(re.findall(r"TASK-\d+", value)))
    if not task_ids:
        raise ValueError(f"unrecognized dependency: {value}")
    states_present = set(re.findall(r"\b(?:PASSED_WITH_NOTES|PASSED)\b", value))
    if states_present == {"PASSED", "PASSED_WITH_NOTES"} and re.search(r"(?:或|\||/)", value):
        allowed = ("PASSED", "PASSED_WITH_NOTES")
    elif "PASSED_WITH_NOTES" in value:
        allowed = ("PASSED_WITH_NOTES",)
    elif "PASSED" in value or "已通过" in value:
        allowed = ("PASSED",)
    else:
        raise ValueError(f"dependency acceptance state is ambiguous: {value}")
    return [(task_id, allowed) for task_id in task_ids]


def infer_current_attempt(repo: Path, task_id: str, meta: dict[str, str], status: str) -> str:
    explicit = meta.get("current_attempt")
    if explicit:
        return explicit.removeprefix("attempt-")
    next_capsule = meta.get("next_capsule", "")
    match = re.search(rf"docs/execution/{re.escape(task_id)}/attempt-(\d+)\.md", next_capsule)
    if match:
        return match.group(1)
    if status in {"READY", "IN_PROGRESS", "CHANGES_REQUESTED"}:
        attempts = []
        for path in (repo / "docs/execution" / task_id).glob("attempt-*.md"):
            match = re.fullmatch(r"attempt-(\d+)\.md", path.name)
            if match:
                attempts.append((int(match.group(1)), match.group(1)))
        if attempts:
            return max(attempts)[1]
    return "none"


def dependency_text(value: str) -> str:
    deps = parse_dependencies(value)
    return ", ".join(f"{task}[{'|'.join(states)}]" for task, states in deps) or "none"


def diagnostic(code: str, message: str, *, task: str | None = None,
               path: str | None = None, severity: str = "error") -> dict[str, object]:
    return {"code": code, "severity": severity, "taskId": task, "path": path, "message": message}


@dataclass
class Task:
    task_id: str
    title: str
    status: str
    priority: str
    difficulty: str
    dependencies: list[tuple[str, tuple[str, ...]]]
    current_attempt: str
    spec_path: str

    def json(self) -> dict[str, object]:
        return {
            "id": self.task_id, "title": self.title, "status": self.status,
            "priority": self.priority, "difficulty": self.difficulty,
            "dependencies": [{"id": item, "accepted": list(states)} for item, states in self.dependencies],
            "currentAttempt": self.current_attempt, "specPath": self.spec_path,
        }


def find_specs(repo: Path) -> tuple[dict[str, Task], list[dict[str, object]]]:
    tasks: dict[str, Task] = {}
    diags: list[dict[str, object]] = []
    for path in sorted((repo / "docs/tasks").glob("TASK-*.md")) if (repo / "docs/tasks").is_dir() else []:
        text = path.read_text(encoding="utf-8")
        task_id, title = heading(text)
        if not task_id:
            match = re.match(r"(TASK-\d+)", path.stem)
            task_id = match.group(1) if match else None
        if not task_id:
            diags.append(diagnostic("SPEC_ID_MISSING", "Task Spec has no recognizable ID", path=str(path.relative_to(repo))))
            continue
        if task_id in tasks:
            diags.append(diagnostic("DUPLICATE_TASK_ID", "Multiple Task Specs share the same ID", task=task_id, path=str(path.relative_to(repo))))
            continue
        meta = metadata(text)
        try:
            deps = parse_dependencies(meta.get("dependencies", "none"))
        except ValueError as exc:
            deps = []
            diags.append(diagnostic("DEPENDENCY_UNPARSEABLE", str(exc), task=task_id, path=str(path.relative_to(repo))))
        tasks[task_id] = Task(
            task_id, title or task_id, meta.get("status", ""), meta.get("priority", ""),
            meta.get("difficulty", ""), deps,
            infer_current_attempt(repo, task_id, meta, meta.get("status", "")),
            str(path.relative_to(repo)),
        )
    return tasks, diags


def detect_cycles(tasks: dict[str, Task]) -> list[str]:
    visiting: set[str] = set(); done: set[str] = set(); cycle: list[str] = []
    def visit(node: str) -> bool:
        if node in visiting:
            cycle.append(node); return True
        if node in done or node not in tasks:
            return False
        visiting.add(node)
        for dep, _ in tasks[node].dependencies:
            if visit(dep): cycle.append(node); return True
        visiting.remove(node); done.add(node); return False
    for item in sorted(tasks):
        if visit(item): break
    return list(reversed(cycle))


def validate_repository(repo: Path) -> dict[str, object]:
    tasks, diags = find_specs(repo)
    index, canonical, index_diags = parse_task_list(repo)
    diags.extend(index_diags)
    if canonical != CANONICAL_HEADERS:
        diags.append(diagnostic("TASK_LIST_COLUMNS", "TASK_LIST columns are not canonical", path="docs/TASK_LIST.md"))
    for task_id, row in index.items():
        expected = f"[{task_id}](tasks/{task_id}.md)"
        if row.get("ID") != expected:
            diags.append(diagnostic("TASK_LIST_LINK", f"ID cell must be {expected}", task=task_id, path="docs/TASK_LIST.md"))

    cycle = detect_cycles(tasks)
    if cycle:
        diags.append(diagnostic("DEPENDENCY_CYCLE", "Dependency cycle: " + " -> ".join(cycle)))

    dispatchable: list[str] = []
    for task_id, task in sorted(tasks.items()):
        path = task.spec_path
        spec_text = (repo / path).read_text(encoding="utf-8")
        meta = metadata(spec_text)
        if meta.get("handoff_contract") != str(CONTRACT_VERSION):
            diags.append(diagnostic("CONTRACT_VERSION", "Task Spec handoff_contract must be 1", task=task_id, path=path))
        missing_sections = sorted(TASK_SECTIONS - section_names(spec_text))
        if missing_sections:
            diags.append(diagnostic("TASK_SECTIONS", "Task Spec missing sections: " + ", ".join(missing_sections), task=task_id, path=path))
        if task.status not in STATUSES:
            code = "AMBIGUOUS_STATUS" if AMBIGUOUS_STATUS.search(task.status) else "UNKNOWN_STATUS"
            diags.append(diagnostic(code, f"Invalid status: {task.status}", task=task_id, path=path))
        if task.priority not in PRIORITIES:
            diags.append(diagnostic("PRIORITY", f"Invalid priority: {task.priority}", task=task_id, path=path))
        if task.difficulty not in DIFFICULTIES:
            diags.append(diagnostic("DIFFICULTY", f"Invalid difficulty: {task.difficulty}", task=task_id, path=path))
        row = index.get(task_id)
        if not row:
            diags.append(diagnostic("TASK_LIST_ENTRY_MISSING", "Task missing from TASK_LIST", task=task_id, path="docs/TASK_LIST.md"))
        elif row.get("状态") != task.status:
            diags.append(diagnostic("STATUS_MISMATCH", "Task Spec and TASK_LIST status differ", task=task_id, path=path))
        elif row.get("优先级") != task.priority or row.get("难度") != task.difficulty:
            diags.append(diagnostic("INDEX_FACT_MISMATCH", "TASK_LIST priority or difficulty differs from Task Spec", task=task_id, path=path))
        elif row.get("当前执行", "").removeprefix("attempt-") != task.current_attempt:
            diags.append(diagnostic("ATTEMPT_MISMATCH", "TASK_LIST current attempt differs from Task Spec", task=task_id, path=path))
        for dep, allowed in task.dependencies:
            if dep not in tasks:
                diags.append(diagnostic("DEPENDENCY_MISSING", f"Dependency does not exist: {dep}", task=task_id, path=path))
            elif tasks[dep].status not in allowed:
                diags.append(diagnostic("DEPENDENCY_UNSATISFIED", f"{dep} is {tasks[dep].status}; expected {'|'.join(allowed)}", task=task_id, path=path, severity="info"))

        if task.status == "READY":
            if task.current_attempt in {"", "none"}:
                diags.append(diagnostic("READY_ATTEMPT_MISSING", "READY Task has no current_attempt", task=task_id, path=path)); continue
            capsule_rel = f"docs/execution/{task_id}/attempt-{task.current_attempt}.md"
            capsule = repo / capsule_rel
            if not capsule.is_file():
                diags.append(diagnostic("READY_CAPSULE_MISSING", "READY Task current Capsule is missing", task=task_id, path=capsule_rel)); continue
            cap = metadata(capsule.read_text(encoding="utf-8"))
            capsule_text = capsule.read_text(encoding="utf-8")
            checks = {
                "handoff_contract": str(CONTRACT_VERSION), "capsule_schema": "2",
                "dispatch_state": "READY", "task_id": task_id, "attempt": task.current_attempt,
                "planning_source": path,
            }
            bad = [key for key, value in checks.items() if cap.get(key) != value]
            if bad:
                diags.append(diagnostic("CAPSULE_CROSS_REFERENCE", "Capsule mismatch: " + ", ".join(bad), task=task_id, path=capsule_rel)); continue
            missing_capsule = sorted(CAPSULE_SECTIONS - section_names(capsule_text))
            if missing_capsule:
                diags.append(diagnostic("CAPSULE_SECTIONS", "Capsule missing sections: " + ", ".join(missing_capsule), task=task_id, path=capsule_rel)); continue
            for required in ("revision_reason", "priority", "difficulty", "required_planning_lookup"):
                if not cap.get(required):
                    diags.append(diagnostic("CAPSULE_METADATA", f"Capsule missing {required}", task=task_id, path=capsule_rel))
            deps_ok = all(dep in tasks and tasks[dep].status in allowed for dep, allowed in task.dependencies)
            task_errors = [d for d in diags if d["taskId"] == task_id and d["severity"] == "error"]
            if deps_ok and not task_errors:
                dispatchable.append(task_id)

    for task_id in sorted(set(index) - set(tasks)):
        diags.append(diagnostic("SPEC_MISSING", "TASK_LIST entry has no Task Spec", task=task_id, path="docs/TASK_LIST.md"))
    for review in sorted((repo / "docs/reviews").glob("TASK-*/attempt-*.md")) if (repo / "docs/reviews").is_dir() else []:
        review_meta = metadata(review.read_text(encoding="utf-8"))
        if review_meta.get("handoff_contract") != str(CONTRACT_VERSION):
            diags.append(diagnostic("REVIEW_CONTRACT", "Review Record handoff_contract must be 1", path=str(review.relative_to(repo))))
        review_task = review_meta.get("task_id")
        review_attempt = review_meta.get("attempt")
        expected_capsule = f"docs/execution/{review_task}/attempt-{review_attempt}.md"
        expected_review = f"docs/reviews/{review_task}/attempt-{review_attempt}.md"
        if str(review.relative_to(repo)) != expected_review:
            diags.append(diagnostic("REVIEW_PATH", "Review Record path does not match metadata", task=review_task, path=str(review.relative_to(repo))))
        if review_meta.get("capsule") != expected_capsule or not (repo / expected_capsule).is_file():
            diags.append(diagnostic("REVIEW_CROSS_REFERENCE", "Review Record Capsule reference is invalid", task=review_task, path=str(review.relative_to(repo))))
        if review_meta.get("verdict") in {"PASSED", "PASSED_WITH_NOTES"} and (repo / expected_capsule).is_file():
            if metadata((repo / expected_capsule).read_text(encoding="utf-8")).get("dispatch_state") != "CLOSED":
                diags.append(diagnostic("PASSED_CAPSULE_OPEN", "Passing review requires a CLOSED Capsule", task=review_task, path=expected_capsule))
        if review_meta.get("verdict") == "CHANGES_REQUESTED":
            action = review_meta.get("next_action")
            expected_reason = "changes_requested" if action == "correction" else "checkpoint_resume" if action == "checkpoint_resume" else None
            try:
                next_attempt = f"{int(review_attempt or '') + 1:02d}"
            except ValueError:
                next_attempt = ""
            next_capsule = review_meta.get("next_capsule")
            expected_next = f"docs/execution/{review_task}/attempt-{next_attempt}.md"
            if not expected_reason or next_capsule != expected_next or not (repo / expected_next).is_file():
                diags.append(diagnostic("REVIEW_NEXT_CAPSULE", "CHANGES_REQUESTED next Capsule is invalid", task=review_task, path=str(review.relative_to(repo))))
            elif metadata((repo / expected_next).read_text(encoding="utf-8")).get("revision_reason") != expected_reason:
                diags.append(diagnostic("REVIEW_NEXT_ACTION", "next_action and next Capsule revision_reason differ", task=review_task, path=expected_next))

    error_tasks = {item["taskId"] for item in diags if item["severity"] == "error"}
    dispatchable = [item for item in dispatchable if item not in error_tasks and None not in error_tasks]
    return {
        "contractVersion": CONTRACT_VERSION,
        "tasks": [tasks[item].json() for item in sorted(tasks)],
        "ready": sorted(item for item, task in tasks.items() if task.status == "READY"),
        "dispatchable": sorted(dispatchable),
        "diagnostics": sorted(diags, key=lambda d: (str(d["taskId"]), str(d["code"]), str(d["path"]))),
    }


def blocking(report: dict[str, object]) -> bool:
    return any(item["severity"] == "error" for item in report["diagnostics"])
