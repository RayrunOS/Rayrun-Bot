# 桌面安装器计划（B1，v1.0）

> 状态：2026-12-03。**Proposal / 未实现。** 本文把 ADR-014 的 B1（预配置 DSH
> 发行包）落成可执行计划：给“愿意自带 Rayrun 账号和 DeepSeek key、但不想用命令行”
> 的普通人一个安装包，装好官方 DSH 和两个插件，打开即进入 Bots。
> 设计背景见[桌面发行版](../design/desktop-distribution.md)；产品方向见
> [产品方向](../00-product-direction.md)；实现状态仍以 [`12-status.md`](../12-status.md)
> 为准。本文不把计划写成已实现。

## 1. 目标与非目标

### 1.1 目标

在一台干净的 Windows（先）或 macOS（后）机器上：

1. 用户下载一个签名的 Rayrun Bot 安装包；
2. 安装器检测或安装官方 DSH 桌面，把 `dsh-rayrun-bots` 和
   `dsh-rayrun-computer` 两个已发布 tarball 写进 `profiles/desktop`；
3. 用户打开 Rayrun Bot，直接看到 Bots；
4. 首启向导完成 Rayrun 连接、DeepSeek key、选择或创建云电脑、创建第一个 bot；
5. 全程不需要终端、不需要手动 `dsh plugin add`。

### 1.2 非目标

- 不做托管账号、代收代付、项目方中继或 key 托管；用户仍然自带 Rayrun 和 DeepSeek。
- 不自动创建或销毁云电脑；创建前必须显示费用并由用户确认。
- 不 fork、不修改、不 vendor DSH 和 `dsh-rayrun-computer`。
- 不做自建薄壳（方案 C）或自定义整包发行版（B2）；B2 只在 B1 被证明不够时升级。
- 不做移动 App；手机审批属于 v0.2 的 IM 路径。

## 2. 用户分级与产品形态

| 分级 | 定义 | 产品形态 | 安装/运行 | 状态 |
| --- | --- | --- | --- | --- |
| A | 已有 DSH、能接受命令行或插件管理 | 插件包 | `dsh plugin add` 或 DSH plugin market；运行 `dsh web` / DSH 桌面 | 现在可用（`0.1.1-alpha.6`，pre-alpha） |
| B | 不会/不想用 DSH CLI，但愿意自带 Rayrun 和 DeepSeek 账号 | Rayrun Bot 桌面安装器（B1） | 一个签名安装包；首启向导 | **本文计划；未实现** |
| C | 不愿自带账号/key，希望注册即用 | 托管 SaaS / 转售 | 网页或手机 App | 当前产品明确不做 |

B 类仍然要完成三件外部事情：注册 Rayrun 并拿 API token、注册 DeepSeek 并拿 API
key、确认云电脑费用。安装器能把这些收进一个向导，但不能消除它们。是否值得为 B
做安装器，取决于这三步的完成率；首启测量必须记录每一步的流失。

## 3. 已确认事实与阻塞

以下事实来自 [桌面发行版](../design/desktop-distribution.md) §2 和
[`10-rayrun-verification.md`](../10-rayrun-verification.md) R-G001；它们是计划
的前提，不是本仓库已实现的能力。

| 事实 | 对安装器的影响 |
| --- | --- |
| DSH 官方桌面是 Electron，内置 dsh runtime，外部插件通过 profile 加载 | 安装器只需写 profile，不重写聊天 |
| 官方安装器不预装第三方插件；official bundle lists 编译进 DSH 安装 | 必须由我们写 `profiles/desktop` 或走 plugin manager |
| `dsh plugin --profile desktop ...` 被 Electron App 独占，CLI 报错 | 不能依赖 CLI；注入方式必须由 D-S1a 确认 |
| DSH desktop 官方只支持 Windows/macOS；Linux 不是 release target | Windows 先做；Rayrun 的 Linux 机器不能替代验收 |
| DSH 用官方 `electron-updater`；插件不在同一个更新单元 | DSH 用官方更新；插件用我们自己的签名 manifest/bootstrap |
| 官方安装器/再分发条款、DSH 商标、desktop analytics 未确认 | 发布前必须拿到明确结论；否则 B1 不能发 |
| external plugin 自动更新机制未确认 | 不依赖自动更新；MVP 可要求重跑安装器 |

## 4. D-S1a 执行手册（Windows 优先）

D-S1a 是 B1 的 go/no-go。没有通过它，不写安装器业务代码。需要一台干净的
Windows 11 机器或 VM（管理员权限、可重装、无既有 `DSH_HOME`）。

### 4.1 记录基线

- Windows 版本/build、CPU 架构、是否管理员；
- 官方 DSH 桌面安装包版本、下载 URL、SHA-256；
- 安装后的 DSH 版本、`DSH_HOME` 实际路径、`profiles/desktop` 路径；
- DSH 安装目录、内置 Node/pnpm 路径、进程树；
- 默认打开页面、Bots 入口是否出现。

不要假设路径；全部记录实际值。

### 4.2 插件写入方式

依次尝试并记录结果：

1. `dsh plugin --profile desktop add <tarball>`：预期被拒绝，记录错误文本。
2. DSH plugin manager / Plugins 页：从本地 tarball 安装两个插件，记录是否需要
   重启、是否有确认弹窗、profile 文件前后 diff。
3. 关闭 DSH 后直接写 `profiles/desktop`，再启动：只作为安装器的候选机制；记录
   最小必要文件、权限、锁文件、pnpm store 位置。
4. 检查 DSH 是否提供受支持的 provisioning CLI、深链或配置项。若没有，向上游
   提 issue/PR；安装器不采用未经验证的私有写入方式。

### 4.3 验收清单

1. 无 DSH → 运行安装器 → 官方 DSH 安装完成，两个插件出现在 `profiles/desktop`。
2. 启动 DSH → Bots 入口、client half、health 正常；没有手动插件步骤。
3. DSH 从 N 升级到 N+1 → 插件和 profile 保留；不保留时 bootstrap 幂等修复。
4. 插件从 N 升级到 N+1 → 签名/哈希失败时停止并保留旧版本；模拟断电/磁盘满可回滚。
5. 断网/离线安装 → 失败即停，不留半装状态。
6. 卸载 → profile、token、workspace 的处置符合文档；不留下孤儿。
7. DSH analytics 能否声明/关闭；安装器再分发条款与商标使用有明确结论。
8. 版本矩阵：DSH desktop、两个插件、云端镜像 DSH 至少覆盖当前支持范围。

第 1–6 项全通过、第 7 项有明确结论、第 8 项有表，B1 才算可进入实现；否则停止，
记录缺口，不把安装器写成可用。

### 4.4 记录位置

- 验收证据写入 [`10-rayrun-verification.md`](../10-rayrun-verification.md) 的新
  D-S1a 条目；
- 实现状态和缺口写入 [`12-status.md`](../12-status.md) §4；
- 版本组合写入 [`version-matrix.md`](../version-matrix.md)。

## 5. 安装器 MVP 设计

### 5.1 输入

安装器只从固定 HTTPS 源取三类产物，并全部校验：

- 官方 DSH 桌面安装包（固定版本、SHA-256）；
- `dsh-rayrun-bots` 与 `dsh-rayrun-computer` 的已发布 tarball（固定版本、SHA-256）；
- 一个签名的 bootstrap manifest（版本矩阵、哈希、安装顺序、回滚信息）。

manifest 的草案字段（实现前以 D-S1a 结论为准）：

```json
{
  "schema": 1,
  "app": "rayrun-bot",
  "version": "0.1.0",
  "dsh": {
    "version": "0.2.2-rc.5",
    "url": "https://...",
    "sha256": "..."
  },
  "plugins": [
    {
      "name": "dsh-rayrun-bots",
      "version": "0.1.1-alpha.6",
      "url": "https://...",
      "sha256": "..."
    },
    {
      "name": "dsh-rayrun-computer",
      "version": "1.3.2",
      "url": "https://...",
      "sha256": "..."
    }
  ],
  "minDsh": "0.2.0-rc.2",
  "signature": "..."
}
```

### 5.2 流程

1. 校验安装器自身签名和 manifest 签名；失败即停。
2. 检测 DSH：已安装且版本在支持矩阵内 → 复用；未安装 → 安装官方包。
3. 用 D-S1a 确认的方式把两个插件写入 `profiles/desktop`；不覆盖用户已有 profile、
   session、token 或 workspace。
4. 写 bootstrap manifest（版本、哈希、安装时间）；任一步失败 → 回滚本次写入，
   保留旧 profile，给出可执行提示。
5. 启动 DSH，进入 Bots Setup；不把 token/key 写入安装包、日志或 manifest。
6. 首启向导：Rayrun 连接 → DeepSeek key → 选/建云电脑（显示费用并确认）→ 第一个 bot。

### 5.3 更新与卸载

- DSH：官方 updater，安装器不接管。
- 插件：MVP 先要求重跑安装器；后续用签名 manifest + 暂存 + 原子切换 + 回滚，
  复用 [`tools/update-poc`](../../tools/update-poc/README.md) 的内核。
- 卸载：默认保留用户数据；提供“移除本地 profile”选项；绝不销毁云电脑，并提示
  停止计费需要用户自己去 Rayrun 控制台操作。

### 5.4 代码位置

暂定 `tools/installer/`（安装器不属于插件 runtime，也不进 npm 包），或独立仓库；
D-S1a 后决定。无论放哪里，都不修改 DSH 和 `dsh-rayrun-computer` 的代码。

### 5.5 测试

- 纯 Node 测试：manifest 校验、签名/哈希失败、版本矩阵、幂等计划、回滚计划；
- 干净 Windows VM：无 DSH、已有 DSH、断网、坏哈希、磁盘满、DSH 升级、卸载；
- macOS 在 P4 补。

## 6. 分阶段计划

| 阶段 | 内容 | 验证 |
| --- | --- | --- |
| P0 | D-S1a：Windows 干净机器跑完 §4.3 | 1–6 全过，7 有结论，8 有表；否则停止 |
| P1 | Windows 安装器 MVP：检测/安装 DSH、写两个插件、启动 Bots；不做自动更新 | 干净 VM 与已有 DSH 两种路径；坏哈希/断网 fail closed |
| P2 | 首启向导与费用确认：Rayrun token、DeepSeek key、选/建云电脑、第一个 bot | 真实账号走通；创建前出现费用确认；记录每步耗时与流失 |
| P3 | 更新/回滚/卸载：签名 manifest、原子切换、卸载数据处置 | 插件升级失败保留旧版；卸载无孤儿；文档同步 |
| P4 | macOS + Beta：签名/公证、5–10 名 B 类用户试用 | 安装→第一个 bot 成功率和耗时；失败可诊断 |

P0 是阻塞项。P1 之前不写安装器业务代码；P1 之前也不把 README 改成“下载即用”。

## 7. 安全不变量

- 安装包和 manifest 必须签名；tarball 必须校验 SHA-256；失败即停。
- 固定下载源；不新增项目方控制面或中继。
- 不把 Rayrun token、DeepSeek key 写入安装包、日志、manifest 或崩溃报告。
- 不自动创建/启动/销毁云电脑；创建前必须显示费用并等用户确认。
- 审批仍在本地 DSH host；安装器不执行机器动作，也不绕过审批。
- 默认无遥测；DSH 官方 analytics 必须声明或关闭后才能发布。
- 不 fork、不 vendor DSH 或 `dsh-rayrun-computer`；只分发已发布产物。

## 8. 验收标准

- 干净 Windows 机器：运行安装器 → 打开 Bots → 首启向导 → 第一个 bot，全程不需要
  终端或手动装插件；
- 已有 DSH：复用安装，不破坏 profile/session/token；
- DSH 升级：profile 与插件保留，或 bootstrap 幂等修复；
- 插件更新失败、坏哈希、断网、磁盘满：不半装、不丢旧版本、可回滚；
- 卸载：文档说明 profile/token/workspace 的处置，无孤儿；
- 安装包、日志、manifest 中无 secret；
- 版本矩阵、DSH analytics、再分发条款都有明确记录；
- 首启测量记录安装→第一个 bot 的耗时和每一步流失；在 Beta 前不承诺具体分钟数。

## 9. 未决项

| 问题 | 影响 | 何时决定 |
| --- | --- | --- |
| 先 Windows 还是 macOS | 首个安装器平台 | 建议 Windows；需要干净机器 |
| 官方 DSH 安装器/再分发条款与商标 | 能否发行 | D-S1a |
| `profiles/desktop` 的受支持写入方式 | 安装器核心机制 | D-S1a |
| 安装器代码位置与打包技术（NSIS/MSIX/pkg） | 维护成本 | D-S1a 后 |
| Rayrun 登录用 OAuth 还是粘贴 token | 首启体验 | 取决于 Rayrun 平台能力 |
| DSH analytics 能否关闭/声明 | 无遥测承诺 | D-S1a |
| 插件自动更新机制 | 普通用户的更新体验 | P3 |

## 10. 下一步

1. 准备一台干净的 Windows 11 机器或 VM；
2. 按 §4 跑 D-S1a，把证据写进 `10-rayrun-verification.md` 和 `12-status.md`；
3. 如果 1–6 通过，按 §5 在 `tools/installer/` 起 P1 骨架；
4. 如果不通过，记录阻塞，B1 保持在计划状态，不对外承诺“下载即用”。
