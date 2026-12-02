import { listedProviders, listedWho, unlistedProviders } from './listed.ts';
import type { ListedOptions } from './listed.ts';
import { codexEndpoint } from './endpoint.ts';
import { readModelsCache, viewModels } from './models.ts';
import { readDeepseekCatalog } from './deepseek-models.ts';
import { readMoneyStatus } from './money-budget.ts';
import { deepseekBudgetForGroup } from './deepseek-settings.ts';
import { readdir } from 'node:fs/promises';
import { join } from 'node:path';
import { paths, safeName } from './paths.ts';
import { interruption, listJobs, readCursorStallRecord } from './job.ts';
import type { Job, Batch, CursorStallWarning } from './job.ts';
import { cursorStallLabel } from './execution-guard-runtime.ts';
import { alive, readOptional, hasCode } from './fsx.ts';
import { workerDisplay as workerDefaults, keptWhos, spec, allowedEfforts, supportsFast, isWho, isLeadWho, isKept, isolationOf, modelGone } from './roster.ts';
import { pendingOwnerSays, readChannel, readTeam, teamsDir } from './team.ts';
import type { ChannelMessage, Team } from './team.ts';
import { checkFor, verifyState } from './verify.ts';
import { readSelfcheck } from './selfcheck.ts';
import { stats, typicalFor, typicals } from './stats.ts';
import { profiles, tagKind } from './profiles.ts';
import { awakeSeconds } from './duration.ts';
import { boardQuota, readQuotaCache } from './quota.ts';
import { defaultLeadChoice, readSettings } from './settings.ts';
import { slimCandidates } from './slim.ts';
import { dashboard, ranges } from './dashboard.ts';
import { listChats, readMessages, pendingForLead } from './chat.ts';
import { teamTasks } from './team-tasks.ts';
import type { View, ViewJob, ViewTeam, ViewChat, ViewProject, ViewLeadChoices } from './view-types.ts';
import { readTaskPlan } from './task-plan.ts';
import type { TaskPlan } from './task-plan.ts';
import { autopilotView } from './autopilot-view.ts';

// 只读取登记处；不修正任务、不查远程额度、不触发自检。
// 已登记项目的高级配置（docs/tasks/TASK-003.md）：设置页编辑弹窗按它预填。某个字段读不出形状（旧登记、坏文件）就给缺省，不拖垮整份视图。
function projectConfig(parsed: Record<string, unknown>): ViewProject['config'] {
  const text = (value: unknown) => typeof value === 'string' ? value : undefined;
  const list = (value: unknown) => Array.isArray(value) && value.every(item => typeof item === 'string') ? value as string[] : [];
  return {
    worktreeRoot: text(parsed.worktreeRoot) ?? '.claude/worktrees',
    setup: list(parsed.setup), verify: list(parsed.verify), denyReadExtra: list(parsed.denyReadExtra),
    rules: text(parsed.rules) ?? null,
  };
}
// 设置页和启动弹窗共用：只列现在还能当自动负责人的 Codex / Claude Code，原选择即使失效也照实留下。
function projectLeadChoices(current: Awaited<ReturnType<typeof readSettings>>, listed: Awaited<ReturnType<typeof listedProviders>>): ViewLeadChoices {
  const options = keptWhos.flatMap(who => {
    const policy = current.workers[who];
    if (!isLeadWho(who) || !listedWho(listed, who) || !isKept(who) || modelGone(who) || !policy?.enabled) return [];
    const efforts = allowedEfforts(who).filter(effort => policy.efforts.includes(effort));
    if (!efforts.length) return [];
    return [{ who, name: spec(who).name, model: spec(who).shown, efforts, fast: supportsFast(who) && policy.fast }];
  });
  const choice = defaultLeadChoice(current.defaultLead);
  if (!choice) return { value: null, warning: null, saved: null, options };
  const known = isLeadWho(choice.who);
  const saved = { who: choice.who, effort: choice.effort, name: known ? spec(choice.who).name : choice.who, model: known ? spec(choice.who).shown : choice.who };
  const value = `${choice.who}:${choice.effort}`;
  if (!known || !listedWho(listed, choice.who) || !isKept(choice.who)) return { value, warning: 'unavailable', saved, options };
  if (modelGone(choice.who)) return { value, warning: 'gone', saved, options };
  const policy = current.workers[choice.who];
  const ready = !!policy?.enabled && allowedEfforts(choice.who).includes(choice.effort) && policy.efforts.includes(choice.effort);
  return { value, warning: ready ? null : 'unavailable', saved, options };
}
export async function buildView(options: ListedOptions = {}): Promise<View> {
  const settings = await readSettings();
  const models = viewModels(settings.models, await readModelsCache());
  const directory = await readDeepseekCatalog(settings.deepseek);
  const deepseekIds = { deepseek: settings.deepseek.proModel, 'deepseek-flash': settings.deepseek.flashModel };
  const channel = models.channels.find(c => c.channel === 'deepseek');
  if (channel) {
    channel.at = directory?.fetchedAt ?? null;
    channel.error = directory?.stale ? '目录已过期，请在编辑中重新获取模型。' : null;
    channel.models = channel.models.map(m => {
      const id = deepseekIds[m.who as keyof typeof deepseekIds];
      return id ? { ...m, model: id, shown: id, gone: !!directory?.accountVerified && !directory.models.includes(id) } : m;
    });
  }
  const shownWorkers = { ...workerDefaults };
  for (const who of ['deepseek', 'deepseek-flash'] as const) shownWorkers[who] = { ...shownWorkers[who], model: deepseekIds[who] };
  const workers = shownWorkers;
  const p = paths();
  const recorded = await listJobs().catch(error => { if (hasCode(error, 'ENOENT')) return []; throw error; });
  const jobs = recorded.map(job => {
    const interrupted = interruption(job);
    return interrupted ? { ...job, ...interrupted, error: interrupted.error } : job;
  });
  const typical = typicals(jobs);
  const chats = await viewChats();
  // 群成员的活：名字跟着群走（群改了名，各处显示的都是现名，不是派活那一刻抄下来的旧名）。
  // “通常多久”是按整件活统计的，群里的一轮不是一回事，不套用。
  const chatOf = new Map(chats.flatMap(chat => chat.members.flatMap(m => m.job ? [[m.job, chat] as const] : [])));
  const rows = await Promise.all(jobs.map(async job => {
    const chat = chatOf.get(job.id), row = publicJob(job, chat ? null : typicalFor(typical, job));
    if (['deepseek', 'deepseek-flash'].includes(job.who) && ['stopped', 'failed'].includes(job.state)) {
      try {
        const round = job.resume?.round ?? 1;
        if (!Number.isSafeInteger(round) || round < 1) throw new Error('无有效尝试');
        const evidence = JSON.parse(await readOptional(join(p.jobs, job.id, 'money-stop-' + round + '.json')));
        if (typeof evidence.at === 'string' && Number.isFinite(Date.parse(evidence.at))
          && Date.parse(evidence.at) >= Date.parse(job.started ?? job.created)
          && Date.parse(evidence.at) <= Date.parse(job.ended ?? '')
          && evidence.group === (job.deepseekBudgetGroup ?? 'default')
          && typeof evidence.reason === 'string' && evidence.reason.length > 0
          && [evidence.status?.spent, evidence.status?.reserved].every(v => typeof v === 'number' && Number.isFinite(v) && v >= 0)) row.moneyStopAt = evidence.at;
      } catch { /* 缺失或损坏证据不猜费用停止，也不暴露原文。 */ }
    }
    return chat ? { ...row, title: chat.title, summary: `处理「${chat.title}」群里的安排` } : row;
  }));
  const batches: Batch[] = [];
  const names = await readdir(p.batches).catch(error => { if (hasCode(error, 'ENOENT')) return []; throw error; });
  for (const name of names.filter(n => n.endsWith('.json'))) {
    const raw = await readOptional(join(p.batches, name));
    if (raw.trim()) {
      let batch: Batch;
      try { batch = JSON.parse(raw) as Batch; }
      catch (error) { if (error instanceof SyntaxError) continue; throw error; }
      if (!batch || typeof batch.id !== 'string' || typeof batch.started !== 'string'
        || !Array.isArray(batch.jobs) || batch.jobs.some(id => typeof id !== 'string')) continue;
      batches.push({ ...batch, summary: batch.summary || batch.title });
    }
  }
  batches.sort((a, b) => b.started.localeCompare(a.started));
  const { columns, keepAwake, notifications, storage, limits, archivedProjects, workers: policy } = settings;
  const listed = await listedProviders(options), endpoint = await codexEndpoint();
  const quota = await readQuotaCache(endpoint);
  const registered = (await readdir(p.projects).catch(error => { if (hasCode(error, 'ENOENT')) return []; throw error; })).filter(n => n.endsWith('.json')).map(n => n.slice(0, -5));
  const labels = new Map<string, string>(), repos = new Map<string, string>(), configs = new Map<string, ViewProject['config']>();
  for (const name of registered) {
    try { const raw = await readOptional(join(p.projects, `${name}.json`)); const parsed = raw.trim() ? JSON.parse(raw) as { label?: unknown; repo?: unknown } : {};
    if (typeof parsed.label === 'string' && parsed.label.trim()) labels.set(name, parsed.label.trim());
    if (typeof parsed.repo === 'string' && parsed.repo) repos.set(name, parsed.repo);
    configs.set(name, projectConfig(parsed)); }
    catch { /* 坏的登记文件：显示名退回项目名，路径不显示，配置不展示 */ }
  }
  const projectNames = [...new Set([...registered, ...jobs.map(job => job.project).filter(Boolean)])].sort((a, b) => a.localeCompare(b, 'zh-CN'));
  const archived = new Set(archivedProjects);
  // 任务规划：只对已登记且有仓库路径的项目做只读识别；单个项目损坏只体现在它自己的诊断里，不拖垮整份视图。
  const plans: Record<string, TaskPlan> = {};
  for (const name of registered) {
    const repo = repos.get(name);
    if (!repo) continue;
    plans[name] = await readTaskPlan({ name, repo }).catch((error: unknown) => ({
      present: true, project: name, tasks: [], ready: [],
      diagnostics: [{ level: 'error' as const, message: `读取任务规划失败：${error instanceof Error ? error.message : String(error)}` }],
    }));
  }
  const slimmed = jobs.filter(job => job.slimmed);
  return { leadChoices: projectLeadChoices(settings, listed), moneyBudget: await (async () => {
    const group = settings.deepseek.budgetGroup ?? 'default';
    return readMoneyStatus(Date.now(), deepseekBudgetForGroup(settings.deepseek, group), group);
  })().catch(() => null), settings: { keepAwake, notifications, storage, limits, workers: policy, networkAllowed: settings.networkAllowed },
    ...await autopilotView(),
    dashboard: ranges.flatMap(range => ['', ...projectNames].map(project => dashboard(jobs, range, project))),
    storage: { slimmedJobs: slimmed.length, freedBytes: slimmed.reduce((sum, job) => sum + job.slimmed!.bytes, 0), due: slimCandidates(jobs, storage.days).length },
    updated: new Date().toISOString(), selfcheck: await readSelfcheck(),
    unlisted: unlistedProviders(listed),
    roster: keptWhos.filter(who => listedWho(listed, who)).map(who => ({ who, name: spec(who).name, model: shownWorkers[who]?.model ?? spec(who).shown, efforts: allowedEfforts(who), fastSupported: supportsFast(who) })),
    stats: stats(jobs), profiles: profiles(jobs), quota: boardQuota(quota).filter(p => listed.some(l => l.icon === p.icon && l.reason === null) && !(p.icon === 'codex' && endpoint.custom)), quotaAt: quota?.queriedAt ?? null, workers: { ...workers }, projects: projectNames.map(name => ({ name, label: labels.get(name) ?? name, repo: repos.get(name) ?? null, archived: archived.has(name), config: configs.get(name) ?? null })), plans, jobs: rows, batches,
    teams: await viewTeams(),
    chats,
    models,
    ...(columns ? { theme: { columns } } : {}) };
}

const STALL_REASONS = ['first-event-wait', 'unfinished-read', 'repeated-read'] as const;
const STALL_RESULTS = ['warning', 'recovered', 'unconfirmed', 'stop-requested', 'stopped'] as const;
// 只投影 Cursor 上已经写过、而且字段还能读的停滞记录。时长沿用核心观察到的清醒毫秒。
function cursorStallView(job: Job): { cursorStall: NonNullable<ViewJob['cursorStall']> } | Record<string, never> {
  const stored = job.cursorStall;
  if (!isWho(job.who) || isolationOf(job.who) !== 'cursor' || !stored || !Array.isArray(stored.history)) return {};
  const history = stored.history.filter((entry): entry is CursorStallWarning => {
    if (!entry || typeof entry !== 'object') return false;
    const row = entry as Partial<CursorStallWarning>;
    return STALL_REASONS.includes(row.reason as typeof STALL_REASONS[number])
      && STALL_RESULTS.includes(row.result as typeof STALL_RESULTS[number])
      && Number.isInteger(row.round) && (row.round ?? 0) >= 1
      && typeof row.awakeMs === 'number' && Number.isFinite(row.awakeMs) && row.awakeMs >= 0
      && (row.finalAwakeMs === undefined || typeof row.finalAwakeMs === 'number' && Number.isFinite(row.finalAwakeMs) && row.finalAwakeMs >= 0);
  });
  if (!history.length) return {};
  const record = readCursorStallRecord({ ...job, cursorStall: { history, truncated: typeof stored.truncated === 'number' ? stored.truncated : 0 } });
  const awake = (entry: CursorStallWarning) => entry.finalAwakeMs ?? entry.awakeMs;
  return {
    cursorStall: {
      current: record.current.map(entry => ({ reason: cursorStallLabel(entry.reason), awakeMs: awake(entry) })),
      history: record.history.map(entry => ({ round: entry.round, reason: cursorStallLabel(entry.reason), awakeMs: awake(entry), result: entry.result })),
    },
  };
}
function publicJob(job: Job, typical: number | null): ViewJob {
  const { id, batch, project, who, model, effort, kind, title, state, base } = job;
  const { rating } = job;
  return { id, batch, project: project ?? '', who, model, effort, ...(job.fast ? { fast: true as const } : {}), kind, title, state, base,
    started: job.started || job.created, ended: job.ended ?? null, seconds: awakeSeconds(job), typical,
    // 写了免验理由的（哪怕之前有一次没过的记录）照实显示“免验”，不再当“验收没过”。
    check: verifyState(job) === 'skipped' ? null : checkFor(job.verify), checkSkipped: verifyState(job) === 'skipped' ? job.verifySkip! : null, decision: job.decision ? { ...job.decision, by: job.decision.by ?? 'lead' } : null,
    summary: job.summary || job.title, redo: job.redo ?? null, sleeps: job.sleeps ?? [], comments: job.comments ?? [],
    network: job.network === true,
    realCheck: job.realCheck ? { needed: job.realCheck.needed, steps: job.realCheck.steps,
      result: job.realCheck.result ? { ok: job.realCheck.result.ok, note: job.realCheck.result.note, at: job.realCheck.result.at, shotCount: job.realCheck.result.shots.length } : null,
      skipped: job.realCheck.skipped ?? null } : null,
    rating: rating ? { ...(rating.score === undefined ? {} : { score: rating.score }), ...(rating.good ? { good: rating.good } : {}), ...(rating.improve ? { improve: rating.improve } : {}),
      ...(rating.external ? { external: rating.external } : {}), at: rating.at, tags: rating.tags.map(tag => ({ tag, kind: tagKind(tag) })) } : null,
    plan: job.plan ? { taskId: job.plan.taskId, spec: job.plan.spec } : null,
    ...(job.autopilot ? { autopilot: { run: job.autopilot.run } } : {}),
    termination: job.termination ?? null,
    ...cursorStallView(job),
    activity: job.activity ?? [], timing: job.timing ?? null,
    ...((job.dispatchTrace || job.timing || job.usage) ? { dispatchTrace: {
      ...(job.dispatchTrace?.schema === 2 ? job.dispatchTrace : { ...(job.dispatchTrace?.promptBytes === undefined ? {} : { promptBytes: job.dispatchTrace.promptBytes }), requestLowerBound: 0, requestExact: false as const }),
      usage: job.usage ?? null,
    } } : {}) };
}

const CHANNEL_KEEP = 200;
const LINE_KEEP = 80;
const MARKER = /[#*`]/g;

// 小队只读拼进看板。坏文件、对不上的登记、队名不合法都跳过，不拖垮整份视图（同批次）。
// 不直接用 listTeams：它读到 teams/broken.json 这类名字时，safeName 会抛错并中断整份列表。
// running 但推进进程不在时，只在视图里显示成 lead/lost，不写文件。
async function viewTeams(): Promise<ViewTeam[]> {
  const teams = await listedTeams();
  const out: ViewTeam[] = [];
  for (const team of teams) {
    try {
      const row = toViewTeam(team, await readChannel(team.id));
      if (row) out.push(row);
    } catch (error) {
      if (skipTeamRead(error)) continue;
      throw error;
    }
  }
  return out;
}
function skipTeamRead(error: unknown) {
  return hasCode(error, 'ENOENT') || hasCode(error, 'ENOTDIR') || hasCode(error, 'EISDIR') || error instanceof SyntaxError;
}
async function listedTeams(): Promise<Team[]> {
  const names = await readdir(teamsDir()).catch(error => {
    if (hasCode(error, 'ENOENT') || hasCode(error, 'ENOTDIR')) return [] as string[];
    throw error;
  });
  const teams: Team[] = [];
  for (const name of names) {
    if (name.startsWith('.')) continue;
    try { safeName(name); } catch { continue; }
    try {
      const team = await readTeam(name);
      if (team && team.id === name && team.mode === 'pair' && typeof team.created === 'string') teams.push(team);
    } catch (error) {
      if (skipTeamRead(error)) continue;
      throw error;
    }
  }
  return teams.sort((a, b) => b.created.localeCompare(a.created));
}
function knownReason(value: unknown): ViewTeam['reason'] {
  if (value === 'passed' || value === 'disagree' || value === 'unclear' || value === 'brake' || value === 'blocked' || value === 'failed' || value === 'lost') return value;
  return null;
}
function jobRef(value: unknown): string | null {
  return typeof value === 'string' && value ? value : null;
}
// 第一行正文：跳过 Markdown 标题行（报告开头常是“## 结论”），不然卡片上只剩“结论”两个字。
function plainLine(text: string): string | null {
  for (const raw of text.split('\n')) {
    if (!raw.trim() || /^\s{0,3}#{1,6}\s/.test(raw)) continue;
    const plain = raw.replace(MARKER, '').trim();
    if (!plain) continue;
    return [...plain].slice(0, LINE_KEEP).join('');
  }
  return null;
}
function lastLine(messages: ChannelMessage[]): ViewTeam['lastLine'] {
  for (let i = messages.length - 1; i >= 0; i--) {
    const message = messages[i];
    if (message.from !== 'writer' && message.from !== 'reviewer' && message.from !== 'lead' && message.from !== 'owner') continue;
    if (typeof message.text !== 'string') continue;
    // 审查的一轮：写结论，要改时带上第一条必须改的意见。
    const must = message.kind === 'review' && message.verdict === 'changes' ? message.items?.find(i => i.level === 'must') : undefined;
    const text = message.kind === 'review' && message.verdict === 'pass' ? '通过'
      : must ? plainLine(`要改：${must.text}`) : plainLine(message.text);
    if (!text) continue;
    return { from: message.from, text, at: typeof message.at === 'string' ? message.at : '' };
  }
  return null;
}
function toViewTeam(team: Team, channel: ChannelMessage[]): ViewTeam | null {
  const writer = team.writer, reviewer = team.reviewer;
  if (!writer || !reviewer || !isWho(writer.who) || !isWho(reviewer.who)) return null;
  if (team.state !== 'running' && team.state !== 'lead' && team.state !== 'ended') return null;
  if (team.phase !== 'write' && team.phase !== 'review') return null;
  if (typeof team.title !== 'string' || typeof team.kind !== 'string' || typeof team.created !== 'string') return null;
  if (typeof team.round !== 'number' || typeof team.maxRounds !== 'number' || typeof team.maxMinutes !== 'number') return null;
  const lost = team.state === 'running' && !alive(team.pid, team.pidSince);
  const review = [...channel].reverse().find(message => message.kind === 'review');
  return {
    id: team.id, mode: 'pair', project: typeof team.project === 'string' ? team.project : '', title: team.title,
    summary: typeof team.summary === 'string' ? team.summary : team.title, kind: team.kind,
    state: lost ? 'lead' : team.state, reason: lost ? 'lost' : knownReason(team.reason),
    note: typeof team.note === 'string' ? team.note : null,
    round: team.round, maxRounds: team.maxRounds, phase: team.phase, maxMinutes: team.maxMinutes,
    started: team.created, ended: typeof team.ended === 'string' ? team.ended : null,
    writer: jobRef(writer.job), reviewer: jobRef(reviewer.job), writerWho: writer.who, reviewerWho: reviewer.who,
    items: review && Array.isArray(review.items) ? review.items.slice() : [],
    lastLine: lastLine(channel), channel: channel.slice(-CHANNEL_KEEP), pendingOwner: pendingOwnerSays(channel).length,
    tasks: teamTasks(team, channel),
  };
}

// 不调用 reconcileChat：看板读取不能引起登记处写入或叫醒选手。
async function viewChats(): Promise<ViewChat[]> {
  const out: ViewChat[] = [];
  for (const chat of await listChats()) {
    try {
      const messages = await readMessages(chat.id);
      out.push({ id: chat.id, project: chat.project, title: chat.title, state: chat.state, created: chat.created,
        closed: chat.closed ?? null, hopLimit: chat.hopLimit, pendingLead: pendingForLead(messages).length,
        members: chat.members.map(m => ({ who: m.who, readOnly: m.readOnly === true, job: m.job || null,
          state: chat.busy?.who === m.who ? 'working' : chat.queue.some(q => q.who === m.who) ? 'queued' : 'idle' })), messages });
    } catch (error) { if (!skipTeamRead(error)) throw error; }
  }
  return out;
}
