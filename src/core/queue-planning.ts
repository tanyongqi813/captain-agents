import { git } from './worktree.ts';
import {
  PRIORITIES, assembleHandoff, capsuleFingerprint, loadHandoffFiles, parseTaskList, sourceAnchors, strictDraftFacts,
} from './task-plan.ts';
import type { HandoffDiagnostic, HandoffFiles, HandoffReport, HandoffTask } from './task-plan.ts';

// 单个项目的只读下一项核对。结果只描述这一次看到的事实，不是派发许可，也不会写规划。
// 顺序只来自任务说明里的优先级和台账原文的物理行序；前置还在正常等待的任务不占候选名额。
// 全局结构、重复编号或拆分未就绪时，只说明原因，不改选后面的任务。

const STRUCTURAL = new Set([
  'TASK_LIST_MISSING', 'TASK_LIST_COLUMNS', 'TASK_LIST_ESCAPE', 'TASK_LIST_TRUNCATED',
  'TASK_LIST_DUPLICATE', 'DUPLICATE_TASK_ID', 'DEPENDENCY_CYCLE', 'SPLIT_RELATION_INVALID',
  'SPEC_ID_MISSING', 'SPEC_TRUNCATED',
]);

type ReadySelection = {
  outcome: 'selected'; executable: false; kind: 'ready'; taskId: string; priority: string; base: string;
  spec: { rel: string; fingerprint: string };
  capsule: { rel: string; attempt: string; text: string; fingerprint: string; anchors: string[] };
};
type DraftSelection = {
  outcome: 'selected'; executable: false; kind: 'draft'; taskId: string; priority: string; base: string;
  spec: { rel: string; fingerprint: string }; hints: ReturnType<typeof strictDraftFacts>;
};
type Blocked = { outcome: 'blocked'; executable: false; taskId: string | null; reason: string };
export type QueuePlanningResult = ReadySelection | DraftSelection | Blocked;
type Candidate = { id: string; index: number; priority: string; task: HandoffTask | null };
type Collected = { ok: true; candidates: Candidate[] } | { ok: false; result: QueuePlanningResult };

function blocked(taskId: string | null, reason: string): QueuePlanningResult {
  return { outcome: 'blocked', executable: false, taskId, reason };
}
function inScope(status: string, allowDraft: boolean): boolean {
  return status === 'READY' || (allowDraft && status === 'DRAFT');
}
function taskProblems(report: HandoffReport, task: HandoffTask): HandoffDiagnostic[] {
  // 同一任务的审查错误不论哪一轮都算数。写明属于别的任务的审查不会进这份名单。
  return report.diagnostics.filter(item => item.severity === 'error' && item.taskId === task.id);
}
function depsMet(report: HandoffReport, task: HandoffTask): boolean {
  return task.dependencies.every(dep => {
    const target = report.tasks.find(item => item.id === dep.id);
    return target !== undefined && dep.accepted.includes(target.status);
  });
}
function normallyWaiting(report: HandoffReport, task: HandoffTask): boolean {
  if (!task.dependencies.length) return false;
  let waiting = false;
  for (const dep of task.dependencies) {
    const target = report.tasks.find(item => item.id === dep.id);
    if (!target) return false;
    if (!dep.accepted.includes(target.status)) waiting = true;
  }
  return waiting;
}
function unreadySplit(report: HandoffReport, id: string): boolean {
  return report.splitGroups?.some(group => group.state !== 'completed' && (group.parent === id || group.children.includes(id))) ?? false;
}
function globalBlock(report: HandoffReport): QueuePlanningResult | null {
  // 无归属错误（含审查）会清空可派发名单，必须停住。已经写明任务的审查留给该任务自己。
  const hits = report.diagnostics.filter(item => item.severity === 'error' && (item.taskId === null || STRUCTURAL.has(item.code)));
  if (!hits.length) return null;
  const picked = hits.find(item => item.code === 'TASK_LIST_MISSING') ?? hits.find(item => item.code.endsWith('TRUNCATED')) ?? hits[0];
  return blocked(picked.taskId, picked.message);
}
function collectCandidates(report: HandoffReport, files: HandoffFiles, allowDraft: boolean): Collected {
  const rows = parseTaskList(files.listText ?? '');
  const rowAt = new Map(rows.map((row, index) => [row.id, { row, index }]));
  const candidates: Candidate[] = [];
  for (const task of report.tasks) {
    if (!inScope(task.status, allowDraft)) continue;
    const split = unreadySplit(report, task.id);
    if (!split && normallyWaiting(report, task)) continue;
    const found = rowAt.get(task.id);
    if (!found) return { ok: false, result: blocked(task.id, `${task.id} 没有台账行，不能确定顺序。`) };
    if (found.row.priority !== task.priority) return { ok: false, result: blocked(task.id, `${task.id} 的优先级在台账和任务说明里不一致，不能确定下一项。`) };
    if (!(PRIORITIES as readonly string[]).includes(task.priority)) return { ok: false, result: blocked(task.id, `${task.id} 的优先级无法确定，不能排序。`) };
    candidates.push({ id: task.id, index: found.index, priority: task.priority, task });
  }
  for (const [index, row] of rows.entries()) {
    if (report.tasks.some(task => task.id === row.id)) continue;
    if (!inScope(row.status.trim().toUpperCase(), allowDraft)) continue;
    if (!(PRIORITIES as readonly string[]).includes(row.priority)) return { ok: false, result: blocked(row.id, `${row.id} 的优先级无法确定，不能排序。`) };
    candidates.push({ id: row.id, index, priority: row.priority, task: null });
  }
  const rank = new Map<string, number>(PRIORITIES.map((name, index) => [name, index]));
  candidates.sort((a, b) => rank.get(a.priority)! - rank.get(b.priority)! || a.index - b.index);
  return { ok: true, candidates };
}
function treeEntries(text: string): { mode: string; type: string; path: string }[] {
  return text.split('\0').filter(Boolean).flatMap(record => {
    const tab = record.indexOf('\t');
    if (tab < 0) return [];
    const [mode, type] = record.slice(0, tab).split(' ');
    if (!mode || !type) return [];
    return [{ mode, type, path: record.slice(tab + 1) }];
  });
}
async function isCommit(repo: string, base: string): Promise<boolean> {
  if (!/^[0-9a-f]{40}$/.test(base)) return false;
  try {
    const type = (await git(repo, ['cat-file', '-t', base])).trim();
    const full = (await git(repo, ['rev-parse', '--verify', '--end-of-options', `${base}^{commit}`])).trim();
    return type === 'commit' && full === base;
  } catch { return false; }
}
export async function anchorsInCommit(repo: string, base: string, anchors: string[]): Promise<string | null> {
  for (const anchor of anchors) {
    let output = '';
    try { output = await git(repo, ['ls-tree', '-z', base, '--', anchor]); }
    catch { return `起点里没有锚点 ${anchor}，工作区里的同名文件不算。`; }
    const found = treeEntries(output).filter(entry => entry.path === anchor);
    if (!found.length) return `起点里没有锚点 ${anchor}，工作区里的同名文件不算。`;
    if (found.length !== 1) return `锚点 ${anchor} 在起点里对应多项，不能确定是普通文件。`;
    const entry = found[0];
    if (entry.mode === '120000') return `锚点 ${anchor} 在起点里是符号链接，不能当作普通文件。`;
    if (entry.mode === '040000' || entry.type === 'tree') return `锚点 ${anchor} 在起点里是目录，不能当作普通文件。`;
    if ((entry.mode !== '100644' && entry.mode !== '100755') || entry.type !== 'blob') return `锚点 ${anchor} 在起点里不是普通文件。`;
  }
  return null;
}
function hasArtifact(files: HandoffFiles, report: HandoffReport, id: string): boolean {
  const seen = [...files.capsules, ...files.reviews].some(file => file.rel.split('/').includes(id));
  return seen || report.diagnostics.some(item => item.taskId === id && (item.code.startsWith('CAPSULE_') || item.code.startsWith('REVIEW_') || item.code === 'PASSED_CAPSULE_OPEN'));
}
async function inspectCandidate(repo: string, base: string, files: HandoffFiles, report: HandoffReport, first: Candidate): Promise<QueuePlanningResult> {
  if (unreadySplit(report, first.id)) return blocked(first.id, `${first.id} 的拆分关系尚未就绪，不能改选下一项。`);
  const task = first.task;
  if (!task) {
    const diag = report.diagnostics.find(item => item.taskId === first.id && item.code === 'SPEC_MISSING');
    return blocked(first.id, diag?.message ?? `${first.id} 没有可读的任务说明，不能改选下一项。`);
  }
  const spec = files.specs.find(file => file.rel === task.specPath);
  if (!spec) return blocked(task.id, `找不到 ${task.id} 的任务说明。`);
  if (task.status === 'READY') {
    const problems = taskProblems(report, task);
    if (problems.length) return blocked(task.id, problems[0].message);
    if (!depsMet(report, task)) return blocked(task.id, `${task.id} 的前置还没通过。`);
    if (!report.dispatchable.includes(task.id)) return blocked(task.id, `${task.id} 不在可派发名单里。`);
    const reviewRel = `docs/reviews/${task.id}/attempt-${task.currentAttempt}.md`;
    if (files.reviews.some(file => file.rel === reviewRel)) return blocked(task.id, `${task.id} 的当前轮次已经有审查记录，不能当作未审的新轮次。`);
    const rel = `docs/execution/${task.id}/attempt-${task.currentAttempt}.md`;
    const capsule = files.capsules.find(file => file.rel === rel);
    if (!capsule) return blocked(task.id, `找不到 ${task.id} 的当前执行说明。`);
    let anchors: string[];
    try { anchors = sourceAnchors(capsule.text); }
    catch (error) { return blocked(task.id, error instanceof Error ? error.message : String(error)); }
    if (!await isCommit(repo, base)) return blocked(task.id, '起点必须是实际的完整提交。');
    const gitProblem = await anchorsInCommit(repo, base, anchors);
    if (gitProblem) return blocked(task.id, gitProblem);
    return {
      outcome: 'selected', executable: false, kind: 'ready', taskId: task.id, priority: task.priority, base,
      spec: { rel: spec.rel, fingerprint: capsuleFingerprint(spec.text) },
      capsule: { rel, attempt: task.currentAttempt, text: capsule.text, fingerprint: capsuleFingerprint(capsule.text), anchors },
    };
  }
  if (hasArtifact(files, report, task.id) || task.currentAttempt !== 'none') {
    return blocked(task.id, hasArtifact(files, report, task.id)
      ? `${task.id} 已有执行或审查记录，不能当作初次规划。`
      : `${task.id} 的当前执行不是 none，不能当作初次规划。`);
  }
  const problems = taskProblems(report, task);
  if (problems.length) return blocked(task.id, problems[0].message);
  if (!await isCommit(repo, base)) return blocked(task.id, '起点必须是实际的完整提交。');
  // 可选草稿段落只提供准备提示，派发资格由正式胶囊和可派发名单决定。
  const hints = strictDraftFacts(spec.text);
  const anchorProblem = hints.ok ? await anchorsInCommit(repo, base, hints.facts.anchors) : null;
  return {
    outcome: 'selected', executable: false, kind: 'draft', taskId: task.id, priority: task.priority, base,
    spec: { rel: spec.rel, fingerprint: capsuleFingerprint(spec.text) },
    hints: anchorProblem ? { ok: false, reason: anchorProblem } : hints,
  };
}

// 预检复用同一次读到的台账、说明和胶囊。顺序、权威诊断、提交核对和草稿提示与公开入口一致。
export async function selectQueuePlanningCandidate(repo: string, base: string, allowDraft: boolean, files: HandoffFiles): Promise<QueuePlanningResult> {
  const report = assembleHandoff(files);
  const stopped = globalBlock(report);
  if (stopped) return stopped;
  const collected = collectCandidates(report, files, allowDraft);
  if (!collected.ok) return collected.result;
  if (!collected.candidates.length) return blocked(null, '没有前置已经通过的下一项。');
  return inspectCandidate(repo, base, files, report, collected.candidates[0]);
}

// 从同一道事务读屏障里的台账、说明和胶囊判断唯一的下一项。allowDraft 不为真时不读草稿。
export async function readNextQueuePlanningCandidate(repo: string, base: string, allowDraft: boolean): Promise<QueuePlanningResult> {
  if (typeof repo !== 'string' || !repo || typeof base !== 'string' || typeof allowDraft !== 'boolean') return blocked(null, '核对范围无效。');
  return selectQueuePlanningCandidate(repo, base, allowDraft, await loadHandoffFiles(repo));
}
