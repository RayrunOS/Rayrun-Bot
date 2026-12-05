# Rayrun Bot Desktop

Native shell for the ordinary-user form (ADR-024). This is **deliverable 2** of
the project (ADR-025); deliverable 1 is the DSH plugin at
`packages/dsh-rayrun-bots`. The app consumes the plugin tarball and does not fork
bot behavior. This is a **spike**, not a released app.

- S0: branded Electron window, no browser chrome, no address bar, no localhost.
- S1: start an installed DSH web host on loopback and load Bots in the window.
- S2: first-run wizard, cost confirmation, local approvals.
- S3: unsigned NSIS installer prototype; signing, updates and rollback open.

Current state: S2 shell integration and the real Rayrun account flow (Setup,
first turn, approval Deny/Allow, token checks) passed on Windows 11; S3 has an
unsigned NSIS prototype that installs and uninstalls on the test VM, a signing
hook, an update-consumer prototype (`update/consumer.mjs`) with signed manifest
verification, HTTPS download, and rollback, and a read-only
`Help > Check for updates` entry (also `Alt+Shift+U`). The update public key is
pinned at `update/public-key.pem`, with a signed test manifest under
`update/fixtures/`.
`installer/pack-app.mjs` assembles `resources/app` with the update kernel so a
packaged app does not depend on `tools/`. The shell, splash, window and installer
use the Rayrun logo; the App hides the Bots “back to DeepSeek Harness” control,
while the plugin/browser path keeps it. Bots Setup signs in through the
cloud-computer plugin's password, WeChat QR and API-token RPC. Settings →
Account has an App-only “Uninstall Rayrun Bot…” button; it asks for confirmation
and runs the installed or portable uninstaller after the app exits. A real
certificate, update source and Settings UI are still open; see
[`installer/README.md`](installer/README.md).
The shell owns a DSH home
under the app data directory, installs the pinned `dsh-rayrun-computer` and
`dsh-rayrun-bots` into its web profile, and starts an installed DSH web host with
a managed overlay that turns off DSH's DeepSeek sign-in wizard. The install uses
the tarballs under `resources/plugins` when both are present, so a portable
package works offline; otherwise it falls back to the pinned npm specs.
`RAYRUN_DSH_CMD` overrides the DSH command; otherwise the shell uses a bundled
runtime under `resources/dsh`. There is no fallback to an installed DeepSeek
Harness: without either source the shell fails closed. On first run it reopens
Bots with `?setup=1` so the Bots setup wizard is the first screen; the portable
package ships `dsh-rayrun-bots@0.1.1-alpha.8` (checkout tarball), and the npm
`alpha` release is also alpha.8. A portable Windows folder can be assembled from an
Electron distribution
plus `resources/app`; `resources/dsh` and `resources/plugins` make it
self-contained. Shipping Node, the DSH runtime, and both plugins as a signed
installer is still open; `npm start` needs Electron and `RAYRUN_DSH_CMD` because
the checkout has no bundled runtime.

The shell log is `shell-window.log` next to `dsh-home`; DSH web token query
values are redacted before anything is written.

## Uninstall

The portable folder ships `Uninstall Rayrun Bot.cmd`. It stops the cloud
computers used by this app's bots (stop only; it never destroys a computer),
removes the app folder and the desktop shortcut, and keeps
`%LOCALAPPDATA%\RayrunBot`. `--purge` also removes that data; `--no-cloud`
skips the stop. The app runs hidden with `--uninstall-cleanup` so the Rayrun
token stays in the local vault.

Build and acceptance details are in `docs/plans/native-shell-plan.md`.
