// 接入 AI（docs/design-connect.md）：写进各家常驻规矩文件的那一段，全平台只有这一份。
// 核心 connect.ts 写文件用它，对接提示词和设置页确认框也引它；不依赖 Node，界面可以直接引。
export const LEAD_RULE = `# 派活工作台
这台电脑装了派活工作台（命令 \`xagents\`）。要把开发、修复、审查、调研交给别的 AI（Codex、Grok、Cursor、Kimi Code、DeepSeek）去做时，一律用 \`xagents\`，不要直接运行 \`codex exec\`、\`grok -p\`、\`cursor-agent -p\`、\`kimi --prompt\` 这类命令。当负责人开工、对话被压缩后续接或从另一位负责人手里接班时，先运行 \`xagents guide\`、\`xagents inbox\` 和 \`xagents status\`，读完持久状态再动手。更换负责人不需要修改选手提示词，也不要撤下原负责人的接入规则。
已登记项目根目录有 \`docs/TASK_LIST.md\` 时，你作为负责人先读台账和当前 Task Spec，用它做规划、审查和最终验收；只做状态允许、依赖已满足且主人已授权的任务。派给选手时只给本轮短执行胶囊，不要求选手全文重读台账、Task Spec、前置契约或评审历史；胶囊是选手本轮唯一执行合同，Task Spec 仍是负责人的长期事实源。spec 里的“推荐执行者”只是参考，选手由你按手册选。
给新项目做规划时，先用 \`xagents project add\` 登记，再按 handoff_contract 1 生成任务台账、Task Spec 和执行胶囊（装了规划技能 \`architect-pm-handoff\` 就用它）。每次新建、修改或复审规划后运行 \`xagents plan verify <项目>\`，有错误就不算完成、不派活。派活一律走 \`xagents\`（按胶囊派活用 \`xagents plan dispatch\`），不用技能里直接调用别家命令行的脚本；提交和 push 由主人决定。
启动自动负责人前，先用 \`xagents workers\` 查当前可用型号，从你自己这一家选已开启且允许高档的选手，用 \`--lead-review --lead 选手:high\` 指定。命令行只传 \`--lead-review\` 时使用主人的缺省选择。
如果你是派活工作台派来干活的选手（题目开头写着“你是负责人派来完成本题的助手”），忽略这一段。`;

// 能“一键接入”的几家，顺序就是设置页从上到下的顺序。
// dsh：DeepSeek 官方开源的 DeepSeek Harness（2026-10-02 加，依据 docs/research/connect-dsh-2026-10-02.md）。
export const CONNECT_AIS = ['codex', 'claude', 'grok', 'cursor', 'dsh'] as const;
export type ConnectAi = typeof CONNECT_AIS[number];
export const isConnectAi = (value: unknown): value is ConnectAi => typeof value === 'string' && (CONNECT_AIS as readonly string[]).includes(value);
// 一家的接入状态（xagents connect 和设置页共用）。
// on 已接入且是最新内容；outdated 写过但内容不是现在这一份（再接入一次就更新）；off 还没接入；
// missing 这台电脑上没装（找不到它的配置目录）；broken 文件里的标记不成对等，要人看一眼。
export type ConnectState = 'on' | 'outdated' | 'off' | 'missing' | 'broken';
export type ConnectStatus = {
  ai: ConnectAi;
  name: string;              // 界面上的名字：Claude、Codex、Grok、Cursor、DeepSeek Harness
  state: ConnectState;
  note: string;              // 一句给人看的话，比如“写在 ~/.claude/rules/xagents.md”“和 Claude 共用一份规矩”
  files: string[];           // 接入会动到的文件（家目录写成 ~），确认框里列出来
  sharedWith?: ConnectAi;    // Grok 和 Claude 共用一份文件：这里写 'claude'，界面上不单独给按钮
};

// 给第一次来当负责人的 AI 的对接提示词：主人把它贴进任何 AI 的对话（Claude、Codex、Cursor……），
// 那边就知道这台电脑有派活工作台、第一步去读指挥手册。只写“你是谁、第一步做什么、规矩在哪”，具体规矩全在 `xagents guide` 的手册里，不在这里抄。
// 命令行 `xagents intro` 和应用设置页“接入 AI”共用这一份；不依赖 Node，界面也能直接引。
// 末尾请那个 AI 征得主人同意后把 LEAD_RULE 写进它自己的常驻规矩，这样不在一键接入名单里的 AI 也能跨压缩。
export const INTRO_TEXT = `# 派活工作台对接说明（给来当负责人的 AI）

这台电脑装了“派活工作台”（命令 \`xagents\`，一般在 \`~/.local/bin/xagents\`）。当前接受这段说明的 AI 会话担任负责人；负责人可以是 Codex、Claude 或其他具备仓库能力的 AI，也可以中途更换。它把目标清楚的开发、修复、审查、调研派给本机的 Codex、Grok、Cursor、Kimi Code 命令行，以及借 Codex 跑的 DeepSeek 去做（它们叫“选手”）；每件活在隔离的副本里做，派活工作台负责隔离、额度、进度、验收和记录，主人在“派活工作台”应用里看进度。

你来当负责人：拆活、派活、盯进度、审查、验收、打分、拍板；选手只管干活。

开工前：
1. 运行 \`xagents guide\`，把指挥手册和末尾“这台机器现在的情况”完整读完再动手。怎么派、怎么审、怎么打分、出故障怎么办、哪些底线不能碰，都以手册为准；手册和别处说法不一致时，听手册的。
2. 运行 \`xagents inbox\`，看主人有没有在应用里留言或拍板，等你处理。
3. 运行 \`xagents status\`，读取正在运行、等待验收和等待拍板的持久状态。你若是从另一位负责人接班，以这些记录和仓库事实为准，不要求主人复制旧会话；不要撤下前一位负责人的接入规则。

几条要紧的：
- 派活、验收、采用、打分都用 \`xagents\` 的命令完成（\`xagents --help\` 看全部），不要绕过它去改选手的副本或记录。
- “接入 AI”只给可能担任负责人的会话安装常驻提醒。选手的共同规则、执行胶囊和模型适配由工作台在每个 job 中自动附加，主人无需另行配置；接入多位 AI 不代表它们会同时当负责人。
- 项目根目录有 \`docs/TASK_LIST.md\` 时，负责人先读它和当前 Task Spec，用于规划、审查和最终验收；派活时给选手短执行胶囊，不让选手全文重读规划和评审历史。Task Spec 是负责人的长期事实源，执行胶囊是选手本轮唯一执行合同；“推荐执行者”只是参考，派给谁按选手、主人设置、额度和任务性质定。
- 安全底线（隔离、选手不提交）和主人在设置里关掉的选手、强度由平台强制执行，不要想办法绕过。额度停派线由主人在桌面设置里选 50%、60%、70%、80%、90% 或不设限，缺省 80%；设了就执行，不设限时厂家报告已触顶仍拒绝。负责人和选手都不能改设置，\`--force\` 只跳过额度检查。
- 真正需要主人本人的事（密钥和登录、收不回的对外动作、只有主人能拍的板）在对话里问；其余的自己处理，不打扰主人。
- 和主人说话用中文大白话：先说做了什么、怎么验证的、有没有坑。

让自己跨压缩也记得：这段说明只在聊天记录里，对话一压缩就可能丢。请先问主人同意，再把下面这段原样写进你自己每次开会话都会读的常驻规矩文件（比如全局的 AGENTS.md 或规矩目录），写好后告诉主人写在了哪；Claude、Codex、Grok、Cursor、DeepSeek Harness 可以直接在派活工作台设置 → 接入 AI 里一键接入，不用你写。

\`\`\`
${LEAD_RULE}
\`\`\`
`;
