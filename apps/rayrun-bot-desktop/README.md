# Rayrun Bot Desktop

Native shell for the ordinary-user form (ADR-024). This is a **spike**, not a
released app.

- S0: branded Electron window, no browser chrome, no address bar, no localhost.
- S1: start an installed DSH web host on loopback and load Bots in the window.
- S2: first-run wizard, cost confirmation, local approvals.
- S3: installer, signing, updates, uninstall, rollback.

Current state: S1 spike passed. The shell starts an installed DSH web host
through `RAYRUN_DSH_CMD` and loads the authenticated Bots URL in the window.
Bundling Node, the DSH runtime, and both plugins into the app is still open;
`npm start` needs Electron installed in this directory.

Build and acceptance details are in `docs/plans/native-shell-plan.md`.
