import { afterEach, expect, test, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import type { Settings as Values, SettingsPatch } from '../../app/shared/ipc.ts';
import { Settings } from '../../app/renderer/components/Settings.tsx';
import { fixtureBridge, fixtureView } from './fixtures.tsx';

afterEach(() => { cleanup(); localStorage.clear(); });

type Workers = Values['workers'];
// 假的设置存取：先记下每次保存，按约定“选手逐个整体替换”合并；hold 时保存一直挂着，由测试放行；reject 时保存被核心拒绝。
// persistOnReject：拒绝前已经写入当前配置，用来模拟落盘后的回包失败。reread 为 fail 时，打开页面之后的回读失败。
// holdRead：打开页面之后的第一次回读先挂起，由测试放行，用来卡住权威结果还没回来的那段。
function setup({ view = fixtureView(), workers, reject, hold, cursorStallMode, persistOnReject = false, reread, holdRead = false }: { view?: ReturnType<typeof fixtureView>; workers?: Workers; reject?: string; hold?: boolean; cursorStallMode?: Values['cursorStallMode']; persistOnReject?: boolean; reread?: 'fail'; holdRead?: boolean } = {}) {
  let current: Values = { keepAwake: true, notifications: true, appearance: 'system' as const, openAtLogin: false, storage: { slim: true, days: 14 }, limits: { maxRunning: 12, quotaStop: 80 as const }, workers: structuredClone(workers ?? view.settings.workers), networkAllowed: false, ...(cursorStallMode === undefined ? {} : { cursorStallMode }) };
  let reads = 0;
  const release: (() => void)[] = [], releaseRead: (() => void)[] = [];
  const apply = (patch: SettingsPatch) => { current = { ...current, ...patch, workers: { ...current.workers, ...patch.workers } }; return structuredClone(current); };
  const setSettings = vi.fn((patch: SettingsPatch) => {
    if (reject) {
      if (persistOnReject) apply(patch);
      return Promise.reject(new Error(reject));
    }
    return hold ? new Promise<Values>(resolve => release.push(() => resolve(apply(patch)))) : Promise.resolve(apply(patch));
  });
  const getSettings = vi.fn(async () => {
    reads += 1;
    if (reread === 'fail' && reads > 1) throw new Error('读不到设置。');
    if (holdRead && reads > 1 && releaseRead.length === 0) await new Promise<void>(resolve => releaseRead.push(resolve));
    return structuredClone(current);
  });
  window.xa = fixtureBridge({ getSettings, setSettings });
  render(<Settings close={() => {}} view={view} />);
  return { view, setSettings, getSettings, release, releaseRead };
}
const row = (who: string) => document.querySelector<HTMLElement>(`[data-who="${who}"]`)!;
const control = (who: string, name: string) => within(row(who)).getByRole('checkbox', { name }) as HTMLButtonElement;
const power = (who: string) => within(row(who)).getByRole('switch', { name: '启用' }) as HTMLButtonElement;
const on = (element: HTMLElement) => element.getAttribute('aria-checked') === 'true';
const names = (who: string) => [...row(who).querySelectorAll('[role=checkbox],[role=switch]')].map(item => item.getAttribute('aria-label'));
// 打开“选手与模型”这一页。
const ready = async () => { fireEvent.click(await screen.findByRole('tab', { name: '选手与模型' })); await screen.findByText(/关掉的不会被派活/); };
const all = ['medium', 'high', 'xhigh'];

test('按厂家分组（Codex、Grok、Cursor、Kimi、Claude Code、DeepSeek），组内一张对齐的表；表头只出现一次；强度只列能选的，快速版只在支持时出现', async () => {
  const view = fixtureView();
  view.roster[0].efforts = ['high', 'xhigh'];   // Codex 只能选高档、超高档，也没有快速版
  view.quota = [
    { name: 'Codex', icon: 'codex', plan: 'pro', at: null, bars: [{ label: '周额度', used: 31, reset: null }] },
    { name: 'Grok', icon: 'grok', plan: null, at: null, bars: [{ label: '本期额度', used: null, reset: null }] },
    { name: 'Cursor', icon: 'cursor', plan: 'pro', at: null, bars: [{ label: '自家模型池', used: 8, reset: null }, { label: '其他模型池', used: 47, reset: null }] },
  ];
  setup({ view }); await ready();
  // 分页：通用、选手与模型、看板颜色
  expect(within(screen.getByRole('tablist', { name: '设置分页' })).getAllByRole('tab').map(t => t.textContent)).toEqual(['通用', '项目', '无人看守', '选手与模型', '通知', '联网', '看板颜色', '接入 AI']);
  // 分组：按 roster 首次出现的顺序，Cursor 三个模型在同一组
  const groups = [...document.querySelectorAll<HTMLElement>('.setting-group')].filter(g => g.getAttribute('aria-label')); // 最上面的“派活限制”不是厂家组
  expect(groups.map(g => g.getAttribute('aria-label'))).toEqual(['Codex', 'Grok', 'Cursor', 'Kimi Code', 'Claude Code', 'DeepSeek']);
  expect(groups.map(g => [...g.querySelectorAll<HTMLElement>('[data-who]')].map(r => r.dataset.who))).toEqual([['codex', 'codex-luna'], ['grok'], ['cursor-grok', 'cursor-opus', 'cursor-sonnet'], ['kimi'], ['claude-opus', 'claude-sonnet'], ['deepseek', 'deepseek-flash']]);
  // 组头：厂家小图标 + 名字；右边淡色写套餐和用得最多的池；查不到就不写用量
  expect(groups.map(g => g.querySelector('.setting-group-head > span:nth-child(2)')!.textContent)).toEqual(['Codex', 'Grok', 'Cursor', 'Kimi Code', 'Claude Code', 'DeepSeek']);
  // DeepSeek 按用量扣自己的余额，简单版不查，组头不写用量
  expect(groups.map(g => g.querySelector('.wk-quota')!.textContent)).toEqual(['pro · 本周用了 31%', '', 'pro · 其他池用了 47%', '', '', '']);
  expect(groups.every(g => g.querySelector('.setting-group-head img,.setting-group-head .mono-mark'))).toBe(true);
  // 表头只有一份，六列；每一行也是六格，列才对得齐
  const header = document.querySelectorAll('.wk-cols');
  expect(header).toHaveLength(1);
  expect([...header[0].children].map(c => c.textContent)).toEqual(['模型', '中档', '高档', '超高档', '快速版', '启用']);
  expect(header[0].children[4].getAttribute('title')).toBe('同一个模型，跑在更快的机器上，额度按两倍扣');
  for (const r of document.querySelectorAll('[data-who]')) expect(r.children).toHaveLength(6);
  // 不再有浏览器自带的方形勾选框，也没有每行三行的旧写法
  expect(document.querySelector('input[type="checkbox"]')).toBeNull();
  expect(document.querySelector('.ident')).toBeNull();
  // 模型行只写模型名，厂家图标已经在组头，不在每行重复。
  expect(row('codex').querySelector('.wk-model')!.textContent).toBe('模型');
  expect(row('cursor-opus').querySelector('.wk-model')!.textContent).toBe('Opus');
  expect(row('cursor-opus').querySelector('.wk-model img,.wk-model .mono-mark')).toBeNull();
  expect(row('cursor-grok').querySelector('.wk-model img,.wk-model .mono-mark')).toBeNull();
  expect(row('codex').querySelector('.wk-model img,.wk-model .mono-mark')).toBeNull();
  expect(row('grok').querySelector('.wk-model img,.wk-model .mono-mark')).toBeNull();
  // 每行的控件
  expect(names('codex')).toEqual(['高档', '超高档', '启用']);
  expect(names('grok')).toEqual(['中档', '高档', '超高档', '快速版', '启用']);
  expect(names('cursor-sonnet')).toEqual(['中档', '高档', '超高档', '启用']);
  // 强度列固定：Codex 没有“中档”时，那一格是空的，“高档”仍在第三格
  expect(row('codex').children[1].children).toHaveLength(0);
  expect(row('codex').children[2].getAttribute('aria-label')).toBe('高档');
  expect(row('cursor-sonnet').children[4].children).toHaveLength(0);     // 不支持快速版：空格，不写字
  expect(row('cursor-sonnet').children[4].textContent).toBe('');
  // 全开时所有强度都勾着，快速版按存的值；控件是勾选点和开关
  expect(control('grok', '中档').getAttribute('role')).toBe('checkbox');
  expect(on(control('grok', '中档'))).toBe(true); expect(on(control('grok', '快速版'))).toBe(true);
  expect(on(power('grok'))).toBe(true);
});

test('没有选手名单时不画“选手与模型”这一页（设置其余部分照常）', async () => {
  window.xa = fixtureBridge(); render(<Settings close={() => {}} />);
  await screen.findByLabelText('系统通知');
  expect(within(screen.getByRole('tablist', { name: '设置分页' })).getAllByRole('tab').map(t => t.textContent)).toEqual(['通用', '通知', '联网', '看板颜色', '接入 AI']);
});

test('关掉、打开、改强度、开关快速版，都发出这位选手的整份设置', async () => {
  const { setSettings } = setup(); await ready();
  const grok = (patch: object) => ({ workers: { 'cursor-grok': { enabled: true, efforts: all, fast: true, ...patch } } });
  fireEvent.click(power('cursor-grok'));
  await waitFor(() => expect(setSettings).toHaveBeenLastCalledWith(grok({ enabled: false })));
  fireEvent.click(power('cursor-grok'));
  await waitFor(() => expect(setSettings).toHaveBeenLastCalledWith(grok({ enabled: true })));
  fireEvent.click(control('cursor-grok', '中档'));
  await waitFor(() => expect(setSettings).toHaveBeenLastCalledWith(grok({ efforts: ['high', 'xhigh'] })));
  fireEvent.click(control('cursor-grok', '中档'));   // 再勾回来：始终按 中档→高档→超高档 排好
  await waitFor(() => expect(setSettings).toHaveBeenLastCalledWith(grok({ efforts: all })));
  fireEvent.click(control('cursor-grok', '快速版'));
  await waitFor(() => expect(setSettings).toHaveBeenLastCalledWith(grok({ fast: false })));
  await waitFor(() => expect(on(control('cursor-grok', '快速版'))).toBe(false));
  fireEvent.click(control('cursor-grok', '快速版'));
  await waitFor(() => expect(setSettings).toHaveBeenLastCalledWith(grok({ fast: true })));
  expect(setSettings).toHaveBeenCalledTimes(6);
  for (const call of setSettings.mock.calls) expect(Object.keys(call[0])).toEqual(['workers']);   // 一次只带 workers，不夹带别的项
});

test('保存中来的多项改动合并成一次再存，选手之间互不覆盖', async () => {
  const { setSettings, release } = setup({ hold: true }); await ready();
  fireEvent.click(power('grok'));
  expect(setSettings).toHaveBeenCalledTimes(1);
  fireEvent.click(control('cursor-opus', '快速版')); fireEvent.click(control('cursor-opus', '高档')); fireEvent.click(control('codex', '超高档'));
  expect(setSettings).toHaveBeenCalledTimes(1);                                   // 保存没完成前不再发
  expect(power('grok').disabled).toBe(false);                                     // 不禁用整组
  expect(on(control('cursor-opus', '高档'))).toBe(false);                         // 界面先显示新值
  await act(async () => release[0]());
  await waitFor(() => expect(setSettings).toHaveBeenCalledTimes(2));
  expect(setSettings.mock.calls[1][0]).toEqual({ workers: {
    'cursor-opus': { enabled: true, efforts: ['medium', 'xhigh'], fast: false },
    codex: { enabled: true, efforts: ['medium', 'high'], fast: false },
  } });
  await act(async () => release[1]());
  expect(on(power('grok'))).toBe(false);
  expect(on(control('cursor-opus', '高档'))).toBe(false);
});

test('最后一位开着的选手不能关：开关点不了，悬停说明原因；有人重新打开后又能关', async () => {
  const { setSettings } = setup(); await ready();
  for (const who of ['codex', 'codex-luna', 'grok', 'cursor-grok', 'cursor-opus', 'kimi', 'deepseek', 'deepseek-flash']) {
    expect(power(who).getAttribute('aria-disabled')).toBeNull();
    fireEvent.click(power(who));
    await waitFor(() => expect(on(power(who))).toBe(false));
  }
  expect(setSettings).toHaveBeenCalledTimes(8);
  const last = power('cursor-sonnet');
  expect(on(last)).toBe(true); expect(last.getAttribute('aria-disabled')).toBe('true'); expect(last.title).toBe('至少要留一位选手');
  fireEvent.click(last);
  expect(setSettings).toHaveBeenCalledTimes(8); expect(on(last)).toBe(true);
  for (const who of ['codex', 'grok']) expect(power(who).hasAttribute('title')).toBe(false);
  fireEvent.click(power('codex'));
  await waitFor(() => expect(on(power('codex'))).toBe(true));
  await waitFor(() => expect(power('cursor-sonnet').getAttribute('aria-disabled')).toBeNull());   // 有两位开着，最后一位的锁解开
  expect(power('cursor-sonnet').hasAttribute('title')).toBe(false);
  expect(power('codex').getAttribute('aria-disabled')).toBeNull();
});

test('每位选手至少留一种强度：最后一个勾不能取消，悬停说明原因', async () => {
  const workers = fixtureView().settings.workers; workers.grok.efforts = ['high'];
  const { setSettings } = setup({ workers }); await ready();
  const only = control('grok', '高档');
  expect(on(only)).toBe(true); expect(only.getAttribute('aria-disabled')).toBe('true'); expect(only.title).toBe('至少要留一种强度');
  fireEvent.click(only);
  expect(setSettings).not.toHaveBeenCalled(); expect(on(only)).toBe(true);
  expect(control('grok', '中档').hasAttribute('aria-disabled')).toBe(false);
  expect(control('codex', '高档').hasAttribute('aria-disabled')).toBe(false);   // 别的选手不受影响
  fireEvent.click(control('grok', '中档'));
  await waitFor(() => expect(setSettings).toHaveBeenLastCalledWith({ workers: { grok: { enabled: true, efforts: ['medium', 'high'], fast: true } } }));
  await waitFor(() => expect(control('grok', '高档').hasAttribute('aria-disabled')).toBe(false));   // 有两个勾，锁解开
  fireEvent.click(control('grok', '中档'));
  await waitFor(() => expect(setSettings).toHaveBeenLastCalledWith({ workers: { grok: { enabled: true, efforts: ['high'], fast: true } } }));
  await waitFor(() => expect(control('grok', '高档').getAttribute('aria-disabled')).toBe('true'));
});

test('关掉的模型：整行变淡，强度和快速版点不动、保留原值；重新打开后还原', async () => {
  const workers = fixtureView().settings.workers; workers['cursor-opus'] = { enabled: false, efforts: ['high'], fast: true };
  const { setSettings } = setup({ workers }); await ready();
  const grey = () => ['中档', '高档', '超高档', '快速版'].map(name => control('cursor-opus', name));
  expect(grey().every(c => c.disabled)).toBe(true);
  expect(grey().map(on)).toEqual([false, true, false, true]);
  expect(row('cursor-opus').dataset.off).toBe('true'); expect(power('cursor-opus').disabled).toBe(false);   // 开关本身还能点
  expect(control('cursor-grok', '中档').disabled).toBe(false);                                            // 别的模型照常
  fireEvent.click(grey()[1]); fireEvent.click(grey()[3]);                                                  // 灰的点不动
  expect(setSettings).not.toHaveBeenCalled();
  fireEvent.click(power('cursor-opus'));
  await waitFor(() => expect(setSettings).toHaveBeenCalledWith({ workers: { 'cursor-opus': { enabled: true, efforts: ['high'], fast: true } } }));
  await waitFor(() => expect(grey().some(c => c.disabled)).toBe(false));
  expect(grey().map(on)).toEqual([false, true, false, true]); expect(row('cursor-opus').dataset.off).toBeUndefined();
  fireEvent.click(power('cursor-opus'));   // 关的时候也带着原值，不会把强度重置
  await waitFor(() => expect(setSettings).toHaveBeenLastCalledWith({ workers: { 'cursor-opus': { enabled: false, efforts: ['high'], fast: true } } }));
});

test('保存失败：退回原值，并在这一页顶部用一句话写原因；下一次保存成功后提示消失', async () => {
  const { setSettings } = setup({ reject: "Error invoking remote method 'xa:settings-set': Error: 主人只允许 Grok 用高档。" });
  await ready();
  fireEvent.click(power('grok')); fireEvent.click(control('grok', '中档'));
  expect(on(power('grok'))).toBe(false);   // 先显示新值
  const alert = await screen.findByRole('alert');
  expect(alert.textContent).toBe('没能保存：主人只允许 Grok 用高档。');
  expect(alert.nextElementSibling!.textContent).toContain('关掉的不会被派活');   // 写在这一页的最顶部
  expect(screen.getAllByRole('alert')).toHaveLength(1);
  expect(on(power('grok'))).toBe(true);                                        // 都退回原值
  expect(on(control('grok', '中档'))).toBe(true); expect(row('grok').dataset.off).toBeUndefined();
  expect(setSettings).toHaveBeenCalledTimes(1);
  setSettings.mockImplementation(async patch => ({ keepAwake: true, notifications: true, appearance: 'system' as const, openAtLogin: false, storage: { slim: true, days: 14 as const }, limits: { maxRunning: 12, quotaStop: 80 as const }, workers: { ...fixtureView().settings.workers, ...patch.workers }, networkAllowed: false }));
  fireEvent.click(control('cursor-grok', '快速版'));
  await waitFor(() => expect(screen.queryByRole('alert')).toBeNull());
  await waitFor(() => expect(on(control('cursor-grok', '快速版'))).toBe(false));
});

test('别项保存失败，原因写在最上面（各页都看得到），不写成选手的提示', async () => {
  const { setSettings } = setup({ reject: '磁盘满了。' });
  fireEvent.click(await screen.findByLabelText('系统通知'));
  const alert = await screen.findByRole('alert');
  expect(alert.textContent).toBe('保存失败：磁盘满了。');
  expect(setSettings).toHaveBeenCalledWith({ notifications: false });
  expect(screen.getByLabelText('系统通知').getAttribute('aria-checked')).toBe('true');
  fireEvent.click(screen.getByRole('tab', { name: '选手与模型' }));
  expect(screen.getAllByRole('alert')).toHaveLength(1);   // 换到选手页，同一条提示仍在页面最上面
});

const leadView = (lead: NonNullable<ReturnType<typeof fixtureView>['leadChoices']>) => ({ ...fixtureView(), leadChoices: lead });
const luna = { who: 'codex-luna', effort: 'high' as const, name: 'Codex · Luna', model: 'GPT-6 Luna' };
const leadOptions = [
  { who: 'codex', name: 'Codex', model: 'GPT-6 Astra', efforts: ['high' as const], fast: false },
  { who: 'claude-opus', name: 'Claude Code · Opus', model: 'Claude Opus 5.5', efforts: ['medium' as const, 'high' as const], fast: false },
];

test('旧视图没有缺省负责人投影时，选手页不另画这一行', async () => {
  setup(); await ready();
  expect(screen.queryByRole('combobox', { name: '缺省自动负责人' })).toBeNull();
});

test('缺省自动负责人可选已核对的型号和强度，保存与清空走原设置桥', async () => {
  const view = leadView({ value: null, warning: null, saved: null, options: leadOptions });
  const { setSettings } = setup({ view }); await ready();
  const select = screen.getByRole('combobox', { name: '缺省自动负责人' }) as HTMLSelectElement;
  expect(select.value).toBe('');
  expect([...select.options].map(option => option.textContent)).toEqual(['未设置', 'GPT-6 Astra · 高档', 'Claude Opus 5.5 · 中档', 'Claude Opus 5.5 · 高档']);
  fireEvent.change(select, { target: { value: 'claude-opus:medium' } });
  await waitFor(() => expect(setSettings).toHaveBeenLastCalledWith({ defaultLead: 'claude-opus:medium' }));
  expect(select.value).toBe('claude-opus:medium');
  fireEvent.change(select, { target: { value: '' } });
  await waitFor(() => expect(setSettings).toHaveBeenLastCalledWith({ defaultLead: null }));
  expect(select.value).toBe('');
});

test('下架和不可用都保留原型号与强度；刷新视图后警告跟着变', async () => {
  const saved = { value: 'codex-luna:high', warning: null, saved: luna, options: [...leadOptions, { who: 'codex-luna', name: luna.name, model: luna.model, efforts: ['high' as const], fast: false }] };
  window.xa = fixtureBridge();
  const component = render(<Settings close={() => {}} view={leadView(saved)} />);
  await ready();
  expect(screen.queryByText('已下架，请重选')).toBeNull();
  expect(screen.queryByText('已不可用，请重选')).toBeNull();
  component.rerender(<Settings close={() => {}} view={leadView({ ...saved, warning: 'gone', options: leadOptions })} />);
  expect(screen.getByText('已下架，请重选').className).toContain('chip-warn');
  const gone = screen.getByRole('combobox', { name: '缺省自动负责人' }) as HTMLSelectElement;
  expect(gone.value).toBe('codex-luna:high');
  expect([...gone.options].some(option => option.textContent === 'GPT-6 Luna · 高档')).toBe(true);
  expect([...gone.options].some(option => option.value === 'claude-opus:high')).toBe(true);
  expect([...gone.options].filter(option => option.value === 'codex-luna:high')).toHaveLength(1);
  component.rerender(<Settings close={() => {}} view={leadView({ ...saved, warning: 'unavailable', options: leadOptions })} />);
  expect(screen.queryByText('已下架，请重选')).toBeNull();
  expect(screen.getByText('已不可用，请重选').className).toContain('chip-warn');
  expect((screen.getByRole('combobox', { name: '缺省自动负责人' }) as HTMLSelectElement).value).toBe('codex-luna:high');
});

test('缺省自动负责人保存失败时退回上次的选择，并在页面上写明原因', async () => {
  const saved = { value: 'codex-luna:high', warning: null, saved: luna, options: [...leadOptions, { who: 'codex-luna', name: luna.name, model: luna.model, efforts: ['high' as const], fast: false }] };
  const { setSettings } = setup({ view: leadView(saved), reject: '强度不可用。' });
  await ready();
  fireEvent.change(screen.getByRole('combobox', { name: '缺省自动负责人' }), { target: { value: 'codex:high' } });
  expect((await screen.findByRole('alert')).textContent).toBe('保存失败：强度不可用。');
  await waitFor(() => expect((screen.getByRole('combobox', { name: '缺省自动负责人' }) as HTMLSelectElement).value).toBe('codex-luna:high'));
  expect(setSettings).toHaveBeenCalledWith({ defaultLead: 'codex:high' });
});

const stall = () => screen.getByRole('combobox', { name: 'Cursor 停滞处理' }) as HTMLSelectElement;

test('Cursor 停滞处理缺省关，三档按顺序保存，试行档写明未经校准，界面没有时长输入', async () => {
  const { setSettings } = setup(); await ready();
  const select = stall();
  expect(select.value).toBe('off');
  expect([...select.options].map(option => option.textContent)).toEqual(['关', '只警告并记录', '试行自动停手']);
  expect(select.closest('.setting-note, .setting-row')!.textContent).toContain('从下一次开始的 Cursor 执行生效。');
  expect(screen.queryByText('未经真实校准。停手后保留报告和改动，交负责人处理。')).toBeNull();
  expect(select.closest('.setting-row')!.querySelector('input, textarea')).toBeNull();
  fireEvent.change(select, { target: { value: 'warn' } });
  await waitFor(() => expect(setSettings).toHaveBeenLastCalledWith({ cursorStallMode: 'warn' }));
  expect(screen.queryByText('未经真实校准。停手后保留报告和改动，交负责人处理。')).toBeNull();
  fireEvent.change(select, { target: { value: 'trial-stop' } });
  await waitFor(() => expect(setSettings).toHaveBeenLastCalledWith({ cursorStallMode: 'trial-stop' }));
  expect(screen.getByText('未经真实校准。停手后保留报告和改动，交负责人处理。')).toBeTruthy();
  fireEvent.change(select, { target: { value: 'off' } });
  await waitFor(() => expect(setSettings).toHaveBeenLastCalledWith({ cursorStallMode: 'off' }));
  expect(screen.queryByText('未经真实校准。停手后保留报告和改动，交负责人处理。')).toBeNull();
});

test('Cursor 停滞处理沿用保存队列，保存中的后一次改动随后送出', async () => {
  const { setSettings, release } = setup({ hold: true }); await ready();
  fireEvent.change(stall(), { target: { value: 'warn' } });
  fireEvent.change(stall(), { target: { value: 'trial-stop' } });
  expect(setSettings).toHaveBeenCalledTimes(1);
  expect(setSettings.mock.calls[0][0]).toEqual({ cursorStallMode: 'warn' });
  expect(stall().value).toBe('trial-stop');
  await act(async () => release[0]());
  await waitFor(() => expect(setSettings).toHaveBeenCalledTimes(2));
  expect(setSettings.mock.calls[1][0]).toEqual({ cursorStallMode: 'trial-stop' });
});

test('Cursor 停滞处理保存失败时退回上次档位，并写明原因', async () => {
  const { setSettings } = setup({ cursorStallMode: 'warn', reject: '磁盘满了。' });
  await ready();
  expect(stall().value).toBe('warn');
  fireEvent.change(stall(), { target: { value: 'trial-stop' } });
  expect((await screen.findByRole('alert')).textContent).toBe('保存失败：磁盘满了。');
  await waitFor(() => expect(stall().value).toBe('warn'));
  expect(screen.queryByText('未经真实校准。停手后保留报告和改动，交负责人处理。')).toBeNull();
  expect(setSettings).toHaveBeenCalledWith({ cursorStallMode: 'trial-stop' });
});

test('Cursor 停滞处理已落盘但回包失败时回读实际档位，并保留试行提醒', async () => {
  const { setSettings, getSettings } = setup({ persistOnReject: true, reject: '刷新失败。' });
  await ready();
  expect(stall().value).toBe('off');
  const reads = getSettings.mock.calls.length;
  fireEvent.change(stall(), { target: { value: 'trial-stop' } });
  expect((await screen.findByRole('alert')).textContent).toBe('保存失败：刷新失败。');
  await waitFor(() => expect(stall().value).toBe('trial-stop'));
  expect(screen.getByText('未经真实校准。停手后保留报告和改动，交负责人处理。')).toBeTruthy();
  expect(stall().disabled).toBe(false);
  expect([...stall().options].map(option => option.textContent)).toEqual(['关', '只警告并记录', '试行自动停手']);
  expect(setSettings).toHaveBeenCalledTimes(1);
  expect(setSettings).toHaveBeenCalledWith({ cursorStallMode: 'trial-stop' });
  expect(getSettings).toHaveBeenCalledTimes(reads + 1);
});

test('Cursor 停滞处理保存失败且读不到档位时说明未确认，不把旧档显示成已确认', async () => {
  const { setSettings, getSettings } = setup({ reread: 'fail', reject: '刷新失败。' });
  await ready();
  expect(stall().value).toBe('off');
  const reads = getSettings.mock.calls.length;
  fireEvent.change(stall(), { target: { value: 'trial-stop' } });
  expect((await screen.findByRole('alert')).textContent).toBe('无法确认当前档位，请关掉设置后重试');
  await waitFor(() => expect(stall().disabled).toBe(true));
  expect(stall().value).not.toBe('off');
  expect(screen.queryByText('未经真实校准。停手后保留报告和改动，交负责人处理。')).toBeNull();
  expect(screen.queryByText('保存失败：刷新失败。')).toBeNull();
  expect([...stall().options].map(option => option.textContent)).toEqual(['关', '只警告并记录', '试行自动停手']);
  expect(setSettings).toHaveBeenCalledTimes(1);
  expect(setSettings).toHaveBeenCalledWith({ cursorStallMode: 'trial-stop' });
  expect(getSettings).toHaveBeenCalledTimes(reads + 1);
});

test('权威回读未完成时再改档位，恢复后的无关保存不会带上停手模式', async () => {
  const { setSettings, getSettings, releaseRead } = setup({ reject: '刷新失败。', holdRead: true });
  await ready();
  const reads = getSettings.mock.calls.length;
  fireEvent.change(stall(), { target: { value: 'trial-stop' } });
  await waitFor(() => expect(getSettings).toHaveBeenCalledTimes(reads + 1));
  await waitFor(() => expect(stall().disabled).toBe(true));
  expect(document.querySelector('fieldset.settings')!.hasAttribute('disabled')).toBe(true);
  fireEvent.change(stall(), { target: { value: 'warn' } });
  expect(stall().value).toBe('trial-stop');
  expect(setSettings).toHaveBeenCalledTimes(1);
  expect(setSettings.mock.calls[0][0]).toEqual({ cursorStallMode: 'trial-stop' });
  await act(async () => releaseRead[0]());
  expect((await screen.findByRole('alert')).textContent).toBe('保存失败：刷新失败。');
  await waitFor(() => expect(stall().value).toBe('off'));
  expect(stall().disabled).toBe(false);
  expect(document.querySelector('fieldset.settings')!.hasAttribute('disabled')).toBe(false);
  expect(screen.queryByText('未经真实校准。停手后保留报告和改动，交负责人处理。')).toBeNull();
  expect(getSettings).toHaveBeenCalledTimes(reads + 1);
  fireEvent.change(screen.getByRole('combobox', { name: '同时最多跑' }), { target: { value: '4' } });
  await waitFor(() => expect(setSettings).toHaveBeenCalledTimes(2));
  expect(setSettings.mock.calls[1][0]).toEqual({ limits: { maxRunning: 4, quotaStop: 80 } });
  expect(setSettings.mock.calls.filter(([patch]) => Object.hasOwn(patch, 'cursorStallMode'))).toEqual([[{ cursorStallMode: 'trial-stop' }]]);
});
