import { isolationOf, spec } from './roster.ts';
import { selection } from './workers.ts';
import {
  advance, canContinue, canRetry, diagnosesLeft, diagnosesOf, isEndedState, MAX_DIAGNOSES_PER_NODE, newToken,
  readAutopilot, updateAutopilot,
} from './autopilot.ts';
import type { AutopilotAction, AutopilotDiagnosis, AutopilotRun } from './autopilot.ts';
import { buildPacket, evidenceFingerprint, parseDiagnosis, redactText } from './autopilot-diagnosis.ts';
import type { DiagnosisEvidence, OwnerCode } from './autopilot-diagnosis.ts';
import { activateFlowSplit } from './autopilot-flow.ts';
import type { DiagnosisRefusal, DiagnosisSettled, AutopilotDeps } from './autopilot-engine-types.ts';
import { depsOf } from './autopilot-engine-services.ts';

// 诊断由平台指定一位只读负责人：优先与写手不同厂家，其次不同模型，最后才是同一位。
// 只用主人在启动时批准过的那几位，从不接受 AI 或界面指定选手。
export function diagnosisChoice(run: Pick<AutopilotRun, 'who'>): string {
  const usable = run.who.filter(item => { try { selection(item); return true; } catch { return false; } });
  const list = usable.length ? usable : run.who;
  const first = list[0];
  if (!first) throw new Error('这台无人看守没有可用的选手，不能派只读故障诊断。');
  const family = isolationOf(selection(first).who);
  const model = spec(selection(first).who).model;
  return list.find(item => isolationOf(selection(item).who) !== family)
    ?? list.find(item => spec(selection(item).who).model !== model)
    ?? first;
}

// 请诊断的第一步：确认要不要诊断、领一个诊断令牌、把这次诊断记进登记，然后真的去请。
export async function diagnose(id: string, deps: AutopilotDeps): Promise<'ended' | 'waiting' | 'acted' | 'idle'> {
  const run = await readAutopilot(id);
  if (isEndedState(run.state) || run.action || run.state !== 'diagnosing') return 'idle';
  const attempt = run.attempts.at(-1);
  if (!attempt) {
    await updateAutopilot(id, current => {
      if (isEndedState(current.state) || current.action) return;
      advance(current, { kind: 'blocked', note: '要在诊断这一步接着走，登记里得有一次失败的尝试，但现在没有；请主人接手。' });
    });
    return 'ended';
  }
  const left = diagnosesLeft(run, attempt.node);
  if (left <= 0) {
    await updateAutopilot(id, current => {
      if (isEndedState(current.state) || current.action) return;
      advance(current, { kind: 'owner', code: 'recovery_budget', note: `${attempt.node} 已经请过 ${MAX_DIAGNOSES_PER_NODE} 次诊断` });
    });
    return 'ended';
  }
  const holder: { action?: AutopilotAction } = {};
  await updateAutopilot(id, current => {
    if (isEndedState(current.state) || current.action || current.state !== 'diagnosing') return;
    const at = new Date().toISOString();
    const action: AutopilotAction = { token: newToken(), node: attempt.node, attempt: attempt.attempt, at, phase: 'diagnose' };
    current.action = action;
    const diagnosis: AutopilotDiagnosis = {
      node: attempt.node, attempt: attempt.attempt, at, token: action.token,
      // 指纹要在派发时按证据算（见 dispatchDiagnosis），这里先占位；派不出去时这条记录留着当"请过没成"的证据。
      fingerprint: '0000000000000000',
    };
    (current.diagnoses ??= []).push(diagnosis);
    holder.action = action;
  });
  if (!holder.action) return 'idle';
  return dispatchDiagnosis(id, holder.action, deps);
}

// 真的去请只读负责人：整理证据 → 算指纹 → 写进诊断记录 → 派活。崩溃后用同一个令牌补派，不会另起一次诊断。
async function dispatchDiagnosis(id: string, action: AutopilotAction, deps: AutopilotDeps): Promise<'ended' | 'acted' | 'idle'> {
  const runner = depsOf(deps);
  const run = await readAutopilot(id);
  if (isEndedState(run.state) || run.action?.token !== action.token) return 'idle';
  // 诊断针对的是这个节点最近一次写手尝试（诊断自己不占尝试序号）。
  const source = run.attempts.filter(item => item.node === action.node).at(-1);
  if (!source) {
    await updateAutopilot(id, current => {
      if (current.action?.token !== action.token) return;
      delete current.action;
      advance(current, { kind: 'blocked', note: '诊断缺少要诊断的那一次尝试记录，请主人接手。' });
    });
    return 'ended';
  }
  let evidence: DiagnosisEvidence;
  try { evidence = await runner.evidence(run, source); }
  catch { await failDiagnosis(id, action.token, 'diagnosis_crashed'); return 'ended'; }
  const fingerprint = evidenceFingerprint(evidence);
  await updateAutopilot(id, current => {
    if (current.action?.token !== action.token) return;
    const entry = diagnosesOf(current).find(item => item.token === action.token);
    if (!entry) return;
    entry.fingerprint = fingerprint;
    // 确认不了就不写（不写成 0）：缺这一项和"确认干净"在重做时是不一样的结论。
    if (evidence.unacceptedChanges === null) delete entry.changes;
    else entry.changes = evidence.unacceptedChanges;
  });
  const who = run.flow?.reviewer ?? diagnosisChoice(run);
  let started: { jobs: string[] } | { refused: DiagnosisRefusal };
  try {
    started = await runner.startDiagnosis({
      run: id, token: action.token, project: run.project, taskId: run.taskId, who, node: action.node,
      attempt: action.attempt, fingerprint, packet: buildPacket(evidence),
    });
  } catch {
    await failDiagnosis(id, action.token, 'diagnosis_crashed');
    return 'ended';
  }
  if ('refused' in started) {
    if (started.refused.kind === 'quota') {
      await failDiagnosis(id, action.token, 'diagnosis_quota_rejected', started.refused.note);
      return 'ended';
    }
    await updateAutopilot(id, current => {
      if (current.action?.token !== action.token) return;
      delete current.action;
      advance(current, { kind: 'blocked', note: `没能派出只读故障诊断：${started.refused.note}` });
    });
    return 'ended';
  }
  const jobs = started.jobs.filter(item => typeof item === 'string' && item.length > 0);
  if (!jobs.length) { await failDiagnosis(id, action.token, 'diagnosis_crashed'); return 'ended'; }
  await updateAutopilot(id, current => {
    if (current.action?.token !== action.token) return;
    current.action.jobs = jobs;
    const entry = diagnosesOf(current).find(item => item.token === action.token);
    if (entry) entry.jobs = jobs;
  });
  return 'acted';
}

// 诊断没成：记下原因码，有界结束为 needs_owner。原因码是固定的，不带原始响应、不带密钥。
async function failDiagnosis(id: string, token: string, code: OwnerCode, note?: string): Promise<void> {
  await updateAutopilot(id, run => {
    if (run.action?.token !== token) return;
    const entry = diagnosesOf(run).find(item => item.token === token);
    if (entry) entry.code = code;
    delete run.action;
    if (run.state === 'recovering') advance(run, { kind: 'resume', phase: 'diagnose' });
    advance(run, { kind: 'owner', code, ...(note ? { note } : {}) });
  });
}

// 恢复一份诊断动作：和写手那一步一样的两个崩溃窗口，只是收尾交给 settleDiagnosis。
export async function recoverDiagnosis(id: string, deps: AutopilotDeps): Promise<'ended' | 'waiting' | 'acted' | 'idle'> {
  const runner = depsOf(deps);
  const run = await readAutopilot(id);
  const action = run.action;
  if (!action || action.phase !== 'diagnose') return 'idle';
  if (isEndedState(run.state)) return 'ended';
  let jobs = action.jobs?.length ? action.jobs : undefined;
  if (!jobs) {
    const found = await runner.find(run, action);
    if (!found) return dispatchDiagnosis(id, action, deps);   // 记了意图还没动手：同一个令牌补一次
    await updateAutopilot(id, current => {
      if (current.action?.token !== action.token) return;
      current.action.jobs = found;
      const entry = diagnosesOf(current).find(item => item.token === action.token);
      if (entry) entry.jobs = found;
    });
    jobs = found;
  }
  const result = await runner.diagnose(jobs);
  if (result.state === 'running') return 'waiting';
  // 诊断针对的是这个节点最近一次写手尝试：重做之前要用它的副本再做一次权威核对。
  const source = run.attempts.filter(item => item.node === action.node).at(-1)?.jobs ?? [];
  await settleDiagnosis(id, action, jobs, result, deps, source);
  // 收下诊断之后要么接着走，要么当场有界结束（循环、交给主人、次数用完）：两种都如实报回去。
  return isEndedState((await readAutopilot(id)).state) ? 'ended' : 'acted';
}

// 收下诊断结果并按受控动作推进。这里是"AI 说什么"和"平台允许什么"的分界线：
// 解析、白名单、动作与证据是否相容（有改动不许 retry、次数和预算够不够、是不是在循环）都在这一处，
// 不过关的一律有界结束为 needs_owner，绝不执行一半。
async function settleDiagnosis(
  id: string, action: AutopilotAction, jobs: string[], result: DiagnosisSettled, deps: AutopilotDeps, sourceJobs: string[] = [],
): Promise<void> {
  const runner = depsOf(deps);
  const usage = await runner.usage(jobs).catch(() => undefined);
  // 选"重做"时，真正动手前再用原副本当前的 Git 状态权威核对一次：诊断那一刻的快照可能已经过期，
  // 上游/外部也可能在这中间往副本里放过东西。确认不了就当"不能推断干净"，一律不重做（评审第 3 条）。
  let fresh: number | null | undefined;
  if (result.state === 'done') {
    const probe = parseDiagnosis(result.text);
    if (probe.ok && probe.reply.action === 'retry') fresh = await runner.changes(sourceJobs).catch(() => null);
  }
  // 诊断没成（超时、崩溃、丢了）：先把它留下的进程收干净，再落盘原因码，保证结束之后没有活着的进程。
  if (result.state === 'failed') for (const job of jobs) await runner.stopJob(job).catch(() => {});
  await updateAutopilot(id, run => {
    if (run.action?.token !== action.token) return;
    const entry = diagnosesOf(run).find(item => item.token === action.token);
    if (entry) entry.jobs = jobs;
    delete run.action;
    // 推进器中途没了再回来：先把状态接回"在诊断"，不然下面的决定会被状态机拒掉。
    if (run.state === 'recovering') advance(run, { kind: 'resume', phase: 'diagnose' });
    if (!entry) {
      advance(run, { kind: 'blocked', note: '诊断记录不见了，没法按它推进；请主人接手。' });
      return;
    }
    // 诊断自己不占写手的尝试序号，但它花掉的用量照样算进这台执行的预算。
    if (usage && !entry.usage) {
      entry.usage = { ...usage };
      run.usage ??= { read: 0, cached: 0, out: 0 };
      run.usage.read += usage.read; run.usage.cached += usage.cached; run.usage.out += usage.out;
    }
    if (result.state === 'failed') {
      const code: OwnerCode = result.kind === 'quota' ? 'diagnosis_quota_exhausted'
        : result.kind === 'timeout' ? 'diagnosis_timeout' : 'diagnosis_crashed';
      entry.code = code;
      advance(run, { kind: 'owner', code });
      return;
    }
    const parsed = parseDiagnosis(result.text);
    if (!parsed.ok) {
      entry.code = 'diagnosis_invalid';
      entry.note = redactText(parsed.problem, 300);
      advance(run, { kind: 'owner', code: 'diagnosis_invalid', note: redactText(parsed.problem, 120) });
      return;
    }
    const reply = parsed.reply;
    // 同一份证据又得到同样的动作：这是循环，停下来交给主人，不再执行。
    if (diagnosesOf(run).some(item => item.token !== entry.token && item.action === reply.action && item.fingerprint === entry.fingerprint)) {
      entry.code = 'diagnosis_loop';
      entry.note = redactText(reply.reason, 300);
      advance(run, { kind: 'owner', code: 'diagnosis_loop' });
      return;
    }
    const node = run.nodes.find(item => item.id === action.node);
    if (!node) {
      advance(run, { kind: 'blocked', note: `诊断说的节点 ${action.node} 已经不在登记里，请主人接手。` });
      return;
    }
    // 依据和补充说明都只是文字：记进登记前先脱敏、按长度截断。
    entry.note = redactText(reply.reason, 300);
    const reject = (code: OwnerCode, note?: string) => {
      entry.code = code;
      advance(run, { kind: 'owner', code, ...(note ? { note: redactText(note, 120) } : {}) });
    };
    switch (reply.action) {
      case 'owner':
        entry.action = 'owner';
        advance(run, { kind: 'owner', code: 'owner_requested', note: redactText(reply.ownerReason, 120) });
        return;
      case 'continue': {
        if (!canContinue(run, node.id)) { reject('recovery_budget', `${node.id} 的补做次数或预算已经用完`); return; }
        node.continues += 1;
        run.nextPrompt = { node: node.id, mode: 'continue', prompt: reply.prompt };
        if (!advance(run, { kind: 'continue' })) { reject('recovery_budget', '这一台执行现在不能开始补做'); return; }
        entry.action = 'continue';
        return;
      }
      case 'retry': {
        // 有没被接受的改动时不许从头重做：那等于把已经写好的代码丢掉。确认不了也算不许。
        const changes = fresh;
        if (changes === undefined || changes === null) {
          reject('retry_unverified_changes', '没能确认上一轮副本里还有没有没被接受的改动'); return;
        }
        entry.changes = changes;
        if (changes > 0) { reject('retry_refused_changes', `上一轮有 ${changes} 个文件还没被接受`); return; }
        if (!canRetry(run, node.id)) { reject('recovery_budget', `${node.id} 的重试次数或预算已经用完`); return; }
        node.retries += 1;
        run.nextPrompt = { node: node.id, mode: 'retry', prompt: reply.prompt || '按原任务目标重试，保留原成果证据。' };
        if (!advance(run, { kind: 'retry' })) { reject('recovery_budget', '这一台执行现在不能重试'); return; }
        entry.action = 'retry';
        return;
      }
      case 'verify':
        if (!advance(run, { kind: 'verify' })) { reject('diagnosis_invalid', '状态机不接受转验收'); return; }
        entry.action = 'verify';
        return;
      case 'split': {
        // 只存候选图，不执行（执行留给 TASK-011）；节点数还要按这台执行剩下的节点预算复查一遍。
        const remaining = run.policy.nodes - run.nodeCount;
        if (reply.nodes.length > remaining) {
          reject('recovery_budget', `候选图 ${reply.nodes.length} 个节点，这台执行只剩 ${remaining} 个节点的预算`);
          return;
        }
        entry.action = 'split';
        run.split = {
          at: new Date().toISOString(), source: redactText(reply.reason, 200),
          nodes: reply.nodes.map(item => ({ ...item, deps: [...item.deps] })),
        };
        if (run.flow) {
          if (!activateFlowSplit(run, node.id, reply.nodes)) reject('recovery_budget', '细拆深度、节点编号或剩余预算不满足约束');
          return;
        }
        advance(run, { kind: 'owner', code: 'split_pending' });
        return;
      }
      default:
        reject('diagnosis_invalid');
    }
  });
}
