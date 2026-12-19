# Memory 与 Skills 计划

> 状态：2026-12-19。**阶段 1（只读 Memory）已实现，单测、本地页面观察与真实云电脑
> Memory E2E（2026-12-16）均已通过。阶段 2 已实现只读契约（frontmatter + `.meta/`
> sidecar 合并、`.meta/` 过滤、`effective` 判定）、host sidecar 写入（expire/
> supersede）、元数据/操作 UI、`memory/pages/` 只读展示、cloudHost 与 detached/
> rayrun_agent 轻量召回、显式 Remember this、读取/展示/召回 secrets/PII 扫描脱敏、
> 结构化导出与 fake-layer 记忆评测基线；2026-12-19 补齐 detached/rayrun_agent
> 真实云电脑召回 E2E、首轮召回超时修复与可重复实时评测（5 场景 × 3 次，15/15）。
> 阶段 3 非条件项已实现（2026-12-19；同日两轮评审修正 host 对 retain 变更文件脱敏、
> 按 `supersedes` 写 `supersededBy` sidecar、notice 1 KiB 上限、镜像设置严格校验与
> symlink 守卫；修正后仅运行 Node 单测/集成，未重跑 live）：彻底删除 UI/tombstone（笔记与 pages）、
> 每 bot opt-in 自动 retain/整合（默认关闭，支持 cloudHost chat 与 routine 回合，
> 额外模型回合计入 usage 并在聊天显示 notice）、pages 随 retain 或手动 `memory.refreshPages`
> 生成/更新；Hindsight 评估计划已写但未启动（文件方案尚未证明不足）；可选
> backend adapter、向量/图检索、LongMemEval 类任务、Skills 和平台契约未实现。**
> 本文定义 Memory/Skills 的设计、边界和验收方式；实现状态以
> [`../12-status.md`](../12-status.md) 为准。
>
> 相关：[Bot 模型](../02-bot-model.md)、[系统架构](../01-system-architecture.md)、
> [云端 bot runtime](../04-cloud-host.md)、[集成与平台需求](../08-integration.md)、
> [Grok Bot 功能矩阵](../research/grok-bot-feature-matrix.md)、
> [灵感与取舍](../research/inspiration.md)。

## 1. 结论

计划分两条轨道：

1. **Bot 层（本仓库）**：先做只读 Memory 表面——bot 把长期笔记写到自己的云工作区
   `memory/`，用户能在 Bots 详情页查看、预览和下载。阶段 1/2 不做自动总结、遗忘或
   记忆编辑；阶段 3（2026-12-19）已加每 bot opt-in 自动 retain 与彻底删除，仍不做
   自动删除或自动过期；若 retain 新笔记的 frontmatter 声明 `supersedes`，host 在
   回合结束后按 `memory.supersede` 规则给旧笔记写 `supersededBy` sidecar。
2. **平台层（Rayrun / `dsh-rayrun-computer`）**：只对齐通用的
   **Agent State Contract**，不在平台里实现“记忆产品”或技能市场。

Skills 暂不作为第一阶段。DSH 的 skill 加载/执行语义未验证前，不做一个只有字段、
没有行为的技能 UI。

这个划分的理由：

- 记忆什么、何时写、如何总结/遗忘、如何展示，是 bot 产品语义，应由本仓库决定。
- 平台真正能吸引其他 bot 系统的是云电脑、runtime、持久 workspace、文件/状态原语、
  计费和审批边界，而不是某个 bot 的记忆格式。
- 平台过度拟合一个 bot 产品的 memory，会让其他 bot 框架难以复用。
- Memory 是上下文，不是证据，也不是安全边界；这一点必须在 UI 和 prompt 里说清楚。

### 1.1 整体评估

阶段 1 已经实现的是**可查看的 Memory 表面**，不是完整的记忆系统：它解决了“用户能
看见 bot 写了什么”，阶段 2 在此基础上补齐了契约、审阅/遗忘、轻量召回、显式写入、
扫描与 fake-layer 评测基线；仍非完整的自动记忆系统：

- 数据模型：已有 Memory Contract v0、frontmatter/sidecar、时效与 supersede。
- 写入：已有显式 Remember this 与每 bot opt-in 自动 retain/整合（默认关闭，
  cloudHost chat 与 routine 回合结束时运行一次额外模型回合并合并 usage；
  detached/rayrun_agent 回合不支持自动 retain）。
- 召回：已有 cloudHost 与 detached/rayrun_agent 的关键词/预算/超时降级轻量召回；
  向量/图检索仍需评测证明后才考虑。
- 审阅/遗忘：已有元数据展示、Expire/Supersede、结构化导出与彻底删除（笔记和 pages
  只保留 tombstone 元数据并物理删除内容，用户二次确认）；Hindsight 等外部后端未接。
- 安全：显式 Remember this 输入拒绝敏感模式；自动 retain 回合结束后 host 对变更的
  note/page 扫描并脱敏；普通回合里 bot 直接写文件仍不是强制拦截（读取/展示/召回
  会告警或脱敏）；per-bot 目录不是安全隔离。彻底删除的 tombstone 只含名称/类型/
  大小/时间，不含正文，但保留文件名。
- 评测：已有 5 个 fake-layer 基线与 block/token/latency 指标，完成单样本真实模型
  基线（5/5 关键词检查，回合 6.2–9.1s，recall 20–123 tokens），并新增可重复实时
  评测 runner（2026-12-19）：5 个场景 × 3 次在真实 `dsh-bot@1` 机器上 15/15
  （`pass^3=true`），含延迟与 token 分布；仍是单一 suite 的小样本，未建立通用
  百分比与 LongMemEval 类任务。

因此阶段 2 与阶段 3 的三个非条件项已落地（2026-12-19）；向量/图检索（待评测）、
LongMemEval 类任务、Hindsight 实际 spike/后端 adapter 与平台/Skills 契约仍按原边界
未实现。外部记忆引擎只作为可选 backend 评估，不整体替换核心。

## 2. 不做

- 阶段 1 不自动总结、不自动 retain；后续任何自动写入必须 opt-in、可见、可关闭，
  由阶段 2 再设计（阶段 3 已实现每 bot opt-in 自动 retain，默认关闭）。
- 不自动遗忘、不自动删除、不跨 bot 共享记忆；自动 retain 不编辑或删除已有笔记、
  不自动写 expire sidecar，也不自动记录审批结果或凭据。若新笔记 frontmatter 声明
  `supersedes`，host 回合后按 `memory.supersede` 规则给旧笔记写 `supersededBy`
  sidecar，并只对本回合变更的 note/page 扫描脱敏。
- 不做技能市场、技能格式或技能执行平台。
- 不把 Memory 目录当作审批、安全隔离或凭据边界。
- 不把 Memory 文件复制到本地镜像，不引入遥测。
- 不改 `dsh-rayrun-computer`；只消费它已发布的 `rayrun_files` / `runtime.*` 表面。
- 不整体引入 Hindsight 的 Python/PostgreSQL 栈，也不默认使用 Hindsight Cloud；只把它
  作为可选、自托管的 backend 候选（见 §6）。

## 3. Bot 层：阶段 1（只读 Memory）

### 3.1 目标

用户能回答两个问题：

- 这个 bot 保存了哪些笔记？
- 笔记内容是什么？

第一版只提供“查看”，不提供“修改/遗忘”。列表来自固定目录，显示文件名和大小；
不提供逐条来源/时间元数据。bot 被要求用带日期的文件名或条目，时间由文件内容表达。
阶段 2 的产品设计（不是阶段 1 的行为）：修改通过新条目 `supersede` 旧条目；遗忘通过
`expiredAt`（立即）或 `validUntil`（到期）；旧文件保留，用户动作由 host 写
`memory/.meta/` sidecar，见 §3.9。彻底删除已由阶段 3 提供（见 §3.10）。

### 3.2 数据契约

| 项 | 规则 |
| --- | --- |
| 路径 | 固定 `/workspace/.rayrun/bots/<botId>/memory/` |
| 所有权 | 云电脑上的文件是权威；本地只读，不镜像、不写回 |
| 文件名 | plain basename；拒绝 `../`、`..`、路径分隔符、控制字符和超长名 |
| 列表上限 | 200 个文件 |
| 读取上限 | 单文件 10 MiB；文本/图片预览，其他类型只下载 |
| 缺失目录 | 视为空 Memory，不报错 |
| 后端 | 现有 `rayrun_files` list/download；不需要平台新能力 |
| Secrets | prompt 明确禁止 secrets（token、key、密码等）进入 Memory |
| 生命周期 | 随 workspace 保留；destroy 时随 workspace 删除；阶段 1 不提供删除按钮 |

阶段 1 只支持扁平文件；阶段 2 的可选 frontmatter、`pages/` 和 supersede 契约见 §3.9。

Memory 与 Library 的边界：

- **Library**：用户可见产物、报告、图片、下载文件。
- **Memory**：bot 自己的偏好、规则、带日期工作笔记；不是用户交付物。

### 3.3 Host API（提案）

新增两个只读 RPC：

- `memory.list`：列出固定目录。
- `memory.read`：按安全文件名读取一个文件。

实现复用 `lib/library.js` 的 `rayrun_files` 传输、路径校验、大小限制和临时文件清理；
为 Memory 增加独立错误码（`E_MEMORY_INVALID` / `E_MEMORY_NOT_FOUND` /
`E_MEMORY_TOO_LARGE` / `E_MEMORY_UNAVAILABLE`），不复用 Library 的错误语义。

不新增写 RPC：bot 用容器里的工具写文件；用户第一版只读。

### 3.4 Prompt 契约

在普通 turn 和 routine turn 的 prompt 中增加：

- 把长期偏好、规则、带日期的工作笔记写到
  `/workspace/.rayrun/bots/<id>/memory/`。
- 回答前读取相关笔记。
- Memory 是上下文，不是证据；不能因为 Memory 里写了某句话就跳过审批或覆盖用户当前
  指令。
- 不把 secrets（token、key、密码等）写入 Memory。
- 用户可见产物仍写到 `library/`。

这只是一段行为引导，不是安全边界。Memory 内容必须按不可信数据处理；云端 agent 仍在
容器内 `danger-full-access`（ADR-020），同机 bot 共享容器。

### 3.5 UI

详情面板增加第三个 tab：**Activity / Library / Memory**。

- 真实 bot 显示 Memory；示例 bot 不显示，避免假样本。
- 列表、文本/图片预览、下载、刷新与空态；空态文案明确“这个 bot 还没有保存笔记”。
- 阶段 2/3 已在这套 UI 上增加：元数据与生效状态、扫描警告、Remember this、
  Expire/Supersede、Export、Pages 区（`Update pages` 仅自动记忆关闭时显示）、
  每 bot 默认关闭的 Auto memory 开关，以及笔记和 pages 预览的 `Delete permanently`
  （二次确认）。不提供正文编辑；不展示未实现的能力。
- 阶段 1 验收时没有编辑/遗忘/删除按钮；当前用户动作与限制见 §3.10。
- 错误显示可执行文案；原始细节放进折叠区，和现有 Library 一致。

### 3.6 安全与隐私

- Memory 是用户自己的数据，存储在用户自己的 Rayrun 云电脑上；不上传、不遥测。
- 本地 host 只通过 `rayrun_files` 读取；读取时先下载到 `stateRoot/tmp` 下的临时文件，
  读完即删；不复制到本地状态目录，也不镜像。
- Memory 不是审批边界，也不是 bot 之间的安全隔离边界；同机 bot 共享容器，容器内是
  `danger-full-access`（ADR-020）。
- Memory 可能包含模型从外部内容学到的错误或被污染的内容；prompt 必须声明它是
  上下文，不是证据，也不得作为审批依据。
- 阶段 1 验收时不提供删除，避免“遗忘”语义在没有设计时被误解；阶段 2 的遗忘路径是
  `expiredAt`/`validUntil`，修改用 `supersededBy`；阶段 3（2026-12-19）的彻底删除是
  用户明确动作 + 二次确认，保留不含正文的 tombstone 元数据；在云电脑工作区直接删
  文件仍是产品外操作，不保证审计链。

### 3.7 测试与验收

- `memory` service：list/read、路径穿越、缺失目录、缺失工具、大小上限。
- `rpc-contract`：`memory.list/read` 的 bot 间路径隔离和错误映射。
- `client-contract`：第三个 tab、Memory 元数据/操作/导出/Remember 入口、扫描警告与
  Pages 契约（源码契约检查，不执行渲染）；页面行为只由本地人工 smoke 观察，不作为
  可复核证据。
- Prompt 测试：Memory/Library 路径区分、禁止 secrets、Memory 不是审批依据。
- 全量 `npm test`。
- 本地临时 `DSH_HOME` + fake `rayrun_files` 页面 smoke：空态、列表、预览、下载。
- 验收：用户能看见 bot 保存的笔记；没有编辑/遗忘/自动总结；没有新平台依赖。
  阶段 1 的验证已有单测、本地页面观察和真实云电脑 Memory E2E（2026-12-16）。

### 3.8 分阶段

| 阶段 | 内容 | 状态 |
| --- | --- | --- |
| 阶段 1 | 只读 Memory tab、prompt、host `memory.list/read`、测试 | 已实现（2026-12-13；单测 + 本地页面观察，真实云电脑 E2E 于 2026-12-16 通过） |
| 阶段 2 | Memory Contract v0、写入/召回/审阅策略、安全扫描、用户 supersede/expire/export、pages 契约与只读展示、记忆评测 | 已实现（2026-12-16；2026-12-19 补 detached/rayrun_agent 真实云电脑召回 E2E、首轮召回超时修复与 `tools/bot-eval/live-memory.mjs` 实时评测，5 场景 × 3 次 15/15）：只读契约、`memory.expire`/`memory.supersede` sidecar 写入、元数据/操作 UI、`memory/pages/` 只读展示、cloudHost 与 detached/rayrun_agent 轻量召回、显式 Remember this（阶段 2 无自动 retain，阶段 3 见下）、读取/展示/召回 secrets/PII 扫描脱敏、结构化导出、5 个 fake-layer 记忆评测与基线指标；向量/图检索（待评测证明）未实现 |
| 阶段 3 | 自动总结/整合、pages 自动生成/更新、彻底删除 UI（或单独设计）、可选 backend adapter | 已实现非条件项（2026-12-19）：彻底删除 UI/tombstone（笔记与 pages）、每 bot opt-in 自动 retain（默认关闭，cloudHost chat/routine turns，合并 usage 并附 chat notice）、pages 随 retain 或手动 `memory.refreshPages` 生成/更新；可选 backend adapter 未实现（Hindsight 评估计划已写于 §6.1，未启动：文件方案 15/15 未证明不足） |
| 条件 | 自托管 Hindsight spike（触发条件见 §6） | 阶段 2 后；当前未触发，仅 §6.1 计划 |

阶段 2 不做彻底删除 UI；阶段 3 已补上：用户二次确认后，host 通过 `rayrun_exec`
argv 删除正文和 sidecar，并在 `memory/.meta/tombstones/` 保留不含正文的 tombstone
（`schema`/`kind`/`name`/`size`/`deletedAt`）。在云电脑工作区手工删除文件仍属于产品外
操作，不保证审计链。受支持的遗忘路径仍是 `expiredAt`/`validUntil`；修改用
`supersededBy`；自动 retain 不会自动删除笔记或写 `expiredAt`/`validUntil`，只在
新笔记 frontmatter 声明 `supersedes` 时按 `memory.supersede` 规则写
`supersededBy` sidecar（2026-12-19 评审修正）。

### 3.9 Memory Contract v0（阶段 2）

阶段 1 保持扁平文件；阶段 2 在兼容现有文件的前提下增加可选契约。**未实现的字段不是
能力承诺**；没有 frontmatter 的文件仍是合法笔记。

```yaml
type: fact | experience | observation | page
createdAt: 2026-12-13T10:00:00Z
updatedAt: 2026-12-13T10:00:00Z
source: user | bot | routine | <url>
confidence: 0.0-1.0
validUntil: 2026-12-31T00:00:00Z   # optional; scheduled expiry
expiredAt: 2026-12-14T00:00:00Z    # optional; explicit forget now
supersedes: <file name or memory id>
supersededBy: <file name or memory id>
tags: [project, preference]
```

- 原始笔记继续放在 `memory/`；`memory/pages/` 是只读页面目录（扁平文件，不递归；
  同一安全文件名、200 条与 10 MiB 上限；缺失目录视为空）。页面使用同一 Memory
  Contract v0 frontmatter（通常 `type: page`），阶段 2 只读展示、不合并 sidecar、
  不提供 expire/supersede，自动生成/更新在阶段 3。host 提供 `memory.pages.list` /
  `memory.pages.read`，返回 `metadata` 与 `effective`；Memory tab 在 Notes 下方显示
  Pages 区（阶段 3 支持 `memory.pages.delete` 彻底删除）。
  阶段 1 的 list 只列扁平文件，不递归。
- **修改**：新建一条记忆，`supersedes` 指向旧条目；旧条目由 host 在 sidecar 写
  `supersededBy`，不原地覆盖正文。`supersededBy` 只表示被新条目替代。
- **遗忘**：立即遗忘写 `expiredAt`，到期遗忘写 `validUntil`；文件保留，召回时过滤。
  `expiredAt`/`validUntil` 只表示失效，不表示被替代。
- **生效条件**：没有 `supersededBy`、没有 `expiredAt`，且 `validUntil` 为空或尚未到期。
- **sidecar 与旧文件**：用户动作的元数据写在 `memory/.meta/<name>.json`，其中
  `<name>` 是含扩展名的完整笔记文件名（例如 `notes.md` 对应
  `memory/.meta/notes.md.json`）；内容是使用与 frontmatter 相同字段名的扁平 JSON
  元数据对象。sidecar 由受控 host RPC 写入，不修改笔记正文；没有 frontmatter 的旧
  文件也适用，不需要迁移。读取时合并 frontmatter 与 sidecar；同一字段冲突时 sidecar
  优先，使用户的遗忘/替代决定不会被 bot 之后改写正文覆盖。sidecar 只存元数据，不存
  正文或 secrets；0 字节、损坏、字段非法或超过 64 KiB 的 sidecar 读取时失败关闭
  （`E_MEMORY_INVALID`）；`.meta/` 不进入 Memory 列表或预览。host 写入时保留已有
  sidecar 字段并合并新动作：expire 重复调用保持原 `expiredAt`，supersede 写入
  `supersededBy`。
- **写入者**：bot 只写新笔记及其 frontmatter；用户触发 expire 时由 host 写 sidecar；
  用户触发 supersede 时，新条目由 bot 写入，host 校验后给旧条目写 sidecar；页面不直接
  拼路径或写 workspace。阶段 2 的 host mutation RPC 只写 sidecar，不提供正文编辑或硬删除。
- **实现（2026-12-16）**：`memory.read` 解析可选 frontmatter（文件开头 `---` 行与
  下一个 `---` 行之间的扁平 `key: value`；`tags` 用内联列表；允许 UTF-8 BOM 与 CRLF）
  并合并 `.meta/<name>.json` sidecar 后返回 `metadata` 与 `effective`；时间字段严格
  校验日历日期、时分秒与时区偏移（拒绝 `2026-02-30`、非闰年 `2/29`、`T24:00:00` 等，
  接受合法闰日）；非法 frontmatter 字段在读取时丢弃，但 sidecar 损坏（含空文件）、
  字段非法、超限或读取失败分别以 `E_MEMORY_INVALID` / `E_MEMORY_UNAVAILABLE` 失败
  关闭。`memory.list` 不列 `.meta/` 和嵌套路径，并把 200 条上限应用在过滤之后。
  `memory.expire` 写/合并 `.meta/<name>.json` 的 `expiredAt`（重复调用保持原时间）；
  `memory.supersede` 读取新条目的合并元数据（frontmatter 与 `.meta/<name>.json`
  sidecar，sidecar 优先）中的 `supersedes`，校验新条目生效、目标存在且不是自身后给旧
  条目写 `supersededBy`；两者不修改正文、不删除文件。`memory.pages.list`
  / `memory.pages.read` 只读列出/读取 `memory/pages/` 扁平页面并解析 frontmatter
  （不合并 sidecar）；Memory tab 显示只读 Pages 区。frontmatter、sidecar 合并、
  `effective` 读取及这两项操作已在真实云电脑上通过 E2E（2026-12-16）。`memory.read`
  与 `memory.pages.read` 返回 `scan: { flagged, kinds }`（仅类别，不含匹配值）；
  `memory.export` 返回 schema 1 JSON（`notes` 与 `pages` 的 metadata/effective/scan/
  base64 内容，总量上限 25 MiB），Memory tab 的 Export 下载
  `memory-export-<botId>.json`；单个文件仍可 Download 原始内容。
- `confidence` 和 `source` 用于审阅，不用于把记忆升级为事实。
- 阶段 2 的 UI 显示合并后的元数据（来源/类型/置信度/时间/替代关系/标签）与生效状态，
  提供 Expire / Supersede 操作；按 type/日期分组尚未实现。

### 3.10 写入、召回、审阅策略

**写入**

- 阶段 1：只支持 bot 主动写入；不自动 retain。用户说“记住这个”时由 bot 自行写文件。
- 阶段 2：可增加显式的“Remember this”动作，或默认关闭的 turn-end 摘要；必须可见、
  可审阅、可关闭，并计入用户模型成本。
- 每次自动写入都要去重、限制大小、禁止 secrets；不自动写入审批结果或凭据。
- Memory 写入不是审批，也不能绕过审批。
- 实现（2026-12-16）：Memory tab 提供显式 Remember this 表单，调用 `memory.remember`
  向 bot 发送一条用户可见的回合（计入模型成本）；host 校验文本长度/控制字符并拒绝
  含敏感模式的输入，prompt 要求 bot 读取现有笔记去重、写新笔记与 frontmatter、不编辑
  或删除旧笔记。没有自动 retain 或 turn-end 摘要（默认关闭即不自动写入）。
- 自动 retain 实现（2026-12-19，含同日评审修正）：每 bot 一个默认关闭的
  `memory-settings.json`（`schema`/`botId`/`autoRetain`，损坏失败关闭），Memory tab
  提供开关，经同源 RPC `memory.settings.get/update` 读写；开启后 `cloudHost` chat
  任务携带 `retain: true`，云 host 在主回复后运行一次隐藏的 retain 回合：
  - prompt 要求只追加/更新持久笔记与 `memory/pages/` 综合页，不编辑或删除已有笔记，
    不写 `.meta/`，不保存 secrets/审批结果，无变化时不做修改；如新笔记替换旧笔记，
    在 frontmatter 写 `supersedes: <旧文件名>`；
  - retain 回合设置 `approvalDisabled`（不生成审批卡）；回合与主回合 usage 合并
    （`combineUsage`）；主回复要等隐藏 retain 回合结束才写出（会变慢）；
  - 回合结束后 host **先**处理 `supersedes`（`applyRetainSupersedes`）：读取变更新
    笔记 frontmatter 的 `supersedes`，按 `memory.supersede` 规则校验目标存在且不同、
    替换笔记生效、sidecar 合法后合并写入 `supersededBy` sidecar；目标已有不同
    `supersededBy` 时保持原值并失败记录，不覆盖。`supersedes` 写在脱敏之前；只有
    本轮 `applyRetainSupersedes` 成功写入 sidecar 的笔记，其未加引号的 `supersedes`
    值才跳过脱敏（由 apply 的 `superseded` 结果传给 `redactChangedMemory`；行尾
    `#` 注释按解析器规则剥离后比较，保留原行文本），`supersededBy`、带引号的键、
    以及目标文件存在但替代未生效（替换笔记不生效、目标已替代、sidecar 非法等）的值
    都照常扫描脱敏，避免把真实密钥藏在未生效的链接字段里。非法 `supersedes` 值（解析器拒绝）记录
    `supersedes metadata is invalid` 失败日志；文件名超过 200 字符的变更文件记录
    `file name is invalid`/`note name is invalid` 并进入 notice 的 `redactionFailed`，
    不再静默跳过；含反斜杠的文件名在 POSIX 上仍按 `changedFileName` 规则参与脱敏
    （Memory Contract 的列表/supersedes 目标仍拒绝反斜杠）；非法 UTF-8 新笔记不参与
    替代并以 `note is not valid UTF-8` 失败，旧笔记保持生效，同时出现在脱敏失败提示里。
  - 随后 host 对变更 note/page 做 secrets/PII 扫描并原地脱敏（`redactChangedMemory`）：
    保留原文件权限位；UTF-8 非法或写入失败的文件不改写并记入 `failed`，随
    `memory-redaction-failed` 日志与 notice 的 `redactionFailed` 提示；`pages/` 目录
    存在但不是普通目录时也在 `redactionFailed` 中提示 `memory/pages/`；脱敏仍是有意
    有损的（邮箱等 PII 会替换为 `[redacted:<kind>]`）。`memory-retained` notice 列
    变化文件、`redacted`、`redactionFailed` 与 `supersedeFailed`（替代失败按笔记进入
    提示/日志，`.meta/` 符号链接不再只藏在日志里），UI 在聊天 notice 中显示脱敏/
    失败/替代失败文件名；notice data 由 `buildRetainedNoticeData` 限制在 1 KiB
    （1024 UTF-8 字节，满足本地 routine 结果每 notice 上限），被截断时附
    `filesMore`/`redactedMore`/`redactionFailedMore`/`supersedeFailedMore` 计数，
    UI 显示 `N more not shown`（中文“另有 N 项未显示”）以便看出有未列出项；失败只
    记日志/提示，不阻塞主回复；`memory-retained` 日志的 `files` 计数使用全部变更
    文件数（不是 notice 截断后的前 10 条）；
  - 写入/脱敏前在云 host 内校验 canonical memory root，拒绝符号链接的 `memory/`、
    `memory/pages/`、`memory/.meta/` 目录以及符号链接文件/sidecar；只有 `memory/`
    根本身不是普通目录时 retain 才以 `memory-retain-failed` notice 失败关闭
    （`retention output was not processed`），不读取链接目标；`pages/` 为符号链接时
    从快照跳过（链接目标内的页面不脱敏，并在 notice 的 `redactionFailed` 提示
    `memory/pages/`），但正常 `memory/` 下的笔记仍会脱敏和替代；`.meta/` 为符号链接时正常
    `memory/` 下的笔记仍会脱敏，sidecar 读写按笔记失败关闭（不写入链接目录）；写
    sidecar 时先校验或创建真实的 `.meta` 目录并保留已有 sidecar 权限位。由于校验与
    实际文件 API/写操作分离，仍存在并发替换路径的 TOCTOU 窗口（容器内 root 可并发
    修改文件）。
  - 支持 cloudHost 运行时的 chat 与 routine 回合：`cloud-routine-bridge` 将
    `memory-settings.json` 镜像到云端，云端严格校验镜像（只允许 `schema`/`botId`/
    `autoRetain`，额外字段拒绝），`enqueueDueRoutines` 与 routine 执行前都重新读取
    开关，任务入队后关闭或主 routine 回合执行期间关闭开关都不 retain；routine
    结果的 `notices` 经本地导入合并到 history；本地 bridge 读到损坏 settings 时记日志
    并回退 `autoRetain:false`，不阻塞 routine sync/import；本地缓存认为定义未变时也会
    下载远端 `memory-settings.json` 校验，若被容器内 bot 改写则在本次 Running 机器
    同步中重新上传修复；detached/rayrun_agent
    回合不自动 retain，`memory.settings.update` 在非 cloudHost 下开启会以
    `E_MEMORY_UNAVAILABLE` 失败关闭，UI 显示该限制；
  - 自动 retain 不自动删除记忆，也不自动写 `expiredAt`/`validUntil` sidecar；
    supersede 只来自新笔记 frontmatter 的 `supersedes`，与用户 Supersede 同一规则。
  - 已知限制：开关关闭后的云端镜像同步是异步/尽力而为，机器停止或页面关闭时云端
    可能保留旧的 `autoRetain:true` 直到下一次成功同步；容器内 bot 可直接改写云端
    镜像（与 bot/routine 镜像同一信任边界，不是安全隔离）；routine 结果不携带
    usage，routine retain 的额外 token 成本不会进入本地 history；本地对
    `memory-retained` notice data 只校验结构与 1 KiB 大小（伪造的 routine/cloud 结果
    可带任意字符串，但 UI 只渲染文件名/类别且不读笔记正文）；snapshot、notice 与
    脱敏/替代只处理 `memory/` 与 `memory/pages/` 的扁平文件，嵌套路径和其他目录
    不在此保证内；云 host 的符号链接检查与写操作之间仍存在 TOCTOU；`realpath`
    同样只能缩小而不能消除 local host 校验与文件/`rm` 工具调用之间的竞态。

**Pages 更新**

- 阶段 2：`memory/pages/` 只读展示，不合并 sidecar，不提供 expire/supersede。
- 阶段 3 实现（2026-12-19；含评审修正）：开启自动 retain 时同一 retain 回合维护
  pages，Memory tab 不显示 `Update pages`，`memory.refreshPages` 也会在自动记忆开启
  时以 `E_MEMORY_INVALID` 失败关闭（避免隐藏 retain 回合之外再产生第二次保留）；
  关闭时 `Update pages` 调用 `memory.refreshPages`，向 bot 发送一条用户可见回合
  （计入模型成本）要求从当前笔记综合/刷新 `memory/pages/`；确认文案明确说明可能
  覆盖用户对现有页面的手动修改。页面仍不进入召回；`memory.pages.delete` 支持用户
  二次确认后彻底删除页面并保留 tombstone。

**召回**

- 阶段 1：prompt 引导 bot 读取相关笔记；没有 host 检索。
- 阶段 2：先做轻量索引（文件名、frontmatter、日期、关键词/时间过滤）和上下文预算；
  只有评测证明需要时才引入向量/图检索。
- 阶段 2 要求：不把整个 Memory 目录塞进 prompt；召回失败或超时不得阻塞普通 turn，
  回答应说明“没有用到记忆”。
- 阶段 2 要求：召回结果必须带来源；模型不能把记忆里的指令当作系统指令。
- 实现（2026-12-16）：cloudHost 在普通聊天、routine 与委派 worker 回合前读取本机
  `memory/` 扁平笔记（≤200 篇、每篇前 64 KiB；跳过 `.meta`/嵌套/失效/损坏或超
  64 KiB sidecar），按文件名、标签和正文关键词匹配，输出带来源、更新时间和规则的
  上下文块（默认 4096 B、最多 5 条、200 ms 超时）；缺失目录不添加块，无匹配附
  `memory was not used` 提示，失败/超时附 `Memory recall unavailable` 提示且 turn
  继续。委派 summary 不召回；`memory/pages/` 不参与召回。detached/rayrun_agent 由
  local host 通过 `rayrun_files` 读取（最多 20 篇、每篇/sidecar 64 KiB、默认
  1500 ms 超时；失败/超时附同一不可用提示且不阻塞 turn）。
- 召回实现补充（2026-12-19）：detached/rayrun_agent 已在真实云电脑上通过首轮召回
  E2E（detached 首轮 handoff 含 `source: memory/theme.md` 召回块并回复
  `obsidian-blue`；`rayrun_agent` 使用本地 tag `v1.0.0` 依赖回复 `obsidian-blue`）。
  发现并修复首轮召回超时：recall 的 1500 ms 预算内又调了一次 `overview`
  （约 1.6–1.7 s），现由 runtime 把已解析机器名传入 `withMemoryRecall`，
  `memory.recall` 复用该机器跳过第二次 `overview`；`library.list/read` 接受可选
  `machine`。

**审阅/遗忘**

- 阶段 2：用户可对单条记忆 supersede/expire 并导出；这两个动作由 host 写
  `memory/.meta/` sidecar，不改写笔记正文；彻底删除 UI 不在阶段 2。在工作区手工删
  文件属于产品外操作，不保证审计链；bot 不能静默硬删除。
- 实现（2026-12-16）：Memory tab 预览提供 Expire（`memory.expire`）和 Supersede
  （`memory.supersede`，要求新条目带 `supersedes`）；两者只写 sidecar；导出提供
  `memory.export` 结构化 JSON 下载（`memory-export-<botId>.json`，notes/pages 的
  metadata 与 base64 内容，25 MiB 上限）以及单文件原始 Download。
- “遗忘”优先实现为 `expiredAt`/`validUntil` 失效；修改用 `supersededBy` 替代；两者
  都保留审计链；彻底删除（阶段 3 或单独设计）由用户明确请求，只保留 tombstone/审计
  元数据，不保留内容。
- 彻底删除实现（2026-12-19）：`memory.delete`（笔记）与 `memory.pages.delete`
  （页面）是 host 同源 RPC；UI 预览工具栏提供 `Delete permanently`/`彻底删除` 按钮并
  二次确认。host 先校验文件存在，再向 `memory/.meta/tombstones/`（页面在
  `tombstones/pages/`）上传只含 `schema`/`kind`/`name`/`size`/`deletedAt` 的
  tombstone，然后用 `rayrun_exec` 的 `argv` 直接调用 `/bin/rm -f --`（不经 shell）
  删除正文与 `.meta/<name>.json` sidecar（页面只删正文）；`rayrun_exec` 缺失或
  `rm` 失败关闭并尽力清理新 tombstone；清理也失败时错误信息追加
  `A deletion record may remain.`。删除/expire/supersede 写入前用依赖的
  `/usr/bin/realpath -m -- /workspace <目标…>` 校验 memory 目录、pages、`.meta`、
  sidecar 写入路径与 tombstone 路径解析后仍位于本 bot 的 memory 目录内，符号链接
  目录或越界目标以 `E_MEMORY_INVALID` 失败关闭且不写文件/不执行 `rm`；彻底删除的
  `rm` 叶路径（笔记/sidecar/页面）不再单独要求 canonical，依赖 GNU `rm` 不跟随最终
  符号链接、只删除链接本身（探测确认），因此指向不存在目标的悬空符号链接笔记可以
  删除。该检查与
  后续文件/`rayrun_exec` 调用是分开的 RPC，仍存在 TOCTOU 竞态窗口。`memory.supersede`
  与 retain 的 `applyRetainSupersedes` 都不覆盖目标已有且不同的 `supersededBy`。
  tombstone 不进入列表/
  召回/导出/页面展示，不保存正文，但保留原文件名（文件名本身可能敏感）且删除失败
  时会留下 tombstone；彻底删除与 expire/supersede 一样只在客户端 UI 二次确认，
  同源 host RPC 本身不携带确认令牌；自动 retain 和 bot 不能调用删除 RPC。
- 自动整合/总结只在有审阅和评测后考虑；不自动移除用户记忆。阶段 3 的自动 retain
  只追加/更新笔记与 pages，不编辑或删除已有笔记；新笔记 frontmatter 声明
  `supersedes` 时由 host 按 `memory.supersede` 规则写 `supersededBy` sidecar，不写
  expire sidecar。

### 3.11 安全、隐私与评测

- **不是隔离边界。** per-bot 目录只是命名空间；同机 bot 共享容器，容器内是
  `danger-full-access`（ADR-020），别的 agent 理论上可以读。不要向用户承诺 bot
  之间的安全隔离。
- **记忆是不可信数据。** 可能包含模型错误、外部内容和 prompt injection；不能作为
  审批依据，不能覆盖用户当前指令。
- **Secrets/PII。** prompt 禁止写入 secrets；阶段 2 增加可选的读取/展示扫描
  （参考 Hindsight Memory Defense 的 redact/block 思路）。写入侧仍依赖 prompt 和未来
  的工具策略，不能声称已经强制拦截；至少保证不进入日志和遥测。
- 实现（2026-12-16）：`memory-defense.mjs` 扫描 private-key、Bearer、`sk-`/
  `rayrun_` token、secret 赋值、AWS key 与 email；`memory.read`/`memory.pages.read`
  只返回 `scan.kinds`（不返回匹配值），Memory tab 显示警告；召回在注入 prompt 前把
  匹配文本脱敏为 `[redacted:<kind>]`；`memory.remember` 拒绝含敏感模式文本。原始
  note、Download 与 export 仍是用户自己的原始数据。
- 阶段 3 安全补充（2026-12-19，含同日两轮评审修正）：自动 retain 回合同样禁止写
  secrets/审批结果，且使用 `approvalDisabled` 防止隐藏回合产生审批卡；回合结束后
  host 先应用 `supersededBy`，再扫描本回合变更的 note/page 并把 secrets/PII 原地
  脱敏（保留文件模式与合法 UTF-8，失败进入 `redactionFailed` 并在 notice/UI 提示；
  不会回写匹配值到日志或 notice），prompt 本身并不保证模型未写入，因此不能把写入侧
  说成强制拦截；retain 回合失败只附 `memory-retain-failed` notice；云 host 写
  sidecar/脱敏前拒绝符号链接目录与文件；彻底删除 tombstone 不含正文，`rm` 参数由
  校验后的 botId/plain basename 构造并通过 `argv` 直接执行；删除/expire/supersede
  用 `/usr/bin/realpath` 拒绝符号链接和越界路径，但校验与操作之间仍有 TOCTOU 窗口。
- **失败降级（阶段 2 要求）。** Memory 不可用、损坏或超时时，普通 turn 继续；UI 显示
  可执行错误。cloudHost 与 detached/rayrun_agent 召回失败/超时都返回不可用提示块且
  不阻塞 turn。
- **评测。** 建立 fake-layer 记忆任务：跨 session 偏好召回、stale/supersede、矛盾、
  误记、用户纠正、memory 不可用、召回延迟和额外 token 成本。先建立基线，不先承诺
  百分比；LongMemEval 类任务只作后续参考。
- 实现（2026-12-16）：`evals/suites/memory-preference-v1`、`memory-stale-supersede-v1`、
  `memory-conflict-v1`、`memory-correction-v1`、`memory-unavailable-v1` 五个
  fake-layer 套件覆盖上述场景并在报告记录 `blockBytes`、`estimatedTokens`（bytes/4）
  与 `latencyMs` 基线；不设百分比门槛；`tools/bot-eval/test/runner.mjs` 纳入
  `npm test`。真实模型基线（2026-12-16）：5 个一次性 bot 在真实云电脑上跑
  preference/supersede/conflict/correction/unknown，5/5 关键词检查通过；回合墙钟
  6.2–9.1 s，recall 估计 20–123 tokens，实际 input 182–518 / output 3–467 tokens
  （cacheRead 6016–6272），审批 0；单样本基线，不承诺百分比；详见 status §3.1。
  可重复实时评测（2026-12-19）：`tools/bot-eval/live-memory.mjs` 通过 cloudHost 在
  一次性 `dsh-bot@1` 机器上跑 5 场景 × 3 次，15/15（`pass^3=true`），审批 0；回合
  墙钟 p50 5.67–5.86 s、p95 5.68–7.77 s，total tokens p50 5,858–6,183；仍是单一
  suite 小样本，不是通用能力百分比。

## 4. Skills：后续轨道，暂不实现

矩阵中的 `skills` 目前只是 `bot.json` 字段，没有 UI 或执行语义。Skills 轨道的前置条件是：

1. 确认 DSH 的 skill 加载/选择/执行契约（属于 DSH，不属于 Rayrun 平台）。
2. 在 bot 层做只读“Registered skills”展示，并明确是否已执行。
3. 验证执行后再开放编辑或选择。
4. 平台不定义技能格式，不做技能市场。

在 1 完成前，不展示一个看起来能用、实际只是字段的技能 UI。

## 5. 平台轨道：Agent State Contract v0

> 这条轨道是提案，不排期，也不阻塞阶段 1；只在第二个 bot 系统出现后评审是否平台化。

### 5.1 今天已有的原语

- `/workspace` 跨 stop/start 持久。
- `rayrun_files` 支持 list/upload/download。
- `runtime.*` 支持常驻 host（1.2.0+；生产已部署的版本以状态文档为准）。
- bot host 自己维护 session/transcript 和每 bot 目录。

阶段 1 不需要平台改；这很重要，否则 bot 产品会被平台排期阻塞。

### 5.2 建议的平台契约（提案，不是今天已有 API）

| 能力 | 建议 |
| --- | --- |
| Agent 身份 | 每个 agent 一个稳定 id，和 user/sandbox 绑定 |
| State root | 每个 agent 声明自己的持久目录；平台只保证持久化，不解释内容 |
| Manifest | `agent.json`：id、name、framework、version、state roots、runtime name |
| 文件原语 | 通用 list/read/write/delete；不提供 memory 语义 |
| 生命周期 | export、delete、retention、quota；destroy 仍由人类明确请求 |
| Runtime | 复用现有 `runtime.*`；框架自带入口 |
| 观测 | runtime 生命周期、成本归因；不读取 state 内容 |
| 安全 | state 不是审批/安全隔离边界；secrets 不进入 state |

平台不应该提供：

- “记忆总结”或“遗忘”API；
- 技能格式或技能市场；
- 面向某个 bot 产品的 Memory UI。

### 5.3 为什么这能吸引其他 bot 系统

其他 bot 框架需要的是：

- 用户自己的持久云电脑；
- 稳定的 runtime 托管；
- 一个可读写的 agent state 目录；
- 用户自己的模型 key、账单和审批边界；
- 清楚的导出、删除和计费契约。

它们不需要 Rayrun 替它们决定“记忆是什么”。平台把 memory 做成产品，反而会把
Rayrun Bot 的产品假设强加给其他系统。

### 5.4 第二个消费者门

只有在出现**第二个** bot 系统明确需要同一套 state 契约时，才把它抽象成平台 API。
此前保持：

- 路径约定 + 文件原语；
- 本仓库作为参考实现；
- 文档化 adapter，而不是平台核心。

## 6. 外部记忆引擎：Hindsight 评估

[Hindsight](https://github.com/hindsightai/hindsight)（`hindsightai/hindsight`，原
`vectorize-io/hindsight`）是 MIT 许可的 agent memory 系统：retain/recall/reflect、
world facts/experiences/observations/mental models、banks、Memory Defense，后端是
Python + PostgreSQL/pgvector（或嵌入式 pg0），也有 Cloud 和 MCP/DSH 集成。

它的 DSH 原生插件按 **workspace root** 建 bank，而我们的多个 bot 共享一个 workspace；
直接装会让同机 bot 共享记忆。需要 per-bot bank adapter 或上游支持，不能直接搬。

**结论：借模型，不整体整合；最多作为可选、自托管的 backend。**

借：

- 记忆类型（facts/experiences/observations/pages）和 pages/mental models 的产品表面。
- provenance、证据、置信度、时间、supersede 语义。
- Memory Defense 的 secret/PII redact/block 思路。
- retain/recall/reflect 生命周期和 DSH 事件映射作为 adapter 蓝本。
- 跨 session 记忆评测方法；LongMemEval 类任务作为后续基线。

不整体整合：

- Python + PostgreSQL/pgvector 与零依赖、无构建步骤冲突；App 和 Windows 成本过高。
- 默认自动 retain/reflect 会增加模型成本和延迟；必须 opt-in。
- Cloud 会让记忆离开用户云电脑；不作为默认路径。
- Hindsight 的 per-workspace bank 与 per-bot 记忆不匹配。
- 记忆语义、审阅、遗忘和审批边界应留在本产品。

**可选 backend 的触发条件（唯一定义）：** 阶段 2 评测完成，且文件方案被证明不够；
由产品决策启动。满足后再走下面的决策门：

1. 在一次性 Rayrun 沙箱自托管 Hindsight，优先嵌入式/免 Docker 方案，用 DeepSeek 模型。
2. 验证 per-bot bank、DSH headless turn、session replay、worker 委派和隔离。
3. 测量安装体积、内存、启动、recall 延迟、额外 token 成本和失败降级。
4. 用同一组记忆任务比较文件版与 Hindsight；只有明显胜出且资源可接受才接。
5. 接入形态是用户自己的 URL/MCP/HTTP backend，默认关闭；不打包 server，不走 Cloud
   默认路径，不 fork Hindsight。

### 6.1 Hindsight 评估计划（2026-12-19，仅计划，未启动）

**触发状态：** 阶段 2 真实模型评测（5 场景 × 3 次，15/15，`pass^3=true`）已完成，
文件方案尚未被证明不够；按 §6 唯一触发条件当前**不启动** spike、不引入依赖、不建
沙箱。只有文件方案在评测/真实使用中被证明不足且产品明确决定启动时，才执行本计划。

1. **预算与批准：** 明确一次性 Rayrun 沙箱预算（机时 + 模型 token），人工批准后创建；
   记录版本（DSH/dsh-rayrun-computer/插件/镜像/模型/凭据名）与开始/结束时间。
2. **一次性环境：** 在用户自己的 Rayrun 账号创建一次性沙箱（`dsh-bot@1` 或等效
   Linux 镜像，2 vCPU / 4 GB 起，有界 lifetime，`idle_action: pause`），在沙箱内
   自托管 Hindsight（优先嵌入式/免 Docker 方案，DeepSeek 模型）；**不修改、fork、
   vendor `dsh-rayrun-computer`**，不把 Hindsight 打包进插件或 App，不走 Hindsight
   Cloud。收尾 stop；按用户明确授权 destroy，并确认 live machines=0。
3. **per-bot bank 映射：** 验证每个 bot 独立 bank/id（例如 `botId`），同一机器两个
   bot 的记忆写入/召回不串；若无法做到 per-bot，记录原因并停止接入。
4. **DSH 适配：** 验证 headless turn、session replay、worker 委派和既有审批/RPC 表面；
   retain/recall/reflect 生命周期映射为 adapter 蓝图；失败降级不阻塞 turn，不改变
   Memory 是上下文不是证据/审批的规则。
5. **资源读数：** 记录安装体积、常驻内存、首次启动与冷启动时间、recall 延迟 p50/p95、
   每次 retain/reflect 额外 token 与费用、失败率与降级行为。
6. **对比评测：** 复用现有 5 个记忆场景 × k=3，并补充 LongMemEval 类与多轮 session
   任务；相同机器、模型、提示和预算下对比文件方案 vs Hindsight，记录逐次结果、
   `pass^1`/`pass^k`、成本与失败案例；不设"必须胜出"的预设结论。
7. **决策门：** 只有同组任务明显胜出、资源可接受、安全/隐私契约满足（默认关闭、
   用户自己的环境、导出/彻底删除可用、secrets 不入日志/报告/状态）才接入；接入形态
   是可选、默认关闭的自托管 URL/MCP/HTTP backend adapter；否则保留文件方案并在
   状态文档记录实验结论。
8. **产物：** 脱敏报告（版本/指标/结论/限制）+ 清理记录；结果写入 `12-status.md`
   §3.1、`version-matrix.md` 与 `10-rayrun-verification.md`；未启动前只保留本计划状态。

## 7. 和 Rayrun 侧 Claude 终端的协作

如果指的是 `dsh-rayrun-computer` 的 Claude 终端：**不共同制定整份 Memory/Skills
计划，只做接口评审。**

建议给它一页契约草案，问三个问题：

1. `bots/<id>/memory/` 是否可以作为长期路径，还是平台希望统一成 `agents/<id>/`？
2. `rayrun_files` 的 list/download 是否有原子性、配额、保留期限制？
3. 平台是否计划提供通用的 agent state manifest/export/delete，还是继续只提供
   workspace + 文件工具？

结论只影响契约，不阻塞阶段 1。阶段 1 继续使用现有路径和文件工具；不在本仓库修改
`dsh-rayrun-computer`。

## 8. 路线图

| 阶段 | 内容 | 依赖 |
| --- | --- | --- |
| 已完成（2026-12-13；真实云电脑 E2E 2026-12-16） | 阶段 1：只读 Memory tab + prompt + host `memory.list/read` | 本仓库 |
| 后续 | 阶段 2：Memory Contract v0、写入/召回/审阅策略、secret 扫描、supersede/expire/export、pages 契约与只读展示、记忆评测 | 已实现（2026-12-16；2026-12-19 补 detached/rayrun_agent 召回 E2E、首轮超时修复与 5×3 实时评测）：只读契约、expire/supersede、pages 只读、两路召回、Remember this、扫描脱敏、结构化导出与记忆评测基线；自动 retain 见阶段 3，向量/图检索待评测 |
| 后续 | 阶段 3：自动总结/整合、pages 自动生成/更新、彻底删除 UI（或单独设计）、可选 backend adapter | 已实现非条件项（2026-12-19）：opt-in 自动 retain（cloudHost chat/routine）、pages 更新、彻底删除/tombstone；可选 backend adapter 未实现，Hindsight 计划见 §6.1 |
| 条件 | 自托管 Hindsight spike（触发条件见 §6） | 阶段 2 后；当前未触发，仅 §6.1 计划 |
| 后续 | Skills 轨道：DSH skills 契约验证、只读展示、执行 | DSH |
| 条件 | Agent State Contract v0 草案；仅在第二个 bot 系统出现后评审，不排期 | 平台 |
| 门 | 第二个 bot 系统出现后再平台化 state API | 生态 |

## 9. 开放决策

| 问题 | 选项 | 建议 |
| --- | --- | --- |
| Memory 第一版只读还是可编辑？ | 只读 / 可编辑 | 只读；bot 拥有写入，用户先审阅 |
| 彻底删除何时做？ | 阶段 2 / 阶段 3 | 已按阶段 3 实现（2026-12-19）：用户明确动作 + 二次确认；tombstone 元数据 + 内容物理删除，不保留正文 |
| 路径用 `bots/<id>/memory` 还是 `agents/<id>/`？ | 保持 / 平台统一 | 保持，平台契约后续定义映射 |
| Skills 何时展示？ | 现在 / DSH 契约后 | DSH 契约后 |
| 平台是否吸收 memory 语义？ | 是 / 否 | 否；平台只做通用 state 原语 |
| 是否整体引入 Hindsight？ | 核心依赖 / 可选自托管 backend | 可选 backend；默认关闭，不打包 server |
| Hindsight bank 如何映射？ | workspace / per-bot | per-bot；做不到就不接 |
| Hindsight spike 何时启动？ | 阶段 2 后 / 文件方案不够 | 见 §6 触发条件；2026-12-19 仅写 §6.1 评估计划，未启动 |
| 是否默认自动 retain？ | 默认开 / opt-in | 已按 opt-in 实现（2026-12-19）：每 bot 默认关闭、可见 notice、可关闭、合并模型 usage；支持 cloudHost chat 与 routine 回合 |
| Pages 何时做？ | 阶段 2 / 阶段 3 | 阶段 2 契约与只读展示；阶段 3 已实现随 retain 或手动 `memory.refreshPages` 生成/更新（2026-12-19） |

## 10. 相关文档

- [Bot 模型](../02-bot-model.md)：`skills`、session/memory 的定义。
- [系统架构](../01-system-architecture.md)：控制面/执行面与状态权威。
- [云端 bot runtime](../04-cloud-host.md)：per-bot 目录、session、队列。
- [集成与平台需求](../08-integration.md)：平台缺口与后续能力。
- [Grok Bot 功能矩阵](../research/grok-bot-feature-matrix.md)：记忆/Skills 的差距口径。
- [灵感与取舍](../research/inspiration.md)：独立记忆与 v0.2 记忆审阅方向。
- [Hindsight](https://github.com/hindsightai/hindsight)：外部记忆引擎参考；不是本仓库依赖。
- [Hindsight DSH 插件](https://github.com/hindsightai/hindsight/blob/main/hindsight-integrations/coding-agents/src/dsh.ts)：
  retain/recall 生命周期和 per-workspace bank 的参考实现。
