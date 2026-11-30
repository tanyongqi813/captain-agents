import { lstat, readdir, realpath } from 'node:fs/promises';
import { join } from 'node:path';
import { hasCode } from './fsx.ts';
import { paths } from './paths.ts';
import { listJobs } from './job.ts';
import { findProject } from './project.ts';
import { samePath } from './platform.ts';

export type QueueObservation = {
  state: 'idle' | 'busy' | 'invalid'; activeRuns: number; activeJobs: number;
  recordedAttempts: number; recordedSeconds: number; budgetScope: 'unbound';
};
// 清单对账捕获旧列表有意跳过的坏记录；不修 lost，不读日志/钥匙，不从进程号推断费用。
async function inventory(dir: string, absentAllowed = false): Promise<string[]> {
  const root = await lstat(dir).catch(error => { if (absentAllowed && hasCode(error, 'ENOENT')) return null; throw error; });
  if (root === null) return [];
  if (!root.isDirectory() || root.isSymbolicLink()) throw new Error('登记根目录无效');
  const entries = await readdir(dir, { withFileTypes: true }).catch(error => {
    if (absentAllowed && hasCode(error, 'ENOENT')) return []; throw error;
  });
  const names: string[] = [];
  for (const entry of entries) {
    if (entry.name.startsWith('.')) continue;
    if (!entry.isDirectory() || entry.isSymbolicLink()) throw new Error('登记入口不是普通目录');
    const file = await lstat(join(dir, entry.name, dir === paths().jobs ? 'job.json' : 'run.json'));
    if (!file.isFile() || file.isSymbolicLink() || file.size > 1024 * 1024) throw new Error('登记文件无效');
    names.push(entry.name);
  }
  return names.sort();
}
export async function observeQueueRegistry(project: string, ignoreRun?: string): Promise<QueueObservation> {
  const invalid: QueueObservation = { state: 'invalid', activeRuns: 0, activeJobs: 0,
    recordedAttempts: 0, recordedSeconds: 0, budgetScope: 'unbound' };
  try {
    // 延迟导入，避免任务契约 → 运行登记 → 任务契约的初始化环。
    const { listAutopilots, autopilotsDir, isActiveState, aiAttempts } = await import('./autopilot.ts');
    const read = async () => {
      const runNames = await inventory(autopilotsDir(), true), jobNames = await inventory(paths().jobs);
      const { runs, broken } = await listAutopilots(), jobs = await listJobs(false);
      if (broken.length || JSON.stringify(runNames) !== JSON.stringify(runs.map(r => r.id).sort())
        || JSON.stringify(jobNames) !== JSON.stringify(jobs.map(j => j.id).sort())) throw new Error('登记清单不完整');
      for (const record of [...runs, ...jobs]) {
        if (typeof record.project !== 'string' || typeof record.repo !== 'string') throw new Error('登记来源不明');
        const registered = await findProject(record.project);
        if (!samePath(await realpath(registered.repo), await realpath(record.repo))) throw new Error('登记仓库不一致');
      }
      return { runs, jobs };
    };
    const first = await read(), second = await read();
    if (JSON.stringify(first) !== JSON.stringify(second)) return invalid;
    const activeRuns = first.runs.filter(r => isActiveState(r.state) && r.id !== ignoreRun).length;
    const activeJobs = first.jobs.filter(j => ['queued', 'running'].includes(j.state) && (!ignoreRun || j.autopilot?.run !== ignoreRun)).length;
    const selected = first.runs.filter(r => r.project === project);
    // 这些是历史登记量，尚无授权周期ID，绝不冒称当前授权的可用预算。
    const recordedAttempts = selected.reduce((sum, r) => sum + aiAttempts(r), 0);
    const recordedSeconds = selected.reduce((sum, r) => sum + r.elapsedSeconds, 0);
    if (!Number.isSafeInteger(recordedAttempts) || !Number.isFinite(recordedSeconds)) return invalid;
    return { state: activeRuns || activeJobs ? 'busy' : 'idle', activeRuns, activeJobs,
      recordedAttempts, recordedSeconds, budgetScope: 'unbound' };
  } catch { return invalid; }
}
