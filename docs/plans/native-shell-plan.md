# Rayrun Bot 原生壳计划（方案 A）

> 状态：2026-12-07。**Spike 进行中：S0/S1 已通过；S2 壳侧实现与真实账号
> 向导/审批 E2E 已在 Windows 11 VM 验证（复用已有电脑，新建电脑的显式费用确认
> 未走）；S3 安装器已用自签名证书完成真实 alpha.8 便携包的构建、签名和 VM
> 安装/UI smoke；更新检查/下载/安装/回滚已在 VM 通过（2026-12-07）；
> CA 证书与时间戳未完成。**
> 本文把 ADR-024 的“普通人版原生壳”
> 落成技术方案：自己的签名 App 窗口，内置官方 DSH web runtime 和两个插件；用户
> 看不到浏览器、地址栏或 localhost。
>
> 这是**交付物 2：Rayrun Bot App/安装包**的执行页（ADR-025）；交付物 1 是
> `packages/dsh-rayrun-bots` 插件。两者共用同一份插件代码，App 只消费插件构建
> 产物，不 fork、不复制。
> 产品方向见[产品方向](../00-product-direction.md)；替代关系见
> [ADR-024](../adr/architecture-decisions.md#adr-024)；D-S1a 结果见
> [桌面安装器计划](desktop-installer-plan.md) §4.5；实现状态以
> [`12-status.md`](../12-status.md) 为准。

## 1. 为什么不是 B1，也不是浏览器启动器

普通人版的产品表面必须是：

- 有名字、图标、独立窗口的 **Rayrun Bot.exe**；
- 签名安装器，发布者信息清楚；
- 没有地址栏、没有 localhost、没有浏览器标签页；
- 密钥、云电脑、付款确认都在应用内；
- 关闭再打开，bot/session/history 还在；
- 外部链接明确标注“会用浏览器打开”。

D-S1a 已证明官方 DSH Desktop `0.2.2-rc.5` 在 Windows 上启动失败
（`/api/productAnalytics/report` 超时；补丁版还有 client-module web-boot 失败），
所以 B1 暂时不可用。Web 启动器又不满足上面的窗口和信任要求。方案 A 因此是：
**自己的原生壳 + 官方 DSH web runtime**，不 fork、不 vendor DSH core。

## 2. 架构

```
Rayrun Bot.exe (Electron shell, our code)
  ├─ window / tray / setup / updates / signing
  ├─ bundled Node 24 (sidecar)
  ├─ pinned DSH runtime: @deepseek-ai/dsh (web profile)
  │    └─ official DSH web host on 127.0.0.1:<random>
  ├─ plugins: dsh-rayrun-bots + dsh-rayrun-computer (pinned)
  ├─ DSH_HOME under %LOCALAPPDATA%\RayrunBot\dsh-home
  └─ WebContentsView loads the authenticated Bots URL
       (no location bar; URL never shown)
```

- **Shell 是我们的代码。** Electron 先做：Chromium 与 DSH Web UI 兼容，Node 运行时
  和打包路径最直接。Tauri/WebView2 作为后续候选，只有在 Electron 的安装体积或
  安全边界不可接受时才切换；切换前必须用真实 Windows 验证。
- **DSH 是依赖，不是 fork。** 使用官方 npm/CLI 包，按版本固定；不把 DSH 源码复制
  进本仓库，不修改 DSH 的签名更新器。
- **不显示 localhost。** Shell 启动 host 后取得 token URL，用受控 WebContentsView
  加载；窗口 chrome 只显示 Rayrun Bot。渲染层不接触 Rayrun token。
- **状态。** DSH_HOME 和 shell 设置放在 `%LOCALAPPDATA%\RayrunBot`；Rayrun token
  留在 Harness vault/host；DeepSeek key 走 Rayrun credential injection；审批仍在
  本地 host。
- **外部页面。** Rayrun 注册、DeepSeek key 创建、云电脑桌面等需要浏览器的步骤，
  用系统浏览器打开并明确提示“这是外部页面”；回到 App 后继续向导。

## 3. 首启体验

1. 双击签名安装器 → 安装到当前用户 → 创建 Rayrun Bot 快捷方式。
2. 打开 Rayrun Bot.exe：自己的窗口，标题和图标是 Rayrun Bot。
3. 首启向导（App 内）：
   - 连接 Rayrun（账号密码/微信扫码，或粘贴 token；token 只进 host vault）；
   - 添加 DeepSeek key（存为 Rayrun credential）；
   - 采用 `rayrun-bot` 专用云电脑或新建（显示费用并确认，绝不自动 destroy）；
   - 创建第一个 bot。
4. 以后打开 App 直接回到 Bots；关闭窗口后 session 和 transcript 保留。
5. 设置里提供“重新运行设置”“退出登录”“卸载”（App-only 按钮，确认后调用系统/
   便携卸载器），以及外部 Rayrun/DeepSeek 官方链接。

## 4. Spike 阶段

| 阶段 | 内容 | 验证 |
| --- | --- | --- |
| S0 | Electron shell 空白窗口 + 自带图标/标题；启动/关闭 | Windows VM：独立窗口，无地址栏 |
| S1 | 打包 Node 24 + 官方 DSH web + 两个插件；启动 host，解析 token URL，加载 Bots | Windows VM：窗口内出现 Bots；关闭重开 profile 保留 |
| S2 | 首启向导与费用确认；Rayrun token/DeepSeek key 只在 host；审批卡 | 真实 Rayrun 账号；token 不出现在 renderer/日志；创建前显示费用 |
| S3 | 安装器/签名/自动更新/卸载/恢复；版本矩阵 | 干净 Windows VM；升级、失败回滚、卸载保留用户数据 |
| S4 | macOS 评估 | 另行决策；Windows 先签收 |

S0/S1 已验证窗口和 DSH web 加载；S2 之前还差把 Node/DSH runtime/插件打包进
App。不要先做安装器 UI 或品牌动画。

### 4.1 S0 实测（2026-12-03，通过）

Windows 11 VM 上运行 Electron 44.7.0 portable + `apps/rayrun-bot-desktop` 的最小
窗口：窗口标题为 **Rayrun Bot**，只有应用窗口，没有浏览器 chrome、地址栏或
localhost；页面渲染了 Rayrun Bot 的 S0 占位内容。虚拟机的 VNC/GPU 环境下需要
`app.disableHardwareAcceleration()` 才能正常绘制；这是测试环境适配，不是产品
要求。S0 只证明窗口形态，DSH runtime、Bots、向导、安装器都还没接。

### 4.2 S1 实测（2026-12-03，窗口与 host 通过；打包未完成）

Windows 11 VM 上 Electron 44.7.0 原生壳通过 `RAYRUN_DSH_CMD` 启动机器上已安装
的 DSH 0.2.2-rc.5（`dsh web --no-open --host 127.0.0.1 --port 0`），从 stdout
解析 token URL 并在同一个 `Rayrun Bot` 窗口内加载 Bots。窗口没有浏览器 chrome、
地址栏或 localhost；关闭再打开后仍是同一个 web profile（Superagent 和已装插件
保留）。

spike 中发现并修复：`dsh web` 经 `cmd.exe` 包装启动，只杀包装进程会让 DSH host
继续驻留；`host.mjs` 在 Windows 上用同步 `taskkill /T /F` 终止整棵进程树，关窗
后 `electron` 和 `DeepSeek Harness` 都退出。当前仍由 `RAYRUN_DSH_CMD` 指向机器
上已安装的 DSH CLI；把 Node + DSH runtime + 两个插件打包进 App 仍是 S1 的未完成
部分。

### 4.3 S2 前置发现（2026-12-03）

插件自带的 Setup 四步（依赖、Rayrun token、云电脑与费用、第一个 bot）在壳窗口
内可用。DSH 自身会在首屏弹出 “Get started”（DeepSeek 登录或 API key），对
Rayrun 用户是误导；DSH models 插件为此提供配置项 `credentialOnboarding`，其注释
明确说“当原生壳自己负责凭据引导时关闭浏览器 API-key 步骤”。在受管 profile 的
`cordis.patch.yml` 里对 `ui-settings-models` 设 `credentialOnboarding: false`
后，该弹窗不再出现；Windows VM 已验证。

DSH 的 “Preview Notice” 仍会出现一次，由用户在
`ui-settings-general.welcomeNoticeVersion` 里显式确认；这是上游的产品声明，
不预置、不绕过。

受管 DSH_HOME/profile、上述 patch 和首启进入 Setup 已接入壳，见 §4.4；费用确认与
真实账号的端到端验证仍待做。

### 4.4 S2 壳侧实现与验证（2026-12-03）

壳现在管理自己的 DSH_HOME：Windows 在 `%LOCALAPPDATA%\RayrunBot\dsh-home`，其他
平台在 Electron `userData` 下；用户自己的 `~/.dsh` profile 不被读取或修改。首次
启动（无受管 profile 或缺插件）执行
`dsh plugin --profile web add`；优先使用 `resources/plugins` 下的两个 tarball
（`dsh-rayrun-computer-1.3.2.tgz`、`dsh-rayrun-bots-0.1.1-alpha.8.tgz`），没有时
回退到同版本的 npm pin。之后按 node_modules 里安装的版本检查；缺包或版本不符才
重装。每次启动写 `managed-patch.yml`，通过 `dsh web --patch` 在 profile 层之后
叠加 `ui-settings-models.credentialOnboarding: false`，不预置 DSH 的 Preview
Notice。

首次启动在认证跳转完成后用 `?setup=1` 再打开一次 Bots，直接进入 Setup；客户端只
把 `setup=1` 当作初始 screen，普通 web profile 的默认路径不变。便携包内的 bots
tarball 是当前 checkout 的构建（alpha.8），已包含该参数，VM 上首启直接进入
Setup；按 npm alpha.6 及更早版本安装（没有包内 tarball）时仍会停在 Bots（primary
首启说明和 setup 横幅）；npm alpha.8 已包含该参数，npm 路径同样生效。Rayrun
登录仍由 Setup 经云电脑插件的同源 RPC 完成（账号密码/微信/API token），token 只写
host vault，密码只在页面内存；DeepSeek key 交给 Rayrun credential，不进入页面或工作区。费用确认沿用插件 Setup
的计费文案和显式 Create 按钮；Rayrun 不提供建机前单价，因此不显示具体金额。启动
或插件安装失败时窗口回到壳失败页，日志里的 `token=` 查询参数在写入前脱敏。

本机 Linux 验证（DSH 0.2.2-rc.5、Node 24.15.0）：全新 shell 根目录经真实
`dsh plugin add` 安装两包 1.63s；`dsh web --patch` 认证跳转 303 → 带 cookie 加载
`?setup=1` 返回 200，页面包含两个 bundle 且注入 `"credentialOnboarding":false`。

Windows 11 VM（Electron 44.7.0，DSH Desktop 0.2.2-rc.5 CLI）部分通过：全新
`%LOCALAPPDATA%\RayrunBot` 经 `dsh plugin add` 安装两包（网络重试后 1m36s），
`managed-patch.yml` 写入正确；壳加载 Bots，DSH 的 DeepSeek 登录弹窗未出现，
Preview Notice 仍出现一次；首启的第二次 `?setup=1` 加载发生，但 alpha.6 忽略该
参数，页面停在 Bots（与上述 pin 缺口一致）。Setup 的 Dependency 步骤显示
`Installed · v1.3.2`、`Rayrun Bot host · Ready · v0.1.1-alpha.6`；Rayrun 步骤显示
token 输入与 “stores it in the DSH vault” 文案，未输入 token。关闭窗口后
`taskkill /T /F` 结束 DSH web 整棵树，`electron` 与 `DeepSeek Harness` 计数为 0；
shell 日志中没有 `token=`。

Windows 便携包插件本地安装（2026-12-03）：`resources/plugins/` 放两个 tarball
（bots 为当前 checkout，computer 为 1.3.2）；全新受管 profile 的 `dsh plugin add`
使用本地 tarball，pnpm 日志 `downloaded 0`；alpha.6 tarball 安装 **1.8s**，alpha.7
tarball 安装 **1.5s**（此前 npm 路径 1m36s）。profile 记录 `file:` 依赖；第二次
启动按 node_modules 里的版本判断已就绪，不重装。包内 bots tarball 含 `?setup=1`，
便携版首启直接进入 Setup（alpha.6 时 Dependency 显示 v1.3.2 / v0.1.1-alpha.6
Ready；alpha.7 时显示 v0.1.1-alpha.7 Ready）。alpha.8 tarball 安装 **1.5s**
（2026-12-04，VM 全新受管 profile），Dependency 显示 v1.3.2 /
v0.1.1-alpha.8 Ready；npm `alpha` 已指向 alpha.8。

Windows 便携目录（2026-12-03）：Electron 目录 + `resources/app` 组成
`Rayrun Bot.exe`；官方 DSH Desktop 运行时的副本放在 `resources/dsh`，壳解析该
副本的 `dsh.cmd`（`RAYRUN_DSH_CMD` 仍可覆盖）；两者都没有时失败关闭，不再回退
到已安装的 DeepSeek Harness 或 PATH。验证：把已安装的 DeepSeek Harness 目录改
名后启动便携版，壳日志显示 `resources\dsh\...\dsh.cmd`，Bots 正常加载。目录约
1.7 GB；这是 spike 的绿色目录，不是签名安装器。

Windows 便携卸载（2026-12-03）：`Uninstall Rayrun Bot.cmd` 默认通过应用的隐藏
模式（`--uninstall-cleanup`）停止此应用 bot 使用的 Running 云电脑（只 stop，
绝不 destroy），删除应用目录和桌面快捷方式，保留 `%LOCALAPPDATA%\RayrunBot`；
`--purge` 再删除该数据，`--no-cloud` 跳过云操作。没有 Rayrun 凭据或网络时卸载
继续并提示手动检查电脑状态。VM smoke：purge 模式删除应用/数据/快捷方式；默认
模式保留数据；cleanup 在无 token 时返回空列表并退出 0。测试：cleanup 3/3、
uninstall 5/5。

已完成（2026-12-04）：真实 Rayrun token 的向导、复用已有电脑的计费提示、
审批卡 Deny/Allow E2E、token 不进 renderer/页面与 shell 日志的实测，以及
`approvals.sync` 失败后继续轮询的修复与 VM 复验。
仍未做：新建电脑的显式费用确认；CA 代码签名证书、长期 HTTPS 更新源与插件随包版本更新机制。更新/回滚已在测试构建上通过（2026-12-07）。
已知缺口：电脑卡把 Paused 与 Stopped 都显示为 `sleeping`。

### 4.5 S3 未签名安装器原型（2026-12-04）

- 首个平台选 Windows；安装器用 NSIS 3，每用户安装到
  `%LOCALAPPDATA%\Programs\RayrunBot`，不要求管理员权限。MSIX 与 macOS 后置。
- 代码在 `apps/rayrun-bot-desktop/installer/`：`stage.mjs` 校验便携目录和
  `profile.mjs` 的插件 pin，`build.mjs` 找 `makensis` 并构建，`rayrun-bot.nsi`
  负责安装/快捷方式/卸载项；`test/installer.mjs` 覆盖输入校验、秘密文件名拒绝、
  makensis 参数和 NSIS 契约（每用户、只 stop、保留数据、无 destroy）。
- 从一个 alpha.8 便携目录构建了 zlib 原型（495 MB，SHA-256 `79d81495…`）。
  Windows 11 VM 静默 `/S` 安装到 `Programs\RayrunBot`，桌面/开始菜单快捷方式和
  HKCU 卸载项正确，安装版能加载 Bots；静默卸载后安装目录、快捷方式和卸载项
  移除，`%LOCALAPPDATA%\RayrunBot` 保留。测试：`installer` 13/13、全量
  `npm test` 44/44；`checks.yml` 的 `windows-checks` 首次运行成功
  （run `47364533236`，NSIS 3.13，fixture 安装包 83,358 B）。签名钩子
  `installer/sign.mjs` 已加入：证书在用户存储中，sign 后必须 verify 成功，
  否则删除安装包并失败关闭；CI 用自签名证书签 fixture 并通过 verify
  （run `47366048157`），真实证书/时间戳未配置。
- 尚未做：CA 代码签名证书与 RFC 3161 时间戳、长期 HTTPS 更新源、Windows
  构建机/CI（release-only workflow 已手动跑通）、证书长期保管、MSIX/macOS、
  全新干净机验收。签名 manifest、下载/安装与回滚已实现，并在测试构建上通过
  （2026-12-07，见 §4.7）。2026-12-06 已用自签名
  PFX 对真实 alpha.8 包完成一次构建、签名、VM 安装与 UI smoke（run
  `47646082144`）；测试 secrets 与私钥已删除。原型安装包不入库，也不对外分发。

### 4.6 Release-only 签名 workflow（2026-12-05）

- `.github/workflows/release-installer.yml` 仅 `workflow_dispatch`，不接
  push/PR；输入 portable zip 的 HTTPS URL、SHA-256、版本和可选 timestamp
  URL，要求 secrets `WINDOWS_CERT_PFX_BASE64` 与 `WINDOWS_CERT_PASSWORD`，
  缺失即失败。
- 下载并校验 zip（必须含 `RayrunBot/Rayrun Bot.exe`），用 NSIS + LZMA 构建，
  导入 PFX 到当前用户证书存储后删除临时 PFX，`signtool sign` 后要求
  Authenticode `Valid`；用 `tools/update-poc/release.mjs` 和
  `UPDATE_SIGNING_KEY` 生成签名的单文件 update manifest，只上传签名安装包、
  SHA-256 和 manifest artifact，不发布 npm 或 GitHub Release。
- `dry_run=true` 用 `create-fixture.mjs` 生成最小 portable 目录和自签名证书，
  仍用 `UPDATE_SIGNING_KEY` 签 manifest；用于在没有真实证书/zip 时验证完整
  构建、签名、manifest 和上传路径。2026-12-05 实测成功（run
  `47454766296`）：manifest 373 B，artifact 3 files/59,986 B。`version`
  必须大于 `min_version`。
- 2026-12-06 已用自签名 PFX 跑真实 589 MB portable zip（run
  `47646082144`）：安装包 359,630,536 B，signtool verify 与 Authenticode
  `Valid`，VM 静默安装 exit 0，UI smoke 5/5；测试 secrets 已删除。真实 CA
  生产 CA 证书、RFC 3161 时间戳和生产签名更新源仍未配置（测试 manifest
  与未签名 0.0.2 安装包已上线）。契约测试
  `apps/rayrun-bot-desktop/test/release-workflow.mjs` 与
  `tools/update-poc/test/update.mjs` 已覆盖。

### 4.7 App 更新消费者与安装流程（2026-12-06）

- `apps/rayrun-bot-desktop/update/consumer.mjs`：校验签名 manifest（公钥由
  调用方固定），只允许 HTTPS 下载并校验 SHA-256，必须注入经用户批准的
  installer runner；记录 current/previous，回滚时运行上一版 installer。
- 壳在用户确认后调用 consumer；runner 写
  `%LOCALAPPDATA%\RayrunBot\update\apply-update.cmd`，注册一次性的
  `RayrunBotUpdate` 计划任务（交互式 `/IT`）并立即运行。任务在 Electron
  进程树之外执行，等待 5 秒、静默运行安装器 `/S`、再启动 App；App 随后退出。
  这样安装器可以替换正在被旧进程占用的安装目录，且计划任务不会随 App
  退出被 job 杀掉。helper 使用固定任务名，下一次更新用 `/F` 覆盖。
- 更新状态在 `%LOCALAPPDATA%\RayrunBot\update\state.json`；下载和上一版
  installer 留在 `downloads/`，卸载默认保留。安装器先落盘并校验 SHA-256，
  没有自动下载或自动运行。
- 测试：`update-consumer` 7/7、`update-flow` 6/6，覆盖签名/版本/篡改、HTTPS、
  哈希、runner 缺失、失败不写 state、回滚和计划任务 helper 的路径/参数校验。

### 4.8 更新检查与内置更新源（2026-12-06）

- `apps/rayrun-bot-desktop/update/check.mjs` 获取并校验 HTTPS 签名 manifest，
  返回状态（`up-to-date` / `available` / `required`）、当前/目标/最低版本、
  安装包名、大小和签名状态。
- 壳的 `Help > Check for updates`（快捷键 `Alt+Shift+U`）先展示版本/大小/
  签名状态；用户必须点 `Download and install` 才会下载和安装，默认按钮是
  `Cancel`。没有自动检查、遥测或后台安装。
- `update/config.json` 内置永久 manifest URL
  `https://rayrunos.com/rayrun-bot/updates/latest.json`；环境变量
  `RAYRUN_UPDATE_MANIFEST_URL` 和 `RAYRUN_UPDATE_PUBLIC_KEY_FILE` 仅作测试
  覆盖。公钥固定在 `update/public-key.pem`，私钥不入库，保存在仓库外并作为
  `UPDATE_SIGNING_KEY` GitHub Actions secret。
- `build.mjs --version` 会把版本写入 `resources/app/package.json`，使
  `app.getVersion()` 与 NSIS `DisplayVersion` 一致；`--update-url` 可覆盖内置
  更新源。`create-fixture.mjs` 为 Windows CI 生成合法的 package/config JSON。
- 测试：`update-check` 6/6、`update-flow` 6/6。2026-12-05 的只读 VM 检查仍
  有效；2026-12-07 的真实 0.0.1 → 0.0.2 更新/回滚证据见
  [`../10-rayrun-verification.md`](../10-rayrun-verification.md) §3.1。

### 4.9 resources/app 打包（2026-12-05）

- `apps/rayrun-bot-desktop/installer/pack-app.mjs` 组装 `resources/app`：
  shell 文件、`update/` 的 check/consumer/kernel/public-key，以及
  `tools/update-poc/manifest.mjs` 的打包副本
  `update/kernel/manifest.mjs`。repo 内不复制 kernel。
- `update/kernel.mjs` 在 checkout 中加载 `tools/update-poc/manifest.mjs`；
  打包后模块不存在时回退到 `./kernel/manifest.mjs`，其他错误继续抛出。
- 安装器 `stage.mjs` 现在要求 `resources/app/update/check.mjs`、
  `kernel.mjs`、`kernel/manifest.mjs` 和 `public-key.pem`；秘密文件名扫描
  对这个公钥做精确放行。
- 测试：`pack-app` 3/3，验证打包后 check 走内置 kernel；本机便携源已重新
  pack，VM 已重新跑，安装器未重新跑。

### 4.10 Rayrun 登录、品牌与专用机（2026-12-05）

- Setup 的 Rayrun 步骤改为账号密码 + 微信扫码，调用 `dsh-rayrun-computer` 1.3.2
  的 `login.methods`、`login.password`、`login.wechat.start|status|cancel` 同源
  RPC；API token 保留为回退 tab。密码只在页面内存，token 只进 host vault。
- 微信窗口由云电脑插件的 host 侧启动（Windows 上为 Edge CDP），Bots 页面只轮询
  flow 状态；没有本地浏览器时回退为打开登录页 + token 回退。
- 云电脑步骤只复用名为 `rayrun-bot` 的专用机，不再自动采用账号里的其他机器。
- App shell 写入 `rayrun_bot_shell=app` cookie；Bots 客户端据此隐藏“回到
  DeepSeek Harness”，插件/浏览器路径保留。
- 品牌换成 Rayrun 蓝色 Boxes logo：插件 `icon.svg`、Bots header、App 窗口/启动页、
  NSIS 安装器/快捷方式图标。
- 测试：`client-contract`、`locale-audit`、`pack-app` 3/3、`installer` 13/13、
  全量 `npm test` 48/48；VM 实测见 `docs/10-rayrun-verification.md`（二维码窗口已
  拉起但未扫码，账号密码未用真实凭据提交，token 回退连接成功）。

### 4.11 App-only 卸载按钮（2026-12-05）

- Settings → Account 在 `rayrun_bot_shell=app` 时显示“Uninstall Rayrun Bot…”。
  `preload.cjs` 只暴露 `rayrunShell.requestUninstall()`，经 IPC
  `rayrun:uninstall` 到主进程；不用自定义 scheme（Chromium 会拦截）。
- 主进程弹出原生确认框，默认 Cancel；确认后等待 App 退出，再启动安装版
  `Uninstall.exe` 或便携 `Uninstall Rayrun Bot.cmd`。云电脑只 stop、不 destroy，
  用户数据默认保留，不提供 `--purge`。
- 测试：`client-contract`、`pack-app` 3/3、`installer` 13/13、`uninstall` 5/5；
  VM 实测按钮、确认框和 Cancel 后继续运行，未执行实际卸载。

### 4.12 显式建机费用确认与 Paused 状态（2026-12-07）

- Setup 的电脑步骤改为两步：先点 `Create cloud computer`，再在确认面板点
  `Create and start billing`；确认前不调用 `machine.create`，编辑名称或 Cancel
  不会建机。
- 电脑卡区分 Rayrun `Paused` 与 `Stopped`：Paused 显示“已暂停 / paused”，Open
  仍按 resume 处理；新增 `?computer=paused` 预览状态。
- 插件版本升到 `0.1.1-alpha.9`（未发布），App `MANAGED_PLUGINS` 与 profile 测试
  同步。测试：`manifest-check`、`locale-audit`、`client-contract`、
  `package-contents`、desktop `profile` 12/12，全量 `npm test` 53/53。
- 本机 DSH + 临时 profile + alpha.9 + headless Firefox：Paused 卡片/notice 通过；
  用测试用 fake `overview` 代理走到电脑步骤，确认面板出现，Cancel 后无
  `machine.create`。
- 已按 alpha.9 重建 0.0.3 测试安装包（359,700,144 B，未签名）并在 VM 静默安装；
  受管 profile 重装到 alpha.9，`tools/ui-smoke` 5/5。真实账号的建机确认面板仍未
  复验（账号已有专用机）；安装包未发布。

## 5. 安全不变量

- Rayrun token 只在 host/vault；renderer 和任何 RPC 响应都不含 token。
- DeepSeek key 只经 Rayrun credential injection；不写 workspace、日志、fixture。
- 审批仍在本地 host；shell 不代理审批、不新增默认放行。
- 不新增项目方账号、中继或控制面；shell 只连接用户自己的 Rayrun/DeepSeek。
- 外部浏览器页面与 App 内页面视觉上明确分开；App 内不显示用户看不懂的 localhost。
- 不 fork/vendor DSH core；DSH 版本、插件版本和 shell 版本都进版本矩阵。
- 默认无遥测；shell 不收集 prompt、key 或 workspace 内容。

## 6. 依赖与构建

- 新 app 目录（暂定 `apps/rayrun-bot-desktop/`）不属于插件 npm 包，不影响
  `packages/dsh-rayrun-bots` 的零依赖。
- Electron 是产品依赖；需要用户明确同意后加入。构建 Windows 安装包需要
  Windows/Windows CI、代码签名证书和更新源。
- DSH runtime 使用官方 npm 包并固定版本；插件 tarball 从本仓库发布产物取，
  不复制 `dsh-rayrun-computer` 源码。
- 安装器只从固定 HTTPS 源取产物并校验签名/哈希；失败回滚。
- S3 原型用 NSIS 3 做每用户安装，源码在 `apps/rayrun-bot-desktop/installer/`；
  `release-installer.yml` 提供手动 release-only 签名流程，但真实证书、
  生产时间戳和签名更新源仍未决。

## 7. 验收标准

- 干净 Windows：双击安装 → 打开 Rayrun Bot 独立窗口 → 向导 → 第一个 bot，
  全程不需要终端、DSH CLI 或手动浏览器标签。
- 窗口内不出现地址栏、localhost 或开发者后台；外部链接有明确提示。
- 关闭 App 再打开，bot、session、history 和设置仍在。
- Rayrun token 不在页面、日志或 RPC 响应；审批仍在本地。
- 安装器/更新失败可回滚；卸载保留用户数据并说明云电脑计费。
- 版本矩阵记录 shell、DSH、插件、云端镜像。

## 8. 未决项

| 问题 | 影响 | 何时决定 |
| --- | --- | --- |
| Electron vs Tauri | 安装体积、WebView 兼容、维护成本 | 已选 Electron（S0/S1 spike） |
| DSH npm 包固定版本 | 运行时和插件兼容 | 已固定 0.2.2-rc.5 |
| 安装器技术（NSIS/MSIX） | 维护成本、安装体验 | 原型用 NSIS；MSIX 后置 |
| Windows 构建 CI | 能否构建 | GitHub `windows-latest` 已加入 |
| 签名证书与时间戳 | 能否发行 | S3 |
| 自动更新源与回滚 | 普通用户升级 | S3 |
| macOS 是否同期 | 范围 | S4 |
| DSH 官方 Desktop 修复后是否回归 B1 | 产品路线 | 上游有稳定版后复审 |

## 9. 下一步

1. （完成）建 `apps/rayrun-bot-desktop/` 最小 Electron 壳（S0）。
2. （完成）在 Windows VM 上启动空窗口，确认独立窗口/无地址栏。
3. （部分完成）启动 DSH web 并在窗口内加载 Bots（S1）；DSH runtime 已随便携
   目录分发，插件也随包 tarball 本地安装；签名安装器发布仍未做。
4. （完成，2026-12-04）S2 受管 DSH_HOME/profile、首启 Setup、脱敏日志与真实
   Rayrun 账号向导/审批 Deny/Allow 已验证；新建电脑的显式费用确认未走。
   alpha.8 已发布，`?setup=1` 在 npm 路径也生效。
5. （进行中，2026-12-05）S3 未签名 NSIS 原型已构建，Windows 11 VM
   安装/卸载通过；`windows-latest` CI 与 release-only 签名 workflow 已加入，
   自签名 fixture 通过；App 更新消费者、状态/回滚、显式确认的
   `Help > Check for updates` 与计划任务安装 helper 已加入，0.0.1→0.0.2
   更新/回滚已在 VM 通过；alpha.9 的显式费用确认与 Paused 状态已实现
   （2026-12-07），待重建 App 包并 VM 复验；下一步是 CA 证书/时间戳、
   长期 HTTPS 更新源与全新干净机验收。
