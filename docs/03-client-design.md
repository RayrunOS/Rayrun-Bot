# 03 — 客户端设计

> 状态：2026-12-01。本文定义 DSH 客户端半区的表面、交互、RPC 分组与失败状态。
> 产品方向见 [`00-product-direction.md`](00-product-direction.md)；技术基线见
> [`01-system-architecture.md`](01-system-architecture.md)；视觉规范见
> [`design/ui-design.md`](design/ui-design.md)；交付计划见
> [`plans/client-plan.md`](plans/client-plan.md)。
> 实现状态以 [`12-status.md`](12-status.md) 为准。

## 0. 与现有文档的关系

| 文档 | 负责什么 |
| --- | --- |
| [`design/ui-design.md`](design/ui-design.md) | 视觉语言、布局、点击式 mockup |
| [`plans/client-plan.md`](plans/client-plan.md) | C-S1–C-S6 spike、交付波次、验收 |
| [`design/bot-persona.md`](design/bot-persona.md) | bot 名字、头像、语气与创建文案 |
| [`05-approvals.md`](05-approvals.md) | 审批语义、schema 与安全边界 |
| [`adr/architecture-decisions.md`](adr/architecture-decisions.md) | ADR-008（desktop）、ADR-010（RPC）、ADR-011（审批卡） |

---

## 1. 定位

客户端运行时是 **DSH 插件**；产品表面是 **Bots**（ADR-017）：

- 打开 DSH 后客户端自动激活 Bots；Bots 全屏覆盖 DSH 侧栏和底栏，Rayrun Bot 是品牌，
  DSH 是宿主。不 fork、不重写 DSH core。
- 复用 DSH 的壳、聊天、设置、locale 和插件机制；不重写聊天 UI。Bots 左侧顶栏提供一个
  返回 DSH Conversation 的小按钮（`ctx.layout.selectPanel(null)`，ADR-022）；Plugins、
  云电脑、Workspaces 等流程仍需要由 Bots 接管（尚未实现）。
- 只通过同源 RPC 通信：host health 走我们的 host half；Rayrun 连接和云电脑打开走
  `dsh-rayrun-computer` 的同源 RPC。客户端不直接访问 Rayrun API，也不在自己的状态里
  保存 Rayrun token 或 DeepSeek key。
- 收集用户决定（批准/拒绝、创建/编辑 bot）并转发；服务端权威，客户端只做只读缓存。
- v0.1 的插件交付物只发 `dsh web`（浏览器或桌面壳）；独立 Rayrun Bot App 是第二种
  交付物（ADR-025），当前为 Windows 便携 spike，签名安装器待做。

---

## 2. 表面

| 表面 | 位置 | 用途 | v0.1 |
| --- | --- | --- | --- |
| 聊天列表 | 左栏 | 搜索、`+`、当前 bot、最近消息、时间、attention 点 | P0 |
| 对话 | 中栏 | markdown 消息、日期分隔、内联审批/收据卡、composer | P0 |
| Bot 详情 | 右栏 | 名字/职责、Activity（routines、电脑、用量）、Library（真实 bot 从云工作区列出产物）、Memory（笔记与 pages、元数据/审阅动作、自动记忆开关与彻底删除） | P0 |
| 内联审批卡 | 对话内 | 动作、风险、来源、TTL；Deny / Allow once；列表 attention 点 | P0 |
| 首次设置向导 | 独立页 | 依赖检查 → Rayrun 登录（账号密码/微信，API token 回退）→ 云电脑（可选 DeepSeek key）+ 第一个 bot | P0 |
| 用量块 | 详情 + 列表底部 | 余额、机器小时、本周花费、低余额提示 | P0 |
| 设置 | 独立页 | Rayrun 账号、用量、更新提示、低余额、语言 | P1 |
| 电脑视图 | 深链 | 打开独立云电脑插件的 desktop 页面；不重建 noVNC | P0（路径见 ADR-008） |
| Library | 详情 tab | bot 云工作区 `library/` 里的产物；host 拉取；文本/图片预览与下载；无编辑器 | P1（2026-12-02 实现） |
| Memory | 详情 tab | bot 云工作区 `memory/` 里的笔记与 `pages/`；host `memory.list/read` 与 `memory.pages.list/read`；预览/下载、Remember this、Expire/Supersede、Export、Auto memory 开关、Update pages（自动记忆关闭时）与二次确认彻底删除；无正文编辑 | P1（2026-12-13 实现；阶段 2/3 扩展见 [`plans/memory-skills-plan.md`](plans/memory-skills-plan.md)） |

依赖已经渲染的页面（Rayrun 登录、token 处理、机器创建、noVNC）**只链接，不重建**；
深链路由契约在 C-S5 确认。

---

## 3. 复用 DSH 与 spike

客户端不能假设 DSH 暴露所有能力。Week 0 的 spike 决定形态：

| Spike | 问题 | 决策门 |
| --- | --- | --- |
| C-S1 | 侧栏页、设置页、locale 注入在 DSH `0.2.2-rc.1` 上是否可用？ | 页面骨架可接受 |
| C-S2 | client half 能否创建/打开 DSH session 并发消息？ | 复用聊天，或 transcript + composer 回退 |
| C-S3 | 能否复用 DSH 的审批 seam？ | 可编程则复用，否则自建 inbox |
| C-S4 | SSE 还是轮询？ | 传输冻结 |
| C-S5 | 依赖的登录/desktop 深链路由是否稳定？ | 写出链接契约 |
| C-S6 | 审批卡数据能否跨 bot 防伪造？ | 威胁说明写入卡片 |

如果 C-S2/C-S3 都失败，MVP 收窄为 **roster + 审批 + 电脑链接**，对话走 DSH 自己的
聊天交接。详见 [`plans/client-plan.md`](plans/client-plan.md)。

---

## 4. RPC 契约

客户端通过同源 JSON 请求与 host half 通信；host adapter 持有 Rayrun token 与文件邮箱。
当前唯一接好的动作是 host 健康检查：`GET /plugins/rayrun-bots?action=health`，请求带
`credentials: same-origin`、`cache: no-store`，不携带 token；响应是扁平的
`{ ok, plugin, version, ready }`。其余动作仍是计划；接线前必须按 ADR-010 定一个统一的
路由/信封（文档曾写 `/plugins/<id>/rpc` + `{ action, payload }`）并同步代码、测试和文档。

动作分组（草案）：

| 组 | 动作 |
| --- | --- |
| health | `health`（已实现并被客户端调用）；`setup.status`、`dependency.health`（草案） |
| setup | `setup.rayrun.loginStatus`、`setup.key.status`、`setup.computer.ensure` |
| bots | `bots.list`、`bots.get`、`bots.create`、`bots.update`、`bots.delete`、`bots.start`、`bots.stop` |
| sessions | `session.history`、`session.send`、`session.subscribe` |
| approvals | `approvals.list`、`approvals.get`、`approvals.decide`、`approvals.history` |
| cost | `cost.summary`、`cost.byBot`（P1） |
| settings | `settings.get`、`settings.update`、`update.check`（只读 npm dist-tags）、`computer.update`（换镜像并迁移） |

规则：

- 响应不携带 Rayrun token 或 DeepSeek key；错误带稳定 code + 一句人类可读文本。
- `approvals.decide` 按 approval id 幂等；拒绝过期、重放、错 bot、stale action。
- 流式：SSE 如果便宜就用，否则 1 秒轮询 transcript；由 C-S4 决定。
- 客户端只读缓存；只有“发消息”和“批准/拒绝”做乐观 UI，失败回滚。

---

## 5. 审批卡

卡片是产品最敏感的表面，规则见 [`05-approvals.md`](05-approvals.md) 和 ADR-011：

- 显示结构化字段：动作类型、目标、金额/收件人/URL、风险、来源（chat/background）、
  TTL；来源与目标用 chips，风险用一行短标签，元数据不再重复来源；不渲染机器提供的
  HTML 或 markdown。真实机器动作的风险文案按动作给出：stop 说明运行中的工作会停止，
  pause 说明工作会暂停，start/resume 说明会消耗机时；不再统一写“离开你的电脑”。
- 两个动作：Deny、Allow once；没有“永远允许”或默认放行。
- 过期、已答、stale、错 bot 显示明确状态，并刷新列表。真实卡在决定并完成本地执行
  后才提供 Continue bot，由用户决定是否发送下一轮；执行中的卡只显示等待状态。
- 云端回复里的审批 block 解析失败时，host 会移除该 block 并在回复中留下可见的
  `rayrun-approval-parse-error` 标记；客户端替换为本地化的“审批请求无法解析，
  未执行任何动作”，不静默吞掉失败。
- 列表上的 attention 点标记“等你”；不显示未读 bait。
- 本地侧对“实际显示的内容”重算 action hash；任何不匹配 = 拒绝。

ADR-019（2026-11-23）：本地 DSH host 对 typed 本地动作做审批与执行；真实 bot 的卡片
读取本地 approval store，批准后可执行 `rayrun.machine.start/stop/pause/resume`。云端凭据动作仍等待
平台隔离（ADR-001）；云端 proposal/决定/claim 不是授权边界。

真实 bot：对话和审批卡走 host。发送时页面先显示 working row；`session.send` 要等
云端 task 已 attach 才返回，页面不额外显示交接提示。示例 bot 仍是页内预览：发送消息后先显示 working row，
约 1.2 秒后出现模拟回复和 pending 审批卡，不调用 host，也不发送任何东西。对话在发送、
回复和切换 bot 时滚动到最新一条。

Working 状态用 bot 头像的 presence 动画（蓝色 pulse ring + 轻微浮动），不再用绿点 +
“Working…” 文本；列表、对话头、详情资料头和 working row 同步。working row 和列表
snippet 显示当前阶段：`正在思考`、`正在使用 <tool>`、`发现问题，正在调整`、
`正在解决问题`、`正在整理回答`；delegation 时仍是 `正在和 <worker> 一起处理`。
阶段由 cloud host 从 DSH `--json` 事件派生（`turn_start`/`step_start`/`thinking` →
思考；`tool_call` → 工具；`tool_result` 错误 → 问题；下一次工具调用 → 解决；
`text` → 整理回答），不是模型自述。detached/rayrun_agent 没有事件流，只显示
`正在处理`。`prefers-reduced-motion` 下退化为静态 ring。

真实 bot 的 composer 支持附件：最多 5 个文件、单文件 10 MiB、总计 25 MiB。文件先经
同源 `POST /plugins/rayrun-bots/attachments` 上传到本地 staging，`session.send` 只传
attachment id；runtime 在发出 turn 前把文件上传到 bot 的云工作区
（`.rayrun/bots/<botId>/uploads/<taskId>/<attachmentId>-<name>`），prompt 里给出
`/workspace/...` 绝对路径和文件名/大小。transcript 只持久化 `{id,name,size}`，不保存
内容；turn 尝试后删除本地 staging，崩溃留下的目录 24h 后 prune。cloudHost 与 detached
支持；1.0.x `rayrun_agent` 在发送前失败关闭 `E_ATTACHMENTS_UNSUPPORTED`。示例 bot 不显示
附件按钮。

带 `expiresMin` 的后台审批每分钟递减一次；归零后转为 expired、去掉动作，并同步列表的
attention、snippet 与时间。chat 来源没有 TTL，显示 `waits for you`。预览里的后台审批从
1 分钟开始，便于看到过期。

---

## 6. 首次设置与失败状态

**向导四步**：依赖检查 → Rayrun 登录（账号密码/微信扫码，API token 回退）→ 云电脑 → 第一个 bot。
依赖步骤显示 host 检测到的插件版本；Rayrun 步骤调用云电脑插件的
`login.password` / `login.wechat.*` 同源 RPC，密码只在页面内存，token 只进 host
vault；API token 回退 tab 仍调用 `connection.save`。成功后用 `overview` 显示真实
余额/机器数；失败显示一句可执行错误。

**云电脑步骤**：只用 `overview` 查找名为 `rayrun-bot` 的专用机；有则采用并显示名称，
Bots 不修改它的设置或模型凭据，也不自动采用账号里的其他机器。没有机器时，用户填写名称和可选的 DeepSeek key，点“创建云电脑”调用
`machine.create`，规格取插件的 `defaults`（2 vCPU、至少 2 GB、远程桌面）。cloudHost
模式使用 `dsh-bot@1`；detached 模式使用 `deepseek-harness@1`，并避开已知 shell
oneshot（`dsh-bot@1`、`dsh-bot-devcheck@1`）。key 只作为 `modelKey` 交给云电脑插件
存成机器凭据，不进入 Bots 的 host 状态，成功后清空输入。按钮文案明确说明这是
Rayrun 账号上的计费机器；Setup 创建不销毁它，电脑更新的销毁规则见下文；未连接时
按钮不可用，失败显示一句可执行错误。cloudHost 模式下选中 `dsh-bot@1` 不显示
shell-oneshot 警告，因为常驻 host 正是用它；detached 模式选中这类镜像时显示警告，
因为 detached 回合不会启动 DSH worker。多台机器时 setup 和重复创建检查优先选
`rayrun-bot`，其次优先 Running（有 `desktop_url` 再优先），再选有 `desktop_url` 的
机器，最后才用第一台；Open 不用这个猜测：
host 从 bot 的 session 提供实际机器名（`bots.list.computers`），客户端只查
这个名字；找不到时按钮不可用并显示 host 管理/未连接状态。依赖层
创建成功路径已在本机用真实 token 和 model key 验证（token 未进入沙箱）；Bots 页面内的
已有机器采用和 Continue 已在本机 DSH 页面验证，创建按钮本身因账号已有机器尚未点击，
仍需补验，见 [`10-rayrun-verification.md`](10-rayrun-verification.md) §4。

每一步显示内联状态和“去修复”的链接；全部就绪时可跳过；依赖缺失或版本不匹配要给一句
可执行的安装提示，不崩溃。

**Primary 首启与 setup 横幅**：primary 对话顶部在首次打开时显示一次说明，解释它是
主 Bot、其他 bot 是 teammate、可在 Setup 修改；`Got it` 经同源 RPC
`bots.dismissPrimaryIntro` 把 `introSeenAt` 写进 `superagent.json`，刷新后不再出现。
未连接 Rayrun 或没有云电脑时，primary 对话持续显示 setup 横幅和 `Open setup`；
已连接且没有机器时提示创建或采用电脑。已有超过 8 个 worker 的账户显示
“委派已关闭、primary 直接回答”的说明。DSH 自己的 `Get started` 弹窗仍可能盖住
这些横幅，这是 Harness 的引导层，不是 Bots 的组件。

**打开云电脑**：详情面板的 `Open` 调云电脑插件的 `overview`、
`machine.action`（start/resume）、`machine.get` 轮询、`machine.desktopRepair` 和
`machine.password`。连接未配置时
提示先连接（`computer.connectFirst`）；没有机器、启动超时、没有 desktop 时各自一句
可执行提示。桌面在新标签打开；弹窗被拦截或窗口被关闭不中止流程，密码提示条里给出
`desktop_url` 的真实链接（只接受 http/https），用户点击链接即可打开。密码只保存在
页面状态里，用可关闭的提示条显示。v0.1 不提供 `Take over` 共享控制入口；它需要单独的
共享控制语义，实现前不显示死按钮。依赖层和 Bots 页面内的 Open 成功路径都已在本机 DSH web 页面用
真实 token 和真实机器验证（启动、desktop 新窗口、密码提示条；token 未进入沙箱），见
[`10-rayrun-verification.md`](10-rayrun-verification.md) §3.1。

机器 Running 时详情块显示 `Stop`，并显示当前机时费率与累计机时（来自机器
`pricing` / `usage`；Rayrun API 不提供 running since，不伪造该字段）。点击后先显示
“停止云电脑？正在运行的工作会暂停。”，确认后调用 `machine.action`（`verb:
"stop"`），轮询 `machine.get` 到 Stopped，显示“云电脑已停止。”；超时或失败各一句
可执行提示。电脑卡片的 Open/Stop 不调用 `destroy`；只有 Settings → Bot 的电脑 的
更新流程会在用户确认且迁移成功后销毁旧机。页面层 Open → live → Stop → sleeping 已在同一
本机 DSH 页面验证。

**详情面板的真实数据**：Rayrun 连接成功后，电脑块显示云电脑插件 `overview` 里的真实
机器名与状态（Running → live，Starting/Stopping → reconnecting，Stopped/Paused →
sleeping），用量块显示真实余额与机时；未连接时显示 `—` / `Not connected` 和
`Connect Rayrun to see usage.`，不再显示样本数字。`?computer=` 预览仍可覆盖状态；
示例 bot 的 receipts、routines 和消息仍是页内样本；真实 bot 的 routines 已接 host，
可创建、启停和删除，轮询时 `routines.sync` 会把云端结果导入并在对话中显示。真实 bot
的 Library 已接通：详情页 Library 标签通过 host `library.list/read` 列出 bot 云工作区
`.rayrun/bots/<botId>/library/` 里的产物，文本/图片可预览，文件可下载；真实 bot 的
Memory tab 通过 host `memory.list/read` 列出 `.rayrun/bots/<botId>/memory/` 里的
笔记，可预览和下载（2026-12-13）；阶段 2/3 增加元数据/扫描警告/生效状态、
Remember this、Expire/Supersede、Export、Pages 区（`memory.pages.list/read`）、
Auto memory 开关、`Update pages`（自动记忆关闭时显示）与二次确认彻底删除
（2026-12-16/19，见 [`plans/memory-skills-plan.md`](plans/memory-skills-plan.md)）。Recent 也从本地 transcript 派生最近 3 条回复/失败
（2026-12-13）。设置页仍隐藏尚未持久化的 idle stop；桌面通知是 opt-in 开关
（2026-12-13），只在用户启用、页面隐藏且浏览器权限为 granted 时提示。

**设置 → 更新** 是只读提示：用户点击后才调用 host 的 `update.check`，host 读取官方
npm registry 的 dist-tags，返回当前/最新版本和可复制命令。它不下载、不安装、不改
profile，也不发送 Rayrun token 或 DeepSeek key；命令只更新 bots 包，云电脑插件保持
已安装，由用户在终端执行，随后重启 DSH。云端 host 资产的版本刷新不在这个按钮范围
内，发布含 `cloud-host/**` 变更时需要额外的 runtime 刷新。

**设置 → Bot 的电脑**：显示所有 bot 共用的电脑、当前镜像和“更新”入口。更新不再
提供镜像或凭据选项：host 在 cloudHost 模式使用 `dsh-bot@1`，detached 模式使用
`deepseek-harness@1`，并自动沿用当前电脑已绑定的 DeepSeek credential；当前电脑没有
绑定凭据时，自动选择账号里名称匹配 DeepSeek/model 的凭据，找不到可用凭据就失败
关闭。点更新后展开确认区，明确提示这会创建计费电脑、更新成功后旧电脑及其 workspace
会被销毁（不可恢复）、文件和登录配置保留、已安装应用/软件包和缓存不复制。确认后
host 执行 `computer.update`：旧机改名为 `<name>-pre-update-<time>`，用原始名称和
上述镜像创建
新机，打包并复制 `/workspace`、`/root/.config`、`/root/.local/share`、
`/root/.mozilla`、`/root/.ssh`，在新机解包并验证，然后销毁旧机；新机显式允许
`api.deepseek.com`，其他旧 egress 规则不复制。有 running/queued bot 回合时 host 拒绝
更新；迁移前的任何一步失败都会把新机停止并改名、把旧机名称恢复；只有最后销毁旧机
失败时保留新机、停止旧机并在结果里报告。所有
bot 继续使用原机器名，因此 session/cloudHost 的机器名不变。

**空 roster**：列表和中心区显示 `No bots yet` + `Create bot`；新建 bot 后进入空对话
欢迎态并聚焦 composer。New Bot 表单带 Assistant / Weekly Digest / Researcher 模板；
primary 聊天顶部有 Create teammate 入口；创建失败会回读 host roster 并收养已提交的
bot，同名创建提示从列表打开。details 面板的 Upcoming 显示空态和一句内容出现时机的提示，
不放没有行为的按钮；真实 bot 的 Library 显示真实空态（没有产物时提示 bot 把文件保存到
library 目录），Memory 显示真实空态（还没有笔记），Recent 显示真实空态（有回复或失败后
显示最近 3 条）。可用 `?first-run=1` 预览
（仅页内预览，不会连 host）；
`?computer=live|reconnecting|sleeping|unreachable` 预览电脑状态，`?low-balance=1`
预览低余额提示。原生壳首启用 `?setup=1` 把 Setup 设为初始 screen；该参数不改变
普通 web profile 的默认入口。

**失败状态**（每个一句提示 + 一个下一步；错误行先显示人话，原始 code 以小字放在
下面，不把 code 当作主文案；Usage 和 Setup 的内部网络错误统一显示可执行文案，
原始信息不进入主文案）：

- 依赖缺失/过旧（`E_DEP_MISSING` / `E_DEP_VERSION`）
- 没有 Rayrun token（`E_TOKEN_REQUIRED`）
- Rayrun 拒绝 token（401；setup 显示“检查 token 后重试”）
- 没有 DeepSeek key（`E_KEY_REQUIRED`）
- 电脑停止或不可用（`E_MACHINE_STOPPED`）：提示从详情或云电脑插件打开后再发送，
  不再误写成“还没有云电脑”
- 镜像太旧（`E_GUESTD_OUTDATED`）：cloud host 的 runtime API 不可用；提示在
  设置 → Bot 更新电脑后重试。更新目标在 cloudHost 下是 `dsh-bot@1`
- 镜像不支持 detached（`E_IMAGE_UNSUPPORTED`）：已知 shell oneshot 镜像
  （`dsh-bot@1`、`dsh-bot-devcheck@1`）在 `dsh.start` 前失败，提示换成
  `deepseek-harness@1` 之类的镜像。overview 没有 `agent` 时再读一次
  `machine.get`；仍然读不到、且本机 session 也没有这台电脑的镜像名时，同样在
  创建 task 前失败。已知镜像会写进 `session.json` 的 `image`，详情和 Setup
  能看到它；detached 模式下 Setup 对已有 oneshot 镜像显示警告，不会自动更换镜像
  （cloudHost 不显示该警告，`dsh-bot@1` 是其正常镜像）
- worker 结束但没有写 `reply.md`（`E_WORKER_NO_REPLY`）：失败关闭，不收集旧回复。
  detached 模式读取 worker session 的 provider 错误，脱敏后作为错误详情显示；
  cloudHost 的失败回合由 host 写脱敏 error outbox，adapter 转为同一错误码。缺少
  DeepSeek 凭据时 worker 会以 `MISSING_CREDENTIAL` 退出；添加模型凭据或用带凭据的
  电脑重建
- 电脑忙碌（`E_MACHINE_BUSY`）
- 云电脑创建失败或超时（显示 Rayrun 返回的原因）
- bot runtime 恢复中（`E_HOST_DOWN`）
- 客户端轮询超时（`E_TURN_POLL_TIMEOUT`）：页面停止等待，但云端回合可能仍在运行；
  提示刷新查看结果，不写成服务器失败
- 审批过期/重放/未知（`E_APPROVAL_*`）；后台审批过期且机器仍 Running 时，卡片提示
  并给出带确认的 Stop
- 余额低（`E_BALANCE_LOW`）
- 网络离线
- 依赖/契约版本不匹配

任何状态都不能给假成功；审批相关失败一律拒绝。

---

## 7. 交付波次

| 波次 | 目标 | 交付 |
| --- | --- | --- |
| C1 | 三栏壳 | 聊天列表、对话、详情骨架、locale、空/错误状态、stub RPC |
| C2 | 列表与对话 | 带 attention 点的行、新建 bot 表单、markdown、历史 |
| C3 | 审批与收据 | 内联卡、TTL、attention、receipt、过期/stale 状态 |
| C4 | 首次设置与成本 | 向导、依赖健康、深链、成本栏、低余额提示 |
| C5 | 电脑与韧性 | desktop 深链、恢复横幅、续接 UX、产物列表 |
| C6 | 打磨与门禁 | i18n、键盘/焦点、首屏、手工验收 |

完整验收与估时见 [`plans/client-plan.md`](plans/client-plan.md)。

---

## 8. v0.1 不做

独立桌面 App、移动 App、推送通知、消息编辑器重写、artifact 预览（链接之外）、自定义
主题、per-bot 花费图表。IM 审批是 v0.2。

---

## 9. 未决项

| 问题 | 影响 | 决策 |
| --- | --- | --- |
| RPC 路由与信封 | 客户端接线 | ADR-010 |
| desktop 访问路径 | Computer view P0 | ADR-008 |
| C-S2/C-S3 能否复用 DSH chat/审批 | MVP 形态 | Week 0 spike |
| 审批卡的信任边界 | 卡片安全 | ADR-019（本地审批/执行）、ADR-001（云端凭据）、ADR-011 |
| SSE vs 轮询 | 传输复杂度 | C-S4 |

---

## 10. 相关文档

- 产品范围：[`00-product-direction.md`](00-product-direction.md)
- 技术基线：[`01-system-architecture.md`](01-system-architecture.md)
- Bot 定义与创建文案：[`02-bot-model.md`](02-bot-model.md)、[`design/bot-persona.md`](design/bot-persona.md)
- 审批：[`05-approvals.md`](05-approvals.md)
- 视觉规范与 mockup：[`design/ui-design.md`](design/ui-design.md)、[`mockups/index.html`](mockups/index.html)
- 交付计划：[`plans/client-plan.md`](plans/client-plan.md)
