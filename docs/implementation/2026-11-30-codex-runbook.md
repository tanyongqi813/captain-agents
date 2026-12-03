# 负责人执行手册（2026-12-01 起由 Codex 当负责人）

给接手指挥的负责人（Codex）用。先读 [交接说明](2026-12-01-lead-handoff.md)，再按这份手册一次推进一个任务。规矩来自 [ADR-005](../decisions/ADR-005-review-stop-loss.md)，顺序以 [TASK_LIST.md](../TASK_LIST.md)“当前阶段”为准。

## 开发通道

工作台完整落地前，负责人直接调用 Codex 或 Cursor 的命令行派活，不经过 xagents（主人 2026-11-30 定）。Codex 额度不够时改用 Cursor。Cursor 只用主人在工作台设置里开着的模型，目前是 Grok 4.7（`grok-4.7-high`）；Cursor 里的 Claude、Sonnet 主人关着，不要用。

负责人派活和复跑测试只用 `scripts/lead/dispatch.sh` 与 `scripts/lead/verify.sh`。每轮只准备提示词和参数。同一轮次已有记录时保留结果，另用新的轮次标签复跑。**负责人不得修改 `scripts/lead/` 下的脚本。需要改动时先问主人，经批准后交执行者修改并独立复审。**

### 选谁

- 难度 High、安全敏感（隔离、凭据、权限、额度）或改动面大的：Codex。
- 难度 Low/Medium、改动集中（一两个文件、只改测试、只改界面）的：Cursor。
- 两个执行者同时跑时，文件和测试不能重叠（见交接说明 5.1）。

### 派活步骤（每一轮都照做）

1. 准备目录：`mkdir -p /tmp/captain-lead`。每轮的提示词、报告、日志都放这里，文件名带任务号和轮次，例如 `TASK-047-a01`。
2. 写提示词文件 `/tmp/captain-lead/TASK-047-a01.prompt.md`，内容照下面的模板，只替换尖括号里的部分：

```
你是这个仓库的实现执行者。先读仓库根目录的 AGENTS.md（项目规则）和 docs/decisions/ADR-005-review-stop-loss.md（复审止损口径），然后严格按本轮执行胶囊干活：

  docs/execution/<TASK-xxx>/attempt-<NN>.md

要点：
- 只改胶囊“修改白名单”里的文件（最多 <N> 个）；不提交、不 push、不用 git stash；不启动真实选手或真实负责人，不联网。
- 工作区里有大量其他任务未提交的改动，那是现场，不要回滚、不要整文件覆盖，只做本轮需要的最小改动。
- 跑测试一律带临时 XAGENTS_HOME，例如：XAGENTS_HOME=$(mktemp -d) node --test --test-timeout=180000 test/<文件>.test.ts
- 结束时按胶囊末尾“精简 Implementation Report（固定格式）”输出报告，用中文；<本轮报告的额外要求>。
```

3. 在后台启动执行者，参数只给通道和轮次。工具要求审批时走工具流程。

   ```sh
   scripts/lead/dispatch.sh cursor TASK-047-a01
   scripts/lead/dispatch.sh codex TASK-052-a01
   ```

   下列命令供脚本维护时核对参数及首次实现时启动。日常派活统一调用固定脚本。

   Cursor：
   ```
   cd /Users/yyw./Documents/ChatGPT/派活工作台/captain-agents && nohup sh -c 'cursor-agent -p --model grok-4.7-high --workspace /Users/yyw./Documents/ChatGPT/派活工作台/captain-agents --trust --sandbox enabled --force --output-format text "$(cat /tmp/captain-lead/TASK-047-a01.prompt.md)" < /dev/null > /tmp/captain-lead/TASK-047-a01.report.md 2> /tmp/captain-lead/TASK-047-a01.err.txt; echo $? > /tmp/captain-lead/TASK-047-a01.exit' > /dev/null 2>&1 &
   ```
   Codex：
   ```
   cd /Users/yyw./Documents/ChatGPT/派活工作台/captain-agents && nohup sh -c '/Applications/ChatGPT.app/Contents/Resources/codex-cli/bin/codex exec -C /Users/yyw./Documents/ChatGPT/派活工作台/captain-agents -s workspace-write -c model_reasoning_effort=high -o /tmp/captain-lead/TASK-052-a01.report.md - < /tmp/captain-lead/TASK-052-a01.prompt.md > /tmp/captain-lead/TASK-052-a01.log.txt 2>&1; echo $? > /tmp/captain-lead/TASK-052-a01.exit' > /dev/null 2>&1 &
   ```
   参数说明：`-c model_reasoning_effort=high` 把推理强度设成高（主人的 Codex 配置缺省是 low；这个值不是合法 TOML 时 Codex 会按原文字符串处理，结果就是 high）。Cursor 的 `--sandbox enabled` 开它自带的隔离，`--trust` 信任这个目录，`--force` 让它不逐条请示就执行命令，`< /dev/null` 防止它等键盘输入；Codex 的 `-s workspace-write` 只让它写这个仓库，`-o` 把最后的报告单独存一份。

4. 等它跑完：每隔几分钟看一次 `.exit` 文件出现没有（例如 `sleep 300; ls /tmp/captain-lead/TASK-047-a01.exit`）。等的时候可以去复审别的任务，或者准备下一轮胶囊，但不要在同一块代码上再派一个执行者。
5. 跑完后：
   - `.exit` 不是 0，或者报告是空的：先看 `.err.txt`（Cursor）或 `.log.txt` 的末尾（Codex）。常见原因：
     - Codex 写着 “You've hit your usage limit”：额度用完了，改派 Cursor，或者等额度恢复。
     - Cursor 写着 “Connection lost, reconnecting”：只是在重连，一般会自己恢复；一直失败就请主人在终端运行 `cursor-agent status` 看登录状态。
     - 额度用完时执行者也可能已经改了一部分代码：按工作区的实际 diff 复审，下一轮胶囊要求它补交上一轮的说明。
   - 正常结束：读报告，再按下面“每个任务一轮的流程”第 4 步复审。不要只信报告，必须看 `git diff` 并自己复跑测试。

## 执行顺序

同时在做的任务不超过 3 个；排在前面的没收口，后面的不开工，除非下表写了可以并行。

| 顺序 | 任务 | 说明 |
|---|---|---|
| 1 | TASK-072 桌面设置 Cursor 停滞处理 | 界面规范已更新 |
| 2 | TASK-043 前置解除后的自动规划与激活（依次做 TASK-075、077、078、079） | 多项目同时跑、每项目一条线；授权只在桌面给；负责人可自动把草稿改成可派发（主人 2026-12-01 定，见任务说明） |
| 3 | TASK-069 桌面无人看守授权页 | 等 043 |
| 4 | TASK-066 派活起点可选、TASK-058 通道探测手动入口、TASK-068 Codex 额度显示 | 工作台正式启用前完成 |
| 之后 | TASK-065 规划技能纳入仓库、TASK-051 单一权威记录 | 051 动手前先写 ADR-006，等主人确认 |

已完成或取消的不再列出：028、047、052、053、054、057、059～064、067、070、071、073、074 已收口；018、055、056 主人取消；026 冻结回草稿，030 保持草稿；044、048～050 是 P2 草稿，暂不排期。

## 每个任务一轮的流程

1. **写胶囊**：按 `docs/tasks/TASK-xxx.md` 写 `docs/execution/TASK-xxx/attempt-NN.md`（格式照抄最近的胶囊，例如 `docs/execution/TASK-067/attempt-01.md`）。白名单要先 grep 查清：新增一种选手、一类状态时，全仓按厂商/隔离写的 if 链都要列进来（TASK-061 第 1 轮就是漏了这个）。任务说明改为 `READY`、`current_attempt` 指向新胶囊，同步 TASK_LIST。
2. **校验规划**：两套都要过，再派活：
   - `./bin/xagents plan verify captain-agents`（工作台权威；唯一允许的错误是 TASK-033 那条老问题，见交接说明）
   - `python3 ~/.codex/skills/architect-pm-handoff/scripts/validate_handoff_artifacts.py --repo . --mode dispatch --task docs/tasks/TASK-xxx.md --capsule docs/execution/TASK-xxx/attempt-NN.md`
3. **派活**：按上面“派活步骤”在后台启动，等 `.exit` 出现再复审。
4. **复审**：看实际 diff，不只看报告。在隔离外用 `scripts/lead/verify.sh TASK-xxx-aNN [test/下的测试文件…]`。它依次跑类型检查、给出的定向测试、全量核心和界面测试，每套用独立临时 `XAGENTS_HOME`，结果写 `/tmp/captain-lead/<轮次>.verify-*.log` 和对应 `.exit`。执行者在隔离里跑不了 `ps` 的用例，负责人用这个入口补跑。
5. **写复审记录** `docs/reviews/TASK-xxx/attempt-NN.md`（格式照抄最近的），再用 `--mode review` 校验一遍：
   - 通过：verdict 写 `PASSED_WITH_NOTES` 或 `PASSED`，`task_status` 一律写 `PASSED`，`next_action: none`；胶囊改成 `CLOSED`；任务说明和 TASK_LIST 写复审结论、`current_attempt: none`。
   - 要返工：verdict 写 `CHANGES_REQUESTED`，`task_status: READY_FOR_CORRECTION`；有 active finding 时 `next_action: correction`、下一轮胶囊 `revision_reason: changes_requested`；只是执行者停在半路（没有新问题）时用 `checkpoint_resume`。**任务说明和 TASK_LIST 的状态要写回 `READY`**，否则平台认为不可派发。
6. **止损**：只有五类问题算阻塞（重复执行、丢改动、越权、规划半套可见、泄露凭据）；返工满 5 轮必须收口或拆分；对不上验收标准的发现另开任务。
7. **复用现有校验**：准入和权限判断一律使用现有权威校验。规划侧复用 `assembleHandoff`、`taskProblems`、胶囊格式校验和 `dispatchable` 名单。中文草稿段落只提供准备提示。发现缺口就修现有入口，避免增加平行校验器。

## 硬性禁止

- 不提交、不 push（主人自己提交）；不放宽任何安全规则（AGENTS.md 安全底线、能力门、项目自动发布授权缺省关闭、额度停派、隔离、强度底线）。
- 不联网、不做收费调用、不启动真实选手；需要真实环境的验证写进 `docs/release-checklist.md`。
- 受保护的测试（复审记录里写明“不许改”的）一行都不能改；有意的行为变化导致旧断言要改时，由负责人在复审记录里写明决定，再派一轮只改那一处。

## 什么时候必须停下来问主人

- 要修改 `scripts/lead/` 下的固定派活或验证脚本。
- 架构选择（TASK-051 的 ADR-006）、新依赖、新权限或凭据。
- 要放宽规则才能往下走。
