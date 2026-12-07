# UI smoke (attach mode)

Zero-dependency CDP smoke for the Bots panel. The caller owns the browser:

- start the Electron App with `--remote-debugging-port=9222`, or
- start `dsh web` with both plugins and a Chromium instance.

Then run:

```bash
node tools/ui-smoke/run.mjs --cdp http://127.0.0.1:9222
```

Checks: Bots shell loads, the App hides the back-to-Harness control, Setup shows
account/token/login fields, Settings exposes the App-only uninstall action, the
DOM/storage contain no token shapes, and the paused computer state is distinct
from sleeping. The driver pins a 1400×1000 viewport
so headless browsers render the desktop layout. A failed check also captures a
screenshot of the current page. Screenshots go to `/tmp/bot/ui-smoke/` by
default; pass `--shot <dir>` to change it.

## CI launcher

`.github/workflows/checks.yml` runs the same attach driver on `ubuntu-latest`.
It installs DSH `0.2.2-rc.5` and both plugins into a temporary `DSH_HOME`,
starts `dsh --profile web` on `127.0.0.1:7080`, launches headless Chrome with
`--remote-debugging-port=9222`, authenticates with the printed launch URL, and
navigates to `/?shell=app&setup=1` before running the checks. Authentication,
the `?shell=app` navigation, and the Bots frame each fail closed on timeout.
The job is hermetic: no Rayrun token, model call, or cloud machine. Screenshots
and the token-redacted DSH/Chrome logs are uploaded only on failure.

`tools/ui-smoke/test/workflow.mjs` guards the job shape and is part of
`npm test`; `run.mjs` itself needs a live browser and still does not run there.
See [`docs/plans/test-system-design.md`](../../docs/plans/test-system-design.md).
