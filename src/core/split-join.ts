import { lstat, readFile, realpath } from 'node:fs/promises';
import { join } from 'node:path';
import { readAutopilot, updateAutopilot, newToken, aiAttempts, dispatchBudget } from './autopilot.ts';
import { readJob, leftBy } from './job.ts';
import { jobDir } from './paths.ts';
import { stillRunning } from './platform.ts';
import { commitPlanningFiles, replayPlanningFiles } from './planning-transaction.ts';
import { capsuleFingerprint, contractMetadata, loadHandoffFiles, CAPSULE_SECTIONS, sourceAnchors, assembleHandoff } from './task-plan.ts';
import type { HandoffFiles, SplitRelation } from './task-plan.ts';
import { currentLeadCapsule } from './lead-runtime.ts';
import { selection } from './workers.ts';
import { findProject } from './project.ts';
import { assertAutopilotWorktree } from './autopilot-worktree.ts';
import { buildLeadReviewPacket, parseLeadReview } from './lead-review.ts';

export type SplitCompletion = { schema: 1; attempt: string; source: string; run: string; reviewJob: string; reviewCapsule: string; candidate: string;
  children: { taskId: string; attempt: string; spec: string; capsule: string; review: string }[] };
const passed = (s: string) => ['PASSED', 'PASSED_WITH_NOTES'].includes(s);
const capRel = (id: string, attempt: string) => `docs/execution/${id}/attempt-${attempt}.md`;
const reviewRel = (id: string, attempt: string) => `docs/reviews/${id}/attempt-${attempt}.md`;
const fail = () => new Error('子任务或独立汇合证据不完整、已变化；未关闭父任务。');
function one(files: { rel: string; text: string }[], rel: string) {
  const found = files.filter(f => f.rel === rel); if (found.length !== 1) throw fail(); return found[0];
}
export function splitChildEvidence(files: HandoffFiles, relation: SplitRelation): SplitCompletion['children'] {
  return relation.children.map(child => {
    const spec = one(files.specs, `docs/tasks/${child.taskId}.md`), meta = contractMetadata(spec.text);
    if (!passed(meta.status) || !/^\d{2,4}$/.test(meta.current_attempt) || meta.parent_task !== relation.parent || meta.parent_capsule !== relation.capsule) throw fail();
    const cap = one(files.capsules, capRel(child.taskId, meta.current_attempt)), review = one(files.reviews, reviewRel(child.taskId, meta.current_attempt));
    const c = contractMetadata(cap.text), r = contractMetadata(review.text);
    if (c.task_id !== child.taskId || c.attempt !== meta.current_attempt || c.dispatch_state !== 'CLOSED'
      || r.task_id !== child.taskId || r.attempt !== meta.current_attempt || r.capsule !== cap.rel || !passed(r.verdict) || r.reviewer_role !== 'lead-ai') throw fail();
    return { taskId: child.taskId, attempt: meta.current_attempt, spec: capsuleFingerprint(spec.text), capsule: capsuleFingerprint(cap.text), review: capsuleFingerprint(review.text) };
  });
}
// 同时供正常任务读取和写入前投影使用；只承认当前子制品，不信旧的“全部通过”摘要。
export function validSplitCompletion(files: HandoffFiles, relation: SplitRelation, raw: string | undefined, attempt: string): boolean {
  try {
    if (!raw || raw.length > 16384) return false;
    const value = JSON.parse(raw) as SplitCompletion;
    if (Object.keys(value).sort().join(',') !== 'attempt,candidate,children,reviewCapsule,reviewJob,run,schema,source' || value.schema !== 1
      || value.attempt !== attempt || Number(attempt) !== Number(relation.attempt) + 1 || value.source !== relation.capsule
      || !/^[a-f0-9]{64}$/.test(value.candidate) || !/^[\p{L}\p{N}_-]{1,200}$/u.test(value.run) || !/^[\p{L}\p{N}_-]{1,200}$/u.test(value.reviewJob)
      || JSON.stringify(value.children) !== JSON.stringify(splitChildEvidence(files, relation))) return false;
    const cap = one(files.capsules, capRel(relation.parent, attempt)), review = one(files.reviews, reviewRel(relation.parent, attempt));
    const c = contractMetadata(cap.text), r = contractMetadata(review.text);
    return c.task_id === relation.parent && c.attempt === attempt && c.dispatch_state === 'CLOSED'
      && r.task_id === relation.parent && r.attempt === attempt && r.capsule === cap.rel && r.reviewer_role === 'lead-ai'
      && passed(r.verdict) && r.split_completion === raw && value.reviewCapsule === capsuleFingerprint(edit(cap.text,{dispatch_state:'CLAIMED'}));
  } catch { return false; }
}
function edit(text: string, fields: Record<string, string>) {
  for (const [key, value] of Object.entries(fields)) {
    const line = `- ${key}: \`${value}\``;
    const re = new RegExp(`^- ${key}:.*$`, 'm');
    text = re.test(text) ? text.replace(re, () => line) : text.replace(/(?=^##[ \t])/m, () => line + '\n\n');
  }
  return text;
}
function joinCapsule(source: string, attempt: string, children: SplitCompletion['children']) {
  return edit(source,{attempt,dispatch_state:'CLAIMED',revision_reason:'checkpoint_resume'})
    .replace(/^#[^\n]*/,()=>`# Execution Capsule — ${contractMetadata(source).task_id} / attempt-${attempt}`)
    .replace(/(## 本轮唯一目标\n)[\s\S]*?(?=\n## )/,'$1独立检查全部子任务当前版本的汇合成果；不得继续实现。\n')
    .replace(/(## 已确认事实（禁止重新推导）\n)/, (_m,head)=>head+'子制品不可变清单：'+JSON.stringify(children)+'\n');
}
export async function splitJoinPacket(run: Awaited<ReturnType<typeof readAutopilot>>) {
  const entry = run.flow?.reviews.at(-1), proof = entry?.splitJoin;
  if (!run.flow?.lead || !proof || entry.candidate !== (run.flow.candidate?.hash ?? run.flow.accepted)) throw fail();
  const files = await loadHandoffFiles(run.repo), parent = one(files.specs,`docs/tasks/${run.taskId}.md`), meta = contractMetadata(parent.text);
  const relation = JSON.parse(meta.split_relation) as SplitRelation;
  if (!relation || relation.parent !== run.taskId || relation.capsule !== proof.source || !['IN_PROGRESS','CHANGES_REQUESTED'].includes(meta.status)) throw fail();
  const source = one(files.capsules,capRel(run.taskId,relation.attempt));
  if (capsuleFingerprint(source.text) !== proof.source || contractMetadata(source.text).dispatch_state !== 'CLOSED') throw fail();
  const children = splitChildEvidence(files,relation), attempt = String(Number(relation.attempt)+1).padStart(2,'0');
  if (JSON.stringify(children) !== JSON.stringify(proof.children) || proof.text !== joinCapsule(source.text,attempt,children)) throw fail();
  return buildLeadReviewPacket({event:'completed',capsule:{taskId:run.taskId,attempt,text:proof.text},candidate:entry.candidate,
    report:JSON.stringify(relation.children.map(c=>({taskId:c.taskId,review:one(files.reviews,reviewRel(c.taskId,children.find(x=>x.taskId===c.taskId)!.attempt)).text}))),
    diffSummary:'检查当前副本中相对登记起点的全部累积改动，以及各子任务验收是否共同满足父目标。',activity:null,verification:null,
    budget:{minutesLeft:Math.max(0,run.policy.minutes-run.elapsedSeconds/60),attemptsLeft:Math.max(0,run.policy.attempts-aiAttempts(run)),nodesLeft:0,usageTokensLeft:null}});
}
// 正常显式汇合服务：先持久冻结版本，再由既有复审状态机发起独立只读任务。旧accept不能直接最终化。
export async function prepareSplitJoinReview(id: string): Promise<boolean> {
  const run = await readAutopilot(id);
  if (run.state !== 'completed' || !run.flow?.lead || run.action || run.flow.reviews.at(-1)?.splitJoin) return false;
  const files = await loadHandoffFiles(run.repo), parent = files.specs.find(s=>s.rel===`docs/tasks/${run.taskId}.md`);
  const meta = parent && contractMetadata(parent.text); if (!meta?.split_relation || meta.split_completion) return false;
  const relation = JSON.parse(meta.split_relation) as SplitRelation;
  if (!relation.children.every(c=>passed(contractMetadata(one(files.specs,`docs/tasks/${c.taskId}.md`).text).status))) return false;
  const children = splitChildEvidence(files,relation), source = one(files.capsules,capRel(run.taskId,relation.attempt));
  if (relation.parent !== run.taskId || capsuleFingerprint(source.text) !== relation.capsule || contractMetadata(source.text).dispatch_state !== 'CLOSED'
    || dispatchBudget(run) || aiAttempts(run) >= run.policy.attempts) throw fail();
  const text = joinCapsule(source.text,String(Number(relation.attempt)+1).padStart(2,'0'),children);
  if ([...text].length > 12000 || !run.attempts.at(-1)?.jobs?.length) throw fail();
  let prepared=false;
  await updateAutopilot(id,r=>{
    if(r.state!=='completed'||r.action||r.flow!.accepted!==run.flow!.accepted||r.flow!.reviews.at(-1)?.splitJoin)return;
    prepared=true;
    const token=newToken(),at=new Date().toISOString(),node=r.taskId;
    r.action={token,node,attempt:r.nodes[0].attempts,at,phase:'review'};
    r.flow!.reviews.push({token,node,at,candidate:r.flow!.accepted,splitJoin:{source:relation.capsule,text,children,stage:'prepared'}});
    r.flow!.candidate={hash:r.flow!.accepted,node,jobs:[...r.attempts.at(-1)!.jobs!]};
    r.state='reviewing';delete r.ended;delete r.flow!.verification;
  });
  return prepared;
}
// 集团子任务完成后直接预留独立汇合；不把子任务全过当父任务通过。
export async function prepareSplitExecutionJoin(id:string){
  const run=await readAutopilot(id),g=run.splitExecution;if(!g||g.phase!=='children'||!g.children.every(c=>c.state==='passed')||run.action?.token!==g.decision.token||!run.flow?.lead)throw fail();
  if(dispatchBudget(run)||aiAttempts(run)>=run.policy.attempts)throw fail();
  const files=await loadHandoffFiles(run.repo),parent=one(files.specs,`docs/tasks/${run.taskId}.md`),relation=JSON.parse(contractMetadata(parent.text).split_relation) as SplitRelation;
  const children=splitChildEvidence(files,relation),source=one(files.capsules,capRel(run.taskId,g.parentAttempt));
  if(capsuleFingerprint(source.text)!==g.source||capsuleFingerprint(parent.text)!==g.parentSpec)throw fail();
  for(const child of g.children){const proof=children.find(c=>c.taskId===child.taskId);if(!proof||proof.review!==child.audit)throw fail();}
  const text=joinCapsule(source.text,String(Number(g.parentAttempt)+1).padStart(2,'0'),children);
  await updateAutopilot(id,r=>{
    if(r.action?.token!==g.decision.token||r.splitExecution?.phase!=='children'||dispatchBudget(r)||aiAttempts(r)>=r.policy.attempts)throw fail();
    const original=r.flow!.reviews.find(x=>x.token===g.decision.token)!;original.jobs=[...g.decision.jobs];original.verdict='changes';r.flow!.lead!.decisions.push(g.decision);
    r.splitExecution.phase='joining';r.flow!.accepted=g.accepted;
    const token=newToken(),at=new Date().toISOString(),node=r.taskId;r.action={token,node,attempt:r.nodes[0].attempts,at,phase:'review'};
    r.flow!.reviews.push({token,node,at,candidate:g.accepted,splitJoin:{source:g.source,text,children,stage:'prepared'}});
    r.flow!.candidate={node,hash:g.accepted,jobs:[g.children.at(-1)!.writer!.job!]};delete r.flow!.verification;
  });
}
// 正常 ended 消费者调用；没有拆分关系时零写入，未完成或证据不足时保持原任务。
export async function finalizeSplitParent(id: string): Promise<boolean> {
  const run = await readAutopilot(id);
  if (run.state !== 'completed' || !run.flow?.lead || !run.flow.verification?.ok || run.action) return false;
  const project = await findProject(run.project);
  if (await realpath(project.repo) !== await realpath(run.repo)) throw fail();
  const specPath = `docs/tasks/${run.taskId}.md`;
  let path = run.repo;
  for (const part of specPath.split('/')) {
    path = join(path,part);
    const info = await lstat(path).catch(() => null);
    if (!info) return false;
    if (info.isSymbolicLink()) throw fail();
  }
  const specInfo = await lstat(path); if (!specInfo.isFile() || specInfo.size > 524288) throw fail();
  const before = contractMetadata(await readFile(path,'utf8'));
  if (!before.split_relation) return false;
  if (!run.flow.reviews.at(-1)?.splitJoin) return false;
  const relation = JSON.parse(before.split_relation) as SplitRelation;
  if (!relation || relation.parent !== run.taskId || !/^[a-f0-9]{64}$/.test(relation.capsule)) throw fail();
  const request = capsuleFingerprint(JSON.stringify(['split-join', run.id, run.created, run.repo, run.taskId, relation.capsule]));
  const receipt = await replayPlanningFiles(run.repo, request);
  const files = await loadHandoffFiles(run.repo), spec = one(files.specs,specPath), meta = contractMetadata(spec.text);
  if (receipt) {
    if (!passed(meta.status) || !validSplitCompletion(files,relation,meta.split_completion,meta.current_attempt)) throw fail();
    return true;
  }
  if (relation.parent !== run.taskId || relation.schema !== 1 || relation.join !== 'independent-review'
    || meta.current_attempt !== relation.attempt || !['IN_PROGRESS', 'CHANGES_REQUESTED'].includes(meta.status)) throw fail();
  const source = one(files.capsules, capRel(run.taskId, relation.attempt));
  if (capsuleFingerprint(source.text) !== relation.capsule || contractMetadata(source.text).dispatch_state !== 'CLOSED') throw fail();
  const children = splitChildEvidence(files, relation), current = currentLeadCapsule(run.flow.lead);
  if (current.taskId !== run.taskId || current.attempt !== relation.attempt
    || capsuleFingerprint(edit(current.text, { dispatch_state: 'CLOSED' })) !== relation.capsule) throw fail();
  const review = run.flow.reviews.at(-1);
  if (!review?.splitJoin) return false;
  await splitJoinPacket(run);
  if (review.splitJoin.stage !== 'started') throw fail();
  if (!review || review.verdict !== 'pass' || review.candidate !== run.flow.accepted || review.jobs?.length !== 1) throw fail();
  const job = await readJob(review.jobs[0]), who = selection(run.flow.lead.authority);
  const reviewerTree = await assertAutopilotWorktree(run,'reviewer');
  const invalid = Object.entries({state:job.state !== 'done',mode:job.mode !== 'read-only',role:job.autopilotRole !== 'reviewer',run:job.autopilot?.run !== run.id,
    token:job.autopilot?.token !== review.token,project:job.project !== run.project,repo:job.repo !== run.repo,ended:!job.ended,
    who:job.who !== who.who,effort:job.effort !== who.effort,fast:!!job.fast !== !!who.fast,network:!!job.network !== run.network,
    worktree:await realpath(job.worktree) !== await realpath(reviewerTree.worktree)}).filter(([,bad])=>bad).map(([key])=>key);
  if (invalid.length) throw new Error(`独立汇合审查归属不符：${invalid.join(',')}。`);
  const reportPath = join(jobDir(job.id), 'report.md'), info = await lstat(reportPath);
  if (!info.isFile() || info.isSymbolicLink() || info.size > 131072) throw fail();
  const accepted = parseLeadReview(await readFile(reportPath, 'utf8'), { candidate: run.flow.accepted, capsule: capsuleFingerprint(review.splitJoin.text) });
  if (!accepted.ok || accepted.reply.action !== 'accept') throw fail();
  // 旧 worker 的任意不确定状态都保留父任务；不为汇合补写终态或杀进程。
  const ids = [...new Set([...run.attempts.flatMap(a => a.jobs ?? []), ...run.flow.reviews.flatMap(r => r.jobs ?? []),...(run.splitExecution?.children.flatMap(c=>[...(c.history??[]).flatMap(h=>[h.writer.job,h.reviewer.job]),c.writer?.job,c.reviewer?.job].filter((x):x is string=>!!x))??[])])];
  for (const id of ids) {
    const j = await readJob(id);
    if (j.autopilot?.run !== run.id || !j.ended || !['done', 'failed', 'stopped'].includes(j.state)
      || stillRunning(j.pid,j.pidSince,leftBy(j)) || stillRunning(j.workerPid,j.workerSince,leftBy(j)) || stillRunning(j.setupPid,j.setupSince,leftBy(j))) throw fail();
  }
  const attempt = String(Number(relation.attempt) + 1).padStart(2, '0');
  if (!/^\d{2,4}$/.test(attempt)) throw fail();
  const completion: SplitCompletion = { schema: 1, attempt, source: relation.capsule, run: run.id, reviewJob: job.id, reviewCapsule:capsuleFingerprint(review.splitJoin.text), candidate: run.flow.accepted, children };
  const raw = JSON.stringify(completion), capPath = capRel(run.taskId, attempt), reviewPath = reviewRel(run.taskId, attempt);
  if (files.capsules.some(c => c.rel === capPath) || files.reviews.some(r => r.rel === reviewPath)) throw fail();
  const capsule = edit(review.splitJoin.text,{dispatch_state:'CLOSED'});
  const record = `# Review Record — ${run.taskId} / attempt-${attempt}\n- handoff_contract: \`1\`\n- task_id: \`${run.taskId}\`\n- attempt: \`${attempt}\`\n- capsule: \`${capPath}\`\n- reviewed_at: \`${run.ended!.slice(0,10)}\`\n- verdict: \`PASSED\`\n- reviewer_role: \`lead-ai\`\n- split_completion: \`${raw}\`\n\n## 审查范围\n全部子任务当前通过版本与独立汇合，真实项目验收已完成。\n## 验证证据\n运行 ${run.id}；独立审查 ${job.id}；候选 ${run.flow.accepted}。\n## Findings\nnone\n## 架构与范围结论\n不授予新的运行权限；不提交或部署。\n## 优先级复核\n已复核，无调整。\n## 下一状态\n- task_status: \`PASSED\`\n- next_action: \`none\`\n- next_capsule: \`none\`\n- active_findings_for_next_attempt: \`none\`\n`;
  const afterSpec = edit(spec.text, { status: 'PASSED', current_attempt: attempt, split_completion: raw });
  let matched = 0;
  const afterList = files.listText!.split('\n').map(line => {
    if (!line.includes(`[${run.taskId}](tasks/${run.taskId}.md)`)) return line;
    const cells = line.split('|'); if (cells.length !== 9) throw fail(); matched++; cells[3] = ' PASSED '; cells[7] = ` attempt-${attempt} `; return cells.join('|');
  }).join('\n');
  if (matched !== 1) throw fail();
  const projection = { ...files, listText: afterList, specs: files.specs.map(s=>s.rel===spec.rel?{...s,text:afterSpec}:s),
    capsules: [...files.capsules,{rel:capPath,text:capsule}], reviews: [...files.reviews,{rel:reviewPath,text:record}] };
  if (assembleHandoff(projection).diagnostics.some(d => d.severity === 'error')) throw fail();
  // 全部源和子证据在同一事务内只读核验，不占写目标、不修改已通过子任务。
  const guards = relation.children.flatMap(c => [one(files.specs,`docs/tasks/${c.taskId}.md`),
    one(files.capsules,capRel(c.taskId,contractMetadata(one(files.specs,`docs/tasks/${c.taskId}.md`).text).current_attempt)),
    one(files.reviews,reviewRel(c.taskId,contractMetadata(one(files.specs,`docs/tasks/${c.taskId}.md`).text).current_attempt))]);
  await commitPlanningFiles(run.repo, request, [{rel:spec.rel,before:spec.text,after:afterSpec},{rel:'docs/TASK_LIST.md',before:files.listText,after:afterList},
    {rel:capPath,before:null,after:capsule},{rel:reviewPath,before:null,after:record}],undefined,[{rel:source.rel,text:source.text},...guards]);
  return true;
}
