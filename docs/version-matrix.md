# 版本矩阵

> 状态：2026-12-19。本文记录 DSH、云电脑依赖 `dsh-rayrun-computer` 与 Rayrun Bot
> 包的兼容范围，以及**实际验证过**的组合。它不承诺未测试的组合；实现状态仍以
> [`12-status.md`](12-status.md) 为准。
> 依赖边界见 [`08-integration.md`](08-integration.md)；验证环境缺口见
> [`10-rayrun-verification.md`](10-rayrun-verification.md)。
>
> 两种交付物（ADR-025）分别记录：**插件**按 DSH × `dsh-rayrun-computer` ×
> `dsh-rayrun-bots`；**App/安装包**另按 shell × 内置 DSH runtime × 包内插件 tarball
> × 依赖。插件 tarball 从 `packages/dsh-rayrun-bots` 构建，不在 App 内另写。

## 1. 声明范围

| 组件 | 声明 | 来源 |
| --- | --- | --- |
| DeepSeek Harness | `>=0.2.0-rc.2 <0.3.0` | `packages/dsh-rayrun-bots/package.json` 的 `engines.dsh` |
| `dsh-rayrun-computer` | `>=1.0.0 <2.0.0` | `packages/dsh-rayrun-bots/lib/dependency.js` |
| Node | `>=24` | `engines.node` |
| Rayrun Bot 插件 | checkout `0.1.1-alpha.9`（未发布）；npm `alpha` 仍是 `0.1.1-alpha.8` | `packages/dsh-rayrun-bots/package.json` |
| Rayrun Bot App | Windows 便携 + NSIS 安装器（测试构建未签名）；自签名签名链路、0.0.1→0.0.2 更新/回滚已在 VM 通过（2026-12-07）；0.0.3 测试安装包已 VM 安装/UI smoke 5/5；pin DSH `0.2.2-rc.5`、bots `0.1.1-alpha.9`（checkout tarball）、dependency `1.3.2` | `apps/rayrun-bot-desktop/profile.mjs`、[`plans/native-shell-plan.md`](plans/native-shell-plan.md) |

DSH `0.2.2-rc.5` 会读取并强制执行 `engines.dsh`：超出范围的插件行在合成时被禁用；
旧运行时忽略该字段。`dsh-rayrun-computer` 的版本由 host 在启动时读取，缺失或不在
1.x 时分别返回 `E_DEP_MISSING` / `E_DEP_VERSION`。依赖 `1.0.x` 使用单轮
`rayrun_agent`；`1.1+` 使用 detached `dsh.start/status/result`；`1.2+` 另有
host-callable `runtime.*`。npm `latest` 现为 `1.3.2`（`69c2dec`）：`1.2.2`
首次返回 machine credential 绑定名，`1.3.0` 增加 `credentials.save`，`1.3.1` 修正
显式保存时保留默认凭据，`1.3.2` 为文件与 runtime 调用缓存已确认的机器状态。
`1.2.1`（`3604e33`）没有 machine.credentials，默认 cloudHost 会回退 detached；
`1.2.0` 的 npm tarball 来自较旧的 `fe965c1`。

## 2. 已验证组合

| DSH | 依赖 | Rayrun Bot | Node | 验证内容 | 证据 |
| --- | --- | --- | --- | --- | --- |
| `0.2.0-rc.2`（Rayrun 镜像 `deepseek-harness@1`） | `1.0.0` | `0.1.0-alpha.0` | 24.22.0 | 两插件安装、bundle 合成、Bots/云电脑页面渲染、health、同源 POST 拒绝 | [`10-rayrun-verification.md`](10-rayrun-verification.md) §3.1 |
| `0.2.1-rc.5` | 未安装 | `0.1.0-alpha.0` | 24 | 只安装 Bots 包并合成配置；未启动 web、未调用云电脑插件 | `.github/workflows/checks.yml` 的 `dsh-plugin` job |
| `0.2.2-rc.5` | 未安装 | `0.1.0-alpha.0` | 24 / 26 | 只安装 Bots 包并合成配置 | 同上 |
| `0.2.2-rc.5` | 未安装 | `0.1.0-alpha.0` | 24 | 从 `npm pack` 的 tarball 安装并合成配置（当时 15 个文件；当前包 40 个文件由 `package-contents` 检查） | [`10-rayrun-verification.md`](10-rayrun-verification.md) §3.1（2026-11-22） |
| `0.2.2-rc.5` | `1.0.0` | `0.1.0-alpha.0` | 24 | 本机页面层 setup / Open / Stop / roster；依赖 RPC | [`10-rayrun-verification.md`](10-rayrun-verification.md) §3.1 |
| `0.2.2-rc.5` | `1.0.0` | `0.1.0-alpha.0` | 24 | 本机页面层真实一轮 session：已有 `rayrun-bot-test` 机器、bot 回复 `SMOKE_OK`、刷新后 transcript 仍在 | [`10-rayrun-verification.md`](10-rayrun-verification.md) §3.1（2026-11-22） |
| `0.2.2-rc.5` | `1.1.0`（main `720f30a`，未发布 npm） | `0.1.0-alpha.0` | 24 | Bots 页 detached `dsh.start/status/result`：task id 持久化，关闭页面并 kill 本地 DSH，重启后恢复 poll、收取 `reply.md`（`DETACHED_OK`），刷新后回复仍在 | [`10-rayrun-verification.md`](10-rayrun-verification.md) §3.1（2026-11-22） |
| `0.2.2-rc.5` | `1.1.0`（main `720f30a`，未发布 npm） | `0.1.0-alpha.0` | 24 | A8 续接：第一轮 `TURN1_OK` 后机器 stop、host 重启，第二轮由依赖自动唤醒机器并从 transcript 回答 `ALPHA`；刷新后两轮仍在 | [`10-rayrun-verification.md`](10-rayrun-verification.md) §3.1（2026-11-22） |
| `0.2.2-rc.5` | `1.2.0`（main `fe965c1`，未发布 npm） | `0.1.0-alpha.0` | 24 | Bots `runtime.*` client 经依赖 host RPC live：dev 机器 start 后 put/list/get/delete，测试后 stop | [`10-rayrun-verification.md`](10-rayrun-verification.md) §3.1（2026-11-22） |
| `0.2.0-rc.2`（镜像 `dsh-bot-devcheck@1`） | `1.2.0`（main `fe965c1`，未发布 npm） | `cloud-host/` assets | 24 | DSH headless 直接 `--session-id` 续接：`RUN1_OK` → `ALPHA`；host 两轮 `HOST1_OK` → `BETA` | [`10-rayrun-verification.md`](10-rayrun-verification.md) §3.1（2026-11-22） |
| `0.2.2-rc.5` | `1.2.0`（main `fe965c1`，未发布 npm） | `0.1.0-alpha.0`（`cloudHost` adapter）+ `cloud-host/` assets | 24 | Bots 页面 → adapter → `rayrun_files` → `cloud-host/` + DSH：`HOST_E2E_OK`；runtime 删除、机器 stop | [`10-rayrun-verification.md`](10-rayrun-verification.md) §3.1（2026-11-23） |
| `0.2.2-rc.5` | `1.2.0`（main `fe965c1`，未发布 npm） | `0.1.0-alpha.0`（自动 projection） | 24 | Bots 页面 → adapter 投影/校验 `cloud-host/` → host DSH：`HOST_E2E_OK`；runtime 删除、机器 stop | [`10-rayrun-verification.md`](10-rayrun-verification.md) §3.1（2026-11-23） |
| `0.2.2-rc.5` | `1.2.0`（main `fe965c1`，未发布 npm） | `0.1.0-alpha.0`（`cloudHost` adapter + `cloud-host/` assets） | 24 | scoped token + private `deepseek-flash`，两 bot 一个 `bot-host`：`MULTI_A_OK`/`MULTI_B_OK`，独立 session，queueDepth 0；runtime 删除、机器 stop | [`10-rayrun-verification.md`](10-rayrun-verification.md) §3.1（2026-11-23） |
| `0.2.2-rc.5` | `1.2.0`（main `fe965c1`，未发布 npm） | `0.1.0-alpha.0`（本地审批执行器 + cloud proposal bridge） | 24 | 真实 cloud proposal → 本地 sync → Allow → 真实 machine.stop → 停机 outbox → 重启补传；真实审批卡 Deny 无执行 | [`10-rayrun-verification.md`](10-rayrun-verification.md) §3.1（2026-11-23） |
| `0.2.2-rc.5`（本机）/ `0.2.0-rc.2`（镜像 `dsh-bot-devcheck@1`） | `1.2.0`（main `fe965c1`，未发布 npm） | `0.1.0-alpha.0`（本地审批执行器 + cloud proposal bridge） | 24 | 真实云 bot 结构化 proposal → 本地 sync → Allow → 真实 `machine.stop` → 停机 outbox → 重启补传；runtime 删除、机器 stop | [`10-rayrun-verification.md`](10-rayrun-verification.md) §3.1（2026-11-23） |
| `0.2.2-rc.5`（本机）/ `0.2.0-rc.2`（镜像 `dsh-bot-devcheck@1`） | `1.2.0`（main `fe965c1`，未发布 npm） | `0.1.0-alpha.0`（本地审批执行器 + cloud proposal bridge） | 24 | start 审批（幂等 done/Running）+ 下一轮 Recent approval outcomes context；runtime 删除、机器 stop | [`10-rayrun-verification.md`](10-rayrun-verification.md) §3.1（2026-11-23） |
| `0.2.2-rc.5`（本机）/ `0.2.0-rc.2`（镜像 `dsh-bot-devcheck@1`） | `1.2.0`（main `fe965c1`，未发布 npm） | `0.1.0-alpha.0`（本地审批执行器 + cloud proposal bridge） | 24 | denial：denied/not_executed、机器 Running；Continue bot 从结果 context 回答 denied | [`10-rayrun-verification.md`](10-rayrun-verification.md) §3.1（2026-11-23） |
| `0.2.2-rc.5`（本机）/ `0.2.0-rc.2`（镜像 `dsh-bot-devcheck@1`） | `1.2.0`（main `fe965c1`，未发布 npm） | `0.1.0-alpha.0`（本地审批执行器 + cloud proposal bridge） | 24 | pause：Paused + 停机 outbox → resume 后补传；resume 审批 done/Running；runtime 删除、机器 stop | [`10-rayrun-verification.md`](10-rayrun-verification.md) §3.1（2026-11-23） |
| `0.2.2-rc.5`（本机）/ `0.2.0-rc.2`（镜像 `dsh-bot-devcheck@1`） | `1.2.0`（main `fe965c1`，未发布 npm） | `0.1.0-alpha.0`（cloudHost runtime adapter） | 24 + Rayrun dev | 无 token → `E_TOKEN_REQUIRED`、无 bot 回复；保存 token → `RECOVERED_OK`；同一 host 连续两轮 pid/session 不变，`TURN1_OK` → `ALPHA`；删除 runtime + 重启本地 DSH → 新 pid、同 session，`RECOVERY_TURN` → `ALPHA`；runtime 删除、机器 stop | [`10-rayrun-verification.md`](10-rayrun-verification.md) §3.1（2026-11-24） |
| `0.2.2-rc.5`（本机）/ `0.2.0-rc.2`（镜像 `dsh-bot-devcheck@1`） | `1.2.0`（main `fe965c1`，未发布 npm） | `0.1.0-alpha.0`（cloudHost runtime adapter） | 24 + Rayrun dev | 本地 DSH 不重启；删除 `bot-host` 后下一轮自动重建（pid 636 → 668），同一 DSH session，`TURN1_OK` → `BETA`；runtime 删除、机器 stop | [`10-rayrun-verification.md`](10-rayrun-verification.md) §3.1（2026-11-24） |
| `0.2.2-rc.5`（本机）/ `0.2.0-rc.2`（镜像 `dsh-bot-devcheck@1`） | `1.2.0`（main `fe965c1`，未发布 npm） | `0.1.0-alpha.0`（cloudHost runtime adapter） | 24 + Rayrun dev | 三条消息入队后 SIGKILL 本地 DSH；本地停机期间云 host 完成 Q1；重启同一 `DSH_HOME` 后按序排空（`Q1_OK`/`Q2_OK`/`Q3_OK`），同一本地 session、host pid 635、云端 DSH session，无重复/丢失；runtime 删除、机器 stop | [`10-rayrun-verification.md`](10-rayrun-verification.md) §3.1（2026-11-24） |
| `0.2.2-rc.5`（本机） | `1.2.0`（main `fe965c1`，未发布 npm） | `0.1.0-alpha.0`（cloudHost runtime adapter） | 24 + Rayrun dev | host 挂载即恢复 detached task live：重启后不打开页面、不发 HTTP RPC，队列自动排空（`E1_OK`/`E2_OK`），同一 host pid 636 与云端 DSH session；`test/rpc-contract.mjs` 32/32；runtime 删除、机器 stop | [`10-rayrun-verification.md`](10-rayrun-verification.md) §3.1（2026-11-24） |
| `0.2.2-rc.5`（本机）/ `0.2.0-rc.2`（镜像 `dsh-bot-devcheck@1`） | `1.2.0`（main `fe965c1`，未发布 npm） | `0.1.0-alpha.0`（cloudHost routine scheduler） | 24 + Rayrun dev | 本地 DSH 在 due 前停止；云 host 自动 enqueue/执行 routine，reply `CLOUD_ROUTINE_OK`；重启后 sync 导入 history；runtime 删除、机器 stop | [`10-rayrun-verification.md`](10-rayrun-verification.md) §3.1（2026-11-24） |
| `0.2.2-rc.5`（本机） | `1.2.0`（main `fe965c1`，未发布 npm） | `0.1.0-alpha.0` | 24 + Rayrun dev | 干净 tenant（0 台机器）页面 setup 点击创建按钮 → `machine.create` 创建 `rayrun-bot-clean`（2C/2G、remote desktop），页面显示 `Created`；机器 stop，后按用户授权 destroy | [`10-rayrun-verification.md`](10-rayrun-verification.md) §3.1（2026-11-24） |
| `0.2.2-rc.5`（本机）/ `0.2.0-rc.2`（镜像 `dsh-bot@1`） | `1.2.0`（main `956d595`，未发布 npm） | `0.1.0-alpha.0`（cloudHost runtime adapter + `cloud-host/` assets） | 24.22 + Rayrun hosted prod | hosted prod 新 sandbox `rayrun-bot-prod-e2e`（guestd 0.6.0）冷启动 → `bot-host` runtime running pid 636 → bot 回复 `PROD_OK`（约 12 秒）；runtime 删除、机器 Stopped、未 destroy | [`10-rayrun-verification.md`](10-rayrun-verification.md) §3.1（2026-11-24） |
| `0.2.2-rc.5`（本机）/ `0.2.0-rc.2`（镜像 `dsh-bot@1`） | `1.2.0`（main `956d595`，未发布 npm） | `0.1.0-alpha.0`（cloudHost routine scheduler） | 24.22 + Rayrun hosted prod | 本地 DSH 在 due 前停止；云 host 于 14:48:16Z 产出 `CLOUD_ROUTINE_PROD_OK`；重启后 `routines.sync` imported=1，history 合并 routine user/bot；runtime 删除、机器 Stopped、未 destroy | [`10-rayrun-verification.md`](10-rayrun-verification.md) §3.1（2026-11-24） |
| `0.2.2-rc.5` | `1.0.0` | `0.1.0-alpha.0` | 24 + Rayrun 沙盒 | 云端 ingress、`dsh web` 部署与 token URL | [`09-deployment.md`](09-deployment.md)、[`10-rayrun-verification.md`](10-rayrun-verification.md) §3.1 |
| `0.2.2-rc.5`（本机）/ `0.2.0-rc.2`（镜像 `dsh-bot@1`） | `1.2.1`（npm） | `0.1.1-alpha.1`（npm，cloudHost adapter） | 24.22 + Rayrun hosted prod | 官方 registry 一条命令安装两包；临时 `DSH_HOME` health `version=0.1.1-alpha.1`；Stopped 机器 → `bot-host` pid 635 → `GOLDEN_OK`，约 10.0 秒；runtime 删除、机器 Stopped、未手动改包 | [`10-rayrun-verification.md`](10-rayrun-verification.md) §3.1（2026-11-25） |
| `0.2.2-rc.5`（本机）/ `0.2.0-rc.2`（镜像 `dsh-bot@1`） | `1.2.1`（npm） | `0.1.1-alpha.1`（npm，cloudHost adapter） | 24.22 + Rayrun hosted prod | 生产 `rayrun-bot-prod-e2e` 从 Stopped 启动，两个 bot 并发；一个 `bot-host` pid 636，分别回复 `MULTI_A_OK` / `MULTI_B_OK`，约 14.1 秒；runtime 删除、机器 Stopped、未 destroy | [`10-rayrun-verification.md`](10-rayrun-verification.md) §3.1（2026-11-25） |
| `0.2.2-rc.5`（本机）/ `0.2.0-rc.2`（镜像 `dsh-bot@1`） | `1.2.1`（npm） | `0.1.1-alpha.1`（npm，cloudHost adapter） | 24.22 + Rayrun hosted prod | headless Firefox：真实 Bots 页面创建 bot → `BROWSER_OK`；`rayrun.machine.pause` 审批 pending → Deny 不执行、机器 Running；Allow once 本地执行 pause、机器 Paused、execution done | [`10-rayrun-verification.md`](10-rayrun-verification.md) §3.1（2026-11-25） |
| `0.2.0-rc.2`（Rayrun 镜像 `deepseek-harness@1`） | `1.2.1`（npm） | `0.1.1-alpha.1`（npm） | 24.22.0 + Rayrun 在线沙盒 | A1：全新 `DSH_HOME` + 全新 pnpm store/cache，一条命令安装两包 7.38 秒；`dsh web` ready 2.56 秒；Bots + 云电脑两页 20.04 秒；只装 bots 时 health `E_DEP_MISSING` | [`10-rayrun-verification.md`](10-rayrun-verification.md) §3.1（2026-11-25） |
| `0.2.2-rc.5`（本机） | `1.2.1`（npm） | `0.1.1-alpha.1`（npm） | 24.15.0 | A2/A3：临时 profile + localhost 反向代理（`curl --interface wlp4s0`）；`connection.save` 写 vault、`overview` configured true、余额/机时/机器可见；`machine.create` 创建 `rayrun-bot-a3-20261125`（2 vCPU / 2048 MB / remote desktop true）到 Running 4.30 秒，stop 后 Stopped、未 destroy；`clearToken` 后 `configured:false` 且 `account` 返回 `token_required` | [`10-rayrun-verification.md`](10-rayrun-verification.md) §3.1（2026-11-25） |
| `0.2.2-rc.5`（本机）/ `0.2.0-rc.2`（镜像 `dsh-bot@1`） | `1.2.1`（npm） | `0.1.1-alpha.1`（npm，cloudHost）/ checkout（1s poll） | 24.15 / 24.22 + Rayrun hosted prod | A4：固定 `rayrun-bot-prod-e2e`、credential `dsh-model-sinnet`；`A4 Cloud Bot` 首轮约 16 秒回复 `A4_OK`；checkout 1s poll 后热轮 4.64 秒（npm alpha.1 仍 3s）；机器 `bots/a4-cloud-bot/` 含 transcript；runtime 删除、机器 Stopped、未 destroy | [`10-rayrun-verification.md`](10-rayrun-verification.md) §3.1（2026-11-25） |
| `0.2.2-rc.5`（本机）/ `0.2.0-rc.2`（镜像 `deepseek-harness@1`） | `1.2.1`（npm） | checkout（`computer.update`） | 24.15 + Rayrun hosted | `bot-update-smoke-20261126` 经 `computer.update` 换镜像：新机同名、带 `dsh-model-sinnet`，`/workspace/update-smoke.txt` 与 `.dsh` 保留；旧机改名 `...-pre-update-mwxk96k8` 并 Stopped，新机验证后 Stopped，二者未 destroy | [`10-rayrun-verification.md`](10-rayrun-verification.md) §3.1（2026-11-26） |
| `0.2.2-rc.5`（本机） | `1.2.1`（npm） | `0.1.1-alpha.1`（npm） | 24.15.0 + 全新 Rayrun 沙箱 | 全新 `DSH_HOME` 首次运行分段计时：安装 61.1/128.0s、web ready 5.3/6.1s、浏览器会话→bot 32.9s、首轮回复 15.9–16.2s；合计 1m55s–3m03s，未做单一连续签收；`dsh-model-sinnet` 失效，新 credential `dsh-model-firstrun-20261127`；机器 stop、未 destroy | [`10-rayrun-verification.md`](10-rayrun-verification.md) §3.1（2026-11-27） |
| `0.2.2-rc.5`（本机） | `1.2.1`（npm） | checkout（`0.1.1-alpha.1`） | 24.15 + `dsh-bot@1` | A6 cloudHost 真实 `rayrun.machine.pause` proposal：回合 idle→卡片 2.291s、proposal→卡片 0.464s、Allow→execution done 0.779s、机器 Paused 1.030s、Continue→working 21ms；机器 Stopped、runtime 删除、未 destroy | [`10-rayrun-verification.md`](10-rayrun-verification.md) §3.1（2026-11-27） |
| `0.2.2-rc.5`（本机） | `1.2.1`（npm） | checkout（`0.1.1-alpha.1`） | 24.15 + Rayrun dev | A5 detached 真实任务：本地 DSH 停止期间写出 `acceptance-dev-20261127.txt`（`REAL_TASK_OK` + UTC 时间），重开后 history 收到 `REAL_TASK_OK`；dev 机器 `rayrun-bot` / `deepseek-harness@1`；机器测试后按用户确认 destroy；cloudHost 预览路径未在 dev 复验（`dsh-bot@1` 无 credential slot、`deepseek-harness@1` guestd 409） | [`10-rayrun-verification.md`](10-rayrun-verification.md) §3.1（2026-11-27） |
| `0.2.2-rc.5`（本机） | `1.2.1`（npm） | `0.1.1-alpha.1`（npm） | 24.15 + Rayrun dev | 首次运行 dev 计时：安装 17.4s、web ready 5.8s、页面→首轮回复 35.8s、首轮回复 19.4s，合计约 59s；dev 本地 API、既有 credential、非空账号过滤；机器 destroy、token 撤销；非生产干净账号签收，三分钟门未关闭 | [`10-rayrun-verification.md`](10-rayrun-verification.md) §3.1（2026-11-27） |
| `0.2.2-rc.5`（本机） | `1.3.1`（npm） | main `d353eca` tarball（`0.1.1-alpha.1`，非 npm） | 24.15.0 + Rayrun hosted prod `sys520084` | 默认 cloudHost 生产签收：全新 `DSH_HOME` + 冷 pnpm store，安装 3.12s、web ready 3.84s、页面到首轮回复 10.9s（安装→首轮 29.1s）；`dsh-bot@1` 首轮 `SIGNOFF_FIRST_RUN_OK`；`session.send` 980ms 返回 attach 后 SIGKILL 本地 DSH，云端停机期间写出 `SIGNOFF_CLOUDHOST_OK`，重开同一 `DSH_HOME` 收取；机器记录后 destroy | [`10-rayrun-verification.md`](10-rayrun-verification.md) §3.1（2026-11-28） |
| `0.2.2-rc.5`（本机） | `1.3.1`（npm） | 本地 `0.1.1-alpha.2` tarball（未发布 npm） | 24.15.0 + Rayrun hosted prod `sys520084` | 零机器页面建机签收（用户授权 destroy `rayrun-bot-prod-e2e` 后 live machines=0）：全新 `DSH_HOME` + 冷 pnpm store，安装 3.46s、web ready 3.58s、页面到首轮 30.8s；`Create cloud computer` 真实 `machine.create` 4.55s → `rayrun-bot`（`dsh-bot@1`）；首轮 `SIGNOFF_ZERO_OK`；send 921ms attach 后 kill，云端 outbox 23:47:06Z，重启后收取 `SIGNOFF_ZERO_CLOUDHOST_OK`；测试机 destroy | [`10-rayrun-verification.md`](10-rayrun-verification.md) §3.1（2026-11-28） |
| `0.2.2-rc.5`（本机） | `1.3.1`（npm） | `0.1.1-alpha.2`（npm `alpha`） | 24.15.0 + Rayrun hosted prod `sys520084` | npm 产物签收（零机器账号）：官方 registry 安装 5.10s、web ready 3.59s、页面到首轮 34.8s；`Create cloud computer` 真实 `machine.create` 4.56s → `rayrun-bot`（`dsh-bot@1`）；首轮 `SIGNOFF_NPM_OK`；send 943ms attach 后 kill，云端写出 `SIGNOFF_NPM_CLOUDHOST_OK`，重启后收取；测试机 destroy | [`10-rayrun-verification.md`](10-rayrun-verification.md) §3.1（2026-11-28） |
| `0.2.2-rc.5`（本机，DSH web） | 未安装依赖（仅 bots） | `0.1.1-alpha.3`（发布前本地 checkout） | 24.15.0 | DSH workspace 绑定：New Bot 选择默认 workspace，host 解析并存入 `bot.json`；详情显示 title/path；解绑；受控副本镜像在 `bot-workspace`/`workspace-bind` 测试与页面 smoke 中验证 | [`12-status.md`](12-status.md) §3.1（2026-11-28） |
| `0.2.2-rc.5`（本机，临时 DSH web） | `1.3.1`（本地 checkout） | `0.1.1-alpha.3`（发布前本地 checkout） | 24.15.0 + Rayrun hosted `sys520084` | Superagent 委派 E2E（插件 RPC，无浏览器）：primary roster/delegate prompt；file-writer 写出 `DELEGATION_LIVE_OK`；send 1116ms attach 后 kill 本地 DSH，云端完成并由重启后的本地收取；worker 执行中 kill bot-host → 平台重启、记录 failed/`E_DELEGATION_INTERRUPTED`、fallback 且不重跑；worker approval 路由到 primary，Deny→not_executed，Continue prompt 带 denied；测试机 `rayrun-bot-delegation-20261128`（`dsh-bot@1`）destroy，live machines=0 | [`12-status.md`](12-status.md) §3.1（2026-11-28） |
| `0.2.2-rc.5`（本机，临时 DSH web） | `1.3.1`（本地 checkout） | `0.1.1-alpha.3`（发布前本地 checkout） | 24.15.0 + Rayrun hosted `sys520084` | Cloud host 自动刷新：stale runtime spec（无 `DSH_BOT_HOST_DIGEST`，pid 665）在下一回合等待空闲后 `runtime.put`，新 host pid 672 带 digest 并处理任务（`REFRESH_TWO`）；send 3853ms，任务未落在 stale pid；测试机 `rayrun-bot-refresh-20261128` destroy，live machines=0 | [`12-status.md`](12-status.md) §3.1（2026-11-28） |
| `0.2.2-rc.5`（本机，clean `HOME`） | `1.3.1`（npm） | `0.1.1-alpha.3`（npm `alpha`） | 24.15.0 + Rayrun hosted `sys520084` | npm 产物干净安装：官方 registry 安装两个包，profile 合成两个 bundle，health 报 `0.1.1-alpha.3` / 依赖 `1.3.1` ok；primary→file-writer 委派写入 `/workspace/npm-alpha3.txt`（`NPM_ALPHA3_OK`），send 6192ms，delegation done；测试机 `rayrun-bot-alpha3-20261128` destroy，live machines=0 | [`12-status.md`](12-status.md) §3.1（2026-11-28） |
| `0.2.2-rc.5`（本机，clean `HOME`） | `1.3.2`（npm） | `0.1.1-alpha.3`（npm `alpha`） | 24.15.0 + Rayrun hosted `sys520084` | 依赖 1.3.2 干净安装：官方 registry 安装两包，profile 合成两个 bundle，health 报 `0.1.1-alpha.3` / 依赖 `1.3.2` ok；安装包包含 `MACHINE_STATUS_TTL_MS` / `pinOverview`。本地 alpha.4 + 1.3.2 live 计时：热轮 `start-total` 891ms（machine-list 433ms、ensure-host 114ms、host-ready 171ms、inbox 173ms）；冷轮 projection 4051ms（上传/网络受限）；测试机 destroy | [`12-status.md`](12-status.md) §3.1（2026-11-28） |
| `0.2.2-rc.5`（本机，clean `HOME`） | `1.3.2`（npm） | `0.1.1-alpha.4`（npm `alpha`） | 24.15.0 + Rayrun hosted `sys520084` | npm alpha.4 产物：官方 registry 安装两包、profile 合成两个 bundle，health 报 `0.1.1-alpha.4` / 依赖 `1.3.2` ok；pinned live 冷轮 projection 1892ms、ensure-host 761ms、`start-total` 3942ms；热轮 `start-total` 1825ms（machine-list 866ms、ensure-host 286ms、host-ready 461ms、inbox 211ms）；测试机 `rayrun-bot-alpha4-20261128` destroy | [`12-status.md`](12-status.md) §3.1（2026-11-28） |
| `0.2.2-rc.5`（本机，clean `HOME`） | `1.3.2`（npm） | `0.1.1-alpha.5`（npm `alpha`） | 24.15.0 + Rayrun hosted `sys520084` | npm alpha.5 产物：官方 registry 安装两包 **5.4s**，profile 合成两个 bundle，health 报 `0.1.1-alpha.5` / 依赖 `1.3.2` ok、`rayrun-cloud-host` available；测试机建 primary + worker `docs`，primary 用 `rayrun-update-bot` 在 **7.7s** 内把 `docs` 更名为 `小溪` 并返回 `teammate-updated` notice；下一轮委派 **8.8s** 回复 `OK`，`bots.list` 显示 `docs=小溪`；测试机 `rayrun-bot-alpha5-20261130` destroy | [`12-status.md`](12-status.md) §3.1（2026-11-30） |
| `0.2.2-rc.5`（本机，clean `HOME`） | `1.3.2`（npm） | `0.1.1-alpha.6`（npm `alpha`） | 24.15.0 | npm alpha.6 产物：官方 registry 安装两包 **2.6s**，profile 合成两个 bundle，health 报 `0.1.1-alpha.6` / 依赖 `1.3.2` ok、`ready:true`；从同一安装打开 Bots 页面，确认 Workspace/Instructions summary、Computer 置顶、textarea composer、Settings tabs 和 host 已就绪；未接 Rayrun（本地 7090 未运行、生产 API 不可达），未创建机器 | [`12-status.md`](12-status.md) §3.1（2026-12-01） |
| `0.2.2-rc.5`（本机，clean `HOME`） | `1.3.2`（npm） | checkout（alpha.6 + setup 修复） | 24.15.0 + 本机 dev daemon `8080` | dev API Usage/Setup 成功态：隔离 `HOME`/`DSH_HOME`，只读 scoped token；页面显示 `Rayrun 已连接 · ¥239.39`，Usage `余额 ¥239.39 · 280.4 机时`，Settings `1 台云电脑`；Setup step 1「已连接」，step 2 采用已有 `budget-int-test`；未启动/停止/创建/销毁机器，token 已删除 | [`12-status.md`](12-status.md) §3.1（2026-12-02） |
| `0.2.2-rc.5`（本机，真实 profile） | `1.3.2`（npm） | checkout（alpha.6 + setup 修复） | 24.15.0 + Rayrun hosted `sys520084` | 生产 API Usage/Setup 成功态：7090 本地桥绑定 `wlp4s0`；Bots `Rayrun 已连接 · ¥9.64`，Usage `余额 ¥9.64 · 417.5 机时`，Settings `1 台云电脑`；Setup Rayrun 步骤 `已连接 · 余额 ¥9.56 · 1 台云电脑`，云电脑步骤采用已有 `rayrun-bot`；该次未创建/启动/停止/销毁机器 | [`12-status.md`](12-status.md) §3.1（2026-12-02） |
| `0.2.2-rc.5`（本机，临时 `HOME`/`DSH_HOME`） | `1.3.2`（npm） | checkout（alpha.6 + setup 修复） | 24.15.0 + Rayrun hosted `sys520084` | 一次性 `rayrun-bot-suppress-20261202`（`dsh-bot@1`）两轮 summary 抑制：worker proposal 各 1 条，总结轮 block 均 `proposal-suppressed`、未落盘；本地 sync 每轮 imported=1；测试机 destroy（HTTP 204） | [`12-status.md`](12-status.md) §3.1（2026-12-02） |
| `0.2.2-rc.5`（本机，临时 `HOME`/`DSH_HOME`） | `1.3.2`（npm） | checkout（alpha.6 + attachments） | 24.15.0 + Rayrun hosted `sys520084` | 一次性 `rayrun-bot-attach-20261202`（`dsh-bot@1`）：页面选 20 B `attach-smoke.txt` → chip → 发送；bot 回复 `ATTACHMENT_SMOKE_OK`；云端 `.rayrun/bots/attachment-smoke/uploads/...` 有 20 B 文件；测试 bot 删除、机器 destroy（HTTP 204） | [`12-status.md`](12-status.md) §3.1（2026-12-02） |
| `0.2.2-rc.5`（本机，临时 `HOME`/`DSH_HOME`） | `1.3.2`（npm） | checkout（alpha.6 + library） | 24.15.0 + Rayrun hosted `sys520084` | 一次性 `rayrun-bot-library-20261202`（`dsh-bot@1`）：bot 写出 `library-smoke.txt`（`LIBRARY_SMOKE_OK`，16 B）；`library.list/read` 返回该文件与原文；页面 Library tab 显示 16 B 并可预览/下载；测试 bot 删除、机器 destroy（HTTP 204） | [`12-status.md`](12-status.md) §3.1（2026-12-02） |
| `0.2.2-rc.5`（本机，临时 `HOME`/`DSH_HOME`） | `1.3.2`（npm） | checkout（alpha.6 + phases） | 24.15.0 + Rayrun hosted `sys520084` | 一次性 `rayrun-bot-phases-20261202`（`dsh-bot@1`）：bot 执行 `sleep 20`；阶段轮询 `thinking` → `tool:bash`（约 66 采样）→ `thinking` → idle；页面列表和 working row 显示 `正在使用 bash`；最终回复 `PHASES_OK`；测试 bot 删除、机器 destroy（HTTP 204） | [`12-status.md`](12-status.md) §3.1（2026-12-02） |
| `0.2.2-rc.5`（本机，临时 `HOME`/`DSH_HOME`） | `1.3.2`（npm） | checkout（alpha.6 + avatar update） | 24.15.0 + Rayrun hosted `sys520084` | 一次性 `rayrun-bot-avatar-20261202`（`dsh-bot@1`）：primary `superagent` 按请求用 `rayrun-update-bot` 把 worker `avatar-target` 的 monogram 改为 `X`/hue 42；`bot.json` 与 `teammate-updated` notice 一致；测试 bot 删除、机器 destroy（HTTP 204） | [`12-status.md`](12-status.md) §3.1（2026-12-02） |
| `0.2.2-rc.5`（本机） | `1.3.2`（npm） | checkout（`0.1.1-alpha.5` + 未发布委派收尾） | 24.15.0 + Rayrun hosted `sys520084` | 4 worker 路由矩阵：writer-a / writer-b / researcher 明确路由全部命中（8.7–13.4s）；直答问题不委派（5.7s，`2 + 2 = 4`）；歧义请求委派 writer-a；未知目标 Ghost 不委派（5.9s）；Slow Writer `sleep 30` 期间页面显示 worker working，39.0s 完成 `SLOW_OK`；测试机 `rayrun-bot-matrix-20261201` destroy | [`12-status.md`](12-status.md) §3.1（2026-12-01） |
| `0.2.2-rc.5`（Windows 11 VM，DSH Desktop CLI） | `1.3.2`（npm，受管 profile） | `0.1.1-alpha.6`（npm，受管 profile） | Electron 44.7.0 + Windows 11 Enterprise Eval 23H2 | 原生壳 S2 壳侧：全新 `%LOCALAPPDATA%\RayrunBot` 经 `dsh plugin add` 安装两包 1m36s；`dsh web --patch` 加载 Bots，DSH 的 DeepSeek 登录弹窗未出现（Preview Notice 一次）；Setup Dependency 显示 v1.3.2 / v0.1.1-alpha.6 Ready；关窗 taskkill 结束 DSH 树、electron/DeepSeek Harness 为 0，日志无 `token=`；便携 `Rayrun Bot.exe` 自带 `resources/dsh` 运行时，未设 `RAYRUN_DSH_CMD`、已安装 DeepSeek Harness 目录改名后仍加载 Bots（约 1.7 GB 绿色目录）；插件从 `resources/plugins` tarball 本地安装 **1.8s**（pnpm `downloaded 0`），首启直接进入 Setup，二次启动不重装；便携卸载默认 stop bot 使用的 Running 云电脑（不 destroy），`--purge` 删除数据；无 token 的 cleanup 返回空列表，VM purge/保留数据 smoke 通过；真实 Rayrun token/费用确认未做 | [`plans/native-shell-plan.md`](plans/native-shell-plan.md) §4.4（2026-12-03） |
| `0.2.2-rc.5`（本机，clean `HOME`） | `1.3.2`（npm） | `0.1.1-alpha.7`（npm `alpha`） | 24.15.0 | npm alpha.7 产物：官方 registry 安装两包 **2.5s**，`--dump-config` 与 DSH web 页面均包含两个 bundle（页面 41.9 KB）；未接 Rayrun，未创建机器 | [`12-status.md`](12-status.md) §3.1（2026-12-03） |
| `0.2.2-rc.5`（Windows 11 VM，Electron 44.7.0） | `1.3.2`（包内 tarball） | `0.1.1-alpha.7`（checkout tarball） | Windows 11 Enterprise Eval 23H2 + Rayrun hosted prod | 便携 App S2 真实账号（CDP 驱动真实 Electron 页面）：Setup 连接 `¥6.85 / 1 台`，复用 `rayrun-bot`（`dsh-bot@1`），首轮 `S2_E2E_OK`；审批 pause Deny → `not_executed`、Allow → `Paused`；token 不进 renderer/storage/shell 日志；机器 stop、未 destroy。缺口：未走新建计费确认 | [`12-status.md`](12-status.md) §3.1（2026-12-04） |
| `0.2.2-rc.5`（Windows 11 VM，Electron 44.7.0） | `1.3.2`（包内 tarball） | `0.1.1-alpha.7`（checkout tarball，SHA-256 `df414823…`） | Windows 11 Enterprise Eval 23H2 + Rayrun hosted prod | 审批轮询修复复验：全新受管 profile、真实 token；首轮后新的 `rayrun.machine.pause` proposal 在 9s 内自动显示（未刷新页面）；三张 pending 全部 Deny，机器 `Stopped`；未走新建计费确认 | [`12-status.md`](12-status.md) §3.1（2026-12-04） |
| `0.2.2-rc.5`（Windows 11 VM，Electron 44.7.0） | `1.3.2`（包内 tarball） | `0.1.1-alpha.8`（checkout tarball，SHA-256 `b59f0c4e…`） | Windows 11 Enterprise Eval 23H2 | 全新受管 profile 从 `resources/plugins` 安装 alpha.8 **1.5s**，首启 Setup 的 Dependency 显示 `Ready · v0.1.1-alpha.8`；未接 Rayrun | [`12-status.md`](12-status.md) §3.1（2026-12-04） |
| `0.2.2-rc.5`（Windows 11 VM，Electron 44.7.0） | `1.3.2`（包内 tarball） | `0.1.1-alpha.8`（checkout tarball） | Windows 11 Enterprise Eval 23H2 + NSIS 3.10 | 未签名 NSIS 原型（495 MB，SHA-256 `79d81495…`）：`/S` 安装到 `Programs\RayrunBot`，快捷方式/卸载项/Bots 加载通过；`/S` 卸载保留 `%LOCALAPPDATA%\RayrunBot`；无签名/更新/回滚 | [`12-status.md`](12-status.md) §3.1（2026-12-04） |
| `0.2.2-rc.5`（本机，clean `DSH_HOME`） | `1.3.2`（npm） | `0.1.1-alpha.8`（npm `alpha`） | 24.15.0 | npm alpha.8 产物：官方 registry 干净安装两包 **6.5s**（pnpm `reused 2, downloaded 0`），profile 与 `--dump-config` 均含两个 bundle；未接 Rayrun | [`12-status.md`](12-status.md) §3.1（2026-12-04） |
| `0.2.2-rc.5`（Windows 11 VM，Electron 44.7.0） | `1.3.2`（包内 tarball） | `0.1.1-alpha.9`（checkout tarball） | Windows 11 Enterprise Eval 23H2 + NSIS 3.10 | 0.0.3 未签名测试安装包（359,700,144 B，SHA-256 `d7c83f4d…`）：VM 静默安装 exit 0；受管 profile 从 alpha.8 重装到 alpha.9（pnpm `Done in 2.5s`）；`tools/ui-smoke` 5/5；未接真实 Rayrun，未发布 | [`12-status.md`](12-status.md) §3.1（2026-12-07） |
| `0.2.2-rc.5`（本机，临时 `HOME`/`DSH_HOME`） | `1.3.2`（checkout） | checkout（alpha.9 + Memory Contract v0） | 24.15.0 + Rayrun hosted `sys520084` | 真实云电脑 Memory E2E：一次性 `rayrun-bot-memory-20261216`（`dsh-bot@1`，credential `dsh-model-firstrun-20261127`）；bot `memory-e2e-bot` 写出带 frontmatter 的 `e2e-note.md` 与无 frontmatter 的 `plain.md`；`memory.list/read` 返回两项及 metadata/effective；上传 `.meta/e2e-note.md.json` 后 sidecar 优先且 `effective:false` 且 `.meta` 不列出；页面 Memory tab 预览 `MEMORY_E2E_NOTE_OK`；测试 bot 删除、runtime 删除（204）、机器 destroy（204） | [`12-status.md`](12-status.md) §3.1（2026-12-16） |
| `0.2.2-rc.5`（本机，临时 `HOME`/`DSH_HOME`） | `1.3.2`（checkout） | checkout（alpha.9 + Memory sidecar actions） | 24.15.0 + Rayrun hosted `sys520084` | 真实云电脑 Memory sidecar/UI E2E：一次性 `rayrun-bot-memory-actions-20261216`（`dsh-bot@1`）；`memory.expire plain.md` 写 sidecar 并读取 `effective:false`；`memory.supersede new.md` 给 `old.md` 写 `supersededBy` 且保留 frontmatter 元数据；列表不列 `.meta`；页面显示元数据并成功执行 Supersede/Expire；测试 bot 删除、runtime 删除（204）、机器 destroy（204） | [`12-status.md`](12-status.md) §3.1（2026-12-16） |
| `0.2.2-rc.5`（本机，临时 `HOME`/`DSH_HOME`） | `1.3.2`（checkout） | checkout（alpha.9 + Memory pages） | 24.15.0 + Rayrun hosted `sys520084` | 真实云电脑 Memory pages E2E：一次性 `rayrun-bot-memory-pages-20261216`（`dsh-bot@1`；首次创建冷启动 500 后重试成功）；bot 写出 `memory/pages/guide.md`（116 B，`type: page`）；`memory.pages.list/read` 返回页面与 metadata/effective；页面 Memory tab Pages 区预览 `PAGE_E2E_OK` 且无 Expire/Supersede；测试 bot 删除、runtime 删除（204）、机器 destroy（204） | [`12-status.md`](12-status.md) §3.1（2026-12-16） |
| `0.2.2-rc.5`（本机，临时 `HOME`/`DSH_HOME`） | `1.3.2`（checkout） | checkout（alpha.9 + Memory recall） | 24.15.0 + Rayrun hosted `sys520084` | 真实云电脑 Memory 召回 E2E：一次性 `rayrun-bot-memory-recall-20261216`（`dsh-bot@1`）；上传 `memory/prefs.md`（偏好主题 `obsidian-blue`）；bot `recall-e2e-bot` 回答 `obsidian-blue`；测试 bot 删除、runtime 删除（204）、机器 destroy（204） | [`12-status.md`](12-status.md) §3.1（2026-12-16） |
| `0.2.2-rc.5`（本机，临时 `HOME`/`DSH_HOME`） | `1.3.2`（checkout） | checkout（alpha.9 + Memory remember/export/scan） | 24.15.0 + Rayrun hosted `sys520084` | 真实云电脑 Memory 剩余项 E2E：一次性 `rayrun-bot-memory-remain-20261216`（`dsh-bot@1`）；`memory.remember` 拒绝 secret（400）、合法请求让 bot 写出 `teal-dashboard-highlights.md`（200 B）；`memory.read` scan clean；`memory.export` schema 1 含该 note；上传 `secret.md` 后 `memory.read` 返回 `scan:{flagged:true,kinds:['pii-email','token']}`；测试 bot 删除、runtime 删除（204）、机器 destroy（204） | [`12-status.md`](12-status.md) §3.1（2026-12-16） |
| `0.2.2-rc.5`（本机，临时 `HOME`/`DSH_HOME`） | `1.3.2`（checkout） | checkout（alpha.9 + Memory stage 2） | 24.15.0 + Rayrun hosted `sys520084` | 真实模型记忆评测基线：一次性 `rayrun-bot-memory-eval-20261216`（`dsh-bot@1`）；5 个 bot 的 preference/supersede/conflict/correction/unknown 回合 5/5 关键词检查通过；回合 6.2–9.1 s，recall 20–123 tokens，input 182–518/output 3–467 tokens，审批 0；测试 bot 删除、runtime 删除（204）、机器 destroy（204） | [`12-status.md`](12-status.md) §3.1（2026-12-16） |
| `0.2.2-rc.5`（本机，临时 `HOME`/`DSH_HOME`） | `1.3.2`（npm） | checkout（alpha.9 + Memory 阶段 3） | 24.15.0 + Rayrun hosted `sys520084` | Memory 阶段 3 真实云电脑 E2E + headless UI smoke：一次性 `rayrun-bot-phase3-20261219`（`dsh-bot@1`，credential `dsh-model-firstrun-20261127`）；默认关闭时首轮 `PHASE3_BASE` 无 notice；开启每 bot 自动 retain 后 `PHASE3_ACK` 回合附 `memory-retained`（`memory/notes.md`、`memory/pages/dashboard-project.md`）并合并 usage（`totalTokens:18845`，history 累计 `26884`）；关闭后 `memory.refreshPages` 产生可见回合并更新 pages；`memory.delete`/`memory.pages.delete` 删除正文/sidecar 并写不含正文的 `.meta/tombstones/` 元数据（note/page），再次删除 404、路径穿越 400；UI 开关/Update pages/二次确认删除通过；机器 destroy（204） | [`12-status.md`](12-status.md) §3.1（2026-12-19） |
| `0.2.2-rc.5`（本机，临时 `HOME`/`DSH_HOME`） | `1.3.2`（npm） | checkout（alpha.9 + Memory 阶段 3 + routine retain） | 24.15.0 + Rayrun hosted `sys520084` | Memory routine 自动 retain E2E：一次性 `rayrun-bot-routine-retain-20261219`（`dsh-bot@1`）；先 chat 启动 cloudHost 运行时，开启 bot `routine-retain-e2e2` autoRetain 并创建 1 分钟 routine；`routines.sync` 导入结果 `ROUTINE_RETAIN_OK` 带 `memory-retained` notice（`memory/pages/staging-project.md`、`memory/staging-project-theme.md`）；note/page 均含 `coral-blue`；关闭后镜像 `memory-settings.json` 更新 `autoRetain:false`；机器 destroy（204）；注：`totalTokens:12208` 来自启动 runtime 的前置 chat 回合，不属于 routine 结果（routine 结果不携带 usage）；该 E2E 运行于评审修正前，修正后只跑 Node 测试 | [`12-status.md`](12-status.md) §3.1（2026-12-19） |
| `0.2.2-rc.5`（本机，临时 `HOME`/`DSH_HOME`） | `1.3.2`（npm） | checkout（alpha.9 + 首轮召回修复） | 24.15.0 + Rayrun hosted `sys520084` | 真实云电脑 detached 记忆召回 E2E：一次性 `rayrun-bot-detached-memory-20261219`（`deepseek-harness@1`，credential `dsh-model-firstrun-20261127`）；修复前首轮 handoff 只有 `Memory recall unavailable`，修复后全新 bot `detached-recall-first` 首轮 handoff 含 `source: memory/theme.md` 召回块并回复 `obsidian-blue`（`memory.read` `effective:true`、`scan.flagged:false`）；机器 destroy（204） | [`12-status.md`](12-status.md) §3.1（2026-12-19） |
| `0.2.2-rc.5`（本机，临时 `HOME`/`DSH_HOME`） | `1.0.0`（本地 git tag `v1.0.0` 打包；npm 未发布 1.0.x） | checkout（alpha.9 + 首轮召回修复） | 24.15.0 + Rayrun hosted `sys520084` | 真实云电脑 `rayrun_agent` 记忆召回 E2E：同一一次性 `deepseek-harness@1` 机器；health 依赖 `1.0.0` ok、runtime `rayrun-agent` available；bot `agent100-recall-e2e` 回复 `obsidian-blue`（4020 ms），`memory.read` effective；机器 destroy（204） | [`12-status.md`](12-status.md) §3.1（2026-12-19） |
| `0.2.2-rc.5`（本机，临时 `HOME`/`DSH_HOME`） | `1.3.2`（npm） | checkout（alpha.9 + 首轮召回修复） | 24.15.0 + Rayrun hosted `sys520084` | 可重复实时记忆评测 `tools/bot-eval/live-memory.mjs`：一次性 `rayrun-bot-memory-eval-20261219`（`dsh-bot@1`）；5 场景 × 3 次 15/15（`pass^3=true`），审批 0，回合墙钟 p50 5.67–5.86 s、recall 20–123 tokens、total tokens p50 5,858–6,183；测试 bot 删除、机器 destroy（204） | [`12-status.md`](12-status.md) §3.1（2026-12-19） |

2026-11-27 按用户明确清理授权 destroy 13 台旧测试机（CI deploy、A1/A3、
computer update、A6、首次运行计时）；仅保留 `rayrun-bot-prod-e2e`（Stopped、
未 destroy）。表中“机器 stop、未 destroy”是当次测试收尾；之后的清理不改变当次
验证证据。2026-11-27 起 `computer.update` 在迁移成功后 destroy 旧机
（`computer-update.mjs` 9/9）；表中 2026-11-26 的旧机 Stopped、未 destroy 是当次
行为，真实 Rayrun 的 destroy 路径未复验。同日依赖 1.2.2+ 默认切到 cloudHost，
Setup/电脑更新目标镜像随 runtime 变为 `dsh-bot@1`；上表 cloudHost 行仍是显式启用
时的历史组合。2026-11-27 稍后已在 dev 验证默认 cloudHost 合盖：health
`runtime=rayrun-cloud-host`；Rayrun 修复 dev 镜像（`deepseek-harness@1` guestd
0.6.0、`dsh-bot@1` 补 credential slot），dependency 本地补
`shapeSandbox.credentials`。机器 `rayrun-bot-cloudhost-accept-20261127` 上，
本地 DSH 被杀期间云端写出 `REAL_CLOUDHOST_OK` / `DEFAULT_CREDENTIAL_OK` 文件，
重开后 history 收到 `CLOUDHOST_DEFAULT_OK`；机器已按用户明确指令于
2026-11-27T14:54:17Z destroy（`api_delete`），runtime 删除、dev token 撤销。限制：
dev only；dependency 修复已在 `1.2.2`（`75e285d`）发布，当前 latest `1.3.2`，dev 镜像是手工修补；生产干净账号仍未
复验。2026-11-28 生产签收使用 main `d353eca` 的 tarball，而不是 npm `alpha.1`：
npm `0.1.1-alpha.1` 发布于 2026-11-25，不含 2026-11-26/27 的 UX trust pass、
默认 cloudHost、send acceptance 和 Issue #4/#6 修复。随后按用户授权 destroy
`rayrun-bot-prod-e2e`，在零机器账号用本地 alpha.2 tarball 完成页面真实建机
（`Create cloud computer` → `machine.create` 4.55s，`rayrun-bot`/`dsh-bot@1`），
安装到首轮 30.8s，合盖通过；测试机记录后 destroy。2026-11-28 的 workspace 绑定与 superagent 委派在本地 `0.1.1-alpha.3`
checkout 上验证（当时未发布；临时 profile 只安装 bots 包，DSH web 自带 workspace
registry；页面 smoke 与契约测试见 [`12-status.md`](12-status.md) §3.1）。
`0.1.1-alpha.2` 随后通过 `publish.yml` 发布到 npm `alpha` tag（run
`46085724676`），同一路径从 npm 干净安装复验：安装 5.10s、页面到首轮 34.8s、
合盖通过（`SIGNOFF_NPM_CLOUDHOST_OK`）。`0.1.1-alpha.3` 随后通过
`publish.yml` 发布（run `46102199971`，`latest` 仍为 `0.1.0-alpha.0`），
并从 npm 干净安装 + primary→worker 委派 live 复验（§3.1）。

“未安装”表示该 CI 矩阵只验证 Bots 包本身能安装和合成，不验证依赖或云端行为。
表中“未发布 npm”是当次验证时的状态。当前包版本是 `0.1.1-alpha.8`，npm `alpha`
tag 指向它（run `47344814024`，tag commit `5bfbfa0`，`_npmUser=GitHub Actions`）。
干净 `DSH_HOME` 安装 alpha.8 两包 **6.5s**（pnpm `reused 2, downloaded 0`），
profile 与 `--dump-config` 均含两个 bundle；alpha.6/alpha.7 的旧读数保留在表中。
`latest` 仍是旧的 `0.1.0-alpha.0`，稳定版尚未发布。
表中“机器 stop”是当次测试收尾动作；devcheck 的 `rayrun-bot`、`rayrun-bot-idle`、
`rayrun-bot-scoped`、`rayrun-bot-coldstart` 与 botclean 的 `rayrun-bot-clean` 已于
2026-11-24 按用户明确授权 destroy；dev 侧现无 bot 测试机。botclean 租户保留。

依赖 main `956d595` 已移除 `worker_files_unavailable` 映射（来自依赖侧 live 测试
脚本的 fetch mock 误拦截 `.../node_modules/dsh-rayrun-computer/...`，不是平台
file API），CI Node 22/24 全绿；已包含在 npm `1.2.1`（`gitHead=3604e33`）；本仓库
未采用该码的特殊重试。
hosted `rayrun-bot-test` 在收窄 mock 后冷启动 8.8 秒成功（`REAL_FIX_OK`）；
dev `rayrun-bot-coldstart` 冷启动成功（`COLD_OK`），后按用户授权 destroy。
三台 hosted 测试机保留、保持 Stopped，清理待用户确认。2026-11-24 生产 daemon
部署到 `5c2ff48`（build 493，tag `prod-20261124-2`），包含 `rayrun-bot-gaps`；
`/v1/runtimes`、`/v1/ci/capabilities` 未认证返回 401；CI 代码已上生产但
`RAYRUN_GITHUB_CI_ENABLED` 未开。hosted `rayrun-bot-test` 首次 `runtime.put`
返回 409 `guestd_outdated`（`E_GUESTD_OUTDATED`）。2026-11-24 已发布
`dsh-bot@1`（guestd 0.6.0、DSH 0.2.0-rc.2、manifest `DEEPSEEK_API_KEY`），
平台测试 sandbox 的 `runtime.put` 返回 200；2026-11-24 hosted 用户租户
cloudHost 聊天 E2E 通过（`rayrun-bot-prod-e2e`，`PROD_OK`，约 12 秒，runtime
删除、机器 Stopped、未 destroy）；生产 routine E2E 已通过（`CLOUD_ROUTINE_PROD_OK`，2026-11-24）。
2026-11-24 对依赖 main `956d595` 跑本仓库全部 `test/*.mjs`，离线检查通过
（不含 live）。

S6（2026-11-24，本地 tarball）：`dsh plugin add` 一条命令安装两个包会同时选中
两个 bundle；只安装 bots 包即使声明依赖，也只会安装依赖包、不启用依赖 bundle。
因此文档写“一条命令装两个包”，不写“单包安装”。

## 3. 安装与打包检查

`dsh-rayrun-bots@0.1.1-alpha.7` 已通过 `publish.yml` 发布到 npm（2026-12-03，`alpha` tag，run `47136524905`，tag commit `c0b98e2`；上一版 alpha.6 为 run `46587343963`，alpha.5 为 run `46455017960`）；依赖
`dsh-rayrun-computer@1.3.2` 也已发布（latest，`69c2dec`；`1.2.2` 起有
machine.credentials，`1.3.0` 起有 credentials.save，`1.3.2` 起缓存文件/runtime
调用的机器状态）。`1.2.1` 及更早没有
machine.credentials，默认 cloudHost 会回退 detached。本机默认 registry 是 npmmirror，
可能滞后；安装验证用 `--registry=https://registry.npmjs.org` 或等待镜像。

一条命令安装两个包（已用官方 registry 验证两个插件都加载、health `ok`）：

```bash
npm_config_registry=https://registry.npmjs.org \
  dsh plugin --profile web add \
  dsh-rayrun-computer@1.3.2 dsh-rayrun-bots@0.1.1-alpha.8
```

从 checkout/tarball 安装（开发/离线）：

```bash
# checkout
dsh plugin --profile web add /absolute/path/to/packages/dsh-rayrun-bots

# tarball（当前源码版本）
npm pack ./packages/dsh-rayrun-bots --pack-destination /tmp
dsh plugin --profile web add /tmp/dsh-rayrun-bots-0.1.1-alpha.8.tgz
```

`node packages/dsh-rayrun-bots/test/package-contents.mjs` 用
`npm pack --dry-run --json` 校验 tarball 内容：host half、client half、locale、
`cordis.patch.yml`、`lib/*.js`、`icon.svg`、README 和 LICENSE 必须在；`test/`、
`docs/`、`tools/`、`node_modules/`、`.env` 和 `.tgz` 不得进入。

npm 归属与 OIDC trusted publishing 已配置；发布只走 `.github/workflows/publish.yml`
的 Release 事件，`NPM_TOKEN` / `NODE_AUTH_TOKEN` 必须保持 absent。

## 4. 未验证

- 官方 DSH 桌面（Electron）的创建、安装器、更新、卸载与再分发（R-G001）；
  D-S1a 2026-12-03 已在 Windows 11 VM 部分验证安装器静默安装、desktop profile
  初始化和 Desktop 自带 `dsh.cmd plugin add`；Desktop 外壳启动 fetch 失败，
  更新/卸载/再分发仍未验证；
- 依赖 1.1.0 发布到 npm 后安装（今天从 main `720f30a` checkout 验证）；同一
  host 不重启的连续两轮 detached；
- 依赖 1.2.0 `runtime.*` 发布到 npm 后安装（今天从 main `fe965c1` checkout 验证）；
- DSH `0.2.2-rc.5` 的 subprocess/terminal 完整安装路径（R-G005）；
- 镜像 DSH `0.2.0-rc.2` 与本机/桌面 `0.2.2-rc.5` 的功能一致性（R-G007）；
- 稳定版发布：`0.1.1-alpha.7` 已通过 `publish.yml` 从 `v0.1.1-alpha.7` Release
  发布（npm `alpha` tag），并从 npm 干净安装签收；`latest` 仍是旧的
  `0.1.0-alpha.0`，稳定版尚未发布。
- `0.1.1-alpha.8` 发布：已通过 `publish.yml` 从 `v0.1.1-alpha.8` Release 发布
  （npm `alpha` tag，run `47344814024`），并完成 npm 干净安装签收。

新增验证后更新本表；不要把未测试的组合写成已支持。
