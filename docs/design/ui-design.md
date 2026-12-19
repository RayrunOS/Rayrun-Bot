# UI 设计 — v0.1

*状态：2026-11-29（rev 9）。客户端参考用户分享的 Grok Bot 桌面 App 截图布局
——左栏聊天列表、中间 markdown 对话、右侧每 bot 详情面板——但使用 rayrunos.com 的
视觉语言：白色画布、深蓝主按钮、蓝色强调、细线边框。审批是内联卡，不是单独收件箱。
可点击参考是 [`docs/mockups/index.html`](../mockups/index.html)；在 URL 后追加
`#library`、`#newbot`、`#setup` 或 `#settings` 打开其他屏幕。Mockup 渲染 **zh-CN**
locale；§5 的英文文案是源，并与中文一起发布（`locale/en.json`、`locale/zh.json`）。
中文是主 UI 语言：客户端跟随 DSH locale 当它是中文或英文时，其他语言回退中文；
Settings 的语言行把选择写回 DSH。相关：[client-plan.md](../plans/client-plan.md)
（表面、RPC）、[mvp-plan.md](../plans/mvp-plan.md)（审批语义）、
[bot-persona.md](bot-persona.md)（名字、语气）、[06-local-state.md](../06-local-state.md)
（状态）。实现状态以 [../12-status.md](../12-status.md) 为准。*

渲染预览：[对话](../mockups/conversation.png) · [library](../mockups/library.png) ·
[新建 bot](../mockups/newbot.png) · [setup](../mockups/setup.png) ·
[settings](../mockups/cost-settings.png)。

## 0. 原则

1. **三栏，像参考一样。** 聊天列表（左）· 对话（中）· 每 bot 详情（右）。其他一切都
   是这个壳里的表单；没有单独 dashboard。
2. **聊天列表就是名册。** 顶部是搜索和 `+`，当前 bot 的头像和名字，然后是其他 bot
   的行，带最新摘要和时间。关注状态是一个小点，不是徽章墙。
3. **对话是 markdown。** Bot 回复读起来像同事写的更新——短段落、列表、code span——
   不是卡片 dashboard。日期变化时出现时间戳分隔。
4. **右面板属于 bot。** Activity（Upcoming routines、Computer、Usage）、Library 和
   Memory。Library 已在 2026-12-02 接通真实 bot：列出云工作区 `library/` 里的产物，
   文本/图片预览、文件下载；Memory 于 2026-12-13 接通 `memory/` 笔记，后续阶段增加
   元数据、审阅动作、Pages、Auto memory 与彻底删除；Recent 于 2026-12-13 接通真实
   bot：从本地 transcript 派生最近 3 条回复/失败。
   不放假按钮。
5. **审批是内联卡。** 外部动作停在对话里，带警告行和 `Deny` / `Allow once`；聊天列表
   给需要关注的 bot 显示一个点。v0.1 没有专用 inbox。
6. **温暖、低对比的浅色。** 米白画布、白色卡片、细线边框、近黑文字；颜色只用于警告、
   成功和状态点。Rayrun 的标志是唯一的品牌色。
7. **诚实的状态。** 重连中、连不上、已过期、缺依赖、余额低：一句短话和一个动作。
   不假成功。
8. **中文优先，英文并列；键盘优先。** 文案在 `locale/en.json` / `locale/zh.json`；
   UI 回退中文，Settings 的语言行通过 DSH 持久化选择。Enter 发送，Escape 关闭，焦点
   始终可见。
9. **减法测试。** 每个新面板/控件先问：它帮助用户委派，还是又给了用户一件要管理的
   事？回答不了就不要加。

## 1. App 壳

```
┌────────────────────┬───────────────────────────────────────┬──────────────────┐
│ ▣ Rayrun Bot  ⌕  + │                                       │      ◉ Nora      │
│                    │                                       │   weekly digest  │
│      ◉ Nora        │  … markdown conversation …            │  Activity Library│
│   weekly digest    │  Today 20:07                          │                  │
│   · working        │                                       │  RECENT          │
│                    │  Nora  weekly digest                  │  ┌────────────┐  │
│ ◉ Eli       09:13  │  The draft is ready. I kept it to…    │  │draft ready │  │
│   needs approval   │  · Scope…  · Draft…  · Next…          │  └────────────┘  │
│ ◉ June      08:40  │                                       │  UPCOMING        │
│   docs finished    │  ┌─────────────────────────────────┐  │  Weekly digest ⏻ │
│                    │  │ ⚠ Publish “Week 45 digest” …    │  │  COMPUTER        │
│                    │  │ This shares data outside…       │  │  dsh-workspace   │
│                    │  │          Deny   Allow once      │  │  [Open][Stop]     │
│ HY Haoyi           │  └─────────────────────────────────┘  │  USAGE           │
│ Rayrun connected   │  ● Computer reconnecting… 5s          │  ¥41.20 · 38.4 h │
│                    │  ┌─────────────────────────────────┐  │                  │
│                    │  │ Message Nora…                 ↑ │  │                  │
└────────────────────┴───────────────────────────────────────┴──────────────────┘
```

栏宽：296 px / 弹性 / 328 px。详情栏在 1120 px 以下折叠；聊天列表在 900 px 以下折叠。

### 1.1 独立的 Bots 视图

客户端在加载时激活 Bots（`ctx.layout.selectPanel('rayrun-bots')`），所以进入页面就落在
产品表面；页面标题变成 `Rayrun Bot`。Bots 主面板激活时，客户端把 `.rb-frame` 渲染为
固定全视口层（`position: fixed; inset: var(--dsh-frame-chrome-top, 0) 0 0 0;
z-index: 10`）。它覆盖 DSH 侧边栏和底栏，所以 Rayrun Bot 名册是最左列。DSH 浮层
（modal，z-index 20）保持在它上面。Bots 视图是唯一的产品表面：产品内没有“返回
Harness”控件。DSH 仍是宿主；setup、Plugins、云电脑和 Workspaces 必须归 Bots 所有
（尚未实现）。因为 v0.1 表面是内存预览，品牌行带一个可见的 `Preview` 胶囊；真实数据
替换样例后它消失。

## 2. 屏幕

### 2.1 聊天列表

- 顶行：Rayrun 标志和字标、`Preview` 胶囊、搜索、`+`（新建 bot）。
- 当前 bot 块固定为 primary：52 px 头像、名字、`job · state`；点击可回到 primary
  对话。worker 不会替换这个块。
- 行：34 px 头像、名字、一行最新摘要、时间；worker（含当前选中项）都留在列表，
  选中行高亮；6 px 点标记需要关注（琥珀）、未读（蓝）或工作中（绿）。打开一行即
  标为已读。已归档 bot 默认隐藏，列表底部用 `Show archived (n)` / `Hide archived`
  切换；归档行带 `Archived` 胶囊并降透明度。
- 右键 worker 行打开 Bot 操作菜单：`Pin to top` / `Unpin`、`Mark as unread` /
  `Mark as read`、`Rename bot`、`Copy conversation ID`、`Hide from sidebar`（归档）、
  `Delete`；暂不提供分组和新窗口。置顶行排在 primary 之后，名字旁显示一个小 pin 图标。
- 空名册：真实 host 显示 `Create bot` / `finish setup` 文案；搜索无结果时保留
  `No matching bots`。在 DSH 页面 URL 上加 `?first-run=1` 预览。
- 页脚：用户头像、名字、`Rayrun connected · balance`、设置齿轮。余额低时该行变琥珀色，
  带琥珀点和读屏标签；完整的充值提示留在 Usage。

### 2.2 对话

- 对话顶部显示当前 bot 的头像、名字和职责；primary 右侧有 `Create teammate`。
- 富文本消息，带 26 px 头像、名字和职责标签；用户消息是右对齐的短气泡。
- 每个 session 以日期分隔（`Today 20:07`）开头。
- 没有消息的新 bot 显示头像、名字、职责和 `No messages yet`；composer 仍可用。
- 发送消息时显示工作行；短暂仅预览的延迟后出现模拟回复和一张待审批卡。没有任何东西
  离开页面。发送、回复和切换 bot 时，线程滚动到最新一条。
- 审批块和草稿块是仅有的卡片：细边框、白底、来源/目标 chips、风险行
  （`Outside your computer · Can't be undone`）、`Deny` / `Allow once`，以及元数据行
  （`requested 20:07`）。
- 错误行先显示可操作文案，原始错误码收进默认折叠的 `Details`；`E_HOST_DOWN` /
  `E_RUNTIME_UNAVAILABLE` 等可重试错误提供 `Retry`。已归档 bot 的 composer 禁用并
  显示 `Archived` 提示。
- **电脑活动。** 一行细条带迷你屏幕——`On the computer · Feishu #weekly — pasted the
  digest, waiting for approval` 和一个 `View` 按钮。
- 通知在 composer 上方以一行带点的形式出现。该行跟随电脑状态——重连中（琥珀）、
  休眠（安静）、连不上（红）——电脑在线时不存在；flash 消息会覆盖它。
- Composer：多行输入框（Enter 发送，Shift+Enter 换行，高度随内容增长）、深色圆形发送。
  创建 bot 后 composer 获得焦点。真实 bot 显示附件按钮（回形针）：最多 5 个文件、单文件
  ≤10 MiB、总计 ≤25 MiB；选中后在上方显示文件名/大小 chip，可逐个移除；纯附件消息
  也可以发送。发送时先上传到 host，再随消息上传到 bot 的云工作区；消息历史只显示
  chip，不显示文件内容。示例 bot 不显示附件按钮。

- **Working presence（2026-12-02）。** 工作状态用 bot 头像的 presence 动画表示：头像出现
  蓝色 pulse ring 和轻微上下浮动；不再用绿点 + “Working…” 文本，也不做 spinner/三点。
  列表行、对话头、详情资料头和 working row 同步；working row 和列表 snippet 显示当前
  阶段标签（`正在思考`、`正在使用 <tool>`、`发现问题，正在调整`、`正在解决问题`、
  `正在整理回答`；delegation 时 `正在和 <worker> 一起处理`）。标签由 cloud host 从
  DSH `--json` 事件派生，不是模型自述；保留 `role=status`/title 供辅助技术读取。
  `prefers-reduced-motion` 下退化为静态 ring。

### 2.3 详情面板

资料头（头像、名字、`job · computer`），然后是 `Activity | Library | Memory` 标签页。真实 bot 的
详情提供 `Edit profile`：name、job、instructions、字母头像的 letter 和颜色（8 个预设
hue）；primary 也可在聊天内编辑，保存后列表与详情立即更新。头像使用 host 保存的
letter/hue，旧数据或名字变化时以名字首字母兜底。编辑面板提示 host 是权威副本。
真实 bot 的 Workspace 和 Instructions 默认折叠为 summary（Workspace 的 summary 显示
当前绑定或不可用状态），点击展开；这样电脑状态和 Activity 不会落到首屏之外。
非 primary 的 bot 另有 `Archive`；归档后详情显示归档说明、`Restore` 和
`Delete permanently`，归档时列表默认隐藏。

**Activity** 分区（Computer 在前，Recent/Upcoming/Usage 随后）：

- **Computer** — 分区顶部的紧凑行：左边是名字和状态（`live` /
  `reconnecting…` / `sleeping` / `unreachable`；Rayrun 未配置时 `Not connected`），
  带彩色点（绿 / 琥珀 / 灰 / 红），右边是 44×30 的小屏幕缩略图，下面右对齐
  `Open` / `Stop`，Running 时再显示当前费率与累计机时。Stop 只在机器 live 时出现。
  v0.1 没有大预览，也没有 `Take over` 共享控制入口；Open 经依赖的同源 RPC 启动或
  恢复机器，等待 `Running`，修复桌面服务，在新标签页打开 `desktop_url`，并在可关闭的
  toast 里显示桌面密码和 `Open desktop` 链接（只接受 http/https）。弹窗被拦截时，
  流程不中止，用户用 toast 里的链接打开桌面。Stop 先做内联确认，调用 `machine.action`
  带 `stop`，永不 destroy。每种失败给一行：未连接、没有机器、启动超时、没有桌面、
  停止超时或停止失败。用 `?computer=live|reconnecting|sleeping|unreachable` 预览状态。
- **Recent** — receipt：任务标题、状态（示例 `ready` / `waiting` / `done`；真实 bot 为
  `done` / `failed`）和日期时间。Receipt 是“回来汇报”的表面；真实 bot 从 local
  transcript 派生最近 3 条回复/失败，示例 bot 仍是页内样本。
- **Upcoming** — routines：每行一个 routine，带标题、日程和开关。所有 routine 都关时，
  行上方出现一行安静的 `All routines are paused`。真实 bot 可创建每 N 分钟重复的
  routine、启停和删除；示例 bot 的行仍是示意形态。cloudHost 模式的云端调度已在
  Rayrun dev/test 环境 live 验证，生产单 bot routine E2E 已通过，routine 结果会在
  轮询后并入对话；cron/事件触发不在 v0.1。
- **Usage** — 余额、机时、本周花费。余额低于阈值时变琥珀色，下方出现低余额行；
  用 `?low-balance=1` 预览。Settings 中的低余额阈值仅本次会话生效，刷新后回到默认值；
  idle stop 尚未持久化；桌面通知是 2026-12-13 新增的 opt-in 开关（仅本次会话），只在
  页面隐藏且浏览器权限为 granted 时提示。

**Library** 对真实 bot 通过 host `library.list/read` 列出云工作区
`.rayrun/bots/<id>/library/` 里的文件：显示文件名和大小，文本/图片可预览，文件可下载；
没有产物时显示空态，刷新按钮重新拉取。示例 bot 的 Library 仍把样本产物分组为
Today / This week / Older。

**Memory** 对真实 bot 通过 host `memory.list/read` 列出
`.rayrun/bots/<id>/memory/` 里的笔记：显示文件名和大小，文本/图片可预览，文件可下载；
没有笔记时显示空态。阶段 2/3 增加合并元数据与生效状态、扫描警告、Remember this、
Expire/Supersede、导出、Pages 区（自动记忆关闭时显示 `Update pages`）、Auto memory
开关与二次确认彻底删除；不提供正文编辑。Memory 是上下文，不是证据，也不是安全边界。
详见 [`../plans/memory-skills-plan.md`](../plans/memory-skills-plan.md) §3.5/§3.10。

有内容的分区在标题旁显示条目数。库内样本的 Recent/Upcoming/Library 为空时渲染虚线块；
真实 bot 的 Recent、Library 和 Memory 显示真实空态，不放无效按钮。

### 2.4 新建 bot

`+` 打开一个小表单，不是向导：字母头像预览、**Name**、**Job, one line**、
**Instructions, optional**，然后 `Cancel` / `Create bot`。表单打开时聚焦名字字段。
默认值来自 [bot-persona.md](bot-persona.md)；没有人格选择器。表单顶部提供 Assistant /
Weekly Digest / Researcher 三个模板，点击填充 name、job 和 instructions。primary 聊天
顶部的 `Create teammate` 直接打开同一表单。同名创建在客户端先拒绝并提示从列表打开；
创建失败会回读 host roster，若 host 已提交则收养该 bot。创建后可在详情 `Edit profile`
修改头像字母和颜色。

### 2.5 Setup（设置向导）

同一浅色画布上的四个细步骤：Dependency · Rayrun · Computer · First bot。当前步骤显示
一段说明和输入；`Continue` 在当前步骤通过时启用；`Skip for now` 保留 setup 行。依赖
步骤显示已安装的云电脑插件版本（`Installed · v…` / 缺失 / 不兼容）和 Rayrun Bot host
健康（`Checking…` / `Loaded · v…` / `Not responding` 带 Retry）。Rayrun 步骤把粘贴的
API token 发给云电脑插件的同源 RPC，并显示真实余额和机器数；被拒绝的 token 得到一句
可执行提示。电脑步骤采用已有机器或经插件创建一台，可选的 DeepSeek key 作为模型
credential 传入；它说明机器会计费，且 Bots 永不 destroy 它。第一个 bot 步骤仍只是预览。

### 2.6 设置

从页脚齿轮进入：顶部标签页切换 Account（Rayrun 连接、Rayrun Bot host 健康、依赖
健康）、Usage（含低余额提醒）、Bot's computer、Updates、Appearance/language；每次
只渲染当前分区，左右方向键切换标签。Host 行显示同源健康状态，host 不响应时提供
Retry。语言行提供简体中文和 English，中文在前；选择后通过 DSH 写入
`locale.preference`，刷新后仍保留。Usage 经同源 RPC 读取云电脑插件的 `overview`：
连接时显示余额、机时和机器数，未连接时显示 `Connect Rayrun to see usage.`；token
永不进入页面。内部网络错误显示一句可执行文案，原始信息收进 Details。Back 控件
返回对话；Escape 同样。产品内左侧顶栏有一个返回 DSH Conversation 的小按钮
（ADR-022）。朴素的行加细线分隔；没有统计卡片。

### 2.7 审批（仅内联）

卡片渲染在动作停下的对话位置。聊天列表显示一个点，最新摘要说明在等什么。v0.1
**没有单独的审批页**——早先的 inbox 为贴合参考被砍掉；store 和 RPC 仍为未来视图暴露
同一个列表。

待处理卡对后台工作显示 `expires in N min`（聊天发起的显示 `waits for you`），加
`Deny` / `Allow once`。后台 TTL 每分钟减一；到零时卡片过期、失去动作，聊天列表的点、
摘要和时间跟着变。聊天发起的卡没有 TTL。过期卡变灰，显示
`Expired — the bot did not act`，没有动作。已答卡保留本地结果行，没有动作。预览的
后台卡从一分钟开始，便于观察过渡。

## 3. 与 Grok Bot 的关系

**布局参考**来自用户分享的 Grok Bot 桌面 App 截图：左列表、中对话、右详情。**设计
原则**来自 xAI 2026-09-03 的官方设计回顾
[Designing Grok Bot for a world of persistent agents](https://x.ai/news/designing-grok-bot)。
两者不能混为一谈：截图决定三栏和行密度，原则决定我们该保留、隐藏和拒绝什么。

### 3.1 采纳

- **Bot roster 是主对象，不是聊天历史。** 列表单元是长期角色，不是一次性会话。
- **Presence by default, detail on demand.** 默认显示 bot 在不在、忙不忙、是否等你；
  当前动作按需显示，不默认展开完整步骤流。
- **Transcript 是聊天记录 + 审计 + 控制面。** 委派、创建 teammate、routine、审批应是
  结构化事件，不是拼进模型自由文本。
- **能力与上下文分开。** Tools/连接器在账户层；memory/routines 属于 bot；文档要明确
  归属，代码里的 skills 归属仍需决策。
- **减法。** 新增面板或控件通过 §0.9 的测试；不要为了“可观测”把用户变成监督者。

### 3.2 有意分歧

| 维度 | Grok Bot | 我们 v0.1 | 理由 |
| --- | --- | --- | --- |
| 电脑 | 每个 bot 有自己的电脑，Status / Preview / Takeover 三级可见度 | **一人一台电脑，bots 共享**；详情只有状态行 + Open 外部 desktop；没有 Preview/Takeover | Rayrun 单机成本、共享文件/浏览器；Takeover 需要共享控制语义，v0.1 不做 |
| 协调 | Chief of Staff Bot + group chat（约 6 Bot/群） | **单 primary + 单层、串行委派**；一次一个 worker；8 worker 上限；没有 group chat/并行 | 首版先验证路由、审批与成本；group chat 需要新调度/成本模型 |
| 权限 | 文章没有讨论审批/权限；默认低监督 | **Approval-first**；typed 外部动作由本地 host 审批/执行；失败即拒绝 | 我们的安全不变量；不为了“像同事”弱化审批 |
| 执行细节 | 头像六态 + hover 当前动作；刻意不展示完整日志 | working row/通知 + 当前动作；**不默认展开完整步骤**；blocked 状态尚未做 | 采纳“presence/按需”，补“卡住”信号；不把完整日志变成监督面板 |
| 回答形式 | 内置行内卡片/widgets；异构 transcript | markdown 为主，审批/草稿/routine 卡有限；委派/创建事件还没有结构化卡 | v0.1 先保证安全与可读；卡片化按反馈推进 |
| 规模 | 约 50 Bot/账户、6 Bot/群 | 8 worker/primary；串行 | v1 的载荷/路由/成本边界，不是产品规模上限 |

### 3.3 推迟

- 头像六态动效、Preview/Takeover、group chat、多 worker 并行、事件触发 routines、
  Artifacts/Library 完整实现、50 Bot 规模。
- 这些不是“照搬”对象；只有在路由可靠性、成本模型和权限边界有证据后再做。

**不要从 Grok Bot 文章复制它的权限姿态。** 该文是设计回顾，不是权限/可靠性评估；
它没有回答审批、审计、事件触发注入等问题。我们的 approval-first 和“云电脑是安全
容器、bot 不是边界”必须保留。

## 4. 组件清单

| 组件 | 用在 | 波次 | 备注 |
| --- | --- | --- | --- |
| `AppShell` | 全部 | C1 | 三栏，详情可折叠 |
| `ChatList` | 壳 | C2 | 搜索、`+`、当前 bot、行、点、页脚 |
| `ChatRow` | 壳 | C2 | 头像、名字、摘要、时间、关注点 |
| `Conversation` | 中栏 | C2 | markdown 消息、日期分隔 |
| `ApprovalCard` | 对话 | C3 | Deny / Allow once、警告、来源、元数据 |
| `DraftCard` | 对话 | C3 | 可编辑，Discard / Send |
| `Composer` | 中栏 | C2 | 多行输入、发送、禁用原因、附件 chip（真实 bot） |
| `Notice` | 中栏 | C1 | composer 上方一行 |
| `DetailsPanel` | 右栏 | C3 | 资料、标签页 |
| `ReceiptCard` | activity | C3 | 任务、状态、时间、产物、花费 |
| `RoutineRow` | upcoming | C4 | 标题、日程、开关 |
| `ComputerRow` | 详情（底部） | C4 | 名字、状态、小缩略图、Open / Stop、费率 |
| `ComputerActivityRow` | 对话 | C3 | 迷你屏幕、bot 在做什么、View |
| `UsageBlock` | 详情 | C4 | 余额、机时、本周 |
| `NewBotForm` | newbot | C2 | 名字、职责、指令、字母头像 |
| `SetupWizard` | setup | C4 | 四个细步骤 |
| `SettingsPage` | settings | C4 | account/usage/appearance |

## 5. 文案表（`locale/en.json` 的源）

| Key | English | 中文 |
| --- | --- | --- |
| `list.search` | Search | 搜索 |
| `list.newBot` | New bot | 新建 Bot |
| `attention.needs` | needs attention | 待你处理 |
| `attention.unread` | unread | 未读 |
| `attention.working` | working | 工作中 |
| `approval.title` | Needs approval | 需要审批 |
| `approval.allowOnce` | Allow once | 仅批准这一次 |
| `approval.deny` | Deny | 拒绝 |
| `approval.waits` | waits for you | 等你处理 |
| `approval.expires` | expires in {n} min | {n} 分钟后过期 |
| `approval.expired` | Expired — the bot did not act | 已过期——Bot 没有执行 |
| `approval.irreversible` | This can't be undone. | 此操作无法撤销。 |
| `approval.outside` | This shares data outside your computer. | 这会把数据发到你的电脑之外。 |
| `approval.originChat` | From this chat | 来自本对话 |
| `approval.originBackground` | From a routine | 来自定时任务 |
| `approval.riskOutside` | Outside your computer | 离开你的电脑 |
| `approval.riskIrreversible` | Can't be undone | 无法撤销 |
| `draft.send` | Send | 发送 |
| `draft.discard` | Discard | 丢弃 |
| `details.recent` | Recent | 最近 |
| `details.upcoming` | Upcoming | 即将进行 |
| `routine.paused` | All routines are paused. | 所有日程都已暂停。 |
| `routine.every` | Every {minutes} min | 每 {minutes} 分钟 |
| `routine.origin` | Scheduled routine | 定时任务 |
| `routine.add` | New routine | 例行任务 |
| `routine.create` | Create routine | 创建日程 |
| `routine.remove` | Remove | 删除 |
| `routine.costHint` | A due run may wake a stopped computer and incur machine-hour charges. | 到期运行可能会唤醒已停止的电脑，并产生机时费用。 |
| `details.computer` | Computer | 电脑 |
| `details.usage` | Usage | 用量 |
| `computer.live` | live | 在线 |
| `computer.reconnecting` | reconnecting… | 正在重连… |
| `computer.sleeping` | sleeping | 休眠 |
| `computer.unreachable` | Couldn't reach the computer. | 连不上电脑。 |
| `computer.burnLine` | Running now · {rate}/h · {hours} machine-hours to date | 正在运行 · {rate}/小时 · 累计 {hours} 机时 |
| `notice.recovering` | The bot host is restarting. This conversation resumes on its own. | Bot host 正在重启，这个会话会自动恢复。 |
| `notice.sleeping` | Computer is sleeping. Open it in the cloud-computer plugin to wake it. | 电脑正在休眠。打开云电脑插件即可唤醒。 |
| `cost.low` | Balance is low — top up in the Rayrun console. Stop is safe; destroy is not. | 余额偏低——去 Rayrun 控制台充值。停机会保留磁盘，销毁不会。 |
| `cost.lowShort` | Balance low | 余额偏低 |

审批和 key 文案绝不含玩笑；每个错误行都有一个下一步动作。

## 6. 视觉系统

两个锚点：参考截图决定布局（§1–§3）；rayrunos.com 决定观感。2026-11-12 从 Rayrun 站点
和文档采集：白色画布、很浅的灰色面板、细灰边框、深蓝主按钮、蓝色链接和激活胶囊、
深蓝终端表面、蓝色几何 logo 标志，以及加粗的 CJK 友好标题。

| Token | 值 | 用途 |
| --- | --- | --- |
| `bg` | `#ffffff` | App 画布 |
| `list` | `#f7f8fa` | 聊天列表、详情面板 |
| `main` | `#ffffff` | 对话画布 |
| `card` | `#ffffff` | 审批、草稿、receipt 卡 |
| `text` | `#0f172a` | 主文字（slate/navy） |
| `muted` | `#5b6472` | 次级文字 |
| `faint` | `#8a93a3` | 时间戳、提示 |
| `border` | `#e4e8f0` | 卡片和控件边框 |
| `border-soft` | `#eef1f6` | 列表分隔 |
| `primary` | `#0e2050` on `#ffffff` | 主按钮、发送、开关 |
| `accent` | `#1d4ed8` | 链接、激活行、标签页 |
| `accent-soft` | `#eaf1fd` | 选中的聊天行 |
| `success` | `#15803d` | 完成 / 工作中 |
| `attention` | `#b45309` on `#fff7e6` | 需要关注、警告 |
| `danger` | `#b42318` on `#fff5f4` | 拒绝、不可逆警告 |
| `brand` | `#003d9b` | 仅官方 Rayrun logo 标志 |

规则：浅灰面板上的白色卡片；深蓝主控件；蓝色只用于链接、选中行和标签页；琥珀色只用于
警告；一种边框粗细和一种阴影层级；圆角 12 px 卡片 / 9 px 控件；不用渐变或彩色面板。
品牌：使用官方 Rayrun logo——rayrunos.com 页眉里的 lucide **Boxes** 标志，颜色
`#003d9b`，加“Rayrun Bot”字标。Mockup 内联该官方标志；favicon 变体（蓝色圆角方块、
白色标志）保存在 [`docs/mockups/rayrun-logo.svg`](../mockups/rayrun-logo.svg)，用于
打包。绝不重画或改风格；它是品牌蓝唯一出现的地方。字体：系统字体栈，带
`PingFang SC` / `Microsoft YaHei` 回退；正文 14 px、UI 标签 13 px、页面标题 18 px。
动效 120 ms；尊重 `prefers-reduced-motion`。v0.1 仅浅色；深色跟随 DSH（可用时）。

## 7. 无障碍与响应式

- 键盘：搜索 → 行 → 对话 → 审批按钮；焦点可见；Escape 关闭表单。打开新建 bot 表单时
  聚焦名字字段；创建 bot 后聚焦 composer。
- 审批变化用 `aria-live="polite"` 播报；倒计时静默。
- 对比度 ≥ 4.5:1；点始终配可访问标签。
- 三栏 ≥1120 px；详情在下面折叠；列表在 900 px 以下折叠。v0.1 没有移动原生布局。

## 8. v0.1 之外

语音输入/聊天、群聊、X Chat、移动布局、共享 bot、bot 模板和市场、Vault/Secure Form、
bot 邮箱、Auto Review 规则和“Always allow”（v0.2）、primary bot check-in、bot-to-bot
交接卡（v0.2 候选，见 [inspiration.md](../research/inspiration.md)）、头像上传或生成、
人格预设、自定义主题、链接之外的产物预览，以及 Enter/Escape 之外的键盘快捷键。
