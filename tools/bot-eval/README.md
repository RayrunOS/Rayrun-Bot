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
are deterministic checks, not model accuracy percentages. Local DSH and cloud
layers are follow-ups; the design is in
[`docs/plans/bot-testing-system.md`](../../docs/plans/bot-testing-system.md).
