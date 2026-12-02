# TASK-062 — 自动负责人可选 Claude Code（核心和命令行）

- handoff_contract: `1`
- status: `PASSED_WITH_NOTES`
- priority: `P1`
- difficulty: `High`
- dependencies: `TASK-061[PASSED|PASSED_WITH_NOTES], TASK-067[PASSED|PASSED_WITH_NOTES], TASK-052[PASSED|PASSED_WITH_NOTES]`
- current_attempt: `none`

## 业务结果
命令行启动无人看守时，可以明确选一位 Codex 或 Claude Code 自动负责人，也可以使用主人设置的缺省人选。平台冻结这位负责人的身份。已选型号下架或被主人关掉时，平台停手并通知主人。

## 非目标
桌面设置和启动弹窗交给 TASK-070。不改变五动作协议、报告格式、供应商接入、隔离和预算，不从环境变量推断调用方身份。

## 架构设计
按 ADR-007 和主人确认的启动规则：

- `autopilot start --lead-review --lead 选手:强度` 是首选。沿用此前显式 `--reviewer` 的兼容入口。只传 `--lead-review` 时由核心读取 `defaultLead`；初始值 `codex-6-2-sol:high`，显式清空为 `null`。空设置提示加 `--lead`。具体选手号必须由现有模型名单提供。缺省不可用就拒绝并提示“缺省自动负责人已不可用，请在设置里重新选，或用 --lead 指定”。显式型号不可用时提示用 `xagents workers`。只有现有主人策略允许、平台支持的 Codex 或 Claude Code 才有资格。
- 负责人在启动时写入 `flow.lead.authority`，沿用独立只读复审及现有报告绑定。推进时按冻结的身份核对最新设置和成功刷新的模型目录。下架、撤下或禁用时，按已有流程停手、保留证据并生成主人通知事件。历史登记继续可读。
- `src/core/intro.ts` 的 `LEAD_RULE` 与 `guide/commander.md` 说明启动前运行 `xagents workers`，从负责人自己这一家选一个已开启的高档型号填入 `--lead`。不写死型号。

## 兼容要求
旧运行和旧模式继续读取，未经 `--lead-review` 的启动不启用负责人协议。CLI 的旧显式写法与桌面已显式选择 Codex 的入口继续可用。主人改缺省人选只影响之后启动的运行。

## 验收标准
1. 显式选人优先。缺省保存具体选手号和强度。缺省有效时可正常启动，清空时提示 `--lead`，未知、下架、撤下、关闭或强度不允许时零启动，提示与来源对应。借 Codex 跑的其他通道和平台不支持的通道保持拒绝。
2. 离线 Claude Code 替身的 accept、correct、handoff、split、owner 均进入现有对应处理。中途更改缺省人选仍用原负责人。原负责人下架或被关掉后停止并产生一次主人通知，冷重读不重派、不换人。
3. 共享常驻规矩和指挥手册都指向 `xagents workers`，要求负责人显式选择自己这一家的高档型号。
4. 定向、类型检查以及旧流程回归通过。全量核心和界面结果如实记录，真实无人看守冒烟放进发布清单。

## 依赖与排序
TASK-061、TASK-067、TASK-052 之后。先补 TASK-071 的旧设置预期，再做桌面设置 TASK-070，早于后续工作台联调。

## 主要接口
- `src/core/settings.ts`（`defaultLead`）、`src/core/lead-runtime.ts`（受信资格和持久身份）、`src/core/autopilot-store.ts`（启动登记）、推进器动作锁、`src/cli/cli.ts`（`autopilot start`）。

## 长期约束
只有一位受信负责人；负责人输出仍是不可信数据，只接受白名单动作。

## 微批边界
- expected_primary_files: `6–8`
- exception_reason: `同一启动契约必须同时覆盖缺省读取、命令行入口、资格校验、冻结登记和撤销停手，否则会留下可启动却无法按原负责人安全收尾的中间状态。桌面已拆为 TASK-070。`
