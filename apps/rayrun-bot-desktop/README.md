# Rayrun Bot Desktop

Native shell for the ordinary-user form (ADR-024). This is a **spike**, not a
released app.

- S0: branded Electron window, no browser chrome, no address bar, no localhost.
- S1: bundle Node + official DSH web runtime + both plugins, start the host on
  loopback, load Bots in a controlled `WebContentsView`.
- S2: first-run wizard, cost confirmation, local approvals.
- S3: installer, signing, updates, uninstall, rollback.

Current state: S0 only. `npm start` needs Electron installed in this directory;
the production app will not depend on a globally installed DSH.

Build and acceptance details are in `docs/plans/native-shell-plan.md`.
