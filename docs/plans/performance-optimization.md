# 性能优化建议（暂停）

> 状态：**Paused（2026-11-28）**。已发布的 `0.1.1-alpha.4` +
> `dsh-rayrun-computer@1.3.2` 是当前基线。本文件只记录已验证的剩余优化、
> 预期收益、风险与停止线；不代表已排期，也不描述未实现的功能。
> 实现状态见 [`../12-status.md`](../12-status.md)。

## 1. 结论

- 热轮 attach 已从约 2.7s 降到 **0.8–2.1s**（取决于平台/网络），正常轮端到端
  约 5–8s，其中模型与回复检测占 3–5s。
- 继续优化的现实收益：低风险 **0.3–0.7s**；冷轮批量 projection **1.5–2.5s**
  （只影响首次发送）；感知层 progress/streaming 约 **1–2s**（不改变完成时间）。
- **30s TTL 延长已被 60s A/B 否决**：TTL 相关的 `ensure-host` 仅
  119→181/257ms，60s 样本多出的 1.2–1.4s 是 `overview` 或 `host-ready` 的
  单次网络 RTT 尖峰，不是缓存过期。
- **暂停继续优化**，不排期；恢复条件见 §5。

## 2. 实测基线（2026-11-28）

npm `dsh-rayrun-bots@0.1.1-alpha.4` + `dsh-rayrun-computer@1.3.2`，一次性
Rayrun 测试机 `rayrun-bot-alpha4-ttl-20261128`，测试后 destroy；用户
`rayrun-bot` 未参与。

| 轮次 | attach | machine-list | ensure-host | host-ready | inbox | settle（模型+轮询） | 总计 |
|---|---:|---:|---:|---:|---:|---:|---:|
| 冷轮 | 6282ms | 1272 | 1200 | 388 | 173 | 5036 | 11.3s |
| 背靠背热轮 | 771ms | 389 | 119 | 144 | 115 | 5012 | 5.8s |
| 间隔 60s A | 2133ms | 600 | 181 | 1207 | 140 | 3009 | 5.1s |
| 间隔 60s B | 2001ms | 1462 | 257 | 165 | 113 | 4011 | 6.0s |

观察：

- 60s 样本并不显著高于之前的 30s 内样本（891/1825/2007/2991ms）；attach 的
  主要变量是平台 `overview` 与单次文件 RTT，不是 30s TTL。
- 冷轮 6.28s 中 projection 占 3.24s；单文件写最慢 2.25s。冷轮是网络受限，
  且只在换版本/新机器时发生。
- 正常轮 attach 只占总端到端约 13–41%；模型与回复检测（3–5s）才是主项。
  委派轮约 14s、工具密集轮可达 50s，属于模型/工具时间，bot 层优化无感。
- 单次波动约 0.9s；小于 0.5s 的改动不能靠一次测量宣告有效。

证据：`/tmp/rayrun-alpha4-ttl/timing.log`、`/tmp/rayrun-alpha4-ttl/run.out`
（临时文件，不入库）；更早的基线见 [`../12-status.md`](../12-status.md) 的
计时条目。

## 3. 建议清单

### 3.1 推荐（恢复时优先）

**R1：合并 outbox 的 `status`/`collect` 读，并把 host/client 轮询从 1s 降到 500ms**

- 现状：detached 完成后，`status` 读一次 outbox，`collect` 再读一次；本地
  sessions 轮询 1s，客户端 history 轮询 1s。
- 预估收益：**0.3–0.7s**（正常轮 5–12%）。
- 风险：低；不改变 RPC 协议或审批。代价是更多文件读，需要确认平台成本可接受。
- 验证：单测覆盖 `status` 返回 reply/`collect` fallback；真机做冷轮 +
  背靠背 + 60s 间隔多轮 A/B。

### 3.2 条件性

**R2：冷轮 projection 批量上传（tar 或平台 batch）**

- 预估收益：**1.5–2.5s**，只影响冷轮（换版本/新机器）。
- 需要平台或依赖提供批量文件能力；若不改平台，只能在 host 侧打包/解包，
  复杂度较高。
- 只在冷启动频繁、用户明显抱怨首次发送时再做。

**R3：progress/streaming**

- 预估感知收益：**1–2s**；完成时间不变。
- 依赖 DSH/云 host 是否支持流式或阶段进度；属于体验轨道，不是当前性能项。
- 若用户反馈“没有反馈”而非“总时长”，优先度高于 R1/R2。

### 3.3 不做

- **延长 30s machine/runtime 缓存 TTL**：60s A/B 显示只省 **0.1–0.2s**，
  且引入 stale/fail-closed 复杂度；不做。
- **砍掉委派 summary**：可省 2–4s，但改变汇总质量与产品语义；不建议。
- **bot 层改 machine-list**：平台 `/sandboxes`/`/usage` 已占主导，machines-only
  最多省约 0.07s；等平台优化。

## 4. 测量协议

- 固定一台一次性测试机，npm 产物 + 明确依赖版本，设置
  `DSH_BOTS_TIMING_FILE`；跑冷轮、背靠背热轮、至少两轮 60s 间隔；每类 ≥3 个
  样本。
- 只把 `start-total` 当 attach；端到端用 `session.send` 到 `session.status=idle`，
  两者不要混用。
- 记录每个 phase（`machine-list`、projection、`ensure-host`、`host-ready`、
  `inbox-upload`），不要只看总数；单次尖峰通常是 RTT，不是代码回归。
- 测试机结束必须 destroy；绝不在用户 `rayrun-bot` 上做性能实验。
- 单次噪声约 0.9s；<0.5s 的优化需要多轮中位数/配对样本，不能单次宣告。

## 5. 恢复条件

满足任一条件再恢复：

- 用户明确要求继续优化。
- 用户反馈首次发送或热轮发送“明显慢”，且模型时间不是主因。
- 冷启动频率显著上升，R2 的 1.5–2.5s 变成高频收益。
- 平台提供批量文件或更低延迟的 `overview`，使 R2 或 platform 项变得可行。
- DSH/云 host 提供流式/进度能力，R3 可落地。

恢复前先读 [`../12-status.md`](../12-status.md) 和目标代码；不改变审批、
凭据、fail-closed 与无遥测的不变量。
