# ADR-007：负责人可选 Codex 或 Claude Code

- 状态：方向已接受（主人 2026-11-30）；代码实施以 TASK-060 的真机探针为前提
- 日期：2026-11-30
- 修订：ADR-003 的“只把 Codex 作为受信负责人”一条

## 背景

主人希望在 Claude Code 里指挥派活，也希望无人看守时的自动负责人可以用 Claude Code。工作台里“负责人”有两种：

1. **外部指挥**：坐在终端或对话里，通过 `xagents` 命令派活、复审、拍板。指挥手册第一段已写明这个角色不绑定厂商。Claude Code 用 `xagents connect claude` 接入即可（2026-11-30 已接入）。唯一缺口是命令行不能按执行胶囊派活，只有桌面应用有这个入口。
2. **自动负责人**：无人看守流程里，平台把只读复审活派给一位选手，读它报告里的结构化决定（`src/core/lead-runtime.ts::trustedLead`）。现在只认 Codex。

## 决定

1. 外部指挥不限厂商。补一个命令行按执行胶囊派活的入口（TASK-059），和桌面应用走同一套核心校验（`planDispatch`）。
2. Claude Code 作为一种新选手加入名单（`src/core/roster.ts` 新增 `claude` 通道）。隔离必须满足 AGENTS.md 的全部安全底线：
   - 只能写自己的副本和这件活自己的临时目录，外加一处必需的状态目录；
   - 读不到密钥和别家的登录文件；
   - 联网总开关关着时只通 Anthropic 的接口；
   - 读不到主人 `~/.claude` 下的全局规矩、技能和钩子，尤其是 `rules/xagents.md` 这条指挥规矩，否则当选手的 Claude 会以为自己是指挥。
   启动参数和隔离模板必须来自 TASK-060 的真机探针，附探针结果。
3. 自动负责人从“只认 Codex”改成“主人在设置里选 Codex 或 Claude Code”。每次无人看守运行在启动时冻结负责人，中途不换。仍然只有一位受信负责人，其余模型只能是执行者或独立审查者。
4. Windows 上不变：只开 Codex 这一路（`selfcheck.ts::platformIsolations`），Claude Code 选手和 Claude Code 负责人都只在 macOS 开放。
5. 推理强度底线不变：只开中档、高档、超高档。

## 不改变的部分

- ADR-003 的其余内容：单一受信负责人、写手回退顺序、项目内并行规则。
- 主人策略（`policy.ts`）照样强制执行：主人没允许 Claude Code 当选手，它就不能当负责人。

## 后果

- 新增 TASK-059（命令行按胶囊派活）、TASK-060（Claude Code 选手真机探针）、TASK-061（Claude Code 选手接入）、TASK-062（自动负责人可选 Claude Code）。
- Claude Code 选手按用量扣主人 Anthropic 账户或订阅的额度，额度查询方式由 TASK-060 查清。
