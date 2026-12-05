import { afterEach, expect, test, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { Settings } from '../../app/renderer/components/Settings.tsx';
import type { ChannelProbeView } from '../../app/shared/ipc.ts';
import { fixtureBridge } from './fixtures.tsx';

afterEach(() => { cleanup(); localStorage.clear(); vi.restoreAllMocks(); });

test('默认不跑；取消不调用；重复确认只提交一次，结果不显示路径或令牌', async () => {
  let release!: (view: ChannelProbeView) => void;
  const pending = new Promise<ChannelProbeView>(resolve => { release = resolve; });
  const channelProbe = vi.fn(() => pending);
  window.xa = fixtureBridge({ channelProbe });
  render(<Settings close={() => {}} />);
  const open = await screen.findByRole('button', { name: '运行探测' });
  expect(screen.queryByText('正在探测')).toBeNull();
  fireEvent.click(open);
  expect(screen.getByText('运行一次离线探测？只读临时样例，不调用真实选手。')).toBeTruthy();
  fireEvent.click(screen.getByRole('button', { name: '先不改' }));
  expect(channelProbe).not.toHaveBeenCalled();
  fireEvent.click(screen.getByRole('button', { name: '运行探测' }));
  const confirm = screen.getByRole('button', { name: '运行一次' });
  fireEvent.click(confirm);
  fireEvent.click(confirm);
  expect(channelProbe).toHaveBeenCalledTimes(1);
  expect(channelProbe).toHaveBeenCalledWith({ confirmed: true });
  expect(screen.getByText('正在探测').className).toContain('chip-acc');
  expect((screen.getByRole('button', { name: '运行探测' }) as HTMLButtonElement).disabled).toBe(true);
  release({ outcome: 'success', firstEventMs: 4, resultMs: 6, command: 'cursor', token: 'secret-token', path: '/tmp/secret' } as ChannelProbeView & { command: string; token: string; path: string });
  expect((await screen.findByText('已通过')).className).toContain('chip-ok');
  expect(screen.getByText(/首个事件 4 毫秒，结果 6 毫秒/)).toBeTruthy();
  expect(document.body.textContent).not.toContain('secret-token');
  expect(document.body.textContent).not.toContain('/tmp/secret');
  expect(document.body.textContent).not.toContain('cursor');
});

test('失败和超时只显示短说明', async () => {
  const channelProbe = vi.fn()
    .mockResolvedValueOnce({ outcome: 'failed', firstEventMs: 1, resultMs: 2 })
    .mockRejectedValueOnce(new Error('EPERM /Users/a/.xagents/secret'))
    .mockResolvedValueOnce({ outcome: 'timeout', firstEventMs: null, resultMs: null });
  window.xa = fixtureBridge({ channelProbe });
  render(<Settings close={() => {}} />);
  const start = async () => {
    fireEvent.click(await screen.findByRole('button', { name: '运行探测' }));
    fireEvent.click(screen.getByRole('button', { name: '运行一次' }));
  };
  await start();
  expect((await screen.findByText('失败')).className).toContain('chip-bad');
  expect(screen.getByText(/这次没能完成启动、读取或退出。/)).toBeTruthy();
  expect(screen.queryByText(/首个事件/)).toBeNull();
  await start();
  expect(await screen.findByText(/这次没能完成启动、读取或退出。/)).toBeTruthy();
  expect(document.body.textContent).not.toContain('/Users');
  await start();
  expect((await screen.findByText('超时')).className).toContain('chip-warn');
  expect(screen.getByText(/这一次超过了时限。/)).toBeTruthy();
});
