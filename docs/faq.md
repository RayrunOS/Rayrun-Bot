# 常见问题

*状态：2026-12-03。Pre-alpha。两个独立项目：云电脑插件
[RayrunOS/dsh-rayrun-computer](https://github.com/RayrunOS/dsh-rayrun-computer)
独立可用；本仓库的 bot 层在它之上构建，并把它作为外部依赖复用。本仓库维护两种
交付物（ADR-025）：DeepSeek Harness 插件和 Rayrun Bot App/安装包。实现状态以
[12-status.md](12-status.md) 为准；本文只给短答，细节见[系统架构](01-system-architecture.md)、
[安全](07-security.md) 和[路线图](plans/roadmap.md)。*

## 我需要先会用 DSH 吗？

看用哪种交付物。**插件**（给已经在用 DSH 的人）要求先按 DSH 官方仓库安装 DSH，
能运行 `dsh web` 或桌面 App，再装两个插件。**Rayrun Bot App/安装包**（给不想碰
DSH CLI 的人）自带官方 DSH runtime 和插件，不需要先装 DSH；当前是 Windows 便携
spike，签名安装器/自动更新尚未发布。两种交付物都不替你托管账号或 key。

## 插件和安装包有什么区别？现在能用吗？

- **插件**：`packages/dsh-rayrun-bots`，用 `dsh plugin add` 装进用户自己的 DSH
  profile，在 DSH web/桌面里打开 Bots；npm `alpha` 可用。
- **安装包/App**：`apps/rayrun-bot-desktop` 的独立 Rayrun Bot 窗口，随包携带官方
  DSH web runtime、两个插件和卸载脚本；当前是 Windows 便携目录（spike），签名
  安装器/自动更新待做。

bot 行为只有一份插件代码；App 不 fork、不复制插件。两种交付物受同一组安全不变量
约束。细节见[原生壳计划](plans/native-shell-plan.md)。

## 它会一直扣费吗？停机会怎样？

云电脑 Running 时按 Rayrun 的规则计机时。Stop 结束计算计费，但磁盘和 workspace
还在，Rayrun 可能继续收存储费；以 Rayrun 控制台为准。创建或启动电脑、会唤醒电脑的
turn 和 routine 都会花钱。本项目不收款、不设 spend cap、不自动 destroy；余额耗尽时
平台可能强制销毁机器和磁盘，所以低余额也是数据丢失风险。

## “沙箱”是什么？

Rayrun API 把云电脑叫 sandbox；Bots UI 叫“云电脑”。每人一台，由你的 bot 共享；
它是 agent 的容器，不是 bot 的安全沙箱，也不是审批边界。

## 这是 SaaS 吗？

不是。两种交付物都是 MIT 许可的开源软件：DeepSeek Harness 插件和 Rayrun Bot
App/安装包。没有项目方托管的服务、账号、中继或控制面：你带自己的 Rayrun 账号和
DeepSeek API key。代码跑在你的机器和你的云电脑上。

## 软件免费，我付钱给谁？

云电脑付给 Rayrun，token 付给 DeepSeek。Rayrun 按秒给云电脑计费（写作时 2 vCPU /
2 GiB 常开约 ¥57.6/月）；模型用量记在你的 DeepSeek 账号上。本项目不收款，也不转售
算力或 token。

## 用哪个模型？

DeepSeek，用你自己的 DeepSeek API key。key 存在 Rayrun credential 里，注入你云电脑
内的 agent 进程；模型调用来自那台机器，不来自本项目。

## 能用其他模型供应商吗？

未设计、未测试。本产品只接通 DeepSeek 凭据路径。DSH 本身可以接其他模型供应商，但
那条路径超出 v0.1，必须先验证才能声称支持。

## 能指向 E2B 之类的其他云后端吗？

不能。集成是 Rayrun 专用的：工具直接调用 Rayrun API。供应商抽象是一个未决决策，v0.1
没有计划；以后要加，是对插件云层的重新设计，不是一个配置开关。

## 我的 Rayrun token 安全吗？

设计上应该安全：token 留在 host 侧的 DeepSeek Harness 凭证库里，页面永远拿不到；
page→host 调用是同源、origin 校验的 RPC。密码只存在内存里。残余风险——host 被攻陷、
同一 profile 里的恶意插件——见 [07-security.md](07-security.md)。

## 我的 DeepSeek key 安全吗？

key 存在 Rayrun credential 里，只注入 agent 进程；机器里的 `exec` shell 读不到它，
插件也不读它。“永不进日志”仍是待验证的设计声明——见
[12-status.md](12-status.md) 和 [07-security.md](07-security.md)。云供应商本身能否读到
存储的 credential **未验证**；不要假设它读不到。

## 需要装两个插件吗？

今天需要：Rayrun Bot，以及独立的
[RayrunOS/dsh-rayrun-computer](https://github.com/RayrunOS/dsh-rayrun-computer)
项目。Rayrun Bot 把它当作外部依赖复用，不修改、不 fork、不 vendor。两个包都在
npm 上。用**一条** `dsh plugin add` 把当前钉住的
`dsh-rayrun-computer@1.3.2` 和 `dsh-rayrun-bots@0.1.1-alpha.6` 装进同一个 DSH
profile，会同时启用两个 bundle。`0.1.1-alpha.6` 在 `alpha` tag 上；`latest` 仍是
`0.1.0-alpha.0`，不带版本的安装不会选中它。`0.1.1-alpha.7` 已准备，待
`v0.1.1-alpha.7` Release 发布；发布后把版本换成 alpha.7。只安装 Rayrun Bot 并在
`package.json` 声明依赖，只会安装依赖包，不会自动启用依赖 bundle。命令见根
README；版本组合以 [version-matrix.md](version-matrix.md) 和
[12-status.md](12-status.md) 为准。

## 为什么这个仓库文档这么多？

因为这是一个从设计起步的项目，而且 bot 层仍在构建中。它不是云电脑插件的 monorepo：
那个包是独立项目，位于
[RayrunOS/dsh-rayrun-computer](https://github.com/RayrunOS/dsh-rayrun-computer)，
并保持独立。文档记录产品方向、架构、审批和验证证据；代码按 v0.1 计划逐步落地。

## 今天能做什么？

从官方 registry 一条命令安装两个插件，见根 README。云电脑插件提供机器生命周期、
命令、文件、桌面、任务委派和 workspace sync；它是独立项目，不是本仓库的一部分。
Bot 页可以保存名册，并已在真实浏览器验证创建 bot、发送一轮、审批 Deny/Allow、附件
上传、资料库和思考阶段；示例 bot 仍是页内预览。v0.1 尚未签收：稳定版未发布，A11
key 轮换未完成。三分钟首次运行门已在维护者账号上达到。当前状态与证据见
[12-status.md](12-status.md)（2026-12-03）。更长的运行说明见
[安装与运行](09-deployment.md)。

## 和 Grok Bot 有什么不同？

Grok Bot 是托管产品：xAI/Cursor 运行机器，模型包含在订阅里，客户端是他们分发的专用
App。本项目与托管相反——开放代码、你的 Rayrun 账号、你的 DeepSeek key、DSH 作为
客户端。它借鉴产品形态（有名字的 bot 共享一台持久电脑，bot 需要你时出现审批），但
不是克隆，也没有市场、移动 App 或托管 onboarding。

## 和 dsh-superagent 或 OpenMausBot 有什么不同？

`dsh-superagent` 是 DeepSeek 针对单个 GitHub 仓库的研究原型：本地运行，没有云电脑，
明确仅供参考。OpenMausBot 是更广的 Apache-2.0 自托管产品，云桌面是外部服务；它是有用
的 UX 参考，但不是 Rayrun/BYO 集成。本项目的赌注更窄：DSH 是大脑，Rayrun 是电脑，
凭据是用户本来就拥有的。致谢名单见[灵感调研](research/inspiration.md)。

## 如果我忘了停电脑会怎样？

你会按秒继续付费。Rayrun 今天没有平台侧 idle auto-stop；云电脑包有可选的
`idle_stop_minutes`，会 stop（不 destroy）空闲机器，但计时器在 host 内存里，重启就丢。
`max_lifetime_seconds` 会停机且不重启。余额耗尽时，平台可能 force-destroy 你组织内
的机器和磁盘——所以要把余额当作数据丢失风险，而不只是成本。

## 审批在工作吗？

本地 typed 动作已能审批并执行（ADR-019，2026-11-23）：提案由本地 DSH host 重新
校验，用户决定只写本地，批准后本地 executor 用你的 Rayrun token 执行
`rayrun.machine.start/stop/pause/resume`；拒绝/过期/重放/崩溃 claim 都不执行。云端 proposal
bridge 已 live：bot 输出结构化 block，cloud host 写提案，本地 `rayrun_files` 导入，
Allow 后真实 stop，停机时结果落本地 outbox、重启后补传；start、denial/Continue 和
下一轮结果 context 也已真机通过。pause/resume 也已 live；其他动作和云端凭据动作仍未
验证。云电脑是 agent 的安全容器；容器内 worker 按设计使用 `danger-full-access`
（ADR-020），agent 在自己的 workspace 内不受审批约束。审批只覆盖离开容器、影响账号的
typed 动作，不是 agent containment。云端凭据动作仍需 Rayrun 提供 host/agent 隔离或
host-only 端点（ADR-001）。云端 bot 仍应只跑在你准备失去的凭据和机器上。

## 能自托管吗？

我们这边没有可自托管的东西——没有服务器。你的 DSH 在本地运行。Rayrun 的 CLI 可以
指向自托管的 Rayrun 部署，但那是 Rayrun 的产品，不是本项目的，而且对本用例未验证
（TBD）。

## 上 npm 了吗？能作为插件安装吗？

在。`dsh-rayrun-bots@0.1.1-alpha.6` 在 npm 的 `alpha` tag 上，`latest` 仍是
`0.1.0-alpha.0`，没有稳定版。`0.1.1-alpha.7` 已准备，待 `v0.1.1-alpha.7`
Release 发布。`dsh-rayrun-computer@1.3.2` 在 `latest`。安装不是
不带版本的 `npm install`：用一条 `dsh plugin --profile web add` 同时装这两个
版本，然后重启 DSH。只装 bots 包不会启用云电脑 bundle。命令和限制见根 README，
版本组合以 [version-matrix.md](version-matrix.md) 和 [12-status.md](12-status.md) 为准。
开发或离线仍可从 checkout 安装。

## 我的数据会被上传到什么地方吗？

不会传到我们这里：没有项目服务器。你的 workspace 被推到你自己的 Rayrun 云电脑，
prompt 从那台机器发往 DeepSeek，Rayrun 和 DeepSeek 的条款适用于到达它们的数据。
本仓库不发送遥测。

## 路线图是什么？

简短版：v0.1 的插件路径是 bot 插件加云电脑依赖，跑在 `dsh web` 上，包含一台电脑、
一份 bot 名册、fail-closed 审批和成本栏；第二种交付物是 Rayrun Bot App/安装包
（ADR-025），当前是 Windows 便携 spike，签名安装器/自动更新待做；v0.2 用你自己的
bot token 加 IM 通道。退出标准与“不做什么”清单见[路线图](plans/roadmap.md)。
