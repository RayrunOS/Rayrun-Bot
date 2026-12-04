<div align="center">

<img src="packages/dsh-rayrun-bots/icon.svg" width="76" alt="Rayrun Bot icon">

# Rayrun Bot

**Bots with a name, a body, and a home.**

Rayrun Bot is the bot layer for [DeepSeek Harness](https://github.com/deepseek-ai/deepseek-harness).
Each bot has a name, a job brief, memory, and a schedule, and it lives on your own
[Rayrun](https://rayrunos.com/) cloud computer: a Linux machine you can open when you
need to step in. It thinks with your DeepSeek key. The computer is billed to your Rayrun
account, and the model bill is yours.

There is no project-run account, relay, or control plane. DSH users install this
repository into DeepSeek Harness; the Rayrun Bot desktop app brings the same bot
layer as a standalone window and bundles the runtime.

English | [简体中文](README.zh-CN.md)

</div>

> **Two ways to run Rayrun Bot.**
> 1. **DeepSeek Harness plugin** — if you already use DSH, install both plugins
>    into your own profile and open Bots inside DSH. This path is available as
>    an npm alpha today.
> 2. **Rayrun Bot desktop app** — for people who do not want to use DSH
>    directly. A standalone window that bundles the official DSH runtime and
>    the same plugins. It is in development: a portable Windows build is being
>    tested; there is no signed installer or auto-update yet.
>
> Both paths need a Rayrun account with an API token and a DeepSeek API key.
> Neither is a hosted assistant. The bot behavior is one plugin codebase; the
> app does not fork it.
>
> **What bills:** Rayrun bills the cloud computer while it runs; storage may
> still bill while it is stopped (check Rayrun's billing page). DeepSeek bills
> model usage. Creating or starting a computer spends machine time. Stop is
> safe; destroy is irreversible. This project never charges you, never runs a
> relay, and does not auto-destroy computers.
>
> **Words:** Rayrun's API calls the machine a "sandbox"; this UI calls it a
> "cloud computer". One computer per person is shared by your bots. It is the
> agent's container, not a security sandbox for the bot.

> **Pre-alpha.** v0.1 is not delivered. This is not a production bot layer or a
> product for a general audience. The three-minute first-run gate was met on a
> maintainer account, not signed off for every account or image. What works,
> what is missing, and which combinations were
> actually checked is [docs/12-status.md](docs/12-status.md). If this page and
> that doc disagree, the status doc wins. Summary below is as of 2026-12-03.

<p align="center">
  <img src="docs/mockups/conversation.png" width="920" alt="Design preview of the Bots conversation">
</p>
<p align="center"><sub>Design preview, not a screenshot of today's build. Wired behavior is in <a href="docs/12-status.md">docs/12-status.md</a>.</sub></p>

## Who it is for

Two audiences:

- **DSH users** who already run DeepSeek Harness and want a named bot on a Rayrun
  computer they pay for, using their own DeepSeek key, with an approval stop on
  starting, stopping, pausing, and resuming that computer.
- **Everyone else** who wants the same bot layer in a standalone Rayrun Bot
  window without installing DSH themselves. This app is in development.

Both need a Rayrun account and a DeepSeek API key. It is for someone who can read
the status doc and tolerate gaps. It is not a hosted assistant, a bot
marketplace, or a multi-tenant platform.

## Install the plugin

### Before you start

1. **Install DeepSeek Harness** (desktop app or `dsh web`) and confirm
   `dsh --version`. Follow the DSH repository's install instructions; this
   package is only the bot layer.
2. **Create a Rayrun account and an API token.** You paste the token into the
   Bots setup; it stays in the Harness vault.
3. **Create a DeepSeek API key.** It becomes the cloud computer's model
   credential; the key is injected into the agent process.

This package declares `engines.dsh` `>=0.2.0-rc.2 <0.3.0`. The command below was
checked with DSH `0.2.2-rc.5`. Checked combinations are in
[docs/version-matrix.md](docs/version-matrix.md).

Install both plugins from the official npm registry, in one command, with the
versions pinned:

```bash
npm_config_registry=https://registry.npmjs.org \
  dsh plugin --profile web add \
  dsh-rayrun-computer@1.3.2 dsh-rayrun-bots@0.1.1-alpha.8
```

Restart DSH after that. The Bots page loads when the page starts.

Then, in Bots:

1. Connect Rayrun. The token stays in the Harness vault on the host. The page does not receive it.
2. Adopt a computer you already have, or create one. Creating a computer is billed by Rayrun. The page can stop a machine. Only a confirmed computer update destroys the old computer, after the replacement is ready.
3. If the computer does not already have a DeepSeek credential, the setup step can store your key as a Rayrun credential. The key is injected into the agent process. It does not go into the workspace or the chat.
4. Create a bot and send a message. The default roster starts empty; a `?preview=1` page shows sample bots as an in-memory demo. Samples never run on a computer.

Current pins: `dsh-rayrun-bots@0.1.1-alpha.8` (npm `alpha`) and
`dsh-rayrun-computer@1.3.2`. There is no stable release; `latest` is still
`0.1.0-alpha.0`. Pin both versions and install them in one `dsh plugin add`:
installing the bots package alone does not enable the computer bundle. The
default cloudHost path needs `dsh-rayrun-computer` 1.2.2+. Use the official
registry if your mirror lags; checked combinations and the reason for each pin
are in [docs/version-matrix.md](docs/version-matrix.md).

The on-machine host is the default execution path on `dsh-rayrun-computer`
1.2.2+. It needs an image new enough for Rayrun runtimes (`dsh-bot@1`); the
Update computer button moves an older machine. Operator notes are in
[docs/09-deployment.md](docs/09-deployment.md).

## Desktop app

The Rayrun Bot desktop app is the second deliverable (ADR-025): a native window
with no browser chrome, address bar, or visible localhost. It bundles the
official DSH runtime, both plugins, a managed DSH profile, and an uninstaller;
it only talks to your own Rayrun and DeepSeek accounts.

Current state: a portable Windows folder is being tested (the plugins install
offline from the bundle, the setup wizard opens on first run, and uninstall
stops the bots' cloud computers without destroying them). There is no signed
installer, auto-update, or macOS build yet. What works and what is missing is in
[docs/12-status.md](docs/12-status.md); the design is in
[docs/plans/native-shell-plan.md](docs/plans/native-shell-plan.md).

The app does not fork the plugin. Bot fixes land in the same
`packages/dsh-rayrun-bots` code and reach both deliverables.

## What you can do today

Still pre-alpha. This is the short version; evidence is in
[docs/12-status.md](docs/12-status.md).

- Load both plugins and open a Bots page: roster, conversation, details, new bot, setup, and settings, in Chinese and English.
- Keep bots you create: name, instructions, session, and transcript survive a page reload.
- Send a turn to a Rayrun computer you already have. A stopped or paused machine may be started for that turn, which spends machine time. Closing the page does not have to drop the turn.
- Open the computer's desktop, and stop the machine. Stop does not destroy it; only a confirmed computer update removes the old computer, after the replacement is ready.
- Approve or deny start, stop, pause, and resume. Allow once runs that action from your local host. Deny, expiry, or an unknown result does not run it.
- Create, pause, and remove an interval routine. A routine is an ordinary turn. Turning one on can wake a machine and spend money on later runs. Cron and event triggers are not built.
- Run one persistent host on the computer, shared by your bots. It is the default on dependency 1.2.2+, so a routine can run while local DSH is stopped. The hosted check used a machine image new enough for Rayrun runtimes (`dsh-bot@1`); older official images can reject the runtime with `guestd_outdated` until the computer is updated.

## What it does not do

- It does not deliver v0.1. The three-minute first-run gate was met on a maintainer account, and a clean-install browser turn plus the start/stop/pause/resume approval cards were checked there; none of that is a promise for every account or image.
- It does not publish a stable release. `latest` remains the older alpha.
- It does not ship a signed desktop installer or auto-update yet. The desktop app
  is a portable Windows spike; the plugin path is available today.
- It does not host the bot for you, meter you, or hold your accounts. There is no project relay in the middle.
- It does not approve actions other than machine start, stop, pause, and resume. Credential actions on the computer are not covered. The cloud computer is the agent's security container; the agent runs with full access inside it by design (ADR-020). It is not an approval sandbox, and a bot is not a security boundary: your bots share one computer.
- It does not offer IM channels, a per-bot spend report, or cron and event triggers.

## How the pieces fit

```
you ── chat / approve ──▶ DSH (your desk)
                           │  bot layer
                           ▼
                      Rayrun API
                           ▼
       your Rayrun cloud computer   (one per person, shared by your bots)
         ├─ workspace, browser, desktop
         └─ model calls ──▶ DeepSeek (your key, injected into the agent process)
```

You pay Rayrun for the computer and DeepSeek for the model. This project does
not sit on either bill. The license for the code is MIT.

One computer per person is the design: cheaper, and the bots share files the way
one person's tools do. The tradeoff is the one in the list above. A bot may work
inside that computer; the machine actions that are built stop for approval, and
a timeout is a no.

## Costs and stopping

- **Running bills.** A computer bills while it runs. A turn can wake a stopped
  machine, and an enabled routine can wake it later.
- **Stopped may still bill storage.** Stopping ends compute billing; the disk
  and workspace remain, and Rayrun may bill storage while stopped. Check the
  Rayrun console.
- **Stop is safe; destroy is permanent.** Stop only powers the machine down.
  This project never auto-destroys. A confirmed computer update destroys the old
  computer after the replacement is ready; the platform may also destroy
  machines if the balance runs out.
- **No project-side spend cap.** The UI shows balance and machine-hours and
  warns when the balance is low, but the cap is Rayrun's. Treat a low balance
  as a data-loss risk, not only a cost.
- **Cheap first try:** use an existing stopped computer, stop it after the first
  turn, and leave routines off until you are comfortable.

## Terms

| Term | Meaning |
| --- | --- |
| **DSH** | DeepSeek Harness, the desktop/web app that hosts this plugin. |
| **Rayrun sandbox / cloud computer** | The Linux machine Rayrun runs on your account. This UI calls it a cloud computer. One per person, shared by your bots; the agent has full access inside. |
| **Bot / primary / worker** | A named agent. One primary (`Superagent`) per account; workers are its teammates. |
| **Host** | The local DSH host (roster, sessions, approvals, token vault). `cloudHost` is the on-machine bot host. |

## Read next

| | |
| --- | --- |
| [Status](docs/12-status.md) | What works, what is missing, and the checked combinations. This page defers to it. |
| [Install and run](docs/09-deployment.md) | Operator notes, including the on-machine host. |
| [Version matrix](docs/version-matrix.md) | DSH, computer plugin, and bot package combinations that were actually checked. |
| [Security](docs/07-security.md) | What is protected, and what is not. |
| [FAQ](docs/faq.md) | Pricing, credentials, models, and limits. |
| [Product direction](docs/00-product-direction.md) | Who it is aimed at, and the v0.1 scope. v0.1 is not delivered. |
| [Contributing](CONTRIBUTING.md) | How to propose a change. |
| [Documentation index](docs/README.md) | The rest of the docs. |

## License

MIT. Your Rayrun account, your cloud computer, and your DeepSeek key stay yours.
The license covers the code in this repository.
