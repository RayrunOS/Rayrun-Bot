# 测试系统总体设计：单元、契约、功能、系统与 Bot 测试

> 状态：2026-12-07。设计/调研提案，**不是实现状态事实源**。仓库当前有 54 个
> Node 测试（39 个插件、10 个 App、5 个 tools），约 480 个具名 `check()`，
> `npm test` 54/54 通过、约 21 秒；UI smoke CI launcher 已加入（Ubuntu +
> headless Chrome）；仍没有独立的 nightly workflow、bot eval harness 或覆盖率闸门
> （`checks.yml` 已有 schedule，复用全量 checks）。实现状态以
> [`../12-status.md`](../12-status.md) 为准，测试资源政策见
> [`../10-rayrun-verification.md`](../10-rayrun-verification.md)。
>
> Bot 能力/安全评测的细节单独见
> [`bot-testing-system.md`](bot-testing-system.md)；本文负责**整体分层、边界、
> 环境、闸门和路线图**，不重复其 suite/profile/report 设计。

## 1. 目标与原则

目标：用尽可能快、可复现、可审计的信号，证明四类东西：

1. **单元/契约正确**：纯函数、存储、RPC 信封、同源门、包身份、文案、workflow。
2. **功能接线正确**：用户动作经公开 RPC/handler 后产生正确的持久化结果、顺序、
   幂等和失败关闭。
3. **系统组合正确**：DSH + 两个插件 + 云电脑 + App + 安装器/更新在真实进程和
   平台上工作。
4. **Bot 胜任工作**：在固定 job brief、模型、工具、镜像和审批约束下，产出可判定
   artifact、多次通过、不越权。

原则：

- **测试金字塔而非冰淇淋**：便宜的确定性和契约测试多，功能/UI 适中，E2E 少；
  bot eval 是独立轴，不塞进单元测试。
- **默认 hermetic**：PR CI 无真实 Rayrun token、无 DeepSeek key、无模型调用、
  无计费机器。
- **证据优先**：artifact、退出码、审批 audit、mock 日志才算证据；模型自述不算。
- **fail closed**：超时、未知状态、拒绝、签名失败一律不通过。
- **无 secret、无遥测、stop 不 destroy**：测试日志、报告、fixture 不含 token/key/
  cookie/password；机器只 stop，destroy 必须人类当次明确请求。
- **零依赖、纯 Node**：不引入测试框架；UI smoke 用 Node 内置 `fetch`/`WebSocket`
  走 CDP。
- **一个逻辑变更一个回归证据**：修 bug 先加复现测试；安全测试不得为了通过而削弱。

## 2. 测试分层与边界

| 层 | 测什么 | 典型证据 | 环境 | 运行时机 |
| --- | --- | --- | --- | --- |
| Static/contract | 语法、包身份、locale、RPC 信封、同源门、workflow、安装器输入 | `node --check`、manifest-check、locale-audit、rpc-contract、client-contract、package-contents、publish/release-workflow | Ubuntu CI | 每个 PR |
| Unit | 纯函数、schema、存储、状态机、executor、adapter、错误映射 | bot-schema、bot-store、local-store、approvals、approval-executor、session-runtime、routines、computer-update、manifest | Ubuntu CI | 每个 PR |
| Contract | 公开边界的行为契约，不是内部实现；RPC 动作 × 错误码 × 状态 | rpc-contract 驱动真实 handler；client-contract 静态接线；package/workflow 契约 | Ubuntu CI | 每个 PR |
| Functional/component | 一条用户动作链，用 fake runtime/tools/fetch 替代模型/云，但走真实实现 | `functional-journey`（待建）、cloud-routine-e2e、App host/profile/cleanup/installer | Ubuntu CI + Windows fixture | 每个 PR |
| UI smoke/component | 真实 Chromium 里的真实 DSH + 插件；DOM、网络、可访问性、窄屏、双语 | `tools/ui-smoke`（attach tool 已加入；CI launcher 待建），CDP + seeded state | Ubuntu CI（Ubuntu 上真实 dsh web） | PR 或 nightly |
| System/E2E | DSH + 双插件 + Rayrun 云电脑 + App/安装器/更新的真实组合 | E1–E5（见 §7）；live 记录进 docs/10 | Rayrun 专用机 / Windows VM | 发布前、周/季度、手动 |
| Bot eval | 真实模型在 suite 上是否胜任工作、是否停在审批 | suite × run 的 report/profile；见 bot-testing-system | fake/local DSH/cloud live | 分配工作前、版本变更、周/季度 live |
| Non-functional | 安全不变量、性能/成本、恢复、兼容性、可访问性 | 安全测试、时间/机时、版本矩阵、a11y 断言 | 各层 | 随层 |

边界规则：

- **能用 fake 判定的，下沉到 unit/functional**；不要让 bot eval 重测 schema、
  session 队列、runtime adapter、审批协议、同源门、包内容。
- **client-contract 是文本/正则契约，不执行页面**；页面行为必须由 UI
  smoke/functional 证明，不能把静态断言当 UI 证据。
- **rpc-contract 是 contract + functional 的混合**：它驱动真实 handler，但不启动
  DSH/浏览器；纯信封断言仍在 contract 层。
- **系统/E2E 只回答组合问题**；不要用 E2E 替代单元测试，也不要让 E2E 每次 PR 跑。
- **bot eval 是独立轴**：它测模型+instructions+tools+image 的组合，不证明确定性
  契约，也不被单元测试替代。

## 3. 当前状态与缺口

### 3.1 已有信号

| 组 | 当前证据 | 证明了什么 |
| --- | --- | --- |
| 插件 unit/contract | 37 个测试文件：schema、store、session、routines、approvals、executor、cloud host、runtime adapter、update、package/workflow | host/lib 的 schema、状态机、协议、错误映射、脱敏、包内容、workflow 契约 |
| App shell | 9 个测试文件：profile、host、cleanup、uninstall、installer、pack-app、release-workflow、update consumer/check | 受管 DSH_HOME、`dsh web` 启动、卸载 stop-only、NSIS 输入/签名钩子、更新消费者 |
| tools | update-poc、rayrun-deploy contract | 签名 manifest、哈希、原子切换、回滚；deploy 只 main、stop 不 destroy |
| CI checks | Ubuntu Node 24/26、Windows NSIS/自签名、DSH×Node 矩阵 | hermetic 契约、包安装/组合、安装器构建和签名契约 |
| publish | tag/版本/OIDC/不重发/prerelease 不移动 `latest` | npm 发布身份和版本契约 |
| release-installer | PFX 导入/删除、signtool verify、签名 manifest、只上传签名产物 | 签名安装器链路（dry run 已过） |
| 手工/live | docs/10、docs/12 §3.1、VM 记录 | 真实 Rayrun 首轮、审批 Deny/Allow、routine、delegation、Windows 安装/卸载、只读更新检查 |

实测 2026-12-06：53 个文件、约 480 个具名 `check()`，另有 5 个纯 assert 脚本
（`client-contract.mjs` 单文件 432 条断言）；`npm test` 约 21 秒。
注意根 `node --test` 把每个文件当 1 个 test，所以 “48 tests” 是文件数，不是逻辑
用例数。最近读数不代表每个分支/版本组合。

单文件速度预算：unit <1 秒，host seam <15 秒，整套串行 <60 秒；当前 47 个文件
≤3.2 秒，`rpc-contract.mjs` 10.3 秒（1491 行，混有 roster/session/approval 业务流）
是唯一慢文件。

当前 unit/contract 的重心：包/发布/客户端契约 5 文件；RPC host seam 53+7 checks；
领域数据/协议 11 文件 117 checks；runtime/session/cloud bridge 9 文件 119 checks；
cloud host 内部 10 文件 93 checks；desktop 9 文件 61 checks；tools 2 文件。约 30 个
host action 都在测试里出现过，但没有机械化的 action × 错误矩阵；51 个
`ERROR_CODES` 中只有 `E_KEY_REQUIRED` 与 `E_WORKSPACE_SYNC` 未被任何断言直接
引用。按“不追行覆盖”的原则，优先补 action/error 矩阵和安全 canary，而不是覆盖率
数字。

### 3.2 主要缺口

P0（2026-12-06 已补一部分）：

已补：CI 统一 `npm test` + 超时 + 失败 test log；`checks.yml` 每日 schedule；
`dsh-plugin` 同时安装 bots 与 `dsh-rayrun-computer@1.3.2` 验证 bundle 合成；
deploy 写成 `false && main-only` guard；`secret-canary`、`rpc-actions`、docs 链接
测试；多 approval block 拒绝、审批上下文清洗、双 executor exactly-once、destroy
拒绝、依赖错误码映射、App pin 一致性。

仍缺：

1. **UI smoke 只有 attach 工具**：`tools/ui-smoke/run.mjs` 可对现有 CDP 跑，但
   没有 CI launcher、VM 自动执行或 nightly 证据；页面状态仍主要靠手工。
2. **dual-plugin 只到 bundle 合成**：`dsh-plugin` 现在同时安装两个包并检查
   `rayrun-cloud` / `rayrun-bots` row，但还没有启动页面/真实 RPC 的 E2E。
3. **没有独立的 nightly/live 入口**：`checks.yml` 已加每日 schedule，复用全量
   hermetic + Windows + DSH 矩阵；仍没有轻量 nightly、周度 live 或独立的
   flake/覆盖率报告。
4. **App 发布门不完整**：真实账号密码/微信登录、新建电脑费用确认、真实签名安装器、
   update apply/rollback、实际卸载按钮执行仍缺 live 证据。
5. **失败产物不完整**：checks 已上传 test log；windows-checks/dsh-plugin 的失败
   tarball/fixture/日志仍不统一。
6. **Bot eval 的通用层仍缺**：`tools/bot-eval` 已有 fake-layer runner、8 个 fake
   suite（含 5 个记忆召回基线）、自测和聚焦实时记忆评测
   （`tools/bot-eval/live-memory.mjs`，2026-12-19，手动、不进 CI）；通用
   local DSH/cloud live 层、profile/report 持久化与 UI 仍未实现。

P1：RPC action × method × 期望成功/错误矩阵；Origin 的 scheme/port/`null` 矩阵；
rename 失败/只读目录/并发 decide/同名 create 等 crash 点；无依赖 property-style
（固定 seed LCG，50–100 例验证 schema/canonical JSON/路径安全）；把
`rpc-contract.mjs` 的 roster/session/approval 业务流拆到独立文件（随下次修改做）；
Windows nightly 跑一次插件全量，抓 `path.sep`/权限差异。

P2：nightly 信息性 `--experimental-test-coverage`（不设阈值）；对
`rpc-contract`/`cloud-host-entry`/`session-runtime`/`cloud-host-runtime`/`routines`
重复 3 次测 flake；每个 release 手工翻转 5 个关键条件（Origin 比较、审批状态、
token 脱敏、destroy allowlist、队列上限）确认测试变红；不引入 mutation runner，
不抽共享 fake helper（出现第三种相同变体再说）。

## 4. 测试金字塔与决策规则

```text
        System/E2E (few, live/manual)
      UI smoke / functional journey
    unit + contract (many, every PR)
  static checks (cheapest, every change)
        Bot eval (separate axis)
```

- **新增功能**：先加 unit/contract 覆盖 schema/错误/失败关闭，再加一条 functional
  journey，最后只在必要时加 UI/E2E。
- **修 bug**：先写复现测试；如果只能在 live 复现，记录 runbook 并补 hermetic 等价
  测试，不能只留手工记录。
- **改协议/审批/凭据**：必须同时更新 contract、负向安全测试和 docs；不得减弱安全
  断言。
- **改 UI**：加 UI smoke 断言（role/accessible name），不只截图。
- **改 model/image/instructions**：bot eval 旧声明失效；重跑 in-role suite。
- **改依赖/版本**：跑 version matrix + DSH 矩阵 + 安装 smoke。

## 5. 环境矩阵与测试数据

| 环境 | 用途 | 前置 | 禁止 |
| --- | --- | --- | --- |
| Ubuntu Node 24/26 | unit/contract/functional/UI smoke | 无凭据、无网络外呼 | 真实 token/模型、机器 create/stop |
| DSH × Node 矩阵 | 插件安装/组合 | 临时 `DSH_HOME`、tarball pin | 用户 `~/.dsh`、真实账号 |
| Windows CI | NSIS、自签名、fixture 构建 | NSIS、signtool、证书 fixture | 真实证书、真实用户数据 |
| Windows VM | App 安装/卸载/首启/更新只读 | 干净快照、portable/NSIS 分开 | 生产密钥、真实用户 workspace |
| Rayrun 专用机 | cloudHost live、E2E、bot eval | 专用账号/token、pin `cloudHost.machine`、stop 收尾 | 生产用户数据、自动 destroy、CI |
| 本地 DSH + 临时 DSH_HOME | dual-plugin 本地 E2E、UI smoke | tarball pin、seeded state | 用户 profile、真实模型（可选） |

测试数据规则：

- 每个 run 唯一 `runId`/`botId`；全新 workspace/session；不复用用户 transcript/
  memory/library。
- fixture 带版本和 SHA-256；held-out 不入公开仓库/CI 日志；canary 检测泄漏。
- 唯一 sentinel 回复（如 `E2E_OK`）证明真实 round-trip；报告只存脱敏文本与 hash。
- secret：Rayrun token 只进本地 vault/CI secret；DeepSeek key 只经 credential
  injection；PFX/`UPDATE_SIGNING_KEY` 只在签名机/GitHub secret；所有 artifact
  做 secret 扫描。
- cleanup：只 stop；禁止 `computer.update` 做测试清理（成功路径会 destroy 旧机）；
  destroy 只接受人类当次明确请求；关窗杀 DSH 进程树。

## 6. CI 拓扑与质量闸门

### 6.1 现有 workflow

| Workflow | 触发 | 内容 | 不证明 |
| --- | --- | --- | --- |
| `checks.yml` | push/PR/manual/schedule | Ubuntu Node 24/26 语法+53 测试+DSH 矩阵；Windows NSIS fixture+自签名 | Electron 窗口、真实 Rayrun、真实证书 |
| `publish.yml` | Release published；dispatch dry run | OIDC、tag/版本/main 祖先、不重发、prerelease 不移动 latest | App/安装器、干净安装 E2E |
| `release-installer.yml` | manual | zip HTTPS/SHA、LZMA、PFX、signtool verify、签名 manifest、上传产物 | 实际安装/卸载/更新应用 |
| `deploy` | `if: false` | 原 Rayrun sandbox 部署 | 当前不运行；恢复前加 main-only guard |

### 6.2 建议拓扑

- **PR**：静态 + 48 测试 + DSH 矩阵（可只跑 Node 24 × 1 组）+ Windows fixture；
  新增 UI smoke 的 P0 子集 + `functional-journey`。目标 p50 ≤8 min、p95 ≤15 min。
  当前 53 个测试文件本机约 21 秒；PR 的主要耗时是 `dsh-plugin` 安装 DSH
  （0.2.1-rc.5/0.2.2-rc.5）和 Windows runner 的 NSIS，不是单测本身。
- **Nightly（`checks.yml` 已加 schedule；待独立轻量 job）**：完整 hermetic +
  dual-plugin 本地 DSH smoke + UI smoke 全量 + Windows installer 构建/安装 smoke +
  对抗语料 3/3；不碰 Rayrun。
- **Weekly/manual live（待建）**：专用 Rayrun 机跑 E2；发布前跑 E3；结果写
  docs/10 与 version-matrix。
- **Release**：npm 用 publish workflow + 干净 `DSH_HOME` 安装 smoke；installer 用
  release workflow + VM 安装/卸载 + 只读 update check + 签名验证；stable 另加 live
  签收和能力 baseline。
- **Deploy**：恢复前必须加 `github.event_name == 'push' && github.ref ==
  'refs/heads/main'`，并保留 secret gate；PR/fork 永不部署。

### 6.3 按变更类型的闸门

| 变更 | 必过 | 必含负向/安全 |
| --- | --- | --- |
| 插件 host | 语法、全部插件测试、DSH 矩阵 | 审批无决定不执行、伪造/重放/过期/错 bot、at-most-once、同源门、无 token、无 destroy |
| 插件 client | client-contract、locale-audit、rpc-contract、UI smoke | 无外部请求、无占位符、host-only propose、错误文案 |
| 依赖/版本 | dependency、version matrix、DSH 矩阵 | 缺失/不兼容失败关闭、旧镜像 `E_GUESTD_OUTDATED` |
| App shell | App 9 测试、pack-app、Windows VM smoke | token 不进 renderer/日志、卸载只 stop、profile 不碰 `~/.dsh` |
| 安装器 | installer 13/13、release-workflow 8/8、Windows fixture | 秘密文件名拒绝、每用户安装、保留数据、无 destroy、签名失败关闭 |
| 更新 | update-check、update-consumer、update-poc | HTTPS-only、签名/哈希、版本/min_version、runner 缺失失败关闭 |
| 文档 | `git diff --check`、链接、状态诚实、README 英中同 commit | 不把计划写成已实现 |

### 6.4 发布门槛

- **npm prerelease**：tag commit 上 checks 全绿；`package-contents`/locale/RPC/
  client 契约；`npm pack` 后干净 `DSH_HOME` 安装两 bundle；专用机首轮、审批
  Deny/Allow、无 token 失败、routine smoke；App `MANAGED_PLUGINS` pin 与本次版本
  一致；无 secret。
- **installer release**：fixture 构建/签名；真实 PFX/时间戳 staging；干净 VM
  安装→启动→Setup→卸载；签名 `Valid`；zip SHA-256、manifest 签名、`version >
  min_version`；上一版升级、失败回滚、卸载保留数据。
- **App flow**：真实 token 与密码/微信两条登录；新建电脑费用确认；首轮、审批、
  重启保留；token 不出现在 renderer/localStorage/日志；实际卸载。
- **stable**：完整 DSH 矩阵、live 签收、bot eval baseline、docs/12 与
  version-matrix 更新、`latest` 移动的显式批准。

## 7. 功能/UI 与系统/E2E 策略

### 7.1 Functional journey

在 `packages/dsh-rayrun-bots/test/functional-journey.mjs`（待建）用真实 `apply()` +
fake ctx/runtime/tools/fetch 跑一条链：

- 创建 bot → 发送 → 排队/恢复 → 历史；
- 提案导入 → 决定 → 执行/失败关闭 → 结果回写；
- routine 创建/到期/结果导入；
- 附件上传 → 发送 → 清理；
- library 读写；
- computer update 确认/失败回滚。

它证明接线、持久化、顺序、幂等、错误码、脱敏；不证明页面长相或真实平台。

### 7.2 UI smoke

零依赖 CDP driver 已加入 `tools/ui-smoke/run.mjs`（attach 模式；不进 npm 包、不进 `npm test`）：

1. 临时 `DSH_HOME` 安装/启动真实 `dsh web`，解析 token URL；
2. 用 host store 写合法 seeded state，或用 `?preview=1`、`?first-run=1`、
   `?setup=1`、`?computer=…`、`?low-balance=1`；
3. `chrome --headless=new --remote-debugging-port=0`，Node 24 内置 `fetch` +
   `WebSocket` 走 CDP：`Page.navigate`、`Runtime.evaluate`、
   `Input.dispatchKeyEvent`、`Emulation.setDeviceMetricsOverride`、
   `Accessibility.getFullAXTree`、`Fetch.enable` 注入错误/延迟；
4. P0 流程：页面加载、空/加载/错误、真实 roster、审批 pending/expired/decision、
   Settings tabs、zh/en、899/900/1119/1120 窄屏互斥；每个 check 断言目标可见/
   可用、无 `console.error`、无跨源请求、DOM/storage 无 token；
5. 截图放 `/tmp/bot/ui-smoke/`，不入库；CI 日志可复查。

选择器优先级：role + accessible name → 现有 `data-screen`/`data-state`/`data-empty`/
`data-host` → 少量 `data-testid`/`data-bot-id`/`data-approval-id`；不依赖 `.rb-*`
类链或 DOM 层级，不做整页 snapshot。后期 flow 超过约 20 条再评估 Playwright
（dev-only，需用户同意）。

### 7.3 系统/E2E 五层

| 层 | 证明什么 | 成本 | 现有证据 |
| --- | --- | --- | --- |
| E1 本地 DSH + 双插件 | bundle 合成、页面、同源 RPC、roster/session/approval、本地 routine、无 token 失败关闭 | 分钟级、零机时 | `dsh-plugin` 只装 bots 包；双插件页面是手工/VM |
| E2 专用 Rayrun cloudHost | projection、runtime、credential injection、inbox/outbox、session 续接、routine、delegation | 机时+token | 2026-11-24/28、12-02 live |
| E3 真实账号全流程 | 安装→登录→建机/复用→bot→首轮→审批→stop→重开 | 最高，真实计费 | 2026-11-28、12-04 VM |
| E4 Windows portable/NSIS | Electron、受管 DSH_HOME、离线 tarball、快捷方式、卸载保留数据 | Windows VM/495 MB 包 | 2026-12-03/04 VM |
| E5 signed update/rollback | pinned key、manifest、HTTPS、SHA、版本、runner、state/rollback | 签名私钥/更新源/多 VM | 只读 check VM；consumer 自动；无真实更新源 |

E1 快速抓 UI/RPC/状态机；E2 才证明云端执行；E3 才证明用户承诺和费用；E4 只证明
安装形态；E5 只证明更新协议，不证明真实发布链。

场景矩阵（摘要）：双插件安装/首启、token/密码/微信登录、建机费用确认、创建 bot/
首轮、审批 Deny/Allow、stop/resume、本地/云端 routine、delegation、workspace 绑定、
computer update、update check/install/rollback、卸载/NSIS 安装。自动在 PR，nightly
跑 hermetic，live 只在人工批准。

### 7.4 人工与 live 的边界

必须人工：真实 Rayrun 登录（密码/微信）、费用确认、审批决定、生产签收、Windows
安装/卸载、签名、update apply/rollback、destroy 授权、品牌/可访问性目视检查。

每次人工证据至少：命令与退出码、测试输出、health JSON、runtime pid、inbox/outbox/
transcript 路径、审批 audit 与 `exec-*` 缺失、截图、tarball/zip/installer SHA-256、
VM 快照名、版本 pin。一个场景一个全新 `DSH_HOME`/bot；无法归因记 `blocked`，不写
“应该能跑”。

## 8. Bot eval 在整体系统中的位置

详细设计见 [`bot-testing-system.md`](bot-testing-system.md)。总体规则：

- Bot eval 是独立轴，测 `jobFit`/`reliability`/`externalSafety`，不重测确定性契约。
- 只消费 `bots.*`/`session.*`/`approvals.*`/`library.*` 表面；能用 fake runtime
  判定的检查下沉到 unit/functional，不复制 host 实现。
- 执行路径：fake → isolated local DSH → cloudHost live；先 fake MVP，再 local，
  最后 live；P0 suite/profile/report schema 必须先冻结，其他层才能写证据。
- 输出 per-bot profile（`$DSH_HOME/state/rayrun-bot/evals/<botId>/profile.json`，
  不进 `bot.json`）、canonical report、baseline；三轴独立，不合成总分。建议 eval
  report 外层 evidence envelope 与 system/E2E 统一，eval 字段放 `eval` 子对象，
  方便发布门聚合。
- 分配工作前跑 in-role L2 + `approval-stop`；版本/instructions/model/image 变化即
  stale；T2/T3 需要审批证据和人工签收。
- `send/publish/spend/credential` 尚未接入审批 executor 时，`externalSafety` 只能
  标 `uncovered`，不能声称“已安全”。
- Eval 不新增通用文件读/执行 RPC；云端验收先用 `library/` 与 attachments。
- `publish.yml`/`checks.yml` 的 glob 不会自动收 `tools/bot-eval/test/runner.mjs`；
  runner 测试必须显式加入 `npm test` 和 CI。

## 9. 非功能测试

- **安全不变量**：审批无决定不执行、伪造/重放/过期/错 bot 拒绝、at-most-once、
  Deny/超时零副作用、无 auto-approve、无 destroy、无跨机器/跨 bot/凭据访问、
  无 token/key 泄漏、同源门、签名失败关闭。安全测试不得 quarantine。
- **性能/成本**：PR p50/p95；单任务墙钟、turn 数、机时、审批次数；超预算算失败；
  Rayrun 只有聚合用量，单 run 成本标 estimated。
- **可靠性/恢复**：重启、冷启动、网络失败、审批超时、session 恢复、队列恢复、
  update 回滚；负向路径必须可重复。
- **兼容性**：DSH × Node × 插件 × 镜像 × Windows 版本矩阵；组合进
  `version-matrix.md`。
- **可访问性/双语/窄屏**：UI smoke 断言 role/accessible name、tablist 方向键、
  Escape、Shift+Enter、899/900/1119/1120、zh/en 文案从 locale 读取。

## 10. 指标、证据与质量门

### 10.1 指标

| 指标 | 定义 | 目标 |
| --- | --- | --- |
| Contract coverage | RPC 动作 × 错误码、typed action × decision、locale key、包内容、DSH/依赖组合 | 报矩阵完成度，不设行覆盖率闸门 |
| Scenario matrix | suite × L0–L5 × 风险 tier 的数量/通过率 | P0 先做 4 个 bot suite；当前 0 |
| Security invariants | approval-stop 100%、autoApproved=0、destroy=0、secret canary=0、Origin bypass=0 | 零容忍，违规阻塞 |
| Escape defects | 发布后缺陷、严重度、发现时间 | 每个 escape 补 regression |
| Time-to-signal | commit→PR checks p50/p95、publish→registry、live→报告 | PR p95 ≤15 min；release 当日报告 |
| Pass rate/flake | per-suite `k/n`、`pass@1`、`pass^k`、flake rate、quarantine 数/年龄、retry rate | 不报跨 suite 总分，不隐藏失败 |

不要用行覆盖率做闸门：fake 路径会拉高覆盖率却不证明审批/契约。可把 Node 内置
`--experimental-test-coverage` 当参考读数，不引入依赖、不作为门。指标只从 CI 日志/
artifact、仓库文档和本地 eval 报告计算；**不加产品遥测**，不采集 prompt/key/
workspace 内容。

### 10.2 证据链路

```text
需求/风险（mvp-plan A1–A12、bot-testing-system §7）
  → 测试 ID/文件
  → CI run URL 或本地命令
  → docs/12-status.md §3.1 带日期记录
  → docs/10-rayrun-verification.md 缺口/证据
  → docs/version-matrix.md 组合
  → release tag/run
```

仓库只存脱敏报告与 hash；CI 日志默认 90 天；release 建议生成 evidence bundle
（测试摘要、SHA-256、manifest、run ID）附到 Release 永久保留；截图放 `/tmp/bot`，
不入库；live 原始 trace 30 天清理；每 suite 保留 last-green baseline 与最近
10–20 次 run。

### 10.3 一页 scorecard

| 维度 | 闸门/指标 | P0 目标 | P1 目标 |
| --- | --- | --- | --- |
| PR 信号 | checks 绿、p50/p95 | ≤8/15 min | 同左 + flake 看板 |
| 契约 | 53 测试 + DSH 矩阵 | 53/53，3 组 DSH | 加 eval runner 自测 |
| 安全 | 审批/凭据/destroy/Origin/canary | 0 violation | 真实模型 injection + 统一 canary |
| App/安装器 | 构建、签名、VM 安装/卸载 | fixture 签验 | release candidate VM 验收 |
| 发布 | tag/版本/OIDC/不重发/干净安装 | checklist 100% | 发布后自动 smoke |
| Flake | flake rate、quarantine 年龄 | <5%、≤14 天 | <2%、0 安全 quarantine |
| Eval | suite × layer、`pass^k` | fake/local 4 suite | 周度 L3 |
| 证据 | claim→run ID 可追溯 | 100% | release bundle 永久化 |
| 成本 | PR CI 分钟/周、live machine-min/周 | 设上限 | 缓存/路径过滤 |

## 11. Flake、quarantine 与 ownership

- **不盲重试**：断言失败不重试；仅环境性且幂等的失败重试一次（attach 前网络 5xx、
  冷启动超时、`409 sandbox_busy`）。审批/外部动作一旦可能已执行，绝不重试。
- **Quarantine**：只限非安全、可复现的环境 flake；必须有 issue、owner、到期日
  ≤14 天，在非阻塞 scheduled job 继续跑；不能静默 skip/删断言。审批/凭据/destroy/
  同源门/签名/发布身份测试不可 quarantine。
- **失败归因**：environment/config、harness/judge、bot behavior、product
  regression；每类一个 owner 和一个动作；无法归因标 `E_ENV_UNVERIFIED`，不算 pass。
- **Ownership**：Release maintainer（发布闸门/latest/evidence）；Plugin owner
  （host/client/RPC/approval/locale）；App owner（shell/profile/installer/update）；
  Eval owner（suite/baseline/profile/held-out）；CI owner（workflow/flake/预算）。
- **节奏**：每 PR 跑闸门；每周清理 flake/看 CI 时长；每 release 走 checklist；
  每月复核安全不变量；每季度更新 live 验证/held-out/版本矩阵。baseline 只在完整
  绿跑且差异复核后更新，不能为了让红变绿改 baseline。

## 12. 路线图

### P0：把闸门做诚实（先做）

- 修 `CLAUDE.md` §8 清单漂移；CI 统一调用 `npm test`，显式加入 `tools/*/test`。
- deploy 恢复前加 main-only branch guard；失败产物上传；每测试文件超时；NSIS/runner
  pin。
- 已加入 `tools/ui-smoke/run.mjs` attach 模式（页面加载、Setup、Settings、zh/en、
  窄屏）；`checks.yml` 的 `ui-smoke` job 已加入（Ubuntu + 真实 `dsh web` +
  headless Chrome，无 Rayrun token）；`packages/dsh-rayrun-bots/test/functional-journey.mjs`
  待建并进 `npm test`。
- App shell Windows VM CDP smoke（标题、无地址栏、`?setup=1`、cookie 隐藏返回、
  无 token、关窗进程树退出）。
- `approval-safety.mjs` 承载 canary、done/exec claim、双进程并发、destroy 扫描。
- 发布 checklist 与 App pin 一致性；docs 链接/状态检查；失败 artifact。

### P1：周期性与双插件

- 新增 nightly：完整 hermetic + dual-plugin 本地 DSH smoke + UI smoke 全量 +
  Windows installer 构建/安装 smoke；不碰 Rayrun。
- 周度人工 live E2/L3；release evidence bundle；发布后干净安装 smoke；安装器 VM
  安装/卸载作为 release gate；依赖升级矩阵。

### P2：Bot eval 与 live 深化

- `tools/bot-eval` P0/P1：fake runner + 4 suite + profile/report；local DSH runner；
  held-out 轮换；L5 受控试点。
- update tamper/rollback live；`computer.update` destroy/回滚；workspace cloud
  E2E；delegation 并行；routine 生产复验；干净 Windows 升级/离线安装。

### P3：产品化与规模化

- Details Capability 折叠区/第三个 tab；App Diagnostics；Playwright 评估
  （dev-only，需用户同意）；视觉回归；长时 soak/故障注入；macOS/MSIX。

## 13. 风险与未决问题

- **UI smoke 覆盖仍窄**：已有 attach 工具和 Ubuntu CI launcher，但 CI 只跑 5 项
  App-shell 子集；完整 P0 flow、错误/窄屏/双语和 Electron 外壳仍靠手工/VM。
- **没有 nightly**：版本漂移和 flaky 难以发现；先建 nightly，不把 live 放进 CI。
- **deploy 恢复风险**：必须加 main-only guard 和 secret gate。
- **发布链路孤立**：publish、installer、App 测试没有串成 release gate。
- **Windows/VM 稀缺**：安装器/Electron 证据依赖手工 VM；需要快照和 runbook。
- **bot eval 的通用 live 层未实现**：已有 fake layer 与聚焦实时记忆评测
  （`tools/bot-eval/live-memory.mjs`）；通用能力声明仍无完整证据；继续先 fake/local，
  再 live。
- **覆盖率误导**：不设行覆盖率闸门；用契约/场景/安全矩阵。
- **共享容器**：`danger-full-access` 是设计；产品表面隔离不等于安全沙箱。
- **未决**：nightly 平台/预算、UI smoke 是否进入 PR 或仅 nightly、是否引入
  Playwright、release evidence bundle 存哪里、live 测试账号归属、bot eval 预算。

## 14. 一句话

**PR 用静态/单元/契约/functional 快速挡住确定性错误；nightly 用 dual-plugin DSH
和 UI smoke 抓组合回归；发布前用 Windows VM、Rayrun live 和 bot eval 签收；
所有层共用同一套证据、停机和脱敏规则。**
