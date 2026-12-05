import { vi } from 'vitest';
import { effectiveWorkers } from '../../src/core/policy.ts';
import { whos, spec, allowedEfforts, supportsFast } from '../../src/core/roster.ts';
import type { XaBridge } from '../../app/shared/ipc.ts';
import type { View, ViewJob } from '../../src/core/view-types.ts';
import type { ConnectStatus } from '../../src/core/intro.ts';
// 缺省选手设置，直接用核心算出来的，不另写一份。
const workerPolicies = effectiveWorkers(undefined);
export const fixtureView = (): View => ({
  settings: { keepAwake: true, notifications: true, storage: { slim: true, days: 14 }, limits: { maxRunning: 12, quotaStop: 80 }, workers: structuredClone(workerPolicies), networkAllowed: false },
  storage: { slimmedJobs: 0, freedBytes: 0, due: 0 },
  dashboard: [],
  unlisted: [],
  roster: whos.map(who => ({ who, name: spec(who).name, model: spec(who).shown, efforts: allowedEfforts(who), fastSupported: supportsFast(who) })),
  updated: new Date().toISOString(),
  selfcheck: {
    ok: true,
    at: null,
    note: '自检通过'
  },
  quota: [],
  quotaAt: null,
  stats: [],
  profiles: [],
  workers: {
    codex: {
      name: 'Codex',
      model: '模型',
      icon: 'codex'
    },
    'codex-luna': {
      name: 'Codex · Luna',
      model: '模型',
      icon: 'codex'
    },
    grok: {
      name: 'Grok',
      model: '模型',
      icon: 'grok'
    },
    'cursor-grok': {
      name: 'Cursor',
      model: 'Grok',
      icon: 'cursor',
      badge: 'grok'
    },
    'cursor-opus': {
      name: 'Cursor',
      model: 'Opus',
      icon: 'cursor',
      badge: 'claude'
    },
    'cursor-sonnet': {
      name: 'Cursor',
      model: 'Sonnet',
      icon: 'cursor',
      badge: 'claude'
    },
    kimi: {
      name: 'Kimi Code',
      model: 'K2.8 Preview',
      icon: 'kimi'
    },
    'claude-opus': {
      name: 'Claude Code · Opus',
      model: 'Claude Opus 5.5',
      icon: 'claude'
    },
    'claude-sonnet': {
      name: 'Claude Code · Sonnet',
      model: 'Claude Sonnet 5.5',
      icon: 'claude'
    },
    deepseek: {
      name: 'DeepSeek',
      model: '模型',
      icon: 'deepseek'
    },
    'deepseek-flash': {
      name: 'DeepSeek · Flash',
      model: '模型',
      icon: 'deepseek'
    }
  },
  projects: [],
  plans: {},
  jobs: [],
  batches: [],
  teams: [],
  chats: [],
  models: { at: null, channels: [] },
});
export const fixtureJob = (id: string, extra: Partial<ViewJob> = {}): ViewJob => ({
  id,
  summary: '给主人看的任务说明',
  network: false,
  redo: null,
  timing: null,
  sleeps: [],
  comments: [],
  batch: '',
  project: '默认项目',
  who: 'codex',
  model: '模型',
  effort: 'high',
  kind: '实现',
  title: id,
  state: 'done',
  base: 'base',
  started: new Date(Date.now() - 60000).toISOString(),
  ended: new Date().toISOString(),
  seconds: 60,
  typical: null,
  check: null, checkSkipped: null,
  decision: null,
  realCheck: null,
  rating: null,
  plan: null,
  termination: null,
  activity: [],
  ...extra
});
// 接入 AI 的四家状态（界面测试用）。
export const connectFixture = (): ConnectStatus[] => [
  { ai: 'claude', name: 'Claude', state: 'on', note: '写在 ~/.claude/rules/xagents.md', files: ['~/.claude/rules/xagents.md'] },
  { ai: 'codex', name: 'Codex', state: 'off', note: '会写进 ~/.codex/AGENTS.md 末尾', files: ['~/.codex/AGENTS.md'] },
  { ai: 'grok', name: 'Grok', state: 'on', note: '和 Claude 共用一份规矩', files: ['~/.claude/rules/xagents.md'], sharedWith: 'claude' },
  { ai: 'cursor', name: 'Cursor', state: 'off', note: '会写进 ~/.cursor/rules/xagents.mdc（只对家目录下的项目生效）', files: ['~/.cursor/rules/xagents.mdc'] },
  { ai: 'dsh', name: 'DeepSeek Harness', state: 'off', note: '会写进 ~/.dsh/AGENTS.md 末尾（它跑 xagents 时要你点批准）', files: ['~/.dsh/AGENTS.md'] },
];
export const fixtureBridge = (extra: Partial<XaBridge> = {}): XaBridge => ({
  queueConsentRead: vi.fn(async () => ({ enabled: false as const, activation: 'blocked' as const, records: [], candidates: [], runs: [], networkAllowed: false })),
  queueConsentRecord: vi.fn(async () => { throw new Error('队列同意测试未配置。'); }),
  queueConsentPause: vi.fn(async () => { throw new Error('队列同意暂停测试未配置。'); }),
  queueConsentRevoke: vi.fn(async () => { throw new Error('队列同意撤销测试未配置。'); }),
  feishuStatus: vi.fn(async () => ({ connected: false, protected: true, pending: 0, lastSuccess: null, deliveryIssue: null })),
  feishuConnect: vi.fn(async () => ({ connected: true, protected: true, pending: 0, lastSuccess: null, deliveryIssue: null })),
  feishuTest: vi.fn(async () => ({ connected: true, protected: true, pending: 0, lastSuccess: null, deliveryIssue: null })),
  feishuDisconnect: vi.fn(async () => ({ connected: false, protected: true, pending: 0, lastSuccess: null, deliveryIssue: null })),
  cliStatus: vi.fn(async () => 'unavailable' as const), cliInstall: vi.fn(async () => 'installed' as const),
  isolationFix: vi.fn(async () => {}),
  places: vi.fn(async () => ({ app: 'C:\\Apps\\captain-agents', data: 'C:\\Users\\me\\.xagents' })), openPlace: vi.fn(async () => {}),
  appInfo: vi.fn(async () => ({ version: '0.1.0', update: { phase: 'off' as const, reason: '这个版本不带在线更新' }, autoCheck: true })),
  onUpdate: () => () => {}, updateCheck: vi.fn(async () => ({ phase: 'off' as const, reason: '这个版本不带在线更新' })),
  updateDownload: vi.fn(async () => {}), updateRestart: vi.fn(async () => {}),
  setAutoUpdateCheck: vi.fn(async on => ({ version: '0.1.0', update: { phase: 'off' as const, reason: '这个版本不带在线更新' }, autoCheck: on })),
  refreshQuota: vi.fn(async () => {}), copyIntro: vi.fn(async () => {}),
  connectStatus: vi.fn(async () => connectFixture()), connect: vi.fn(async () => connectFixture()), disconnect: vi.fn(async () => connectFixture()),
  decide: vi.fn(async () => {}), comment: vi.fn(async () => {}), redo: vi.fn(async () => {}), stop: vi.fn(async () => {}),
  chatCreate: vi.fn(async () => 'test-chat'), chatSay: vi.fn(async () => {}), chatStop: vi.fn(async () => {}), chatRename: vi.fn(async () => {}),
  teamSay: vi.fn(async () => {}), teamStop: vi.fn(async () => {}),
  modelsRefresh: vi.fn(async () => {}), modelsKeep: vi.fn(async () => {}), modelsAdd: vi.fn(async () => {}),
  getSettings: vi.fn(async () => ({ keepAwake: true, notifications: true, appearance: 'system' as const, openAtLogin: false, storage: { slim: true, days: 14 as const }, limits: { maxRunning: 12, quotaStop: 80 as const }, workers: structuredClone(workerPolicies), networkAllowed: false })),
  setSettings: vi.fn(async patch => ({ keepAwake: true, notifications: true, appearance: 'system' as const, openAtLogin: false, storage: { slim: true, days: 14 as const }, limits: { maxRunning: 12, quotaStop: 80 as const }, networkAllowed: false, ...patch, workers: { ...structuredClone(workerPolicies), ...patch.workers } })),
  deepseekLogin: vi.fn(async () => {}),
  deepseekModels: vi.fn(async () => ['deepseek-chat', 'deepseek-reasoner']),
  deepseekCatalogConsent: vi.fn(async () => ({ enabled: false, binding: null, grant: null })),
  setDeepseekCatalogConsent: vi.fn(async () => ({ enabled: false, binding: null, grant: null })),
  setNetworkAllowed: vi.fn(async () => { throw new Error('测试没有准备联网保存'); }),
  onOpen: () => () => {}, getView: vi.fn(async () => fixtureView()), onView: () => () => {},
  projectChoose: vi.fn(async () => null),
  projectRegister: vi.fn(async () => { throw new Error('测试没有准备项目登记'); }),
  projectOpen: vi.fn(async () => {}), projectUpdate: vi.fn(async () => {}), projectRemove: vi.fn(async () => {}),
  projectCheck: vi.fn(async () => { throw new Error('测试没有准备项目体检'); }), projectChooseRules: vi.fn(async () => null),
  planDispatch: vi.fn(async () => { throw new Error('测试没有准备规划派发'); }),
  planOpenSpec: vi.fn(async () => { throw new Error('测试没有准备打开 Task Spec'); }),
  autopilotStart: vi.fn(async () => { throw new Error('测试没有准备无人看守启动'); }),
  autopilotStop: vi.fn(async () => {}),
  channelProbe: vi.fn(async () => { throw new Error('测试没有准备离线探测'); }),
  ...extra,
});
