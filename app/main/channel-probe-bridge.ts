// 桌面手动离线探测：只收确认形状，只启动固定 Node 替身。不接收命令、路径、账户或审批令牌。
import { mkdtemp, mkdir, realpath, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { issueProbeApproval, runApprovedChannelProbe } from '../../src/core/channel-probe-consent.ts';
import type { ProbeInvocation } from '../../src/core/channel-probe-consent.ts';
import { PROBE_CONTENT, PROBE_FILE, PROBE_READBACK, runPreparedChannelProbe } from '../../src/core/channel-probe.ts';
import type { ProbeReport } from '../../src/core/channel-probe.ts';
import { nodeRunner } from '../../src/core/node-runtime.ts';
import { paths } from '../../src/core/paths.ts';
import type { ChannelProbeView } from '../shared/ipc.ts';

const BOUNDED_TIMEOUT_MS = 90_000;
const allowed = new Set([
  '本次诊断没有有效的单次手动审批，未启动。',
  '离线探测已取消，未启动。',
  '探测正在进行，请等这一次结束。',
  '这次探测没有确认，未启动。',
  '这次离线探测没有完成。',
]);

function accepted(args: unknown[]): boolean {
  if (args.length !== 1) return false;
  const value = args[0];
  if (!value || typeof value !== 'object' || Array.isArray(value)) return false;
  const record = value as Record<string, unknown>;
  return Object.keys(record).length === 1 && record.confirmed === true;
}
function measurement(value: number | null): number | null {
  if (typeof value !== 'number' || !Number.isFinite(value) || value < 0 || value > BOUNDED_TIMEOUT_MS) return null;
  return Math.round(value);
}
function viewOf(report: ProbeReport): ChannelProbeView {
  const outcome = report?.outcome === 'success' ? 'success' : report?.outcome === 'timeout' ? 'timeout' : 'failed';
  return { outcome, firstEventMs: measurement(report?.firstEventMs), resultMs: measurement(report?.resultMs) };
}
function publicError(error: unknown): Error {
  const text = error instanceof Error ? error.message : '';
  return new Error(allowed.has(text) ? text : '这次离线探测没有完成。');
}

export function channelProbeActions(deps?: {
  issue?: typeof issueProbeApproval;
  run?: typeof runApprovedChannelProbe;
  home?: () => string;
}) {
  const issue = deps?.issue ?? issueProbeApproval;
  const run = deps?.run ?? runApprovedChannelProbe;
  const home = deps?.home ?? (() => paths().home);
  let busy = false;
  let cancel: (() => void) | undefined;
  let pending = Promise.resolve();
  async function execute(signal: AbortSignal): Promise<ChannelProbeView> {
    const command = { file: nodeRunner().file, args: ['-e', PROBE_READBACK] };
    const input: ProbeInvocation = { command, model: null, version: null };
    const store = join(home(), 'channel-probe');
    let folder: string | undefined;
    try {
      const token = await issue(store, input, { actor: 'owner', trigger: 'manual' });
      if (signal.aborted) throw new Error('离线探测已取消，未启动。');
      const report = await run(store, token, input, { trigger: 'manual' }, async (approved, options) => {
        if (signal.aborted) throw new Error('离线探测已取消，未启动。');
        if (approved.file !== command.file || approved.args.length !== 2 || approved.args[0] !== '-e' || approved.args[1] !== PROBE_READBACK) {
          throw new Error('离线探测命令不匹配，未启动。');
        }
        folder = await realpath(await mkdtemp(join(tmpdir(), 'xagents-offline-probe-')));
        const probeHome = join(folder, 'home');
        await mkdir(probeHome);
        await writeFile(join(folder, PROBE_FILE), PROBE_CONTENT + '\n', { mode: 0o600 });
        const launch = nodeRunner({
          HOME: probeHome, USERPROFILE: probeHome, TMPDIR: folder, TMP: folder, TEMP: folder,
          ...(process.env.SystemRoot ? { SystemRoot: process.env.SystemRoot } : {}),
        });
        return runPreparedChannelProbe({
          folder, command: { file: approved.file, args: [...approved.args] }, env: launch.env,
        }, { ...options, timeoutMs: BOUNDED_TIMEOUT_MS, signal });
      });
      return viewOf(report);
    } catch (error) {
      throw publicError(error);
    } finally {
      if (folder) await rm(folder, { recursive: true, force: true }).catch(() => {});
    }
  }
  return {
    stop() { cancel?.(); },
    settled() { return pending; },
    async run(args: unknown[]): Promise<ChannelProbeView> {
      if (!accepted(args)) throw new Error('这次探测没有确认，未启动。');
      if (busy) throw new Error('探测正在进行，请等这一次结束。');
      busy = true;
      const controller = new AbortController();
      const abort = () => controller.abort();
      cancel = abort;
      const job = execute(controller.signal).finally(() => {
        busy = false;
        if (cancel === abort) cancel = undefined;
      });
      pending = job.then(() => {}, () => {});
      return job;
    },
  };
}
