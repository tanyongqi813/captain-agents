import { createHash } from 'node:crypto';
import { realpath } from 'node:fs/promises';
import { posix } from 'node:path';
import { assembleHandoff, capsuleFingerprint, contractMetadata, parseTaskList, sourceAnchors, loadHandoffFiles, readDispatchCapsule, strictCapsuleAllowlist } from './task-plan.ts';
import { anchorsInCommit, selectQueuePlanningCandidate } from './queue-planning.ts';
import { commitPlanningFiles, replayPlanningFiles, planningRegistryFingerprint } from './planning-transaction.ts';
import type { HandoffFiles, SplitRelation } from './task-plan.ts';
import type { ProjectClaim, PlanningWrite } from './planning-transaction.ts';
import { buildLeadReviewPacket, parseLeadReview } from './lead-review.ts';
import type { LeadReviewBinding } from './lead-review.ts';
import { withProjectCorrectionPermission } from './project.ts';
import { withQueueActivation } from './queue-consent.ts';
import type { QueueConsentRef } from './queue-consent.ts';

export type LeadCapsuleInput = {
  files: HandoffFiles;
  taskId: string;
  currentAttempt: string;
  candidate: string;
  replyText: string;
  // 由负责人记录层分配并保留稳定编号，不接受模型自选 finding 或 attempt。
  findingIds: string[];
};
export type LeadCapsuleArtifact = {
  rel: string; attempt: string; text: string; fingerprint: string;
  node: string | null; dependsOn: string[];
};
export type LeadCapsuleCompilation = {
  kind: 'uncommitted-capsule-proposals';
  action: 'correct' | 'split';
  source: LeadReviewBinding;
  findingIds: string[];
  capsules: LeadCapsuleArtifact[];
};
const normalized = (text: string) => text.replace(/\r\n?/g, '\n');
const quote = (text: string) => text.split(/\r\n?|\n|\u2028|\u2029/).map(line => `> ${line}`).join('\n');
const capPath = (taskId: string, attempt: string) => `docs/execution/${taskId}/attempt-${attempt}.md`;

function editMetadata(text: string, values: Record<string, string>): string {
  const start = /^##[ \t]+/m.exec(text)?.index;
  if (start === undefined) throw new Error('胶囊或任务文档缺少规范章节。');
  let header = text.slice(0, start);
  for (const [key, value] of Object.entries(values)) {
    const pattern = new RegExp(`^- ${key}:[ \\t]*.+$`, 'gm');
    if ([...header.matchAll(pattern)].length !== 1) throw new Error('胶囊编译需要唯一的契约英文元数据。');
    header = header.replace(pattern, () => `- ${key}: \`${value}\``);
  }
  return header + text.slice(start);
}
function section(text: string, name: string): { start: number; end: number; body: string } {
  const matches = [...text.matchAll(/^##[ \t]+(.+?)[ \t]*$/gm)];
  const indices = matches.map((m, i) => m[1] === name ? i : -1).filter(i => i >= 0);
  if (indices.length !== 1) throw new Error('胶囊编译需要唯一且完整的契约章节。');
  const index = indices[0], heading = matches[index];
  const end = matches[index + 1]?.index ?? text.length;
  return { start: heading.index!, end, body: text.slice(heading.index! + heading[0].length, end) };
}
function editSection(text: string, name: string, content: string): string {
  const range = section(text, name);
  return text.slice(0, range.start) + `## ${name}\n\n${content}\n\n` + text.slice(range.end);
}
function editIndex(list: string, taskId: string, attempt: string): string {
  let count = 0;
  const result = normalized(list).split('\n').map(line => {
    if (/^\s*\|\s*\[(TASK-\d+)\]/.exec(line)?.[1] !== taskId) return line;
    count++;
    const cells = line.trim().split('|');
    if (cells.length !== 9) throw new Error('胶囊编译需要七列契约台账。');
    cells[3] = ' READY '; cells[7] = ` attempt-${attempt} `;
    return cells.join('|');
  }).join('\n');
  if (count !== 1) throw new Error('胶囊编译找不到唯一的任务台账行。');
  return result;
}
const splitCorrectionAuthority = Symbol('validated split correction');
function noErrors(files: HandoffFiles, taskId: string, requireDispatchable: boolean, authority?:typeof splitCorrectionAuthority): void {
  const report = assembleHandoff(files);
  if (report.diagnostics.some(d => d.severity === 'error' && (d.taskId === null || d.taskId === taskId))
    || requireDispatchable && !report.dispatchable.includes(taskId) && !(authority===splitCorrectionAuthority && report.ready.includes(taskId) && report.splitGroups?.some(g=>g.children.includes(taskId)) && report.tasks.find(t=>t.id===taskId)?.dependencies.every(d=>d.accepted.includes(report.tasks.find(t=>t.id===d.id)?.status??'')))) throw new Error('胶囊编译的共享契约或前置条件校验未通过。');
}

// 只验证内存投影，不写 Task Spec / TASK_LIST，也不把模型文字当命令或派活依据。
// 每个结果均待后续事务原子持久化和真实起点/副本校验；返回前任一失败都会抛错，不能留下半组结果。
export function compileLeadCapsules(input: LeadCapsuleInput): LeadCapsuleCompilation { return compileCapsules(input); }
function compileCapsules(input:LeadCapsuleInput,authority?:typeof splitCorrectionAuthority):LeadCapsuleCompilation {
  const { files, taskId, currentAttempt } = input;
  if (!/^TASK-\d{1,30}$/.test(taskId) || !/^\d{2,4}$/.test(currentAttempt) || Number(currentAttempt) < 1
    || !/^[a-f0-9]{64}$/.test(input.candidate)) throw new Error('增量胶囊的任务、当前轮次或候选版本不合法。');
  if (!Array.isArray(input.findingIds) || !input.findingIds.length || input.findingIds.length > 12
    || input.findingIds.some(v => typeof v !== 'string' || !/^F-\d{2,30}$/.test(v))
    || new Set(input.findingIds).size !== input.findingIds.length) throw new Error('增量胶囊缺少稳定且唯一的当前 finding 编号。');
  noErrors(files, taskId, false);
  const specRel = `docs/tasks/${taskId}.md`, currentRel = capPath(taskId, currentAttempt);
  const specs = files.specs.filter(f => f.rel === specRel), caps = files.capsules.filter(f => f.rel === currentRel);
  if (specs.length !== 1 || caps.length !== 1 || files.listText === null) throw new Error('找不到唯一的当前任务或执行胶囊。');
  const meta = contractMetadata(specs[0].text), rows = parseTaskList(files.listText).filter(row => row.id === taskId);
  if (!['READY', 'IN_PROGRESS', 'CHANGES_REQUESTED'].includes(meta.status)
    || meta.current_attempt !== currentAttempt || rows.length !== 1 || rows[0].attempt !== currentAttempt) {
    throw new Error('当前任务状态或执行指针已变化，不编译旧轮次提案。');
  }
  const currentText = normalized(caps[0].text);
  const currentMeta = contractMetadata(currentText);
  if (currentMeta.priority !== meta.priority || currentMeta.difficulty !== meta.difficulty) throw new Error('当前胶囊的优先级或难度与任务不一致。');
  // 共用负责人底座检查完整胶囊，不额外读取整份规划或历史给模型。
  const source = buildLeadReviewPacket({ event: 'completed', capsule: { taskId, attempt: currentAttempt, text: currentText },
    candidate: input.candidate, report: null, diffSummary: null, activity: null, verification: null,
    budget: { minutesLeft: 0, attemptsLeft: 0, nodesLeft: 0, usageTokensLeft: null } }).binding;
  const parsed = parseLeadReview(input.replyText, source);
  if (!parsed.ok) throw new Error('增量胶囊的负责人回包不合法或版本已过期。');
  const reply = parsed.reply;
  if (reply.action !== 'correct' && reply.action !== 'split') throw new Error('只有修正或拆分提案可以编译增量胶囊。');
  const readySpec = (attempt: string) => editMetadata(normalized(specs[0].text), { status: 'READY', current_attempt: attempt });
  const project = (attempt: string, capsules: HandoffFiles['capsules']): HandoffFiles => ({ ...files,
    listText: editIndex(files.listText!, taskId, attempt),
    specs: files.specs.map(file => file.rel === specRel ? { ...file, text: readySpec(attempt) } : file), capsules });
  // 只能把当前运行状态投影成 READY 以重用资格规则；依赖状态来自真实快照，绝不伪造通过。
  noErrors(project(currentAttempt, files.capsules.map(file => file.rel === currentRel
    ? { ...file, text: editMetadata(currentText, { dispatch_state: 'READY' }) } : file)), taskId, true, authority);
  const proposals = reply.action === 'correct'
    ? [{ node: null, goal: reply.proposal.goal, acceptance: reply.proposal.acceptance, deps: [] as string[] }]
    : reply.proposal.nodes.map(node => ({ node: node.id, goal: node.goal, acceptance: [node.acceptance], deps: [...node.deps] }));
  const capsules: LeadCapsuleArtifact[] = proposals.map((proposal, offset) => {
    const number = Number(currentAttempt) + offset + 1;
    if (number > 9999) throw new Error('增量胶囊轮次超过支持上限。');
    const attempt = String(number).padStart(2, '0'), rel = capPath(taskId, attempt);
    const occupied = [...files.capsules, ...files.reviews].some(file => {
      const match = /^docs\/(?:execution|reviews)\/(TASK-\d+)\/attempt-(\d+)\.md$/.exec(file.rel);
      return match?.[1] === taskId && Number(match[2]) === number;
    });
    if (occupied) {
      throw new Error('增量胶囊的轮次已有历史记录，不允许覆盖或复用。');
    }
    let text = editMetadata(currentText, { attempt, dispatch_state: 'READY', revision_reason: 'changes_requested' });
    text = text.replace(/^# [^\n]+/, () => `# Execution Capsule — ${taskId} / attempt-${attempt}`);
    text = editSection(text, '本轮唯一目标', quote(proposal.goal));
    text = editSection(text, '本轮验收切片', proposal.acceptance.map((item, i) => quote(`${i + 1}. ${item}`)).join('\n'));
    const findingLines = input.findingIds.map(id => `- \`${id}\``).join('\n');
    text = editSection(text, 'Active findings', `${findingLines}\n\n${quote(reply.reason)}`);
    const facts = section(currentText, '已确认事实（禁止重新推导）').body.trim();
    text = editSection(text, '已确认事实（禁止重新推导）', `${facts}\n\n- 本轮只处理当前 findings，原执行边界及已接受成果保持不变。`
      + (proposal.node ? `\n- 平台子节点：${proposal.node}；前置子节点：${proposal.deps.join(', ') || 'none'}；必须由运行侧核对已接受依赖后才可启动。` : ''));
    return { rel, attempt, text, fingerprint: capsuleFingerprint(text), node: proposal.node, dependsOn: [...proposal.deps] };
  });
  // 验证整组后才返回；投影保留所有旧制品，不把当前胶囊或历史 Review 拼入执行正文。
  const combined = [...files.capsules, ...capsules.map(c => ({ rel: c.rel, text: c.text }))];
  for (const artifact of capsules) {
    sourceAnchors(artifact.text);
    buildLeadReviewPacket({ event: 'completed', capsule: { taskId, attempt: artifact.attempt, text: artifact.text },
      candidate: input.candidate, report: null, diffSummary: null, activity: null, verification: null,
      budget: { minutesLeft: 0, attemptsLeft: 0, nodesLeft: 0, usageTokensLeft: null } });
    noErrors(project(artifact.attempt, combined), taskId, true, authority);
  }
  return { kind: 'uncommitted-capsule-proposals', action: reply.action, source: { ...source }, findingIds: [...input.findingIds], capsules };
}

export type LeadChildTaskProposal = {
  kind: 'uncommitted-child-task-proposals';
  parent: { taskId: string; attempt: string; capsule: string; children: string[]; join: 'independent-review' };
  children: { taskId: string; node: string; dependsOn: string[]; spec: { rel: string; text: string }; capsule: LeadCapsuleArtifact }[];
  listText: string;
  parentSpec: { rel: string; text: string };
};
// 调用方显式提供收窄写集；纯提案不是事务发布、领取许可或自动汇合。
export function compileLeadChildTasks(input: LeadCapsuleInput, writeSets: Record<string, string[]>): LeadChildTaskProposal {
  const compiled = compileLeadCapsules(input);
  if (compiled.action !== 'split') throw new Error('独立子任务只接受split提案。');
  const parentSpec = input.files.specs.find(s => s.rel === `docs/tasks/${input.taskId}.md`)!;
  const parentCap = input.files.capsules.find(c => c.rel === capPath(input.taskId, input.currentAttempt))!;
  const allowed = [...section(parentCap.text, '修改白名单').body.matchAll(/^- `([^`]+)`[ \t]*$/gm)].map(m => m[1]);
  const max = Number(/max_modified_files:[ \t]*`(\d+)`/.exec(section(parentCap.text, '修改白名单').body)?.[1]);
  const nodes = compiled.capsules.map(c => c.node!);
  if (!writeSets || Object.keys(writeSets).length !== nodes.length || Object.keys(writeSets).some(n => !nodes.includes(n))) throw new Error('子任务写集必须明确且完整。');
  const occupied = new Set(parseTaskList(input.files.listText!).map(r => r.id));
  for (const f of [...input.files.specs, ...input.files.capsules, ...input.files.reviews]) {
    const id = /(?:^|\/)(TASK-\d+)(?:\/|\.md$)/.exec(f.rel)?.[1]; if (id) occupied.add(id);
  }
  const ids = new Map(nodes.map(node => [node, `TASK-${100000n + BigInt('0x' + createHash('sha256').update(JSON.stringify([input.taskId, compiled.source.capsule, input.candidate, node])).digest('hex').slice(0, 24)) % 900000n}`]));
  if (new Set(ids.values()).size !== ids.size || [...ids.values()].some(id => occupied.has(id))) throw new Error('子任务ID与既有制品冲突。');
  const used = new Set<string>();
  const children = compiled.capsules.map(artifact => {
    const node = artifact.node!, taskId = ids.get(node)!, writes = writeSets[node];
    if (!Array.isArray(writes) || !writes.length || !Number.isSafeInteger(max) || writes.length > max
      || writes.some(p => typeof p !== 'string' || !allowed.includes(p) || p.startsWith('/') || p.includes(':') || /[\\*?]|(?:^|\/)\.\.(?:\/|$)/.test(p))
      || new Set(writes).size !== writes.length || writes.some(p => {
        const key = posix.normalize(p).replace(/\/$/, '').toLowerCase();
        return [...used].some(u => key === u || key.startsWith(u + '/') || u.startsWith(key + '/'));
      })) throw new Error('子任务写集越界、不完整或互相冲突。');
    writes.forEach(p => used.add(posix.normalize(p).replace(/\/$/, '').toLowerCase()));
    const dependsOn = artifact.dependsOn.map(n => ids.get(n)!);
    const inherited = contractMetadata(parentSpec.text).dependencies;
    const dependencies = [inherited === 'none' ? '' : inherited, ...dependsOn.map(id => `${id}[PASSED|PASSED_WITH_NOTES]`)].filter(Boolean).join(', ') || 'none';
    let spec = editMetadata(parentSpec.text, { status: 'DRAFT', current_attempt: '01', dependencies });
    spec = spec.replace(/^# [^\n]+/, `# ${taskId} — 拆分子任务`);
    spec = spec.replace(/(?=^##[ \t])/m, `- parent_task: \`${input.taskId}\`\n- parent_capsule: \`${compiled.source.capsule}\`\n\n`);
    spec = editSection(spec, '业务结果', section(artifact.text, '本轮唯一目标').body.trim());
    spec = editSection(spec, '验收标准', section(artifact.text, '本轮验收切片').body.trim());
    spec = editSection(spec, '依赖与排序', `父任务：${input.taskId}；来源轮次：${input.currentAttempt}；节点：${node}。\n依赖子任务：${dependsOn.join(', ') || 'none'}；全部通过后仍须独立汇合复审。`);
    let text = editMetadata(artifact.text, { task_id: taskId, attempt: '01', planning_source: `docs/tasks/${taskId}.md`, revision_reason: 'initial' });
    text = text.replace(/^# [^\n]+/, `# Execution Capsule — ${taskId} / attempt-01`);
    text = editSection(text, '修改白名单', writes.map(p => `- \`${p}\``).join('\n') + `\n- max_modified_files: \`${writes.length}\``);
    text = editSection(text, '已确认事实（禁止重新推导）', section(parentCap.text, '已确认事实（禁止重新推导）').body.trim()
      + `\n\n- 父任务：${input.taskId}；来源指纹：${compiled.source.capsule}；子节点：${node}；前置子任务：${dependsOn.join(', ') || 'none'}。\n- 仅未落盘提案；未获得子任务领取、额外预算或真实调用权限。`);
    sourceAnchors(text);
    return { taskId, node, dependsOn, spec: { rel: `docs/tasks/${taskId}.md`, text: spec },
      capsule: { ...artifact, rel: capPath(taskId, '01'), attempt: '01', text, fingerprint: capsuleFingerprint(text), dependsOn } };
  });
  const listText = input.files.listText!.trimEnd() + '\n' + children.map(c => `| [${c.taskId}](tasks/${c.taskId}.md) | 拆分子任务 | DRAFT | ${contractMetadata(parentSpec.text).priority} | ${contractMetadata(parentSpec.text).difficulty} | ${[...(contractMetadata(parentSpec.text).dependencies.match(/TASK-\d+/g) ?? []), ...c.dependsOn].join(', ') || 'none'} | attempt-01 |`).join('\n') + '\n';
  if (contractMetadata(parentSpec.text).split_relation !== undefined) throw new Error('父任务已有拆分关系，不能覆盖。');
  const relation: SplitRelation = { schema: 1, parent: input.taskId, attempt: input.currentAttempt, capsule: compiled.source.capsule,
    join: 'independent-review', children: children.map(c => ({ taskId: c.taskId, node: c.node, dependsOn: c.dependsOn })) };
  const parentProposal = { ...parentSpec, text: parentSpec.text.replace(/(?=^##[ \t])/m, `- split_relation: \`${JSON.stringify(relation)}\`\n\n`) };
  const projection = { ...input.files, listText, specs: [...input.files.specs.map(s => s.rel === parentSpec.rel ? parentProposal : s), ...children.map(c => c.spec)], capsules: [...input.files.capsules, ...children.map(c => ({ rel: c.capsule.rel, text: c.capsule.text }))] };
  for (const child of children) noErrors(projection, child.taskId, false);
  return { kind: 'uncommitted-child-task-proposals', parent: { taskId: input.taskId, attempt: input.currentAttempt, capsule: compiled.source.capsule,
    children: children.map(c => c.taskId), join: 'independent-review' }, children, listText, parentSpec: parentProposal };
}

// 持锁依次写文件不是规划事务。事务恢复、唯一领取和执行基准尚未接齐时，
// 必须在零IO处拒绝，不能返回让调用方自动续跑的结果。纯编译仍可用于人工审查。
export type OfflinePublication = { mode: 'offline_fixture'; boundary?: (n: number) => Promise<void>;
  owner?: { run: string; token: string; node: string; attempt: number; origin: string } };
type AuthorizedPublication = { mode: 'authorized_project'; owner: NonNullable<OfflinePublication['owner']>; boundary?: never };
type CorrectionPublication = OfflinePublication | AuthorizedPublication;
function publicationId(input: Omit<LeadCapsuleInput, 'files'>, options: CorrectionPublication): string {
  const values: unknown[] = [input.taskId, input.currentAttempt, input.candidate, input.replyText, input.findingIds];
  if (options.mode === 'authorized_project') values.push(options.mode);
  if (options.owner) {
    const o = options.owner;
    if (![o.run, o.token, o.node].every(v => typeof v === 'string' && v.length > 0 && v.length <= 200)
      || !Number.isSafeInteger(o.attempt) || o.attempt < 1 || !/^[a-f0-9]{64}$/.test(o.origin)) throw new Error('规划运行绑定无效。');
    values.push([o.run, o.token, o.node, o.attempt, o.origin]);
  }
  return capsuleFingerprint(JSON.stringify(values));
}
export async function replayLeadCorrection(repo: string, input: Omit<LeadCapsuleInput, 'files'>,
  options: OfflinePublication): Promise<LeadCapsuleCompilation | null> {
  if (options?.mode !== 'offline_fixture') throw new Error('仅允许显式离线回放。');
  return replayCorrection(repo, input, options);
}

async function replayCorrection(repo: string, input: Omit<LeadCapsuleInput, 'files'>,
  options: CorrectionPublication): Promise<LeadCapsuleCompilation | null> {
  input = structuredClone(input);
  const replay = await replayPlanningFiles(repo, publicationId(input, options));
  if (replay) {
    const oldRel = capPath(input.taskId, input.currentAttempt);
    const old = replay.find(w => w.rel === oldRel);
    const next = replay.find(w => w.rel.startsWith(`docs/execution/${input.taskId}/`) && w.rel !== oldRel);
    if (replay.length !== 5 || !old?.before || !next || next.before !== null) throw new Error('规划事务回放制品不完整。');
    const meta = contractMetadata(next.after);
    if (meta.task_id !== input.taskId || meta.dispatch_state !== 'CLAIMED'
      || Number(meta.attempt) !== Number(input.currentAttempt) + 1 || next.rel !== capPath(input.taskId, meta.attempt)) throw new Error('规划事务回放轮次不合法。');
    return { kind: 'uncommitted-capsule-proposals', action: 'correct',
      source: { candidate: input.candidate, capsule: capsuleFingerprint(old.before) }, findingIds: [...input.findingIds],
      capsules: [{ rel: next.rel, attempt: meta.attempt, text: next.after, fingerprint: capsuleFingerprint(next.after), node: null, dependsOn: [] }] };
  }
  return null;
}
export async function publishLeadCorrection(repo: string, input: Omit<LeadCapsuleInput, 'files'>,
  options?: CorrectionPublication): Promise<LeadCapsuleCompilation> {
  if (options?.mode === 'authorized_project') {
    const owner = structuredClone(options.owner);
    const { readAutopilot } = await import('./autopilot.ts');
    const run = await readAutopilot(owner.run);
    return withProjectCorrectionPermission(run.project, run.repo, async () => {
      if (await realpath(repo) !== await realpath(run.repo) || run.action?.token !== owner.token
        || run.action.phase !== 'review' || run.action.node !== owner.node || run.action.attempt !== owner.attempt
        || run.taskId !== input.taskId || !run.flow?.lead || run.flow.candidate?.hash !== input.candidate)
        throw new Error('自动发布的项目或运行身份不符。');
      return publishCorrection(repo, input, { mode: 'authorized_project', owner });
    });
  }
  if (options?.mode !== 'offline_fixture') throw new Error('自动发布尚未具备项目授权；未写入规划，请负责人保留现场处理。');
  return publishCorrection(repo, input, options);
}

async function publishCorrection(repo: string, input: Omit<LeadCapsuleInput, 'files'>,
  options: CorrectionPublication): Promise<LeadCapsuleCompilation> {
  input = structuredClone(input);
  const requestId = publicationId(input, options);
  const replay = await replayCorrection(repo, input, options);
  if (replay) return replay;
  const files = await loadHandoffFiles(repo);
  const result = compileLeadCapsules({ ...input, files });
  if (result.action !== 'correct' || result.capsules.length !== 1) throw new Error('事务只接受单一修正。');
  const artifact = result.capsules[0], specRel = `docs/tasks/${input.taskId}.md`, oldRel = capPath(input.taskId, input.currentAttempt);
  const spec = files.specs.find(f => f.rel === specRel)!, old = files.capsules.find(f => f.rel === oldRel)!;
  const reviewRel = `docs/reviews/${input.taskId}/attempt-${input.currentAttempt}.md`;
  if (files.reviews.some(f => f.rel === reviewRel)) throw new Error('旧审查记录不可覆盖。');
  const claimed = editMetadata(artifact.text, { dispatch_state: 'CLAIMED' });
  let claim: ProjectClaim | undefined;
  if (options.owner) {
    const { readAutopilot } = await import('./autopilot.ts');
    const owner = await readAutopilot(options.owner.run), o = options.owner;
    const { currentLeadCapsule } = await import('./lead-runtime.ts');
    if (await realpath(owner.repo) !== await realpath(repo) || owner.action?.token !== o.token
      || owner.action.node !== o.node || owner.action.attempt !== o.attempt || owner.action.phase !== 'review'
      || owner.taskId !== input.taskId || owner.flow?.lead === undefined || currentLeadCapsule(owner.flow.lead).fingerprint !== o.origin) throw new Error('项目领取的原运行身份无法核对。');
    claim = { schema: 1, repo: await realpath(repo), registry: await planningRegistryFingerprint(),
      run: owner.id, created: owner.created, review: o.token, origin: o.origin,
      taskId: input.taskId, attempt: artifact.attempt, capsule: capsuleFingerprint(claimed) };
    if (options.mode === 'authorized_project') {
      const { preparePlanningSnapshot } = await import('./plan-dispatch.ts');
      const { assertCapsuleInStart } = await import('./dispatch.ts');
      const capsule = { taskId: input.taskId, attempt: artifact.attempt, rel: artifact.rel,
        text: claimed, fingerprint: claim.capsule, anchors: sourceAnchors(claimed) };
      const snapshot = await preparePlanningSnapshot(repo, owner.base, capsule);
      await assertCapsuleInStart(repo, owner.base, { ...capsule, snapshot });
    }
  }

  let review = `# Review Record — ${input.taskId} / attempt-${input.currentAttempt}\n`
    + `- handoff_contract: \`1\`\n- task_id: \`${input.taskId}\`\n- attempt: \`${input.currentAttempt}\`\n`
    + `- capsule: \`${oldRel}\`\n- reviewed_at: \`${new Date().toISOString().slice(0, 10)}\`\n- verdict: \`CHANGES_REQUESTED\`\n- reviewer_role: \`lead-ai\`\n`
    + `## 审查范围\n- acceptance_slice: ${options.mode === 'offline_fixture' ? '离线修正事务，不是实际模型审查' : '已授权的负责人修正发布'}\n## 验证证据\n- 来源候选指纹: ${input.candidate}\n`
    + `## Findings\n${input.findingIds.map(id => `- \`${id}\` — \`active\`; severity: \`blocking\`; anchor: ${oldRel}; 按新胶囊修正。`).join('\n')}\n`
    + `## 架构与范围结论\n- scope: ${options.mode}\n## 优先级复核\n- 已复核，无调整\n`
    + `## 下一状态\n- task_status: \`READY_FOR_CORRECTION\`\n- next_action: \`correction\`\n- next_capsule: \`${artifact.rel}\`\n- active_findings_for_next_attempt: \`${input.findingIds.join(',')}\`\n`;
  await commitPlanningFiles(repo, requestId, [
    { rel: reviewRel, before: null, after: review },
    { rel: oldRel, before: old.text, after: editMetadata(old.text, { dispatch_state: 'CLOSED' }) },
    { rel: artifact.rel, before: null, after: claimed },
    { rel: specRel, before: spec.text, after: editMetadata(spec.text, { status: 'IN_PROGRESS', current_attempt: artifact.attempt }) },
    { rel: 'docs/TASK_LIST.md', before: files.listText, after: editIndex(files.listText!, input.taskId, artifact.attempt).replace(
      new RegExp(`(\\| \\[${input.taskId}\\]\\([^\\n]+?\\|[^|]+\\|) READY \\|`), '$1 IN_PROGRESS |') },
  ], options.boundary, undefined, claim);
  return { ...result, capsules: [{ ...artifact, text: claimed, fingerprint: capsuleFingerprint(claimed) }] };
}

function splitReceipt(input: Omit<LeadCapsuleInput, 'files'>, writes: PlanningWrite[]): LeadChildTaskProposal {
  const specRel = `docs/tasks/${input.taskId}.md`, parentSpec = writes.find(w => w.rel === specRel), list = writes.find(w => w.rel === 'docs/TASK_LIST.md');
  const source = writes.find(w => w.rel === capPath(input.taskId, input.currentAttempt));
  if (!parentSpec?.before || !list || !source?.before || writes.length > 20) throw new Error('拆分事务回放不完整。');
  const relation = JSON.parse(contractMetadata(parentSpec.after).split_relation) as SplitRelation;
  if (relation.parent !== input.taskId || relation.attempt !== input.currentAttempt || relation.join !== 'independent-review'
    || !Array.isArray(relation.children) || writes.length !== relation.children.length * 2 + 4
    || source.after !== editMetadata(source.before, { dispatch_state: 'CLOSED' })
    || relation.capsule !== capsuleFingerprint(source.after)) throw new Error('拆分事务关系无效。');
  const parsed = parseLeadReview(input.replyText, { candidate: input.candidate, capsule: capsuleFingerprint(source.before) });
  if (!parsed.ok || parsed.reply.action !== 'split' || parsed.reply.proposal.nodes.length !== relation.children.length) throw new Error('拆分事务来源无效。');
  const children = relation.children.map(c => {
    const spec = writes.find(w => w.rel === `docs/tasks/${c.taskId}.md`), cap = writes.find(w => w.rel === capPath(c.taskId, '01'));
    if (!spec || spec.before !== null || !cap || cap.before !== null || contractMetadata(spec.after).status !== 'DRAFT'
      || contractMetadata(spec.after).parent_task !== input.taskId || contractMetadata(spec.after).parent_capsule !== relation.capsule || contractMetadata(cap.after).task_id !== c.taskId
      || contractMetadata(cap.after).attempt !== '01' || contractMetadata(cap.after).dispatch_state !== 'READY') throw new Error('拆分事务子制品无效。');
    return { taskId: c.taskId, node: c.node, dependsOn: [...c.dependsOn], spec: { rel: spec.rel, text: spec.after },
      capsule: { rel: cap.rel, text: cap.after, attempt: '01', fingerprint: capsuleFingerprint(cap.after), node: c.node, dependsOn: [...c.dependsOn] } };
  });
  return { kind: 'uncommitted-child-task-proposals', parent: { taskId: input.taskId, attempt: input.currentAttempt, capsule: relation.capsule,
    children: children.map(c => c.taskId), join: 'independent-review' }, children, listText: list.after, parentSpec: { rel: specRel, text: parentSpec.after } };
}
export async function publishLeadSplit(repo: string, input: Omit<LeadCapsuleInput, 'files'>, writeSets: Record<string, string[]>,
  options?: Pick<OfflinePublication, 'mode' | 'boundary' | 'owner'>): Promise<{ kind: 'offline-published-child-tasks'; proposal: LeadChildTaskProposal; compilation?: LeadCapsuleCompilation }> {
  if (options?.mode !== 'offline_fixture') throw new Error('拆分发布仅接受显式离线草稿模式，未写入规划。');
  input = structuredClone(input); writeSets = structuredClone(writeSets);
  const requestId = createHash('sha256').update(JSON.stringify(['split', publicationId(input, { mode: options.mode, ...(options.owner ? {owner: options.owner}: {}) }),
    Object.keys(writeSets).sort().map(k => [k, writeSets[k]])])).digest('hex');
  const prior = await replayPlanningFiles(repo, requestId);
  if (prior) {
    const result = {kind:'offline-published-child-tasks' as const,proposal:splitReceipt(input,prior)};
    if (!options.owner) return result;
    const record = prior.find(w=>w.rel===`docs/reviews/${input.taskId}/attempt-${input.currentAttempt}.md`);
    if (!record) throw new Error('拆分运行收据缺少原编译证据。');
    const compilation=JSON.parse(contractMetadata(record.after).split_compilation) as LeadCapsuleCompilation;
    if(compilation.action!=='split'||compilation.source.candidate!==input.candidate)throw new Error('拆分编译收据绑定无效。');
    return {...result,compilation};
  }
  const files = await loadHandoffFiles(repo), proposal = compileLeadChildTasks({ ...input, files }, writeSets);
  const parent = files.specs.find(s => s.rel === proposal.parentSpec.rel)!, source = files.capsules.find(c => c.rel === capPath(input.taskId, input.currentAttempt))!;
  const closed = editMetadata(source.text, { dispatch_state: 'CLOSED' }), fixed = capsuleFingerprint(closed);
  const original = proposal.parent.capsule;
  const relation = JSON.parse(contractMetadata(proposal.parentSpec.text).split_relation) as SplitRelation;
  relation.capsule = fixed;
  proposal.parent.capsule = fixed;
  proposal.parentSpec.text = editMetadata(proposal.parentSpec.text, { split_relation: JSON.stringify(relation) });
  for (const child of proposal.children) {
    child.spec.text = editMetadata(child.spec.text, { parent_capsule: fixed });
    child.capsule.text = child.capsule.text.replace(`- 父任务：${input.taskId}；来源指纹：${original}；子节点：${child.node}`, `- 父任务：${input.taskId}；来源指纹：${fixed}；子节点：${child.node}`)
      .replace('仅未落盘提案；未获得子任务领取', '仅离线草稿发布；未获得子任务领取');
    child.capsule.fingerprint = capsuleFingerprint(child.capsule.text);
  }
  let claim: ProjectClaim | undefined, compilation: LeadCapsuleCompilation | undefined;
  if (options.owner) {
    const { readAutopilot } = await import('./autopilot.ts'), { currentLeadCapsule } = await import('./lead-runtime.ts');
    const o=options.owner,run=await readAutopilot(o.run);
    if(await realpath(run.repo)!==await realpath(repo)||run.created===undefined||run.taskId!==input.taskId||run.network||run.ro
      ||run.action?.phase!=='review'||run.action.token!==o.token||run.action.node!==o.node||run.action.attempt!==o.attempt
      ||!run.flow?.lead||currentLeadCapsule(run.flow.lead).fingerprint!==o.origin||o.origin!==capsuleFingerprint(source.text))throw new Error('拆分项目持有权来源无效。');
    compilation=compileLeadCapsules({...input,files});
    claim={kind:'split',schema:1,repo:await realpath(repo),registry:await planningRegistryFingerprint(),run:run.id,created:run.created,
      review:o.token,origin:o.origin,taskId:input.taskId,attempt:input.currentAttempt,capsule:fixed};
    proposal.parentSpec.text=editMetadata(proposal.parentSpec.text,{status:'IN_PROGRESS'});
    proposal.listText=proposal.listText.split('\n').map(line=>{if(!line.includes(`[${input.taskId}](tasks/${input.taskId}.md)`))return line;
      const cells=line.split('|');cells[3]=' IN_PROGRESS ';return cells.join('|');}).join('\n');
  }
  const reviewRel = `docs/reviews/${input.taskId}/attempt-${input.currentAttempt}.md`;
  if (files.reviews.some(r => r.rel === reviewRel)) throw new Error('旧审查记录不可覆盖。');
  let review = `# Review Record — ${input.taskId} / attempt-${input.currentAttempt}\n- handoff_contract: \`1\`\n- task_id: \`${input.taskId}\`\n- attempt: \`${input.currentAttempt}\`\n`
    + `- capsule: \`${source.rel}\`\n- reviewed_at: \`${new Date().toISOString().slice(0, 10)}\`\n- verdict: \`PASSED_WITH_NOTES\`\n- reviewer_role: \`lead-ai\`\n`
    + `## 审查范围\n- acceptance_slice: 仅离线拆分草稿发布，不是父任务验收通过。\n## 验证证据\n- 来源候选指纹: ${input.candidate}\n`
    + `## Findings\n- N-01 — accepted_note; severity: non_blocking; 子任务DRAFT，未授权执行。\n## 架构与范围结论\n- task_rollup: IN_PROGRESS，父源已关闭并冻结，等待子任务及独立汇合。\n## 优先级复核\n- 已复核，无调整\n`
    + `## 下一状态\n- task_status: \`PASSED\`\n- next_action: \`none\`\n- next_capsule: \`none\`\n- active_findings_for_next_attempt: \`none\`\n- status_scope: 仅规划切片\n`;
  if (compilation) review=review.replace('\n## 审查范围',`\n- split_compilation: \`${JSON.stringify(compilation)}\`\n## 审查范围`);
  const writes: PlanningWrite[] = [
    { rel: source.rel, before: source.text, after: closed },
    { rel: parent.rel, before: parent.text, after: proposal.parentSpec.text },
    ...proposal.children.flatMap(c => [{ rel: c.spec.rel, before: null, after: c.spec.text }, { rel: c.capsule.rel, before: null, after: c.capsule.text }]),
    { rel: 'docs/TASK_LIST.md', before: files.listText, after: proposal.listText }, { rel: reviewRel, before: null, after: review },
  ];
  const projected: HandoffFiles = { ...files, listText: proposal.listText,
    specs: [...files.specs.map(s => s.rel === parent.rel ? proposal.parentSpec : s), ...proposal.children.map(c => c.spec)],
    capsules: [...files.capsules.map(c => c.rel === source.rel ? { ...c, text: closed } : c), ...proposal.children.map(c => ({ rel: c.capsule.rel, text: c.capsule.text }))],
    reviews: [...files.reviews, { rel: reviewRel, text: review }] };
  if (assembleHandoff(projected).diagnostics.some(d => d.severity === 'error')) throw new Error('拆分草稿制品不满足共享审查契约，未提交事务。');
  // 源是同事务CAS写目标，不得同时充当只读guard；before保留原回包绑定。
  await commitPlanningFiles(repo, requestId, writes, options.boundary,undefined,claim);
  return { kind: 'offline-published-child-tasks', proposal, ...(compilation ? {compilation}: {}) };
}

// 集团子返工的正常内部消费者；不接受调用者提供的授权布尔值或投影文件。
export async function compileSplitCorrection(runId:string,childId:string){
  const {readSplitProjectClaim}=await import('./planning-transaction.ts');await readSplitProjectClaim(runId);
  const {readAutopilot}=await import('./autopilot.ts'),run=await readAutopilot(runId),child=run.splitExecution?.children.find(c=>c.taskId===childId);
  if(!child)throw new Error('未找到实际集团子任务。');
  const {validateSplitCorrection}=await import('./split-execution.ts'),proof=await validateSplitCorrection(run,child);
  const files=await loadHandoffFiles(run.repo),actual=files.capsules.find(c=>c.rel===child.cap.rel);
  if(actual?.text!==child.cap.text)throw new Error('集团子来源已变化。');
  return compileCapsules({files,taskId:childId,currentAttempt:child.cap.attempt,candidate:child.patch!,replyText:proof.text,findingIds:[`F-${child.cap.attempt}`]},splitCorrectionAuthority);
}

// 只读核对当前首位草稿的首轮执行说明。草稿 hints 只供准备参考，不参与准入。
// 返回台账、任务说明和首轮胶囊三份待发布变更；不写仓库、不授权、不领取。
export async function previewInitialCapsuleWrites(repo: string, taskId: string, base: string, specFingerprint: string, capsuleText: string): Promise<PlanningWrite[]> {
  if (typeof repo !== 'string' || !repo || typeof taskId !== 'string' || !/^TASK-\d{1,30}$/.test(taskId)
    || typeof base !== 'string' || typeof specFingerprint !== 'string' || !/^[a-f0-9]{64}$/.test(specFingerprint)
    || typeof capsuleText !== 'string' || !capsuleText.trim()) throw new Error('首轮核对范围无效。');
  const files = await loadHandoffFiles(repo);
  const picked = await selectQueuePlanningCandidate(repo, base, true, files);
  if (picked.outcome !== 'selected' || picked.kind !== 'draft' || picked.taskId !== taskId) {
    if (picked.outcome === 'blocked') throw new Error(picked.reason);
    if (picked.outcome === 'selected' && picked.taskId !== taskId) throw new Error(`当前下一项已经是 ${picked.taskId}，不是 ${taskId}。`);
    throw new Error(`${taskId} 当前不是待核对的草稿。`);
  }
  const spec = files.specs.find(file => file.rel === picked.spec.rel);
  if (!spec || files.listText === null) throw new Error(`找不到 ${taskId} 的任务说明或台账。`);
  if (capsuleFingerprint(spec.text) !== specFingerprint) throw new Error('任务说明指纹已经变化，不能按过期说明核对。');
  const specMeta = contractMetadata(spec.text), capMeta = contractMetadata(capsuleText);
  if (capMeta.task_id !== taskId || capMeta.dispatch_state !== 'READY' || capMeta.attempt !== '01' || capMeta.revision_reason !== 'initial') {
    throw new Error('首轮执行说明必须是该任务的 READY、轮次 01、修订原因 initial。');
  }
  if (capMeta.priority !== specMeta.priority || capMeta.difficulty !== specMeta.difficulty) throw new Error('首轮执行说明的优先级或难度和任务说明不一致。');
  buildLeadReviewPacket({ event: 'completed', capsule: { taskId, attempt: '01', text: capsuleText }, candidate: '0'.repeat(64),
    report: null, diffSummary: null, activity: null, verification: null,
    budget: { minutesLeft: 0, attemptsLeft: 0, nodesLeft: 0, usageTokensLeft: null } });
  if (!strictCapsuleAllowlist(capsuleText)) throw new Error('修改白名单不符合既有规则。');
  const gitProblem = await anchorsInCommit(repo, base, sourceAnchors(capsuleText));
  if (gitProblem) throw new Error(gitProblem);
  const listAfter = editIndex(files.listText, taskId, '01');
  const specAfter = editMetadata(spec.text, { status: 'READY', current_attempt: '01' });
  const rel = capPath(taskId, '01');
  const projected: HandoffFiles = { ...files, listText: listAfter,
    specs: files.specs.map(file => file.rel === spec.rel ? { ...file, text: specAfter } : file),
    capsules: [...files.capsules, { rel, text: capsuleText }] };
  const report = assembleHandoff(projected);
  try { noErrors(projected, taskId, true); }
  catch {
    const problem = report.diagnostics.find(item => item.severity === 'error' && (item.taskId === null || item.taskId === taskId));
    throw new Error(problem?.message ?? `${taskId} 投影后不在可派发名单里。`);
  }
  return [
    { rel: 'docs/TASK_LIST.md', before: files.listText, after: listAfter },
    { rel: spec.rel, before: spec.text, after: specAfter },
    { rel, before: null, after: capsuleText },
  ];
}

type InitialCapsulePublication = {
  authorization: QueueConsentRef & { project: string };
  taskId: string;
  specFingerprint: string;
  capsuleText: string;
};

// 发布证据只说明规划已写入并通过重读，后续领取与派发仍有自己的入口。
export async function publishInitialCapsule(input: InitialCapsulePublication, fixture?: Pick<OfflinePublication, 'mode' | 'boundary'>) {
  const { authorization, taskId, specFingerprint, capsuleText } = input;
  if (typeof taskId !== 'string' || !/^TASK-\d{1,30}$/.test(taskId)
    || typeof specFingerprint !== 'string' || !/^[a-f0-9]{64}$/.test(specFingerprint)
    || typeof capsuleText !== 'string' || !capsuleText.trim()) throw new Error('首轮发布范围无效。');
  if (fixture && fixture.mode !== 'offline_fixture') throw new Error('只在离线测试中注入事务中断。');

  return withQueueActivation(authorization, async readActivation => {
    const binding = await readActivation();
    if (!binding.allowDraft) throw new Error('激活同意未开放草稿发布。');
    const { repo, branch, base, project, id, fingerprint } = binding;
    const requestId = createHash('sha256').update(JSON.stringify([
      'initial-capsule', project, repo, branch, base, id, fingerprint, taskId, specFingerprint, capsuleText,
    ])).digest('hex');
    const rel = capPath(taskId, '01');
    const { preparePlanningSnapshot } = await import('./plan-dispatch.ts');
    const { assertCapsuleInStart } = await import('./dispatch.ts');
    let snapshot: Awaited<ReturnType<typeof preparePlanningSnapshot>> | undefined;

    if (!await replayPlanningFiles(repo, requestId)) {
      const preview = () => previewInitialCapsuleWrites(repo, taskId, base, specFingerprint, capsuleText);
      const writes = await preview();
      await commitPlanningFiles(repo, requestId, writes, fixture?.boundary, undefined, undefined, undefined, async () => {
        const checked = await preview();
        if (JSON.stringify(checked) !== JSON.stringify(writes)) throw new Error('首轮发布预检已变化，请重新核对。');
        const capsule = { taskId, attempt: '01', rel, text: capsuleText,
          fingerprint: capsuleFingerprint(capsuleText), anchors: sourceAnchors(capsuleText) };
        snapshot = await preparePlanningSnapshot(repo, base, capsule);
        await assertCapsuleInStart(repo, base, { ...capsule, snapshot });
        // 包括等待项目锁以及准备快照期间的授权到期和起点变化。
        if (!(await readActivation()).allowDraft) throw new Error('激活同意未开放草稿发布。');
      });
    }

    const capsule = await readDispatchCapsule(repo, taskId);
    if (capsule.attempt !== '01' || capsule.rel !== rel || capsule.text !== capsuleText) throw new Error('当前执行说明已变化，不能返回首轮发布证据。');
    snapshot ??= await preparePlanningSnapshot(repo, base, capsule);
    await assertCapsuleInStart(repo, base, { ...capsule, snapshot });
    return { capsule, snapshot };
  });
}
