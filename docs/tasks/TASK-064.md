# TASK-064 — 新项目规划必须通过工作台校验

- handoff_contract: `1`
- status: `PASSED_WITH_NOTES`
- priority: `P1`
- difficulty: `Low`
- dependencies: `none`
- current_attempt: `none`

## 业务结果
不管负责人是 Codex、Claude Code 还是别的 AI，给新项目做规划时，生成的任务台账、Task Spec 和执行胶囊都能被派活工作台识别；格式不对时当场发现，而不是到派活时才失败。

## 非目标
不改契约本身（handoff_contract 1），不改校验逻辑，不内置规划技能。

## 架构设计
- 共享常驻规矩 `src/core/intro.ts::LEAD_RULE` 补一段新项目的做法：先用 `xagents project add` 登记；按 handoff_contract 1 生成台账、Task Spec 和胶囊（装了规划技能 `architect-pm-handoff` 的就用它）；每次新建、修改、复审规划后都运行 `xagents plan verify <项目>`，有错误就不算完成、不派活；派活一律走 `xagents`（包括 `xagents plan dispatch`），不用技能里直接调用别家命令行的脚本；提交和 push 由主人决定。
- 指挥手册 `guide/commander.md` 的规划段落写同样的要求，以手册为准，规矩里只写“记得做什么”。
- 规矩变了以后，已经接入的 AI 会显示“内容不是最新”，再运行一次 `xagents connect <ai>` 就更新（现有机制）。

## 兼容要求
规矩仍然只有一份，所有厂商共用；选手看到这段要忽略的那句保持不变；规矩文件的长度仍在各家上限之内（Codex 合并上限 32 KiB）。

## 验收标准
1. `LEAD_RULE` 包含新项目登记、`xagents plan verify`、派活走 `xagents` 三点；`test/intro.test.ts`、`test/connect.test.ts`、`test/ui/connect.test.tsx` 同步通过。
2. 指挥手册规划段落有同样的要求。
3. `npm run typecheck`、`npm test`、`npm run test:ui` 通过。

## 依赖与排序
小任务，可以随时做。做完后主人重新运行 `xagents connect claude`（以及已接入的其他 AI），更新常驻规矩。

## 主要接口
- `src/core/intro.ts`
- `guide/commander.md`
- `test/intro.test.ts`、`test/connect.test.ts`

## 长期约束
规矩只写“记得做什么”，细则在手册里；不在规矩里写厂商或模型名以外的私有约定。

## 微批边界
- expected_primary_files: `3`
- exception_reason: `none`
