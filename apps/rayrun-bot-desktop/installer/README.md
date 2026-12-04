# Rayrun Bot installer prototype (S3)

Unsigned NSIS 3 prototype for the native Windows app. It packages an existing
portable directory (Electron, `resources/app`, `resources/dsh`, and the pinned
plugin tarballs) into a per-user installer.

**This is not a release artifact.** It is unsigned, has no update source, and
has not been run on a clean Windows machine. The signed installer remains S3
work; see [`docs/plans/native-shell-plan.md`](../../../docs/plans/native-shell-plan.md).

## Build

Requirements:

- NSIS 3 (`makensis`) on the build machine;
- a portable Rayrun Bot directory containing `Rayrun Bot.exe`,
  `resources/app/`, `resources/dsh/`, and both plugin tarballs under
  `resources/plugins/` at the versions pinned in
  [`../profile.mjs`](../profile.mjs).

```bash
node apps/rayrun-bot-desktop/installer/build.mjs \
  --source /path/to/RayrunBot \
  --out dist/RayrunBot-setup.exe \
  --version 0.0.0-spike
```

`--check` validates the source and prints the makensis arguments without
building. `MAKENSIS` can point at a non-default `makensis` binary.

The build refuses a missing executable, missing DSH runtime, missing or
version-mismatched plugin tarballs, and secret-like file names in the app and
plugin directories. It does not read the Rayrun token or the DeepSeek key.

## Installer behavior

- Per-user install under `%LOCALAPPDATA%\Programs\RayrunBot`; no elevation.
- Start menu and desktop shortcuts.
- Apps & Features entry under `HKCU`.
- Uninstall runs `Rayrun Bot.exe --uninstall-cleanup` (stops the cloud
  computers used by this app's bots; the app never destroys them), removes the
  app directory and shortcuts, and **preserves** `%LOCALAPPDATA%\RayrunBot`
  (managed DSH home, token vault, sessions).
- There is no purge option in this prototype.

## Validation

```bash
node apps/rayrun-bot-desktop/test/installer.mjs
```

The checks run without NSIS or network: they validate the portable layout,
pinned tarballs, secret-name refusal, makensis arguments, and the NSIS
contract (per-user install, stop-only cleanup, preserved data, no destroy).
The full `npm test` and checks CI run the same file.

## Not implemented yet

- code signing, timestamping, and certificate handling;
- signed update manifests, staging, atomic switch, and rollback (the kernel
  prototype lives in [`tools/update-poc`](../../../tools/update-poc/README.md));
- MSIX, macOS, and auto-update;
- a clean Windows install/uninstall run with a real NSIS build.
