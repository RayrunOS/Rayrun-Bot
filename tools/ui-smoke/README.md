# UI smoke (attach mode)

Zero-dependency CDP smoke for the Bots panel. The caller owns the browser:

- start the Electron App with `--remote-debugging-port=9222`, or
- start `dsh web` with both plugins and a Chromium instance.

Then run:

```bash
node tools/ui-smoke/run.mjs --cdp http://127.0.0.1:9222
```

Checks: Bots shell loads, the App hides the back-to-Harness control, Setup shows
account/token/login fields, Settings exposes the App-only uninstall action, and
the DOM/storage contain no token shapes. Screenshots go to `/tmp/bot/ui-smoke/`
by default; pass `--shot <dir>` to change it.

This is not part of `npm test`: it needs a live browser and a DSH page. A CI
launcher (temporary `DSH_HOME` + Chromium) is a follow-up; see
[`docs/plans/test-system-design.md`](../../docs/plans/test-system-design.md).
