# Superagent 流程审核（UX + 产品）

> 状态：2026-11-29。审核基线：`main` `cb78adc`；npm `alpha` 为 `0.1.1-alpha.4`，不含
> v1.1/v1.2；beta/stable 未发布；A11 未闭合。本文是独立审核报告，不是实现状态
> 事实源；状态以 [`../12-status.md`](../12-status.md) 为准。
>
> 方法：两份只读审核（UX、产品/策略），未修改代码、未运行 Rayrun live 测试。证据来自
> 代码、`docs/12-status.md`、`docs/plans/superagent-plan.md` 和截图
> `/tmp/bot/ui-create-refresh.png`、`/tmp/bot/worker-superagent-chat.png`（临时文件，
> 不入库）。

## 1. 总体 verdict

**保留方向，先补控制面，再发 beta。**

- **成立**：可见 primary、单层委派、host fallback、崩溃恢复、审批由 host 生成、
  本地 fail-closed 执行、worker 聊天镜像，是当前最扎实的部分。
- **没有发现 P0 安全漏洞**。自动创建 worker 不新增容器外权限，也不碰凭据/审批；
  风险主要是治理、信任和控制面，不是提权。
- **不建议**现在把“自动创建 + 无匹配时自行扩编”直接作为 beta 主卖点。beta 可以先
  只允许“用户明确要求时创建”，或限制在小 cohort；这不是推翻自动创建，而是分阶段
  暴露风险。

## 2. P0：beta 门

| # | 问题 | 证据 | 影响 | 建议 |
|---|---|---|---|---|
| 1 | **自动创建的 worker 无管理面** | 客户端没有 `bots.delete`；Details 不显示 instructions；`index.js:148-155` 有 delete RPC 但 UI 不可达；plan 写“用户可删除”（`superagent-plan.md:452`） | primary 可自动扩编到 8 个持久 teammate，用户无法查看/编辑指令，也无法撤销；承诺与 UI 不符 | worker 详情加 **View instructions / Edit / Delete**；删除必须用户确认；primary 继续不可删除；补页面测试“创建→查看→编辑→删除→primary 受保护” |
| 2 | **手动建 bot 绕过 8 个上限，可锁死 primary** | `bots.create` 没有数量上限；`delegationFor` 在 worker >8 时直接抛错（`cloud-host-runtime.js:148`），发生在任何发送之前；客户端无删除入口 | 第 9 个 worker 后，primary 的每一条消息都以 `E_INTERNAL` 失败；已有 10+ bot 的账户升级后直接撞上 | 在 `bots.create` 统一执行 8 worker 上限；超限账户不要整回合失败，改为“本轮禁用委派、primary 直接回答”并给迁移指引 |
| 3 | **产品文档/ADR 与实际默认行为冲突** | `00-product-direction.md:50,138` 写 v0.1 不做主 bot 编排/bot handoff；`02-bot-model.md:197`、`roadmap.md:83-84` 同义；但代码启动即 ensure primary（`index.js:769-784`）；ADR 只到 022，没有 superagent 条目 | 产品唯一方向文档说“不做”，默认代码却对所有账户做；beta 范围、卖点和支持口径会摇摆，也缺决策记录 | 新增 **ADR-023**（primary/委派/自动创建/审批汇总/安全边界/非目标），同步修 `00`、`02`、`roadmap`；如果 beta 以 Superagent 为卖点，再同 commit 更新营销页 |

## 3. P1：beta 前应解决

| # | 领域 | 问题 | 证据 | 建议 |
|---|---|---|---|---|
| 1 | **委派进度** | primary 两轮都 `visible:false`；UI 只有 `Working…`，composer 禁用，deadline 最长 10 分钟 | `host.mjs:645,711`；`host.mjs:35`；`client.js:3205,3274,3285` | 至少写确定性进度 “Superagent is working with Writer…”；worker 行标 working；评估取消/排队 |
| 2 | **作者身份** | worker 聊天把 Superagent 的 task 渲染成用户自己的右对齐气泡；唯一线索是 10.5px chip；名字写死 “Superagent”，primary 改名后错误 | `client.js:1063-1069,3216-3230`；`sessions.js:705`；截图 `/tmp/bot/worker-superagent-chat.png` | 改为独立 inbound-delegation 行/卡，显示 “From {primaryName} to {workerName}”；delegation 带 primary 身份 |
| 3 | **宿主通知** | `Created teammate …` 被拼进模型文本，按普通 markdown 渲染 | `sessions.js:933`；`client.js:3246-3256`；截图 `/tmp/bot/ui-create-refresh.png` | 新增结构化 `kind:'notice'`（code + data），客户端本地化并以系统样式渲染，不拼进模型正文 |
| 4 | **审批来源** | worker proposal 的 origin 是 `chat`，卡片只显示 “From this chat”，没有 worker 名；卡片每次 sync 被移到线程末尾；提示用原始 `rayrun.machine.stop` | `proposal.mjs:86`；`client.js:3120,1448`；`host.mjs:665` | proposal 带 `sourceBotId/sourceBotName`；卡片显示 “via Writer”；提示本地化；卡片锚定在对应消息附近 |
| 5 | **自动扩编治理** | 两种触发都自动创建；没有 `createdBy`/reason；没有角色去重/预算检查；instructions 只靠 prompt 不写 secrets，host 不检查；名字可伪装成 “Superagent/System” | `superagent-plan.md:440`；`host.mjs:121-169`；`sessions.js:933`；`rayrun-runtime.js:93` | 保留“不新增审批卡”，但补：非空 reason 并展示；`createdBy: superagent` badge；保留名拒绝；secret pattern 拒绝；一键撤销；beta 先 explicit-only 或软配额 |
| 6 | **升级/首启心智** | `ensurePrimary` 启动和 `bots.list` 时自动创建 primary；客户端默认选中 primary；老用户原有常用 bot 变 worker，没有解释；新用户直接进入未配置 Rayrun 的 primary 聊天，setup 只在侧栏 | `index.js:769-784,96`；`client.js:1387-1390,1810,2942`；`superagent.js:42` | 首次创建 primary 时解释“主 Bot，已有 bot 成为 teammate”；未连接/无机器时在 primary 聊天显示 setup banner 或自动打开 setup；文案改“每个 DSH profile 一个 primary” |
| 7 | **路由可靠性** | live 只验证过单个 worker；多 worker 路由未验证；模型可能不委派、错派、或重复创建相似 worker | `superagent-plan.md:8`；`12-status.md:907`；live 证据只有 file-writer/单个 `api-docs-maintainer` | beta 前做 2–4 worker 矩阵（清晰匹配、模糊、应直答、非法目标）；记录 target/纠正；不承诺“自动最优路由” |
| 8 | **成本/延迟** | 单样本委派链 6.2–7.1s vs 直答 1.8s；无 token/usage；按 bot 花费归因未实现 | `12-status.md` re-deal 条目 | 记录成本；给自动创建/委派设每轮上限；不宣传“更快/更便宜” |
| 9 | **加载/失败态** | `bots.list` 失败时保留空 preview，最终显示 “No bots yet” + Create；host down 只在 Settings 报告 | `client.js:2199-2206,3819-3825,3761` | 增加 rosterLoading/rosterError；loaded 前不渲染 Create；提供 Retry |
| 10 | **镜像完整性** | 只镜像 task + 最终 reply；worker 本地忙时跳过且不提示；不含中间 transcript | `sessions.js:693-699,917`；plan v1.2 限制 | 镜像失败给可见提示/重试；后续再做完整 transcript/只读审计 |
| 11 | **发布时序** | npm `alpha.4` 不含 v1.1/v1.2；只有 checkout 有；A11 仍 Open；plan 标 “Implemented” | `12-status.md:11-15`；`v0.1-acceptance.md:62,169` | beta 前 bump 并发 prerelease；从干净 `DSH_HOME` 安装发布产物跑委派/自动创建/审批/合盖；A11 后再 stable |

## 4. P2 / quick wins

- snippet 去 markdown（`Worker replied: **WORKER_DO…`，`client.js:1555`）。
- Primary 徽标加解释/aria；新审批写 `state.live`；muted 对比度从约 2.9:1 提到 4.5:1。
- Continue 按钮会把 `approval.continuePrompt` 作为用户气泡发出去，像系统提示泄漏；
  改成 chip/按钮状态。
- Worker 详情加 “Teammate of Superagent” 和打开 primary 的入口。
- 空态/错误文案去开发者语言；`Created teammate` 去 JSON 引号、补 locale。
- DSH 自己的 “Get started” 弹窗会盖住首次创建内容；这是 beta 引导风险，不是 Bots
  代码缺陷。
- 产品叙事明确：一次一个 worker、串行、下一轮生效、routine 不委派、审批后需重新
  委派、cloudHost 不上传本地 workspace；不要宣传“workspace 委派”。

## 5. 做得好的地方

- host fallback、worker crash recovery、总结阶段 kill host 只补总结，均有 live 证据。
- delegated approval 的 Deny+Continue、approve+本地执行已 live；本地 executor 仍是
  唯一执行者。
- 自动创建 worker、roster 刷新、worker 聊天镜像都有真机/页面证据；问题集中在控制面、
  可见性和信任，不是底层执行。

## 6. 需要产品回答

1. 自动创建的 beta 范围：保留两种触发，还是先 explicit-only / cohort？
2. worker 聊天是审计镜像，还是用户可继续对话并让 primary 感知？
3. 审批卡是否必须显示来源 worker？
4. host 文本用结构化 code 由客户端本地化，还是接受英文 fallback？
5. primary 改名后，镜像 chip 用当前名字还是固定 “Superagent”？
6. 第 9 个 worker：拒绝，还是允许但 primary 直接回答？已有 10+ bot 如何迁移？
7. 默认 primary 是否适用于所有账户？需要 ADR 明确。

## 7. 建议的下一步

**Beta gate**

1. worker 查看/编辑/删除 + 统一 8 上限 + 超限优雅降级。
2. ADR-023 + 修 `00/02/roadmap` + 发布叙事；不要把“完整可审计/总是自动委派”写进
   beta。
3. 委派进度至少一行；审批来源显示 “via Writer”；加载/失败态。
4. 自动创建加 `createdBy` badge、reason、保留名/secret 检查；beta 先 explicit-only
   或 cohort。

**Beta 之后**

- 多 worker **串行**委派（不是并行）、worker 跟进/Thread Subscription、完整审计、
  routine primary 委派、成本归因。

**发布建议**

- 当前 `main` 的新功能尚未上 npm；不建议直接把“自动创建 + 全自动团队”作为 beta
  主卖点。可发 `0.1.1-beta.1`，但把“无匹配时自行创建”限制为 explicit/cohort，或
  明确标注 controlled preview。
- A11 key 清理仍是 stable 前置；beta 可先带已知限制发布。

**种子指标**：首个 bot 成功率、委派成功率/错派率、自动创建率、编辑/删除/撤销使用、
审批理解率、首响应时间、委派链成本、失败恢复率。

## 8. 修复进展（2026-11-29）

- **P0 worker 控制面/上限**：已实现并验证。`bots.create` 第 9 个 worker 返回 409
  `E_BOT_LIMIT`；已有 >8 worker 的账户降级为“禁用委派、primary 直接回答”，不再整
  回合失败；worker 详情显示 instructions、Edit teammate 和 Delete bot（primary
  不可删除）。本地 DSH smoke 覆盖 8 worker、第 9 个被拒、删除与回退；截图
  `/tmp/bot/worker-management.png`、`/tmp/bot/worker-management-after.png`。
- **Teammate 重命名（2026-11-30，issue #8）**：worker 详情新增 Edit teammate
  （name/label/instructions，`bots.update`）；本地 `bot.json` 是权威，云端
  `/workspace/.rayrun/bots/<id>/bot.json` 是 routine 单向镜像。页面 smoke 见
  [`../12-status.md`](../12-status.md) §3.1。
- **P0 文档/ADR**：新增 ADR-023（primary 单层串行委派、自动创建边界）；同步
  `00-product-direction.md`、`02-bot-model.md`、`plans/roadmap.md` 与 ADR 登记册。
- **P0 UI 设计文档**：`design/ui-design.md` §3 从“照搬参考截图”改为
  Adopt / Diverge / Defer；README 的 “watch and take over” 改为“需要时打开”。
- **P1 审批来源（2026-11-30）**：已实现。cloud host 在 delegated proposal 中写入
  host 生成的 `source: {botId,name}`；本地 schema 校验并把 source 绑定进 action
  hash；卡片显示 `via Writer`，不再显示误导性的 `From this chat`。测试与页面
  smoke 见 [`../12-status.md`](../12-status.md) §3.1。
- **P1 委派进度（2026-11-30）**：已实现。cloud host 在委派开始时向 primary outbox
  写 `running+progress`，本地 session 暴露 `progress`，working 行显示
  `Working with <worker>…`；live 页面见 [`../12-status.md`](../12-status.md) §3.1。
  UI 5s 轮询、取消/排队和 worker 行 presence 仍未做。
- **P1 加载/失败态（2026-11-30）**：已实现。roster 有 loading/loaded/error；
  `bots.list` 失败时保留已有 roster、显示错误与 Retry，不落到 `No bots yet` +
  Create；host 未就绪时也不渲染 New bot。页面 smoke 见
  [`../12-status.md`](../12-status.md) §3.1。
- **P1 自动扩编治理（2026-11-30）**：已实现。自动创建的 worker 记录
  `createdBy`/`reason`；cloud host 与本地 host 拒绝保留 id/name 和 secret-like
  定义；详情显示 Created by + reason。保留“用户明确要求”和“无匹配 worker”两种
  触发（产品决定）；页面 smoke 见 [`../12-status.md`](../12-status.md) §3.1。
- **P1 作者身份与结构化通知（2026-11-30）**：已实现。worker 聊天把委派渲染为
  inbound “From <primary> to <worker>” 行（primary 名来自本地 bot store，不写死
  “Superagent”）；teammate 创建/失败以结构化 `notices` 系统样式显示，不再拼进
  模型正文。页面 smoke 见 [`../12-status.md`](../12-status.md) §3.1。
- **Issue #9 / agent 侧 teammate 更新（2026-11-30）**：primary 可用
  `rayrun-update-bot` 更新 worker 的 name/label/instructions；cloud host 校验
  目标/保留名/secret，本地 host 再校验并应用；下一轮 roster 使用新名。live 见
  [`../12-status.md`](../12-status.md) §3.1。
- **P1 升级/首启心智（2026-12-01）**：已实现。primary 首次打开显示一次性说明；
  未连接/无电脑显示 setup 横幅；>8 worker 显示委派关闭。`Got it` 经
  `bots.dismissPrimaryIntro` 把 `introSeenAt` 写进 `superagent.json`，刷新后不
  复现。页面 smoke 见 [`../12-status.md`](../12-status.md) §3.1；DSH 自身的
  `Get started` 弹窗仍可能盖住横幅，是 Harness 引导层。
- **P1 镜像完整性 / 路由（2026-12-01）**：worker 本地忙或镜像写入失败时，primary
  回复带结构化 notice；委派期间 worker 行显示 working。4 worker 路由矩阵 live：
  明确路由命中、直答不委派、歧义委派、未知目标不委派。见
  [`../12-status.md`](../12-status.md) §3.1。
- 仍未完成：presence 六态、其他结构化 transcript event、beta 发布。多 worker
  并行、group chat 仍不做。
