# 13 — DSH 插件与安装版（Rayrun Bot App）的差异

> 状态：2026-12-04。本文记录同一份 bot 代码在两种交付物下的**当前行为差异**。
> 交付物 1 是 **DSH 插件**（`packages/dsh-rayrun-bots`，装进用户自己的 DSH
> profile）；交付物 2 是 **安装版** `apps/rayrun-bot-desktop` 的 Rayrun Bot App
> （当前为 Windows 便携目录，签名安装器未发布）。两种交付物由
> [ADR-025](adr/architecture-decisions.md#adr-025) 定义，共用同一份插件代码；
> App 不 fork、不复制 bot 逻辑。本文只解释外壳、运行时、profile、首启、更新和
> 卸载带来的差异，不重复实现状态。今天能做什么、验证到哪一步以
> [`12-status.md`](12-status.md) 为准；版本组合以
> [`version-matrix.md`](version-matrix.md) 为准。

## 0. 与现有文档的关系

| 文档 | 负责什么 |
| --- | --- |
| [`01-system-architecture.md`](01-system-architecture.md) §1.5 | 两种交付物的定义、内容与版本轨道 |
| [`plans/native-shell-plan.md`](plans/native-shell-plan.md) | App 的架构、spike 阶段与验收 |
| [`09-deployment.md`](09-deployment.md) | 插件交付物的安装、运行与故障处理 |
| [`12-status.md`](12-status.md) | 两种交付物的实现状态与验证证据 |
| 本文 | 两种交付物的当前行为差异清单，以及这些差异对用户的影响 |

## 1. 先看共同点

两种交付物加载的是同一份 `packages/dsh-rayrun-bots` 构建产物。以下行为**不是**
交付物差异；如果两边表现不同，优先怀疑版本偏差或缺陷：

- Bots 的三栏界面、名册、对话、详情、Setup、Settings、中英双语。
- 每 bot 的 `bot.json`、`session.json`、`transcript.jsonl`、`routines.json`、
  审批记录、附件和 Library 的读写逻辑。
- 审批语义：Deny / Allow once、TTL、过期或未知状态失败关闭；批准后由本地
  host 执行 typed 机器动作。
- 本地优先的安全边界：Rayrun token 只在 host/vault，DeepSeek key 只经 Rayrun
  credential 注入，审批留在本地，无遥测，绝不自动 destroy。
- Bots 返回 DSH Conversation 的入口（ADR-022）由同一份客户端代码提供。浏览器/插件
  路径保留这个入口；App 只展示 Bots，shell 写入 `rayrun_bot_shell=app` 后客户端隐藏
  该按钮。

## 2. 差异总表

| 维度 | 插件路径 | 安装版（App） |
| --- | --- | --- |
| DSH 前置 | 用户自己安装并运行 DSH | 自带官方 DSH runtime（`resources/dsh`）；`RAYRUN_DSH_CMD` 可覆盖；两者都没有时失败关闭，不回退到已安装的 DSH 或 PATH |
| DSH_HOME | 用户自己的 `$DSH_HOME`（通常 `~/.dsh`） | 受管 `%LOCALAPPDATA%\RayrunBot\dsh-home`（非 Windows 为 Electron `userData`） |
| DSH profile | 用户选择的 profile；文档默认 `web` | 固定由壳创建、维护并使用 `web` profile |
| 插件安装 | 用户执行 `dsh plugin add`（npm、checkout 或本地 tarball） | 壳在受管 profile 缺包或版本不符时安装 pin；优先使用包内 `resources/plugins` 的两个 tarball，没有时回退到 npm pin |
| 版本检查 | 用户自行控制；Settings 的更新检查只读 | 每次启动按 `MANAGED_PLUGINS` 的精确版本检查 node_modules；缺包或版本不符才重装 |
| 启动方式 | 用户启动 DSH，打开 Bots | 壳启动 `dsh web --no-open --host 127.0.0.1 --port 0`，解析 token URL 后在 Electron 窗口加载 |
| 首屏 | 打开 Bots；首次配置需用户自己进入 Setup | 受管 profile 首次安装或版本重装后，认证完成再用 `?setup=1` 重载，直接进入 Setup |
| DSH 凭据引导 | 保留 DSH 自己的 onboarding | 每次启动写 `managed-patch.yml`，关闭 `ui-settings-models.credentialOnboarding`；首启以 Bots Setup 为凭据入口 |
| 窗口 | DSH 自己的窗口或浏览器标签；浏览器路径可能有地址栏 | 固定标题 Rayrun Bot、自动隐藏菜单栏的 Electron 窗口；没有浏览器 chrome 或地址栏 |
| 打开云桌面 | `window.open`；被拦截时显示链接兜底 | 壳拒绝应用内 `window.open`，http/https 交给系统浏览器；Open desktop 走弹窗被拦截兜底，链接在系统浏览器打开 |
| 更新 | 用户按 npm pin 执行 `dsh plugin add`；Settings 只读提示 | 还没有自动更新；Settings 提示同样是只读的，复制的命令不作用于受管 profile；更新 App 需要新包 |
| 卸载 | 移除插件；本地状态可保留或手工删除；不自动停云电脑 | Windows 设置/安装器或便携 `.cmd`；App 的 Settings → Account 另有 App-only“Uninstall Rayrun Bot…”按钮（确认后调用同一卸载器）。卸载脚本停止 app bot 使用的 Running 云电脑（只 stop，绝不 destroy），删应用目录和快捷方式；默认保留数据，`--purge` 删除，`--no-cloud` 跳过云操作 |
| 日志 | DSH 自己的日志 | `shell-window.log`（`dsh-home` 旁）；写入前把 `token=` 查询值脱敏 |
| 平台与发布 | npm `alpha`；不绑定固定 OS，已验证组合见版本矩阵 | Windows 便携 spike；签名安装器、自动更新和 macOS 构建未做 |

## 3. 逐项说明

### 3.1 运行时与本地状态

插件路径只提供 bot 层，DSH 由用户自己安装和升级。App 则把官方 DSH runtime 的
副本放在 `resources/dsh`，用其中的 `dsh.cmd` 启动 `dsh web`；`RAYRUN_DSH_CMD`
仍可覆盖命令。两条来源都没有时，壳显示失败页并写日志，**不会**回退到机器上
已安装的 DeepSeek Harness。这把 App 的运行时版本和用户自己的 DSH 解耦，也意味着
App 不会因用户升级自己的 DSH 而自动升级。

DSH_HOME 的差异带来更直接的用户影响：

- 插件路径的 bot 名册、session/transcript、routine、附件和审批记录在用户自己的
  `$DSH_HOME/state/rayrun-bot/` 下；Rayrun token 在同一个 DSH 的 Harness vault。
- App 使用受管 DSH_HOME，不读取、也不修改用户自己的 `~/.dsh`。因此它有自己的
  roster、session、transcript 和 vault：在插件路径里创建过的 bot 不会出现在 App
  里，已保存的 Rayrun 连接也不会自动带过来；App 的 Setup 需要重新连接 Rayrun。
- 两种交付物可以在同一台机器上并存，但本地状态互不共享。不要把它当成同一份
  名册的两个入口；两边同时操作同一台云电脑不在本文的验证范围内。

App 固定使用 DSH 的 `web` profile；插件路径的 profile 由用户控制。App 只使用
DSH CLI/web host，不启动 DSH Desktop 的图形外壳。

### 3.2 安装、pin 与版本偏差

插件路径由用户执行 `dsh plugin --profile web add`，版本由用户决定；Settings 的
更新检查只读取 npm dist-tags，并给出一条可复制命令，不下载、不安装、不改
profile。

App 在代码里固定 `MANAGED_PLUGINS`（当前为 `dsh-rayrun-computer@1.3.2` 和
`dsh-rayrun-bots@0.1.1-alpha.9`；alpha.9 尚未发布到 npm，便携包需按 checkout
重新生成对应 tarball）。启动时：

1. 优先使用 `resources/plugins/` 下两个与 pin 同名的 tarball；只有两个都存在时
   才走本地安装，因此便携包可以离线安装插件。
2. 没有完整的包内 tarball 时，回退到同版本的 npm pin。
3. 之后每次启动读取受管 profile 的 `node_modules`，只有缺包或版本与 pin 不符
   才重装；已就绪时不会每次联网。

这带来两个细微后果：

- 用户若在受管 profile 里手工换成别的插件版本，下一次启动会按 pin 重装，不能
  通过手工改 profile 来升级 App 内的插件。
- App 的 `firstRun` 判据是“受管 profile 缺插件或版本不符”，不是“用户是否完成过
  Setup”。因此版本重装也会触发下一次 `?setup=1`，而用户中途退出 Setup 后再次
  启动不会强制回到 Setup；Bots 会继续显示 setup 横幅。

当前便携包内的 bots tarball 由 checkout 构建，而 npm `alpha` 是上一次发布的构建。
因此同一个版本号下，App 包内可能比 npm 多出尚未发布的文案或小修复；下一次 npm
发布后差异消失。这种偏差属于打包瞬态，不是长期功能差异；以
[`12-status.md`](12-status.md) 的发布记录为准。

### 3.3 启动、窗口与外部链接

插件路径运行在 DSH 自己的界面里：DSH（`dsh web` 或 DSH 桌面）由用户启动，Bots 是
DSH 的一个面板，浏览器路径会显示地址栏，DSH 的其他面板和导航也都在。

App 由壳启动 DSH web：

- 绑定 `127.0.0.1` 的随机端口，带 `--no-open`，不自动打开系统浏览器。
- 从 DSH web 的 stdout 解析带 token 的 URL，在 Electron 窗口里加载；窗口标题固定
  为 Rayrun Bot，自动隐藏菜单栏，没有地址栏或 localhost 可见。
- 关闭窗口时，壳终止它启动的 DSH web 进程树；云端的 cloudHost 回合和 routine
  不依赖本地窗口继续运行，行为与关闭本地 DSH 相同。

链接处理是一个容易忽略的差异。壳的 `setWindowOpenHandler` 拒绝所有应用内新窗口，
把 http/https URL 交给系统浏览器。客户端 Open desktop 先 `window.open('', '_blank')`
再导航；在 App 里这个调用会被拒绝，因此会走客户端已有的“弹窗被拦截”兜底：显示
桌面地址和密码，用户点击链接后再由系统浏览器打开。插件路径在浏览器允许弹窗时
可以直接打开新标签页。该差异由当前壳代码决定；App 内真实账号的 Open desktop
路径尚未单独验收。

### 3.4 首启与 DSH 凭据引导

插件路径打开即进入 Bots。新用户会看到 primary 首启说明和 setup 横幅，需要自己
点进 Setup；DSH 自己的 DeepSeek 登录或 API key 引导仍按 DSH 的配置出现。

App 在受管 profile 首次安装（或版本重装）后，先加载带 token 的 URL 建立认证
cookie，再用 `?setup=1` 重载一次，让 Bots Setup 成为首屏。`?setup=1` 只是客户端的
初始 screen 参数，不改变 DSH profile、不跳过任何步骤；普通 web profile 不带这个
参数时仍默认进入 Bots。

App 每次启动还会写 `managed-patch.yml`，通过 `dsh web --patch` 叠加
`ui-settings-models.credentialOnboarding: false`，关闭 DSH 自己的
“Get started / DeepSeek 登录或 API key”引导。这样普通用户不会在 App 里先看到
一个与 Bots Setup 冲突的 DSH 凭据向导。注意：

- Rayrun token 在两种路径里都写 host vault。Bots Setup 是产品向导入口，账号密码/
  微信扫码/API token 都调用云电脑插件的同源 RPC；插件路径还可以通过云电脑插件
  自己的 Connection settings 连接。被关闭的是 DSH 自己的 DeepSeek 凭据引导，不是
  Rayrun 连接步骤。
- DSH 的 Preview Notice 仍会出现一次，由用户自己确认；App 不预置、不绕过。
- 插件路径不写这个 patch；用户自己的 DSH onboarding 保持原样。

### 3.5 更新提示与 App 更新

两种交付物的 Settings → 更新 是同一段只读逻辑：读取官方 npm 的 dist-tags，比较
当前版本，给出可复制的 `dsh plugin --profile web add ...` 命令。它不下载、不安装、
不改 profile、不发送 token。

区别在命令的适用对象：

- 插件路径：命令用于用户自己的 DSH profile，是正常的升级方式。
- App：没有自动更新，也没有在 App 内执行这条命令的入口。命令默认作用于用户的
  `~/.dsh`，不是 App 的受管 DSH_HOME；即使手工对受管 profile 执行，壳下一次启动
  也会按 pin 校验并重装。App 的插件更新随新的 App 包发布，签名安装器和自动更新
  属于 S3，仍未实现。

因此 App 里的更新卡片应视为“上游有新版”的信息提示，不是 App 的升级按钮。

### 3.6 卸载与云电脑

插件路径没有专门的卸载清理：移除插件、按 [`06-local-state.md`](06-local-state.md)
§7 删除 `$DSH_HOME/state/rayrun-bot/`，Rayrun token 由用户在 vault 里吊销。它
不会自动停止 bot 使用过的云电脑；机器继续按 Rayrun 的计费规则运行或停止。

App 的 Settings → Account 还有 App-only 的“Uninstall Rayrun Bot…”按钮。它经
`preload.cjs` 暴露的 `rayrunShell.requestUninstall()` 发 IPC 到主进程；主进程弹出
默认 Cancel 的确认框，确认后等 App 退出，再启动安装版 `Uninstall.exe` 或便携
`Uninstall Rayrun Bot.cmd`。按钮不提供 `--purge`，用户数据仍默认保留；浏览器插件
路径不显示这个按钮。

App 的 Windows 便携包带卸载脚本（仓库源码 `uninstall-win.cmd`，发布名
`Uninstall Rayrun Bot.cmd`）：

- 默认先通过隐藏模式 `--uninstall-cleanup` 启动受管 DSH web，在页面里调用
  `bots.list` 取得此 App 名册记录过的电脑名，再通过云电脑插件的同源 RPC 停止其中
  **Running** 的机器。只 stop，绝不 destroy；不触碰 bot 没有使用过的机器。
- 没有 token、没有网络或 RPC 失败时，卸载继续，并提示用户去 Rayrun 账号核对机器
  状态；不会因为清理失败而卡住卸载。
- 删除应用目录和桌面/开始菜单快捷方式；默认保留 `%LOCALAPPDATA%\RayrunBot`，
  `--purge` 才删除 bot、session、日志和受管 DSH profile（含受管 vault），
  `--no-cloud` 跳过云操作。
- 默认卸载后重新安装会复用受管 profile：已有 bot、session 和凭据仍在，且不会因为
  是“安装后首次启动”而重新自动进入 Setup；`firstRun` 只看缺包或版本不符。
- 只停止便携目录 `resources\dsh` 下的 DSH 进程；机器上单独安装的 DeepSeek
  Harness 不受影响。

所以“卸载 App”可能改变云电脑的运行状态（stop），“移除插件”不会。这是两者在
副作用上最明显的差异；两者都不 destroy 机器。

### 3.7 日志与诊断

App 把壳日志写到 `dsh-home` 旁的 `shell-window.log`，内容包括 DSH 命令、DSH web
的 stdout/stderr、窗口加载事件和页面 console；写入前会把 `token=` 查询值替换为
`<redacted>`。插件路径没有这层壳日志，诊断走 DSH 自己的日志和页面。

## 4. 实践含义

- **不要混用本地状态。** 插件路径和 App 各有自己的 DSH_HOME、bot 名册、session
  和 vault。换交付物不会迁移 bot；需要重新 Setup，或按本地状态文档手工迁移。
- **App 解决的是“没有 DSH 的普通用户”。** 已经使用 DSH 的用户应走插件路径，
  这样 bot 与 DSH 的其他会话、workspace 和模型配置在同一个环境里。
- **更新语义不同。** 插件跟随 npm pin 更新；App 跟随 App 包更新。App 里看到的
  npm 更新提示不代表 App 会升级。
- **卸载语义不同。** 卸载 App 默认会 stop 它名册里 Running 的云电脑；移除插件
  不会。两者都不会 destroy。
- **桌面入口不同。** App 把 Open desktop 交给系统浏览器；插件路径通常是浏览器
  新标签页。密码仍由同源 RPC 从 host 取，页面只拿到本次密码。

## 5. 验证边界与维护

本文的差异来自当前代码：

- `apps/rayrun-bot-desktop/main.mjs`：窗口、`RAYRUN_DSH_CMD`/`resources/dsh` 解析、
  首启 `?setup=1`、`--uninstall-cleanup`、外部链接处理。
- `apps/rayrun-bot-desktop/profile.mjs`：`MANAGED_PLUGINS`、包内 tarball 优先、
  版本校验、`managed-patch.yml`。
- `apps/rayrun-bot-desktop/host.mjs`：`dsh web --no-open --host 127.0.0.1 --port 0`。
- `apps/rayrun-bot-desktop/cleanup.mjs` 与 `uninstall-win.cmd`：卸载时的云电脑 stop
  与数据保留/清除。
- `packages/dsh-rayrun-bots/client.js`：`?setup=1` 初始 screen、Open desktop 的
  `window.open` 与弹窗兜底。

尚未单独验收的 App 路径：账号密码/微信扫码走完登录（二维码窗口已拉起，未扫码）、
费用确认与审批卡 E2E，token 不进 renderer 的实测，App 内 Open desktop，真实 token
的卸载清理，以及签名安装器/自动更新。证据缺口以 [`12-status.md`](12-status.md)
§3.1 和 [`10-rayrun-verification.md`](10-rayrun-verification.md) 为准。

如果 App 壳改动以上任一行为，或 `MANAGED_PLUGINS` 的 pin 变化，本文应同步更新；
版本组合仍登记到 [`version-matrix.md`](version-matrix.md)，实现状态仍回
[`12-status.md`](12-status.md)。
