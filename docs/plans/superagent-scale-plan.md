# Superagent 规模计划：50 bots / 6 per group

> 状态：2026-11-29，**Proposed**。本文是规模方向与工程设计，不是实现状态承诺。
> 实现状态以 [`../12-status.md`](../12-status.md) 为准；v1 的 primary/单层委派边界见
> [ADR-023](../adr/architecture-decisions.md#adr-023)。
>
> 规模参照：Grok Bot 官方设计回顾给出的约 **50 bots/账户**、**6 bots/group chat**。
> 这组数字是产品方向的参照，不是已承诺的 SLA，也不代表当前实现已经支持。

## 1. 结论

当前架构不能直接承载 50 bots / 6 per group。**8 人上限只是表象**；真正缺的是：

1. **分组数据模型**：group、lead、成员、group session；
2. **计算分片**：per-group machine（或机器池），不再让所有 bot 挤在一个全局串行 host；
3. **并发调度**：每个 group 有队列、并发槽位、公平性和背压；
4. **两级协调**：账户 primary → group lead（≤8）→ 组内成员（每组总 6，含 lead），而不是一个 primary 直接管理 50 个；
5. **Group chat 语义**：共享组上下文，但每个 bot 保留自己的 memory；
6. **成本、审批、审计**按 group/bot 归因和限流。

**不要先把 `DELEGATION_MAX_WORKERS` 从 8 改成 50。** 这会把 prompt 选择、64 KiB payload、
单队列头阻塞和成本问题一起放大。

## 2. 当前架构限制

| 限制 | 事实 | 影响 |
|---|---|---|
| 一人一台共享电脑 | `00-product-direction.md` 的产品原则；`02-bot-model.md` 明确 bots 共享云电脑 | 50 bots 共享一台机器，group 并发时 CPU/内存/会话互相影响 |
| 一个常驻 host、全局串行 | `cloud-host/lib/host.mjs` 的 `processNext` 一次处理一个 task；`cloud-host-runtime.js` 固定一个 `bot-host` runtime | 一个长任务会阻塞其他 group/bot；不能靠“多建 bot”获得并发 |
| 单 primary + 最多 8 worker | `lib/superagent.js` 一个 primary；`DELEGATION_MAX_WORKERS=8`；task payload 64 KiB | 50 个 bot 无法同时进入 primary prompt；当前 8 是 v1 的串行/载荷边界 |
| 无 group 模型 | 只有 bot roster、session、routines；没有 group、group session、group chat | 不能表达 6 人组、组共享上下文、group lead |
| 单机文件控制通道 | inbox/outbox/projection 走 `rayrun_files`，单文件 RTT 成本高 | 多 bot/多 group 的 attach 和状态同步会放大 RTT |
| 无按 bot/group 成本归因 | 只有账户级余额/机时；`cost.byBot` 未实现 | 50 bots + routines 无法做预算和公平性 |
| 审批按 primary/本地 action | 本地 executor 是权威（ADR-019）；没有 group/machine 级路由 | 多组并发审批会混在一个对话，来源和归属不清 |

## 3. 计算拓扑选择

| 方案 | 机器数 | 并发能力 | 成本 | 判断 |
|---|---:|---|---:|---|
| 一人一台，所有 bot 共享 | 1 | 很低；全局串行或少量并发 | 低 | 只适合“50 个大多空闲”；不满足 group 并发 |
| **每组一台** | 约 8（8 groups × 6） | 每组 1–2 个并发 turn | 中 | **推荐 v2 起点**；group 亲和、故障隔离、成本可控 |
| 每 bot 一台 | 50 | 高，接近 Grok 的 per-bot computer | 高 | 完整 Grok parity；对“用户自付”产品太贵 |
| 共享机器池 | 4–8 | 动态调度 | 中高 | 更省机器，但调度、迁移、group 亲和复杂，后做 |

**推荐**：先做 **per-group machine**。一个 group 的成员共享一台机器，账户 primary/group
lead 不额外独占机器；如果控制面需要，可把 primary 放在其中一个 group 机器上。这样
8 组约 8 台机器，而不是 50 台。

拓扑是一个产品决策：一旦采用 per-group machine，就**偏离“一人一台电脑”**，必须更新
`00-product-direction.md`、定价/成本叙事和 ADR。

## 4. 必需变更

### 4.1 数据模型

- 新增 group 对象：`id`、`name`、`leadBotId`、`memberIds`（≤5；加 lead 共 6）、`machineId`、
  `workspace`/共享上下文、`createdAt`。
- Group session/transcript：group chat 的共享时间线；成员自己的 bot session 继续存在。
- Bot 增加 `groupId` 和 `computerId`（由 host 解析，客户端不传原始路径）。
- Group lead 是普通 bot 的角色，不新增 `bot.json` 字段；与 primary 一样由 host 记录。
- 迁移：现有账户默认进入一个 group；现有 8 worker 上限改为“每组 6 bots（含 lead）+
  账户最多 8 个 group lead”，而不是账户总 worker 8。

### 4.2 调度与并发

- 每 group 一个队列；每个 host 增加受控并发槽位（初始 1–2，按机器规格实测调整）。
- 公平调度：一个 bot/group 不能长期饿死其他 group；设置 queue cap、deadline、退避。
- 背压：模型 API、Rayrun API、文件控制通道都有速率上限；拒绝/排队要有可见状态。
- 任务幂等和恢复仍按现有 delegation record/outbox；group 级别增加恢复记录。
- 不允许无人值守的无限重试；失败关闭。

### 4.3 两级协调与 group chat

- 账户 primary 只看到 **≤8 个 group lead**；group lead 看到 **≤5 个成员**（加自己共 6）。
  这样约 50 bots（1 primary + 8×6）不需要一次性进入一个 prompt，复用当前 8 人/64 KiB 的边界。
- Group chat 是共享会话：组内成员可以收到任务、回传结果；每个 bot 保留自己的 memory，
  不把组上下文合并进所有 bot 的长期记忆。
- 消息/事件必须由 host 生成来源（bot id、group id），不能只靠模型文本；group 内不允许
  自由 bot-to-bot 私聊或越组 handoff。
- 审批按 group/machine 路由；用户能在 group 对话看到“谁提出的”，本地 executor 仍是
  唯一执行者。

### 4.4 机器与 runtime

- Group→machine 映射；host 支持多机器、多 runtime，每台机器独立 projection、更新、
  heartbeat、恢复。
- 机器生命周期：创建/启动/停止/复用；idle 只 stop/pause，**永不自动 destroy**。
- 机器池/配额：避免 50 bot 触发 50 台机器；默认 per-group，按需扩容。
- 凭据：每台机器用 Rayrun credential injection；token 不进入 client/日志/workspace。
- 更新：滚动更新 host assets；group 任务不应被中途重启；仍按现有“等待空闲”语义。

### 4.5 UI 与本地状态

- Group 列表、group chat、成员列表、group lead 指示；50 bot roster 支持搜索/虚拟化/分页。
- Presence 统一到 bot/group 状态：idle/thinking/working/waiting/blocked/done；
  详情按需展开，不默认展示完整执行日志（见 Grok 设计回顾）。
- 审批卡按 group 展示来源；Cost/Usage 按 group/bot 归因。
- 本地 state 的 `bots.list` 不能一次返回 50 个完整定义 + sessions；需要分页/摘要；
  group/roster 的读取要有缓存和失败状态。

### 4.6 审批、安全与配额

- 50 bots 共享账户级工具时，权限面显著扩大；**group/machine 不是安全边界**。
- 审批仍由本地 host 决策/执行；机器动作按目标 machine 校验；group 只影响展示和路由。
- 自动创建 worker 在 group 内受 6 人上限和账户 group 数上限约束；需要保留名/secret
  检查和审计。
- 按 group/bot 设置并发、token/费用、任务时长上限；超额失败关闭并给可见提示。
- 不引入遥测；本地日志/指标默认不外发。

### 4.7 Routines 与事件

- 50 bots 的 routines 需要集中 scheduler、抖动、配额和 group 级公平性；当前本地/云
  scheduler 的 interval 模型不够。
- 事件触发（PR、issue、webhook、Slack）需要平台 ingress 和安全设计；不在本计划首版。
- 任何外部触发都必须经过审批边界；不能因为“自动触发”绕过 typed action。

## 5. 性能目标与验证

先定义 workload，再谈“高性能”：

- 50 bots、8 groups、每组 6；10% bot 活跃；至少 6 个 group 同时有 turn；突发 20 个任务。
- 指标：p50/p95 排队时间、attach、turn 墙钟、审批延迟、host CPU/内存、每机器并发、
  每 100 turn 成本、失败恢复率。
- 建议 gate（需实测校准）：
  - 单 group p95 排队 < 2s；
  - 不出现一个 bot/group 长期饿死其他 group；
  - 单机并发不超过 CPU/内存安全线；
  - 超预算/超并发失败关闭且可见；
  - host 崩溃不重复 worker 副作用。
- 先 fake agent 压测，再 Rayrun live；测试机记录后 destroy。实时数字不写进营销页。

## 6. 分阶段

**阶段 0 — 决策 + ADR**

- 新增 ADR（下一个可用编号，ADR-024）：per-group machine、两级 hierarchy、group chat
  语义、账户级工具权限、成本模型。
- 更新 `00-product-direction.md` 的“一人一台电脑”原则和定价叙事；这是产品决策，
  不能只改代码。

**阶段 1 — Group 数据 + UI + 机器映射**

- `groups.json`、每组 6（含 lead，member ≤5）、group session/transcript、group→machine 映射。
- UI group 列表/组聊天/成员；50 bot roster 搜索/虚拟化。
- 先每组串行 1 个 turn；验证 group 隔离、审批、成本。

**阶段 2 — 并发 + group chat**

- 每 group host 并发槽位、公平队列、背压、deadline。
- Group chat 路由、host 生成来源、共享 transcript、成员 memory 保持独立。
- 8 groups × 6 bots 的 fake 压测，再做 live。

**阶段 3 — 两级 hierarchy + 成本/审批**

- 账户 primary → 8 group leads → 每组 6（含 lead）；审批按 group/machine 展示和路由。
- per-group/bot 用量、预算、并发上限；旧账户迁移到一个 group。
- 验证 50 bots 账户的 p95 和成本。

**阶段 4 — routines/事件与规模验证**

- 集中 scheduler、抖动、配额；事件触发需要平台 ingress 后再做。
- 种子用户验证后决定是否继续扩容。

## 7. 非目标与风险

**非目标（本计划首版）**

- 每 bot 一台电脑（Grok 完整 parity）——成本过高，先 per-group。
- 多 group 并行无限扩容；先受控并发。
- 事件触发、webhook、Slack 集成。
- 群聊自由 bot-to-bot handoff、越组私聊。
- 完整可审计的全量 transcript 默认展示。

**风险**

- per-group machine 改变“一人一台”的成本/产品承诺，需要定价和文档同步。
- 组内 6 bot 同时调用模型可能触发 provider 速率/成本问题，必须有并发和预算上限。
- 50 bots 的本地 state/UI/文件控制通道仍是性能风险，需要分页、缓存、批量文件操作。
- Group chat 增加 prompt 注入和身份伪造面；host 必须生成来源和审批，不依赖模型自述。
- 当前 v1 的 8 上限/单 primary/单机假设是 ADR-023 的边界；本计划必须新 ADR，不是
  调大常量。

## 8. 证据与参考

- Grok Bot 官方设计回顾：<https://x.ai/news/designing-grok-bot>（x.ai 对自动访问返回
  403；全文转载见
  <https://skyao.net/learning-personal-agent/docs/grok-bot/sources/official/2026-09-03-designing-grok-bot/>）。
- 二次分析：
  <https://raw.githubusercontent.com/Quriosity-agent/articles/refs/heads/main/2026-09-03/2026-09-03-xai-grok-bot-persistent-agent-design-en.md>
- 本仓库的实现限制：`packages/dsh-rayrun-bots/cloud-host/lib/host.mjs`、
  `lib/cloud-host-runtime.js`、`lib/superagent.js`、`lib/sessions.js`；
  `docs/00-product-direction.md`、`docs/02-bot-model.md`、`docs/12-status.md`。
- 相关审核：[`../research/superagent-review-2026-11-29.md`](../research/superagent-review-2026-11-29.md)。
