import { useEffect, useRef, useState } from 'react';
import type { Effort } from '../../../src/core/roster.ts';
import type { View } from '../../../src/core/view-types.ts';
import { effortNames } from '../../../src/core/policy.ts';
import { stateNames } from '../../../src/core/autopilot-state.ts';
import type { QueueBranchCandidate, QueueConsentRecordView, QueueConsentWindow, QueueRunView, Settings as Values } from '../../shared/ipc.ts';
import { errorReason } from '../lib/errors.ts';
import { fmtTime } from '../lib/board.ts';
import { Button, CheckDot, Chip, ConfirmDialog, Modal, Select, SettingGroup, SettingRow } from '../ui/index.ts';

type Status = '未授权' | '已授权' | '已暂停' | '已撤销' | '已到期';
const tone: Record<Status, 'neutral' | 'ok' | 'warn' | 'bad'> = { 未授权: 'neutral', 已授权: 'ok', 已暂停: 'warn', 已撤销: 'bad', 已到期: 'warn' };
const kindNames: Record<QueueRunView['kind'], string> = { current: '当前授权', wrapup: '旧任务收尾', single: '普通单次运行' };
const attemptItems = [{ id: '', label: '请选择尝试次数' }, ...[1, 3, 5, 10, 20, 50, 100].map(n => ({ id: String(n), label: `${n} 次` }))];
const minuteItems = [{ id: '', label: '请选择时长' }, ...[10, 30, 60, 120, 240, 480, 1440].map(n => ({ id: String(n), label: `${n} 分钟` }))];
const concurrentItems = [{ id: '', label: '请选择同时运行项目数' }, ...[1, 2, 3, 4, 5, 6, 7, 8].map(n => ({ id: String(n), label: `${n} 个项目` }))];
const count = (value: string, max: number) => { const n = Number(value); return Number.isInteger(n) && n > 0 && n <= max ? n : 0; };
const short = (base: string) => base.slice(0, 7);
function safeReason(error: unknown) {
  const text = errorReason(error);
  return text.length > 200 || /[/\\]/.test(text) ? '请检查项目、选手和分支后再试。' : text;
}
function recordStatus(record: QueueConsentRecordView, now: number): Status {
  if (record.revokedAt) return '已撤销';
  if (record.pausedAt) return '已暂停';
  if (Date.parse(record.scope.expires) <= now) return '已到期';
  if (record.activation) return '已授权';
  return '未授权';
}
function projectStatus(name: string, records: QueueConsentRecordView[], now: number): Status {
  const related = records.filter(record => record.scope.projects.includes(name)).sort((a, b) => b.at.localeCompare(a.at));
  if (related.some(record => recordStatus(record, now) === '已授权')) return '已授权';
  return related.length ? recordStatus(related[0], now) : '未授权';
}

export function QueueConsentSettings({ view, workers }: { view: Pick<View, 'projects' | 'roster' | 'leadChoices'>; workers: Values['workers'] }) {
  const [data, setData] = useState<QueueConsentWindow | null>(null);
  const [readError, setReadError] = useState(''), [formError, setFormError] = useState(''), [actionError, setActionError] = useState('');
  const [step, setStep] = useState<'edit' | 'check' | null>(null);
  const [draft, setDraft] = useState<{ candidates: QueueBranchCandidate[]; networkAllowed: boolean } | null>(null);
  const [selected, setSelected] = useState<string[]>([]), [allowDraft, setAllowDraft] = useState(false);
  const [attempts, setAttempts] = useState(''), [minutes, setMinutes] = useState(''), [concurrency, setConcurrency] = useState('');
  const [writer, setWriter] = useState(''), [writerEffort, setWriterEffort] = useState(''), [writerFast, setWriterFast] = useState(false);
  const [lead, setLead] = useState(''), [leadEffort, setLeadEffort] = useState(''), [leadFast, setLeadFast] = useState(false);
  const [pending, setPending] = useState<{ id: string; kind: 'pause' | 'revoke'; projects: string[] } | null>(null);
  const [busy, setBusy] = useState(false);
  const busyRef = useRef(false), requestRef = useRef<string | null>(null), mounted = useRef(true);
  const load = async () => {
    try {
      const next = await window.xa.queueConsentRead();
      if (mounted.current) { setData(next); setReadError(''); }
    } catch { if (mounted.current) setReadError('暂时无法读取无人看守授权，请稍后再试。'); }
  };
  useEffect(() => { mounted.current = true; void load(); return () => { mounted.current = false; }; }, []);
  const now = Date.now();
  const records = data?.records ?? [];
  const registered = view.projects.filter(project => project.repo && !project.archived).map(project => ({ name: project.name, label: project.label }));
  const known = new Set(registered.map(project => project.name));
  const projects = [...registered, ...(data?.candidates ?? []).filter(item => !known.has(item.name)).map(item => ({ name: item.name, label: item.name }))];
  const labelOf = (name: string) => projects.find(project => project.name === name)?.label ?? name;
  const writerRows = view.roster.filter(row => workers[row.who]?.enabled);
  const writerRow = writerRows.find(row => row.who === writer);
  const writerEfforts = writerRow ? writerRow.efforts.filter(effort => workers[writerRow.who].efforts.includes(effort)) : [];
  const leadRows = (view.leadChoices?.options ?? []).filter(row => row.who !== writer);
  const leadRow = leadRows.find(row => row.who === lead);
  const chosen = (draft?.candidates ?? []).filter(item => selected.includes(item.name));
  const ready = chosen.length > 0 && count(attempts, 100) > 0 && count(minutes, 1440) > 0 && count(concurrency, 8) > 0
    && !!writerRow && writerEfforts.includes(writerEffort as Effort) && (!writerFast || (writerRow.fastSupported && workers[writerRow.who].fast))
    && !!leadRow && leadRow.efforts.includes(leadEffort as Effort) && (!leadFast || leadRow.fast);
  const drifted = !draft || !data || chosen.some(item => {
    const live = data.candidates.find(candidate => candidate.name === item.name);
    return !live || live.branch !== item.branch || live.base !== item.base;
  }) || data.networkAllowed !== draft.networkAllowed;
  const signature = JSON.stringify({ selected, attempts, minutes, concurrency, writer, writerEffort, writerFast, lead, leadEffort, leadFast, allowDraft, network: draft?.networkAllowed, chosen });
  const signRef = useRef(signature);
  if (signRef.current !== signature) { signRef.current = signature; requestRef.current = null; }
  const open = () => {
    if (!data?.candidates.length) return;
    setDraft({ candidates: data.candidates.map(item => ({ ...item })), networkAllowed: data.networkAllowed });
    setSelected([]); setAllowDraft(false); setAttempts(''); setMinutes(''); setConcurrency('');
    setWriter(''); setWriterEffort(''); setWriterFast(false); setLead(''); setLeadEffort(''); setLeadFast(false);
    setFormError(''); requestRef.current = null; setStep('edit');
  };
  const send = async () => {
    if (!ready || !draft || drifted || busyRef.current) return;
    const attemptCount = count(attempts, 100), minuteCount = count(minutes, 1440), concurrent = count(concurrency, 8);
    if (!attemptCount || !minuteCount || !concurrent) return;
    busyRef.current = true; setBusy(true); setFormError('');
    requestRef.current ??= crypto.randomUUID();
    try {
      await window.xa.queueConsentRecord({ confirmed: true, request: requestRef.current, scope: {
        projects: chosen.map(item => item.name), concurrency: concurrent, attempts: attemptCount, minutes: minuteCount,
        writers: [`${writer}:${writerEffort}${writerFast ? ':fast' : ''}`], reviewers: [`${lead}:${leadEffort}${leadFast ? ':fast' : ''}`],
        expires: new Date(Date.now() + minuteCount * 60_000).toISOString(), stopOnError: true,
      }, activation: { allowDraft, network: draft.networkAllowed, projects: chosen.map(item => ({ project: item.name, branch: item.branch, base: item.base })) } });
      await load(); setStep(null);
    } catch (error) { setFormError('没能保存：' + safeReason(error)); }
    finally { busyRef.current = false; if (mounted.current) setBusy(false); }
  };
  const commit = async (action: { id: string; kind: 'pause' | 'revoke' }) => {
    if (busyRef.current) return;
    busyRef.current = true; setBusy(true); setActionError('');
    try {
      if (action.kind === 'pause') await window.xa.queueConsentPause(action.id);
      else await window.xa.queueConsentRevoke(action.id);
      await load(); setPending(null);
    } catch (error) { setActionError('没能保存：' + safeReason(error)); }
    finally { busyRef.current = false; if (mounted.current) setBusy(false); }
  };
  const ask = (record: QueueConsentRecordView, kind: 'pause' | 'revoke') => { setActionError(''); setPending({ id: record.id, kind, projects: [...record.scope.projects] }); };
  return <section aria-label="无人看守授权">
    {readError && <p role="alert" className="notice notice-bad">{readError}</p>}
    {!data ? <p className="muted">正在读取授权…</p> : <>
      <div className="setting-actions"><Button onClick={() => void load()}>刷新</Button><Button variant="primary" disabled={!data.candidates.length} onClick={open}>新建授权</Button></div>
      {!data.candidates.length && <p className="faint">当前没有可核对的本地分支。</p>}
      <div className="hgroup">{projects.map(project => {
        const status = projectStatus(project.name, records, now);
        const live = records.find(record => record.scope.projects.includes(project.name) && recordStatus(record, now) === '已授权');
        const row = live?.activation?.projects.find(item => item.project === project.name);
        const runs = data.runs.filter(run => run.project === project.name);
        return <SettingGroup key={project.name} label={project.label} head={<span className="crow"><b>{project.label}</b><Chip tone={tone[status]}>{status}</Chip></span>}>
          {row && <p className="setting-row">{row.branch} · {short(row.base)}</p>}
          {runs.length ? <ul>{runs.map(run => <li key={run.id}>{kindNames[run.kind]} · {run.taskId} · {stateNames[run.state]}</li>)}</ul> : <p className="faint">暂无运行</p>}
        </SettingGroup>;
      })}</div>
      {records.length > 0 && <section aria-label="授权记录"><h3>授权记录</h3>{[...records].sort((a, b) => b.at.localeCompare(a.at)).map(record => {
        const status = recordStatus(record, now);
        return <SettingGroup key={record.id} label={record.scope.projects.map(labelOf).join('、')}>
          <p className="crow"><Chip tone={tone[status]}>{status}</Chip><span>{record.scope.projects.map(labelOf).join('、')}</span></p>
          {record.activation?.projects.map(item => <p key={item.project}>{labelOf(item.project)} · {item.branch} · {short(item.base)}</p>)}
          <p className="faint">{record.scope.attempts} 次 · {record.scope.minutes} 分钟 · 同时 {record.scope.concurrency} 个项目 · 到期 {fmtTime(record.scope.expires, true)} · {record.activation?.network ? '允许联网' : record.activation ? '不联网' : '旧记录未确认联网'} · {record.activation?.allowDraft ? '允许自动准备草稿' : '不自动准备草稿'}</p>
          {!record.activation && status === '未授权' && <p className="faint">这份旧记录不能当作已授权。</p>}
          <div className="step">
            {status === '已授权' && <Button size="sm" onClick={() => ask(record, 'pause')}>暂停</Button>}
            {status !== '已撤销' && <Button size="sm" onClick={() => ask(record, 'revoke')}>撤销</Button>}
          </div>
        </SettingGroup>;
      })}</section>}
    </>}
    {step && draft && <Modal label="新建授权" title="新建授权" onClose={() => { if (!busy) setStep(null); }} footer={<>
      <span className="faint">核对后才写入</span>
      <span className="step">{step === 'edit'
        ? <><Button size="sm" disabled={busy} onClick={() => setStep(null)}>取消</Button><Button size="sm" variant="primary" disabled={!ready || busy} onClick={() => { if (ready && !busy) setStep('check'); }}>核对授权</Button></>
        : <><Button size="sm" disabled={busy} onClick={() => setStep('edit')}>返回</Button><Button size="sm" variant="primary" disabled={!ready || drifted || busy} onClick={() => void send()}>{busy ? '正在确认…' : '确认授权'}</Button></>}</span>
    </>}>
      {step === 'edit' ? <fieldset className="settings" disabled={busy}>
        <p className="sub">每个项目同时只跑一件。到期时间按确认这一下的时长计算。</p>
        {draft.candidates.map(item => <p className="crow" key={item.name}><CheckDot label={`选择${labelOf(item.name)}`} checked={selected.includes(item.name)} onChange={() => setSelected(list => list.includes(item.name) ? list.filter(name => name !== item.name) : [...list, item.name])} />{labelOf(item.name)} · {item.branch} · {short(item.base)}</p>)}
        <SettingGroup>
          <SettingRow title="尝试次数"><Select label="尝试次数" value={attempts} items={attemptItems} onChange={setAttempts} /></SettingRow>
          <SettingRow title="时长"><Select label="时长" value={minutes} items={minuteItems} onChange={setMinutes} /></SettingRow>
          <SettingRow title="同时运行项目数" note="每个项目同时只跑一件"><Select label="同时运行项目数" value={concurrency} items={concurrentItems} onChange={setConcurrency} /></SettingRow>
          <SettingRow title="写手"><Select label="写手" value={writer} items={[{ id: '', label: '请选择写手' }, ...writerRows.map(row => ({ id: row.who, label: `${row.name} · ${row.model}` }))]} onChange={id => { setWriter(id); setWriterEffort(''); setWriterFast(false); if (lead === id) { setLead(''); setLeadEffort(''); setLeadFast(false); } }} /></SettingRow>
          <SettingRow title="写手强度"><Select label="写手强度" value={writerEffort} items={[{ id: '', label: '请选择强度' }, ...writerEfforts.map(id => ({ id, label: effortNames[id] }))]} onChange={id => { setWriterEffort(id); setWriterFast(false); }} disabled={!writerRow} /></SettingRow>
          {writerRow?.fastSupported && workers[writerRow.who].fast && <p className="crow"><CheckDot label="写手快速版" checked={writerFast} onChange={setWriterFast} />写手使用快速版</p>}
          <SettingRow title="受信负责人"><Select label="受信负责人" value={lead} items={[{ id: '', label: '请选择受信负责人' }, ...leadRows.map(row => ({ id: row.who, label: `${row.name} · ${row.model}` }))]} onChange={id => { setLead(id); setLeadEffort(''); setLeadFast(false); }} /></SettingRow>
          <SettingRow title="负责人强度"><Select label="负责人强度" value={leadEffort} items={[{ id: '', label: '请选择强度' }, ...(leadRow?.efforts ?? []).map(id => ({ id, label: effortNames[id] }))]} onChange={id => { setLeadEffort(id); setLeadFast(false); }} disabled={!leadRow} /></SettingRow>
          {leadRow?.fast && <p className="crow"><CheckDot label="负责人快速版" checked={leadFast} onChange={setLeadFast} />负责人使用快速版</p>}
        </SettingGroup>
        <p className="crow"><CheckDot label="允许自动准备草稿" checked={allowDraft} onChange={setAllowDraft} />允许自动准备草稿（缺省关）</p>
        <p>当前联网：{draft.networkAllowed ? '允许联网' : '不联网'}</p>
        <p>发生错误就停。</p>
        {!leadRows.length && <p role="alert" className="notice notice-warn">当前没有可选的受信负责人。</p>}
      </fieldset> : <section aria-label="核对授权">
        <h3>核对授权</h3>
        <ul>{chosen.map(item => <li key={item.name}>{labelOf(item.name)} · {item.branch} · {short(item.base)}</li>)}</ul>
        <p>尝试 {attempts} 次 · 时长 {minutes} 分钟 · 同时 {concurrency} 个项目</p>
        <p>写手 {writerRow?.name} · {effortNames[writerEffort as Effort]}{writerFast ? ' · 快速版' : ''} · 负责人 {leadRow?.name} · {effortNames[leadEffort as Effort]}{leadFast ? ' · 快速版' : ''}</p>
        <p>联网：{draft.networkAllowed ? '允许联网' : '不联网'}</p>
        <p>{allowDraft ? '允许自动准备草稿' : '不自动准备草稿'}</p>
        <p>发生错误就停。每个项目同时只跑一件。确认后按 {minutes} 分钟计算到期。</p>
      </section>}
      {drifted && step === 'check' && <p role="alert" className="notice notice-warn">分支、起点或联网设置已经变化，请关闭后重新核对。</p>}
      {formError && <p role="alert" className="notice notice-bad">{formError}</p>}
    </Modal>}
    {pending && <ConfirmDialog busy={busy} confirmLabel={pending.kind === 'pause' ? '确认暂停' : '确认撤销'} message={pending.kind === 'pause' ? '暂停后不再派发新任务。已经开始的任务会按现有规则收尾。' : '撤销后不再派发新任务，历史仍保留。已经开始的任务会按现有规则收尾。'}
      detail={<><p>受影响的项目：{pending.projects.map(labelOf).join('、')}</p>{actionError && <p role="alert" className="notice notice-bad">{actionError}</p>}</>}
      onCancel={() => { if (!busy) setPending(null); }} onConfirm={() => void commit(pending)} />}
  </section>;
}
