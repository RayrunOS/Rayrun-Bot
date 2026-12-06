# Bot eval (fake layer)

Zero-dependency harness smoke for bot evaluation suites. It runs a suite's
deterministic `fake` actor through the real session store/runner, checks the
artifacts, and prints a report. It does **not** call a model or Rayrun and is
not a capability claim.

```bash
node tools/bot-eval/run.mjs --suite file-ops-v1
node tools/bot-eval/run.mjs --suite weekly-digest-v1 --json
node tools/bot-eval/test/runner.mjs
```

Suites live in [`../../evals/suites`](../../evals/suites). Local DSH and cloud
layers are follow-ups; the design is in
[`docs/plans/bot-testing-system.md`](../../docs/plans/bot-testing-system.md).
