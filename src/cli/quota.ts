import { customCodexQuotaLine, withCurrentCodexWindows } from '../core/quota.ts';
import type { QuotaSnapshot } from '../core/quota.ts';
import { localTime } from './format.ts';
const usage = (bar: QuotaSnapshot['providers'][number]['bars'][number]) => bar.status ? bar.status : bar.used === null ? '查不到' : `${bar.approx ? '不到 ' : ''}${bar.used}%`;
const line = (entry: QuotaSnapshot['providers'][number]) => `套餐 ${entry.plan ?? '未知'}；${entry.bars.map(b => `${b.label} ${usage(b)}，${localTime(b.reset)} 重置`).join('；')}${entry.reached ? `；已触顶：${entry.reached}` : ''}${entry.onDemand ? `；按量付费 ${entry.onDemand}` : ''}（数据时间 ${localTime(entry.at)}）`;
// 这次没查到但有上一次的数据：照样列出，并写明是上一次的。过了重置时间的 Codex 窗口用核心状态，不写旧百分比。
export function formatQuota(snapshot: QuotaSnapshot, customCodex = false, now = new Date()) {
  const current = withCurrentCodexWindows(snapshot, now);
  const hasReading = (entry: QuotaSnapshot['providers'][number]) => entry.bars.some(bar => bar.status || bar.used !== null);
  const lines = current.providers.filter(p => !(customCodex && p.icon === 'codex')).map(entry => !entry.error ? `${entry.name}：${line(entry)}`
    : hasReading(entry) ? `${entry.name}：这次没查到（${entry.error}）；上一次的数据：${line(entry)}`
    : `${entry.name}：查不到（${entry.error}）`);
  if (customCodex) lines.push(customCodexQuotaLine);
  return lines.join('\n');
}
