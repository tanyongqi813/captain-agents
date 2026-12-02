import { createHash } from 'node:crypto';
import { lstat, mkdir, readFile, realpath, chmod, unlink } from 'node:fs/promises';
import { dirname, join, posix } from 'node:path';
import type { AutopilotRun, AutopilotAction } from './autopilot.ts';
import { aiAttempts, advance, autopilotDir, dispatchBudget, newToken, readAutopilot, updateAutopilot } from './autopilot.ts';
import type { DispatchCapsule } from './task-plan.ts';
import { capsuleFingerprint, contractMetadata, loadHandoffFiles } from './task-plan.ts';
import type { LeadDecision } from './lead-runtime.ts';
import { currentLeadCapsule } from './lead-runtime.ts';
import type { LeadCapsuleInput, LeadChildTaskProposal, LeadCapsuleCompilation, OfflinePublication } from './lead-capsule.ts';
import { buildLeadReviewPacket, parseLeadReview } from './lead-review.ts';
import { claimSplitChild, readSplitProjectClaim, completeSplitChild, correctSplitChild } from './planning-transaction.ts';
import { readJob, listJobs, leftBy, reconcile } from './job.ts';
import type { Job } from './job.ts';
import { jobDir } from './paths.ts';
import { selection } from './workers.ts';
import { readSettings } from './settings.ts';
import { checkChoice } from './policy.ts';
import { stillRunning, samePath } from './platform.ts';
import { findProject, worktreePath } from './project.ts';
import { addWorktree, diff, git } from './worktree.ts';
import { hasCode, withLock, writeAtomic } from './fsx.ts';
import { assertAutopilotWorktree, captureAutopilotPatch, readAutopilotPatch, saveAutopilotPatch, patchHash } from './autopilot-worktree.ts';
import { verifyCommands } from './verify.ts';
import { prepareSplitExecutionJoin } from './split-join.ts';
import { cursorTrialLostNote } from './autopilot-engine-evidence.ts';

export type SplitOperation = { token: string; at: string; seed: string; worktree:string; branch:string; stage: 'reserved'|'preparing'|'prepared'|'starting'|'started'|'done'; job?: string; usage?: {read:number;cached:number;out:number} };
export type SplitChild = { taskId:string; node:string; dependsOn:string[]; spec:string; cap:DispatchCapsule; files:string[];
  state:'pending'|'claimed'|'reviewing'|'correcting'|'merging'|'passed'|'failed';
  history?:{cap:DispatchCapsule;writer:SplitOperation;reviewer:SplitOperation;patch:string;audit:string}[]; correction?:string; resumeSeed?:string; writer?:SplitOperation; reviewer?:SplitOperation; patch?:string;
  resumes?:0|1;
  recovered?: { role: 'writer'|'reviewer'; op: SplitOperation }[];
  failure?: 'worker_failed'|'scope_violation'|'review_rejected'|'reviewer_modified'|'usage_unknown';
  audit?:string; merge?:{path:string;before:string;after:string}[] };
export type SplitExecution = { version:1; source:string; parentAttempt:string; parentSpec:string; decision:LeadDecision; writer:string; reviewer:string;
  accepted:string; calls:number; phase:'children'|'joining'; children:SplitChild[] };
export type SplitStartIntent = { run:AutopilotRun; child:SplitChild; role:'writer'|'reviewer'; token:string; prompt:string;
  target:{repo:string;base:string;worktree:string;branch:string}; who:string };
export type SplitExecutionService = {
  writeSets:Record<string,string[]>;
  publish:(run:AutopilotRun,input:Omit<LeadCapsuleInput,'files'>,owner:NonNullable<OfflinePublication['owner']>,writeSets:Record<string,string[]>)=>Promise<{proposal:LeadChildTaskProposal;compilation?:LeadCapsuleCompilation}>;
  start:(intent:SplitStartIntent)=>Promise<string[]>;
};
const bad=()=>new Error('子任务执行身份、来源、副本或证据无效；保留现场。');
const edit=(s:string,key:string,value:string)=>s.replace(new RegExp(`^- ${key}:.*$`,'m'),()=>`- ${key}: \`${value}\``);
export const splitOperations=(run:AutopilotRun)=>run.splitExecution?.children.flatMap(child=>[...(child.recovered??[]).map(item=>({child,...item})),...(child.history??[]).flatMap(h=>(['writer','reviewer'] as const).map(role=>({child,role,op:h[role]}))),...(['writer','reviewer'] as const).flatMap(role=>child[role]?[{child,role,op:child[role]!}]:[])])??[];
const alive=(j:Job)=>stillRunning(j.pid,j.pidSince,leftBy(j))||stillRunning(j.workerPid,j.workerSince,leftBy(j))||stillRunning(j.setupPid,j.setupSince,leftBy(j));
const terminal=(j:Job)=>['done','failed','stopped'].includes(j.state)&&!!j.ended&&!alive(j);
const endedProcessError=(j:Job)=>j.state==='failed'&&j.termination==='process_error'&&!j.stopRequested
  &&typeof j.exit==='number'&&Number.isInteger(j.exit)&&j.exit!==0&&!!j.ended&&Number.isInteger(j.pid)&&j.pid!>0
  &&!stillRunning(j.pid,j.pidSince,leftBy(j))&&!stillRunning(j.workerPid,j.workerSince,leftBy(j))
  &&!stillRunning(j.setupPid,j.setupSince,leftBy(j))&&!stillRunning(j.queuedBy,j.queuedSince,leftBy(j));
const opOf=(c:SplitChild)=>c.state==='claimed'?{op:c.writer,role:'writer' as const}:c.state==='reviewing'?{op:c.reviewer,role:'reviewer' as const}:null;
async function fresh(run:AutopilotRun){
  const g=run.splitExecution;if(!g||run.network||run.ro)throw bad();
  const files=await loadHandoffFiles(run.repo),parent=files.specs.find(s=>s.rel===`docs/tasks/${run.taskId}.md`);
  const source=files.capsules.find(s=>s.rel===`docs/execution/${run.taskId}/attempt-${g.parentAttempt}.md`);
  if(!parent||capsuleFingerprint(parent.text)!==g.parentSpec||!source||capsuleFingerprint(source.text)!==g.source)throw bad();
  for(const c of g.children){
    for(const h of c.history??[]){const old=files.capsules.find(x=>x.rel===h.cap.rel),record=files.reviews.find(x=>x.rel===`docs/reviews/${c.taskId}/attempt-${h.cap.attempt}.md`);
      if(!old||old.text!==edit(h.cap.text,'dispatch_state','CLOSED')||!record||capsuleFingerprint(record.text)!==h.audit)throw bad();}
    const spec=files.specs.find(s=>s.rel===`docs/tasks/${c.taskId}.md`),cap=files.capsules.find(s=>s.rel===c.cap.rel);if(!spec||!cap)throw bad();
    const options=c.state==='pending'?['DRAFT','IN_PROGRESS']:c.state==='merging'?['IN_PROGRESS','PASSED']:c.state==='passed'?['PASSED']:c.state==='failed'?['IN_PROGRESS']:['IN_PROGRESS'];
    const state=contractMetadata(spec.text).status;
    if(!options.includes(state)||spec.text!==edit(c.spec,'status',state))throw bad();
    const dispatch=state==='DRAFT'?'READY':['PASSED','CHANGES_REQUESTED'].includes(state)?'CLOSED':'CLAIMED';
    if(cap.text!==edit(c.cap.text,'dispatch_state',dispatch))throw bad();
  }
  return files;
}
export async function beginSplitExecution(run:AutopilotRun,action:AutopilotAction,report:string,jobs:string[],service:SplitExecutionService){
  const origin=currentLeadCapsule(run.flow!.lead!),parsed=parseLeadReview(report,{candidate:run.flow!.candidate!.hash,capsule:origin.fingerprint});
  if(!parsed.ok||parsed.reply.action!=='split'||!service||typeof service.publish!=='function'||typeof service.start!=='function')throw bad();
  const n=parsed.reply.proposal.nodes.length;
  if(run.policy.attempts-aiAttempts(run)<2*n+1||run.nodeCount+n>run.policy.nodes||dispatchBudget(run)){
    await updateAutopilot(run.id,r=>{advance(r,{kind:'budget',limit:run.nodeCount+n>run.policy.nodes?'nodes':'attempts'});});return 'ended' as const;
  }
  const writeSets=structuredClone(service.writeSets),nodeIds=parsed.reply.proposal.nodes.map(n=>n.id);
  const sourceBody=/## 修改白名单\n([\s\S]*?)(?=\n## |$)/.exec(origin.text)?.[1]??'',sourceFiles=[...sourceBody.matchAll(/^- `([^`]+)`[ \t]*$/gm)].map(m=>m[1]);
  const max=Number(/max_modified_files:[ \t]*`(\d+)`/.exec(sourceBody)?.[1]),used:string[]=[];
  if(!writeSets||typeof writeSets!=='object'||Object.keys(writeSets).length!==n||Object.keys(writeSets).some(k=>!nodeIds.includes(k))||!Number.isInteger(max)||max<1)throw bad();
  for(const node of nodeIds){const files=writeSets[node];if(!Array.isArray(files)||!files.length||files.length>max)throw bad();
    for(const path of files){if(typeof path!=='string'||!sourceFiles.includes(path)||path.endsWith('/')||posix.normalize(path)!==path||/[\\*?:]|(?:^|\/)\.\.(?:\/|$)/.test(path)||path.startsWith('/'))throw bad();
      const key=path.normalize('NFC').toLowerCase();if(used.some(x=>x===key||x.startsWith(key+'/')||key.startsWith(x+'/')))throw bad();used.push(key);}}
  const settings=await readSettings();if(run.network||settings.networkAllowed||settings.archivedProjects.includes(run.project))throw bad();
  checkChoice(settings.workers,selection(run.who[0]));checkChoice(settings.workers,selection(run.flow!.reviewer));
  if(await captureAutopilotPatch(run,'writer')!==run.flow!.candidate!.hash)throw bad();
  const input={taskId:run.taskId,currentAttempt:origin.attempt,candidate:run.flow!.candidate!.hash,replyText:report,findingIds:[`F-${String(run.flow!.reviews.length).padStart(2,'0')}`]};
  const result=await service.publish(structuredClone(run),input,{run:run.id,token:action.token,node:action.node,attempt:action.attempt,origin:origin.fingerprint},writeSets);
  if(!result.compilation||result.compilation.action!=='split'||result.proposal.parent.taskId!==run.taskId||result.proposal.children.length!==n)throw bad();
  const occupied:string[]=[];
  const allowed=[...(/## 修改白名单\n([\s\S]*?)(?=\n## |$)/.exec(origin.text)?.[1]??'').matchAll(/^- `([^`]+)`[ \t]*$/gm)].map(m=>m[1]);
  const children:SplitChild[]=result.proposal.children.map(c=>{
    const files=writeSets[c.node];
    if(!files?.length||files.some(f=>!allowed.includes(f)||/[\\*?:]|(?:^|\/)\.\.(?:\/|$)/.test(f)||f.startsWith('/')))throw bad();
    for(const path of files){const key=path.normalize('NFC').toLowerCase();if(occupied.some(x=>x===key||x.startsWith(key+'/')||key.startsWith(x+'/')))throw bad();occupied.push(key);}
    return{taskId:c.taskId,node:c.node,dependsOn:[...c.dependsOn],spec:c.spec.text,cap:{taskId:c.taskId,attempt:c.capsule.attempt,rel:c.capsule.rel,text:c.capsule.text,fingerprint:c.capsule.fingerprint,anchors:origin.anchors},files:[...files],state:'pending'};
  });
  const decision:LeadDecision={token:action.token,node:action.node,at:new Date().toISOString(),jobs:[...jobs],reply:parsed.reply,compilation:result.compilation};
  await updateAutopilot(run.id,r=>{
    if(r.action?.token!==action.token||r.splitExecution)throw bad();
    r.splitExecution={version:1,source:result.proposal.parent.capsule,parentAttempt:origin.attempt,parentSpec:capsuleFingerprint(result.proposal.parentSpec.text),decision,
      writer:r.who[0],reviewer:r.flow!.reviewer,accepted:r.flow!.candidate!.hash,calls:0,phase:'children',children};
  });
  return 'acted' as const;
}
export async function splitTarget(run:AutopilotRun,child:SplitChild,role:'writer'|'reviewer'){
  const project=await findProject(run.project);if(!samePath(await realpath(project.repo),await realpath(run.repo)))throw bad();
  const id=`${run.id}-${child.taskId}-${child.cap.attempt}-${role}`,worktree=await worktreePath(project,id),branch=`xa/${id}`;
  return{project,repo:run.repo,base:run.base,worktree,branch};
}
async function assertTarget(run:AutopilotRun,c:SplitChild,role:'writer'|'reviewer'){
  const target=await splitTarget(run,c,role),s=await lstat(target.worktree);if(!s.isDirectory()||s.isSymbolicLink()||!samePath(await realpath(target.worktree),target.worktree))throw bad();
  if((await git(target.worktree,['rev-parse','HEAD'])).trim()!==run.base||(await git(target.worktree,['symbolic-ref','--short','HEAD'])).trim()!==target.branch)throw bad();
  const entries=(await git(run.repo,['worktree','list','--porcelain','-z'])).split('\0');if(!entries.some(x=>x.startsWith('worktree ')&&samePath(x.slice(9),target.worktree)))throw bad();return target;
}
const copyNote='子任务恢复副本无法核对，保留现场，未重新启动。';
const copyMiss=(e:unknown)=>e instanceof Error&&(e.message===bad().message||hasCode(e,'ENOENT')||e.message.startsWith('Git 操作失败'));
async function recoveryTarget(run:AutopilotRun,c:SplitChild,role:'writer'|'reviewer'){
  try{return await assertTarget(run,c,role);}catch(e){if(copyMiss(e))return null;throw e;}
}
export async function assertSplitWorktree(run:AutopilotRun,token:string,role:'writer'|'reviewer',who:string[],ro:boolean,project:string,base:string,network:boolean){
  const row=splitOperations(run).find(x=>x.op.token===token);if(!row||row.role!==role||row.op.stage!=='starting'||run.splitExecution!.phase!=='children'
    ||run.project!==project||run.base!==base||network||run.network||who.length!==1||who[0]!==run.splitExecution![role]||ro!==(role==='reviewer'))throw bad();
  await fresh(run);await readSplitProjectClaim(run.id);const target=await assertTarget(run,row.child,role);if(!samePath(target.worktree,row.op.worktree)||target.branch!==row.op.branch)throw bad();return target;
}
async function prepare(run:AutopilotRun,c:SplitChild,role:'writer'|'reviewer',op:SplitOperation){
  const target=await splitTarget(run,c,role),patch=await readAutopilotPatch(run,op.seed);
  if(!samePath(target.worktree,op.worktree)||target.branch!==op.branch)throw bad();
  try{await lstat(target.worktree);}catch(e){if(!hasCode(e,'ENOENT'))throw e;await addWorktree(target);if(patch)await git(target.worktree,['apply','--',join(autopilotDir(run.id),'snapshots',op.seed+'.patch')]);}
  await assertTarget(run,c,role);if(patchHash(await diff(target))!==op.seed)throw bad();
  if((await listJobs(true)).some(j=>['queued','running'].includes(j.state)&&samePath(j.worktree,target.worktree)))throw bad();
  await updateAutopilot(run.id,r=>{r.splitExecution!.children.find(x=>x.taskId===c.taskId)![role]!.stage='preparing';});
  const started=Date.now(),remaining=run.policy.minutes-run.elapsedSeconds/60;
  if(remaining<=0)throw bad();
  const setup=await verifyCommands(target.project.setup,target.worktree,join(autopilotDir(run.id),`${c.taskId}-${role}-setup.log`),Math.min(remaining,target.project.verifyTimeoutMinutes??20));
  await updateAutopilot(run.id,r=>{r.elapsedSeconds+=(Date.now()-started)/1000;});
  if(!setup.ok||patchHash(await diff(target))!==op.seed)throw bad();
  await updateAutopilot(run.id,r=>{r.splitExecution!.children.find(x=>x.taskId===c.taskId)![role]!.stage='prepared';});
}
async function owned(run:AutopilotRun,c:SplitChild,role:'writer'|'reviewer',op:SplitOperation,id:string){
  const j=await readJob(id),who=selection(run.splitExecution![role]);
  if(j.id!==id||j.autopilot?.run!==run.id||j.autopilot.token!==op.token||j.autopilotRole!==role||j.plan?.taskId!==c.taskId||j.plan.spec!==`docs/tasks/${c.taskId}.md`
    ||j.project!==run.project||!samePath(j.repo,run.repo)||!samePath(j.worktree,op.worktree)||j.branch!==op.branch||j.base!==run.base||j.network
    ||j.mode!==(role==='writer'?'workspace-write':'read-only')||j.who!==who.who||j.effort!==who.effort||!!j.fast!==!!who.fast)throw bad();return j;
}
async function found(run:AutopilotRun,c:SplitChild,role:'writer'|'reviewer',op:SplitOperation){
  const matches=(await listJobs()).filter(j=>j.autopilot?.run===run.id&&j.autopilot.token===op.token);
  if(matches.length>1)throw bad();return matches[0]?reconcile(await owned(run,c,role,op,matches[0].id)):null;
}
async function report(j:Job){const path=join(jobDir(j.id),'report.md'),s=await lstat(path);if(!s.isFile()||s.isSymbolicLink()||s.size>131072)throw bad();return readFile(path,'utf8');}
async function names(target:{worktree:string;base:string}){return [...new Set([...(await git(target.worktree,['diff','--no-renames','--name-only','-z',target.base,'--'])).split('\0'),...(await git(target.worktree,['ls-files','--others','--exclude-standard','-z'])).split('\0')].filter(Boolean))];}
async function file(worktree:string,path:string){
  if(!path||path.startsWith('/')||/[\\]|(?:^|\/)\.\.(?:\/|$)/.test(path))throw bad();
  let at=worktree;for(const part of path.split('/')){at=join(at,part);const s=await lstat(at).catch(e=>{if(hasCode(e,'ENOENT'))return null;throw e;});if(!s)return{hash:'missing',bytes:null,mode:0};if(s.isSymbolicLink())throw bad();}
  const s=await lstat(at);if(!s.isFile()||s.nlink>1||s.size>16*1024*1024)throw bad();const bytes=await readFile(at),mode=s.mode&0o777;
  return{hash:createHash('sha256').update(String(mode)).update(bytes).digest('hex'),bytes,mode};
}
async function isolation(run:AutopilotRun,c:SplitChild){
  const parent=await assertAutopilotWorktree(run,'writer'),target=await assertTarget(run,c,'writer');
  if(await captureAutopilotPatch(run,'writer')!==run.splitExecution!.accepted)throw bad();
  for(const path of new Set([...(await names(parent)),...(await names(target))]))if(!c.files.includes(path)&&(await file(parent.worktree,path)).hash!==(await file(target.worktree,path)).hash) return false;
  return true;
}
async function merge(run:AutopilotRun,c:SplitChild){
  const parent=await assertAutopilotWorktree(run,'writer'),target=await assertTarget(run,c,'writer');
  if(patchHash(await diff(target))!==c.patch)throw bad();
  if(!c.merge){
    if(!await isolation(run,c))throw bad();
    const plan=await Promise.all(c.files.map(async path=>({path,before:(await file(parent.worktree,path)).hash,after:(await file(target.worktree,path)).hash})));
    await updateAutopilot(run.id,r=>{r.splitExecution!.children.find(x=>x.taskId===c.taskId)!.merge=plan;});c={...c,merge:plan};
  }
  for(const p of c.merge!){
    const current=await file(parent.worktree,p.path),after=await file(target.worktree,p.path);
    if(after.hash!==p.after||![p.before,p.after].includes(current.hash))throw bad();if(current.hash===p.after)continue;
    const path=join(parent.worktree,p.path);if(after.bytes===null)await unlink(path);else{await mkdir(dirname(path),{recursive:true});await writeAtomic(path,after.bytes);await chmod(path,after.mode);}
  }
  if(await captureAutopilotPatch(run,'writer')!==c.patch)throw bad();
}
async function halt(run:AutopilotRun,note:string,c?:SplitChild,failure?:SplitChild['failure']){
  if(c&&failure){
    await updateAutopilot(run.id,r=>{r.splitExecution!.children.find(x=>x.taskId===c.taskId)!.failure=failure;});
    await completeSplitChild(run.id,c.taskId,false).catch(()=>undefined);
  }
  await updateAutopilot(run.id,r=>{advance(r,{kind:'owner',code:'owner_requested',note});});return 'ended' as const;
}
export async function stopSplitExecutionJobs(run:AutopilotRun,stop:(id:string)=>Promise<void>){
  for(const {child,role,op} of splitOperations(run)){
    const ids=new Set([...(op.job?[op.job]:[]),...(await listJobs(true).catch(()=>[])).filter(j=>j.autopilot?.run===run.id&&j.autopilot.token===op.token).map(j=>j.id)]);
    for(const id of ids){const j=await owned(run,child,role,op,id).catch(()=>null);if(j&&['queued','running'].includes(j.state))await stop(j.id).catch(()=>undefined);}
  }
}
export async function splitJobsTerminal(run:AutopilotRun){
  for(const {child,role,op} of splitOperations(run)){
    const j=await found(run,child,role,op).catch(()=>undefined);
    if(j===undefined||!j&&!['reserved','prepared'].includes(op.stage)||j&&!terminal(j))return false;
  }
  for(const id of new Set([...run.attempts.flatMap(a=>a.jobs??[]),...(run.flow?.reviews.flatMap(r=>r.jobs??[])??[])])){
    const j=await readJob(id).catch(()=>null);if(!j||j.autopilot?.run!==run.id||j.project!==run.project||!samePath(j.repo,run.repo)||!terminal(j))return false;
  }
  return true;
}
export async function stepSplitExecution(run:AutopilotRun,service:SplitExecutionService):Promise<'acted'|'waiting'|'ended'>{
  if(!service||typeof service.start!=='function')return halt(run,'子任务执行服务未配置，未启动任务。');
  if(run.splitExecution?.children.some(c=>c.state==='correcting')){
    const child=run.splitExecution.children.find(c=>c.state==='correcting')!,result=await correctSplitChild(run.id,child.taskId);
    await updateAutopilot(run.id,r=>{const c=r.splitExecution!.children.find(x=>x.taskId===child.taskId)!;if(c.state!=='correcting'||c.history?.length)throw bad();
      c.history=[{cap:c.cap,writer:c.writer!,reviewer:c.reviewer!,patch:c.patch!,audit:result.audit}];c.cap=result.cap;c.spec=result.spec;c.state='claimed';c.resumeSeed=c.patch;
      delete c.writer;delete c.reviewer;delete c.patch;delete c.merge;delete c.audit;delete c.failure;delete c.correction;
    });return 'acted';
  }
  await fresh(run);await readSplitProjectClaim(run.id);
  const g=run.splitExecution!;
  if(g.children.every(c=>c.state==='passed')){await prepareSplitExecutionJoin(run.id);return 'acted';}
  let child=g.children.find(c=>!['pending','passed'].includes(c.state));
  if(!child){
    child=g.children.find(c=>c.state==='pending'&&c.dependsOn.every(id=>g.children.some(x=>x.taskId===id&&x.state==='passed')));
    if(!child)return halt(run,'子任务依赖或失败边界未满足，未领取其他任务。');
    const cap=await claimSplitChild(run.id,child.taskId);
    await updateAutopilot(run.id,r=>{const c=r.splitExecution!.children.find(x=>x.taskId===child!.taskId)!;c.cap=cap;c.state='claimed';});return 'acted';
  }
  if(child.state==='failed')return halt(run,'子任务未通过，未覆盖兄弟状态或继续派发。');
  if(child.state==='merging'){
    await merge(run,child);const audit=await completeSplitChild(run.id,child.taskId,true);
    await updateAutopilot(run.id,r=>{const c=r.splitExecution!.children.find(x=>x.taskId===child!.taskId)!;c.state='passed';c.audit=audit;r.splitExecution!.accepted=c.patch!;});return 'acted';
  }
  const row=opOf(child)!;let op=row.op;
  if(!op){
    if(dispatchBudget(run)||aiAttempts(run)>=run.policy.attempts)return halt(run,'集团共享预算已到线，未开启下一次调用。');
    const target=await splitTarget(run,child,row.role);
    await updateAutopilot(run.id,r=>{if(dispatchBudget(r)||aiAttempts(r)>=r.policy.attempts)throw bad();const c=r.splitExecution!.children.find(x=>x.taskId===child!.taskId)!;
      c[row.role]={token:newToken(),at:new Date().toISOString(),seed:row.role==='writer'?(c.resumeSeed??r.splitExecution!.accepted):c.patch!,worktree:target.worktree,branch:target.branch,stage:'reserved'};r.splitExecution!.calls++;});return 'acted';
  }
  if(op.stage==='preparing')return halt(run,'上一轮准备副本中断，保留副本且不重复运行准备命令。');
  if(op.stage==='reserved'){await prepare(run,child,row.role,op);return 'acted';}
  let job=op.job?await owned(run,child,row.role,op,op.job):await found(run,child,row.role,op);
  if(!job){
    if(op.stage!=='prepared')return halt(run,'子任务启动事实不明，未重派或退还预算。');
    const recovering=!!child.recovered?.some(entry=>entry.role===row.role&&entry.op.worktree===op.worktree);
    const target=recovering?await recoveryTarget(run,child,row.role):await assertTarget(run,child,row.role);
    if(!target)return halt(run,copyNote);
    let prompt=child.cap.text;
    if(row.role==='reviewer')prompt=buildLeadReviewPacket({event:'completed',capsule:child.cap,candidate:child.patch!,report:await report(await readJob(child.writer!.job!)),
      diffSummary:await git((await splitTarget(run,child,'writer')).worktree,['diff','--stat',run.base]),activity:null,verification:null,
      budget:{minutesLeft:Math.max(0,run.policy.minutes-run.elapsedSeconds/60),attemptsLeft:Math.max(0,run.policy.attempts-aiAttempts(run)),nodesLeft:0,usageTokensLeft:null}}).text;
    const baselineChanged = await withLock(join(run.repo,'docs'),async()=>{
      await fresh(await readAutopilot(run.id));await readSplitProjectClaim(run.id);
      const existing=await found(run,child!,row.role,op!);if(existing){job=existing;return;}
      const settings=await readSettings();if(settings.networkAllowed||settings.archivedProjects.includes(run.project))throw bad();
      checkChoice(settings.workers,selection(g.writer));checkChoice(settings.workers,selection(g.reviewer));
      const recovered = child!.recovered?.some(entry => entry.role === row.role
        && entry.op.worktree === op!.worktree);
      if(recovered){
        const scene=await recoveryTarget(run,child!,row.role);
        if(!scene)return 'unverifiable' as const;
        if(patchHash(await diff(scene))!==op!.seed)return true;
      }
      await updateAutopilot(run.id,r=>{if(dispatchBudget(r)||r.splitExecution!.phase!=='children')throw bad();r.splitExecution!.children.find(x=>x.taskId===child!.taskId)![row.role]!.stage='starting';});
      const jobs=await service.start({run:await readAutopilot(run.id),child:structuredClone(child!),role:row.role,token:op!.token,prompt,target,who:g[row.role]});
      if(jobs.length!==1)throw bad();job=await owned(run,child!,row.role,op!,jobs[0]);
    });
    if(baselineChanged==='unverifiable')return halt(run,copyNote);
    if (baselineChanged) return halt(run,'子任务恢复副本内容已变化，保留现场，未重新启动。');
  }
  if(!job)throw bad();
  const jobId=job.id;
  if(!op.job){await updateAutopilot(run.id,r=>{const o=r.splitExecution!.children.find(x=>x.taskId===child!.taskId)![row.role]!;o.job=jobId;o.stage='started';});}
  job=await reconcile(job,{cursorTrialOnly:true});
  const cold=cursorTrialLostNote(job);
  if(cold)return halt(run,cold);
  if(!terminal(job))return 'waiting';
  const processError=endedProcessError(job);
  if(!job.usage||![job.usage.read,job.usage.cached,job.usage.out].every(x=>Number.isFinite(x)&&x>=0))return halt(run,'子任务缺少结构化用量，未继续消耗共享预算。',child,'usage_unknown');
  const settled = await updateAutopilot(run.id,r=>{const o=r.splitExecution!.children.find(x=>x.taskId===child!.taskId)![row.role]!;if(!o.usage){o.usage=job!.usage!;r.usage??={read:0,cached:0,out:0};r.usage.read+=o.usage.read;r.usage.cached+=o.usage.cached;r.usage.out+=o.usage.out;}o.stage='done';});
  if(processError&&!child.resumes&&!dispatchBudget(settled)&&aiAttempts(settled)<settled.policy.attempts){
    const scene=await recoveryTarget(run,child,row.role);
    if(!scene)return halt(settled,copyNote);
    if (patchHash(await diff(scene)) !== op.seed)
      return halt(settled,'子任务故障后副本内容已变化，保留现场，未重新启动。',child,'worker_failed');
    await updateAutopilot(run.id,r=>{if(dispatchBudget(r)||aiAttempts(r)>=r.policy.attempts)throw bad();const c=r.splitExecution!.children.find(x=>x.taskId===child!.taskId)!;
      if(c.resumes||c[row.role]?.token!==op.token)throw bad();
      const previous=c[row.role]!;
      c.recovered=[{role:row.role,op:structuredClone(previous)}];
      c.resumes=1;c[row.role]={token:newToken(),at:new Date().toISOString(),seed:op.seed,worktree:op.worktree,branch:op.branch,stage:'prepared'};r.splitExecution!.calls++;});
    return 'acted';
  }
  if(processError)return halt(run,'子任务纯运行故障恢复次数或共享预算已到上限，未再次启动。',child,'worker_failed');
  if(job.state!=='done'||job.exit!==0)return halt(run,'子任务执行未成功，原证据与兄弟已接受成果保持。',child,'worker_failed');
  if(row.role==='writer'){
    const hash=await saveAutopilotPatch(run,await diff(await assertTarget(run,child,'writer')));
    await updateAutopilot(run.id,r=>{r.splitExecution!.children.find(x=>x.taskId===child!.taskId)!.patch=hash;});
    if(!await isolation(run,child))return halt(run,'子任务修改超出自己的精确写集，未覆盖兄弟成果。',child,'scope_violation');
    await updateAutopilot(run.id,r=>{r.splitExecution!.children.find(x=>x.taskId===child!.taskId)!.state='reviewing';});return 'acted';
  }
  if(patchHash(await diff(await assertTarget(run,child,'reviewer')))!==child.patch)return halt(run,'只读审查副本变化，未接受子任务。',child,'reviewer_modified');
  const parsed=parseLeadReview(await report(job),{candidate:child.patch!,capsule:child.cap.fingerprint});
  if(parsed.ok&&parsed.reply.action==='correct'){
    const current=await readAutopilot(run.id),c=current.splitExecution!.children.find(x=>x.taskId===child!.taskId)!,pending=current.splitExecution!.children.filter(x=>x.taskId!==c.taskId&&x.state!=='passed').length;
    if(c.history?.length||dispatchBudget(current)||current.policy.attempts-aiAttempts(current)<2+2*pending+1)return halt(current,'子任务返工次数或共享预算不足，未生成第三轮或重置预算。',c,'review_rejected');
    const fingerprint=capsuleFingerprint(await report(job));
    await updateAutopilot(run.id,r=>{const c=r.splitExecution!.children.find(x=>x.taskId===child!.taskId)!;c.state='correcting';c.correction=fingerprint;});return 'acted';
  }
  if(!parsed.ok||parsed.reply.action!=='accept')return halt(run,'子任务独立复审未通过，未改兄弟attempt。',child,'review_rejected');
  await updateAutopilot(run.id,r=>{r.splitExecution!.children.find(x=>x.taskId===child!.taskId)!.state='merging';});return 'acted';
}

// 供同owner终态事务复核：不能用平台的“passed”布尔值代替真实注册任务和独立accept。
export async function validateSplitChildTerminal(run:AutopilotRun,c:SplitChild,passed:boolean){
  if(!run.splitExecution||run.splitExecution.phase!=='children'||!c.writer?.job)throw bad();
  const jobs:Job[]=[];
  for(const role of ['writer','reviewer'] as const){const op=c[role];if(!op)continue;if(!op.job)throw bad();const j=await owned(run,c,role,op,op.job);if(!terminal(j))throw bad();jobs.push(j);}
  if(passed){
    if(c.state!=='merging'||!c.patch||!c.merge||!c.reviewer?.job||c.failure||jobs.length!==2||jobs.some(j=>j.state!=='done'||j.exit!==0))throw bad();
    for(const role of ['writer','reviewer'] as const){const op=c[role]!,j=jobs[role==='writer'?0:1];if(!op.usage||JSON.stringify(j.usage)!==JSON.stringify(op.usage)||patchHash(await diff(await assertTarget(run,c,role)))!==c.patch)throw bad();}
    if(await captureAutopilotPatch(run,'writer')!==c.patch)throw bad();
    const parsed=parseLeadReview(await report(jobs[1]),{candidate:c.patch,capsule:c.cap.fingerprint});if(!parsed.ok||parsed.reply.action!=='accept')throw bad();
  }else if(!c.failure)throw bad();
  return jobs;
}


export async function validateSplitCorrection(run:AutopilotRun,c:SplitChild){
  if(c.state!=='correcting'||c.history?.length||!c.correction||!c.patch||!c.writer?.job||!c.reviewer?.job||c.writer.stage!=='done'||c.reviewer.stage!=='done')throw bad();
  const writer=await owned(run,c,'writer',c.writer,c.writer.job),reviewer=await owned(run,c,'reviewer',c.reviewer,c.reviewer.job);
  for(const [j,op,role] of [[writer,c.writer,'writer'],[reviewer,c.reviewer,'reviewer']] as const){
    if(!terminal(j)||j.state!=='done'||j.exit!==0||!op.usage||JSON.stringify(op.usage)!==JSON.stringify(j.usage)||patchHash(await diff(await assertTarget(run,c,role)))!==c.patch)throw bad();
  }
  if(!await isolation(run,c))throw bad();
  const text=await report(reviewer);if(capsuleFingerprint(text)!==c.correction)throw bad();
  const parsed=parseLeadReview(text,{candidate:c.patch,capsule:c.cap.fingerprint});if(!parsed.ok||parsed.reply.action!=='correct')throw bad();return{writer,reviewer,text};
}
