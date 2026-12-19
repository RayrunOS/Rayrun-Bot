# Rayrun Bot 文档索引

> 本文件只做导航与约定，不复制项目状态、验收读数或版本号。
> 状态入口：[`12-status.md`](12-status.md)。根 README 是产品页：是什么、给谁、
> 最短安装路径，以及今天能与不能做什么的短述。短述与 12-status 冲突时以 12-status 为准。
> 工程指令：`../CLAUDE.md`。
> 交付物：本仓库维护 **DeepSeek Harness 插件**（`packages/dsh-rayrun-bots`）和
> **Rayrun Bot App/安装包**（`apps/rayrun-bot-desktop`）两种交付物；bot 行为以插件为
> 唯一源代码，App 只消费构建产物（ADR-025）。

## 1. 真相源与入口

| 入口 | 负责什么 |
| --- | --- |
| [`../README.md`](../README.md) | 英文产品页。安装和能力短述不替代 12-status |
| [`../README.zh-CN.md`](../README.zh-CN.md) | 中文产品页，与英文同一 commit 更新 |
| [`12-status.md`](12-status.md) | 实现状态的唯一事实源：今天有什么、缺什么、验证到哪一步 |
| [`00-product-direction.md`](00-product-direction.md) | 产品方向：定位、目标用户、v0.1 范围与产品决策 |
| [`01-system-architecture.md`](01-system-architecture.md) | 技术基线：分层、边界、信任模型 |
| [`06-local-state.md`](06-local-state.md) | 本地状态目录、机器布局、原子写与权限 |
| [`07-security.md`](07-security.md) | 安全目标与威胁模型 |
| [`08-integration.md`](08-integration.md) | 依赖契约与 Rayrun 平台需求 |
| [`09-deployment.md`](09-deployment.md) | 安装、运行、配置与故障处理 |
| [`version-matrix.md`](version-matrix.md) | DSH × 依赖 × Rayrun Bot 的兼容范围与已验证组合 |
| [`11-dsh-rayrun-computer-issues.md`](11-dsh-rayrun-computer-issues.md) | `dsh-rayrun-computer` 的契约、错误、API 与安全问题登记 |
| [`plans/mvp-plan.md`](plans/mvp-plan.md) | v0.1 范围、验收任务、工作分解 |
| [`plans/desktop-installer-plan.md`](plans/desktop-installer-plan.md) | v1.0 B1 桌面安装器：D-S1a、安装器 MVP、首启与更新计划（未实现） |
| [`plans/native-shell-plan.md`](plans/native-shell-plan.md) | ADR-024 普通人版原生壳（交付物 2）：架构、spike、安装器与验收（spike 进行中，S0/S1 通过，S2 壳侧已接入） |
| [`plans/memory-skills-plan.md`](plans/memory-skills-plan.md) | 记忆/Skills 与平台 Agent State 契约（阶段 1 已实现；阶段 2 只读契约、expire/supersede sidecar 写入、元数据/操作 UI、pages 只读展示、两路轻量召回、Remember this、secrets/PII 扫描脱敏、结构化导出与 fake-layer 评测基线已实现；阶段 3 非条件项（2026-12-19）已实现：彻底删除/tombstone、每 bot opt-in 自动 retain、pages 随 retain 或手动刷新更新；Hindsight 评估计划已写未启动，向量/图检索、可选 backend adapter、Skills 与平台契约未实现） |
| [`plans/vault-plan.md`](plans/vault-plan.md) | 保险库 / model-invisible 联合设计方案（Proposed） |
| [`adr/architecture-decisions.md`](adr/architecture-decisions.md) | 未决架构决策与 ADR 登记 |
| [`../CLAUDE.md`](../CLAUDE.md) | 编码 agent 的工程指令；不放状态 |

## 2. 文档地图

| 分类 | 文档 | 负责什么 |
| --- | --- | --- |
| 产品与方向 | [产品方向](00-product-direction.md)、[路线图](plans/roadmap.md)、[FAQ](faq.md) | 定位、目标用户、v0.1 范围、里程碑与用户常见问题 |
| 技术基线 | [系统架构](01-system-architecture.md)、[安全](07-security.md)、[本地状态](06-local-state.md) | 分层、边界、状态布局、威胁模型 |
| Bot 与云端 | [Bot 模型](02-bot-model.md)、[云端 bot runtime](04-cloud-host.md)、[审批](05-approvals.md) | bot 定义、队列/session、审批语义 |
| 客户端与设计 | [客户端设计](03-client-design.md)、[UI 设计](design/ui-design.md)、[Bot 人格](design/bot-persona.md)、[桌面发行版](design/desktop-distribution.md)、[mockups](mockups) | 表面、RPC、视觉规范、bot 身份、v1.0 桌面 B1/B2 方案 |
| 交付物差异 | [插件与安装版差异](13-plugin-vs-app.md) | 同一插件在 DSH 插件路径与 Rayrun Bot App 下的运行时、profile、首启、更新与卸载差异 |
| 计划与验收 | [MVP 计划](plans/mvp-plan.md)、[桌面安装器计划](plans/desktop-installer-plan.md)、[原生壳计划](plans/native-shell-plan.md)、[Memory/Skills 计划](plans/memory-skills-plan.md)、[Vault 方案](plans/vault-plan.md)、[Superagent 计划](plans/superagent-plan.md)、[Superagent 规模计划](plans/superagent-scale-plan.md)、[工作区 Bot 化计划](plans/workspace-bots-plan.md)、[测试系统总体设计](plans/test-system-design.md)、[Bot 测试系统](plans/bot-testing-system.md)、[v0.1 验收记录](plans/v0.1-acceptance.md)、[客户端计划](plans/client-plan.md)、[性能优化建议](plans/performance-optimization.md) | v0.1 工作分解、v1.0 B1 安装器计划、ADR-024 原生壳方案、记忆/Skills 与平台 Agent State 契约、Vault 联合设计、每账户 primary/委派的第一版计划与 50 bots/6 per group 规模方案、DSH workspace 绑定 bot、单元/契约/功能/系统/Bot 测试的总体分层与闸门、bot 能力/安全/回归测试系统设计、A1–A12 当前证据与缺口、客户端交付、暂停中的性能建议 |
| 平台集成 | [集成与平台需求](08-integration.md)、[dsh-rayrun-computer 问题登记](11-dsh-rayrun-computer-issues.md) | 依赖契约、平台能力与优先级；依赖自身问题的证据、workaround 与上游修复方向 |
| 状态与验证 | [实现状态](12-status.md)、[Rayrun 验证与缺口](10-rayrun-verification.md) | 实现状态事实源；测试资源政策、Rayrun 验证路径、缺口登记 |
| 部署与操作 | [部署与运行](09-deployment.md)、[版本矩阵](version-matrix.md) | 安装、配置、检查、故障处理；DSH × 依赖 × 包的已验证组合 |
| 调研 | [灵感](research/inspiration.md)、[Grok Bot 功能矩阵](research/grok-bot-feature-matrix.md)、[Super-agent 启示](research/superagent-lessons.md)、[Superagent 流程审核](research/superagent-review-2026-11-29.md)、[Agent 交接死循环的分布式熔断](research/agent-loop-gateway.md)、[Bot 工作能力测试](research/bot-capability-testing.md) | Grok Bot 对照、任务系统设计启示、UX/产品审核、多 Agent 网关熔断设计、bot 能力评测方法；不是真相源 |
| 决策 | [架构决策](adr/architecture-decisions.md) | [ADR-001–ADR-025](#3-adr-登记册)；下一个可用 ADR-026；只有 Accepted / Decided 才算最终 |

`00`–`13` 是编号顶层文档；`plans/`、`adr/`、`design/`、`research/` 放细节，
`mockups/` 放视觉素材。`00`/`01` 分别是产品与技术的第一真相源；`12` 是实现状态的
唯一事实源；其余编号文档是各自领域的规范。

## 3. ADR 登记册

> 状态取 `Proposed` / `Accepted` / `Decided`；`Open` 表示还没有提案。本表只登记，
> 决策细节、证据和修订以 [architecture-decisions.md](adr/architecture-decisions.md)
> 为准。**下一个可用编号：ADR-026。** 编号一旦占用不再复用。

| 编号 | 标题 | 状态 | 文件 |
| --- | --- | --- | --- |
| ADR-001 | 审批在哪里执行 | Decided（2026-11-21，平台权限隔离；2026-11-23 由 ADR-019 窄化） | [architecture-decisions.md](adr/architecture-decisions.md#adr-001) |
| ADR-002 | 所有权矩阵与单写者规则 | Proposed | [architecture-decisions.md](adr/architecture-decisions.md#adr-002) |
| ADR-003 | 基于 Rayrun 文件 API 的控制通道协议 | Proposed | [architecture-decisions.md](adr/architecture-decisions.md#adr-003) |
| ADR-004 | 与 `dsh-rayrun-computer` 的契约 | Proposed | [architecture-decisions.md](adr/architecture-decisions.md#adr-004) |
| ADR-005 | 副作用执行语义 | Proposed | [architecture-decisions.md](adr/architecture-decisions.md#adr-005) |
| ADR-006 | “合上笔记本”意味着什么 | Proposed | [architecture-decisions.md](adr/architecture-decisions.md#adr-006) |
| ADR-007 | 常驻 bot runtime 的凭据与 DSH profile 模型 | Proposed | [architecture-decisions.md](adr/architecture-decisions.md#adr-007) |
| ADR-008 | Desktop 访问路径 | Proposed | [architecture-decisions.md](adr/architecture-decisions.md#adr-008) |
| ADR-009 | Routines / scheduler 范围 | Accepted（2026-11-23；cloudHost dev live 2026-11-24） | [architecture-decisions.md](adr/architecture-decisions.md#adr-009) |
| ADR-010 | RPC 路由与信封 | Proposed | [architecture-decisions.md](adr/architecture-decisions.md#adr-010) |
| ADR-011 | 审批 schema 与 canonical action hash | Accepted（2026-11-22） | [architecture-decisions.md](adr/architecture-decisions.md#adr-011) |
| ADR-012 | 恢复与运行语义 | Proposed | [architecture-decisions.md](adr/architecture-decisions.md#adr-012) |
| ADR-013 | 文档清理 | Proposed | [architecture-decisions.md](adr/architecture-decisions.md#adr-013) |
| ADR-014 | 桌面发行版与更新单元 | Accepted（2026-11-21，B1） | [architecture-decisions.md](adr/architecture-decisions.md#adr-014) |
| ADR-015 | 云端 bot runtime 层 | Proposed（v0.1） | [architecture-decisions.md](adr/architecture-decisions.md#adr-015) |
| ADR-016 | 本地 bot 控制面 | Proposed（v0.1） | [architecture-decisions.md](adr/architecture-decisions.md#adr-016) |
| ADR-017 | Bots 作为默认产品表面 | Accepted（2026-11-21） | [architecture-decisions.md](adr/architecture-decisions.md#adr-017) |
| ADR-018 | 文档事实源与语言 | Accepted（2026-11-22） | [architecture-decisions.md](adr/architecture-decisions.md#adr-018) |
| ADR-019 | 审批执行权威 | Accepted（2026-11-23，本地 DSH host） | [architecture-decisions.md](adr/architecture-decisions.md#adr-019) |
| ADR-020 | 云电脑是 agent 的安全容器，容器内 `danger-full-access` | Accepted（2026-11-26，用户决定） | [architecture-decisions.md](adr/architecture-decisions.md#adr-020) |
| ADR-021 | 默认执行路径 | Accepted（2026-11-27） | [architecture-decisions.md](adr/architecture-decisions.md#adr-021) |
| ADR-022 | Bots 内返回 DSH Conversation 的入口 | Accepted（2026-11-28） | [architecture-decisions.md](adr/architecture-decisions.md#adr-022) |
| ADR-023 | 每账户一个 primary bot 与单层委派 | Accepted（2026-11-29） | [architecture-decisions.md](adr/architecture-decisions.md#adr-023) |
| ADR-024 | 普通人版原生壳（Windows 优先） | Accepted（2026-12-03） | [architecture-decisions.md](adr/architecture-decisions.md#adr-024) |
| ADR-025 | 两种交付物：DSH 插件与安装包 | Accepted（2026-12-03） | [architecture-decisions.md](adr/architecture-decisions.md#adr-025) |

**ADR-019 已定（本地 DSH host 审批/执行）；ADR-020 明确云电脑是 agent 的安全容器，
容器内 `danger-full-access` 是有意设计，审批只覆盖 typed 的离开容器动作；ADR-001 的
平台隔离仍只用于云端凭据动作。ADR-023 把 primary 的单层串行委派纳入 v0.1，并明确
自动创建 worker 的本地校验与 8 人上限。** ADR-015/016、
ADR-002 等仍决定控制面/执行面的分层与产物所有权，未定前相应 C/E 工作流不动工。
ADR-014 已定为 B1，属于 v1.0，不阻塞 v0.1；ADR-024/025 把维护中的 App/安装包定为
Rayrun Bot 原生壳，B1 保留为候选路径。

## 4. 进行中的计划

> 本表只登记仍未收口的计划；完成度、验收证据和状态以各文件头与正文为准，本表不复制。

| 计划 | 未闭合项 | 详情 |
| --- | --- | --- |
| [MVP 计划](plans/mvp-plan.md) | A1–A12 验收、B/C/D/E 工作流 | §2、§5、§6 |
| [桌面安装器计划](plans/desktop-installer-plan.md) | **Proposal**：D-S1a 部分通过（Windows 11 VM）；Desktop 外壳启动 fetch 失败、升级/离线/再分发条款待验证 | §4.5、§6 |
| [原生壳计划](plans/native-shell-plan.md) | **Spike 进行中**：ADR-024 方案 A（交付物 2）；S0/S1 已通过，S2 壳侧（受管 profile、离线插件、首启 Setup、卸载）已在本机 Linux 与 Windows 11 VM 验证；真实账号流程、签名安装器/自动更新与 S3 待做 | §4、§7 |
| [Memory/Skills 计划](plans/memory-skills-plan.md) | **阶段 1、阶段 2 与阶段 3 非条件项已实现**：只读 Memory、Memory Contract v0、`memory.expire`/`memory.supersede`、元数据/操作 UI、`memory/pages/` 展示、cloudHost 与 detached/rayrun_agent 轻量召回、Remember this、扫描脱敏、结构化导出与 fake-layer 记忆评测基线；2026-12-19 补真实云电脑 E2E 与 5×3 实时评测；阶段 3 补彻底删除/tombstone、每 bot opt-in 自动 retain、pages 随 retain 或手动刷新更新；Hindsight 评估计划已写未启动，向量/图检索、可选 backend adapter、Skills 与平台 Agent State 契约未实现 | §3–§6 |
| [Superagent 规模计划](plans/superagent-scale-plan.md) | **Proposal**：50 bots/6 per group；per-group machine、两级 hierarchy、并发调度待决策 | 全文 |
| [工作区 Bot 化计划](plans/workspace-bots-plan.md) | DSH Workspace 与 bot 的绑定、执行上下文与安全边界均未实现 | 全文 |
| [客户端计划](plans/client-plan.md) | C-S1–C-S6 spike 与客户端接线 | Week 0、交付波次 |
| [性能优化建议](plans/performance-optimization.md) | **Paused（2026-11-28）**：停止继续优化，仅保留建议与停止线 | 全文 |
| [集成与平台需求](08-integration.md) | 会话/常驻 runtime、余额护栏 | §3 |
| [架构决策](adr/architecture-decisions.md) | ADR-001–ADR-019 | 本文 §3 |

## 5. 文档约定

- **真相源优先级**：产品方向 → `00-product-direction.md`；实现状态 → `12-status.md`；
  技术基线 → `01-system-architecture.md`；安全 → `07-security.md`；范围与验收 →
  `plans/mvp-plan.md`；未决架构 → `adr/architecture-decisions.md`；导航 → 本文件。
  文档冲突时按此顺序回落。根 README 的产品短述与 `12-status.md` 冲突时以
  `12-status.md` 为准。
- **分类**：`plans/` 记“为什么这么做、怎么做”；`adr/` 记不可轻易逆转的决策；
  `design/` 记视觉、交互与人格；`research/` 是调研材料，不是真相源；
  `09-deployment.md` 记“怎么跑起来”。
- **语言**：`docs/` 全部用中文（技术标识、代码、schema、UI 文案保持英文）；根
  README 是英中双语产品页，英文为准并维护中文镜像；代码、注释、接口命名和提交信息
  用英文。
- **新增文档**：先在本文件 §2 加一行；新增决策在 §3 加一行，并把“下一个可用编号”
  加一；新增未收口计划在 §4 加一行。
- **链接**：Markdown 链接必须可解析；相对链接以本文件所在目录为基准。
- 本文件不复制状态、验收读数或版本号；这些只出现在各自的真相源中。
- 以上事实源与语言约定由 [ADR-018](adr/architecture-decisions.md#adr-018)（2026-11-22）决定。
