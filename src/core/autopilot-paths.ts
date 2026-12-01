import { join } from 'node:path';
import { paths, safeName } from './paths.ts';

export const autopilotsDir = () => join(paths().home, 'autopilots');
// 全局登记锁：查重、分配编号、建目录、写初始登记必须在同一把锁里做完。
// 编号唯一挡不住"同一任务建两台"，那要靠这把锁把"扫描 → 判断 → 分配 → 落盘"串成一个动作。
export const registryLockDir = () => join(autopilotsDir(), '.registry');
export const autopilotDir = (id: string) => join(autopilotsDir(), safeName(id));
export const runFile = (id: string) => join(autopilotDir(id), 'run.json');
// 这台执行的动作锁（跨进程）：把"复核权威状态与令牌 → 查证据 → 真的派出去 → 写回任务号"串成一段互斥。
// 进程内的 Set 只挡同进程误用，挡不住另一个推进器进程；真正的排他靠这把文件锁（属主进程死了能被回收）。
export const actionLockDir = (id: string) => join(autopilotDir(id), '.action');
