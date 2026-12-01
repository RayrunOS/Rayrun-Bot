# Agent 交接死循环的分布式熔断 — 设计笔记

*状态：2026-12-01。外部多 Agent 清关场景的设计调研，不是 Rayrun Bot 的实现状态，
也不改变 v0.1 范围。主题：策划 Agent 与核验 Agent 因字段歧义/校验口径不一致互相
打回，在没有全局步数熔断和单会话 Token 预算硬上限时，如何在网关层 3 秒内停止
雪崩。相关：[Super-agent 启示](superagent-lessons.md)、[Superagent 流程审核](superagent-review-2026-11-29.md)。*

## 1. 结论

分布式系统下不要在 3 秒内追求“所有节点同步知道这是死循环”。正确目标是：

> **让任何陈旧 epoch、过期租约或没有进展的 handoff，在 3 秒内无法继续产生副作用。**

实现组合：**会话所有权 + 单写者 actor + 短租约 + 栅栏令牌 + 本地无进展判定 +
异步全局收敛**。全局步数和 Token 预算不是前提；每会话的单调序号和租约就够了。

## 2. 设计边界

- 3 秒定义为“网关第一次看到可判定模式的那次请求起，3 秒内停止”，不是“从循环
  第一轮起的墙钟 3 秒”。单次模型推理超过 3 秒时，只能靠租约过期和在途取消兜底。
- 跨国清关单据内容留在文档所属区域；跨区只传会话 ID、哈希、epoch、租约等元数据。
- 清关歧义不自动裁决；熔断后进入人工/规则仲裁，不自动恢复。
- 网络分区时 fail closed：旧租约过期即停，不让两个区域各自继续处理同一单据。

## 3. 协议信封

每次 handoff 必须携带：

```json
{
  "session_id": "doc-9381",
  "handoff_id": "h-0007",
  "parent_handoff_id": "h-0006",
  "from": "planner",
  "to": "verifier",
  "doc_rev": 7,
  "criteria_digest": "sha256:...",
  "unresolved_hash": "sha256:...",
  "verdict_hash": "sha256:...",
  "progress_epoch": 3,
  "lease": {
    "epoch": 12,
    "seq": 7,
    "expires_at_ms": 1730000000000,
    "signature": "hmac:..."
  }
}
```

网关不解析单据内容，只依赖这些字段：

- `criteria_digest` 不一致 → 立即终态 `CRITERIA_MISMATCH`，不转发，升级仲裁；
- `progress_epoch` 连续不变 → 无进展；
- `unresolved_hash` / `verdict_hash` 重复 → 原地打转；
- lease 过期、epoch 低于本地高水位、签名不对 → 拒绝。

## 4. 拓扑

```text
Region ingress
  → session router（tenant + session_id 一致性哈希）
  → session actor（单写者 / 虚拟 actor / durable entity）
  → agent workers
```

- 同一 `session_id` 只落一个 actor；handoff 进入同一个 mailbox，串行处理。
- actor 持有 loop 窗口、熔断状态、inflight 集合和 lease epoch；不需要每跳分布式锁。
- 跨区请求由文档所属区域的 actor 处理；其他区域只代理哈希与租约，不复制原文。
- actor 崩溃后新 owner 从快照/事件日志恢复并 `epoch++`；旧 owner 的写入被文档存储
  的 CAS 拒绝。

## 5. 租约与栅栏令牌

每次 handoff 由 actor 签发一张单次租约：TTL 建议 1 秒级，带 session、epoch、seq、
过期时间、progress_epoch、doc_rev、criteria_digest 和签名。

worker 本地校验，不查全局：

1. 签名有效；
2. `epoch` 不低于本地已见高水位；
3. 未过期；
4. `doc_rev` / `criteria_digest` 与当前文档一致；
5. `progress_epoch` 相比上一跳有推进。

熔断时 actor 只做三件事：

1. `state = HALTED`；
2. `epoch++`；
3. 停止签发新租约，异步取消在途请求。

旧租约在下一跳本地失效，撤销随请求传播，不需要同步广播。最坏等待是 TTL 过期，
这是 3 秒上限的来源。

文档存储以 `(doc_id, doc_rev, epoch)` 做 compare-and-set；旧 epoch 的写入一律失败。
handoff 幂等键为 `(session_id, handoff_id, epoch)`，重复投递不产生第二次副作用。

## 6. 检测规则

actor 维护每会话的环形窗口和计数器，按顺序检查：

| 信号 | 示例阈值 | 动作 |
| --- | --- | --- |
| lease 无效 / 过期 / epoch 过旧 | 任意 | 拒绝 `LEASE_INVALID` |
| `criteria_digest` 不一致 | 任意 | 终态 `CRITERIA_MISMATCH` |
| 相同 handoff 指纹重复 | 10 秒内 ≥2 次，或累计 ≥3 次 | `NO_PROGRESS` |
| A→B/B→A 交替 | 3 秒内 ≥4 次，或 30 秒内 ≥8 次 | `PING_PONG` |
| `progress_epoch` 未变化 | 连续 2 次快速 handoff，或 4 次慢速 | `NO_PROGRESS` |
| `unresolved_hash` 重复 | 2 次 | `NO_PROGRESS` |
| 单会话在途请求 | >2，或单对 Agent >1 | `CONCURRENCY` |
| 连续拒绝/422/409 | ≥3 次 | `REJECT_LOOP` |
| 请求速率/响应字节速率 | 无 Token 预算时的兜底指标 | `RATE_LIMIT` |

先软熔断（1 RPS、取消并发、要求下一跳带新 progress），再硬熔断，降低误杀。

## 7. 3 秒动作序列

```text
t=0ms      收到请求，校验信封、哈希、租约
t=50ms     actor 本地滑窗判定，不依赖 Redis/DB 同步调用
t=100ms    命中规则 → state=HALTED，epoch++
t=150ms    cancel 所有在途 upstream 请求，关闭 SSE/HTTP2 流
t=200ms    吊销该会话短期 lease/JWT；后续请求 403
t=300ms    返回不可重试终态给双方 Agent
t≤1s       异步广播 halt、写 incident
t≤3s       完成在途清理和审计落盘
```

- 只拒绝新请求不够，必须取消在途请求；否则已跑起来的回合继续烧钱、继续写状态。
- 返回 `409/423 LOOP_HALTED` + `incident_id`，不要返回小 `Retry-After` 的 429。
  Agent 会把 429 当燃料；终态必须明确“等待人工仲裁”。
- 同时给双方发终态，不能只停一边。
- 吊销会话租约是跨节点的硬停止：其他节点验证 lease 失败后也会拒绝，不等全局共识。

## 8. 分区与故障语义

| 场景 | 处理 |
| --- | --- |
| 网络分区 | fail closed；租约过期即停；跨区 handoff 停止 |
| actor 崩溃 | 租约 1 秒内过期，新 owner epoch++，旧结果被文档存储拒绝 |
| Redis/etcd 故障 | 本地熔断仍生效，不把正确性押在中心存储 |
| 时钟漂移 | 排序用 epoch/seq，不用墙钟；TTL 预留偏斜余量 |
| 重复投递 | `(session_id, handoff_id, epoch)` 幂等 |
| 旧 lease 迟到 | CAS 拒绝，不产生第二次副作用 |
| 单轮推理超过 3 秒 | 在途取消 + lease TTL 兜底；承认无法从首轮起 3 秒检测 |
| 误熔断 | 人工 resume 一次，带新 criteria_rev 和新的 epoch |
| 跨区 RTT 大于 TTL | 把 agent 和 actor 放同区；跨区只传元数据 |

不要用全局同步熔断广播、每跳分布式锁、单点 Redis 全局计数器；这些在分区或高延迟
下会失效，且 3 秒不可保证。

## 9. 恢复与合规

- 熔断后进入 quarantine，保存信封、指纹、时间线、incident id；日志不落单据原文和
  敏感字段，只落哈希和引用。
- 人工确认校验口径并解决歧义字段后，签发一次性 `resume`，带新的 `criteria_rev` 和
  新 lease。
- 双方 Agent 收到同一个“已停止，等待人工仲裁”的终态，避免继续互相打回。
- 跨境场景遵守数据驻留要求；全局检测/审计只接收哈希和元数据。

## 10. 最小 MVP

1. 统一 handoff 信封；
2. session actor + 一致性哈希路由；
3. 1 秒 TTL 的签名 lease + 文档 CAS；
4. 本地滑窗 + 三条规则：`criteria mismatch`、`same fingerprint`、`alternating handoff`。

先保证“旧 lease 不能继续提交”，再谈智能检测。全局步数、全局 Token 预算和同步
熔断广播都不是第一版必需项。
