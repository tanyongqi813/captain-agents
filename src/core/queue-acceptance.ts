import { join } from 'node:path';
import { autopilotDir, readAutopilot } from './autopilot.ts';
import type { AutopilotRun } from './autopilot.ts';
import { freezeAcceptedPatch, readAcceptedPatch } from './accepted-patch.ts';
import { assertQueueWriteSet, queueDigest } from './queue-runtime.ts';
import { assertAutopilotWorktree, readAutopilotPatch } from './autopilot-worktree.ts';
import { withLock, writeJson } from './fsx.ts';
import { listJobs, readJob } from './job.ts';
import { currentLeadCapsule } from './lead-runtime.ts';
import { paths } from './paths.ts';
import { samePath } from './platform.ts';
import { commitPlanningFiles, replayPlanningFiles, withQueuePlanningLock } from './planning-transaction.ts';
import type { PlanningWrite } from './planning-transaction.ts';
import { archiveQueueProjectClaimLocked, assertQueueProjectClaimLocked, readQueueProjectClaim } from './queue-claim.ts';
import { readQueueCapsuleBinding } from './queue-planner.ts';
import { assembleHandoff, capsuleFingerprint, contractMetadata, loadHandoffFiles } from './task-plan.ts';
import { selection } from './workers.ts';

function setField(text: string, key: string, previous: string, next: string) {
  const end = /^##[ \t]+/m.exec(text)?.index ?? text.length;
  const header = text.slice(0, end), field = new RegExp(`^- ${key}:[ \\t]*\`${previous}\`[ \\t]*(?=\\r?$)`, 'gm');
  if ([...header.matchAll(field)].length !== 1) throw new Error(`规划字段 ${key} 与验收前的状态不符。`);
  return header.replace(field, `- ${key}: \`${next}\``) + text.slice(end);
}

async function acceptedEvidence(run: AutopilotRun) {
  const flow = run.flow!, lead = flow.lead!, claim = run.queue!.claim;
  const review = flow.reviews.at(-1), verification = flow.verification;
  if (run.state !== 'completed' || !run.ended || !verification?.ok || !verification.steps.length
    || !review || review.verdict !== 'pass' || review.candidate !== flow.accepted || review.jobs?.length !== 1
    || !lead.decisions.some(decision => decision.token === review.token && decision.reply.action === 'accept'
      && decision.reply.binding.candidate === flow.accepted)
    || run.nodes.some(node => node.state !== 'passed')) throw new Error('运行缺少落盘的独立复审和验收通过证据。');
  const job = await readJob(review.jobs[0]), who = selection(lead.authority);
  const target = await assertAutopilotWorktree(run, 'reviewer');
  const writerTarget = await assertAutopilotWorktree(run, 'writer');
  const writerAttempt = run.attempts.at(-1);
  if (writerAttempt?.jobs?.length !== 1) throw new Error('验收缺少写手任务登记。');
  const writer = await readJob(writerAttempt.jobs[0]);
  if (writer.id !== writerAttempt.jobs[0] || writer.autopilot?.run !== run.id || writer.autopilot.token !== writerAttempt.token
    || writer.autopilotRole !== 'writer' || writer.project !== claim.project || !samePath(writer.repo, claim.repo)
    || writer.base !== claim.base || !samePath(writer.worktree, writerTarget.worktree) || writer.branch !== writerTarget.branch
    || queueDigest(writer.verify) !== queueDigest(verification)) throw new Error('验收回执与写手副本不符。');
  if (job.id !== review.jobs[0] || job.state !== 'done' || job.exit !== 0 || job.mode !== 'read-only'
    || job.autopilot?.run !== run.id || job.autopilot.token !== review.token || job.autopilotRole !== 'reviewer'
    || job.project !== claim.project || !samePath(job.repo, claim.repo) || job.base !== claim.base
    || !samePath(job.worktree, target.worktree) || job.branch !== target.branch || !!job.network !== run.network
    || job.who !== who.who || job.effort !== who.effort || !!job.fast !== !!who.fast
    || (await listJobs(false)).some(job => job.autopilot?.run === run.id && ['queued', 'running', 'lost'].includes(job.state))) {
    throw new Error('复审任务归属或运行终止证据无法核对。');
  }
  return { job: job.id, verification };
}

async function closureWrites(run: AutopilotRun, patch: string, evidence: Awaited<ReturnType<typeof acceptedEvidence>>) {
  const capsule = currentLeadCapsule(run.flow!.lead!);
  const files = await loadHandoffFiles(run.repo);
  const spec = files.specs.find(file => file.rel === run.spec);
  const source = files.capsules.find(file => file.rel === capsule.rel);
  const reviewRel = `docs/reviews/${run.taskId}/attempt-${capsule.attempt}.md`;
  if (!spec || !source || source.text !== capsule.text || files.listText === null
    || files.reviews.some(file => file.rel === reviewRel)) throw new Error('验收对应的规划原文变了，已保留主人的改动。');
  if (capsule.fingerprint === run.queue!.claim.capsuleFingerprint && capsuleFingerprint(spec.text) !== run.queue!.specFingerprint) {
    throw new Error('领取后的任务说明已变化，未关闭规划。');
  }
  const status = contractMetadata(spec.text).status;
  if (!['READY', 'IN_PROGRESS'].includes(status) || contractMetadata(spec.text).current_attempt !== capsule.attempt) {
    throw new Error('当前任务状态或轮次与验收不符。');
  }
  const list = files.listText;
  const row = new RegExp(`^(\\s*\\|[ \\t]*\\[${run.taskId}\\][^|]*\\|[^|]*\\|[ \\t]*)${status}([ \\t]*\\|[^\\r\\n]*)$`, 'gm');
  if ([...list.matchAll(row)].length !== 1) throw new Error('验收时找不到唯一的任务台账行。');
  const specAfter = setField(spec.text, 'status', status, 'PASSED');
  const capsuleAfter = setField(capsule.text, 'dispatch_state', contractMetadata(capsule.text).dispatch_state, 'CLOSED');
  const listAfter = list.replace(row, '$1PASSED$2');
  const verification = evidence.verification;
  const review = [
    `# Review Record — ${run.taskId} / attempt-${capsule.attempt}`,
    '- handoff_contract: `1`',
    `- task_id: \`${run.taskId}\``, `- attempt: \`${capsule.attempt}\``, `- capsule: \`${capsule.rel}\``,
    `- reviewed_at: \`${run.ended!.slice(0, 10)}\``, '- verdict: `PASSED`', '- reviewer_role: `lead-ai`',
    `- accepted_patch: \`${patch}\``, `- queue_accepted_at: \`${run.ended}\``,
    '', '## 审查范围', '当前运行已接受的候选成果。', '', '## 验证证据',
    `运行 ${run.id}，独立复审 ${evidence.job}，候选摘要 ${run.flow!.accepted}。`,
    `项目验收通过，共 ${verification.steps.length} 项，用时 ${verification.seconds} 秒，验收摘要 ${queueDigest(verification)}。`,
    '', '## Findings', 'none', '', '## 架构与范围结论', '按当前胶囊和验收通过的补丁归档。', '',
    '## 优先级复核', '沿用当前优先级。', '', '## 下一状态',
    '- task_status: `PASSED`', '- next_action: `none`', '- next_capsule: `none`',
    '- active_findings_for_next_attempt: `none`', '',
  ].join('\n');
  const projected = assembleHandoff({ ...files, listText: listAfter,
    specs: files.specs.map(file => file.rel === spec.rel ? { ...file, text: specAfter } : file),
    capsules: files.capsules.map(file => file.rel === source.rel ? { ...file, text: capsuleAfter } : file),
    reviews: [...files.reviews, { rel: reviewRel, text: review }] });
  const error = projected.diagnostics.find(d => d.severity === 'error' && (d.taskId === run.taskId || d.taskId === null));
  if (error) throw new Error(error.message);
  return [
    { rel: source.rel, before: source.text, after: capsuleAfter },
    { rel: reviewRel, before: null, after: review },
    { rel: spec.rel, before: spec.text, after: specAfter },
    { rel: 'docs/TASK_LIST.md', before: list, after: listAfter },
  ] satisfies PlanningWrite[];
}

export async function closeQueueAcceptance(previous: AutopilotRun) {
  const claim = previous.queue?.claim;
  if (!claim) throw new Error('验收运行缺少项目领取。');
  return withLock(paths().home, async () => {
    if ((await readQueueProjectClaim(claim.repo))?.digest !== claim.digest) return;
    await withQueuePlanningLock(claim.repo, () => assertQueueProjectClaimLocked(claim));
    const run = await readAutopilot(claim.runId);
    if (run.queue?.claim.digest !== claim.digest) throw new Error('落盘运行与领取不符。');
    const evidence = await acceptedEvidence(run);
    const capsule = currentLeadCapsule(run.flow!.lead!);
    const binding = readQueueCapsuleBinding(run.flow!.lead!.origin.text);
    if (!binding || binding.base !== claim.base) throw new Error('验收成果缺少已绑定的初始代码。');
    const id = queueDigest(['queue-close', claim.digest, run.ended, run.flow!.accepted, queueDigest(evidence)]);
    let writes = await replayPlanningFiles(run.repo, id);
    if (!writes) {
      const startPatch = await readAutopilotPatch(run, run.queue!.start);
      const resultPatch = await readAutopilotPatch(run, run.flow!.accepted);
      await assertQueueWriteSet(run, resultPatch);
      const digest = await freezeAcceptedPatch({ repo: run.repo, base: run.base, taskId: run.taskId,
        attempt: capsule.attempt, inherited: binding.acceptedPatches, startPatch, resultPatch });
      await readAcceptedPatch(run.repo, digest);
      writes = await closureWrites(run, digest, evidence);
      await commitPlanningFiles(run.repo, id, writes, undefined, undefined, undefined, undefined, async () => {
        await assertQueueProjectClaimLocked(claim);
      });
    }
    const files = await loadHandoffFiles(run.repo);
    const review = files.reviews.find(file => file.rel === `docs/reviews/${run.taskId}/attempt-${capsule.attempt}.md`);
    const spec = files.specs.find(file => file.rel === run.spec), cap = files.capsules.find(file => file.rel === capsule.rel);
    const closure = [review, spec, cap, { rel: 'docs/TASK_LIST.md', text: files.listText }];
    if (writes.length !== closure.length || closure.some(file => !file || writes!.find(write => write.rel === file.rel)?.after !== file.text)) {
      throw new Error('验收规划关闭凭据与当前文件不符。');
    }
    await readAcceptedPatch(run.repo, contractMetadata(review!.text).accepted_patch);
    await withQueuePlanningLock(run.repo, async () => {
      await assertQueueProjectClaimLocked(claim);
      await writeJson(join(autopilotDir(run.id), 'queue-project-terminal.json'), {
        schema: 1, claimDigest: claim.digest, runEndedAt: run.ended, planningClosure: id,
      });
      await archiveQueueProjectClaimLocked(claim);
    });
  });
}
