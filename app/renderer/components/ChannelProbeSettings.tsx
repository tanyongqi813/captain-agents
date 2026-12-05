import { useRef, useState } from 'react';
import type { ChannelProbeView } from '../../shared/ipc.ts';
import { Button, Chip, ConfirmDialog, SettingRow } from '../ui/index.ts';

const tone = { success: 'ok', failed: 'bad', timeout: 'warn' } as const;
const label = { success: '已通过', failed: '失败', timeout: '超时' } as const;
function shown(value: unknown): value is number {
  return typeof value === 'number' && Number.isInteger(value) && value >= 0 && value <= 90_000;
}
function detailOf(view: ChannelProbeView): string {
  if (view.outcome === 'failed') return '这次没能完成启动、读取或退出。';
  const parts: string[] = [];
  if (shown(view.firstEventMs)) parts.push(`首个事件 ${view.firstEventMs} 毫秒`);
  if (shown(view.resultMs)) parts.push(`结果 ${view.resultMs} 毫秒`);
  return view.outcome === 'timeout' && parts.length === 0 ? '这一次超过了时限。' : parts.join('，');
}

export function ChannelProbeSettings() {
  const [ask, setAsk] = useState(false);
  const [busy, setBusy] = useState(false);
  const [phase, setPhase] = useState<'running' | ChannelProbeView['outcome'] | ''>('');
  const [detail, setDetail] = useState('');
  const busyRef = useRef(false);
  const run = async () => {
    if (busyRef.current) return;
    busyRef.current = true;
    setBusy(true);
    setPhase('running');
    setDetail('');
    try {
      const view = await window.xa.channelProbe({ confirmed: true });
      const outcome = view?.outcome === 'success' || view?.outcome === 'timeout' || view?.outcome === 'failed' ? view.outcome : 'failed';
      setPhase(outcome);
      setDetail(detailOf({ outcome, firstEventMs: view?.firstEventMs ?? null, resultMs: view?.resultMs ?? null }));
    } catch {
      setPhase('failed');
      setDetail('这次没能完成启动、读取或退出。');
    } finally {
      busyRef.current = false;
      setBusy(false);
      setAsk(false);
    }
  };
  return <>
    <SettingRow title="离线通道探测" note={<>用固定样例检查本机启动、读取和退出{detail ? <><br />{detail}</> : null}</>} group>
      <span className="connect-end">
        {phase === 'running' && <Chip tone="acc">正在探测</Chip>}
        {phase && phase !== 'running' && <Chip tone={tone[phase]}>{label[phase]}</Chip>}
        <Button disabled={busy} onClick={() => { if (!busyRef.current) setAsk(true); }}>运行探测</Button>
      </span>
    </SettingRow>
    {ask && <ConfirmDialog tone="primary" busy={busy} message="运行一次离线探测？只读临时样例，不调用真实选手。" confirmLabel="运行一次" onCancel={() => { if (!busyRef.current) setAsk(false); }} onConfirm={() => void run()} />}
  </>;
}
