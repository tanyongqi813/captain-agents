import { afterEach, expect, test, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { RenderErrorBoundary } from '../../app/renderer/ui/RenderErrorBoundary.tsx';
import { App } from '../../app/renderer/App.tsx';
import { fixtureBridge, fixtureView } from './fixtures.tsx';

afterEach(() => { cleanup(); localStorage.clear(); });

const LEAK = '读取失败 /Users/me/.xagents/credentials.json sk-live-secret-token';
let crash = false;
function Boom() {
  if (crash) throw new Error(LEAK);
  return <App />;
}

test('注入渲染异常后只显示中文恢复入口，重新读取不改设置', async () => {
  crash = true;
  const getView = vi.fn(async () => fixtureView());
  const setSettings = vi.fn();
  const modelsKeep = vi.fn();
  window.xa = fixtureBridge({ getView, setSettings, modelsKeep });
  const errors = vi.spyOn(console, 'error').mockImplementation(() => {});
  try {
    render(<RenderErrorBoundary><Boom /></RenderErrorBoundary>);
    expect((await screen.findByRole('alert')).textContent).toBe('界面没能显示出来。已经保存的设置还在。');
    const button = screen.getByRole('button', { name: '重新读取' }) as HTMLButtonElement;
    expect(button.disabled).toBe(false);
    const page = document.body.textContent ?? '';
    expect(page).not.toContain('sk-live-secret-token');
    expect(page).not.toContain('/Users/me/.xagents');
    expect(page).not.toContain('credentials.json');
    expect(page).not.toContain(LEAK);
    expect(getView).not.toHaveBeenCalled();
    expect(setSettings).not.toHaveBeenCalled();
    expect(modelsKeep).not.toHaveBeenCalled();
    crash = false;
    fireEvent.click(button);
    await screen.findByText('现在没有在跑的活');
    await waitFor(() => expect(getView).toHaveBeenCalledTimes(1));
    expect(screen.queryByText('界面没能显示出来')).toBeNull();
    expect(setSettings).not.toHaveBeenCalled();
    expect(modelsKeep).not.toHaveBeenCalled();
  } finally {
    crash = false;
    errors.mockRestore();
  }
});
