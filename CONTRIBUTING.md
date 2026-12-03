# Contributing

Thanks for looking. Rayrun Bot is in pre-alpha. `dsh-rayrun-bots@0.1.1-alpha.6`
is on the npm `alpha` tag; `latest` is still `0.1.0-alpha.0`, and there is no
stable release. Please be kind to scope — much of the design is still moving,
and a small, correct change is easier to land than a large speculative one.

The repository maintains two deliverables (ADR-025): the DeepSeek Harness plugin
and the Rayrun Bot app/installer. They share one bot codebase; the app consumes
the plugin build and does not fork it.

## What lives where

- `packages/dsh-rayrun-bots/` — deliverable 1, the DSH plugin. Bot behavior,
  RPC, sessions, approvals, routines and the client UI live here.
- `apps/rayrun-bot-desktop/` — deliverable 2, the Rayrun Bot app/installer shell.
  Window, managed DSH home, bundled runtime/plugins, setup routing and uninstall
  live here. Do not copy bot logic into the app; change the plugin instead.

## Propose before you build

- Bugs and small fixes: open an issue, or send a pull request directly.
- Features, new bots, or new packages: open an issue first so we can agree on
  the shape before you write code. Describe the user problem, not just the
  mechanism.
- Security problems: do not open a public issue — follow [SECURITY.md](SECURITY.md).

## Pull requests

- Keep diffs small and surgical. One concern per pull request.
- Write commit messages in English, using conventional prefixes: `feat:`,
  `fix:`, `chore:`, `docs:` (and `test:` or `refactor:` when it helps).
- Add tests for behavior changes. Plugin checks live in
  `packages/dsh-rayrun-bots/test/`; app checks live in
  `apps/rayrun-bot-desktop/test/`. Until then, a clear reproduction or a small
  manual check is enough.
- Never commit tokens, API keys, `.env` files, or cloud credentials. Use
  placeholders in examples.
- Update the docs in the same pull request when behavior changes, and make sure
  any link you add resolves in the tree. `docs/12-status.md` is the single source
  of implementation status; keep it dated and evidence-backed.
- Documentation under `docs/` is written in Chinese (technical identifiers, code
  and UI copy stay in English). The root README is a bilingual product page
  (what it is, the install, and a short today/not-today). It is not a source of
  record; `docs/12-status.md` is.
- Link the issue you are closing (`Closes #123`) when there is one.

## Local checks

There is no build step. Each package carries plain-Node checks under its own
`test/` directory; run the repository checks from the root:

- `git diff --check` for whitespace errors.
- `node --check` on every JavaScript file you change.
- `npm test` to run every plugin and desktop-app test plus the tools checks.
- `node packages/dsh-rayrun-bots/test/manifest-check.mjs`
- `node packages/dsh-rayrun-bots/test/locale-audit.mjs`
- `node packages/dsh-rayrun-bots/test/rpc-contract.mjs`
- `node packages/dsh-rayrun-bots/test/client-contract.mjs`

The same checks run in CI (`.github/workflows/checks.yml`) on Node 24 and 26.
CI also runs `git diff --check` on the pushed diff, and installs the package
into a throwaway DSH profile against pinned DSH `0.2.1-rc.5` and `0.2.2-rc.5`.
Live integration tests need real Rayrun credentials and never run in CI. Do not
assume a check that is not documented here.

## Code of conduct

By participating, you agree to the [Code of Conduct](CODE_OF_CONDUCT.md).
