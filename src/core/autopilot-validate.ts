import { isAbsolute } from 'node:path';
import { checkSplitGraph } from './autopilot-diagnosis.ts';
import type { SplitNode } from './autopilot-diagnosis.ts';
import type { SplitExecution } from './split-execution.ts';
import {
  AUTOPILOT_STATES, MAX_CONTINUES_PER_NODE, MAX_DEPTH, MAX_RETRIES_PER_NODE, PRESETS, WHO_SHAPE,
  isActiveState, isCount, isIds, isNumber, isText, isWhen,
} from './autopilot-types.ts';
import type {
  AutopilotAction, AutopilotAttempt, AutopilotFlow, AutopilotRun, AutopilotState, OfflineQueueBinding,
} from './autopilot-types.ts';
import { validateBudgetCounters, validatePolicy } from './autopilot-budget.ts';
import { validateRunState } from './autopilot-transition.ts';
import { checkedQueueClaim } from './queue-claim.ts';

type ValidationDependencies =
  Pick<typeof import('./workers.ts'), 'selection'> &
  Pick<typeof import('./task-plan.ts'), 'contractMetadata' | 'capsuleFingerprint' | 'sourceAnchors'> &
  Pick<typeof import('./lead-runtime.ts'), 'assertLeadRuntime' | 'currentLeadCapsule' | 'leadContinueMarker'>;

// 平台自己生成的编号：0918-1530-auto、0918-1530-auto-2。
const ID_SHAPE = /^\d{4}-\d{4}-auto(?:-\d+)?$/;

const isRelative = (value: unknown): value is string =>
  typeof value === 'string' && value.length > 0 && value.length <= 400 && !isAbsolute(value)
  && !value.split(/[\\/]/).some(part => part === '..');

// 旧记录、手改坏的记录、被放宽过预算的记录一律失败关闭：宁可报错让主人看，也不按半份或放宽的登记继续推进。
// 这里一个字段都不"顺手修好"：要恢复就请主人从备份恢复或删掉重来。
export function validateRun(
  value: unknown, id: string, prefix: string, dependencies: ValidationDependencies,
): AutopilotRun {
  const { selection, contractMetadata, capsuleFingerprint, sourceAnchors, currentLeadCapsule, leadContinueMarker } = dependencies;
  const assertLeadRuntime: ValidationDependencies['assertLeadRuntime'] = dependencies.assertLeadRuntime;
  const bad = (why: string): never => { throw new Error(`${prefix}：${why}。请从备份恢复或删掉后重新启动。`); };
  if (typeof id !== 'string' || !ID_SHAPE.test(id)) throw bad('目录名不是平台生成的编号');
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw bad('不是对象');
  const run = value as Record<string, unknown>;
  if (run.version !== 1) throw bad('版本不认识');
  if (run.id !== id) throw bad(`编号和目录对不上（登记里是 ${JSON.stringify(run.id)}）`);
  if (!isText(run.project, 200)) throw bad('项目名无效');
  if (!isText(run.repo, 4096) || !isAbsolute(run.repo)) throw bad('仓库路径无效');
  if (typeof run.base !== 'string' || !/^[0-9a-f]{7,64}$/.test(run.base)) throw bad('起点提交无效');
  if (typeof run.taskId !== 'string' || !/^TASK-\d{1,6}$/.test(run.taskId)) throw bad('任务编号无效');
  if (!isRelative(run.spec)) throw bad('任务说明路径无效');
  if (typeof run.state !== 'string' || !AUTOPILOT_STATES.includes(run.state as AutopilotState)) throw bad('状态不认识');
  // 选手范围：数组形状、数量、每一项的写法都要对。
  const who = run.who;
  if (!Array.isArray(who)) throw bad('选手范围不是 1–6 位');
  if (who.length < 1 || who.length > 6) throw bad('选手范围不是 1–6 位');
  for (const item of who) if (typeof item !== 'string' || !WHO_SHAPE.test(item)) throw bad('选手写法不对');
  if (run.splitExecution !== undefined && (!run.flow || (run.flow as AutopilotFlow).version !== 2)) throw bad('子任务协调缺少负责人闭环');
  if (run.writerQueue !== undefined && (!run.flow || (run.flow as AutopilotFlow).version !== 2)) throw bad('写手队列缺少负责人闭环');
  if (run.offlineQueue !== undefined) {
    const q = run.offlineQueue as OfflineQueueBinding;
    if (!q || Object.keys(q).sort().join(',') !== 'epoch,mode,request,source' || q.mode !== 'offline_fixture'
      || ![q.epoch, q.request].every(x => typeof x === 'string' && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/.test(x))
      || typeof q.source !== 'string' || !/^[0-9a-f]{64}$/.test(q.source) || run.network !== false || run.ro !== false
      || (run.flow as AutopilotFlow)?.version !== 2 || (run.flow as AutopilotFlow)?.lead?.origin.fingerprint !== q.source) throw bad('离线队列归属无效');
  }
  if (run.queue !== undefined) {
    const queue = run.queue as NonNullable<AutopilotRun['queue']>;
    const lead = (run.flow as AutopilotFlow | undefined)?.lead;
    if (!queue || Object.keys(queue).sort().join(',') !== (queue.retry ? 'claim,retry,snapshot,specFingerprint,start' : 'claim,snapshot,specFingerprint,start')
      || run.offlineQueue || run.ro !== false
      || !lead || typeof queue.start !== 'string' || !/^[a-f0-9]{64}$/.test(queue.start)
      || typeof queue.specFingerprint !== 'string' || !/^[a-f0-9]{64}$/.test(queue.specFingerprint)
      || !queue.snapshot || !/^[a-f0-9]{64}$/.test(queue.snapshot.digest)
      || queue.snapshot.transaction !== `plan:${lead.origin.taskId}:${lead.origin.attempt}:${lead.origin.fingerprint}`) throw bad('队列运行绑定无效');
    if (queue.retry && (Object.keys(queue.retry).sort().join(',') !== 'source,until' || !isText(queue.retry.source, 200)
      || !isWhen(queue.retry.until))) throw bad('队列退避记录无效');
    let claim;
    try { claim = checkedQueueClaim(queue.claim, run.repo); } catch { throw bad('队列领取记录无效'); }
    if (claim.runId !== id || claim.project !== run.project || claim.taskId !== run.taskId || claim.base !== run.base
      || claim.attempt !== lead.origin.attempt || claim.capsuleFingerprint !== lead.origin.fingerprint) throw bad('队列运行和项目领取不符');
  }
  if (typeof run.network !== 'boolean') throw bad('联网快照不是真假值');
  if (typeof run.ro !== 'boolean') throw bad('只读快照不是真假值');
  const preset = validatePolicy(run, bad);
  // 时间。
  if (!isWhen(run.created)) throw bad('创建时间无效');
  if (!isWhen(run.updated)) throw bad('更新时间无效');
  if (run.ended !== undefined && !isWhen(run.ended)) throw bad('结束时间无效');
  if (isWhen(run.created) && isWhen(run.updated) && Date.parse(run.updated) < Date.parse(run.created)) throw bad('更新时间早于创建时间');
  validateBudgetCounters(run, bad);
  // 推进器进程号：有就得是整数（0 或负数算"没有合法进程号"，交给恢复流程处理，不当成坏记录）。
  // 出生时间只在 Windows 上才有（macOS 那边 processSince 一律 undefined），所以它单独出现才算坏。
  if (run.pid !== undefined && (typeof run.pid !== 'number' || !Number.isInteger(run.pid))) throw bad('推进器进程号无效');
  if (run.engineLease !== undefined) {
    const lease = run.engineLease as NonNullable<AutopilotRun['engineLease']>;
    if (!lease || Object.keys(lease).length !== 3 || typeof lease.token !== 'string' || !/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/.test(lease.token)
      || !Number.isFinite(lease.at) || lease.at < 0 || !Number.isFinite(lease.until) || lease.until - lease.at !== 30_000) throw bad('推进器租约无效');
  }
  if (run.pidSince !== undefined) {
    if (run.pid === undefined) throw bad('有推进器启动时间却没有进程号');
    if (!isNumber(run.pidSince)) throw bad('推进器启动时间无效');
  }
  // 待确认的动作。
  if (run.action !== undefined) {
    const action = run.action;
    if (!action || typeof action !== 'object' || Array.isArray(action)) throw bad('待确认动作无效');
    const pending = action as Record<string, unknown>;
    if (!isText(pending.token, 200)) throw bad('动作令牌无效');
    if (!isText(pending.node, 200)) throw bad('动作节点无效');
    if (!isCount(pending.attempt) || pending.attempt < 1) throw bad('动作尝试序号无效');
    if (!isWhen(pending.at)) throw bad('动作时间无效');
    if (pending.jobs !== undefined && !isIds(pending.jobs)) throw bad('动作任务号无效');
    if (pending.phase !== undefined && !['execute', 'diagnose', 'review'].includes(String(pending.phase))) throw bad('动作类型不认识');
    if (pending.phase === 'review' && !run.flow) throw bad('审查动作缺少闭环登记');
    if (pending.planning !== undefined && (!run.flow || (run.flow as AutopilotFlow).version !== 2)) throw bad('规划启动缺少负责人闭环');
    if (pending.handoff !== undefined && (!run.flow || (run.flow as AutopilotFlow).version !== 2)) throw bad('写手切换缺少负责人闭环');
    if (pending.mode !== undefined && pending.mode !== 'execute' && pending.mode !== 'continue' && pending.mode !== 'retry') throw bad('动作方式不认识');
    if (pending.retrySource !== undefined && (!isIds(pending.retrySource) || !pending.retrySource.length)) throw bad('重试来源无效');
    if (pending.mode === 'retry' && pending.retrySource === undefined) throw bad('重试缺少来源');
    if (pending.prompt !== undefined && !isText(pending.prompt, 1200)) throw bad('动作里的补充题目无效');
    if (pending.mode === 'continue' && pending.prompt === undefined) throw bad('补做的动作缺少补充题目');
    if (pending.resume !== undefined) {
      if (pending.mode !== 'continue') throw bad('只有补做的动作才记续接意图');
      if (!Array.isArray(pending.resume) || !pending.resume.length || pending.resume.length > 12) throw bad('续接意图无效');
      for (const item of pending.resume) {
        const row = item as Record<string, unknown> | null;
        if (!row || typeof row !== 'object' || Array.isArray(row)) throw bad('续接意图无效');
        if (!isText(row.job, 200) || !isCount(row.round) || row.round < 2) throw bad('续接意图无效');
      }
    }
  }
  // 节点：深度、状态、三个计数都要在范围内。
  const nodes = run.nodes;
  if (!Array.isArray(nodes)) throw bad('缺少节点记录');
  if (!nodes.length) throw bad('缺少节点记录');
  for (const item of nodes) {
    if (!item || typeof item !== 'object' || Array.isArray(item)) throw bad('节点记录不是对象');
    const node = item as Record<string, unknown>;
    if (!isText(node.id, 200)) throw bad('节点编号无效');
    if (!isCount(node.depth) || node.depth > MAX_DEPTH) throw bad(`节点深度超过 ${MAX_DEPTH}`);
    if (typeof node.state !== 'string' || !['pending', 'running', 'passed', 'failed', 'split'].includes(node.state)) throw bad('节点状态不认识');
    if (node.parent !== undefined && (!isText(node.parent, 200) || !nodes.some(n => n?.id === node.parent))) throw bad('父节点无效');
    if (node.task !== undefined) {
      try { checkSplitGraph([{ ...(node.task as SplitNode), deps: [] }]); } catch { throw bad('子节点题目无效'); }
      if ((node.task as SplitNode).id !== node.id || !Array.isArray((node.task as SplitNode).deps)
        || (node.task as SplitNode).deps.some(dep => !nodes.some(n => n?.id === dep))) throw bad('子节点依赖无效');
    }
    if (!isCount(node.attempts)) throw bad('节点尝试次数无效');
    if (!isCount(node.continues) || node.continues > MAX_CONTINUES_PER_NODE) throw bad('节点续做次数超过上限');
    if (!isCount(node.retries) || node.retries > MAX_RETRIES_PER_NODE) throw bad('节点重试次数超过上限');
  }
  // 尝试记录：令牌、序号、结局都要对。
  const attempts = run.attempts;
  if (!Array.isArray(attempts)) throw bad('缺少尝试记录');
  for (const item of attempts) {
    if (!item || typeof item !== 'object' || Array.isArray(item)) throw bad('尝试记录不是对象');
    const attempt = item as Record<string, unknown>;
    if (!isText(attempt.node, 200)) throw bad('尝试的节点编号无效');
    if (!isCount(attempt.attempt) || attempt.attempt < 1) throw bad('尝试序号无效');
    if (!isText(attempt.token, 200)) throw bad('尝试令牌无效');
    if (!isWhen(attempt.at)) throw bad('尝试时间无效');
    if (attempt.jobs !== undefined && !isIds(attempt.jobs)) throw bad('尝试的任务号无效');
    if (attempt.outcome !== undefined && (typeof attempt.outcome !== 'string' || !['done', 'failed', 'blocked'].includes(attempt.outcome))) throw bad('尝试结局不认识');
    if (attempt.note !== undefined && !isText(attempt.note, 500)) throw bad('尝试备注无效');
    if (attempt.patch !== undefined && (typeof attempt.patch !== 'string' || !/^[a-f0-9]{64}$/.test(attempt.patch))) throw bad('尝试补丁快照无效');
    if (attempt.usage !== undefined) {
      const spent = attempt.usage;
      if (!spent || typeof spent !== 'object' || Array.isArray(spent)) throw bad('尝试用量记录无效');
      const row = spent as Record<string, unknown>;
      if (!isNumber(row.read) || !isNumber(row.cached) || !isNumber(row.out)) throw bad('尝试用量记录无效');
    }
  }
  if (attempts.length !== run.attemptCount) throw bad(`尝试次数和记录对不上（${attempts.length} 条记录 / 计数 ${String(run.attemptCount)}）`);
  if (nodes.length !== run.nodeCount) throw bad(`节点数和记录对不上（${nodes.length} 条记录 / 计数 ${String(run.nodeCount)}）`);
  if (new Set(nodes.map(n => n.id)).size !== nodes.length) throw bad('节点编号重复');
  if (run.flow !== undefined) {
    const flow = run.flow as AutopilotFlow;
    const hash = (value: unknown) => typeof value === 'string' && /^[a-f0-9]{64}$/.test(value);
    if (!flow || ![1, 2].includes(flow.version) || !isText(flow.reviewer, 100) || !WHO_SHAPE.test(flow.reviewer) || !hash(flow.accepted)
      || !Array.isArray(flow.reviews) || flow.reviews.length > PRESETS.long.attempts || who.length !== 1 || run.ro) throw bad('闭环登记无效');
    try { if (selection(flow.reviewer).who === selection(String(who[0])).who) throw new Error(); } catch { throw bad('审查者必须独立选择'); }
    if (flow.candidate && (!hash(flow.candidate.hash) || !nodes.some(n => n.id === flow.candidate!.node) || !isIds(flow.candidate.jobs) || !flow.candidate.jobs.length)) throw bad('候选补丁无效');
    for (const review of flow.reviews) {
      if (!review || !isText(review.token, 200) || !isWhen(review.at) || !nodes.some(n => n.id === review.node) || !hash(review.candidate)
        || review.jobs !== undefined && !isIds(review.jobs) || review.verdict !== undefined && !['pass', 'changes', 'unclear'].includes(review.verdict)) throw bad('审查记录无效');
      if (review.splitJoin) {
        const j = review.splitJoin;
        if (flow.version !== 2 || review !== flow.reviews.at(-1) || flow.reviews.filter(r=>r.splitJoin).length !== 1 || Object.keys(j).sort().join(',') !== 'children,source,stage,text' || !hash(j.source) || typeof j.text !== 'string' || [...j.text].length > 12000
          || !['prepared','starting','started'].includes(j.stage) || !Array.isArray(j.children) || !j.children.length || j.children.length > 16
          || new Set(j.children.map(c=>c?.taskId)).size !== j.children.length || j.children.some(c=>!c || Object.keys(c).sort().join(',') !== 'attempt,capsule,review,spec,taskId'
            || !/^TASK-\d{1,30}$/.test(c.taskId) || !/^\d{2,4}$/.test(c.attempt) || ![c.spec,c.capsule,c.review].every(hash))) throw bad('独立汇合快照无效');
      }
      if (review.usage && (!isNumber(review.usage.read) || !isNumber(review.usage.cached) || !isNumber(review.usage.out))) throw bad('审查用量无效');
    }
    if (flow.version === 2) {
      const pendingAction = run.action as AutopilotAction | undefined; // 已由上面的 action 字段校验核对。
      try { assertLeadRuntime(flow.lead, { taskId: String(run.taskId), reviewer: flow.reviewer, reviews: flow.reviews.filter(r=>!r.splitJoin) }); }
      catch { throw bad('负责人身份、胶囊或决定制品不合法'); }
      const currentCapsule = currentLeadCapsule(flow.lead!);
      const group=run.splitExecution as SplitExecution|undefined;
      if(group){
        const keys=(v:unknown,allowed:string[])=>!!v&&typeof v==='object'&&!Array.isArray(v)&&Object.keys(v).every(k=>allowed.includes(k));
        if(!keys(group,['version','source','parentAttempt','parentSpec','decision','writer','reviewer','accepted','calls','phase','children'])||group.version!==1
          ||![group.source,group.parentSpec,group.accepted].every(hash)||group.parentAttempt!==currentCapsule.attempt||group.writer!==who[0]||group.reviewer!==flow.reviewer
          ||!isCount(group.calls)||group.calls>preset.attempts||!['children','joining'].includes(group.phase)||!Array.isArray(group.children)||!group.children.length||group.children.length>8
          ||group.children.length+nodes.length>preset.nodes||new Set(group.children.map(c=>c?.taskId)).size!==group.children.length)throw bad('子任务集团归属或预算无效');
        const tokens=new Set<string>();let calls=0;const paths:string[]=[];
        for(const c of group.children){
          if(!keys(c,['taskId','node','dependsOn','spec','cap','files','state','writer','reviewer','patch','failure','merge','audit','history','correction','resumeSeed','resumes','recovered'])||!/^TASK-\d{1,6}$/.test(c.taskId)||c.taskId===run.taskId
            ||!isText(c.node,40)||!Array.isArray(c.dependsOn)||new Set(c.dependsOn).size!==c.dependsOn.length||c.dependsOn.some(id=>id===c.taskId||!group.children.some(x=>x.taskId===id))
            ||typeof c.spec!=='string'||c.spec.length>524288||contractMetadata(c.spec).status!=='DRAFT'||contractMetadata(c.spec).parent_task!==run.taskId||contractMetadata(c.spec).parent_capsule!==group.source
            ||!['pending','claimed','reviewing','correcting','merging','passed','failed'].includes(c.state)||!c.cap||c.cap.taskId!==c.taskId||!['01','02'].includes(c.cap.attempt)||c.cap.rel!==`docs/execution/${c.taskId}/attempt-${c.cap.attempt}.md`||contractMetadata(c.spec).current_attempt!==c.cap.attempt||contractMetadata(c.cap.text).task_id!==c.taskId||contractMetadata(c.cap.text).attempt!==c.cap.attempt
            ||c.cap.fingerprint!==capsuleFingerprint(c.cap.text)||JSON.stringify(c.cap.anchors)!==JSON.stringify(sourceAnchors(c.cap.text))
            ||!['READY','CLAIMED'].includes(contractMetadata(c.cap.text).dispatch_state)||!Array.isArray(c.files)||!c.files.length||c.files.length>32||new Set(c.files).size!==c.files.length)throw bad('独立子Task记录无效');
          const capFiles=[...( /## 修改白名单\n([\s\S]*?)(?=\n## |$)/.exec(c.cap.text)?.[1]??'').matchAll(/^- `([^`]+)`[ \t]*$/gm)].map(m=>m[1]);
          if(JSON.stringify(capFiles)!==JSON.stringify(c.files))throw bad('子Task写集来源无效');
          for(const path of c.files){if(!isRelative(path)||/[\\*?:]/.test(path))throw bad('子Task写集无效');const key=path.normalize('NFC').toLowerCase();if(paths.some(x=>x===key||x.startsWith(key+'/')||key.startsWith(x+'/')))throw bad('子Task写集相交');paths.push(key);}
          if(c.patch!==undefined&&!hash(c.patch)||c.audit!==undefined&&!hash(c.audit)||c.failure!==undefined&&!['worker_failed','scope_violation','review_rejected','reviewer_modified','usage_unknown'].includes(c.failure))throw bad('子Task终态证据无效');
          if(c.history!==undefined&&(!Array.isArray(c.history)||c.history.length!==1)||Number(c.cap.attempt)-1!==(c.history?.length??0)||c.correction!==undefined&&(!hash(c.correction)||c.state!=='correcting')||c.resumeSeed!==undefined&&!hash(c.resumeSeed)||c.state==='correcting'&&(!c.correction||c.history?.length))throw bad('子Task返工历史或上限无效');
          if(c.resumes!==undefined&&c.resumes!==1)throw bad('子Task运行恢复次数无效');
          if(c.recovered!==undefined&&(!Array.isArray(c.recovered)||c.recovered.length!==1||c.resumes!==1||c.recovered.some(x=>!keys(x,['role','op'])||!['writer','reviewer'].includes(x.role)||x.op?.stage!=='done'||!x.op.job||!x.op.usage)))throw bad('子Task恢复历史无效');
          for(const h of c.history??[]){if(!keys(h,['cap','writer','reviewer','patch','audit'])||!hash(h.patch)||!hash(h.audit)||!h.cap||h.cap.taskId!==c.taskId||h.cap.attempt!=='01'||h.cap.rel!==`docs/execution/${c.taskId}/attempt-01.md`||h.cap.fingerprint!==capsuleFingerprint(h.cap.text)||h.writer?.stage!=='done'||h.reviewer?.stage!=='done')throw bad('子Task旧轮证据无效');}
          for(const o of [...(c.recovered??[]).map(x=>x.op),...(c.history??[]).flatMap(h=>[h.writer,h.reviewer]),c.writer,c.reviewer]){if(!o)continue;calls++;
            if(!keys(o,['token','at','seed','worktree','branch','stage','job','usage'])||!isText(o.token,100)||tokens.has(o.token)||!isWhen(o.at)||!hash(o.seed)||!isText(o.worktree,4096)||!isText(o.branch,240)||!['reserved','preparing','prepared','starting','started','done'].includes(o.stage)
              ||o.job!==undefined&&!isText(o.job,200)||o.usage!==undefined&&![o.usage.read,o.usage.cached,o.usage.out].every(isNumber))throw bad('子Task动作记录无效');tokens.add(o.token);
          }
          if(c.merge!==undefined&&(!Array.isArray(c.merge)||c.merge.length!==c.files.length||new Set(c.merge.map(x=>x.path)).size!==c.merge.length||c.merge.some(x=>!c.files.includes(x.path)||![x.before,x.after].every(h=>h==='missing'||hash(h)))))throw bad('子Task合并CAS证据无效');
          if(c.state==='passed'&&(!c.patch||!c.audit||c.writer?.stage!=='done'||c.reviewer?.stage!=='done'||!c.merge))throw bad('子Task缺少接受证据');
        }
        if(calls+group.children.reduce((n,c)=>n+(c.recovered?0:c.resumes??0),0)!==group.calls||group.children.filter(c=>!['pending','passed','failed'].includes(c.state)).length>1||group.children.some(c=>c.state!=='pending'&&c.dependsOn.some(id=>!group.children.some(x=>x.taskId===id&&x.state==='passed'))))throw bad('子Task串行或依赖预算无效');
        const d=group.decision,entry=flow.reviews.find(r=>r.token===d?.token);
        if(!entry||d.reply.action!=='split'||group.parentAttempt!==currentCapsule.attempt||flow.reviews.some(r=>tokens.has(r.token))||(run.attempts as AutopilotAttempt[]).some(a=>tokens.has(a.token)))throw bad('集团原审查归属无效');
        if(group.phase==='children'){
          if(flow.lead!.decisions.some(x=>x.token===d.token)||isActiveState(run.state as AutopilotState)&&pendingAction?.token!==d.token)throw bad('集团协调动作无效');
          try{assertLeadRuntime({...flow.lead!,decisions:[...flow.lead!.decisions,d]},{taskId:String(run.taskId),reviewer:flow.reviewer,reviews:flow.reviews.filter(r=>!r.splitJoin).map(r=>r.token===d.token?{...r,verdict:'changes',jobs:d.jobs}:r)});}catch{throw bad('集团原拆分编译证据无效');}
        }else if(!group.children.every(c=>c.state==='passed')||JSON.stringify(flow.lead!.decisions.find(x=>x.token===d.token))!==JSON.stringify(d))throw bad('集团汇合状态无效');
      }

      const queue = run.writerQueue as AutopilotRun['writerQueue'];
      if (queue !== undefined) {
        if (!queue || queue.configured !== undefined && queue.configured !== true || !Array.isArray(queue.order) || queue.order.length < 1 || queue.order.length > 6
          || queue.order.some(w => typeof w !== 'string' || !WHO_SHAPE.test(w)) || new Set(queue.order).size !== queue.order.length
          || !Number.isInteger(queue.index) || queue.index < 0 || queue.index >= queue.order.length || who.length !== 1 || who[0] !== queue.order[queue.index]
          || !Array.isArray(queue.outcomes) || queue.outcomes.length > queue.order.length || queue.outcomes.length > queue.index + 1
          || new Set(queue.outcomes.map(o => o.review)).size !== queue.outcomes.length
          || queue.outcomes.some((o, i) => !o || !isText(o.review, 100) || !isText(o.job, 200) || o.writer !== queue.order[i] || o.reason !== 'process_error')) throw bad('有序写手队列无效');
      }
      if (pendingAction?.handoff) {
        const h = pendingAction.handoff, d = flow.lead!.decisions.at(-1), previous = queue?.outcomes.at(-1);
        if (!queue || !d || d.reply.action !== 'handoff' || h.review !== d.token || h.candidate !== d.reply.binding.candidate
          || h.capsule !== currentCapsule.fingerprint || previous?.review !== h.review || previous.job !== h.previous
          || pendingAction.phase !== 'execute' || pendingAction.mode !== undefined || pendingAction.planning !== undefined
          || !['prepared', 'starting', 'started'].includes(h.stage) || h.stage === 'started' && !pendingAction.jobs?.length) throw bad('写手切换绑定无效');
      }
      if (pendingAction?.planning) {
        const p = pendingAction.planning, decision = flow.lead!.decisions.at(-1);
        if (!p || !['prepared', 'starting', 'started'].includes(p.stage) || pendingAction.mode !== 'continue'
          || pendingAction.phase !== 'execute' || !decision || decision.token !== p.review || decision.reply.action !== 'correct'
          || decision.reply.binding.candidate !== p.candidate || p.capsule !== currentCapsule.fingerprint
          || contractMetadata(currentCapsule.text).dispatch_state !== 'CLAIMED'
          || pendingAction.token === p.review || p.stage === 'started' && !pendingAction.jobs?.length) throw bad('规划启动绑定无效');
        if (p.retry !== undefined && (p.retry?.count !== 1 || !isWhen(p.retry.until)
          || Date.parse(p.retry.until) < Date.parse(pendingAction.at))) throw bad('规划退避记录无效');
        if (p.restart !== undefined) {
          const prior = (run.attempts as AutopilotAttempt[]).filter(a => a.node === pendingAction.node && a.attempt < pendingAction.attempt).at(-1);
          if (!p.restart || !isWhen(p.restart.until) || Date.parse(p.restart.until) < Date.parse(pendingAction.at)
            || prior?.jobs?.length !== 1 || prior.jobs[0] !== p.restart.job || pendingAction.resume !== undefined) throw bad('规划恢复来源无效');
        }
        if (p.sessionRefusal !== undefined) {
          const refused = p.sessionRefusal;
          const prior = (run.attempts as AutopilotAttempt[]).filter(a=>a.node===pendingAction.node && a.attempt<pendingAction.attempt).at(-1);
          if (!refused || typeof refused !== 'object' || Array.isArray(refused) || Object.keys(refused).sort().join(',') !== 'job,kind,notStarted'
            || refused.kind !== 'session_unavailable' || refused.notStarted !== true || prior?.jobs?.length !== 1
            || refused.job !== prior.jobs[0] || p.fallback !== refused.job || pendingAction.resume !== undefined
            || p.stage === 'prepared' && !!pendingAction.jobs?.length) throw bad('会话拒绝绑定无效');
        }
        if (p.fallback !== undefined) {
          const prior = (run.attempts as AutopilotAttempt[]).filter(a => a.node === pendingAction.node && a.attempt < pendingAction.attempt).at(-1);
          if (typeof p.fallback !== 'string' || prior?.jobs?.length !== 1 || prior.jobs[0] !== p.fallback
            || p.stage === 'prepared' && p.sessionRefusal === undefined || pendingAction.resume !== undefined) throw bad('规划回退来源无效');
        }
      }
      const nextPrompt = run.nextPrompt as AutopilotRun['nextPrompt'];
      const queueRetry = (run.queue as AutopilotRun['queue'])?.retry;
      if (queueRetry && (!((run.attempts as AutopilotAttempt[]).some(attempt => attempt.token === queueRetry.source
        && attempt.outcome === 'failed' && attempt.jobs?.length === 1)) || nodes[0]?.retries !== 1)) throw bad('队列退避缺少失败轮次');
      const boundedContinue = nextPrompt === undefined || nextPrompt.node === run.taskId
        && nextPrompt.mode === 'continue' && nextPrompt.prompt === leadContinueMarker(currentCapsule);
      const boundedAction = pendingAction?.mode === undefined || pendingAction.mode === 'continue'
        && pendingAction.node === run.taskId && pendingAction.prompt === leadContinueMarker(currentCapsule);
      if (nodes.length !== 1 || nodes[0].id !== run.taskId || !boundedContinue || pendingAction?.phase === 'diagnose'
        || !boundedAction || pendingAction?.mode === 'retry'
        || flow.lead!.decisions.some(d => d.token === pendingAction?.token)) throw bad('新负责人协议不能混用旧细拆或自由提示词恢复');
      if (nodes[0].state === 'passed' && !flow.lead!.decisions.some(d => d.reply.action === 'accept' && d.reply.binding.candidate === flow.accepted)
        && !(group?.phase==='joining' && flow.reviews.at(-1)?.splitJoin?.source===group.source && flow.reviews.at(-1)?.verdict==='pass' && flow.reviews.at(-1)?.candidate===flow.accepted)) throw bad('节点没有负责人接受证据');
    } else if (flow.lead !== undefined) throw bad('旧闭环不能携带新负责人协议记录');
    if (flow.verification && (typeof flow.verification.ok !== 'boolean' || !isWhen(flow.verification.at) || !isNumber(flow.verification.seconds)
      || !Array.isArray(flow.verification.steps) || flow.verification.steps.some(s => !s || typeof s.cmd !== 'string' || typeof s.ok !== 'boolean'
        || typeof s.summary !== 'string' || s.exit !== null && !Number.isInteger(s.exit)))) throw bad('闭环验收记录无效');
    if (flow.verifyStarted !== undefined && !isWhen(flow.verifyStarted)) throw bad('验收启动记录无效');
    const visiting = new Set<string>(), visited = new Set<string>();
    const walk = (id: string, depth: number) => {
      if (depth > nodes.length || visiting.has(id)) throw bad('节点依赖有环');
      if (visited.has(id)) return;
      visiting.add(id);
      for (const dep of nodes.find(n => n.id === id)!.task?.deps ?? []) walk(dep, depth + 1);
      visiting.delete(id); visited.add(id);
    };
    for (const node of nodes) {
      walk(node.id, 0);
      if (node.parent && nodes.find(n => n.id === node.parent)!.depth + 1 !== node.depth) throw bad('父节点深度不一致');
    }
  }
  validateRunState(run, nodes, bad);
  return run as AutopilotRun;
}
