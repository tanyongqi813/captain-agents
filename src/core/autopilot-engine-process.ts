import { open } from 'node:fs/promises';
import { join } from 'node:path';
import { spawn } from 'node:child_process';
import { setTimeout as sleep } from 'node:timers/promises';
import { nodeCommand } from './node-runtime.ts';
import { backgroundSpawn, alive, processSince } from './platform.ts';
import { withLock, hasCode } from './fsx.ts';
import { recoverEndedProjectClaim } from './planning-transaction.ts';
import { engineEnvironment, engineSnapshot, killEngine } from './wake.ts';
import { readJob } from './job.ts';
import {
  actionLockDir, advance, autopilotDir, createAutopilot, isActiveState, isEndedState, newToken, readAutopilot,
  stateNames, updateAutopilot,
} from './autopilot.ts';
import type { AutopilotRun, AutopilotStartOptions } from './autopilot.ts';
import type { AutopilotDeps } from './autopilot-engine-types.ts';
import { depsOf } from './autopilot-engine-services.ts';
import { ACTION_LOCK_WAIT_MS, allJobs } from './autopilot-engine-actions.ts';
import { stepAutopilot } from './autopilot-engine-step.ts';

const POLL_MS = 2000;

// 同一个进程里也只许一个推进器盯同一台执行（生产是一进程一台；这条挡住测试和误用）。
const inProcess = new Set<string>();

// 两次采样之间超过这个间隔就当电脑睡了一觉，扣掉不计入预算（和 runner 的停滞判定同一口径）。
const SLEEP_GAP_MS = 60_000;

// 推进器主体：单飞轮。已有活着的推进器时这个进程直接退出（同一台执行只有一个推进器）。
export async function runAutopilot(id: string, deps: AutopilotDeps = {}): Promise<void> {
  if (inProcess.has(id)) { console.error('无人看守的推进进程已经在跑，这个进程退出。'); return; }
  inProcess.add(id);
  let stopping = false;
  const onStop = () => { stopping = true; };
  process.on('SIGTERM', onStop); process.on('SIGINT', onStop);
  const clock = deps.now ?? Date.now;
  const leaseToken = newToken(), declined = Symbol('engine lease not owned');
  let owned = false;
  try {
    // 执行权在登记锁里复核并领取：先读后写会留下"两个进程都看到没有推进器、各写各的 pid"的窗口，
    // 所以"看有没有活的推进器"和"把 pid 写成自己"必须在同一次锁内改写里做完。
    const claim: { ok: boolean; taken: boolean } = { ok: false, taken: false };
    await updateAutopilot(id, run => {
      if (!isActiveState(run.state)) throw declined;
      const now = clock();
      if (!Number.isFinite(now) || now < 0 || run.engineLease && now < run.engineLease.at) throw new Error('推进器租约时钟无效，未接管。');
      if (engineAlive(run) && run.pid !== process.pid || run.engineLease && (engineAlive(run) || now < run.engineLease.until)) { claim.taken = true; throw declined; }
      run.engineLease = { token: leaseToken, at: now, until: now + 30_000 };
      run.pid = process.pid;
      const since = processSince(process.pid);
      if (since === undefined) delete run.pidSince; else run.pidSince = since;
      claim.ok = true; owned = true;
    }).catch(error => { if (error !== declined) throw error; });
    if (!claim.ok) {
      console.error(claim.taken ? '无人看守的推进进程已经在跑，这个进程退出。' : '无人看守已经停下，这个进程退出。');
      return;
    }
    let previous = clock();
    while (!stopping) {
      let renewed = false;
      await updateAutopilot(id, run => {
        if (!isActiveState(run.state) || run.pid !== process.pid || run.engineLease?.token !== leaseToken) throw declined;
        const now = clock();
        if (!Number.isFinite(now) || now < run.engineLease.at) throw new Error('推进器租约时钟回退，未继续。');
        run.engineLease = { token: leaseToken, at: now, until: now + 30_000 }; renewed = true;
      }).catch(error => { if (error !== declined) throw error; });
      if (!renewed) return;
      const elapsedBefore = (await readAutopilot(id)).elapsedSeconds;
      let result = await stepAutopilot(id, deps);
      if (result === 'ended') {
        const final = await readAutopilot(id);
        if (final.state === 'completed' && final.flow?.lead && await stepAutopilot(id,deps) !== 'ended') result = 'acted';
        else return;
      }
      const now = clock();
      // 运行时长按秒累计，扣掉电脑休眠（两次采样间隔超过一分钟就当睡过）。
      const gapMs = now - previous;
      await updateAutopilot(id, run => {
        if (run.pid !== process.pid || run.engineLease?.token !== leaseToken) throw declined;
        if (!isActiveState(run.state)) return;
        if (gapMs > SLEEP_GAP_MS && !run.flow) run.sleeps += gapMs / 1000;
        else run.elapsedSeconds += Math.max(0, gapMs / 1000 - Math.max(0, run.elapsedSeconds - elapsedBefore));
      });
      previous = now;
      // 等外部工作、或者没活可干，都歇一轮再走，绝不热循环。
      if (result === 'waiting' || result === 'idle') {
        try { await sleep(deps.pollMs ?? POLL_MS); } catch { return; }
        continue;
      }
      // 刚做完一步：立刻再走一步（多半是"活干完了转交主人"这种收尾），但先让出一次事件循环。
      await sleep(0);
    }
  } catch (error) {
    if (error !== declined) throw error;
  } finally {
    process.off('SIGTERM', onStop); process.off('SIGINT', onStop);
    inProcess.delete(id);
    // 自己走完了就把进程号清掉：登记里不留一个已经不在的 pid。别人的 pid 一个字都不碰。
    if (owned) await updateAutopilot(id, run => {
      if (run.pid !== process.pid || run.engineLease?.token !== leaseToken || !isEndedState(run.state)) throw declined;
      delete run.pid; delete run.pidSince; delete run.engineLease;
    }).catch(() => {});
  }
}

// 受控启动：登记建好后才叫推进器。登记建不成（不可执行任务、非法预算、非法选手）在这里就失败，不留进程。
// 叫不起来（spawn 出错）也不留"活跃但没有推进器"的半截状态：记成等恢复，下一次启动接着走。
export async function startAutopilot(
  options: AutopilotStartOptions, deps: { launch?: (id: string) => Promise<void> } = {},
): Promise<AutopilotRun> {
  const run = await createAutopilot(options);
  try { await (deps.launch ?? launchAutopilotEngine)(run.id); }
  catch (error) {
    await markLost(run.id, '推进进程没能启动，用 autopilot resume 接着起来。').catch(() => {});
    const message = error instanceof Error ? error.message : String(error);
    throw new Error(`推进器没能启动（${message}）。登记 ${run.id} 已经留好，用 xagents autopilot resume ${run.id} 接着起来。`);
  }
  return readAutopilot(run.id);
}

// 受控恢复：只接编号，别的什么都不接。原任务、选手、权限、联网快照、预算和动作令牌一个字都不改，
// 只是把推进器重新叫起来接着走（不会建新登记，也就不会另起一台）。
// 结束的、读不出来的登记一律拒绝；已经有活着的推进器也拒绝，不重复启动。
export async function resumeAutopilot(
  id: string, deps: { launch?: (id: string) => Promise<boolean> } = {},
): Promise<AutopilotRun> {
  const run = await readAutopilot(id);
  if (isEndedState(run.state)) {
    throw new Error(`无人看守 ${id} 已经停在「${stateNames[run.state]}」，不用恢复；要重来请用 xagents autopilot start 另开一台。`);
  }
  const launched = await (deps.launch ?? launchAutopilotEngine)(id);
  const now = await readAutopilot(id);
  if (!launched) {
    if (isEndedState(now.state)) throw new Error(`无人看守 ${id} 已经停在「${stateNames[now.state]}」，不用恢复。`);
    if (engineAlive(now)) throw new Error(`无人看守 ${id} 的推进器已经在跑（进程号 ${String(now.pid)}），不用恢复；用 xagents autopilot status ${id} 看进展。`);
    const until = engineRecoveryWaitUntil(now);
    if (until !== undefined) throw new Error(`无人看守 ${id} 的推进进程不在，正在等待原执行权到期（${new Date(until).toISOString()}）；本次未启动，到期后运行 xagents autopilot resume ${id} 重试。`);
    throw new Error(`无人看守 ${id} 本次未启动，登记已发生变化；用 xagents autopilot status ${id} 核对后再恢复。`);
  }
  return now;
}

// 供正常恢复和状态显示共用；活owner不受租约期限影响，绝不据此抢占。
export function engineRecoveryWaitUntil(run: AutopilotRun, now = Date.now()): number | undefined {
  if (isEndedState(run.state) || engineAlive(run)) return undefined;
  return run.engineLease && now < run.engineLease.until ? run.engineLease.until : undefined;
}

// 叫起推进器。true为实际启动；false为活owner、执行权尚未到期或登记已结束。
// "有没有活的推进器"和"把 pid 记成新进程"在同一个登记锁里复核，不会两边各起一台。
export async function launchAutopilotEngine(id: string): Promise<boolean> {
  const entry = await engineSnapshot(autopilotDir(id), 'autopilot-entry.ts');
  const fd = await open(join(autopilotDir(id), 'engine.log'), 'a', 0o600);
  const launched = { ok: false };
  try {
    await updateAutopilot(id, async run => {
      if (!isActiveState(run.state)) return;
      if (engineAlive(run) || run.engineLease && Date.now() < run.engineLease.until) return;
      // 到期且原推进器已死才可起新推进器；新进程仍在run锁内认领原action。
      delete run.engineLease;
      const node = nodeCommand([entry, id], engineEnvironment());
      const child = spawn(node.file, node.args, { ...backgroundSpawn(), stdio: ['ignore', fd.fd, fd.fd], env: node.env });
      await new Promise<void>((resolve, reject) => { child.once('spawn', resolve); child.once('error', reject); });
      child.unref();
      const since = processSince(child.pid);
      if (since === undefined) delete run.pidSince; else run.pidSince = since;
      run.pid = child.pid;
      launched.ok = true;
    });
  } finally { await fd.close(); }
  return launched.ok;
}

// 受控停止：先停推进器，再停它派出去的活（含诊断），最后落盘 stopped。停下之后不留推进器进程。
export async function stopAutopilot(id: string, deps: AutopilotDeps = {}): Promise<AutopilotRun> {
  const runner = depsOf(deps);
  const before = await readAutopilot(id);
  if (isEndedState(before.state)) { if (before.flow?.lead) await recoverEndedProjectClaim(before); return before; }
  // 先拿这台执行的动作锁：正在派活的那一步要么先把任务号写回来（我们随后把它停掉），
  // 要么已经发现"收了"而根本不派。停下之后再进来的一步，只会在锁里读到 stopped 然后什么都不做。
  return withLock(actionLockDir(id), async () => {
    const run = await readAutopilot(id);
    if (isEndedState(run.state)) { if (run.flow?.lead) await recoverEndedProjectClaim(run); return run; }
    await killEngine(run.pid, run.pidSince);
    if(run.splitExecution){const {stopSplitExecutionJobs}=await import('./split-execution.ts');await stopSplitExecutionJobs(run,runner.stopJob);}
  const jobs = new Set(allJobs(run));
    if (run.action && !run.action.jobs?.length) {
      const found = await runner.find(run, run.action).catch(() => null);
      for (const job of found ?? []) jobs.add(job);
    }
    for (const job of jobs) {
      if (run.action?.planning) {
        const record = await readJob(job).catch(()=>null);
        if (!record || record.autopilot?.run !== run.id || record.project !== run.project || record.repo !== run.repo) continue;
      }
      await runner.stopJob(job).catch(() => {});
    }
    const stopped = await updateAutopilot(id, current => {
      if (isEndedState(current.state)) return;
      advance(current, { kind: 'stop', note: '主人收手了：推进器和在动的活都停下了。' });
      delete current.pid; delete current.pidSince; delete current.engineLease;
    });
    if (stopped.flow?.lead) await recoverEndedProjectClaim(stopped);
    return stopped;
  }, ACTION_LOCK_WAIT_MS);
}

// 推进器还在不在：只有进程号合法、进程真的还在、启动时间也对得上，才算它自己的推进器。
// pid 为 0、负数、或者 pidSince 对不上（进程号被别人复用了），一律当"不是它"。
export function engineAlive(run: { pid?: number; pidSince?: number }): boolean {
  if (!Number.isInteger(run.pid) || (run.pid as number) <= 0) return false;
  if (run.pidSince !== undefined) {
    let since: number | undefined;
    // Windows 读不到出生时间就说明进程已经不在；macOS 那边一律拿不到，只按进程号判。
    try { since = processSince(run.pid); } catch { return false; }
    if (since !== undefined && since !== run.pidSince) return false;   // 进程号被别人复用了
  }
  return alive(run.pid, run.pidSince);
}

// 推进器丢了：原子地把活跃登记转成 recovering 并清掉无效的进程号，写明原因。
// 只在锁里再确认一次——可能刚好有推进器接手，那就一个字都不改。
async function markLost(id: string, note = `推进进程不在了，用 xagents autopilot resume ${id} 接着走。`): Promise<AutopilotRun> {
  return updateAutopilot(id, current => {
    if (!isActiveState(current.state) || engineAlive(current)) return;
    if (current.state === 'recovering') { current.reason = note; }
    else advance(current, { kind: 'lost', note });
    delete current.pid; delete current.pidSince;
  });
}

// 只读列表和启动命令用：活跃登记却没有推进器（新建没叫起来、进程号非法、进程已经死了）都记成等恢复，
// 不让它永久卡在 planning/executing。结束状态（已归档、等主人、已停止）一个字都不动。
export async function reconcileAutopilot(run: AutopilotRun): Promise<AutopilotRun> {
  if (!isActiveState(run.state) || engineAlive(run)) return run;
  try { return await markLost(run.id); }
  catch (error) {
    if (hasCode(error, 'ENOENT')) return run;
    throw error;
  }
}
