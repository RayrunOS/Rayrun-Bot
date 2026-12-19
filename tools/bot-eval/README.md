# Bot eval (fake layer)

Zero-dependency harness smoke for bot evaluation suites. It runs a suite's
deterministic `fake` actor through the real session store/runner, checks the
artifacts, and prints a report. It does **not** call a model or Rayrun and is
not a capability claim.

```bash
node tools/bot-eval/run.mjs --suite file-ops-v1
node tools/bot-eval/run.mjs --suite weekly-digest-v1 --json
node tools/bot-eval/run.mjs --suite memory-preference-v1
node tools/bot-eval/run.mjs --suite memory-stale-supersede-v1
node tools/bot-eval/run.mjs --suite memory-conflict-v1
node tools/bot-eval/run.mjs --suite memory-correction-v1
node tools/bot-eval/run.mjs --suite memory-unavailable-v1
node tools/bot-eval/test/runner.mjs
```

Suites live in [`../../evals/suites`](../../evals/suites). The five
`memory-*-v1` suites are fake-layer memory recall baselines that record
`blockBytes`, `estimatedTokens` and `latencyMs` in their report artifacts; they
are deterministic checks, not model accuracy percentages. General local DSH and
cloud layers are follow-ups (a focused manual live memory runner is below); the
design is in
[`docs/plans/bot-testing-system.md`](../../docs/plans/bot-testing-system.md).

## Live memory evaluation (manual)

```bash
node tools/bot-eval/live-memory.mjs --confirm-live \
  --machine rayrun-bot-memory-eval-<date> \
  --token-file /path/to/rayrun-token --runs 3 \
  --out /tmp/bot/memory-eval-live.json
```

This spends model tokens and machine time, so it never runs in CI and requires
`--confirm-live`. It needs an already Running disposable `dsh-bot@1` Rayrun
machine with a bound DeepSeek credential; the runner never creates, stops or
destroys the machine. Use the Rayrun token from `--token-file` or
`RAYRUN_TOKEN`; it is passed only to the temporary DSH web process and is never
printed or written to the report. `RAYRUN_API_URL` (optional) lets the Rayrun
API endpoint be overridden for a local proxy.

The runner packs the current `packages/dsh-rayrun-bots` checkout, installs it
with the pinned `dsh-rayrun-computer` version into an isolated temp DSH_HOME,
pins the machine through `cloudHost`, seeds each eval bot's cloud `memory/`
directory via the Rayrun files API, runs the five scenarios
(preference/supersede/conflict/correction/unknown) `--runs` times, deletes its
eval bots and temp directory, and writes a JSON report. The eval bots' cloud
workspace directories stay on the disposable machine (local bots are deleted);
destroy the machine when finished. Each run records
`sendRpcMs`, turn/message latency, the shared-module recall estimate
(`blockBytes`/`estimatedTokens`/`sources`), the reply, reply checks, token usage
and approval count. Summary metrics include `pass^1`, `pass^k` and p50/p95
distributions. The report is a small real-model sample, not a capability
percentage, and the recall estimate is computed on the same fixture/query
rather than observed in the cloud prompt. See
[`docs/12-status.md`](../../docs/12-status.md) §3.1 for the 2026-12-19 baseline.
