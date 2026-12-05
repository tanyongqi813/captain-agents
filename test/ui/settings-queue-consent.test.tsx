import { afterEach, expect, test, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { Settings } from '../../app/renderer/components/Settings.tsx';
import type { QueueConsentWindow } from '../../app/shared/ipc.ts';
import type { Effort } from '../../src/core/roster.ts';
import type { View } from '../../src/core/view-types.ts';
import { fixtureBridge, fixtureView } from './fixtures.tsx';

afterEach(() => { cleanup(); localStorage.clear(); vi.restoreAllMocks(); });
const alpha = 'a'.repeat(40), beta = 'b'.repeat(40);
const candidates = [{ name: 'alpha', branch: 'main', base: alpha }, { name: 'beta', branch: 'dev', base: beta }];
const future = () => new Date(Date.now() + 3600_000).toISOString();
function queueView(projects = fixtureProjects()): View {
  return { ...fixtureView(), leadChoices: { value: null, warning: null, saved: null, options: [
    { who: 'codex-luna', name: 'Codex · Luna', model: 'GPT-6 Luna', efforts: ['high'] as Effort[], fast: false },
  ] }, projects };
}
function fixtureProjects(): View['projects'] {
  return [
    { name: 'alpha', label: '甲', repo: '/hidden/alpha', archived: false, config: null },
    { name: 'beta', label: '乙', repo: '/hidden/beta', archived: false, config: null },
    { name: 'gone', label: '归档', repo: '/hidden/gone', archived: true, config: null },
  ];
}
function blank(): QueueConsentWindow {
  return { enabled: false, activation: 'blocked', records: [], candidates, runs: [], networkAllowed: false };
}
async function openPage(view = queueView()) {
  render(<Settings close={() => {}} view={view} />);
  fireEvent.click(await screen.findByRole('tab', { name: '无人看守' }));
  await screen.findByRole('button', { name: '新建授权' });
}
async function fill(dialog: HTMLElement) {
  fireEvent.click(within(dialog).getByRole('checkbox', { name: '选择甲' }));
  fireEvent.click(within(dialog).getByRole('checkbox', { name: '选择乙' }));
  fireEvent.change(within(dialog).getByLabelText('尝试次数'), { target: { value: '3' } });
  fireEvent.change(within(dialog).getByLabelText('时长'), { target: { value: '60' } });
  fireEvent.change(within(dialog).getByLabelText('同时运行项目数'), { target: { value: '1' } });
  fireEvent.change(within(dialog).getByLabelText('写手'), { target: { value: 'codex' } });
  fireEvent.change(within(dialog).getByLabelText('写手强度'), { target: { value: 'high' } });
  fireEvent.change(within(dialog).getByLabelText('受信负责人'), { target: { value: 'codex-luna' } });
  fireEvent.change(within(dialog).getByLabelText('负责人强度'), { target: { value: 'high' } });
}

test('多个项目要核对后才保存，取消不写，保存后回读，暂停和撤销都点名项目', async () => {
  let state = blank();
  const read = vi.fn(async () => structuredClone(state));
  const record = vi.fn(async (input: { confirmed: true; request: string; scope: QueueConsentWindow['records'][number]['scope']; activation?: QueueConsentWindow['records'][number]['activation'] }) => {
    state = { ...state, records: [{ id: 'consent-1', at: new Date().toISOString(), scope: input.scope, activation: input.activation }] };
    return structuredClone(state);
  });
  const pause = vi.fn(async (id: string) => {
    state = { ...state, records: state.records.map(item => item.id === id ? { ...item, pausedAt: new Date().toISOString() } : item) };
    return structuredClone(state);
  });
  const revoke = vi.fn(async (id: string) => {
    state = { ...state, records: state.records.map(item => item.id === id ? { ...item, revokedAt: new Date().toISOString() } : item) };
    return structuredClone(state);
  });
  window.xa = fixtureBridge({ queueConsentRead: read, queueConsentRecord: record, queueConsentPause: pause, queueConsentRevoke: revoke });
  await openPage();
  expect(screen.getByText('甲')).toBeTruthy(); expect(screen.getByText('乙')).toBeTruthy();
  expect(screen.queryByText('归档')).toBeNull(); expect(document.body.innerHTML).not.toContain('/hidden');
  fireEvent.click(screen.getByRole('button', { name: '新建授权' }));
  const dialog = screen.getByRole('dialog', { name: '新建授权' });
  expect((within(dialog).getByRole('button', { name: '核对授权' }) as HTMLButtonElement).disabled).toBe(true);
  await fill(dialog);
  expect(within(dialog).getByText('当前联网：不联网')).toBeTruthy();
  expect((within(dialog).getByRole('checkbox', { name: '允许自动准备草稿' }) as HTMLButtonElement).getAttribute('aria-checked')).toBe('false');
  fireEvent.click(within(dialog).getByRole('button', { name: '核对授权' }));
  expect(within(dialog).getByRole('heading', { name: '核对授权' })).toBeTruthy();
  expect(dialog.textContent).toContain('甲'); expect(dialog.textContent).toContain('aaaaaaa'); expect(dialog.textContent).not.toContain(alpha);
  fireEvent.click(within(dialog).getByRole('button', { name: '返回' }));
  expect(record).not.toHaveBeenCalled();
  fireEvent.click(within(dialog).getByRole('button', { name: '核对授权' }));
  fireEvent.click(within(dialog).getByRole('button', { name: '确认授权' }));
  await screen.findAllByText('已授权');
  expect(state.enabled).toBe(false);
  const input = record.mock.calls[0][0];
  expect(input.confirmed).toBe(true); expect(input.request).toMatch(/^[0-9a-f-]{36}$/i);
  expect(input.scope.projects).toEqual(['alpha', 'beta']); expect(input.scope.attempts).toBe(3); expect(input.scope.minutes).toBe(60); expect(input.scope.concurrency).toBe(1);
  expect(input.scope.writers).toEqual(['codex:high']); expect(input.scope.reviewers).toEqual(['codex-luna:high']); expect(input.scope.stopOnError).toBe(true);
  expect(Date.parse(input.scope.expires)).toBeGreaterThan(Date.now() + 59 * 60_000);
  expect(input.activation).toEqual({ allowDraft: false, network: false, projects: [
    { project: 'alpha', branch: 'main', base: alpha }, { project: 'beta', branch: 'dev', base: beta },
  ] });
  expect(JSON.stringify(input)).not.toContain('/hidden'); expect(read.mock.calls.length).toBeGreaterThanOrEqual(2);
  expect(document.body.innerHTML).not.toContain(alpha); expect(document.body.innerHTML).not.toContain('/hidden');
  fireEvent.click(screen.getByRole('button', { name: '暂停' }));
  const confirm = screen.getByRole('alertdialog');
  expect(confirm.textContent).toContain('甲'); expect(confirm.textContent).toContain('乙');
  fireEvent.click(within(confirm).getByRole('button', { name: '先不改' }));
  expect(pause).not.toHaveBeenCalled();
  fireEvent.click(screen.getByRole('button', { name: '暂停' }));
  fireEvent.click(screen.getByRole('button', { name: '确认暂停' }));
  await screen.findAllByText('已暂停'); expect(pause).toHaveBeenCalledWith('consent-1'); expect(screen.queryByRole('button', { name: '暂停' })).toBeNull();
  fireEvent.click(screen.getByRole('button', { name: '撤销' }));
  expect(screen.getByRole('alertdialog').textContent).toContain('甲');
  fireEvent.click(screen.getByRole('button', { name: '确认撤销' }));
  await screen.findAllByText('已撤销'); expect(revoke).toHaveBeenCalledWith('consent-1'); expect(screen.queryByText('已授权')).toBeNull();
});

test('参数没选全或后台拒绝时不装成已授权，错误留在核对页', async () => {
  const record = vi.fn(async () => { throw new Error('队列同意范围无效。'); });
  window.xa = fixtureBridge({ queueConsentRead: vi.fn(async () => blank()), queueConsentRecord: record });
  await openPage();
  fireEvent.click(screen.getByRole('button', { name: '新建授权' }));
  const dialog = screen.getByRole('dialog', { name: '新建授权' });
  fireEvent.click(within(dialog).getByRole('button', { name: '核对授权' }));
  expect(screen.queryByRole('heading', { name: '核对授权' })).toBeNull(); expect(record).not.toHaveBeenCalled();
  fireEvent.click(within(dialog).getByRole('button', { name: '取消' }));
  expect(screen.queryByRole('dialog', { name: '新建授权' })).toBeNull(); expect(record).not.toHaveBeenCalled();
  fireEvent.click(screen.getByRole('button', { name: '新建授权' }));
  const again = screen.getByRole('dialog', { name: '新建授权' });
  await fill(again);
  fireEvent.click(within(again).getByRole('button', { name: '核对授权' }));
  fireEvent.click(within(again).getByRole('button', { name: '确认授权' }));
  expect((await screen.findByRole('alert')).textContent).toContain('队列同意范围无效');
  expect(screen.getByRole('dialog', { name: '新建授权' })).toBeTruthy(); expect(screen.queryByText('已授权')).toBeNull(); expect(record).toHaveBeenCalledTimes(1);
});

test('确认按钮防重入，重复点击只提交一次', async () => {
  let release: (value: QueueConsentWindow) => void = () => {};
  const record = vi.fn(() => new Promise<QueueConsentWindow>(resolve => { release = resolve; }));
  window.xa = fixtureBridge({ queueConsentRead: vi.fn(async () => blank()), queueConsentRecord: record });
  await openPage();
  fireEvent.click(screen.getByRole('button', { name: '新建授权' }));
  const dialog = screen.getByRole('dialog', { name: '新建授权' });
  await fill(dialog);
  fireEvent.click(within(dialog).getByRole('button', { name: '核对授权' }));
  const confirm = within(dialog).getByRole('button', { name: '确认授权' });
  fireEvent.click(confirm); fireEvent.click(confirm);
  expect(record).toHaveBeenCalledTimes(1);
  release(blank());
  await waitFor(() => expect(screen.queryByRole('dialog', { name: '新建授权' })).toBeNull());
});

test('按项目显示授权和运行分类，刷新回读，不展示路径和原文', async () => {
  const read = vi.fn(async () => ({ enabled: false as const, activation: 'blocked' as const, networkAllowed: false, candidates, runs: [
    { id: 'run-1', project: 'alpha', taskId: 'TASK-001', kind: 'current' as const, state: 'executing' as const },
    { id: 'run-2', project: 'alpha', taskId: 'TASK-002', kind: 'wrapup' as const, state: 'reviewing' as const },
    { id: 'run-3', project: 'beta', taskId: 'TASK-003', kind: 'single' as const, state: 'planning' as const },
  ], records: [
    { id: 'live', at: new Date().toISOString(), scope: { projects: ['alpha'], concurrency: 1, attempts: 3, minutes: 60, writers: ['codex:high'], reviewers: ['codex-luna:high'], expires: future(), stopOnError: true as const },
      activation: { allowDraft: false, network: false, projects: [{ project: 'alpha', branch: 'main', base: alpha }] }, repos: '/hidden/alpha', fingerprint: 'f'.repeat(64), request: 'request-secret' },
    { id: 'legacy', at: new Date(Date.now() - 1000).toISOString(), scope: { projects: ['delta'], concurrency: 1, attempts: 1, minutes: 10, writers: ['codex:high'], reviewers: ['codex-luna:high'], expires: future(), stopOnError: true as const } },
    { id: 'expired', at: new Date(Date.now() - 2000).toISOString(), scope: { projects: ['gamma'], concurrency: 1, attempts: 1, minutes: 10, writers: ['codex:high'], reviewers: ['codex-luna:high'], expires: new Date(Date.now() - 1000).toISOString(), stopOnError: true as const },
      activation: { allowDraft: false, network: false, projects: [{ project: 'gamma', branch: 'main', base: alpha }] } },
  ] } as QueueConsentWindow));
  window.xa = fixtureBridge({ queueConsentRead: read });
  const view = queueView([...fixtureProjects(),
    { name: 'gamma', label: '丙', repo: '/hidden/gamma', archived: false, config: null },
    { name: 'delta', label: '丁', repo: '/hidden/delta', archived: false, config: null },
  ]);
  await openPage(view);
  expect(await screen.findByText(/当前授权/)).toBeTruthy(); expect(screen.getByText(/旧任务收尾/)).toBeTruthy(); expect(screen.getByText(/普通单次运行/)).toBeTruthy();
  expect(screen.getByText(/TASK-001/)).toBeTruthy(); expect(screen.getByText(/在干/)).toBeTruthy(); expect(screen.getAllByText('暂无运行').length).toBeGreaterThan(0);
  expect(screen.getAllByText('已授权').length).toBeGreaterThan(0); expect(screen.getAllByText('已到期').length).toBeGreaterThan(0);
  expect(screen.getByText('这份旧记录不能当作已授权。')).toBeTruthy();
  expect(document.body.innerHTML).not.toContain('/hidden'); expect(document.body.innerHTML).not.toContain('request-secret'); expect(document.body.innerHTML).not.toContain('f'.repeat(64)); expect(document.body.innerHTML).not.toContain(alpha);
  fireEvent.click(screen.getByRole('button', { name: '刷新' }));
  await waitFor(() => expect(read.mock.calls.length).toBeGreaterThanOrEqual(2));
});
