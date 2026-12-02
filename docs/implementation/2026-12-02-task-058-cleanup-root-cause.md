# 通道探测回收失败的根因排查（2026-12-02）

给负责人（Codex）看。结论：最近每个任务收口时，全量测试里反复出现的 1～3 项“通道探测进程回收”失败，是**同一个产品代码缺陷**，不是测试等待太短。正式派活也会受影响。修复已立为 [TASK-074](../tasks/TASK-074.md)（P1），TASK-058 只保留手动入口部分。

## 1. 现象

2026-12-01～02 的复审记录里（052、057、070、071、073），全量 `npm test` 反复出现这三项失败，每次都写成“归 TASK-058”带注记收口，而 TASK-058（P2）一直没开工：

| 测试 | 失败方式 |
|---|---|
| `test/channel-probe.test.ts`「回收自己启动的子孙：超时和父进程先正常退出均不遗留」 | 约 0.7 秒就失败，`actual: true, expected: false` |
| `test/channel-probe-bounded-fixture.test.ts`「执行阶段总时限回收helper、假选手及子孙，不留下独立进程组」 | 等满 10 秒，“等待条件超时，最后结果：false” |
| `test/channel-probe-bounded-fixture.test.ts`「外层SIGTERM／abort取消后先回收再删除目录」 | 等满 10 秒，同上 |

失败数随机器负载变化（单独跑都通过）。TASK-063 把测试的等待放宽到 10 秒，没有效果。

## 2. 根因（已在本机实测）

**macOS 上，给一个只剩僵尸进程的进程组发信号，系统返回 `EPERM`（不允许操作），不是 `ESRCH`（没有这个进程）。**

实测（macOS 27.0.1，用一个不回收子进程的父进程造出“只剩僵尸的进程组”）：

```
killpg(只剩僵尸的进程组)        → errno 1 Operation not permitted   （EPERM）
kill(僵尸进程, 0)               → 成功（看起来还活着）
父进程回收僵尸之后再 killpg     → errno 3 No such process           （ESRCH）
ps -A -o pid=,pgid=,stat=        → 这个组只有一行，状态是 Z
```

`src/core/platform.ts::killTree` 的 POSIX 分支（第 117～123 行）只把 `ESRCH` 当成“已经没了”，其余错误一律抛出：

```ts
try { process.kill(-pid, signal); }
catch (e) { if ((e as NodeJS.ErrnoException).code !== 'ESRCH') throw e; }
```

## 3. 三项失败怎么来的

1. `src/core/channel-probe.ts` 的回收会执行两次：超时或取消时 `stop()` 调一次 `cleanup()`（第 83 行），子进程退出时 `'exit'` 事件又调一次（第 136 行）。
2. 第一次 `SIGKILL` 杀掉了整组。父进程由 Node 回收；孙子进程被交给系统（launchd），在被回收之前是僵尸。
3. 机器忙、launchd 还没回收它时，第二次 `killTree` 碰上“只剩僵尸的进程组”，拿到 `EPERM` 并抛出，`report.cleanupFailed` 被设成 `true`。
   - `channel-probe.test.ts` 断言 `cleanupFailed === false`，所以立刻失败（0.7 秒那项）。
   - `src/core/channel-probe-bounded-fixture.ts` 第 44～57 行看到 `cleanupFailed`，就**故意保留目录**作为现场；测试等目录被删，等满 10 秒失败（另外两项）。
4. 机器不忙时，launchd 很快就回收了僵尸，第二次拿到的是 `ESRCH`，不出错。这就是“单独跑都通过、全量偶发失败”的原因。

## 4. 对正式功能的影响

`killTree` 不只在探测里用：

- `src/core/verify.ts` 第 33 行：项目验收命令超时或中断后回收，报 `EPERM` 时结果被记成“无法停止进程组”。
- `src/core/worktree.ts` 第 58 行：准备命令跑完后在 `finally` 里回收，抛错会让准备步骤失败。
- `src/core/runner.ts`（`killGroup`、`finalTreeCleanup`）：停选手、收尾时回收。
- `src/core/quota.ts` 第 57 行：额度查询子进程回收。

所以真实派活在机器忙时，也可能偶发“验收／准备／收尾失败”。这也是把修复定为 P1 的理由。

## 5. 修法方向（交给 TASK-074）

- `killTree` 的 POSIX 分支遇到 `EPERM` 时，不要直接抛出：先查这个进程组还剩哪些成员（`ps -A -o pid=,pgid=,stat=`，筛出 pgid 等于这个组的行）。
  - 没有成员，或者剩下的全是僵尸（状态以 `Z` 开头）：当作已经回收，正常返回。
  - 还有非僵尸成员（真的没权限，例如组里有别的用户的进程）：照旧抛出原来的错误。
- 查询成员的函数做成可注入，测试不用真的跑 `ps`（执行者的隔离里 `ps` 会报 EPERM），也能在 Windows 上跑。
- Linux 上给只剩僵尸的组发信号是成功的，不受影响；Windows 分支不变。
- 不改 `alive()`：它把僵尸也算“活着”，牵涉面广，不在本次范围；测试里等僵尸被系统回收，10 秒足够。

## 6. 给负责人的建议

- 下一个先做 TASK-074。修好后全量 `npm test` 应当稳定全绿，以后的复审不用再写“归 TASK-058”。
- 修好后，把 TASK-063 加长的等待恢复原样不是必须的，保持即可。
- 胶囊里一定要写：受保护的三项测试一个字都不许改，必须靠修产品代码让它们通过；并在机器满负载下各连续跑 10 次。

## 附：复现脚本

```python
import os, signal, time
pid = os.fork()
if pid == 0:
    os.setpgid(0, 0); os._exit(0)   # 子进程自成一组并立刻退出，父进程不回收 → 僵尸
time.sleep(0.3)
try: os.kill(-pid, signal.SIGKILL); print("ok")
except OSError as e: print(e.errno, os.strerror(e.errno))   # macOS: 1 Operation not permitted
os.waitpid(pid, 0)
```
