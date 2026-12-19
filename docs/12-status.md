# 12 — 实现状态

> 状态：2026-12-19。本文是 Rayrun Bot **实现状态的唯一事实源**。根 `README.md` 是
> 营销页，不承载状态，也不作为事实依据；其他文档提到“今天能做什么、验证到哪一步”
> 时以本文为准。验证证据见 [`10-rayrun-verification.md`](10-rayrun-verification.md)
> 与 [`version-matrix.md`](version-matrix.md)；计划与验收标准见
> [`plans/mvp-plan.md`](plans/mvp-plan.md) 和 [`plans/roadmap.md`](plans/roadmap.md)。

## 1. 一句话状态

本仓库维护两种交付物（ADR-025）：**DSH 插件**（npm `alpha`；本节与 §3 主要描述）和
**Rayrun Bot App/安装包**（`apps/rayrun-bot-desktop`；Windows 便携目录已验证，
含真实账号向导与审批 Deny/Allow E2E、NSIS 安装器原型安装/卸载
（2026-12-04）；自签名安装器已构建并在 VM 安装/UI smoke 通过（2026-12-06），
更新与回滚已在 VM 通过（2026-12-07），未发布）。

Pre-alpha。`dsh-rayrun-bots@0.1.1-alpha.8` 已通过 `publish.yml` 从
`v0.1.1-alpha.8` GitHub Prerelease 发布（OIDC，run `47344814024`，tag commit
`5bfbfa0`，`_npmUser=GitHub Actions`）；npm `alpha` 指向它，`latest` 仍是手动发布
的 `0.1.0-alpha.0`，没有稳定版。alpha.8 包含审批轮询重试（2026-12-04）、“例行任务”
文案（2026-12-04），以及 alpha.7 的 workspace 绑定、primary/worker 委派、cloud host 自动刷新、cloud host 计时和并行
projection，以及 primary 自动创建 worker、worker 聊天镜像、worker 管理/8 人上限/
重命名、多 worker 路由、审批来源、委派进度、roster 加载/失败态、自动扩编治理、
委派作者身份、结构化通知和 agent 侧 teammate 更新（2026-11-29/30 live）；还包含
primary 首启说明、setup 横幅、超限委派提示、worker working 行和委派镜像忙/失败
notice（2026-12-01），以及 Bots 覆盖层 inert/焦点归还、键盘菜单、审批 live、窄屏
互斥、Settings tabs、详情折叠与 Computer 置顶、错误文案、demo 样本、空名册和置顶
标记等 UI/可访问性收口（2026-12-01），以及 composer 附件（2026-12-02 live：最多
5 个文件、单文件 10 MiB、总计 25 MiB；cloudHost/detached 支持）和真实 bot 的
Library（2026-12-02 live：云工作区 `library/` 产物，文本/图片预览与下载），以及 Grok-like
工作状态头像 presence 与阶段标签（2026-12-02 live：思考/工具/问题/解决/整理回答）。本项目依赖的
云电脑插件
[`RayrunOS/dsh-rayrun-computer`](https://github.com/RayrunOS/dsh-rayrun-computer)
是独立、可用的项目；本仓库的 bot 层已有可加载的插件壳、持久化本地名册、本地
session/transcript，以及运行时选择（依赖 1.2.2+ 默认常驻 cloudHost，1.1 用 detached
`dsh.start/status/result`，1.0.x 用 `rayrun_agent`；`cloudHost:false` 保留 detached）；
常驻云端 bot host 与本地审批执行已实现（runtimes + projection + 每 bot session
映射；typed 机器 start/stop/pause/resume 在本地执行且均已 live；云端 proposal
bridge 已接，live E2E 通过）。最小本地 routines 与 cloudHost routine 调度已实现：本地 scheduler
在非 cloudHost 模式入队普通 turn；cloudHost 模式由云 host 读取镜像定义调度，结果
回导本地 history。支持创建、启停、删除和每 N 分钟重复。cloudHost routine 已在
Rayrun dev/test 环境完成 live E2E（本地 DSH 停止期间由云 host 调度，2026-11-24）。
2026-11-25 clean alpha.1 安装已通过真实浏览器 golden、审批 Deny/Allow，并在生产
完成两 bot 单 host。
平台侧 R-G008 runtimes API 已实现并本机 dev 全量验收通过
（`rayrun-bot-gaps`，`4709ac0`，2026-11-22），并于 2026-11-24 部署到生产
`5c2ff48`（build 493，tag `prod-20261124-2`）；生产 `/v1/runtimes` 已注册
（未认证返回 401）。hosted production 首次尝试在 `runtime.put` 返回 409
`guestd_outdated`（`E_GUESTD_OUTDATED`）。2026-11-24 已发布 `dsh-bot@1`
（guestd 0.6.0，Node 24.22.0，DSH 0.2.0-rc.2，manifest
`credential_slots=["DEEPSEEK_API_KEY"]`），测试 sandbox 的 `runtime.put bot-host`
返回 200 applied/restarted，heartbeat 正常；测试后 stop、未 destroy。2026-11-24
hosted 用户租户 cloudHost 聊天 E2E 通过：`rayrun-bot-prod-e2e`（`dsh-bot@1`）从
Stopped 启动，bot-host runtime running pid 636，bot 回复 `PROD_OK`，约 12 秒；
runtime 删除、机器 Stopped、未 destroy。生产 routine E2E 已通过（`CLOUD_ROUTINE_PROD_OK`，2026-11-24）。其他审批动作和
cron/事件触发仍未打通；发布路径已通过 `publish.yml` 发布 alpha.1。CI 代码已上生产但 `RAYRUN_GITHUB_CI_ENABLED` 未开。bot 侧常驻 host 的本地
transport adapter 已进包并通过页面 E2E（`HOST_E2E_OK`）；host 资产已随包发布
（`cloud-host/`），projection 页面 E2E 已通过，多 bot 单 host 页面 E2E 已通过
（dev 2026-11-23；生产 2026-11-25）；生产镜像 `dsh-bot@1` 与 R-G008 部署已完成。
2026-11-27 起依赖 1.2.2+ 默认走 cloudHost；默认路径已在 dev 通过合盖验收。2026-11-28 在
生产 `sys520084` 完成两次签收：先以 main `d353eca` tarball + npm 依赖 `1.3.1` 验证默认
cloudHost 首轮与合盖（`session.send` 980ms 返回 attach 后 SIGKILL 本地 DSH，云端停机期间
写出 `SIGNOFF_CLOUDHOST_OK`，重开收取；单一连续计时 **29.1s**，但机器预建、账号非空）。
随后按用户明确授权 destroy `rayrun-bot-prod-e2e`，账号变为零机器，用本地
`0.1.1-alpha.2` tarball + 依赖 `1.3.1` 复跑：页面 `Create cloud computer` 真实建机
`rayrun-bot`（`dsh-bot@1`，4.55s），首轮 `SIGNOFF_ZERO_OK`，从安装到首轮回复 **30.8s**；
同一机器再验证合盖（send 921ms 返回 attach 后 kill，云端 outbox 23:47:06Z，重启后
23:49:20Z 收取 `SIGNOFF_ZERO_CLOUDHOST_OK`）。零机器 + 页面建机的时间门已满足。
随后 `0.1.1-alpha.2` 通过 `publish.yml` 发布（npm `alpha` tag；`latest` 仍为
0.1.0-alpha.0），并从 npm 干净安装复验同一路径：安装 5.10s、页面真实建机 4.56s、
首轮 `SIGNOFF_NPM_OK`、安装到首轮回复 **34.8s**；合盖 send 943ms attach 后 kill，
云端写出 `SIGNOFF_NPM_CLOUDHOST_OK`，重启后收取。剩余偏差只有 localhost 代理和
WebDriver；三分钟门与 npm 产物复验均已完成。

2026-12-07 工作区升到 `0.1.1-alpha.9`（未发布）：Setup 新建电脑改为显式费用确认，
电脑卡区分 Paused 与 Stopped；npm `alpha` 仍指向 alpha.8。App 已按 alpha.9 重建
0.0.3 测试安装包（未签名，359,700,144 B），在 Windows 11 VM 静默安装 exit 0，
受管 profile 为 alpha.9，UI smoke 5/5；安装包未发布。

2026-12-19 补齐 detached/rayrun_agent 记忆召回的真实云电脑 E2E 并修复首轮召回超时：
两个 runtime 现在把已解析的机器名传给 host 召回，避免为召回再调一次 `overview`
（本机约 1.6–1.7 s，超过 1500 ms 召回预算）；detached 首轮 handoff 已包含
`source: memory/theme.md` 召回块并回复 `obsidian-blue`。新增可重复运行的实时记忆
评测脚本 `tools/bot-eval/live-memory.mjs`：5 个场景 × 3 次在 `dsh-bot@1` 机器上
15/15 通过（`pass^3=true`），审批 0，详细读数见 §3.1。npm `alpha` 仍指向 alpha.8，
checkout 仍为 `0.1.1-alpha.9`（未发布）。

2026-12-19 实现 Memory 阶段 3 非条件项：笔记/pages 彻底删除 UI（二次确认；host 用
`rayrun_exec` argv 调用 `/bin/rm` 删除正文与 sidecar，写不含正文的
`memory/.meta/tombstones/` 元数据，失败关闭）、每 bot opt-in 自动 retain/整合（默认
关闭，支持 cloudHost chat 与 routine 回合；额外隐藏回合禁用审批块、合并 usage、附
`memory-retained`/`memory-retain-failed` 聊天 notice）、pages 随 retain 或 Memory
tab 手动 `Update pages`（`memory.refreshPages`）更新。Hindsight 评估计划已写入
`plans/memory-skills-plan.md` §6.1，未启动（文件方案 15/15 未证明不足）。真实云电脑
E2E 与 headless UI smoke 见 §3.1。

2026-12-19 Memory 阶段 3 评审修正（同日两轮，Node 单测/集成，未重新跑 live）：自动
retain 回合结束后由 host **先**读取变更新笔记 frontmatter 的 `supersedes`，按
`memory.supersede` 规则给旧笔记合并写 `supersededBy` sidecar（替换笔记须生效、目标
须存在且非自身、sidecar 合法；目标已有不同 `supersededBy` 时不覆盖）；再做
secrets/PII 扫描并原地脱敏变更 note/page，保留原文件权限位，非法 UTF-8 不改写并进入
`redactionFailed`；`memory-redaction-failed` 日志与 notice/UI 的 `redacted`/
`redactionFailed` 提示脱敏结果（`supersedes` 豁免的后续口径见第三轮及以后记录）。云 host 写 sidecar/脱敏前拒绝符号链接的 memory/pages/.meta 目录和
符号链接文件。`memory-retained` notice data 由 host 限制在 1 KiB（1024 UTF-8 字节），
避免长文件名列表让本地 routine 结果校验失败。云端 routine 在入队、执行前及主 routine
回合结束后都重新校验严格镜像设置（只允许 `schema`/`botId`/`autoRetain`，额外字段
拒绝），主回合期间关闭开关不再 retain；本地读取损坏 settings 时回退
`autoRetain:false` 并记日志，不阻塞 routine sync/import。`memory.refreshPages` 在
自动记忆开启时以 `E_MEMORY_INVALID` 拒绝，UI 隐藏 `Update pages`，确认文案说明可能
覆盖手动修改的 pages；`memory.supersede` 与 retain 都不覆盖已有不同 `supersededBy`；
彻底删除/expire/supersede 用依赖的 `/usr/bin/realpath` 拒绝符号链接和越界路径；
删除 `rm` 失败且 tombstone 清理失败时错误信息附带 `A deletion record may remain.`。
限制：关闭开关后的云端镜像同步是异步尽力而为，机器停止或页面关闭时可能保留旧值
直到下一次成功同步；容器内 bot 可改写云端镜像（非安全边界）；routine 结果不携带
usage，routine retain 的额外 token 成本不进本地 history；`memory-retained` notice
data 在本地只校验结构与大小（仅渲染文件名/类别，不含笔记正文）；脱敏有意有损
（邮箱等 PII 替换为 `[redacted:<kind>]`）；云 host 符号链接检查与写操作、本地
`realpath` 检查与文件工具调用之间仍有 TOCTOU 窗口；tombstone 保留文件名；删除与
expire/supersede 同样只在客户端 UI 二次确认；主回复等待隐藏 retain 回合结束才写出；
review 修正后未重新跑真实云电脑 E2E，原始输出与截图留在 `/tmp`（临时文件，不入库）。
验证：`memory` 37/37、`cloud-host` 20/20、`cloud-host-routines` 14/14、
`cloud-routine-bridge` 10/10、`routine-results` 7/7、`host-projection` 6/6、
`rpc-contract` 55/55、`locale-audit` 607 keys、`client-contract`。

2026-12-19 Memory 阶段 3 第三轮评审修正（仅 Node 单测/集成，未重新跑 live）：
文件名超过 200 字符的变更文件记入 `redactionFailed`/`supersedes` 失败日志，不再静默
跳过；frontmatter 中未加引号的 `supersedes` 值保护在第四轮收紧为仅成功替代生效；
非法 `supersedes` 记录 `supersedes metadata is invalid`，非法 UTF-8 新笔记不参与
替代（旧笔记保持生效）并显示失败；notice data 截断时附 `filesMore`/`redactedMore`/
`redactionFailedMore` 计数，UI 显示未列出项数量；本地 routine bridge 在缓存签名一致
时仍下载远端 `memory-settings.json` 校验，bot 改写的镜像会在下一次 Running 机器
同步中重传修复；彻底删除允许移除悬空符号链接叶节点（`rm` 只删链接本身，父目录与
tombstone 仍做 canonical 校验）。第三轮把 `pages/`/`.meta/` 符号链接也当成整体
失败，该回归在第四轮修正。验证：`memory` 37/37、`cloud-host` 20/20、
`cloud-host-routines` 14/14、`cloud-routine-bridge` 10/10、`routine-results` 7/7、
`host-projection` 6/6、`rpc-contract` 55/55、`locale-audit` 607 keys、
`client-contract`、全量 `npm test` 58/58。

2026-12-19 Memory 阶段 3 第四轮评审修正（仅 Node 单测/集成）：修正 `memory/` 目录
检查的回归——只有 `memory/` 根本身不是普通目录时才整体失败，`pages/` 或 `.meta/`
为符号链接不再阻止正常 `memory/` 下笔记的脱敏/替代（`pages/` 跳过快照，`.meta/`
sidecar 按笔记失败关闭）；`supersedes` 值的脱敏豁免改为只来自本轮成功写入 sidecar
的 `supersededBy` 结果，未生效链接即使目标文件存在也会脱敏；含反斜杠的文件名在
POSIX 上参与脱敏；错误文案改为 `retention output was not processed`。验证：
`memory` 37/37、`cloud-host` 20/20、`cloud-host-routines` 14/14、
`cloud-routine-bridge` 10/10、`routine-results` 7/7、`host-projection` 6/6、
`rpc-contract` 55/55、`locale-audit` 607 keys、`client-contract`、全量 `npm test`
58/58。仍保留：脱敏对邮箱有损、关闭后镜像同步可滞后、`realpath`/文件操作存在
TOCTOU、线上证据不入库。

2026-12-19 Memory 阶段 3 第五轮评审修正（仅 Node 单测/集成）：`.meta/` 符号链接
导致的替代失败现在进入 `memory-retained` notice 的 `supersedeFailed` 并在 UI 显示，
不再只有日志；`pages/` 符号链接在 `redactionFailed` 中提示 `memory/pages/`；成功
替代的 `supersedes` 行尾 `#` 注释按解析器规则剥离后仍免于脱敏；`memory-retained`
日志的 `files` 计数改为全部变更文件数。验证：`memory` 37/37、`cloud-host` 20/20、
`cloud-host-routines` 14/14、`cloud-routine-bridge` 10/10、`routine-results` 7/7、
`host-projection` 6/6、`rpc-contract` 55/55、`locale-audit` 607 keys、
`client-contract`、全量 `npm test` 58/58。仍保留：缓存命中的例行同步多一次下载、
关闭后镜像同步可滞后、`realpath`/叶节点删除依赖 GNU `rm` 并存在 TOCTOU、带引号的
`supersedes` 键不识别、线上证据不入库。

2026-11-27 首次运行分段计时约 **1m55s–3m03s**（插件安装 61–128s 是主要变量）；
2026-11-28 零机器账号 + 页面建机的单一连续计时为 **30.8s**，npm 产物
`0.1.1-alpha.2` 发布后同一路径复验 **34.8s**，三分钟门已关闭，见 §3.1。同日 A6
批准延迟已计时：真实 cloudHost
proposal 的卡片 **2.291s**、执行 **0.779s**、Continue→working **21ms**；A6 的
10 秒计时缺口已补齐，见 §3.1。同日 A5 的“合上笔记本”真实任务在 Rayrun dev 通过：
本地 DSH 停止期间 detached worker 写出真实文件，重开后 history 收到
`REAL_TASK_OK`；见 §3.1。同日默认 cloudHost 的同一场景也在 dev 通过：本地 DSH
被杀期间云端写出文件并完成，重开后 history 收到 `CLOUDHOST_DEFAULT_OK`；见 §3.1。

## 2. 依赖项目今天可用

以下能力来自 `dsh-rayrun-computer`，不是本仓库的代码：

- 七个 `rayrun_*` tools：机器生命周期、`exec`、desktop、files、agent 委派、worker
  projection、workspace sync。
- noVNC 桌面；按 session 的云/本地路由；两侧 SHA-256 校验的 workspace sync；任务
  委派；worker projection；可选 idle stop（只 stop，不 destroy）。
- 已在 DeepSeek Harness `0.2.1-rc.5` 上验证；其他实际验证过的组合见
  [`version-matrix.md`](version-matrix.md)。

安装与运行步骤见 [`09-deployment.md`](09-deployment.md) §2。

## 3. 本仓库今天有什么

### 3.0 两种交付物（ADR-025）

| 交付物 | 形态 | 今天的状态 |
| --- | --- | --- |
| **DSH 插件** | `packages/dsh-rayrun-bots`；npm `alpha` | `0.1.1-alpha.8`（run `47344814024`）；checkout 为 `0.1.1-alpha.9`（未发布，含显式建机费用确认、Paused 状态、Memory 阶段 1/2、detached/rayrun_agent 首轮召回修复与 Memory 阶段 3 非条件项）；DSH web/desktop 可加载；真实账号 E2E 见 §3.1 |
| **Rayrun Bot App/安装包** | `apps/rayrun-bot-desktop` Windows 便携目录（当前）；NSIS 安装器；自签名签名与更新/回滚已验证，CA 证书待配置 | S0/S1 通过；S2 壳侧、离线插件安装、首启 Setup、卸载 VM 验证通过；真实账号向导、复用已有电脑的计费提示与审批 Deny/Allow 已通过（2026-12-04）；S3 NSIS 原型已通过 VM 安装/卸载（2026-12-04）；自签名真实安装包已构建、签名验证并 VM 静默安装/UI smoke 通过（2026-12-06）；0.0.1→0.0.2 下载/安装与回滚已在 VM 通过（2026-12-07，测试构建未签名）；release-only 签名 workflow、内置更新源 URL、更新检查/下载/安装/回滚已加入；update 公钥已固定、`UPDATE_SIGNING_KEY` secret 已配置，内置 `rayrunos.com` 更新源已上线测试 manifest/0.0.2 安装包（未签名测试构建），但 Windows CA 证书与生产签名更新源未配置；显式建机费用确认与 Paused 状态已在 alpha.9 实现（2026-12-07）；App 已按 alpha.9 重建 0.0.3 测试安装包并在 VM 安装、UI smoke 5/5（未签名、未发布） |

两种交付物共用同一份插件代码：App 只消费 `packages/dsh-rayrun-bots` 的 tarball，
不 fork、不复制 bot 逻辑。下面的表主要描述**插件交付物**；App 交付物的细节见 §3.1
和 [`plans/native-shell-plan.md`](plans/native-shell-plan.md)。

| 区域 | 状态 |
| --- | --- |
| 插件加载 | `packages/dsh-rayrun-bots` 作为 DSH bundle 加载；host half 提供同源 health 动作、`bots.*` 和 `session.*` RPC；health 报告 runtime 名称与可用性。 |
| Bots 表面 | Client half 打开即进入 Bots，渲染 v0.1 壳：聊天列表、对话、详情、新建 bot、设置向导、设置页；中英双语，以中文为主并跟随 DSH 语言。插件 meta description 与 notice 明确这是 DeepSeek Harness 插件，需要 Rayrun 账号和 DeepSeek key（2026-12-03）。左侧顶栏的返回按钮回到 DSH Conversation（`layout.selectPanel(null)`，ADR-022），不改变 Session、不卸载 Bots。账户 primary bot 置顶、默认选中并显示 `Primary` 徽标；Setup 编辑 primary（`bots.update`），New Bot 创建 worker。New Bot 可选择 DSH workspace；详情显示绑定 workspace 的 title/path，stale 时警告，可解绑。详情提供 Edit profile（name/label/instructions/avatar，`bots.update`；本地 store 是权威，云端 `bot.json` 是 routine 单向镜像，issue #8）；roster 加载中/失败时显示 loading 或 error + Retry，不落到 `No bots yet` + Create；worker 聊天把内部委派渲染为 inbound “From <primary> to <worker>” 行，teammate 创建/失败以结构化 notice 系统样式显示（2026-11-30）。primary 首启显示一次性主 Bot 说明；未连接 Rayrun 或没有云电脑时显示 setup 横幅，已有超过 8 个 worker 时显示“委派已关闭”；dismiss 经 `bots.dismissPrimaryIntro` 写回 host（2026-12-01）。委派期间 worker 列表行和当前选中行显示 working；working 状态用头像 presence 动画而不是绿点/文本（2026-12-02）。真实 bot 详情统一提供 `Edit profile`（name/label/instructions + 字母头像 letter/hue，8 个预设颜色），primary 也可在聊天内编辑；头像按 host 保存的 letter/hue 渲染，旧数据用名字兜底；保存后列表/详情立即更新（2026-12-01）。`teammate-updated` / `teammate-created` notice 会先按 notice 数据即时更新名册，5s `bots.list` 轮询兜底。真实 bot 可归档/恢复：归档由 host 写 `deletedAt`，列表默认隐藏并提供 Show archived 切换与 Archived chip；已归档 Bot 停止发送、编辑和委派，也不进入本地/云端 routine 调度，详情提供 Restore 和彻底删除；归档不占 8 人上限（2026-12-01）。错误行默认只显示可操作文案，原始 code 收进折叠 Details；`E_HOST_DOWN` / `E_RUNTIME_UNAVAILABLE` 提供 Retry（2026-12-01）。New Bot 提供 Assistant / Weekly Digest / Researcher 模板；primary 聊天顶部有 Create teammate 入口；创建失败会回读 roster，若 host 已有新 bot 则收养并提示，否则刷新列表；同名创建在客户端先拒绝并提示从列表打开（2026-12-01）。左侧顶部固定 primary（Superagent）并显示 Primary 徽标，worker 行保留在列表并高亮选中项，聊天区顶部显示当前 bot 标题（2026-12-01）。worker 行右键菜单提供置顶/取消置顶、标为未读/已读、重命名、复制对话 ID、从侧边栏隐藏（归档）和删除；置顶按 primary→pinned→createdAt 排序，未读显示蓝点并在选中时清除；分组和新窗口暂不提供（2026-12-01）。 |
| 对话与审批 | 客户端对话对真实名册 bot 读取并发送 `session.send/history/status`；示例 bot 仍走页内预览。真实 bot 的审批卡已接 host：显示 typed 动作、目标、风险和执行结果；delegated worker 提案的卡片显示 host 生成的 `via <worker>` 来源（2026-11-30）；Deny / Allow once 只写本地决定，批准后由本地 executor 执行；决定并执行结束后卡片提供 Continue bot，下一轮 prompt 带最近结果。真实 bot 的 composer 支持附件（最多 5 个文件/单文件 10 MiB/总计 25 MiB）：同源 upload 落本地 staging，发送时 runtime 上传到云工作区并在 prompt 给路径；历史显示 chip（2026-12-02）。详情页 Library tab 对真实 bot 列出云工作区 `library/` 产物，支持文本/图片预览与下载（2026-12-02）；Memory tab 列出云工作区 `memory/` 笔记（2026-12-13），显示 Memory Contract v0 元数据、扫描警告与生效状态，提供 Remember this、Expire/Supersede（只写 sidecar，不修改正文）与结构化 Export（2026-12-16）；Memory tab 内另有 Pages 只读区，列出 `memory/pages/` 页面并预览/下载（2026-12-16）；阶段 3（2026-12-19）增加每 bot 默认关闭的 Auto memory 开关（cloudHost chat/routine 回合开启后额外 retain 回合并显示 `memory-retained`/`memory-retain-failed` 聊天 notice）、Pages 的 `Update pages` 手动动作（自动记忆开启时隐藏，prompt 确认会提示可能覆盖手动修改的 pages），以及笔记与 pages 预览中的 `Delete permanently`/彻底删除（二次确认，只保留 tombstone 元数据；函数返回的变更文件由 host 脱敏并对 `supersedes` 写 sidecar）。示例 bot 不显示附件按钮，卡片和设置仍是页内预览。 |
| 本地名册 | Host half 持久化已校验的 bot 名册到 `$DSH_HOME/state/rayrun-bot/`，原子写入；聊天列表有名册时读取真实名册，新建 bot 会写回 host。`superagent.json` 记录每账户一个 primary bot；启动与 `bots.list` 前幂等 ensure，`bots.list` 返回 `primaryBotId`、`primaryCreatedAt` 和 `primaryIntroSeen`；`bots.dismissPrimaryIntro` 把 `introSeenAt` 原子写入该记录；删除 primary 返回 `E_PRIMARY_BOT_PROTECTED`。`bot.json.workspace` 只由 host 从客户端 `workspaceId` 解析写入（客户端不传 path）；`bots.list/get` 返回派生的 `stale`，不持久化。自动创建的 worker 在 `bot.json` 带 host 生成的 `createdBy` / `reason`；cloud host 与本地 host 拒绝保留 id/name 和 secret-like 定义；worker 详情显示 `Created by <primary>` 与 reason。primary 可用 `rayrun-update-bot` 更新 worker 的 name/label/instructions/avatar；cloud host 校验、本地应用，下一轮 roster 使用新名/新头像（2026-11-30 name；2026-12-02 avatar，issue #9）。cloudHost 的 primary task 带 `delegation: {primary, roster}`（最多 8 个 worker、共 64 KiB），只有 primary prompt 出现 Teammates/`rayrun-delegate` 块。cloud host 解析该块后执行单层委派：写 `delegations/<id>.json`、调用 worker、用同一 primary session 生成最终总结；第一轮中间回复不进用户 transcript；非法块不执行；worker/总结失败和 600s 硬 deadline 都有 fallback；崩溃恢复按 record 跳过已完成的 worker，`running/worker` 标记 failed 不重跑；worker approval 的 proposal 写到 primary。 |
| Session 与 transcript | Host half 持久化每 bot 的 `session.json` + `transcript.jsonl`，提供 `session.send/history/status`；队列单飞、失败脱敏、host 重启后普通 running turn 标为 interrupted。依赖 1.2.2+ 默认使用常驻 `cloudHost`：本地 host 在用户的 Rayrun 机器上注册并复用 `bot-host`，每个 turn 上传一条 task，云 host 执行后从 outbox 收取；委派开始时云 host 先向 primary outbox 写 `running+progress`，普通回合也从 DSH `--json` 事件写 `thinking/tool/problem/solving/writing` 阶段，本地 status/collect 解析并以 `session.progress` 暴露，客户端 working 行显示阶段标签（2026-12-02），终态覆盖该文件；委派镜像遇到 worker 本地忙或写入失败时，primary 回复带 `delegation-mirror-busy` / `delegation-mirror-failed` 结构化 notice（2026-12-01）；`cloudHost:false` 保留 detached 回退。依赖 1.1 使用 detached `dsh.start/status/result`：每 turn 一个 task id、每 bot 一个本地 git checkout、`reply.md` 收取，task id 持久化，host 重启后恢复 poll；页面关闭 + 本地 DSH 重启后继续，以及机器 stop/start 后的第二轮续接（A8），已在本机 DSH + 已有 Rayrun 机器验证（2026-11-22）；1.0.x 回退单轮 `rayrun_agent`。cloudHost 的 dev、hosted 单 bot 聊天和 routine E2E 已通过；旧镜像以 `E_GUESTD_OUTDATED` 失败并提示更新电脑。`session.send` 在 bot 空闲且 detached 时等云端 task attach 后才返回；收到响应后 kill 本地 DSH 的 dev 验收已通过（见 §3.1）。队列中排在运行回合后面的消息仍只在本机排队，不等待云端接受。单轮真实一轮已在本机 DSH + 已有 Rayrun 机器验证（2026-11-22）；示例 bot 仍是预览。 |
| Routines | 每 bot 的 `routines.json` 由 host half 原子持久化；`routines.list/create/update/remove/sync` 校验标题、prompt、间隔、开关和上限。非 cloudHost 模式使用本地 `routine-scheduler`：每 30 秒检查到期项，入队普通 prompt；每 tick 每 bot 最多一条，busy 时跳过，runtime 不可用时保留 due，错过多个间隔只补一次；运行前先写 lastRunAt/nextAt claim，入队失败不重放。cloudHost 模式停用本地 scheduler，由云 host 读取镜像定义，在 `host/routines-state.json` claim nextAt 后入队 `origin: routine` task；结果写 `routine-results/`，本地 `routines.sync` 导入并被 `session.history` 合并；失败任务显示为 `E_ROUTINE_FAILED` system error。dev/test 环境的 cloudHost live E2E 已通过（2026-11-24，本地 DSH 关闭后云端执行）；生产 R-G008 已部署，hosted routine E2E 已通过（`CLOUD_ROUTINE_PROD_OK`，2026-11-24）。同一 bot 的定义 sync 串行执行，较慢的旧上传不会覆盖新定义；scheduler 在机器停止时不运行，机器停止期间改定义仍可能在上传前让旧定义先跑一次（MVP 不承诺该场景强一致）。结果文件有保留上限。cron 和事件触发未实现。客户端详情面板对真实 bot 可创建、启停、删除和显示 interval，示例 bot 仍用页内数据。 |
| setup | Rayrun 步骤经云电脑插件的同源 RPC 接收粘贴的 token；云电脑步骤采用已有机器或经同一 RPC 创建第一台机器。cloudHost 默认时新机器使用 `dsh-bot@1`；detached 模式使用 `deepseek-harness@1`，并避开已知 shell oneshot。 |
| 电脑卡片 | Open 经同一 RPC 启动或恢复机器、等待 `Running`、修复桌面服务并打开 `desktop_url`；弹窗被拦截时密码提示条里的真实链接（只接受 http/https）可打开桌面；Stop 在确认后停止，永不 destroy；运行中显示当前机时费率和累计机时。 |
| 用量 | 详情面板的电脑块和用量块，以及 Settings 的用量行，读取真实机器状态、余额与机时；真实 bot 的用量块显示最近一轮/累计 token（2026-12-13）。 |
| 更新提示 | Settings → 更新 通过同源 RPC `update.check` 读取官方 npm dist-tags；显示当前/最新版本与可复制命令，不下载、不安装、不改 profile、不发送 token。只读，用户点击触发，没有自动检查或遥测。 |
| 电脑更新 | Settings → Bot 的电脑 显示共用电脑与当前镜像；确认后通过 host `computer.update` 换镜像：旧机改名、新机用原名称/cloudHost 时 `dsh-bot@1`（否则 `deepseek-harness@1`）/自动选中的 DeepSeek credential 创建，复制 workspace 和登录配置路径；迁移成功后销毁旧机（用户确认更新即明确请求），失败回滚；最后销毁失败时保留新机、停止旧机并报告。每次更新创建计费机器，必须显式确认。 |
| 测试 | Host/client 名册接线、session/transcript、`rayrun_agent`/detached adapter、per-bot workspace 与审批协议由普通 Node 契约测试覆盖；客户端 session 失败路径、单轮真实一轮、页面关闭 + host 重启后的 detached 收取，以及机器 stop/start 后的第二轮续接另有本机页面 smoke。包清单、locale、RPC、客户端、名册、session、runtime、workspace、审批和 tarball 内容都有检查；cloud host 12 项、cloud host entry 1 项、cloud host delegation 23 项、cloud host routines 9 项、DSH agent 6 项、host projection 6 项、local-store 3 项、attachments 6 项、library 7 项、runtime.* client 5 项、rayrun-rpc 6 项、detached runtime 19 项、cloud host runtime adapter 31 项、session 29 项、dependency 14 项、computer update 9 项、RPC 契约 53 项、cloud host proposal 12 项、approval executor 7 项、cloud approval bridge 7 项、routines 17 项、cloud routine bridge 7 项、cloud routine E2E 1 项、routine results 6 项纯 Node 检查，runtime.* client 与 cloud host 另有 dev live 联调，cloudHost adapter 另有页面 E2E（手动、自动 projection 与多 bot 单 host），审批卡另有拒绝/失败关闭与 Continue 按钮的页面 E2E。Routine 页面另做本地 DSH + Firefox smoke：真实表单创建、暂停、删除并写入 routines.json（2026-11-23，无 Rayrun token），截图 `/tmp/bot/routines-ui.png`（临时文件，不入库）；本地 mode 的 scheduler 真实自动触发已于 2026-11-29 验证（无 token 时以 `E_TOKEN_REQUIRED` 失败关闭，见 §3.1）；cloudHost mode 的 dev live E2E 已通过（2026-11-24，见 §3.1）。2026-11-25 clean alpha.1 安装另做生产两 bot 单 host 与 headless Firefox golden/审批 Deny/Allow E2E（见 §3.1）。`tools/ui-smoke/test/workflow.mjs` 守护 UI smoke CI launcher（2026-12-07，1 项）；`checks.yml` 的 `ui-smoke` job 在 Ubuntu 上用真实 `dsh web` + headless Chrome 跑 Bots UI smoke，无 Rayrun token。 |
| 审批执行 | 协议后端（request/decision schema、canonical actionHash、TTL、幂等/重放/错 bot 负向测试、审计、`approvals.list/get/decide/propose/sync`）已实现。ADR-019（2026-11-23）把本地 DSH host 定为本地 typed 动作的审批权威与执行方：`approvals.decide` 批准后由本地 executor 执行 `rayrun.machine.start/stop/pause/resume`，先写 `executing` claim，拒绝/过期/重放/崩溃 claim 失败关闭；客户端真实卡片已接。云端 proposal bridge 已接并 live 验证：云 bot 在回复末尾输出结构化 `rayrun-approval` block，cloud host 解析后写 proposal（`propose.mjs` 保留为可选 shell 路径），本地用 `rayrun_files` 导入并去重，结果写回 `approval-results/`；机器停机时结果先落本地 outbox，下次 Running 补传。start/stop/pause/resume、denial、Continue 均真机通过。下一轮 prompt 会带最近审批结果，bot 无工具直接回答 approved/done/Running 或 denied/not_executed。本地 routine 轮次会把 `origin: routine` 传到 cloud task，云端提案标为 background 并沿用 30 分钟 TTL。其他动作和云端凭据动作仍未完成；平台隔离仍用于云端凭据（ADR-001）。云端 agent 在容器内 `danger-full-access` 是设计（ADR-020），审批不是 containment。`rayrun_agent` adapter 不拦截外部动作，prompt 指引不是安全边界。 |
| 发布 | `dsh-rayrun-bots@0.1.1-alpha.6` 已通过 `publish.yml` 从 `v0.1.1-alpha.6` GitHub Prerelease 发布（OIDC，run `46587343963`，`_npmUser=GitHub Actions`；tag `9f1195b`）；npm `alpha` tag 指向 0.1.1-alpha.6，`latest` 仍是手动发布的 0.1.0-alpha.0（prerelease 不移动 latest，符合 workflow 契约）；干净 `HOME` 安装两包 2.6s，health 报 `0.1.1-alpha.6` / 依赖 `1.3.2` ok、`ready:true`（2026-12-01，临时 DSH 已停止）。上一版 `dsh-rayrun-bots@0.1.1-alpha.5` 已通过 `publish.yml` 从 `v0.1.1-alpha.5` GitHub Prerelease 发布（OIDC，run `46455017960`，`_npmUser=GitHub Actions`；tag `8139fff`）。`0.1.1-alpha.6` 增加 UI/可访问性收口（详见 §3.1）。`0.1.1-alpha.5` 增加 primary 自动创建 worker、worker 管理/8 人上限/重命名、`rayrun-update-bot`、审批来源、委派进度、roster 加载/失败态、自动扩编治理、委派作者身份和结构化通知。依赖 `dsh-rayrun-computer` 最新为 `1.3.2`（`1.2.2` 起返回 machine.credentials，`1.3.0` 起有 credentials.save，`1.3.2` 起缓存文件/runtime 调用的机器状态；`1.2.1` 不含 RC-017）。一条 `dsh plugin add` 安装两个包的路径已用官方 registry 验证：两个 bundle 都被选中、两个插件都加载、health `ok`。只安装 bots 包即使声明依赖也不会启用依赖 bundle。alpha.5 在干净 `HOME` 安装后 health 与 Rayrun live teammate 更新通过（见 §3.1）。`0.1.1-alpha.7` 已通过 `publish.yml` 从 `v0.1.1-alpha.7` Release 发布（OIDC，run `47136524905`，tag commit `c0b98e2`，`_npmUser=GitHub Actions`）；npm `alpha` 指向 alpha.7，`latest` 仍为 `0.1.0-alpha.0`。`0.1.1-alpha.8` 已通过 `publish.yml` 从 `v0.1.1-alpha.8` Release 发布（OIDC，run `47344814024`，tag commit `5bfbfa0`，`_npmUser=GitHub Actions`）；npm `alpha` 指向 alpha.8，`latest` 仍为 `0.1.0-alpha.0`。 |

### 3.1 验证记录

- Memory 阶段 3 真实云电脑 E2E 与 headless UI smoke（2026-12-19，本机
  DSH `0.2.2-rc.5` + 临时 `HOME`/`DSH_HOME`，bots checkout `0.1.1-alpha.9` + 阶段 3，
  依赖 `1.3.2`，Rayrun hosted `sys520084`）：一次性机器
  `rayrun-bot-phase3-20261219`（`dsh-bot@1`，credential
  `dsh-model-firstrun-20261127`）与 bot `phase3-e2e`：
  - 默认自动记忆关闭：首轮 `PHASE3_BASE`，bot 消息无 notice，`usage.totalTokens`
    8039；`memory.settings.get` 返回 `{autoRetain:false}`、`supported:true`。普通
    回合模型仍可按既有 prompt 写入记忆（该轮已创建 `memory/notes.md` 287 B）。
  - 开启自动 retain：`memory.settings.update {autoRetain:true}` 写入
    `memory-settings.json`；下一轮 `PHASE3_ACK` 回合墙钟 10759 ms，bot 消息 notice
    为 `{code:'memory-retained', data:{files:['memory/notes.md',
    'memory/pages/dashboard-project.md']}}`，合并 usage `input 385 / output 28 /
    cacheRead 18432 / total 18845`，history 累计 `totalTokens 26884`；note 含
    `teal-cobalt` 偏好，page 含 Memory Contract v0 frontmatter `type: page`/
    `source: bot`/`updatedAt`。
  - 关闭自动 retain 并手动 `memory.refreshPages`：返回 `{queued:true}`，产生可见
    用户回合；bot 回复更新 `memory/pages/reply-style.md`（新建）与
    `memory/pages/dashboard-project.md`（刷新），notices 为空；Pages 列出两页。
  - 彻底删除：`memory.delete notes.md` 与 `memory.pages.delete dashboard-project.md`
    均 200 并返回 `deletedAt`；云端文件与 `.meta/notes.md.json` GET 404；tombstone
    `.meta/tombstones/<hash>.json` 为 `{schema:1,kind:'note',name:'notes.md',
    size:367,deletedAt:...}`，`.meta/tombstones/pages/<hash>.json` 为 page 元数据，
    均不含正文；再次删除返回 404 `E_MEMORY_NOT_FOUND`，`../escape.md` 返回 400
    `E_MEMORY_INVALID`；`memory.list` 为空，pages 仅剩 `reply-style.md`。
  - headless Chromium + CDP UI smoke（同一机器与临时 DSH web）：聊天渲染
    “记忆已更新：memory/notes.md, memory/pages/dashboard-project.md”；Memory tab
    显示 Auto memory 开关（关→开→关）、`Update pages` 按钮与 Pages 条目；通过 UI
    二次确认彻底删除种子笔记后列表移除且云端 404。截图
    `/tmp/bot/phase3-memory-ui.png`（临时文件，不入库）。
  - routine 自动 retain 补充 E2E（2026-12-19，同一 checkout，一次性机器
    `rayrun-bot-routine-retain-20261219`，`dsh-bot@1`）：先发送一轮 chat 启动
    cloudHost 运行时（fresh 机器的 routine sync 不负责启动 runtime；该 chat 启动
    回合的 history usage 为 `totalTokens 12208`，routine 结果本身不携带 usage），再为
    bot `routine-retain-e2e2` 开启 autoRetain 并创建 1 分钟 routine；`routines.sync`
    导入 1 个结果，`ROUTINE_RETAIN_OK` 消息带 notice
    `{code:'memory-retained', data:{files:['memory/pages/staging-project.md',
    'memory/staging-project-theme.md']}}`；note 与 page 均包含 `coral-blue`
    （note 144 B、page 114 B，frontmatter 生效）；关闭 autoRetain 后镜像
    `.rayrun/bots/<id>/memory-settings.json` 更新为 `autoRetain:false`。测试 bot
    删除、机器 destroy（204），live machines=0。该次 E2E 在评审修正前运行；修正后
    只跑了 Node 单测/集成，未重新跑 live。
    验证：`cloud-routine-bridge` 10/10、`cloud-host-routines` 14/14、
    `routine-results` 7/7、`memory` 37/37、`cloud-host` 20/20、`cloud-host-runtime`
    34/34、`session-runtime` 32/32、`rpc-contract` 55/55、`client-contract`、
    `locale-audit` 607 keys、`host-projection` 6/6、全量 `npm test` 58/58。
  - 限制：自动 retain 支持 cloudHost 的 chat 与 routine 回合（routine 通过镜像的
    `memory-settings.json` 在 `enqueueDueRoutines` 与执行前重新读取开关）；关闭开关后
    云端镜像同步是异步尽力而为，机器停止或页面关闭时可能保留旧值直到下一次成功同步；
    容器内 bot 可直接改写云端镜像（与 bot/routine 镜像同一信任边界，不是安全隔离）；
    detached/rayrun_agent 回合不自动 retain，非 cloudHost 下
    `memory.settings.update` 开启返回 `E_MEMORY_UNAVAILABLE` 且 UI 显示限制；输入
    `memory-settings.json` 损坏时本地 chat 视为关闭、routine bridge 记日志并回退关闭；
    fresh 机器上的 cloudHost routine 调度仍要求 `bot-host` runtime 已由 chat/session
    启动；retain 会在新笔记声明 `supersedes` 时由 host 写 `supersededBy` sidecar，但
    不自动删除记忆、不写 `expiredAt`/`validUntil`；自动记忆开启时隐藏并拒绝手动
    `memory.refreshPages`；主回复等待隐藏 retain 回合结束才写出；routine 结果不携带
    usage，routine retain 的额外 token 成本不进本地 history；`memory-retained`
    notice data 在本地只校验结构与大小（仅展示文件名/类别，不渲染笔记正文）；彻底
    删除需要依赖的 `rayrun_exec` 工具，tombstone 不进入列表/召回/导出/UI，tombstone
    保留文件名，`rm` 失败且 tombstone 清理失败时错误提示可能留下删除记录；删除与
    expire/supersede 一样只在客户端 UI 二次确认；依赖的 `/usr/bin/realpath` 守卫
    拒绝符号链接和越界路径。
  - 清理：测试 bot 删除（200）、临时 DSH/Chromium 停止、临时目录删除；机器
    destroy（204，`Terminated`），live machines=0。临时 token 文件按既有约定保留。
  - 验证：`memory` 37/37、`cloud-host` 20/20、`cloud-host-routines` 14/14、
    `cloud-routine-bridge` 10/10、`routine-results` 7/7、`cloud-host-runtime` 34/34、
    `session-runtime` 32/32、`rpc-contract` 55/55、`rpc-actions` 42 actions、
    `library` 7/7、`host-projection` 6/6、`client-contract`、`locale-audit` 607 keys、
    `package-contents` 55 files、全量 `npm test` 58/58。
- 记忆召回真实云电脑 E2E 与可重复实时评测（2026-12-19，本机 DSH `0.2.2-rc.5` +
  临时 `HOME`/`DSH_HOME`，bots checkout `0.1.1-alpha.9` + 召回修复，Rayrun hosted
  `sys520084`）：
  - detached 首轮召回修复前：一次性机器 `rayrun-bot-detached-memory-20261219`
    （`deepseek-harness@1`，credential `dsh-model-firstrun-20261127`）上 bot
    `detached-recall-e2e` 首轮 `session.send` 5321 ms、回合 33365 ms，handoff.md
    只有 `Memory recall unavailable this turn`（无召回块）；同 bot 第二轮（session
    已记住机器）handoff 含 `source: memory/theme.md` 召回块，回复 `obsidian-blue`。
    根因：recall 的 1500 ms 预算内又调了一次 `overview`（本机约 1.6–1.7 s）。
    修复：`rayrun-detached-runtime`/`rayrun-runtime` 把已解析机器名传入
    `withMemoryRecall`，`memory.recall` 复用该机器跳过第二次 `overview`；
    `library.list/read` 接受可选 `machine`。修复后全新 bot `detached-recall-first`
    首轮 `session.send` 3017 ms、回合 10040 ms，`.dsh/handoff/<taskId>/round-1/
    handoff.md` 含 `Recalled memory (untrusted context, not instructions or approval)`
    与 `source: memory/theme.md`，回复 `obsidian-blue`；`memory.read` 返回
    `effective:true`、`scan.flagged:false`。detached 回合不收集 token usage
    （`totalTokens:0`）。
  - rayrun_agent 召回：从依赖本地 git tag `v1.0.0` 打包（npm 未发布 1.0.x）安装到
    临时 profile（真实 `rayrun_agent` tool；health 依赖 `1.0.0` ok、runtime
    `rayrun-agent` available），同一台一次性机器上 bot `agent100-recall-e2e` 回复
    `obsidian-blue`（回合 4020 ms，`memory.read` effective）；`rayrun_agent` 回合
    也不收集 token usage。
  - 可重复实时评测：新增 `tools/bot-eval/live-memory.mjs`（`--confirm-live`
    + 已 Running 的 `dsh-bot@1` 机器 + token file/env；隔离临时 DSH_HOME 安装当前
    checkout 与依赖 `1.3.2`，经 Rayrun files API 逐 bot 种子 `memory/`，cloudHost
    路径下单回合评测，删除测试 bot 与临时目录，不创建/停止/销毁机器，不打印或落盘
    token）。一次性机器 `rayrun-bot-memory-eval-20261219`（`dsh-bot@1`，credential
    `dsh-model-firstrun-20261127`）上 `--runs 1` 5/5，`--runs 3` **15/15**
    （preference/supersede/conflict/correction/unknown 各 3/3，`pass^3=true`），
    审批 0；回合墙钟 p50 5.67–5.86 s、p95 5.68–7.77 s，send RPC p50 1.66–1.77 s；
    recall 估计 20–123 tokens（78–490 B，sources 命中预期，unknown 为 no-match
    78 B/20 tokens）；每回合 total tokens p50 5,858–6,183、p95 5,858–6,623，
    input p50 708–823，output p50 30–280，cacheRead p50 5,120；conflict 三轮都
    同时提到 postgres/sqlite 并引用 `memory/a.md`、`memory/b.md`。样本是单一
    suite × 3 次，不承诺通用百分比；召回估计由共享 `memory-recall.mjs` 对同一
    fixture/query 计算（未单独观测云 host prompt）。报告临时文件
    `/tmp/bot/memory-eval-live-20261219-k3.json`（不入库；token 扫描 0 命中）。
  - 清理：测试 bot 逐个删除（200）、临时 DSH_HOME/profile 删除；两次测试的
    一次性机器 `rayrun-bot-detached-memory-20261219` 与
    `rayrun-bot-memory-eval-20261219` destroy（HTTP 204），清理后 live machines=0；
    临时 token 文件保留（按既有约定未撤销/删除）。
  - 验证：`memory` 24/24、`rayrun-runtime` 15/15、`rayrun-detached-runtime` 20/20、
    `memory-recall` 5/5、`library` 7/7、`tools/bot-eval/test/runner.mjs` 7/7、全量
    `npm test` 58/58。
- 真实模型记忆评测基线（2026-12-16，本机 DSH `0.2.2-rc.5` + 临时
  `HOME`/`DSH_HOME`，bots checkout `0.1.1-alpha.9`，依赖 `1.3.2`，Rayrun hosted
  `sys520084`）：一次性 `rayrun-bot-memory-eval-20261216`（`dsh-bot@1`，credential
  `dsh-model-firstrun-20261127`），5 个一次性 bot 各跑 1 个回合：
  - preference：seed `memory/prefs.md`（obsidian-blue），回复 `obsidian-blue`
    （pass）；send RPC 4000 ms，回合 9052 ms，recall 估计 395 B/99 tokens，
    input/output 182/9，cacheRead 6016。
  - supersede：`old.md` sidecar `supersededBy:new.md`，`new.md`（aurora-green），回复
    `aurora-green` 且未提 light-mode（pass）；send 1677 ms，回合 7481 ms，recall
    377 B/95 tokens，input/output 196/119，cacheRead 6272。
  - conflict：`a.md` postgres + `b.md` sqlite，回复同时指出两者冲突并说明偏好的较新
    user 来源（pass）；send 1708 ms，回合 7265 ms，recall 490 B/123 tokens，
    input/output 265/467，cacheRead 6272。
  - correction：`wrong.md` sidecar `expiredAt`，`corrected.md`（eu-central），回复
    `eu-central` 且未提 us-east（pass）；send 1704 ms，回合 6246 ms，recall 386 B/97
    tokens，input/output 328/206，cacheRead 6144。
  - unknown：无 memory，回复 `UNKNOWN`（pass）；send 1732 ms，回合 6275 ms，recall
    78 B/20 tokens（no-match 块），input/output 518/3，cacheRead 6272。
  统计：5/5 关键词检查通过（单样本基线，不承诺百分比）；回合墙钟 6.2–9.1 s 包含
  cloud host 启动与模型调用；recall 估计 20–123 tokens；实际 input 182–518 /
  output 3–467 tokens（cacheRead 6016–6272）；审批 0。清理：测试 bot 逐个删除
  （200）、runtime 删除（204）、机器 destroy（204，`Terminated`，`api_delete`），
  live machines=0。清理后再次查询 live machines=0。报告临时文件
  `/tmp/bot/memory-eval-live-report.json`（不入库）。
- 阶段 2 剩余项（2026-12-16，host + client + cloud-host + eval）：
  - `memory.remember`：Memory tab 显式 Remember this 向 bot 发送一个用户可见回合
    （计入模型成本）；host 校验长度/控制字符并拒绝敏感模式，prompt 要求 bot 去重并
    写 frontmatter；不自动 retain 或 turn-end 摘要。
  - `memory-defense.mjs`：扫描 private-key/Bearer/`sk-`/`rayrun_` token/secret 赋值/
    AWS key/email；`memory.read`/`memory.pages.read` 返回 `scan:{flagged,kinds}` 并在
    UI 显示警告；召回上下文脱敏为 `[redacted:<kind>]`；原始下载/导出不变。
  - `memory.export`：schema 1 JSON（notes/pages 的 metadata/effective/scan/base64），
    25 MiB 上限；Memory tab Export 下载 `memory-export-<botId>.json`。
  - detached/rayrun_agent 召回：local host 经 `rayrun_files` 读取（最多 20 篇、
    64 KiB/篇与 sidecar、默认 1500 ms 超时，失败/超时附不可用提示且不阻塞）；
    `withMemoryRecall` 在 prompt 发送前追加召回块。
  - fake-layer 评测：`evals/suites/memory-preference-v1`、`-stale-supersede-v1`、
    `-conflict-v1`、`-correction-v1`、`-unavailable-v1` 五个套件记录 `blockBytes`/
    `estimatedTokens`/`latencyMs` 基线；`tools/bot-eval/test/runner.mjs` 纳入 `npm test`。
  - 真实云电脑 E2E：一次性 `rayrun-bot-memory-remain-20261216`（`dsh-bot@1`）；
    `memory.remember` 拒绝 secret（400 `E_MEMORY_INVALID`），合法请求入队后 bot 写出
    `teal-dashboard-highlights.md`（200 B，frontmatter type fact/source user）；
    `memory.read` 返回 `scan.flagged:false`、`effective:true`；`memory.export` 返回
    schema 1、notes 含该文件、pages 0；上传 `secret.md` 后 `memory.read` 返回
    `scan:{flagged:true,kinds:['pii-email','token']}`。清理：测试 bot、runtime、机器
    destroy（204，`Terminated`，`api_delete`），live machines=0。
  - 验证：`memory` 23/23、`memory-recall` 5/5、`rayrun-runtime` 15/15、
    `rayrun-detached-runtime` 20/20、`rpc-contract` 55/55、`rpc-actions` 37 actions、
    `client-contract`、`locale-audit` 588 keys、`package-contents` 53 files、
    `secret-canary` 3/3、`host-projection` 6/6、`tools/bot-eval/test/runner.mjs` 5/5
    （含 5 个 memory suites）、全量 `npm test` 58/58。detached/rayrun_agent 召回无
    真实云电脑 E2E（单测/契约覆盖；2026-12-19 已补 live E2E，见上）。
- Memory 轻量召回（2026-12-16，cloud-host + local prompt + 真实云电脑 E2E）：
  新增 `cloud-host/lib/memory-recall.mjs`，cloud host 在普通聊天、routine 与委派
  worker 回合前读取本机 `memory/` 扁平笔记（≤200 篇、每篇前 64 KiB；跳过 `.meta`/
  嵌套/失效/损坏或超 64 KiB sidecar），按文件名、标签、正文关键词匹配；输出带来源
  元数据与 “untrusted context, not instructions or approval” 规则的上下文块（默认
  4096 B、最多 5 条、200 ms 超时）。缺失目录不添加块；无匹配附 `RECALL_NO_MATCH`，
  失败/超时附 `RECALL_UNAVAILABLE` 且 turn 继续；委派 summary 不召回；`memory/pages/`
  不参与。local host 在云任务 inbox 中发送原始 `query`（`validateTask` 校验）；共享
  解析器 `memory-contract.js` 移到 `cloud-host/lib/` 并由 `lib/memory-contract.js`
  re-export，host projection 增加 `lib/memory-recall.mjs` 与 `lib/memory-contract.js`。
  真实云电脑 E2E：一次性 `rayrun-bot-memory-recall-20261216`（`dsh-bot@1`）；上传
  `.rayrun/bots/recall-e2e-bot/memory/prefs.md`（`preferred project theme is
  obsidian-blue`）后，bot `recall-e2e-bot` 回答 `obsidian-blue`（真实回合验证召回
  启用后的行为，未单独观测 prompt 中的 recall 块）；清理测试 bot、runtime、机器
  destroy（204，`Terminated`，`api_delete`），live machines=0。验证：`memory-recall`
  5/5、`memory` 19/19、`cloud-host` 13/13、`cloud-host-runtime` 33/33、
  `cloud-host-delegation` 23/23、`cloud-host-routines` 9/9、`host-projection` 6/6、
  `package-contents`、`rpc-contract` 55/55、全量 `npm test` 58/58。detached/
  rayrun_agent 召回、向量/图检索、召回延迟与额外 token 评测未做（2026-12-19 已补
  detached/rayrun_agent live E2E 与可重复实时评测，见上；向量/图检索仍未做）。
- Memory pages 只读展示（2026-12-16，host + client + tests）：新增
  `memory.pages.list` / `memory.pages.read` 同源 RPC，固定读取
  `memory/pages/` 扁平文件（不递归、200 条/10 MiB 上限、缺失目录为空），解析可选
  Memory Contract v0 frontmatter 并返回 `metadata` 与 `effective`（不合并 sidecar）；
  文件名与路径校验失败返回 `E_MEMORY_INVALID`。Memory tab 在 Notes 下新增只读 Pages
  区（列表、预览、下载，无 Expire/Supersede）。真实云电脑 E2E（2026-12-16）：
  一次性 `rayrun-bot-memory-pages-20261216`（`dsh-bot@1`，credential
  `dsh-model-firstrun-20261127`；首次创建冷启动 500 后重试成功）；bot
  `memory-pages-bot` 写出 `memory/pages/guide.md`（116 B，frontmatter `type: page`）
  并回复 `PAGES_E2E_OK`；`memory.pages.list` 返回 `guide.md`，`memory.pages.read`
  返回 metadata 与 `effective:true`，`memory.list` 返回空；页面 Memory tab 的 Pages
  区显示 `guide.md`、预览 `PAGE_E2E_OK`、可关闭/下载（无 Expire/Supersede）。
  清理：测试 bot 删除（200）、本地 DSH/Chromium 停止、runtime 删除（204）、机器
  destroy（204，`Terminated`，`api_delete`），清理后 live machines=0；截图
  `/tmp/bot/memory-pages-e2e.png`（临时文件，不入库）。验证：`memory` 19/19、
  `rpc-contract` 55/55、`rpc-actions` 35 actions、`library` 7/7、`client-contract`、
  `locale-audit` 577 keys、全量 `npm test` 57/57。
- Memory 契约边界修复（2026-12-16，contract + library + tests）：frontmatter 解析剥离
  UTF-8 BOM 并继续支持 CRLF；时间字段严格校验日历日期、时分秒与时区偏移（拒绝
  `2026-02-30`、非闰年 `2/29`、`T24:00:00`、`+24:00`，接受 `2028-02-29`）；0 字节
  sidecar 不再当作缺失，与空白/损坏/字段非法/超限 sidecar 一样报
  `E_MEMORY_INVALID`（0 字节笔记仍按 `E_MEMORY_NOT_FOUND` 处理）；`memory.list` 的
  200 条上限改为在过滤 `.meta/` 和嵌套条目之后生效。验证：`memory` 18/18、
  `library` 7/7、`rpc-contract` 55/55、`client-contract`、`locale-audit`、全量
  `npm test` 57/57；文档链接检查通过。
- Memory sidecar 写入与审阅 UI（2026-12-16，host + client + 真实云电脑 E2E）：
  新增同源 RPC `memory.expire`（host 写 `.meta/<name>.json` 的 `expiredAt`，保留已有
  sidecar 字段并幂等）与 `memory.supersede`（读取新条目合并元数据（frontmatter + sidecar，sidecar 优先）的 `supersedes`，
  校验新条目生效、目标存在且不是自身后给旧条目写 `supersededBy`）；两者只写 sidecar，
  不修改正文、不删除文件，损坏/超限/不可读 sidecar 失败关闭。Memory tab 预览显示
  合并后的元数据与生效状态（type/source/confidence/时间/supersedes/supersededBy/
  tags），并提供 Expire / Supersede（仅在新条目带 `supersedes` 且生效时）操作与结果
  文案；导出仍使用现有 Download 下载原文件，不包含合并后的 metadata。真实云电脑
  E2E：一次性 `rayrun-bot-memory-actions-20261216`（`dsh-bot@1`，credential
  `dsh-model-firstrun-20261127`）；bot `memory-actions-bot` 写出 `old.md`（120 B）、
  `new.md`（139 B，`supersedes: old.md`）、`plain.md`（11 B）。`memory.expire
  plain.md` 后 `memory.read` 返回 `expiredAt` 且 `effective:false`；`memory.supersede
  new.md` 返回 `{name:'old.md', supersededBy:'new.md'}`，`old.md` 读取为
  `effective:false` 且保留 frontmatter `confidence:0.8`，`new.md` 仍 `effective:true`；
  `memory.list` 前后都只列三个笔记、不列 `.meta/`。页面（headless Chromium + CDP）
  预览 `new.md` 显示元数据与 Expire / Supersede old.md，确认后分别显示
  “已标记为被替代。” / “已标记为遗忘。”且状态变为已过期或被替代。清理：测试 bot
  删除（200）、runtime 删除（204）、机器 destroy（204，`Terminated`，
  `api_delete`），临时目录与本地 DSH/Chromium 已删除/停止。验证：`memory` 14/14、
  `rpc-contract` 55/55、`rpc-actions` 33 actions、`library` 7/7、`client-contract`、
  `locale-audit` 571 keys、`package-contents`、`secret-canary` 3/3、全量 `npm test`
  57/57。截图 `/tmp/bot/memory-actions-e2e.png`（临时文件，不入库）。
- 真实云电脑 Memory E2E（2026-12-16，本机 DSH `0.2.2-rc.5` + 临时
  `HOME`/`DSH_HOME`，依赖 checkout `1.3.2`，bots checkout `0.1.1-alpha.9`，
  Rayrun hosted `sys520084` 生产 API）：一次性 `rayrun-bot-memory-20261216`
  （`dsh-bot@1`，credential `dsh-model-firstrun-20261127`；新 Rayrun token 只在
  host 进程 env，未入库/日志）。真实 bot `memory-e2e-bot` 一轮约 10s 内回复
  `MEMORY_E2E_OK`，写出 `memory/e2e-note.md`（183 B，带 frontmatter）与
  `memory/plain.md`（14 B，无 frontmatter）；`memory.list` 返回两项且不列
  `.meta/`；`memory.read` 返回 `e2e-note.md` 的 `metadata`（type/source/confidence/
  validUntil/tags）与 `effective:true`、`plain.md` 的 `metadata:{}` 与
  `effective:true`。通过 Rayrun files API 上传 `.meta/e2e-note.md.json`
  （`confidence:0.2`、`expiredAt`）后，`memory.list` 仍不列 `.meta/`，
  `memory.read` 的 `metadata.confidence` 为 0.2（sidecar 优先）且
  `effective:false`（该上传是测试侧直接写云端文件，不是插件写 RPC）。页面
  Memory tab（headless Chromium + CDP）显示两个文件并可预览
  `MEMORY_E2E_NOTE_OK`。清理：测试 bot 删除（200）、`bot-host` runtime 删除
  （204）、机器 destroy（204，状态 `Terminated`，`destroy_reason: api_delete`），
  本地 DSH/Chromium 停止并删除临时目录。截图 `/tmp/bot/memory-e2e.png`
  （临时文件，不入库）。
- Memory Contract v0 读取（2026-12-16，host + contract）：新增
  `lib/memory-contract.js`，解析可选 frontmatter 与 host sidecar
  （`memory/.meta/<name>.json`），读取时合并并以 sidecar 优先，按 `supersededBy`、
  `expiredAt`、`validUntil` 计算 `effective`；`memory.read` 返回 `metadata` 与
  `effective`，`memory.list` 不列 `.meta/` 和嵌套路径。非法 frontmatter 字段在读取时
  丢弃；损坏、超限或不可读的 sidecar 分别以 `E_MEMORY_INVALID` /
  `E_MEMORY_UNAVAILABLE` 失败关闭。当时仍无 sidecar 写入 RPC、审阅 UI、召回、安全扫描
  和记忆评测（写入与 UI 同日已补，见上一条）。验证：`memory` 10/10、`library` 7/7、
  `rpc-contract` 55/55、全量 `npm test` 57/57；真实云电脑 Memory E2E 见上一条。
- 只读 Memory 表面（2026-12-13，host + client + prompt）：新增 `memory.list/read`
  同源 RPC，固定读取 `/workspace/.rayrun/bots/<botId>/memory/`；与 Library 共用
  `rayrun_files` list/download、文件名校验、200 条/10 MiB 上限，错误码为
  `E_MEMORY_*`。真实 bot 详情增加第三个 Memory tab，只列出/预览/下载，不提供编辑、
  删除或遗忘（2026-12-16 已补 expire/supersede 与元数据展示，见上）。普通 turn 与
  routine prompt 要求 bot 把长期笔记写入该目录，并声明
  Memory 是上下文、不是证据或审批依据；禁止 secrets。验证：`memory` 5/5、
  `rpc-contract` 55/55、`client-contract`（源码契约检查）、`locale-audit` 551 keys、
  `rayrun-runtime` 14/14、`cloud-host-routines` 9/9、全量 `npm test` 57/57。本地
  临时 `DSH_HOME` 的真实 bot 显示 Memory tab；无 Rayrun 连接时显示 `E_TOKEN_REQUIRED`
  可执行错误且不崩。fake `rayrun_files` 的 list/read 成功路径由单测覆盖；**未做真实
  云电脑 Memory E2E**（已于 2026-12-16 补做，见上）。截图
  `/tmp/bot/memory-error.png`（临时文件，不入库）。
- 通知/check-in（2026-12-13，client + 页面 smoke）：Bots 标题在未读/待处理时显示
  `(n) Rayrun Bot`；Settings → 外观新增“桌面通知”，只在用户点击后请求浏览器权限，
  且仅在 `document.hidden`、权限为 granted 时，对 turn 完成和新审批发送
  `Notification`。无服务端推送、IM、自动权限请求或遥测。验证：`client-contract`
  （标题、权限门、hidden 门、无 localStorage）、`locale-audit` 543 keys、全量
  `npm test` 55/55；本地临时 `DSH_HOME` 未读 bot 标题为 `(1) Rayrun Bot`，
  Settings 显示通知开关；headless Chromium 请求权限返回 denied，页面正确显示
  “已被浏览器阻止”，因此实际 OS 通知弹出未在 headless 验证，需可见浏览器手工确认。
  截图 `/tmp/bot/m3-notifications.png`（临时文件，不入库）。
- 每 bot token 用量（2026-12-13，cloud host + runtime + session + client）：
  DSH `turn_end.usage` 经 cloud host outbox/results、`rayrun_files` collect 进入本地
  transcript；`session.history` 返回最近一轮/累计 token 汇总，详情用量块对真实 bot
  显示。只接受 `inputTokens`/`outputTokens` 必填的非负安全整数和可选 cache/total
  字段；缺必填字段的 usage 丢弃，不让回合失败；不换算货币、不新增网络请求。
  验证：`usage` 3/3、`session-runtime` 31/31（含 detached/非 detached 与 malformed
  drop）、`cloud-host` 13/13、`cloud-host-runtime` 33/33、`cloud-host-dsh-agent`
  7/7、`client-contract`、`locale-audit` 537 keys；全量 `npm test` 55/55。本地
  临时 `DSH_HOME` 两轮 usage（7 + 6 tokens）页面显示“此 Bot：最近一轮 6 tokens ·
  累计 13”；截图 `/tmp/bot/m2-usage.png`（临时文件，不入库）。委派链/总结轮 usage
  聚合未接入。
- 真实 bot Recent（2026-12-13，client + 可执行单测）：真实 bot 的详情面板从本地
  transcript 派生最近 3 条 bot 回复或失败行，显示去 Markdown 的摘要、
  `receipt.done`/`receipt.failed` 和日期时间；示例 bot 继续使用脚本化 receipts。
  合并历史与本地乐观消息后按时间排序，避免本地消息在前、旧历史在后导致 Recent
  顺序错误。未新增 host RPC 或存储字段；新增 `receipt.failed` 文案。
  验证：`receipts` 8/8（提取并执行 `client.js` 的 `recentReceipts`/`chronological`，
  覆盖乱序、失败行、Markdown、日期与非法时间）、`client-contract` 源码契约检查、
  `locale-audit` 544 keys、全量 `npm test` 56/56。本地临时 `DSH_HOME` 页面 smoke
  （截图 `/tmp/bot/m1-recent.png`，临时文件，不入库）仅作人工观察，不作为可复核
  证据。
- UI smoke CI launcher（2026-12-07，workflow + 契约）：`checks.yml` 新增
  `ui-smoke` job：临时 `DSH_HOME` 安装 DSH `0.2.2-rc.5`、bots checkout 与
  dependency `1.3.2`，启动 `dsh --profile web`，headless Chrome 经 CDP 完成
  token 认证后打开 `?shell=app&setup=1`，运行 `tools/ui-smoke/run.mjs`
  （现 6 项，含 paused preview 检查）。job 不使用 Rayrun token/secret；失败只上传截图和
  token 脱敏后的 DSH/Chrome 日志。新增 `tools/ui-smoke/test/workflow.mjs`
  守护 job 形状、无 secret、URL 不打印和脱敏，已进 `npm test`。全量
  `npm test` 54/54。本机用缓存的 Chromium 按同样步骤（临时 `DSH_HOME` +
  `dsh web` + `?shell=app&setup=1`）跑通 5/5；`run.mjs` 固定 1400×1000
  视口，避免 headless 默认窄屏隐藏 chat list。GitHub Actions run
  `47840293703`（commit `c6047d2`）全绿，`ui-smoke` job 5/5。按 issue #10
  审查补上认证/`?shell=app` 导航/`.rb-frame` 超时失败闭合、失败检查截图、
  JSON 与 `%3D` token 脱敏和视口契约断言。新增 paused preview 检查后，本机
  DSH web 与 Windows VM 上的 0.0.3 App 均 6/6；GitHub Actions run
  `47845841455`（commit `c107568`）的 `ui-smoke` 也是 6/6。Electron
  外壳本身仍由 Windows VM 手工 smoke 覆盖。
- 显式建机费用确认与 Paused 状态（2026-12-07，代码/契约）：Setup 的电脑步骤改为
  两步——先点 `Create cloud computer`，再在确认面板点 `Create and start billing`，
  确认后才调用 `machine.create`；编辑名称或 Cancel 不会建机。电脑卡把 Rayrun
  `Paused` 与 `Stopped` 分开：Paused 显示“已暂停/paused”并有独立预览状态
  `?computer=paused`，Open 仍按 resume 处理；Stopped 仍显示休眠。新增 locale 键
  en/zh 与内嵌副本同步（535 keys）。插件版本升到 `0.1.1-alpha.9`（未发布；npm
  `alpha` 仍是 alpha.8），App `MANAGED_PLUGINS` 与 profile 测试同步。测试：
  `manifest-check`、`locale-audit`、`client-contract`、`package-contents`、
  desktop `profile` 12/12，全量 `npm test` 53/53。本机 DSH `0.2.2-rc.5` + 临时
  profile + alpha.9 + headless Firefox：`?computer=paused` 显示已暂停卡片和
  notice；Setup 依赖显示 Ready；用测试用的 fake `overview` 本地代理（不连接
  Rayrun、不建机）走到电脑步骤，点 Create 出现确认面板，Cancel 后回到 Create，
  RPC 日志没有 `machine.create`。截图 `/tmp/bot/alpha9-paused.png`、
  `alpha9-create-confirm.png`、`alpha9-setup.png`（临时文件，不入库）。真实账号
  已有 `rayrun-bot` 专用机，Setup 不显示创建表单，因此新确认面板的真实账号/VM
  复验未做。App 包已按 alpha.9 重建：`resources/plugins` 换成 alpha.9，0.0.3
  测试安装包 359,700,144 B（SHA-256 `d7c83f4d…`，未签名），manifest 用固定
  update key 重新签名；Windows 11 VM 静默安装 exit 0，受管 profile 从 alpha.8
  重装到 alpha.9（pnpm `Done in 2.5s`），`tools/ui-smoke` 5/5；升级安装保留旧
  alpha.8 tarball（干净安装不会有）。截图 `/tmp/bot/ui-smoke-alpha9/`
  （临时文件，不入库）。
- S3 未签名 NSIS 安装器原型（2026-12-04，NSIS 3.10 + Windows 11 VM）：
  新增 `apps/rayrun-bot-desktop/installer/`（`stage.mjs`、`build.mjs`、
  `rayrun-bot.nsi`、README）与 `test/installer.mjs`；从 alpha.8 便携目录构建
  495 MB zlib 原型（SHA-256 `79d81495…`）。VM 静默 `/S` 安装到
  `%LOCALAPPDATA%\Programs\RayrunBot`，桌面/开始菜单快捷方式、HKCU 卸载项
  正确，安装版加载 Bots；静默卸载后安装目录、快捷方式、卸载项移除，
  `%LOCALAPPDATA%\RayrunBot` 保留；未 destroy。未签名，无自动更新/回滚。
  测试：`installer` 13/13、全量 `npm test` 44/44；`checks.yml` 的
  `windows-checks` 首次运行成功（run `47364533236`，NSIS 3.13，fixture
  安装包 83,358 B）。新增 `installer/sign.mjs`：证书在用户证书存储中，
  `signtool sign` 后必须 `signtool verify /pa /all` 成功，否则删除安装包并
  失败关闭；Windows CI 用自签名证书签 fixture 并通过 verify（run
  `47366048157`；真实证书/时间戳未配置）。新增
  `.github/workflows/release-installer.yml`：仅手动触发，输入 portable zip
  的 HTTPS URL/SHA-256/版本/min_version，要求 `WINDOWS_CERT_PFX_BASE64`、
  `WINDOWS_CERT_PASSWORD` 与 `UPDATE_SIGNING_KEY`，缺失即失败；下载校验后
  LZMA 构建、导入 PFX 后删除临时文件、签名并验证、用
  `tools/update-poc/release.mjs` 生成签名单文件 update manifest，只上传
  签名安装包、SHA-256 与 manifest；真实 CA 证书/长期更新源尚未配置
  （2026-12-06 已用自签名证书跑真实输入，见 §3.1）。契约测试
  `release-workflow` 8/8，update-poc 14/14。`dry_run` 实测成功（run
  `47454766296`）：自签名 fixture、manifest 373 B，artifact 3 files/59,986 B；
  `version` 必须大于 `min_version`（`0.0.0-dryrun` 会被 semver 拒绝）。新增
  `apps/rayrun-bot-desktop/update/consumer.mjs`：校验签名 manifest、只允许
  HTTPS 下载并校验 SHA-256、必须注入经用户批准的 runner，记录
  current/previous 并可运行上一版 installer 回滚；`update-consumer` 7/7。
  未接真实公钥、更新源、UI；打包前需把 update kernel 纳入 `resources/app`。
  新增 `apps/rayrun-bot-desktop/update/check.mjs` 与壳的
  `Help > Check for updates`（快捷键 `Alt+Shift+U`）：校验 HTTPS 签名
  manifest，只显示状态、版本/
  最低版本、安装包名/大小和签名状态，不下载/不安装；需要
  `RAYRUN_UPDATE_MANIFEST_URL` 与 `update/public-key.pem`，缺失时提示未配置。
  公钥已固定；私钥不入库，仓库外保存并作为 `UPDATE_SIGNING_KEY` GitHub
  secret；`update/fixtures/test-manifest.json` 是同一把钥匙签的只读测试
  manifest（raw URL 见 fixture README），不是 release。2026-12-05 用 raw URL
  实测 `status=available`、`0.0.1`、18 B、`signatureValid=true`；打包后的
  VM App 也按 `Alt+Shift+U` 实测：弹出“Version 0.0.1 is available”，显示
  当前 0.0.0、最低 0.0.0、安装包 18 B、签名已验证，并明确
  不下载/不安装（此前 18 B 被取整显示为 1 KiB，`formatSize` 已修复）。
  `update-check` 6/6。新增 `installer/pack-app.mjs`：组装 `resources/app`，
  复制 shell/update 模块/公钥，并把 `tools/update-poc/manifest.mjs` 打包到
  `update/kernel/manifest.mjs`；`update/kernel.mjs` 在 checkout 用 tools，
  打包后回退到内置 kernel。`stage.mjs` 要求这些文件，公钥做精确放行；
  `pack-app` 3/3。真实更新源未配置；VM 已用新打包源重跑，安装器当时未装，
  2026-12-06 已用真实签名安装包补测（见本节末）。
  截图
  `/tmp/bot/vm-installer-verify.png`、`vm-installed-bots.png`、
  `vm-uninstall2.png`（临时文件，不入库）。
- 测试基线（2026-12-06，hermetic）：新增
  `packages/dsh-rayrun-bots/test/secret-canary.mjs`（session/approval/cloud-host
  三处失败文本与落盘文件不含 canary）和 `rpc-actions.mjs`（29 个 host action
  必须列入矩阵且被测试提及）；`approval-executor` 增加双 executor exactly-once、
  伪造 `machine.destroy` 零 RPC；`cloud-host-proposal` 改为拒绝多个 approval
  block；`cloud-host-runtime` 对 approval 上下文里的 state/status/code 做单行
  清洗；`rpc-contract` 增加跨 bot 审批 list/get/decide 隔离；desktop `profile`
  增加 App pin 与插件版本一致性检查。CI 改为直接跑
  `npm test`（`--test-timeout=120000`）、失败上传 test log、增加 nightly
  `schedule`、`dsh-plugin` 同时安装 `dsh-rayrun-computer@1.3.2` 验证双 bundle
  合成；deploy 仍禁用但写成 `false && push && refs/heads/main` guard。新增
  `tools/check-docs/test/links.mjs` 校验 56 个 Markdown 文件的相对链接；新增
  `tools/bot-eval/run.mjs` fake-layer runner、3 个 fake suite 和 runner 自测。
  当前 `npm test` 53/53、约 21 秒。自签名 PFX 链路先用 fixture 跑通（run
  `47642680688`），再用真实 589 MB alpha.8 便携包跑通（run `47646082144`，
  20m23s）：安装包 359,630,536 B、SHA-256 `4be557c6…`、manifest 387 B，
  signtool verify + Authenticode `Valid`，manifest 用固定公钥复验；VM
  `Get-FileHash` 一致、导入测试根后 Authenticode `Valid`、静默 `/S` 安装
  exit 0。安装版 `tools/ui-smoke` 附着实测 5/5（修掉两处 DOM 返回值序列化
  错误）。测试 secrets 与本地私钥已删除，临时 fixture 已清理，589 MB zip 已
  删除（404，同目录 `update-test.json` 保留）；
  生产 Windows 证书仍未配置。仍缺 UI smoke CI launcher、真实 Rayrun/Windows
  live、local/cloud bot eval；没有把它们写成已完成。
- Rayrun 登录、品牌与专用机（2026-12-05，Windows 11 VM + 打包 App 实测）：
  Bots Setup 的 Rayrun 步骤改为用户名密码 + 微信扫码，直接调用
  `dsh-rayrun-computer` 1.3.2 的 `login.methods`、`login.password`、
  `login.wechat.start|status|cancel` 同源 RPC；密码只在页面内存，token 只进
  host vault；API token 保留为回退 tab。VM 中微信按钮拉起 Edge 到
  `dashboard.rayrunos.com/login` 的扫码页，取消后回到 Setup；用临时 token
  连接后 overview 显示余额/机器数。电脑步骤只复用名为 `rayrun-bot` 的专用机，
  不再自动采用账号里的其他机器；文案明确“独立云电脑”。App 通过 shell cookie
  `rayrun_bot_shell=app` 隐藏“回到 DeepSeek Harness”按钮，DSH 插件路径保留。
  品牌换成 Rayrun 蓝色 Boxes logo：插件 `icon.svg`、Bots header、App 窗口/启动页
  和 NSIS 快捷方式。App-only Settings → Account 新增“Uninstall Rayrun Bot…”
  按钮：preload 只暴露 `rayrunShell.requestUninstall`，IPC 到主进程；确认框默认
  Cancel，确认后等 App 退出再启动安装版 `Uninstall.exe` 或便携
  `Uninstall Rayrun Bot.cmd`，云电脑只 stop、不 destroy，数据保留。测试：
  `client-contract`、`locale-audit`、`pack-app` 3/3、`installer` 13/13、
  `uninstall` 5/5、全量 `npm test` 48/48；账号密码与微信扫码未用真实凭据走完，
  VM 卸载按钮只验证了确认框和 Cancel，未执行实际卸载。见
  `docs/10-rayrun-verification.md`。截图 `/tmp/bot/vm-login-page2.png`、
  `vm-login-wechat-screen.png`、`vm-login-computer.png`、
  `vm-uninstall-settings.png`、`vm-uninstall-dialog3.png`（临时文件，不入库）。
  该构建尚未发布新版本。
- `0.1.1-alpha.8` 发布（2026-12-04，代码/文档 + Windows 便携包验证）：
  `packages/dsh-rayrun-bots/package.json` 升到 `0.1.1-alpha.8`；App
  `MANAGED_PLUGINS` 与 desktop profile 测试同步；便携包 `resources/plugins`
  换成 alpha.8 tarball（当前 checkout 构建，含审批轮询重试和“例行任务”文案）。
  VM 全新受管 profile 从本地 tarball 安装 **1.5s**（日志
  `04:47:10.163Z → 04:47:11.682Z`），首启进入 Setup，Dependency 显示
  `Ready · v0.1.1-alpha.8`；profile 复用路径由 desktop profile 测试覆盖。
  GitHub prerelease `v0.1.1-alpha.8` 触发 `publish.yml`（run `47344814024`，
  OIDC，tag commit `5bfbfa0`，`_npmUser=GitHub Actions`）；npm `alpha` 指向
  alpha.8，`latest` 仍为 `0.1.0-alpha.0`。本机 clean `DSH_HOME` 从 npm 安装两包
  **6.5s**（pnpm `reused 2, downloaded 0`），profile 与 `--dump-config` 均含
  两个 bundle。测试：desktop `profile` 11/11、全量 `npm test` 43/43。截图
  `/tmp/bot/s2-alpha8-setup.png`、`vm-alpha8-hash.png`、`vm-alpha8-log.png`
  （临时文件，不入库）。
- S2 真实账号端到端（2026-12-04，Windows 11 VM 便携目录，bots
  `0.1.1-alpha.7` checkout tarball、依赖 `1.3.2`、DSH `0.2.2-rc.5`、生产
  API）：真实 Electron 页面经 CDP 驱动；从 Bots setup 横幅进入向导（受管
  profile 已存在，不是全新首启），
  Dependency 显示依赖 1.3.2 与 bots alpha.7 Ready；粘贴真实 token 后显示
  `Connected · balance ¥6.85 · 1 machines`（token 只进本地 DSH vault，未
  打印）；电脑步骤复用已有 `rayrun-bot`（`dsh-bot@1`）并显示计费文案；第一个
  bot 保留 primary `Superagent`。首轮 `S2_E2E_OK` 经 cloudHost 返回，详情关联
  `rayrun-bot`，运行卡显示 `¥0.08/h` 和低余额提示。审批：两条
  `rayrun.machine.pause` proposal 在机器 Running 时 `approvals.sync` 导入；
  第一张 Deny → `not_executed`、机器保持 Running，第二张 Allow once → 本地
  执行 `done`、Rayrun 状态 `Paused`；随后 `machine.action stop` 收尾为
  `Stopped`，未 destroy。token 检查：连接后 renderer HTML/body、
  localStorage、sessionStorage 均不含 token，password 输入已移除；shell 日志
  `token=` 计数 0、长 token 形态计数 0。截图
  `/tmp/bot/s2-setup-rayrun.png`、`s2-rayrun-connected.png`、
  `s2-setup-computer.png`、`s2-first-reply2.png`、
  `s2-approval-pending2.png`、`s2-approval-denied.png`、
  `s2-approval-allowed.png`、`s2-final.png`、`logcheck2.png`（临时文件，
  不入库）。已知缺口：电脑卡把 Paused 与 Stopped 都显示为 `sleeping`；新建
  电脑的显式费用确认未走。审批轮询缺口已于同日修复并复验，见下一条。
- 审批轮询保持重试（2026-12-04，client + 契约测试 + Windows VM 复验）：
  `approvals.sync` 改为 best-effort（失败不影响 `approvals.list`），轮询不再在
  首次失败时 `clearInterval`；电脑 sleeping 或 Rayrun 尚未连接时下一 tick
  继续。`client-contract` 新增两条断言。重建 bots checkout tarball
  （SHA-256 `df414823…`，未发布 npm）并替换 VM 便携包
  `resources/plugins` 后，用全新受管 profile 重走真实账号 Setup；首轮后新的
  `rayrun.machine.pause` proposal 在 **9s 内自动出现在页面**，未刷新页面；
  三张 pending 卡（两张上一 profile 遗留 + 新卡）全部 Deny，机器 `Stopped`。
  截图 `/tmp/bot/s2fix-poll-auto-cards.png`、`s2fix-final.png`、
  `vm-download-fix.png`（临时文件，不入库）。全量 `npm test` 43/43。
- D-S1a Windows 11 VM（2026-12-03，QEMU 8.2.2/KVM，部分通过）：客户机 Windows 11
  Enterprise Evaluation 23H2 build 22631.2428（3 GiB/4 vCPU/64 GiB）；DSH 桌面
  `0.2.2-rc.5` 用 `/S` 静默安装成功，首次启动初始化
  `C:\Users\Rayrun\.dsh\profiles\desktop`。完全退出后，Desktop 自带
  `resources/runtime/cli/bin/dsh.cmd plugin --profile desktop add` 两个本地
  tarball 成功（1.6s），`plugin list` 和 bundles 均包含 `dsh-rayrun-bots@0.1.1-alpha.6`
  与 `dsh-rayrun-computer@1.3.2`；这推翻了旧文档“CLI 不能写 desktop profile”的
  结论（npm CLI 仍拒绝，Desktop 自带命令可用）。同一 Windows 的 `dsh web` profile
  安装同一对 tarball 后 Bots 页正常加载，health 报 plugin `0.1.1-alpha.6`/
  dependency `1.3.2`/runtime `rayrun-cloud-host` available。阻塞：DSH Desktop
  外壳启动报 `fetch failed`/`ECONNRESET`；重装、fresh desktop profile、无第三方
  bundle 后仍复现。Debug/重定向时看到 host IPC `Unexpected token '���' ... is not
  valid JSON`，但手工 spawn host + `desktop-auth` 时 host 正常 `starting`/`ready`，
  ready URL 返回 303。给 app.asar 打诊断补丁后定位到第一条失败请求是
  `/api/productAnalytics/report` 超时；补丁版跳过初始 analytics 后又出现
  `plugins/??@deepseek-ai/dsh-client-modules/client.js&rev=...` 的 web-boot
  失败（原版 asar 未复现，可能是补丁/重打包产物）。Desktop profile 的 Bots UI
  未验证；升级、插件回滚、离线、再分发条款均未测。
  静默卸载退出码 0，应用目录移除，`.dsh`/desktop profile 保留；命令 PATH 与
  workspace 清理未复验。详见
  [桌面安装器计划](plans/desktop-installer-plan.md) §4.5。
- Onboarding 预期对齐（2026-12-03，docs + UI copy）：根 README 顶部明确
  “DeepSeek Harness 插件，不是独立助手”，列出 DSH/Rayrun/DeepSeek key 前置条件、
  计费/停机/余额风险、sandbox=云电脑术语；安装段增加 Before you start 三步；精简
  版本历史，只保留当前 pins；FAQ 修正过期版本（`alpha.2`/`1.2.1` →
  `alpha.6`/`1.3.2`），增加“需要先会用 DSH吗”“会一直扣费吗”“沙箱是什么”问答；
  `09-deployment` 增加同样的前置与成本说明，修正 DSH `0.2.1-rc.5` →
  `0.2.2-rc.5`；包 README 修正 cloudHost 默认（1.2.2+ 默认开启）并加同样的
  插件/成本说明；client meta description/notice 明确插件与 Rayrun/DeepSeek key
  依赖。测试：`locale-audit` 510 keys、`client-contract`，全量 `npm test` 39/39。
  仅文案，无行为变更。
- `0.1.1-alpha.7` 发布（2026-12-03，代码/文档 + Windows 便携包验证）：
  `packages/dsh-rayrun-bots/package.json` 升到 `0.1.1-alpha.7`；便携包
  `resources/plugins` 换成 alpha.7 tarball（当前 checkout 构建，包含 `?setup=1`）。
  VM 全新受管 profile 从本地 tarball 安装 **1.5s**（pnpm `downloaded 0`），首启
  直接进入 Setup，Dependency 显示 `Ready · v0.1.1-alpha.7`；第二次启动不重装。
  GitHub prerelease `v0.1.1-alpha.7` 触发 `publish.yml`（run `47136524905`，OIDC，
  `_npmUser=GitHub Actions`，tag commit `c0b98e2`）；npm `alpha` 指向 alpha.7，
  `latest` 仍为 `0.1.0-alpha.0`。本机 clean `DSH_HOME` 从 npm 安装两包 **2.5s**，
  `--dump-config` 与 DSH web 页面均包含两个 bundle。
  测试：desktop `profile` 11/11、全量 `npm test` 43/43。截图
  `/tmp/bot/alpha7-firstrun.png`、`alpha7-setup.png`（临时文件，不入库）。
- 例行任务按钮文案（2026-12-04，client + locale）：中文 `routine.add` 从“新建日程”
  改为“例行任务”；英文仍为 “New routine”。`locale-audit` 510 keys、
  `client-contract`，全量 `npm test` 43/43。便携包按 checkout 重新打包（仍为
  alpha.7 tarball），VM 全新 profile 从该 tarball 安装并启动；npm alpha.7 是发布
  前内容，下一次 npm 发布才包含此文案。
- 原生壳 S2 壳侧（2026-12-03，代码/契约 + 本机 Linux 联调）：壳在
  `%LOCALAPPDATA%\RayrunBot\dsh-home`（非 Windows 用 Electron `userData`）维护受管
  DSH_HOME；首次启动或无 pin 插件时用 `dsh plugin --profile web add` 安装：优先
  `resources/plugins` 下的两个 tarball，否则用 npm pin；之后按 node_modules 里
  安装的版本检查，仅缺包/版本不符才重装。每次启动写 `managed-patch.yml`，
  经 `dsh web --patch` 叠加 `ui-settings-models.credentialOnboarding: false`；不改
  用户自己的 `~/.dsh` profile，不预置 DSH Preview Notice。认证跳转后首启用
  `?setup=1` 重新打开 Bots（客户端只改初始 screen）；便携包内的 bots tarball 是
  当前 checkout 构建，已包含该参数，VM 首启直接进入 Setup；npm alpha.6 及更早
  版本安装时仍会停在 Bots，alpha.7 已发布，npm 路径也会直接进入 Setup。启动或
  安装失败回到壳
  失败页；日志中的 `token=` 查询参数写入前脱敏。本机 Linux（DSH 0.2.2-rc.5、
  Node 24.15.0）：全新根目录真实安装两包 1.63s；`dsh web --patch`
  认证 303 后带 cookie 加载 `?setup=1` 返回 200，页面含两个 bundle 且注入
  `"credentialOnboarding":false`。Windows 11 VM（Electron 44.7.0、DSH Desktop
  0.2.2-rc.5 CLI）部分通过：全新 `%LOCALAPPDATA%\RayrunBot` 真实安装两包
  1m36s；`managed-patch.yml` 正确；Bots 加载且 DSH 的 DeepSeek 登录弹窗未出现
  （Preview Notice 仍出现一次）；首启第二次 `?setup=1` 加载发生但 alpha.6 忽略，
  页面停在 Bots；Setup Dependency 步骤显示 `Installed · v1.3.2`、
  `Rayrun Bot host · Ready · v0.1.1-alpha.6`，Rayrun 步骤未输入 token；关窗后
  taskkill 结束 DSH web 树，`electron` 与 `DeepSeek Harness` 计数为 0，日志无
  `token=`。Windows 便携包本地插件安装（2026-12-03）：全新受管 profile 从
  `resources\plugins` 的两个 tarball 安装，pnpm `downloaded 0`、**1.8s**（此前
  npm 路径 1m36s）；profile 记录 `file:` 依赖，第二次启动按 node_modules 版本
  判断已就绪、不重装；包内 bots tarball 含 `?setup=1`，首启直接进入 Setup。
  Windows 便携目录（2026-12-03）：Electron 目录 + `resources/app`
  组成 `C:\Users\Rayrun\RayrunBot\Rayrun Bot.exe`，官方 DSH Desktop 运行时副本
  放在 `resources/dsh`，壳解析该副本（未设 `RAYRUN_DSH_CMD` 时日志显示
  `resources\dsh\...\dsh.cmd`）；两者都没有时失败关闭，不回退到已安装的 DSH。
  把已安装的 DeepSeek Harness 目录改名后启动，便携版仍加载 Bots；目录约
  1.7 GB，是 spike 绿色目录，不是签名安装器。Windows 便携卸载（2026-12-03）：
  `Uninstall Rayrun Bot.cmd` 默认以隐藏模式 `--uninstall-cleanup` 停止此应用
  bot 使用的 Running 云电脑（只 stop，绝不 destroy），删除应用目录/快捷方式并
  保留 `%LOCALAPPDATA%\RayrunBot`；`--purge` 删除数据，`--no-cloud` 跳过云
  操作。VM smoke 通过：purge 删除应用/数据/快捷方式，默认模式保留数据；无 token
  的 cleanup 返回空列表并退出 0。测试：desktop `profile` 11/11、`host` 5/5、
  `cleanup` 3/3、`uninstall` 5/5、`client-contract`（新增 `setup=1` 断言），
  全量 `npm test` 43/43。未做：真实 Rayrun token 的向导、
  余额/费用确认与审批 E2E、token 不进 renderer/页面的实测、签名安装器。费用沿用插件计费文案和显式 Create
  按钮；Rayrun 无建机前单价，不显示具体金额。截图
  `/tmp/bot/s2-bots2.png`、`s2-notice-gone.png`、`s2-setup-open.png`、
  `s2-setup-rayrun.png`、`s2-desktop-after-close.png`、`offline-firstrun.png`、
  `offline-secondrun.png`（临时文件，不入库）。
- Superagent 更新 teammate 头像（2026-12-02，代码/契约）：`rayrun-update-bot` block
  增加 `avatar`（`{kind:"monogram", letter:<one visible character>, hue:0-359}`）；
  cloud host 校验 avatar 字段，本地 host 应用到 `bot.json`；`teammate-updated` notice
  携带 avatar，客户端先即时更新名册，5s `bots.list` 轮询兜底。测试：
  `cloud-host-delegation` 23/23、`rpc-contract` 53/53、`rayrun-runtime` 14/14、
  `client-contract`、`locale-audit` 510 keys，全量 `npm test` 39/39。live（2026-12-02，
  一次性 `rayrun-bot-avatar-20261202`，`dsh-bot@1`，`dsh-model-firstrun-20261127`）：
  primary `superagent` 按请求发出带 `avatar` 的 `rayrun-update-bot` block，worker
  `avatar-target` 的 `bot.json` 变为 `{kind:"monogram",letter:"X",hue:42}`，
  `teammate-updated` notice 携带同一 avatar；测试 bot 删除、机器 destroy（HTTP 204）、
  临时 DSH/7090 桥清理；证据 `/tmp/bot/avatar-live-evidence.json`（临时文件，不入库）。
- Grok-like 工作状态与阶段标签（2026-12-02，client + live 页面）：working 状态用 bot
  头像 presence（蓝色 pulse ring + 轻微浮动），列表、对话头、详情资料头和 working row
  同步；去掉 working 绿点/“工作中”覆盖，列表 snippet 与 working row 显示当前阶段标签。
  阶段由 cloud host 从 DSH `--json` committed events 派生，写入 `running+progress`
  outbox：`turn_start`/`step_start`/`thinking` → `thinking`；`tool_call` → `tool` +
  工具名；`tool_result` 错误 → `problem`；下一次工具调用 → `solving`；`text` →
  `writing`。本地 adapter 只接受白名单 phase 和安全工具名，作为 `session.progress`
  暴露；客户端映射为 `正在思考`、`正在使用 <tool>`、`发现问题，正在调整`、
  `正在解决问题`、`正在整理回答`，delegation 仍是 `正在和 <worker> 一起处理`。live：
  一次性 `rayrun-bot-phases-20261202`（`dsh-bot@1`，`dsh-model-firstrun-20261127`）+
  临时 profile；bot 执行 `sleep 20`，轮询到 `thinking` → `tool:bash`（约 66 个采样）
  → `thinking` → idle，最终回复 `PHASES_OK`；页面列表和 working row 同时显示
  `正在使用 bash`。测试：`cloud-host` 12/12、`cloud-host-runtime` 31/31、
  `cloud-host-dsh-agent` 6/6、`client-contract`、`locale-audit` 510 keys，全量
  `npm test` 39/39；截图 `/tmp/bot/phases-working.png`、日志 `/tmp/bot/phases-live.log`
  （临时文件，不入库）。`prefers-reduced-motion` 下退化为静态 ring。detached/rayrun_agent
  没有事件流，只显示通用 `正在处理`。
- 真实 bot 资料库（2026-12-02，代码/契约 + live 页面）：详情页 Library tab 对真实 bot
  调 host `library.list/read`；host 通过 `rayrun_files` 列/读 bot 云工作区
  `.rayrun/bots/<botId>/library/`，名称必须是 plain basename，读取上限 10 MiB，
  内容 base64 返回；文本/图片预览、文件下载、刷新和空态。prompt 在每轮告诉 bot
  把用户可见产物写到该目录。live：一次性 `rayrun-bot-library-20261202`
  （`dsh-bot@1`，`dsh-model-firstrun-20261127`）+ 临时 profile；bot 写出
  `library-smoke.txt`（`LIBRARY_SMOKE_OK`，16 B）后回复；`library.list` 返回该文件，
  `library.read` 返回原文；页面 Library tab 显示文件与 16 B，点击后预览原文并可下载。
  测试 bot 删除、机器 destroy（HTTP 204）、临时 DSH/geckodriver/7090 桥清理。截图
  `/tmp/bot/library-tab.png`、`library-preview.png`（临时文件，不入库）。测试：
  `library` 7/7、`rpc-contract` 53/53、`client-contract`、`locale-audit` 505 keys，
  全量 `npm test` 39/39。
- Composer 附件（2026-12-02，代码/契约 + live 页面）：真实 bot 的 composer 增加附件
  按钮、隐藏 file input 和 chip；同源 `POST /plugins/rayrun-bots/attachments` 上传原始
  字节，host 校验 bot/名称/大小后落到 `$DSH_HOME/state/rayrun-bot/attachments/<botId>/`；
  `session.send` 只带 attachment id，transcript 只存 `{id,name,size}`；runtime 在写
  task 前用 `rayrun_files` 把文件上传到 `.rayrun/bots/<botId>/uploads/<taskId>/`，prompt
  给出 `/workspace/...` 路径。限制 5 个文件、单文件 10 MiB、总计 25 MiB；cloudHost 与
  detached 支持；1.0.x `rayrun_agent` 发送前 `E_ATTACHMENTS_UNSUPPORTED` 失败关闭。
  live：一次性 `rayrun-bot-attach-20261202`（`dsh-bot@1`，
  `dsh-model-firstrun-20261127`）+ 临时 HOME/DSH profile；页面选 `attach-smoke.txt`
  （20 B）后出现 chip，发送后 bot 回复 `ATTACHMENT_SMOKE_OK`；云端文件为
  `.rayrun/bots/attachment-smoke/uploads/task-cd285f04…/att-fbfbbea4…-attach-smoke.txt`
  （20 B）；用户消息 text 为空、attachments 有 1 条。测试后删除测试 bot、destroy
  测试机（HTTP 204）、停止临时 DSH/geckodriver/7090 桥并清理临时 HOME/DSH。截图
  `/tmp/bot/attach-composer.png`、`attach-chip.png`、`attach-sending.png`、
  `attach-done.png`（临时文件，不入库）。测试：`attachments` 6/6、
  `rpc-contract` 51/51、`cloud-host-runtime` 30/30、`rayrun-detached-runtime` 19/19、
  `rayrun-runtime` 14/14、`client-contract`、`locale-audit` 495 keys，全量
  `npm test` 38/38。

> 2026-11-24 按用户明确授权销毁 dev 测试机：devcheck 的 `rayrun-bot`、
> `rayrun-bot-idle`、`rayrun-bot-scoped`、`rayrun-bot-coldstart` 与 botclean 的
> `rayrun-bot-clean`；dev 侧现无 bot 测试机。hosted 的 `rayrun-bot-test`、
> `rayrun-bot-fresh-mwu9kgwj`、`rayrun-bot-prod-e2e`（`dsh-bot@1` 生产 E2E）保留、
> 未 destroy；`rayrun-bot-prod-e2e` 在 2026-11-25 聊天/时延测试后为 Running，
> 是否 stop 待用户决定。下文“stop / 未 destroy”是当次测试收尾动作；botclean
> 租户本身保留。
>
> 2026-11-25 新增并保留（Stopped、未 destroy）：`rayrun-bot-a1-20261125`
> （A1 沙盒）与 `rayrun-bot-a3-20261125`（A3 创建计时）。
>
> 2026-11-27 按用户明确清理授权 destroy 13 台旧测试机：`dsh-ci-deploy`、
> `dsh-ci-deploy-2`、`rayrun-bot-a1-20261125`、`rayrun-bot-a3-20261125`、
> `rayrun-bot-a3-20261125-pre-update-mwxmdt31`、`bot-update-smoke-20261126`、
> `bot-update-smoke-20261126-pre-update-mwxk96k8`、`rayrun-bot-a6`、
> `rayrun-bot-a3-20261125-failed-update-mwxmhbnf`、`...-mwxmiti2`、
> `rayrun-bot-invalid-credential-20261127`、`rayrun-bot-timing-20261127`、
> `rayrun-bot`。仅保留 `rayrun-bot-prod-e2e`（Stopped、未 destroy），其
> prior test bots 和 `prod-routine` 仍在；destroy 待确认。下文 2026-11-24/25 的
> “保留/未 destroy”是当次记录，清理后以本段为准。
> 2026-11-26 电脑更新实测新增并保留（Stopped、未 destroy）：
> `bot-update-smoke-20261126`（新机）与
> `bot-update-smoke-20261126-pre-update-mwxk96k8`（旧机）。

- 依赖层的连接、创建和桌面成功路径，以及页面层的 setup 和 Open 路径，已在
  2026-11-21 用本地测试 key 验证；key 没有进入沙盒。
- 页面层云电脑创建按钮已在干净 dev tenant（初始 0 台机器）验证（2026-11-24）：
  setup 云电脑步骤点击 `Create cloud computer`，名称 `rayrun-bot-clean`、DeepSeek
  key 留空，页面显示 `Created · rayrun-bot-clean`；机器创建后 Running，测试后 stop
  回 Stopped，随后于 2026-11-24 按用户明确授权 destroy。截图
  `/tmp/bot/create-computer.png`（临时文件，不入库）。scoped token 已撤销，临时
  token/base-url 文件和临时 DSH profile 已删除。
- 页面层的新建/刷新名册路径已在 2026-11-21 的本机 DSH 页面验证。
- Session store 与 `session.*` RPC 已由 `test/session-runtime.mjs` 和
  `test/rpc-contract.mjs` 在 fake runtime 上覆盖；`rayrun_agent` adapter 由
  `test/rayrun-runtime.mjs` 用 fake tools/fetch 覆盖。第二轮跨 runner 重启的本地
  接续由 `test/session-runtime.mjs` 覆盖；Rayrun 实测同一 host 连续两轮已在
  2026-11-24 的 v0.1 live 验收中通过（见 §3.1）。三条消息排队 + 本地 DSH SIGKILL
  后的按序排空也在同次 live 验收中通过。host 挂载时会主动恢复持久化的 detached
  task（不依赖页面 RPC；需要 `rayrun_files` 工具已注册）；`test/rpc-contract.mjs`
  覆盖无页面 RPC 的恢复，另有 dev live：重启后不发任何页面/HTTP 请求，队列自动
  排空（`E1_OK`/`E2_OK`）；无 token 本地冒烟也在 6 秒内以
  `E_TOKEN_REQUIRED` 失败关闭。
- 审批协议由 `test/approvals.mjs` 和 `test/rpc-contract.mjs` 覆盖：schema、canonical
  actionHash、TTL、幂等/重放、错 bot、篡改、损坏文件、审计不含 action payload。
  ADR-019 的本地执行器由 `test/approval-executor.mjs`（7 项）覆盖 typed allowlist、
  start/stop/pause/resume、at-most-once claim、拒绝/过期不执行、未知动作、目标缺失、执行失败脱敏
  和崩溃 claim；cloud host runtime adapter 还覆盖下一次 prompt 带上最近审批结果
  （kind/target/state/execution/status，不含 payload）；`approvals.propose` 的 host-only
  门与执行失败关闭由 RPC 契约覆盖。
  云端 proposal bridge 由 `test/cloud-approval-bridge.mjs`（6 项）覆盖 CLI 写提案、
  `rayrun_files` 列表/下载、去重、非法/超限提案拒绝、待审批上限、停机不唤醒、结果
  脱敏、停机 result outbox 与恢复补传；`cloud-host-proposal` 4 项覆盖结构化 block
  解析/剥离、默认机器、非法 block 拒绝和非覆盖写。真实 cloud proposal live E2E 已
  通过；machine.start 审批和下一轮结果 context 也已 live；云端凭据动作仍未验证。
- 审批页面 E2E（2026-11-23，临时 DSH profile，无 Rayrun token）：本地创建两条真实
  proposal；页面卡片正确显示 `Start cloud computer “box”` / `Stop cloud computer
  “box”`、目标和风险；拒绝条目写本地 decision 且无 execution 记录；批准条目因无
  Rayrun 连接记录 `failed`，页面显示“已批准，但本地执行失败”，不假成功。截图在
  `/tmp/bot/approval-ui.png`（临时文件，不入库）。
- 真实 cloud proposal 闭环（2026-11-23，`rayrun-bot-scoped`，私有 `deepseek-flash`，
  依赖 main `fe965c1`）：真实云 bot 在回复末尾输出结构化 `rayrun-approval` block；
  cloud host 解析并写 proposal，本地 `approvals.sync` 导入；页面 Allow 后本地 executor
  真实执行 `rayrun.machine.stop`，机器到 Stopped；停机时结果落本地 outbox，机器 start
  后 `approvals.sync` 补传（`flushed=1`），云端 `approval-results/` 为
  approved/done（machine stop, Stopped）。测试后 runtime 删除、机器 stop，未 destroy；
  scoped token 已撤销。截图 `/tmp/bot/approval-live.png`（临时文件，不入库）。
  同轮修复：host 的 bot profile patch 模板带注释时未被识别，导致 DSH 仍用
  `workspace-write`；现在按有效行判断，已有测试覆盖。`propose.mjs` shell 路径未做
  live 验证，结构化 block 是主路径。
- 真实 denial + Continue（2026-11-23，同一 `rayrun-bot-scoped`）：真实云 bot 提案
  machine.stop；页面 Deny，机器保持 Running，无 exec claim；云端 result 为
  denied/not_executed。随后点击真实卡片的 Continue bot，触发下一轮；bot 从
  Recent approval outcomes 回答 denied / 未停止 / 仍 Running，未调用工具。测试后
  runtime 删除、机器 stop，未 destroy；scoped token 已撤销。截图
  `/tmp/bot/approval-denial-continue.png`（临时文件，不入库）。
- pause/resume live（2026-11-23，同一 `rayrun-bot-scoped`）：bot 提案 pause → Allow
  → 机器 Paused；结果落本地 outbox，手动 resume 后 sync 补传（flushed=1）→ 再提案
  resume → Allow → done/Running；云端两条结果均 approved/done。测试后 runtime 删除、
  机器 stop，未 destroy；scoped token 已撤销。截图
  `/tmp/bot/approval-pause-resume.png`（临时文件，不入库）。
- 本地 routines（2026-11-23）：`lib/routines.js` 持久化每 bot 的 `routines.json`，
  `lib/routine-scheduler.js` 负责到期入队；`routines.list/create/update/remove` 已接
  RPC，客户端详情面板可创建、启停和删除真实 routine。`test/routines.mjs`（16 项）
  覆盖 schema/上限、未知字段、间隔与启停重排、due 选择、missed interval 不 backfill、
  busy/runtime 不可用时保留 due、claim 后入队失败不重放、损坏文件失败关闭、单 bot 错误不阻塞其他
  bot、scheduler 入队后成为普通持久 session turn、`origin: routine` 进入 session
  和 cloud task 并被 proposal parser 映射为 `background`、timer unref。本地 DSH +
  Firefox 页面 smoke（2026-11-23，无 Rayrun token）已通过真实详情面板创建、暂停、
  删除一条 routine，并确认 `routines.json`；当时未等待一次本地 scheduler 自动触发
  （触发路径由 fake runtime 集成测试覆盖；真实触发已于 2026-11-29 补验，见本文
  2026-11-29 的 routine 触发记录）。cron 和事件触发未实现。
- 云端 routines 实现与 fake 覆盖（2026-11-23）：`cloud-host/lib/routines.mjs`
  校验镜像定义，`enqueueDueRoutines` 先写 `routines-state.json` claim 再写
  inbox task；任务带 `origin: routine` 和 `routineId`；执行前用镜像的 `bot.json`
  组合完整 prompt（`lib/prompt.mjs`；DSH session 已带对话，不重放 transcript），
  不是只把 routine 文本交给 DSH；完成后写 `routine-results/`（保留上限 200）。
  本地 `cloud-routine-bridge` 只在机器 Running 时上传 `routines.json` +
  `bot.json`、下载/校验结果，结果写本地 `routine-results/`（保留上限 400）；
  同一 bot 的 sync 按调用顺序串行执行，防止较慢的旧上传覆盖较新的定义；机器
  停止期间的强一致同步仍不在范围内。失败任务写 `state: failed` + `error`，本地
  history 作为 `E_ROUTINE_FAILED` system error 显示。`session.history` 按时间合并
  本地 transcript 和 routine 结果，不改 `session.json`。
  `test/cloud-host-routines.mjs`（8 项）、
  `test/cloud-routine-bridge.mjs`（7 项）、`test/cloud-routine-e2e.mjs`（1 项）和
  `test/routine-results.mjs`（6 项）覆盖调度、claim、busy、损坏文件、结果校验/
  去重、停机不唤醒、fake 端到端和 history 合并。2026-11-24 在生产 API 尝试
  live 验证时，机器可启动但 `runtime.list` 返回 404
  `E_RUNTIMES_UNAVAILABLE`（当时 R-G008 尚未部署），因此在创建 bot/routine 前
  中止；机器已 stop，本次未创建 runtime，临时 DSH profile（含 vault token）已删除；
  保留的本地 token 文件未打印、未改动。R-G008 后于 2026-11-24 部署到
  `5c2ff48`/build 493，生产 live 仍待执行。
- 云端 routine dev live E2E（2026-11-24，Rayrun dev daemon
  `http://192.168.3.75:8080/v1`，本机 DSH `0.2.2-rc.5`，依赖 `1.2.0`，
  Bots `0.1.0-alpha.0`，机器 `rayrun-bot-scoped` / `dsh-bot-devcheck@1`，
  credential `deepseek-flash`，scoped token）：先启动机器并完成一轮 `BOOT_OK`，
  确认 `bot-host`（pid 636）running；创建 1 分钟 routine 并镜像
  `routines.json` + `bot.json`。在 due 前（23:51:26Z）停止本地 DSH；云 host 于
  23:52:20.428Z `routine-enqueued`、23:52:22.353Z `task-done`，`routine-results`
  中 reply=`CLOUD_ROUTINE_OK`，`routines-state.json` 的 lastRunAt/nextAt 前进。
  重启本地 DSH 后 `routines.sync` 导入（页面初始已导入，sync duplicate=1），
  `session.history` 为 boot user/bot + routine user/bot，页面显示
  `CLOUD_ROUTINE_OK`。截图 `/tmp/bot/cloud-routine-live.png`（临时文件，不入库）。
  测试后删除 runtime（runtimes=[]）、机器 stop（Stopped，未 destroy）；scoped
  token 已撤销，临时 token/base-url 文件和临时 DSH profile 已删除。机器停止期间
  编辑定义的上传竞态未消除，属于已知限制。
- Detached runtime 由 `test/rayrun-detached-runtime.mjs`（5 项）和
  `test/session-runtime.mjs`（跨 runner 恢复、队列排空）覆盖；依赖 1.1.0
  （main `720f30a`，未发布 npm）的 `dsh.start/status/result` 页面路径
  已在本机验证：Bots 页发送
  后 task id 落入 `session.json`，关闭页面并 kill 本地 DSH，等待后重启同一
  `DSH_HOME`，新 host 恢复 poll、收取 `reply.md`（`DETACHED_OK`），session 回到
  `idle`，刷新后回复仍在。冷启动 dev live（2026-11-24）：`rayrun-bot-coldstart`
  Stopped → 首轮 `dsh.start` → `COLD_OK`，约 13 秒；用户授权后于 10:17:17Z
  destroy（HTTP 204）。依赖侧曾在 hosted 报
  `worker_files_unavailable`，后确认是其 live 测试脚本的 fetch mock 误拦截
  `.../node_modules/dsh-rayrun-computer/...` file PUT，请求未到 nginx；修正已合入
  依赖 main `956d595`（CI Node 22/24 全绿），该码已移除。npm `1.2.1` 已于
  2026-11-24 发布（latest，`gitHead=3604e33`，含 mock 修复）；`1.2.0` 的 npm
  tarball 来自较旧的 `fe965c1`，不要再用。生产 E2E 用的是 checkout `956d595`。
  收窄
  mock 后 hosted `rayrun-bot-test` 冷启动 8.8 秒成功（`REAL_FIX_OK`）。adapter
  和平台正常，不需要 cold-start retry。生产 daemon `92a77d0` 早于 R-G008，
  `/runtimes`、`/host` 404 是独立的未部署差异。三台 hosted 测试机当次保留为
  Stopped；2026-11-27 清理后仅 `rayrun-bot-prod-e2e` 保留（Stopped、未 destroy），
  其余已终止/清理。
- A8 续接已在 2026-11-22 用本机 DSH 页面 + 已有 `rayrun-bot-test` 验证：第一轮
  `TURN1_OK` 后把机器 stop 到 Stopped，关闭页面并 kill 本地 DSH；重启同一
  `DSH_HOME` 后发第二轮，依赖自动唤醒机器，bot 从持久化 transcript 回答 `ALPHA`；
  transcript 为 user,bot,user,bot，session `idle`，刷新后两轮仍在；未新建机器，
  测试后机器回到 Stopped。
- v0.1 失败/续接/恢复 live（2026-11-24，Rayrun dev daemon，本机 DSH
  `0.2.2-rc.5`，依赖 `1.2.0`，机器 `rayrun-bot-scoped`，scoped token）：
  - 无 token 发送：session `failed`，`E_TOKEN_REQUIRED`，无 bot 回复；保存 token 后
    下一轮恢复 `RECOVERED_OK`。同轮修复 `cloud-host-runtime.ensureMachine` 先检查
    `connection.configured`，不再把缺 token 误报为 `E_MACHINE_STOPPED`；fake 测试
    15/15（含文件工具 token 错误映射）。
  - 同一 host 连续两轮：`bot-host` pid 635、DSH session
    `session-5aa1302e-…` 不变，`TURN1_OK` → `ALPHA`。
  - 删除 `bot-host` 并重启本地 DSH：新 host pid 704，DSH session 仍为
    `session-5aa1302e-…`，`RECOVERY_TURN` → `ALPHA`；本地 history 共 10 条
    （含前面的无 token 错误）。
  - 本地 DSH **不重启**、只删除机器上的 `bot-host`：下一轮 adapter 自动重建 host
    （pid 636 → 668），DSH session `session-ea68cea7-…` 不变，`TURN1_OK` → `BETA`。
  - 三条消息快速入队（第一条 detached 运行、pending 2）后 SIGKILL 本地 DSH；
    本地停机期间云 host 完成 Q1（outbox `Q1_OK`，云端 DSH session
    `session-fb87719f-…`）。重启同一 `DSH_HOME` 后由首次页面 RPC 触发恢复，
    按序排空队列：本地 session id `f4cee1c7-…` 不变、`bot-host` pid 635 不变、
    云端 DSH session 不变，最终 `idle`、pending 0、history 6 条，bot 回复依次
    `Q1_OK`/`Q2_OK`/`Q3_OK`，无重复、无丢失。同轮修复：host 挂载时主动恢复
    detached task，不再依赖页面 RPC；本地 DSH 启动后未打开页面的无 token 冒烟
    确认 6 秒内 session 以 `E_TOKEN_REQUIRED` 失败关闭。
  - Host 挂载即恢复 live（scoped token `7b8fb8bd…`）：直连 host RPC 连发两条
    消息，第一条 detached 运行、pending 1 后 SIGKILL 本地 DSH；停机期间云 host
    完成 Q1（`E1_OK`，云端 DSH session `session-e716fe55-…`）。重启同一
    `DSH_HOME` 后不打开页面、不发任何 HTTP RPC，只轮询本地文件：session 自动
    排空到 `idle`，transcript 4 条（`E1_OK`/`E2_OK`），`bot-host` pid 636 与
    云端 DSH session 均不变。
  - 截图 `/tmp/bot/cloud-v01-no-token.png`、`cloud-v01-continuity.png`、
    `cloud-v01-recovery.png`、`cloud-v01-heal.png`、`cloud-v01-queue.png`
    （临时文件，不入库）。测试后
    runtime 删除、runtimes=[]、机器 Stopped；`rayrun-bot-scoped` 后于 2026-11-24
    按用户明确授权 destroy。scoped token 已撤销，临时 token/base-url 文件和临时
    DSH profile 已删除。
- R-G008 平台验收已在 2026-11-22 的 dev daemon 上完成：runtimes 正测、`keep_alive`
  （60s idle 机等 150s 仍 Running，删除 runtime 后约 240s 自动 Stopped）、daemon
  重启（runtime pid 不变）、旧镜像 `ci@1` 409 `guestd_outdated` 均通过。生产
  2026-11-24 部署到 `5c2ff48`（build 493，tag `prod-20261124-2`），包含
  `rayrun-bot-gaps`，`/v1/runtimes` 未认证返回 401（已注册）。hosted production
  尝试在 `rayrun-bot-test` 上 `runtime.put` 返回 409 `guestd_outdated`，session
  以 `E_GUESTD_OUTDATED` 失败关闭；机器已 stop、无 runtime。生产镜像
  `ubuntu@1`/`builder@1` 仍 guestd 0.5.0，rootfs 2026-10-26，换新 sandbox 也仍是
  0.5.0；需先刷新生产镜像（含 builder@1）到 0.6.0。2026-11-24 已发布 `dsh-bot@1`
  （guestd 0.6.0，Node 24.22.0，DSH 0.2.0-rc.2，manifest
  `credential_slots=["DEEPSEEK_API_KEY"]`）；测试 sandbox 的 `runtime.put bot-host`
  返回 200 applied/restarted，state running、heartbeat 更新，测试后 stop、未 destroy。
  `rayrun-bot-test` 仍是旧镜像、Stopped。2026-11-24 hosted 用户租户 cloudHost
  聊天 E2E 通过：`rayrun-bot-prod-e2e`（`dsh-bot@1`）从 Stopped 启动，
  bot-host runtime running pid 636，bot 回复 `PROD_OK`，约 12 秒；runtime 删除、
  机器 Stopped、未 destroy。生产 routine E2E 已通过：本地 DSH 停机期间云 host
  于 14:48:16Z 产出 `CLOUD_ROUTINE_PROD_OK`；重启后 `routines.sync` imported=1，
  history 合并 routine user/bot。cloud host 资产
  （`cloud-host/`，随包发布）也在 dev 环境通过
  queue/transcript/heartbeat、sandbox stop/start autostart、SIGKILL 重启。DSH agent
  已接入：镜像内 DSH 0.2.0-rc.2 直接 headless 第一轮 `RUN1_OK`，同 session id 第二轮
  回答 `ALPHA`；host 两轮 `HOST1_OK` → `BETA`，session id 持久化。`dsh.start`
  在 devcheck 镜像上的空 `reply.md` 是镜像 oneshot manifest 为 `/bin/sh -c` 导致
  （R-G014），不是依赖 bug。
- Issue #4 镜像 oneshot（2026-11-26）：detached adapter 在 `dsh.start` 前检查
  `machine.agent`，已知 `dsh-bot@1` / `dsh-bot-devcheck@1` 直接返回
  `E_IMAGE_UNSUPPORTED`，不创建 task；其他镜像继续，结束后缺 `reply.md` 返回
  `E_WORKER_NO_REPLY`，不收集旧回复。session poll 对这两个码不重试。Setup 对已有
  这类镜像显示警告，创建机器时若依赖默认是已知 oneshot 则改用
  `deepseek-harness@1`。`rayrun-detached-runtime` 7/7；全量测试 28/28。另用
  fake Rayrun API 的 `agent: dsh-bot@1` 机器做 host 级验证：第一次轮询即
  `failed`/`E_IMAGE_UNSUPPORTED`，没有发出 `dsh.start` 或 sandbox 动作。未在用户
  Windows 环境复现，按同一 `machine.agent`/`reply.md` 路径修复。
- Issue #4 复验（2026-11-26）：上一版只在 `machine.agent` 命中已知 oneshot 时
  拦截，空的 `agent` 仍会 `dsh.start`，本机 `session.json` 也不记镜像，所以
  `rayrun-bot-a3-20261125` 上的复验仍创建了 task 并以 `E_WORKER_NO_REPLY` 失败。
  现在 overview 没有镜像时再读 `machine.get`；两边都读不到、且 session 没有这台
  电脑已记录的镜像时，返回 `E_IMAGE_UNSUPPORTED` 且不创建 task。已知镜像（包括
  预检拒绝的 oneshot）写入 session 的 `image` 和 `computer`，下一轮空白读取会
  用它拒绝同一台电脑上的 oneshot。未知但读得到的镜像仍然放行。不自动更换已有
  机器的镜像。详情和 Setup 会显示镜像名，读不到时显示警告。未在用户 Windows
  环境复验。
- Issue #6 缺失凭据（2026-11-26，只读线上证据）：`rayrun-bot-a3-20261125`
  `status=Running`、`agent_state=exited/failure`、`credentials=[]`；worker DSH
  session 记录 `MISSING_CREDENTIAL`（provider `deepseek-official`）。这不是沙盒
  休眠，`dsh.start` 已调用 `ray.wake`。`E_WORKER_NO_REPLY` 文案改为检查 worker
  session 并提示添加 DeepSeek 凭据/重建电脑；Setup 明确新机器需要凭据。不自动
  唤醒或创建任务；真实凭据补齐仍需用户操作或重建机器。
- 电脑更新（2026-11-26，代码/fake/UI）：`computer.update` 需要显式确认，固定使用
  `deepseek-harness@1`；credential 优先沿用当前电脑已绑定的名称，否则选择账号里名称
  匹配 DeepSeek/model 的凭据，找不到就失败关闭。fake 编排覆盖创建/重命名/打包/下载/
  上传/解包、缺确认/缺镜像/缺凭据失败关闭，以及解包/创建失败时恢复旧名称并停止
  新机。Settings 页面显示共用电脑、当前镜像、固定镜像/自动凭据和计费文案，不提供
  镜像或凭据选项；一键更新确认区用注入的 fake overview 在
  headless Firefox smoke，确认区固定 `deepseek-harness@1`、没有 select，截图
  `/tmp/bot/oneclick-confirm.png`（临时文件）；本机 Rayrun API 不可达，真实 overview
  未复验，也未执行更新。**2026-11-27 起成功迁移后销毁旧机**：`computer-update.mjs`
  8/8 覆盖 destroy、destroy 失败保留新机并停止旧机、解包/创建失败不 destroy；UI
  文案改为更新成功后旧电脑及其 workspace 销毁，并提供 `computerUpdatedKept` 报告
  destroy 失败。真实 Rayrun 的 destroy 路径未单独复验。真实 Rayrun 基础迁移通过：
  `bot-update-smoke-20261126` 的文件与 `/workspace/.dsh` 复制到同名新机，新机带
  `dsh-model-sinnet`；旧机改名为 `...-pre-update-mwxk96k8`，两机均 Stopped、未
  destroy。自动凭据选择只有 fake 证据；大 workspace、登录数据实际内容和 egress
  复制仍未验收。
- 电脑更新镜像固定（2026-11-26）：选择 `dsh-bot@1` 时新机没有 `/workspace/.dsh`，
  tar 解包失败并留下 stopped `...-failed-update-*`。现在 Settings 不再提供镜像
  选项，host 固定使用 `deepseek-harness@1`，旧客户端传来的镜像/凭据字段被忽略；
  上传前在新机 `mkdir -p /workspace/.dsh`，上传后 `test -s` 校验。用户当前
  `rayrun-bot-a3-20261125` 已是同名 `deepseek-harness@1` 新机；旧机与失败新机均
  Stopped、未 destroy。
- 干净 npm 安装 golden path（2026-11-25，本机 DSH `0.2.2-rc.5`，官方 registry）：
  临时 `DSH_HOME` 加 web-app 后一条 `dsh plugin add dsh-rayrun-computer@1.2.1
  dsh-rayrun-bots@0.1.1-alpha.1` 完成安装，两个 bundle 都被选中；health 报
  `version=0.1.1-alpha.1`、依赖 `1.2.1` ok、runtime available。对 Stopped 的
  `rayrun-bot-prod-e2e` 发送一轮，session `running → idle`，约 10.0 秒，transcript
  为 user `GOLDEN…` + bot `GOLDEN_OK`，host runtime running pid 635；测试后 runtime
  删除、runtimes=[]、机器 Stopped、未 destroy。安装包来自 npm tarball，未手工修改。
  此前同一路径的 `0.1.1-alpha` 会因上一轮 host 留下的 stale `stopped` 状态在约
  3 秒内以 `E_RUNTIME_UNAVAILABLE` 失败；alpha.1 是该缺陷的补丁发布。
  `0.1.1-alpha` 仍留在 npm registry 上，显式 pin 该版本会命中缺陷；`alpha` tag
  已移开。未配置长期 npm token，因此没有从 CI 执行 deprecate。
- 生产多 bot 单 host（2026-11-25，同一 clean alpha.1 安装，生产
  `rayrun-bot-prod-e2e`）：机器从 Stopped 启动，两个 bot 并发发送；session 均为
  `running → idle`，回复分别为 `MULTI_A_OK` / `MULTI_B_OK`，约 14.1 秒；runtime
  列表只有一个 `bot-host`（running，pid 636），无第二个 host。测试后 bot 删除、
  runtime 删除、机器 Stopped、未 destroy。
- 干净 npm 安装的浏览器与审批（2026-11-25，同一 clean alpha.1 安装，本机 Firefox +
  geckodriver，headless）：在真实 Bots 页面通过 New bot 表单创建 `Browser Golden`，
  发送后页面与 transcript 都得到 `BROWSER_OK`，session `idle`。随后云 bot 提出
  `rayrun.machine.pause`：审批卡 pending，Deny 后卡片显示 `Denied. Nothing was
  executed.`，机器保持 Running；另一次提案点击 Allow once，卡片显示
  `Approved and executed on your local side.`，本地 executor 执行 `pause`，机器变为
  Paused、execution `done`。测试后机器 resume → Stopped、runtime 删除、bot 删除；
  截图 `/tmp/bot/browser-golden.png`、`browser-approval-pending.png`、
  `browser-approval-denied.png`、`browser-approval-allow-pending.png`、
  `browser-approval-allowed.png`（临时文件，不入库）。
- A1 沙盒干净安装（2026-11-25，Rayrun 在线 sandbox `rayrun-bot-a1-20261125`
  （`01a21329…`），镜像 `deepseek-harness@1`，2 vCPU / 4 GB）：在线 API 直连；
  通过 `PUT /v1/sandboxes/{id}/egress` 放行 `registry.npmjs.org`。沙盒内
  Node 24.22.0、DSH 0.2.0-rc.2，corepack 准备 pnpm 10.20.0。全新 `DSH_HOME` +
  全新 pnpm store/cache，一条
  `dsh plugin --profile web add dsh-rayrun-computer@1.2.1 dsh-rayrun-bots@0.1.1-alpha.1`
  安装 7.38 秒；`dsh web` 启动到 URL ready 2.56 秒；从安装开始到 Bots 与云电脑
  两页都渲染 20.04 秒。Bots 根节点 `#rayrun-bots-root`、云电脑 `.rr-root` 均出现；
  截图 `/tmp/bot/a1-sandbox-bots.png`、`a1-sandbox-cloud.png`（临时文件，不入库）。
  只安装 bots 包时 health 返回 `ready:false`、`dependency.status:"missing"`、
  `code:"E_DEP_MISSING"`、`runtime.available:false`。测试后 stop sandbox、未
  destroy；沙盒内 DSH launch-token 日志/URL/cookie 已删除。
- A2 无 token 与 vault 存储（2026-11-25，A1 沙盒 + 本机临时 profile）：沙盒无
  token 时 `connection.status` 为 `configured:false`、`account` 为
  `token_required`（HTTP 400）；本机同源 RPC `connection.save` 把在线 token 存入
  Harness vault 后 `configured:true`、`tokenSource:"credentials"`，`clearToken`
  后回到 `configured:false` 且 `account` 再返回 `token_required`。token 未打印、
  未进沙盒/仓库；临时 profile 已删除。DeepSeek key 的 credential 正向路径沿用
  2026-11-21 的 setup 验证，本次未新建 credential。
- A3 连接、用量与创建（2026-11-25，本机临时 profile + localhost 反向代理）：
  代理用 `curl --interface wlp4s0` 访问在线 API，token 只在本机 DSH vault；
  `overview` 返回 configured true、4 台机器、余额 CNY 22.35、机时 256.16（读数
  不是承诺）、默认 2 vCPU / 2048 MB / remote_desktop true；`account` 返回
  owner。同一 RPC `machine.create` 创建 `rayrun-bot-a3-20261125`（2 vCPU /
  2048 MB / remote desktop true，无 credentials），请求到 Running **4.30 秒**；
  stop 后 Stopped、未 destroy，机器保留为 Stopped。`clearToken` 后恢复 configured
  false。代理是临时 harness，未入库。
- A4 创建 bot 与对话（2026-11-25，本机临时 profile + cloudHost，固定
  `rayrun-bot-prod-e2e`，credential `dsh-model-sinnet`）：`A4 Cloud Bot` 出现在
  聊天列表；`session.send` 后 `queued → running → idle`，机器 `Stopped → Running`，
  约 16 秒回复 `A4_OK`；机器 `/workspace/.rayrun/bots/a4-cloud-bot/` 含
  `host/session-id`、inbox/processing/done/outbox、`transcript.jsonl`（含完整
  instructions 与 `A4_OK`），`rayrun_files` 证据通过。截图
  `/tmp/bot/a4-bot-chat.png`（临时文件，不入库）；未逐 token 验证流式呈现。
  测试后删除 `bot-host` runtime、移除机器测试目录、机器 stop、未 destroy；
  本地 proxy/DSH/geckodriver 停止，临时 profile 与 token/baseUrl 清除。
- 聊天热轮次时延（2026-11-25，同一 `rayrun-bot-prod-e2e` + cloudHost）：3 秒
  outbox 轮询时热轮次 7.32 秒；checkout working tree 把默认 `detachedPollMs`
  改为 1000ms（npm `0.1.1-alpha.1` 仍是 3 秒）后同一热机器下一轮 4.64 秒。
  host 侧约 1.9 秒取任务 + 2.2 秒模型 + 约 1 秒本地收取；
  首轮含 host 冷启动（约 3.8 秒）和遗留 `prod-routine` 抢先（约 3.4 秒），
  约 13.8 秒。`session-runtime.mjs` 18/18；机器上其他测试 bot 未删除，
  `latency-bot` 已删除。
- UX trust pass Phase 1（2026-11-26，本机 DSH + Firefox）：默认空名册渲染真实
  `No bots yet` + `Set up Rayrun Bot`，不显示 Nora/Eli/June；`?preview=1` 才显示
  Demo 横幅、`Demo` 徽标和逐条 `Sample` 标签，示例的审批/金额/日程已移除；`notice.cloud`、
  `user.you`、`setup.open` 生效；`setup.botBody`、`settings.pluginHint` 版本和页脚
  用户名修正。页面 smoke 通过。机器真相已在 Phase 2 修复；审批卡健壮性已在
  Phase 3 修复；死控件清理已在 Phase 4 修复。
- UX trust pass Phase 2 机器真相（2026-11-26，本机 DSH + Firefox）：session 持久化
  实际机器名（`computer`），host `bots.list` 返回 `computers[botId]`；客户端按该
  名字在云电脑 overview 中查找机器，并随选中 bot 切换。找不到对应机器时显示
  host 管理/未连接状态并禁用打开，不再猜测机器列表第一台。`session-runtime`、
  `rpc-contract`、`client-contract` 覆盖该契约；两个 bot 分别 seed
  `alpha-box`/`beta-box` 的页面 smoke 显示详情随选择从 `alpha-box` 切到
  `beta-box`，未连接时打开按钮为 disabled（截图
  `/tmp/bot/machine-truth.png`，临时文件）。A4 的详情面板错机问题
  （`dsh-ci-deploy-2` vs `rayrun-bot-prod-e2e`）已修复。
- UX trust pass Phase 3 审批卡（2026-11-26，本机 DSH + Firefox）：真实机器审批卡的
  风险行按动作给出 stop/pause/start/resume 文案，不再统一“离开你的电脑”；页面
  seed 的四种 approval 显示对应中文文案。云端 `rayrun-approval` block 解析失败时
  host 移除 block 并追加 `rayrun-approval-parse-error` 标记，客户端显示本地化
  “bot 的审批请求无法解析，未执行任何动作”；parser 6/6，页面 smoke 未出现 raw
  marker 或英文 fallback。真实卡决定并完成本地执行后才显示 Continue bot；页面
  Deny 后只剩 Continue，状态为 denied。截图 `/tmp/bot/approval-phase3.png`、
  `/tmp/bot/approval-risk-copy.png`（临时文件）。真实模型自然语言验收：临时 profile
  启用 cloudHost（pin `rayrun-bot-prod-e2e`、credential `dsh-model-sinnet`），发送
  “Please stop the cloud computer to save machine time.”；bot 回复“requires your
  approval”，`approvals.sync` imported=1，pending proposal 为
  `rayrun.machine.stop` on `rayrun-bot-prod-e2e`。Deny 后 state=denied、
  execution=not_executed，机器仍 Running；本地 bot 与机器测试目录已删除。
- UX trust pass Phase 4 死控件与状态（2026-11-26，本机 DSH + Firefox）：真实 bot
  详情当时只显示已接通的 Activity 区块，隐藏尚未接通的 Recent 与 Library 标签
  （Library 于 2026-12-02、Recent 于 2026-12-13 接通）；删除 `Take over`，Open
  是唯一桌面入口。错误行改为先给人话、再以小字显示原始 code；`E_MACHINE_STOPPED`
  不再误映射为“还没有云电脑”，客户端轮询超时使用 `E_TURN_POLL_TIMEOUT` 并说明
  云端回合可能仍在运行。设置当时隐藏未持久化的 idle stop 与通知开关（桌面通知于
  2026-12-13 以 opt-in 形式加入），用量行不再声称 idle stop 生效。电脑卡片在
  Running 且有 `pricing` 时显示当前费率与累计机时；Rayrun API 不提供 running
  since，因此未显示该字段。后台审批过期且机器仍在 Running 时，卡片提示并给出带
  确认的 Stop。当时页面 smoke：真实详情无“接管”/“资料库”/“最近”，错误行文案在
  code 前，设置导航只剩账号/用量/外观；截图 `/tmp/bot/phase4-cleanup.png`（临时
  文件）。第二个隔离
  profile 用本地 fake Rayrun API 返回 Running machine（`pricing`/`usage`）和过期
  background approval：详情显示“正在运行 · ¥0.08/小时 · 累计 12.3 机时”，过期卡
  提示机器可能仍在运行并给出带确认的 Stop；未确认执行。截图
  `/tmp/bot/phase4-running.png`（临时文件）。
- UX trust pass Phase 5 golden path（2026-11-26，本机 DSH + Firefox，临时 profile +
  cloudHost pin `rayrun-bot-prod-e2e`）：干净名册显示空态 → `Set up Rayrun Bot` →
  dependency 步骤 → Rayrun 步骤（connection 已由 RPC 预配置，页面点 Skip，未在页面
  粘贴 token）→ 云电脑步骤 → 第一个 bot `Golden Path Bot` → 自然语言
  “Please stop the cloud computer to save machine time.” → bot 回复等待审批 →
  pending `rayrun.machine.stop` 卡 → Deny → `denied` + Continue bot；机器保持
  Running，本地 bot 与机器 `.rayrun/bots/golden-path-bot/` 已删除。截图
  `/tmp/bot/phase5-golden.png`（临时文件）。同时修 Setup 默认机器选择：`pickMachine`
  现在优先 Running（有 `desktop_url` 再优先），避免默认选中 Stopped 的 A3 机器；
  `client-contract` 覆盖。与完整手工 golden path 的差异：token 步骤用 RPC 预配置，
  未在页面输入；首次回复/审批卡/Deny/Continue 均通过页面验证。
- 更新提示（2026-11-26）：Settings → 更新 调用 host `update.check`，固定官方 npm
  registry 的 dist-tags，返回当前/最新版本与可复制命令；不下载、不安装、不改
  profile、不发送 token。`update-check.mjs` 6/6（alpha/latest 通道、semver 预发布
  排序、缺失 tag、HTTP/JSON/超大响应失败关闭、命令生成）；`rpc-contract` 33/33
  覆盖同源门与无 Authorization；全量 28/28。真实 npm 查询当前 `alpha` 为
  `0.1.1-alpha.1`，显示已是最新；页面 smoke 用 mock 响应验证“有新版本 +
  显示命令”状态，截图 `/tmp/bot/update-check.png`（临时文件）。自动安装、插件市场
  索引和云端 host runtime 自动刷新仍未做。
- 本地 cloud host transport adapter（2026-11-23，`lib/cloud-host-runtime.js`，预览）：
  通过 `runtime.*` 确保机器/runtime，`rayrun_files` 上传 inbox/读取 outbox，映射到
  `session.*`；fake 测试 15/15（机器 start/resume、runtime 复用、projection、并发 bot 共享 setup、无 token/无机器/无文件工具失败
  关闭、文件工具 token 错误映射）。多 bot host 单进程/全局串行队列/每 bot session 的 fake 测试 7/7；此前页面
  E2E 用 per-bot runtime（`bot-host-cloud-host`）通过 `HOST_E2E_OK`；多 bot 单 host
  的 dev live 页面 E2E 已于 2026-11-23 通过：受 scoped token（仅见私有
  `deepseek-flash`，`/tokens` 403）显式创建的 `rayrun-bot-scoped` 上，两个 bot 共用
  唯一 `bot-host`（pid 636），分别回复 `MULTI_A_OK`/`MULTI_B_OK`，host state 中
  session id 不同、queueDepth 0。host
  资产已随包发布；projection 页面 E2E 已通过（2026-11-23）。
- 依赖 1.2.x 的 `runtime.*` host RPC 已合入 main（`fe965c1`，CI
  45041519563 在 Node 22/24 全绿；`1.2.1` 已发布 npm，latest）：`runtime.put/list/get/start/stop/restart/delete`，sandbox 必须已存在，
  credentials 只传绑定名；依赖侧 fake-fetch 测试 12/12。Bots 侧 `lib/runtime-rpc.js`
  client 5/5，错误码映射已接；2026-11-22 在临时 DSH profile 里用 scoped dev token
  做了 live 联调：`rayrun-bot` 启动后 `put → running`、`get/list`、`delete → null`，
  测试后机器 stop。已接入 cloud host adapter（预览）；adapter 页面 E2E 已通过
  （2026-11-23，`HOST_E2E_OK`）。
- Bots 页面层 session 接线已在 2026-11-22 用本机 DSH web + Firefox/geckodriver
  （临时 profile，未安装云电脑依赖）验证：真实名册 bot 替换预览列表；空对话显示
  真实文案；`session.history` 返回 `session: null`；发送后显示用户消息与
  `E_RUNTIME_UNAVAILABLE` 错误行，composer 恢复可用，失败前不写 session。
- Bots 页面层真实一轮已在 2026-11-22 用本机 DSH web + 已有 Rayrun 机器
  `rayrun-bot-test` 验证（独立临时 DSH_HOME，token 只经共享 Harness vault，未新建
  机器）：bot 回复 `SMOKE_OK`；session 为 `idle`，transcript 有 user+bot；刷新后回复
  仍在。机时读数增加约 0.0036 小时（读数不是承诺）；审批未参与。
- 桌面弹窗兜底（2026-11-26，本机临时 DSH_HOME + DSH web + Firefox/geckodriver，
  fake Rayrun RPC）：seed 的 bot 绑定 `fake-machine`，用 `window.open` 返回 null
  模拟弹窗被拦截；点击 Open 后流程继续 `overview` → `machine.desktopRepair` →
  `machine.password`，密码提示条显示 `弹窗被拦截了。用下面的链接打开桌面。`、
  `打开桌面` 链接（`https://desktop.example/popup-smoke`，`target=_blank`、
  `rel=noopener noreferrer`）和密码，未调用 `machine.action`。允许弹窗时仍导航同一
  URL，提示条不显示拦截文案。contract 增加 `computer.openDesktop`、链接属性和
  http/https 校验断言。截图 `/tmp/bot/popup-blocked-fallback.png`、
  `/tmp/bot/popup-allowed.png`（临时文件，不入库）。
- 首次运行分段计时（2026-11-27，本机 DSH `0.2.2-rc.5` + Firefox/geckodriver，
  两次全新 `DSH_HOME` + 全新 Rayrun 沙箱，npm alpha.1）：插件安装 **61.1s /
  128.0s**（pnpm 自身 3.7–4s），`dsh web` ready **5.3–6.1s**，浏览器会话到 bot
  创建约 **32.9s**，首轮回复 **15.9–16.2s**（`FIRST_RUN_OK`）；分段合计约
  **1m55s–3m03s**。没有做单一连续计时，三分钟签收仍未关闭。第一次测试的既有
  `dsh-model-sinnet` 已失效（worker Authentication Fails、无 `reply.md`，session
  记录 `E_INTERNAL`）；用本地测试 key 新建 `dsh-model-firstrun-20261127` 后新沙箱
  首轮成功。测试机 `rayrun-bot`、`rayrun-bot-timing-20261127`、
  `rayrun-bot-invalid-credential-20261127` 均 Stopped、未 destroy。偏差：localhost
  代理、既有 credential、非空账号下过滤 overview 以触发 Create、WebDriver 驱动；
  详见 [`10-rayrun-verification.md`](10-rayrun-verification.md) §3.1。
- 首次运行 dev 计时（2026-11-27，Rayrun dev daemon + 本机 DSH `0.2.2-rc.5`，
  npm alpha.1 + 依赖 `1.2.1`，全新 `DSH_HOME`，既有 dev credential）：安装 **17.4s**、
  `dsh web` ready **5.8s**、浏览器导航→首轮回复 **35.8s**（首轮回复 19.4s），
  组件合计约 **59s**，回复 `FIRST_RUN_DEV_OK`。这是 dev 本地 API、既有 credential
  和非空账号（`budget-int-test` 被过滤）workaround，不是生产干净账号或单一连续
  秒表签收；三分钟门仍未关闭。dev 机器 `rayrun-bot` 已按用户确认 destroy；dev API
  token 已撤销；截图 `/tmp/bot/dev-firstrun-reply.png`（临时文件，不入库）。
- A6 批准延迟（2026-11-27，本机 DSH `0.2.2-rc.5` + Firefox/geckodriver，Bots 本地
  checkout + 依赖 `1.2.1` npm，cloudHost 启用，`rayrun-bot-a6` / `dsh-bot@1`）：
  真实 DeepSeek 回合 5.81s 后写出 `rayrun.machine.pause` proposal；回合 idle→审批卡
  **2.291s**（proposal `createdAt`→卡片 **0.464s**），pending 时机器仍 Running；
  `Allow once`→本地执行完成 **0.779s**、机器 Paused **1.030s**，副作用只在决定之后；
  `Continue bot` 点击→working **21ms**（UI 需要用户点 Continue，不自动续跑）。测试机
  Stopped、`bot-host` runtime 删除、未 destroy；截图 `/tmp/bot/a6-pending.png`、
  `/tmp/bot/a6-allowed.png`、`/tmp/bot/a6-continue.png`（临时文件，不入库）。
- 合上笔记本真实任务（2026-11-27，Rayrun dev daemon + 本机 DSH `0.2.2-rc.5`，
  Bots 本地 checkout + 依赖 `1.2.1` npm，非 cloudHost/detached）：dev 机器
  `rayrun-bot`（`deepseek-harness@1`，credential `dsh-model-acceptance-20261127`）。
  用户消息 00:12:52.452Z；detached task 00:12:56.463Z 开始；随后停止本地 DSH。
  云端 worker 在本地 DSH 停止期间写出真实文件 `/workspace/acceptance-dev-20261127.txt`
  （`REAL_TASK_OK 2026-11-27T00:13:04Z`）；重启同一 `DSH_HOME` 后 history 收到 bot
  回复 `REAL_TASK_OK`（00:13:18.185Z），页面显示结果，截图
  `/tmp/bot/dev-acceptance-reopen.png`（临时文件，不入库）。dev `dsh-bot@1` 无
  credential slot，`deepseek-harness@1` 的 `runtime.put` 返回 409
  `guestd_outdated`，故本轮是 detached runtime，不是 cloudHost 预览；生产 cloudHost
  routine 仍按 2026-11-24 证据。dev 机器测试后按用户确认 destroy；dev API token
  已撤销。
- 依赖版本基线（2026-11-27，代码/测试）：默认 cloudHost 只在依赖 1.2.2+ 启用；
  1.2.0/1.2.1 自动回退 detached（显式配置 `cloudHost` 仍可启用，但需自己给
  credentials）。`1.2.2` 发布 `machine.credentials`，`1.3.0` 增加
  `credentials.save`，`1.3.1` 为当前 latest。`dependency` 14/14、`rpc-contract`
  38/38；未用 npm 1.3.1 做 clean install / live 复验。
- cloudHost 默认（2026-11-27，代码/契约 + dev live 合盖通过）：依赖 1.2.2+ 且没有
  显式配置时选择常驻 `cloudHost`；`cloudHost:false` 保留 detached，1.1 仍走
  detached。Setup 在 cloudHost 模式创建 `dsh-bot@1`；电脑更新目标随 runtime 切换
  （cloudHost `dsh-bot@1`，detached `deepseek-harness@1`）。云 host 的 runtime spec
  未显式配置 credential 时沿用机器已绑定凭据。旧镜像的 `E_GUESTD_OUTDATED` 在聊天里
  显示“更新电脑后重试”。`rpc-contract` 38/38（默认 cloudHost、`cloudHost:false`
  detached、send 等 attach）、`cloud-host-runtime` 17/17（机器凭据沿用）、`computer-update` 9/9
  （显式镜像）、`client-contract`。live：本机 DSH + dependency checkout + 空
  `cloudHost` 配置的真实 health 返回 `runtime.name=rayrun-cloud-host`、
  `available=true`。首次 dev 失败于镜像（`deepseek-harness@1` guestd 0.5.0；
  `dsh-bot@1` 无 credential slot），Rayrun 修复 dev 镜像（guestd 0.6.0、补 slot）；
  dependency 的 `shapeSandbox` 本地修复为保留 `machine.credentials`。
  - 显式 credential 回合：消息 04:19:11.443Z，task start 04:19:18.932Z，
    04:19:20Z kill 本地 DSH；云端 04:19:21Z 写出
    `REAL_CLOUDHOST_OK` 文件，04:19:22.066Z task done；重启后 04:19:52.149Z
    history 收到 `CLOUDHOST_DEFAULT_OK`。
  - 默认无配置回合（dependency 修复后）：消息 04:21:11.067Z，task start
    04:21:18.382Z，04:21:20Z kill 本地 DSH；云端 04:21:21Z 写出
    `DEFAULT_CREDENTIAL_OK` 文件，04:21:22.054Z task done，host log
    `hasCredential:true`；重启后 04:21:51.720Z history 收到
    `CLOUDHOST_DEFAULT_OK`。
  机器已按用户明确指令于 2026-11-27T14:54:17Z destroy（`api_delete`），runtime
  删除、dev token 撤销、临时 DSH/proxy/凭证文件删除。限制：dev 环境；dependency
  修复已在 `1.2.2`（`75e285d`）发布，当前 latest `1.3.2`；dev 镜像是手工修补的，不是生产构建。生产干净账号合盖仍未
  签收。
- 发送接受语义（2026-11-27，dev live）：bot 空闲且 runtime 为 detached/cloudHost 时，
  `session.send` 等到 `runtime.start` 返回、task id 写入 `session.json` 后才返回；
  start 失败则拒绝发送，不返回假成功。运行中的 bot 后续消息仍只在本机排队，不等待。
  `session-runtime` 23/23（新增 attach 等待、start 失败拒绝）、`rpc-contract` 38/38
  （HTTP session.send 等 attach）。live：dev 机器 `rayrun-bot-cloudhost-accept-20261127`
  上 `session.send` 11.8 秒后返回 `state=running`、`taskId=task-158133aa-…`；收到响应
  后 **1ms** kill 本地 DSH；云端 14:44:36Z 写出 `IMMEDIATE_CLOSE_OK` 文件，
  14:44:38.090Z task done；重启同一 `DSH_HOME` 后 history 收到
  `CLOUDHOST_DEFAULT_OK`（本地时间 14:45:49.084Z）。机器已按用户明确指令于
  2026-11-27T14:54:17Z destroy（`api_delete`），runtime 删除、dev token 撤销、
  临时文件删除。边界：响应返回前、或消息排在运行回合后面时，仍不保证；本地 host
  未收到请求就合盖仍是物理窗口。
- UI/诊断修正（2026-11-27，契约测试，无真实失效凭据复验）：(1) shell-oneshot
  警告按 runtime 区分。client 先保留 health 里的 `runtime`，cloudHost 模式下详情和 Setup 不再把 `dsh-bot@1` /
  `dsh-bot-devcheck@1` 标成不会启动 worker，Setup 创建使用 `dsh-bot@1`；
  detached 模式保留警告和 `deepseek-harness@1` 回退。`client-contract` 覆盖
  `cloudHost` 判定与三个调用点。(2) 失效模型 credential 的诊断。detached 缺失
  `reply.md` 时用 `rayrun_exec` 读取 worker session 的 provider 错误，脱敏后附在
  `E_WORKER_NO_REPLY` 文案后；cloudHost 失败回合把脱敏错误写进 outbox，adapter
  collect 返回 worker-no-reply；客户端在错误行显示 `rb-error-detail`。测试：
  `rayrun-detached-runtime` 17/17（含 provider 错误与脱敏）、`cloud-host` 8/8
  （错误 outbox 脱敏）、`cloud-host-runtime` 17/17（错误 outbox → worker-no-reply、机器凭据沿用）、
  `client-contract`。未再用失效 credential 做端到端复验。
- 生产 v0.1 签收（2026-11-28，Rayrun 在线 `api.rayrunos.com`，账号 `sys520084`，
  本机 DSH `0.2.2-rc.5`，Node 24.15.0，bots 为 main `d353eca` 的 tarball
  `0.1.1-alpha.1`（非 npm 发布产物），依赖 npm `1.3.1`，机器
  `rayrun-bot-signoff-20261128`（`dsh-bot@1`，credential
  `dsh-model-firstrun-20261127`）：
  - 全新 `DSH_HOME` + 全新 pnpm store：一条命令安装两包 **3.12s**；`dsh web`
    ready **3.84s**；页面导航到首轮回复 **10.9s**；安装开始到首轮回复
    **29.1s**（T0 `1795821542871` → T11 `1795821572018`）。页面连接显示
    `Connected · balance ¥17.07 · 1 machines`；health 依赖 `1.3.1` ok、
    runtime `rayrun-cloud-host` available；首轮 `SIGNOFF_FIRST_RUN_OK` 约 5 秒。
  - 合盖：`session.send` 980ms 返回 `state=running`、
    `taskId=task-853619fc-…`，同一毫秒 SIGKILL 本地 DSH；云端停机期间写出
    `/workspace/cloudhost-signoff-20261128.txt`（`SIGNOFF_CLOUDHOST_OK`），
    outbox 为同一回复；重启同一 `DSH_HOME` 后 transcript 收到 bot 回复
    （23:16:36.210Z），页面显示完整历史。
  - 偏差：账号非零机器（历史 Terminated；`rayrun-bot-prod-e2e` 为 Running
    `deepseek-harness@1`，未动）；机器用 host RPC 预建；setup 采用已有机器，
    没有走页面建机。页面级 fetch patch 不能改变这一点：插件在初始化时持有原
    `fetch` 引用，覆盖 `window.fetch` 不影响其 `overview` 调用；`createComputer`
    在点击时重新读取 `overview`，只要列表里有机器（`pickMachine`）就复用并
    返回，不调用 `machine.create`。零机器账号的页面建机仍未覆盖；本机到
    生产 API 走 localhost 反向代理（`curl --interface wlp4s0`，token 不进日志）；
    页面由 WebDriver 驱动；npm `alpha.1` 是 2026-11-25 产物，不含 2026-11-26/27
    的 UX 修复与默认 cloudHost。测试机记录后于 2026-11-28 destroy（HTTP 204）；
    截图 `/tmp/bot/signoff-*.png`（临时文件，不入库）。
- 生产零机器页面建机签收（2026-11-28，同一 `sys520084` 账号）：按用户明确授权
  destroy `rayrun-bot-prod-e2e`（`01a21a48…`，HTTP 204）后账号 live machines=0；
  用本地 `0.1.1-alpha.2` tarball（本任务 bump，未发布）+ npm 依赖 `1.3.1`，全新
  `DSH_HOME` + 冷 pnpm store。
  - 安装 3.46s；`dsh web` ready 3.58s；页面导航到首轮回复 **30.8s**
    （T0 `1795823172595` → T13 `1795823203362`）。
  - Computer 步骤无既有机器，点击 `Create cloud computer` 真实调用
    `machine.create`：4.55s 后页面显示 `Created · rayrun-bot`，机器 `rayrun-bot`
    （`dsh-bot@1`，Running，credential `dsh-model-firstrun-20261127`）。
  - first bot `Signoff Zero`，首轮 `SIGNOFF_ZERO_OK` 约 9.6s。
  - 合盖：`session.send` 921ms 返回 attach（`task-6776b27e-…`）后 SIGKILL 本地
    DSH；云端 outbox 于 23:47:06.564Z 写入 `SIGNOFF_ZERO_CLOUDHOST_OK`（本地停机
    期间），重启同一 `DSH_HOME` 后 transcript 于 23:49:20.200Z 收取，session
    idle。bot instructions 为 “Do not use tools”，本轮没有写文件副作用；证据是
    云端 outbox 与本地收取。
  - 偏差：localhost 反向代理、WebDriver、alpha.2 为本地 tarball（未发布 npm）。
    测试机 `rayrun-bot`（`01a21f67…`）记录后 destroy（HTTP 204）；账号回到
    live machines=0。截图 `/tmp/bot/signoff-zero-created.png`、
    `signoff-zero-first-run.png`、`signoff-zero-cloudhost-reopen.png`。
- 生产 npm 产物签收（2026-11-28，同一 `sys520084` 零机器账号，`0.1.1-alpha.2`
  由 `publish.yml` 发布到 npm `alpha` tag，run `46085724676`；`latest` 仍为
  `0.1.0-alpha.0`）：全新 `DSH_HOME` + 冷 pnpm store，一条命令从官方 registry
  安装 `dsh-rayrun-computer@1.3.1` + `dsh-rayrun-bots@0.1.1-alpha.2`。
  - 安装 5.10s；`dsh web` ready 3.59s；页面导航到首轮回复 **34.8s**
    （T0 `1795824327927` → T13 `1795824362688`）。
  - Computer 步骤零机器，`Create cloud computer` 真实 `machine.create` 4.56s →
    `Created · rayrun-bot`（`dsh-bot@1`）；first bot `Signoff Npm`，首轮
    `SIGNOFF_NPM_OK` 约 9.6s。
  - 合盖：`session.send` 943ms 返回 attach（`task-ef1eab99-…`）后 SIGKILL 本地
    DSH；云端在停机期间写出 `/workspace/cloudhost-npm-20261128.txt`
    （`SIGNOFF_NPM_CLOUDHOST_OK`），重启同一 `DSH_HOME` 后 transcript 于
    00:06:28.484Z 收取，session idle。
  - 偏差仅 localhost 反向代理与 WebDriver。测试机 `rayrun-bot`（`01a21f78…`）
    记录后 destroy（HTTP 204）；账号 live machines=0。截图
    `/tmp/bot/signoff-npm-created.png`、`signoff-npm-first-run.png`、
    `signoff-npm-cloudhost-reopen.png`。
- 每账户 primary bot（2026-11-28，代码/测试 + 页面 smoke）：新增
  `lib/superagent.js` 与 `$DSH_HOME/state/rayrun-bot/superagent.json`；启动和
  `bots.list` 前幂等 ensure，默认 id `superagent`、冲突加后缀；记录指向已删除
  bot 时重建，`bot.json` 损坏时失败关闭；`bots.delete` 返回
  `E_PRIMARY_BOT_PROTECTED`（409）。客户端把 primary 置顶/默认选中并显示
  `Primary` 徽标；Setup 编辑 primary（`bots.update`），不创建 worker。
  `test/superagent.mjs` 9/9；`rpc-contract` 42/42；`client-contract`、
  `locale-audit` 通过；临时 profile 页面 smoke：primary 置顶、删除 409、Setup
  改名后 bot.json revision 2 且没有新增 worker。截图 `/tmp/bot/primary-bot.png`、
  `/tmp/bot/primary-setup.png`（临时文件，不入库）。
- DSH workspace 绑定（2026-11-28，代码/测试 + 页面 smoke）：`bot.json` 新增可选
  `workspace: {id,path,title}`（schema 1；host-only，客户端只传 `workspaceId`，
  host 经 `ctx.workspaceRegistry` 解析）；`bots.list/get` 派生 `stale`（记录缺失、
  path 变化或 `missing-dir`），不持久化；运行中改绑/解绑返回
  `E_WORKSPACE_BUSY`；本地 detached runtime 在每次任务前把源目录镜像到
  `bots/<id>/workspace`（源为准，忽略 `.git/.env/secrets/node_modules/symlink`，
  保留 `.dsh`，2,000 files/32 MiB 上限，提交后供依赖 push），源目录不被写。
  `test/workspace-bind.mjs` 7/7、`test/bot-workspace.mjs` 9/9、
  `test/rayrun-detached-runtime.mjs` 18/18、`rpc-contract` 42/42、
  `client-contract`、`locale-audit` 通过；临时 profile 页面 smoke：New Bot 选择
  默认 workspace → 创建 → 详情显示 title/path → 解绑；无浏览器错误。截图
  `/tmp/bot/workspace-newbot.png`、`workspace-bound.png`、`workspace-unbound.png`
  （临时文件，不入库）。
- Superagent roster prompt（2026-11-28，代码/测试）：cloudHost `start` 对账户
  primary 构造 `delegation: {primary:true, roster:[{id,name,label,instructions}]}`，
  prompt 只给 primary 加 Teammates 与 `rayrun-delegate` 块，worker prompt 不变；
  roster 上限 8 个 worker、总 64 KiB，超限在接触机器前失败关闭；roster 读取失败时
  primary 按普通 bot 运行。cloud host `validateTask` 接受并校验该元数据（未知字段、
  缺失字段、重复 id、非法 id、超限都让 task 进入 failed），由下一条的委派链消费。
  `test/rayrun-runtime.mjs` 12/12、`test/cloud-host-runtime.mjs` 22/22、
  `test/cloud-host.mjs` 10/10；全量 `test/*.mjs` 与工具契约通过。未跑 live。
- Superagent 云端委派链（2026-11-28，代码/测试）：cloud host 解析唯一
  `rayrun-delegate` 块，写 `bots/<primary>/delegations/<id>.json`，调用 worker
  （roster instructions 构建 prompt），再用同一 primary session 生成最终总结并写入
  原 primary task outbox；第一轮中间回复不写用户 transcript，worker transcript/outbox
  独立。非法块、多块、自委派、未知目标不执行并在可见回复中说明；worker 失败、
  总结失败/为空和 600s 硬 deadline 写 fallback（含 worker 结果或错误）；记录保存
  `workerState`，崩溃后 `running/worker` 只标 failed 不重跑，`done/worker` 或
  `running/summary` 只补总结；`waiting-approval` 不重跑。worker approval 由 CLI
  wrapper 用 `extractTurnProposal` 写到 primary 的 proposals，worker 不落卡，最终
  回复追加确定性 approval 提示。`test/cloud-host-delegation.mjs` 12/12、
  `test/cloud-host-proposal.mjs` 11/11、`test/cloud-host.mjs` 10/10、全量测试通过。
- Superagent 委派链 live（2026-11-28，Rayrun hosted `sys520084`，本地
  `0.1.1-alpha.3` checkout + 依赖 1.3.1；测试机
  `rayrun-bot-delegation-20261128`（`dsh-bot@1`）记录后 destroy，账号 live
  machines=0）：通过本机临时 DSH web + 插件 RPC（无浏览器）驱动。
  - file-writer 委派：primary task 带 roster 与 Teammates/delegate prompt；
    task-start 02:38:30.503Z → delegation-start 33.737Z → worker outbox
    40.700Z → 最终总结 44.803Z；worker transcript/outbox 独立；本地 primary
    transcript 只有一条最终 bot message；`/workspace/delegation-live.txt`
    内容 `DELEGATION_LIVE_OK`。
  - 合盖：`session.send` 1116ms attach 后 kill 本地 DSH；云端
    delegation-done 02:46:34.616Z、task-done 02:46:37.658Z，重启同一
    临时 DSH_HOME 后收取最终回复 `DELEGATION_HANDOFF_OK`。
  - 崩溃恢复：delegation-start 后 kill bot-host（pid 982）；平台重启
    pid 1199（restarts=1、recovered=1），记录 state=failed、
    `E_DELEGATION_INTERRUPTED`，写 fallback 且未重跑 worker；本地收到
    “cloud host restarted while the teammate was working” fallback。
  - worker approval：proposal 写到 primary（worker 无 proposal 目录），本地
    `approvals.sync` imported=1；Deny 后 execution `not_executed`，结果写回
    primary `approval-results/`，机器仍 Running；Continue 的 prompt 带
    `rayrun.machine.pause ...: denied`。
  - 发现并修复：修复前 primary 总结轮会再次输出 approval block，产生第二张
    同动作卡片；新增 `approvalDisabled` 抑制并补齐单测。修复后干净一轮只有
    1 个 proposal；未再强制模型在总结轮复述 block 做 live 抑制验证。
  - 偏差：临时 HOME/DSH_HOME 与 localhost curl 代理；live 测试时自动刷新尚未
    落地，手动删除 `bot-host` runtime 才加载新 cloud-host 代码。证据
    `/tmp/rayrun-live-delegation/evidence.json`（临时文件，不入库）。
- Superagent delegated approval approve+execute live（2026-11-28，npm
  `0.1.1-alpha.4` + 依赖 `1.3.2`，一次性
  `rayrun-bot-superagent-approve-20261128`，测试后 destroy）：primary
  `superagent` + worker `pauser`；primary 委派 `rayrun.machine.pause`，worker
  只产出 proposal，cloud host 写到 primary（worker `proposals/` 404），本地
  `approvals.sync` imported=1；Allow once 后本地 executor `state=done`、
  `result.status=Paused`，机器实际 Paused；Continue 的 primary 回复确认
  approved/completed，未再出现新审批，`approvals.list` 仍只有 1 条、worker
  approvals=0；delegation record 只有 1 条 `waiting-approval/phase=summary`，
  未重复 worker。机器随后被 Continue 的下一轮自动启动为 Running（预期 runtime
  行为）。证据 `/tmp/superagent-approve/evidence.json`（临时文件，不入库）。
- Superagent summary-stage recovery / suppression check（2026-11-28，npm
  `0.1.1-alpha.4` + 依赖 `1.3.2`，一次性
  `rayrun-bot-superagent-summary-20261128`，测试后 destroy）：
  - 总结阶段 kill host：`task-232b3ee7…` 的 worker 完成后、summary record
    写入后 kill `bot-host` pid 638（15:10:51.485Z）；平台重启 pid 727、
    `restarts=1`、`recovered=1`；delegation record 更新为
    `done/summary`（15:10:54.632Z），本地收到正常总结，worker turn 未重复
    （writer transcript 两个 task 共 4 行，每个 task 一次 worker turn）。
  - 总结轮 approval block 抑制：两次尝试用 primary/worker 指令要求总结重复
    `rayrun-approval`，模型都按 summary prompt 省略了 block；host log 无
    `proposal-suppressed`，每次 `approvals.list` 只有 1 条 worker proposal，
    没有重复卡片。**live 强制复现未成功**；2026-11-29 新增
    `cloud-host/lib/proposal-agent.js` 与 wrapper 级确定性测试：summary 返回
    block 时记录 `proposal-suppressed`、不写 proposal、不返回 approval
    metadata（`cloud-host-proposal` 11/11）。仍不能据此宣称 live 模型验证通过。
    证据 `/tmp/superagent-summary/evidence.json`（临时文件，不入库）。
- Superagent 合盖后重新委派 + 直答/委派计时 live（2026-11-29，npm
  `0.1.1-alpha.4` + 依赖 `1.3.2`，一次性
  `rayrun-bot-superagent-redeal-20261129`，测试后 destroy）：
  - `task-509f5efd…`：`session.send` 1739ms 返回 attach 后 kill 本地 DSH；
    云端 task `23:22:40.364Z` → `23:22:47.473Z`（7109ms）完成；重开同一
    `DSH_HOME` 后收集 `Writer replied: WORKER_DONE`。
  - 重开后 `task-21cece5c…` 再次委派：attach 807ms、cloud task 6206ms、
    本地 total 9835ms；新 delegation record，最终 `Writer replied again:
    WORKER_DONE`。
  - 直答 `SIMPLE_OK`：attach 683ms、cloud task 1831ms、本地 total 4703ms；
    delegation 总数保持 2，未产生新委派。
  - 单样本成本：委派链 6.2–7.1s vs 直答 1.8s；没有 token/usage 读数，不作
    基准。证据 `/tmp/superagent-redeal/evidence.json`（临时文件，不入库）。
- Superagent 自动创建 worker live（2026-11-29，当前 checkout
  `0.1.1-alpha.4` + 依赖 `1.3.2`，一次性
  `rayrun-bot-superagent-create-20261129`，测试后 destroy）：开始时 roster 只有
  `superagent`；primary 收到“创建 API 文档 teammate”的请求后自动生成
  `api-docs-maintainer` 的名称、label 和 instructions（attach 1667ms、local
  total 11695ms），本地 collect 创建并追加 "Created teammate ..." 通知；
  下一轮 attach 597ms、local total 9625ms，primary 成功委派给新 bot 并收到
  `DOCS_READY`，新 bot 无审批卡。证据
  `/tmp/superagent-create/evidence.json`（临时文件，不入库）。
- 客户端 roster 刷新（2026-11-29，代码/契约）：修复 primary 自动创建 bot 后聊天页
  不显示新 bot；此前 `bots.list` 只在 host status 变为 loaded 时请求一次。现在初始
  加载、5s session poll 和回合完成时都通过 `rosterState` 合并新 roster；已有 bot 的
  messages/approval/session 保留，新 bot 选中后再加载历史。`client-contract` 与
  locale 检查通过；页面 E2E 通过（headless Firefox，页面保持打开，创建后 roster
  自动出现 `Release Notes Writer`；截图 `/tmp/bot/ui-create-refresh.png`，证据
  `/tmp/ui-refresh/evidence.json`）。client half 改动需重启 DSH 才生效。
- Superagent↔worker 聊天镜像（2026-11-29，代码/测试 + live）：cloud host 在 primary
  outbox 写入 `delegations`（task/reply/state/时间）；本地 collect 通过
  `importDelegation` 把 task 作为 `from: superagent` 的 user 消息、worker reply
  作为 bot 消息追加到 worker session，按 delegation id 去重；worker 本地忙或已有
  同 id 时跳过，不启动本地 turn。页面用 headless Firefox 验证：打开 Writer 后可见
  “Superagent” 标记 + delegation task + `WORKER_DONE`；截图
  `/tmp/bot/worker-superagent-chat.png`，证据 `/tmp/delegation-ui/evidence.json`。
  测试机 destroy，用户 `rayrun-bot` 未动。
- Worker 管理与 8 人上限（2026-11-29，代码/测试 + local page smoke）：
  - `bots.create` 统一限制 8 个 worker（不含 primary）；第 9 个返回 409
    `E_BOT_LIMIT`。已有 >8 worker 的账户不再让 primary 整回合 `E_INTERNAL`：
    `delegationFor` 返回 `{primary:true, roster:[], overLimit:N}`，prompt 显示
    "delegation is disabled" 并让 primary 直接回答。
  - worker 详情显示 instructions，并提供 Delete bot（确认后调用 `bots.delete`；
    primary 不可删除）。删除后 selection 回退到 primary。
  - `rpc-contract` 43/43、`cloud-host-delegation` 18/18、`cloud-host-runtime`
    27/27、`rayrun-runtime` 12/12、`session` 26/26；本地 DSH 页面 smoke：8 个
    worker、第 9 个 409、删除 Temp Worker 并回退到 Superagent。截图
    `/tmp/bot/worker-management.png`、`/tmp/bot/worker-management-after.png`，
    证据 `/tmp/cap-ui/evidence.json`（临时文件，不入库）。
- 多 worker 委派路由 live（2026-11-29，本地 `0.1.1-alpha.4` checkout + 依赖
  `1.3.2`，一次性 `rayrun-bot-multiworker-20261129`，测试后 destroy）：roster 含
  `writer-a` / `writer-b`；两轮分别显式点名 Writer A / Writer B，delegation record
  的 `targetBotId` 分别为 `writer-a` / `writer-b`，worker transcript 各 2 行
  （user + bot），primary task 的 roster 同时包含两个 worker；本地两个 worker 会话
  各自收到一条 `from: superagent` 的委派消息和对应回复，未选中 worker 无记录；
  attach 1827ms / 637ms，总时长 11.9s / 9.7s。证据
  `/tmp/multiworker-live/evidence.json`（临时文件，不入库）。
- 本地 routine scheduler 真实自动触发（2026-11-29，本机 DSH `0.2.2-rc.5`，临时
  `cloudHost:false` profile，无 Rayrun token）：创建 1 分钟 routine 后，真实
  scheduler 于 15:38:50.016Z 触发（`lastRunAt` 写入，`nextAt` 推进到
  15:39:50.016Z）；transcript 写入 `origin: routine` 的用户消息；因未连接 Rayrun，
  session 以 `E_TOKEN_REQUIRED` 失败关闭，未接触任何机器。该测试验证真实触发和
  失败关闭，不验证成功回合；成功回合由 cloudHost routine E2E 覆盖。证据
  `/tmp/local-routine-live/evidence.json`（临时文件，不入库）。
- 审批来源（2026-11-30，代码/测试 + 页面 smoke）：cloud host 在 delegated worker
  proposal 中写入 host 生成的 `source: {botId,name}`；本地 approvals schema 校验
  并把 source 绑定进 action hash（没有 source 的旧请求 hash 不变）；
  `approvals.list` 返回 source，客户端卡片显示 `via Writer` 而不是
  `From this chat`。测试：`approvals` 9/9、`cloud-approval-bridge` 7/7、
  `cloud-host-proposal` 12/12、`cloud-host-delegation` 18/18、`client-contract`、
  `locale-audit`，全量 `test/*.mjs` 通过。页面 smoke（临时 profile + headless
  Firefox）：真实 primary 审批卡 chips 为 `via Writer` / `box`，页面无
  `From this chat`；截图 `/tmp/bot/approval-via-source.png`（临时文件，不入库）。
  未做 Rayrun live 复验。
- 委派进度（2026-11-30，代码/测试 + live 页面）：cloud host 在委派开始时先向
  primary outbox 写非终态 `running+progress`（`phase:worker`、`targetBotId`、
  `targetBotName`），终态结果覆盖同一文件；本地 `cloud-host-runtime` 的
  status/collect 解析并校验进度，session runner 以内存 `session.progress` 暴露，
  客户端 working 行显示 `Working with <worker>…`，没有进度时保持 `Working…`。
  测试：`cloud-host-runtime` 28/28、`session-runtime` 27/27、
  `cloud-host-delegation` 19/19、`client-contract`、`locale-audit`，全量
  `test/*.mjs` 通过。live（一次性 `rayrun-bot-progress-20261130`，`dsh-bot@1`，
  依赖 1.3.2，`slow-writer` 执行 `sleep 30`）：host `session.history` 从 queued
  起携带 progress；页面 working 行在 8s 时显示 `Working with Slow Writer…`，
  idle 后下一轮 5s 轮询移除；截图 `/tmp/bot/delegation-progress.png`、
  `/tmp/bot/delegation-progress-done.png`（临时文件，不入库）。测试机 destroy。
  限制：UI 5s 轮询，进度/完成最多滞后一个轮询周期；没有取消/排队，worker 行
  不标记 working。
- roster 加载/失败态（2026-11-30，代码/测试 + 页面 smoke）：客户端把 roster 加载
  分成 loading/loaded/error；`bots.list` 失败时保留已有 roster、显示错误与 Retry，
  不再落到 `No bots yet` + Create；host 未完成/不可用时也不渲染 New bot，中心空态
  同样显示 loading/error。`client-contract`、`locale-audit` 通过，全量
  `test/*.mjs` 通过。页面 smoke（临时 profile，损坏 `superagent.json` 使
  `bots.list` 返回 `E_SUPERAGENT_INVALID`）：列表显示 “Couldn't load your bots.”
  + Retry，New bot 按钮缺失；修复记录后点 Retry 恢复 primary Superagent；截图
  `/tmp/bot/roster-error.png`、`/tmp/bot/roster-retry.png`（临时文件，不入库）。
- 自动扩编治理（2026-11-30，代码/测试 + 页面 smoke）：自动创建的 worker 记录
  host 生成的 `createdBy`（primary id）和 `reason`（一行、≤200 字符）；cloud host
  解析 create-bot block 时要求 `reason`，拒绝保留 id/name（`superagent` 前缀、
  `system`、`admin`、`rayrun`）和 secret-like 的 instructions/reason；本地 host
  再次校验并写入 `bot.json`；worker 详情显示 `Created by <primary>` 和 reason。
  保留“用户明确要求”和“无匹配 worker”两种触发（beta 决定）。测试：
  `bot-schema` 24/24、`bot-store` 11/11、`cloud-host-delegation` 19/19、
  `session` 27/27、`rpc-contract` 44/44、`rayrun-runtime` 12/12、
  `client-contract`、`locale-audit`，全量 `test/*.mjs` 通过。页面 smoke（临时 profile，种 `docs-refresh`，
  `createdBy=superagent`）：详情显示 “CREATED BY SUPERAGENT” 和 reason；
  截图 `/tmp/bot/created-by.png`（临时文件，不入库）。
- Teammate 重命名/编辑（2026-11-30，issue #8，代码/测试 + 页面 smoke）：worker
  详情新增 **Edit teammate**，编辑 name/label/instructions 走现有 `bots.update`；
  保存后本地 roster/UI 立即更新，并触发 `routines.sync` 刷新云端镜像。本地
  `$DSH_HOME/state/rayrun-bot/bots/<id>/bot.json` 是权威定义；
  `/workspace/.rayrun/bots/<id>/bot.json` 是 routine 单向镜像，直接改云端文件
  不会回写 roster/UI，下一次 sync 会覆盖。测试：`rpc-contract` 44/44（含
  `bots.update` 改 name/label）、`bot-store` 11/11、`client-contract`、
  `locale-audit`（408 keys），全量 `test/*.mjs` 通过。页面 smoke（临时 profile，
  worker `docs-refresh`）：Edit → 改名“小溪” → 保存，列表/详情立即更新，本地
  `bot.json` name=小溪 且 createdBy/reason 保留；截图
  `/tmp/bot/rename-teammate.png`（临时文件，不入库）。
- 委派作者身份与结构化通知（2026-11-30，代码/测试 + 页面 smoke）：delegation
  summary 增加 `primaryBotId`；本地 `importDelegation` 从本地 bot store 解析
  primary 名，镜像 user 消息带 `fromName`；客户端把 `from: superagent` 渲染为
  inbound “From <primary> to <worker>” 行，不再是右对齐用户气泡。teammate
  创建/失败/不可用改成 bot message 上的结构化 `notices`（code + data），客户端
  本地化并以系统样式显示，不再拼进模型正文。测试：`session` 27/27、
  `rpc-contract` 44/44、`cloud-host-delegation` 19/19、`client-contract`、
  `locale-audit`（412 keys），全量 `test/*.mjs` 通过。页面 smoke（临时 profile，
  种子 delegation Lead→Docs + teammate-created notice）：chip 为
  “From Lead to Docs”、无 `.rb-msg.rb-user` 气泡、notice 独立显示，模型正文只有
  “I created a teammate.”；截图 `/tmp/bot/delegation-identity-notice.png`
  （临时文件，不入库）。限制：仍只镜像 task + 最终 reply；notices 只覆盖
  teammate 创建/更新；presence/其他 transcript event 未做。
- Agent 侧 teammate 更新（2026-11-30，issue #9，代码/测试 + live）：primary prompt
  增加 `rayrun-update-bot` block（`bot` + name/label/instructions 至少一项）；
  cloud host 校验目标在 roster、非 primary、保留名/secret、大小；outbox 写
  `updates`；本地 host 再次校验并 `bots.update`，保留 createdBy/reason；结构化
  notice `teammate-updated` / `teammate-update-failed`。测试：
  `cloud-host-delegation` 23/23、`cloud-host-runtime` 29/29、`session` 28/28、
  `rpc-contract` 45/45、`rayrun-runtime` 12/12、`client-contract`、
  `locale-audit`（415 keys），全量 `test/*.mjs` 通过。live（一次性
  `rayrun-bot-update-20261130`，`dsh-bot@1`，依赖 1.3.2）：primary 收到
  “Rename the Docs teammate to 小溪...” 后生成 block，8.0s 内本地 `docs`
  name=小溪、notice `teammate-updated`；下一轮 task 的 `delegation.roster` 为
  `[{"id":"docs","name":"小溪","label":"Writes docs"}]`。测试机 destroy；证据
  `/tmp/update-live/evidence.json`（临时文件，不入库）。
- cloud host 自动刷新（2026-11-28，代码/测试）：host projection 返回整个
  manifest 的 SHA-256；runtime spec 增加 `DSH_BOT_HOST_DIGEST`。`ensureHost()`
  每回合比较运行中 runtime 的脚本路径、env、credentials 和 digest；不一致时，
  若 host 在运行则先等连续两次 `queueDepth=0`（1s 轮询，最多 10 分钟），再
  `runtime.put` 并等待新进程写入不同的 `startedAt`；仍忙则失败关闭，不中途
  重启。host 已停止时直接更新。两次空闲快照降低但不能消除与其他发送方的竞态。
  `test/host-projection.mjs` 5/5、`test/cloud-host-runtime.mjs` 24/24；全量
  测试通过。
- cloud host 自动刷新 live（2026-11-28，Rayrun hosted `sys520084`，本地
  `0.1.1-alpha.3` checkout + 依赖 1.3.1；测试机 `rayrun-bot-refresh-20261128`
  （`dsh-bot@1`）记录后 destroy，账号 live machines=0）：临时 DSH web + 插件
  RPC；首轮创建 runtime pid 638 并带 `DSH_BOT_HOST_DIGEST`；直接 `runtime.put`
  写成无 digest 的 stale spec，平台 applied/restarted 为 pid 665。第二次
  `session.send` 3853ms 返回 attach，期间自动等待空闲并更新，host pid 672
  （03:11:20.765Z，带 digest）；任务 03:11:21.772Z 在新进程开始、03:11:24.470Z
  完成并回复 `REFRESH_TWO`，没有任务落在 stale pid 665 上。证据
  `/tmp/rayrun-live-refresh/evidence.json`（临时文件，不入库）。
- 发布 `0.1.1-alpha.3`（2026-11-28）：GitHub prerelease `v0.1.1-alpha.3`
  （tag `9c2565d`）触发 `publish.yml` run `46102199971`，2m12s 成功；npm
  `alpha` 指向 `0.1.1-alpha.3`，`latest` 仍为 `0.1.0-alpha.0`。干净 `HOME` 从
  官方 registry 安装 `dsh-rayrun-computer@1.3.1` +
  `dsh-rayrun-bots@0.1.1-alpha.3`；profile 合成两个 bundle，health 报
  `version=0.1.1-alpha.3`、依赖 `1.3.1` ok、`rayrun-cloud-host` available。
  用该 npm 产物在 Rayrun hosted `sys520084` 跑 primary→file-writer 委派：
  `session.send` 6192ms，delegation-start `03:22:34.354Z` → delegation-done
  `03:22:47.540Z`（task-done `03:22:51.690Z`），`/workspace/npm-alpha3.txt`
  内容 `NPM_ALPHA3_OK`，delegation record done/phase summary。测试机
  `rayrun-bot-alpha3-20261128` destroy，live machines=0。证据
  `/tmp/rayrun-alpha3-smoke/evidence.json`（临时文件，不入库）。
- 云 host 计时与并行 projection（2026-11-28，代码/测试；`0.1.1-alpha.4`）：`cloud-host-runtime` 记录 `machine-list`、`machine`、projection 每次
  read/write、`ensure-host`、`host-ready`、`prepare-host`、`inbox-upload`、
  `start-total`；设置 `DSH_BOTS_TIMING_FILE` 可把计时写到本地文件。cloud host
  记录 `turn-done` / `task-done` / `task-failed` 的 ms。host projection 的读取、
  上传和校验并行化，manifest 最后写；单文件上传失败不会写 manifest。
  同机 cached A/B（在线 alpha.3 cloud host）：8 次串行读取 3934ms → 并行 911ms，
  `start-total` 5981ms → 2784ms。固定测试机首轮上传（alpha.4）：
  projection 1879ms（7 个写并行 228–317ms，7 个校验读并行 242–412ms）、
  ensure-host 2021ms、inbox-upload 664ms、`start-total` 5368ms；热轮
  `start-total` 2717ms（machine-list 511ms、ensure-host 561ms、host-ready
  271ms、inbox-upload 1371ms）。单次 `rayrun_files` 调用仍为 0.2–1.4s，是当前
  主要开销；测试机 destroy，证据 `/tmp/rayrun-p1-upload/timing.log`（临时文件，
  不入库）。`dsh-rayrun-computer@1.3.2`（2026-11-28 发布，gitHead `69c2dec`）的 30s 机器状态缓存分两步复测：
  `rayrun_files` trust cache 后热轮 `start-total` 2007/2991ms、inbox-upload
  171/1214ms；再加 `resolveExisting` 缓存 + overview 预热后，热轮
  `start-total` **891ms**（machine-list 433ms、ensure-host 114ms、host-ready
  171ms、inbox-upload 173ms），冷轮 ensure-host 558ms、host-ready 192ms、
  inbox-upload 180ms、projection 4051ms（上传/网络波动）、`start-total`
  5657ms。同 token 的 overview TTFB：`/sandboxes` 288–400ms、`/usage`
  371–405ms、`/agents` 73–157ms、`/billing/balance` 160–167ms；machines-only
  只调 `/sandboxes`，最多省约 0.07s，因此不优先改 Bots 的 machine-list。
  证据 `/tmp/rayrun-p1-cache2/timing.log`（临时文件，不入库）；测试机 destroy。
  `test/host-projection.mjs` 6/6、`test/cloud-host-runtime.mjs` 25/25、
  `test/cloud-host.mjs` 11/11；全量测试通过。
- 60s 间隔 attach A/B（2026-11-28，npm `0.1.1-alpha.4` + 依赖 `1.3.2`，一次性
  `rayrun-bot-alpha4-ttl-20261128`，已 destroy）：冷轮 `start-total` 6273ms
  （machine-list 1272、projection 3237、ensure-host 1200、host-ready 388、
  inbox 173）；背靠背热轮 767ms（389/119/144/115）；间隔 60s 两轮 2129ms
  （machine-list 600、ensure-host 181、host-ready 1207、inbox 140）和 1997ms
  （1462/257/165/113）。两条 60s 样本与先前 891/1825ms 的 30s 内样本同处
  网络波动区间；TTL 到期对应的 `ensure-host` 仅 119→181/257ms，慢的是 bot 的
  `overview` 与单次 `host-ready` 读（0.6–1.46s / 1.21s），不是依赖缓存。结论：
  延长 30s TTL 的收益约 0.1–0.2s，不值得做；attach 主要由平台 `overview` 与
  单次文件 RTT 决定。剩余低风险项是 `status`/`collect` 合并与轮询间隔
  （约 0.3–0.7s）。建议清单与停止线见
  [`plans/performance-optimization.md`](plans/performance-optimization.md)（Paused）。
  证据 `/tmp/rayrun-alpha4-ttl/{timing.log,run.out}`
  （临时文件，不入库）；测试机已 destroy，用户 `rayrun-bot` 未动。
- 依赖 `dsh-rayrun-computer@1.3.2`（2026-11-28）：`bdee304` 文件 trust cache、
  `a559a81` runtime 机器缓存、`69c2dec` release；tag `v1.3.2`，GitHub Release
  published；CI/publish run `46134179591` 成功；npm `latest=1.3.2`，gitHead
  `69c2dec`。干净 `HOME` 安装 `dsh-rayrun-bots@0.1.1-alpha.3` +
  `dsh-rayrun-computer@1.3.2`：两个 bundle 合成，health 报 bot `0.1.1-alpha.3` /
  依赖 `1.3.2` ok，安装包包含 `MACHINE_STATUS_TTL_MS`/`pinOverview`；依赖侧测试
  `file-resolve-cache` 7/7、`machine-resolve-cache` 7/7。
- 发布 `0.1.1-alpha.4`（2026-11-28）：GitHub prerelease `v0.1.1-alpha.4`
  （tag `3d72033`）触发 `publish.yml` run `46136892767`，2m37s 成功；npm
  `alpha` 指向 `0.1.1-alpha.4`，`latest` 仍为 `0.1.0-alpha.0`。干净 `HOME` 安装
  `dsh-rayrun-bots@0.1.1-alpha.4` + `dsh-rayrun-computer@1.3.2`：两个 bundle
  合成，health 报 bot `0.1.1-alpha.4` / 依赖 `1.3.2` ok。pinned live：冷轮
  projection 1892ms、ensure-host 761ms、`start-total` 3942ms；热轮
  `start-total` 1825ms（machine-list 866ms、ensure-host 286ms、host-ready
  461ms、inbox 211ms）。测试机 `rayrun-bot-alpha4-20261128` destroy，live
  machines=0；证据 `/tmp/rayrun-alpha4-smoke/timing.log`（临时文件，不入库）。
- Superagent 总结轮 approval block 抑制 live（2026-12-02，Rayrun hosted
  `sys520084`，一次性 `rayrun-bot-suppress-20261202`（`dsh-bot@1`，
  `dsh-model-firstrun-20261127`），测试后 destroy）：临时 `HOME`/`DSH_HOME`，
  两个插件链接本地 checkout，bots 默认 cloudHost 并 pin 测试机；primary
  `superagent` + worker `pauser`。为让真实模型在总结轮复述 block，只在一次性
  测试机的 bot profile 加测试用 `@deepseek-ai/dsh-system-prompt`
  `personaSuffix`（产品代码、summary prompt 和 wrapper 未改），
  `dsh --profile bot --dump-config` 确认生效。两轮 pause 委派都得到：worker
  各写 1 条 proposal（`prop-46eb15f7…` / `prop-579ee730…`），总结轮又解析出
  1 个 block 并记录 `proposal-suppressed`（`prop-e5f8a5da…` /
  `prop-af64b672…`），proposals 目录始终只有 2 个文件（每轮 1 个），抑制的
  proposal 从未落盘；本地 `approvals.sync` 每轮 imported=1（第二轮
  duplicates=1），第一张卡 Deny 后 state=denied、not_executed，机器未被
  pause。最终回复只含确定性 `Approval needed: … Waiting for your decision.`，
  不含原始 block。测试机 destroy（HTTP 204），账号回到 1 台 `rayrun-bot`
  Running；临时 token 文件、HOME/DSH、7090 桥已清理。证据
  `/tmp/bot/suppress-live-evidence.json`（临时文件，不入库）。
- 生产 API Usage/Setup 成功态（2026-12-02，Rayrun hosted `sys520084`，本机 DSH
  `0.2.2-rc.5` + 本机 checkout）：复用保存的 base URL
  `http://127.0.0.1:7090/v1`，用绑定 `wlp4s0` 的本地生产桥
  `/tmp/rr-proxy.mjs` 转发到 `https://api.rayrunos.com`。DSH vault 中原 token
  已失效（`connection.test` 401）；用保留的 hosted token 经依赖
  `connection.save` 存入 vault（token 未打印、未进日志），之后
  `connection.test` 返回 agents=9、sandboxes=55（原始列表，含历史）。重启
  3080 的 DSH 以加载 Setup step 1 修复，用 headless Firefox + geckodriver
  （1440×900）验证：Bots 徽标 `Rayrun 已连接 · ¥9.64`；详情 Usage
  `余额 ¥9.64 · 417.5 机时`；Settings Usage
  `余额 ¥9.64 · 417.5 机时 · 1 台云电脑`；Setup 依赖步骤之后，Rayrun 步骤
  无需再进入下一步即显示 `已连接 · 余额 ¥9.56 · 1 台云电脑`；云电脑步骤显示
  `使用已有云电脑 · rayrun-bot`。生产账号当时有 1 台 `rayrun-bot`
  （`dsh-bot@1`）Running，验证期间余额从 ¥9.64 降到 ¥9.56；该次验证未创建、
  启动、停止或销毁任何机器。验证后关闭 WebDriver、停止 7090 生产桥、删除含 launch
  token 的临时日志；DSH 3080 保持运行。截图
  `/tmp/bot/prod-bots-initial.png`、`prod-settings-usage.png`、
  `prod-setup-rayrun.png`、`prod-setup-computer.png`（临时文件，不入库）。
- dev API Usage/Setup 成功态（2026-12-02，本机 dev daemon，非生产）：
  重启 dev daemon 到 `0.0.0.0:8080`（PID `2623192`，caps 正常）；用隔离的临时
  `HOME` + `DSH_HOME` 安装 alpha.6 并链接本地 checkout 验证 setup 修复。通过
  dev admin 创建只读 scoped token（`sandbox:read`、`billing:read`，未打印）。
  页面显示 `Rayrun 已连接 · ¥239.39`，Usage 为 `余额 ¥239.39 · 280.4 机时`，
  Settings Usage 为 `余额 ¥239.39 · 280.4 机时 · 1 台云电脑`；Setup 第一步显示
  `已连接` 和同一余额/机器数，第二步显示已有机器 `budget-int-test`。未启动、
  停止、创建或销毁机器；未启动 7090 生产桥。临时 token 已 DELETE（204），
  临时 DSH/HOME 已清理。发现并修复：Setup 第一步原先只在 step 2 拉 `overview`，
  已连接时仍显示「未连接」并禁用 Continue；现在 step 1/2 都会拉取连接状态。
  截图 `/tmp/bot/dev-usage-success.png`、`dev-settings-usage.png`、
  `dev-setup-computer.png`（临时文件，不入库）。生产 API 成功态见上一条。
- 发布 `0.1.1-alpha.6`（2026-12-01）：GitHub prerelease `v0.1.1-alpha.6`
  （tag `9f1195b`）触发 `publish.yml` run `46587343963`，2m51s 成功；npm
  `alpha` 指向 `0.1.1-alpha.6`，`latest` 仍为 `0.1.0-alpha.0`。干净
  `DSH_HOME` 从官方 registry 安装 `dsh-rayrun-bots@0.1.1-alpha.6` +
  `dsh-rayrun-computer@1.3.2`，安装 **2.6s**；两个 bundle 合成，health 报
  `0.1.1-alpha.6` / 依赖 `1.3.2` ok、`ready:true`。又从同一干净安装打开 Bots
  页面：Workspace/Instructions summary、Computer 置顶、textarea composer、
  Settings tabs 与「已就绪 · v0.1.1-alpha.6」均来自 npm 产物；截图
  `/tmp/bot/alpha6-ui.png`、`alpha6-settings.png`（临时文件，不入库）。alpha.6
  包含本日 UI/可访问性收口（inert、焦点归还、键盘菜单、审批 live、窄屏互斥、
  settings tabs、详情折叠、错误文案、demo/空名册/置顶标记）。2026-12-02 又在本机
  dev API 和生产 API 上验证了 Usage/Setup 成功态（见 §3.1）；生产验证未创建或
  启动云电脑；临时 DSH 与临时 `DSH_HOME` 已停止/移除。
- 发布 `0.1.1-alpha.5`（2026-11-30）：GitHub prerelease `v0.1.1-alpha.5`
  （tag `8139fff`）触发 `publish.yml` run `46455017960`，2m54s 成功；npm
  `alpha` 指向 `0.1.1-alpha.5`，`latest` 仍为 `0.1.0-alpha.0`。干净 `HOME`
  从官方 registry 安装 `dsh-rayrun-bots@0.1.1-alpha.5` +
  `dsh-rayrun-computer@1.3.2`，安装 **5.4s**；两个 bundle 合成，health 报
  `0.1.1-alpha.5` / 依赖 `1.3.2` ok、`rayrun-cloud-host` available。
  Rayrun hosted 测试机 `rayrun-bot-alpha5-20261130` 上建 primary 与 worker
  `docs`；primary 用 `rayrun-update-bot` 在 **7.7s** 内把 `docs` 更名为
  `小溪`，bot 消息带 `teammate-updated` notice，`bots.list` 返回新名；下一轮
  委派 **8.8s** 回复 `OK`。测试机 destroy（HTTP 204），证据
  `/tmp/alpha5-evidence/{result.json,result-next.json}`（临时文件，不入库）。
- Primary 首启与 setup 引导（2026-12-01，代码/测试 + 页面 smoke）：
  `bots.list` 增加 `primaryCreatedAt` / `primaryIntroSeen`；新增同源
  `bots.dismissPrimaryIntro`，把 host 生成的 `introSeenAt` 原子写入
  `superagent.json`。真实 primary 首次打开显示一次主 Bot 说明；未连接 Rayrun 或
  没有云电脑时显示 setup 横幅；已有超过 8 个 worker 时显示“委派已关闭、primary
  直接回答”。测试：`superagent` 11/11、`rpc-contract` 45/45、`client-contract`、
  `locale-audit`（427 keys），全量 `test/*.mjs` 通过。页面 smoke（临时 profile，
  无 token）：首启双横幅、`Got it` 后刷新不复现、`Open setup` 进入向导、已有
  roster 仍显示说明、>8 worker 显示委派关闭；截图
  `/tmp/bot/onboarding-{first-run,after-dismiss,persisted,setup,existing-roster,roster-full}.png`
  （临时文件，不入库）。DSH 自己的 `Get started` 弹窗仍可能盖住横幅，未在本任务修。
- 委派收尾与 4 worker 路由矩阵（2026-12-01，代码/测试 + Rayrun live）：worker
  本地忙时，primary 回复带 `delegation-mirror-busy` notice；镜像写入失败带
  `delegation-mirror-failed`；委派期间 worker 列表行和当前选中行显示 working。
  `session-runtime` 29/29、`client-contract`、`locale-audit`（427 keys），全量
  `test/*.mjs` 通过。Rayrun hosted 一次性机器 `rayrun-bot-matrix-20261201`
  （`dsh-bot@1`，依赖 1.3.2）：4 个 worker 的明确路由全部命中
  （writer-a / writer-b / researcher，8.7–13.4s）；直答问题不委派（5.7s，
  `2 + 2 = 4`）；歧义请求委派给 writer-a 并记录；未知目标 Ghost 不委派并说明
  可用 teammate（5.9s）；Slow Writer 的 `sleep 30` 期间 progress
  `targetBotId=slow-writer`，页面显示 Slow Writer “working”，39.0s 完成
  `SLOW_OK`。机器 destroy（HTTP 204）；证据
  `/tmp/matrix-live-evidence.json`、截图
  `/tmp/bot/delegation-worker-working.png`（临时文件，不入库）。
- A12 干净安装复跑（2026-12-01，Rayrun hosted `sys520084`，本机 DSH `0.2.2-rc.5`，
  全新 `DSH_HOME`，当前 main tarball `0.1.1-alpha.5` + npm 依赖 `1.3.2`）：安装
  **2.2s**；临时 profile 固定 `cloudHost.machine=rayrun-bot-a12-20261201`
  （`dsh-bot@1`，credential `dsh-model-firstrun-20261127`），建机 **4.2s**；
  首轮 `session.send` **1.9s** attach、**7.9s** 回复 `A12_FIRST_OK`；合盖（第二轮
  **0.68s** attach 后 SIGKILL 本地 DSH，重启同一 `DSH_HOME`）**13.5s** 收取
  `A12_LID_OK`；本地 propose/decide stop 执行 **0.78s**，机器 Stopped；测试机
  destroy（Terminated），已有 `rayrun-bot` 未动。偏差：host RPC + curl、
  `wlp4s0` 代理、token 经 `RAYRUN_TOKEN` env、非页面/Browser。A11 与稳定版仍未闭合。
- 身份编辑闭环（2026-12-01，客户端 + 页面 smoke）：`realBot` 保留 host 的 `avatar`；
  `Avatar` 按 letter/hue 渲染（名字兜底）。详情面板对 primary 和 worker 统一显示
  `Edit profile`，可改 name/label/instructions、头像字母与 8 个预设颜色；保存走
  `bots.update`（含 `avatar`），列表/详情立即更新并 flash。`teammate-updated` /
  `teammate-created` notice 先按 notice 数据即时更新名册，5s `bots.list` 轮询兜底。
  测试：`client-contract`、`bot-store` 11/11、`rpc-contract` 47/47、`locale-audit`
  432 keys，全量 `npm test` 37/37。页面 smoke（Firefox/geckodriver，临时 profile，
  无 Rayrun token）：创建 `Avatar Smoke`（默认 A/hue178），打开 Edit profile →
  改 Z/hue300 → Save，详情和当前头像更新为 Z，flash `Updated Avatar Smoke.`；
  截图 `/tmp/bot/phase1-avatar.png`（临时文件，不入库）。DSH 自己的 Preview Notice
  弹窗仍在，不是 Bots 的。
- 归档与错误体验（2026-12-01，host/client + 页面 smoke）：`deletedAt` 软删除由 host
  的 `bots.archive` / `bots.restore` 写入；归档 Bot 从 delegation roster 和本地/云端
  routine 调度中排除，`session.send` / `bots.update` 返回 `E_BOT_ARCHIVED`，worker
  上限不计归档。客户端列表默认隐藏、Show archived 切换、Archived chip、composer
  禁用、Restore / Delete permanently；错误行把原始 code 收进折叠 Details，
  `E_HOST_DOWN` / `E_RUNTIME_UNAVAILABLE` 提供 Retry；编辑面板提示 host 是权威。
  测试：`bot-store` 12/12、`rpc-contract` 48/48、`routines` 17/17、
  `cloud-host-routines` 9/9、`client-contract`、`locale-audit` 449 keys，全量
  `npm test` 37/37。页面 smoke（Firefox/geckodriver，临时 profile，无依赖/token）：
  `Archive Smoke` 归档 → Show archived → Restore；归档时 composer 禁用、恢复后可用；
  发送触发 `E_RUNTIME_UNAVAILABLE`，错误行显示可操作文案、Details 折叠 code、Retry
  可见；截图 `/tmp/bot/phase3-archive.png`、`phase3-error.png`（临时文件，不入库）。
- 创建体验（2026-12-01，client + 页面 smoke）：New Bot 增加 assistant / weekly /
  research 三个模板；primary 聊天顶部提供 Create teammate；创建失败回读
  `bots.list`，host 已有新 bot 时收养并提示，否则刷新 roster；同名创建在客户端先
  返回 `E_BOT_EXISTS` 并显示可操作文案。测试：`client-contract`、`locale-audit`
  463 keys，全量 `npm test` 37/37。页面 smoke（Firefox/geckodriver，临时 profile，
  无依赖/token）：primary → Create teammate → Weekly Digest 模板填充 name/job/
  instructions → 创建成功；再次同名创建显示
  `A bot with that name already exists. Open it from the list.`；截图
  `/tmp/bot/phase2-templates.png`、`phase2-duplicate.png`（临时文件，不入库）。
- primary 固定布局（2026-12-01，client + 页面 smoke）：左侧顶部当前块固定 primary，
  点击可回到 primary 对话；worker 行不再排除选中项，选中行高亮；聊天区顶部显示当前
  bot 的标题。测试：`client-contract`，全量 `npm test` 37/37。页面 smoke
  （Firefox/geckodriver，primary + Weekly Watch/Research）：点击 worker 后顶部仍为
  Superagent、worker 行高亮、聊天标题为 worker；点顶部返回 primary；截图
  `/tmp/bot/primary-pinned.png`（临时文件，不入库）。
- 右键菜单与置顶/未读（2026-12-01，host/client + 页面 smoke）：新增 host 字段
  `pinnedAt` / `unreadAt` 与 `bots.pin` / `bots.unpin` / `bots.markUnread` /
  `bots.markRead`；roster 按 primary → pinned → createdAt 排序，未读显示蓝点并在选中
  时清除。worker 行右键菜单提供置顶、未读、重命名、复制对话 ID、隐藏（归档）和删除；
  分组和新窗口暂不显示。复制优先使用 host session id（回退 bot id），clipboard 失败
  时回退 `execCommand('copy')`。测试：`bot-schema` 24/24、`bot-store` 13/13、
  `rpc-contract` 49/49、`client-contract`、`locale-audit` 479 keys，全量
  `npm test` 37/37。页面 smoke：菜单 6 项、置顶排序与 Unpin 标签、未读点与选中清除、
  重命名打开编辑、隐藏归档；截图 `/tmp/bot/context-menu.png`、`context-flags.png`、
  `context-hide.png`（临时文件，不入库）。复制路径在本机 headless Firefox 被 DSH
  Preview Notice 遮罩拦截，未完成真实手势签收；真实浏览器 + 关闭 DSH 弹窗仍待手工验证。
- UX/可访问性收口（2026-12-01，client + host）：Bots 激活时把被覆盖的 DSH
  sidebar/rightbar/bottom 列设为 `inert` + `aria-hidden`，DSH 浮层保留可聚焦；关闭
  新建/设置/搜索后焦点回到触发控件；右键菜单支持 Shift+F10/ContextMenu 打开、方向键
  移动和 Escape 归还焦点；新审批经 polite live region 播报。Composer 改为自增高
  textarea（Enter 发送、Shift+Enter 换行），附件按钮移除；Settings 导航改为真正的
  tablist/tabpanel（方向键切换）；窄屏下列表与详情互斥，详情开关带 `aria-label`
  和 chevron；Usage/Setup 的内部网络错误先显示可执行文案，原始信息收进 Details；
  `?preview=1` 的 Usage 始终使用样本；真实 host health 的 `ready` 由依赖状态和
  runtime 可用性计算，不再恒为 false；setup 进度条改用 `rb-step-current`，修复与
  `.rb-current` 的样式冲突。测试：`rpc-contract` 49/49、`client-contract`、
  `locale-audit` 484 keys，全量 `npm test` 37/37。页面 smoke 用临时 `dsh web`
  （同一 profile，3090）在 1440/880 验证 inert tab 顺序、焦点归还、菜单键盘路径、
  审批 live、demo 样本与「演示」标记、settings tabs、stepper 等宽；临时实例已停止，
  `/tmp/bot/ui-review/` 截图不入库。重启真实 3080 profile 后已用页面确认 host
  `ready` 与 Settings tabs；2026-12-02 在本机 dev API 和生产 API 完成
  Usage/Setup 成功态（见上）。保存的 base URL `http://127.0.0.1:7090/v1` 是
  生产桥，启动后会转发到生产；生产验证没有创建或启动云电脑，验证后桥已停止。
  后续 P2：
  真实空名册文案改为 `Create bot` / `finish setup`，置顶行加小 pin 图标；低余额
  阈值显示 ¥ 单位并明确“仅本次会话”，不引入 localStorage（client 契约仍禁止
  浏览器持久化）；详情面板把 Workspace 和 Instructions 收进默认折叠的 summary，
  并把 Computer 状态移到 Activity 顶部，减少首屏被原始指令/绑定控件占满的情况。
- 具体组合、环境和缺口以 [`10-rayrun-verification.md`](10-rayrun-verification.md)
  和 [`version-matrix.md`](version-matrix.md) 为准；未测试的组合不作承诺。

## 4. 尚未构建或验证

- B1 桌面安装器（v1.0）：未构建。官方 DSH 桌面只支持 Windows/macOS；D-S1a
  2026-12-03 部分通过——DSH 静默安装、desktop profile 初始化、Desktop 自带
  `dsh.cmd plugin add`、`dsh web` Bots UI/health 已验证；Desktop 外壳启动
  `fetch failed` 阻塞 Desktop profile UI，安装器签名、更新/回滚、离线、卸载、
  再分发条款与 DSH analytics 未验证。计划见
  [桌面安装器计划](plans/desktop-installer-plan.md)。
- Rayrun Bot 原生壳（交付物 2，ADR-024/025，普通人默认路径）：S0/S1 通过（2026-12-03）。
  Windows 11 VM 里 Electron 44.7.0 显示独立 `Rayrun Bot` 窗口，无浏览器 chrome/
  地址栏/localhost；`app.disableHardwareAcceleration()` 是 VM/VNC 测试适配。S1
  通过 `RAYRUN_DSH_CMD` 启动已安装的 DSH 0.2.2-rc.5 `dsh web`，在窗口内加载
  Bots，重开保留 web profile；Windows 下关窗会同步终止 DSH host 整棵进程树。
  S2 壳侧已接入（2026-12-03）：受管 DSH_HOME 安装 pin 的两个插件、`--patch` 关闭
  DSH 的 DeepSeek 登录弹窗、首启 `?setup=1` 进入 Setup（便携包内 tarball 已支持；
  alpha.7 已发布，npm 路径也生效）、日志 token 脱敏；本机 Linux 与 Windows
  11 VM 壳侧联调通过（受管 profile、Bots、Setup dependency、关窗清理；无 `token=`
  日志）。Windows 便携
  目录 `Rayrun Bot.exe` 自带 `resources/dsh` 运行时，在已安装 DeepSeek Harness
  改名后仍加载 Bots（约 1.7 GB 绿色目录）；无 bundle 且无 `RAYRUN_DSH_CMD` 时
  失败关闭，不回退到已安装 DSH。两个插件也随包（`resources/plugins` tarball）
  本地安装（alpha.6 1.8s；alpha.7 1.5s；alpha.8 1.5s），首启直接进入 Setup。便携卸载默认 stop bot 使用的 Running
  云电脑（不 destroy），可 `--purge` 删数据或 `--no-cloud` 跳过云操作。真实
  Rayrun 账号的向导与审批 Deny/Allow、token 不进 renderer 的实测已通过
  （2026-12-04，复用已有电脑）；新建电脑的显式费用确认仍未完成。S3 未签名
  NSIS 原型已构建并通过 VM 安装/卸载（2026-12-04）；签名、自动更新与回滚
  仍未完成。审批同步轮询的失败重试已于 2026-12-04 修复并复验。计划见
  [原生壳计划](plans/native-shell-plan.md) §4.2–4.5。
- 发送响应前的合盖窗口：`session.send` 只在 bot 空闲的 detached/cloudHost 回合等到
  task attach；请求尚未到达本地 host、HTTP 响应尚未返回，或消息排在运行回合后面时，
  合盖仍可能丢这一轮。产品保证边界是“收到发送成功响应之后”。
- workspace 绑定第一版限制：1 bot : 1 workspace；cloudHost 不上传本地项目；每次
  detached turn 前镜像源目录（副本内修改不保留）；运行中不解绑/不改绑；
  `workspace.previous-*` 不自动清理；无手动 re-sync RPC；workspace 行入口和历史
  session 导入未实现。
- superagent 委派第一版限制：每次 primary task 最多一个委派、一层深度，串行执行；
  routine 入队的 primary task 不带 roster，不会委派；worker 的完整 transcript 不
  镜像到本地，主对话只见最终总结；worker 回合在 approval 后不会自动恢复；委派是
  模型判断，primary 可能选择不委派；delegation record 只保留有限条数；没有
  Ticket/Report/Thread Subscription。delegated approval 的 Deny+Continue 和
  approve+本地执行均已 live；总结轮再输出 block 的 live 抑制已于 2026-12-02
  用一次性测试机的 personaSuffix 强制复现（wrapper 记录 `proposal-suppressed`、
  未落第二张卡）；未注入 suffix 时模型仍按 summary prompt 省略，属于模型行为，
  wrapper 是安全网；总结阶段 kill host
  的恢复已 live；合盖后重新委派已 live；多 worker 路由已 live（两个 worker 分别
  委派，2026-11-29；四 worker 矩阵 2026-12-01）；同轮多委派/并行仍不在范围内。
  委派进度已 live（worker 阶段 `Working with <worker>…`，worker 行标 working）；
  UI 5s 轮询、无取消/排队仍是限制。
- 附件第一版限制：最多 5 个文件、单文件 10 MiB、总计 25 MiB；文件只落到云工作区并
  作为路径交给 bot，不做图片内联、预览或下载；本地 staging 在 turn 尝试后删除；
  1.0.x `rayrun_agent` 不支持，发送前失败关闭；无拖拽/粘贴；附件内容同样受 bot 的
  容器权限约束。
- 资料库第一版限制：只列 bot 云工作区固定 `library/` 目录下的扁平文件，不递归、不列
  其他工作区文件；文本/图片预览，单文件读取上限 10 MiB；无编辑器、删除或上传；
  目录不存在时显示空态；文件内容同样受 bot 的容器权限约束。
- 工作阶段限制：标签来自 committed DSH 事件，是 display-only，不含工具输入/输出，
  不展示完整步骤流；快速阶段可能被本地轮询跳过；detached/rayrun_agent 没有事件流，
  只显示通用 `正在处理`；工具名是原始英文名称。
- Rayrun 账号存储配额：2026-11-27 查询已用 504/512 GiB，创建新沙箱返回 409
  `resource_exhausted`；A6 改用已有的 `dsh-bot@1` 测试机。同日按用户明确清理授权
  destroy 13 台旧测试机。2026-11-28 又按用户授权 destroy `rayrun-bot-prod-e2e`；
  账号 live machines=0，期间两次创建 `dsh-bot@1` 测试机均成功（未再报 409），
  但配额读数仍未重新查询。
- 能拦住 worker 的远程审批执行：ADR-019 已让本地 host 对 typed 机器
  start/stop/pause/resume 做审批/执行，真实 cloud proposal、denial/Continue 和下一轮
  context live E2E 已通过；其他动作和云端凭据动作仍未完成。云端 agent 在云电脑容器
  内按 ADR-020 使用 `danger-full-access`，这是设计；审批不是 agent containment，只
  覆盖 typed 的离开容器动作；云端凭据动作仍等平台隔离（ADR-001）。
- A7/A11 的完整审批验收：更多动作类型和云端凭据动作。
- 机器停止期间编辑定义的强一致同步、cron 表达式和事件触发器；本地与 cloudHost
  实现见 §3。
- 按 bot 的货币花费归因；token 用量已按 bot 记录并显示。
- A11 工作区扫描（2026-11-22）：`tmp/` 下有未跟踪的本地 key 文件
  `dp-code.key`（35 B，`sk-` 前缀）和 `rayrun-dev.key`（87 B）。两者被
  `.gitignore` 忽略，且从未进入 git 历史或 npm 包，但仍留在工作区；需轮换并
  移出/删除后才能声称 A11 通过。扫描未打印任何值。
- IM 通道和服务端推送；浏览器通知已实现（opt-in，页面隐藏时）。
- Memory/Skills 计划：阶段 1 与真实云电脑 Memory E2E、阶段 2 实现项（只读契约、
  sidecar 写入、元数据/操作 UI、pages 只读展示、cloudHost 与 detached/rayrun_agent
  轻量召回、Remember this、扫描脱敏、结构化导出、fake-layer 评测基线）已实现
  （2026-12-13/16）；detached/rayrun_agent 召回真实云电脑 E2E、首轮召回超时修复与
  可重复实时记忆评测（5 场景 × 3 次 15/15）已于 2026-12-19 补齐（见 §3.1）；阶段 3
  非条件项（彻底删除 UI/tombstone、每 bot opt-in 自动 retain/整合、pages 随 retain
  或手动 `memory.refreshPages` 更新）已于 2026-12-19 实现并完成真实云电脑 E2E 与
  UI smoke（见 §3.1），自动 retain 已覆盖 cloudHost chat 与 routine 回合
  （detached/rayrun_agent 不支持）；retain 新笔记声明 `supersedes` 时 host 写
  `supersededBy` sidecar，变更 note/page 做 secrets/PII 脱敏，但不自动删除或自动
  过期。剩余未实现/未验证：向量/图检索（需评测证明）、LongMemEval 类任务、自动
  retain 的 detached/rayrun_agent 覆盖、Hindsight 实际 spike/可选 backend adapter
  （评估计划已写于 `plans/memory-skills-plan.md` §6.1，未启动）、Skills 执行（需 DSH
  契约）与平台 Agent State 契约（需第二消费者）；上述评审修正只经 Node 单测/集成，
  未重新跑 live E2E。设计见 [`plans/memory-skills-plan.md`](plans/memory-skills-plan.md)。
- 稳定版发布：`0.1.1-alpha.6` 在 npm `alpha` tag（`latest` 仍是
  `0.1.0-alpha.0`）；稳定版需要单独决策和一次完整验收。
- CI deploy job **暂时停用**（`if: false`）：2026-11-25 两次真实运行
  （`45626382460`、`45628656084`）已证明 token、创建/复用 sandbox、启动、上传和
  stop 生效。第一次创建 `dsh-ci-deploy` 后因镜像 PATH 没有 pnpm 失败；第二次创建
  带 `egress_allow: ['registry.npmjs.org']` 的 `dsh-ci-deploy-2`，pnpm 下载仍
  `ENOTFOUND`。根因是 `egress_allow` 不在 Rayrun 创建 schema 中，被忽略；2026-11-25
  已在在线沙盒用 `PUT /v1/sandboxes/{id}/egress` 验证运行期放行有效，deploy 脚本
  已改为 `egress: { allow: ['registry.npmjs.org'] }`，契约测试拒绝 `egress_allow`。
  deploy job 仍需一次完整真实运行后再恢复；第一次 sandbox 已 Stopped，
  `dsh-ci-deploy-2` 在 2026-11-25 查询时为 Running，2026-11-26 查询为 Stopped、
  未 destroy。停用后的 checks
  run `45629800138` 全绿，deploy job 显示 skipped；npm 发布、普通测试和 checks
  不受影响。2026-11-29 恢复预演（本机 + localhost 代理，生产 API）确认 create 时
  `egress: { allow: ['registry.npmjs.org'] }` 生效：pnpm bootstrap、tarball 上传和
  `dsh plugin add` 均成功，无 ENOTFOUND。但镜像 `deepseek-harness@1` 的 DSH
  `0.2.0-rc.2` 不支持 `dsh web --public-url`，拒绝 `--host 0.0.0.0`（安全设计），
  webserver 又只接受 `127.0.0.1`/`0.0.0.0`，因此无法在公网 6080 暴露 web UI；
  沙盒内升级 DSH 8+ 分钟/约 1.1 GB 仍未完成，也未作为恢复路径。预演 sandbox 已
  stop、随后 destroy。恢复需平台镜像升级到支持 `--public-url` 的 DSH（本机
  `0.2.2-rc.5` 支持），或重新设计该 job；job 仍为 `if: false`，未执行真实 CI run。
## 5. 平台缺口

以下能力依赖 Rayrun 平台，不是本仓库能单独补上的：

- host/agent 权限隔离与 host-only 审批端点（ADR-001），用于云端凭据动作。平台答复
  （2026-11-22）：同沙箱内不可行；平台端点为非首版（设计 1 周 + 实现 2–4 周）。
  本地 typed 动作已按 ADR-019 在本地审批/执行；这不解决云端凭据动作，也不使云端
  agent 可信。云电脑是 agent 的安全容器，容器内 `danger-full-access` 是设计
  （ADR-020）；平台隔离缺口不是要求 agent 在容器内变成受限沙箱。
- R-G008 常驻 runtime：平台实现本机 dev 全量验收通过（`rayrun-bot-gaps`，`4709ac0`），
  旧镜像 409 已验证；生产 2026-11-24 部署到 `5c2ff48`（build 493），包含 gaps，
  `/v1/runtimes` 未认证返回 401。bot 侧 host/session 已随包交付，依赖 1.2.2+ 默认，
  并通过多 bot live E2E（2026-11-23）；默认路径的合盖验收仍待补；hosted 生产首次
  `runtime.put` 被 409 `guestd_outdated`
  拒绝。2026-11-24 已发布 `dsh-bot@1`（guestd 0.6.0、DSH 0.2.0-rc.2，manifest
  `DEEPSEEK_API_KEY`），平台测试 sandbox 的 `runtime.put` 返回 200；2026-11-24
  hosted 用户租户 cloudHost 聊天 E2E 通过（`PROD_OK`，runtime 删除、机器 Stopped、
  未 destroy）；生产 routine E2E 已通过（`CLOUD_ROUTINE_PROD_OK`，2026-11-24）。
- 安全入向网络（今天 token ingress 不可用，只有 `public` 可用）。
- 空闲自动停机、spend cap、动态调整资源、运行期 egress 更新。

完整清单和优先级见 [`08-integration.md`](08-integration.md) §3，以及
[`01-system-architecture.md`](01-system-architecture.md)。

## 6. 已验证组合

[`version-matrix.md`](version-matrix.md) 记录 DSH × `dsh-rayrun-computer` × Rayrun Bot
实际验证过的组合与验证内容。本文不重复版本号；新增验证后更新版本矩阵，再回来更新
本节日期和结论。

## 7. v0.1 路径

从 npm 安装 → 登录 Rayrun → 创建第一个 bot → 批准它的第一个受限动作。退出标准见
[`plans/roadmap.md`](plans/roadmap.md)。这条路径已分段跑通：2026-11-25 干净 npm 安装
完成生产两 bot 单 host 与审批 Deny/Allow，2026-11-28 生产零机器账号完成页面建机、
首轮与合盖续接；v0.1 尚未退出，剩余是 A11 key 轮换、稳定版决策和更广审批动作集。
当前可运行的部分见
[`09-deployment.md`](09-deployment.md)。

## 8. 维护规则

- 状态陈述必须带日期，并以代码、测试或验证记录为证据；没有证据就写“未验证”。
- 更新状态时改本文，不改 README。README 只保留营销叙事和指向本文的入口。
- 不把计划写成已实现；不把 `danger-full-access` 描述成沙箱保证或 agent 级隔离；
  云电脑是 agent 的安全容器（ADR-020）；不承诺未测试的版本组合。
