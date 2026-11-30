import { loadConfiguredRoster } from './settings.ts';
import { findInJobs, runAutopilot, startByDispatch } from './autopilot-engine.ts';
import { readAutopilot } from './autopilot.ts';
import { assertProjectCorrectionPermission, loadProject } from './project.ts';
import { publishLeadCorrection } from './lead-capsule.ts';

// 无人看守的推进进程入口（隔离外，detached）。只接一个登记编号，别的参数一概不认：
// 项目、任务、选手、预算全在登记文件里，启动之后不能再由外面改。
const id = process.argv[2];
if (!id) {
  console.error('缺少无人看守的编号。请用 xagents autopilot start 启动。');
  process.exit(1);
}
await loadConfiguredRoster();
const run = await readAutopilot(id);
const project = await loadProject(run.project);
const correction = run.flow?.lead && (project.autoPublishCorrections === true || run.action?.planning);
await runAutopilot(id, correction ? {
  flow: { correction: { publish: (current, input, owner) => publishLeadCorrection(current.repo, input, { mode: 'authorized_project', owner }) } },
  find: findInJobs,
  start: async intent => {
    const current = await readAutopilot(intent.run);
    if (current.action?.planning) await assertProjectCorrectionPermission(current.project, current.repo);
    return startByDispatch(intent);
  },
} : {});
