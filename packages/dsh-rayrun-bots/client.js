/**
 * Client half of the Rayrun Bot bundle.
 *
 * v0.1 shell: chat list, conversation, details, new bot, setup, and settings,
 * in the layout of docs/ui-design.md and docs/mockups/index.html. Copy comes
 * from locale/en.json and locale/zh.json (embedded below; the locale audit
 * checks they match). The host half persists the bot roster; the chat list
 * reads it when it has entries, and creating a bot writes through to it.
 * Messages, approvals, routines and settings on this page are still in-memory
 * preview state; decisions are not sent to a worker.
 *
 * Preview states with these DSH page URL parameters: ?first-run=1,
 * ?low-balance=1, ?computer=live|reconnecting|sleeping|paused|unreachable.
 * A native shell opens the setup wizard first with ?setup=1.
 */
window.__ModuleLoader__.load({
  id: 'dsh-rayrun-bots',
  factory(require) {
    const React = require('react')
    const h = React.createElement
    const { useEffect, useRef, useState } = React
    const PREVIEW = new URLSearchParams(window.location.search)
    const APP_SHELL = (() => {
      try {
        if (document.cookie.split('; ').includes('rayrun_bot_shell=app')) return true
      } catch {
        // fall through to the query marker
      }
      return PREVIEW.get('shell') === 'app'
    })()
    const FIRST_RUN_PREVIEW = PREVIEW.get('first-run') === '1'
    const OPEN_SETUP = PREVIEW.get('setup') === '1'
    const DEMO_PREVIEW = PREVIEW.get('preview') === '1'
    const LOW_BALANCE_PREVIEW = PREVIEW.get('low-balance') === '1'
    const COMPUTER_PREVIEW = ['live', 'reconnecting', 'sleeping', 'paused', 'unreachable'].includes(PREVIEW.get('computer'))
      ? PREVIEW.get('computer')
      : null

    const EN = {
  "meta": {
    "title": "Rayrun Bot",
    "description": "A DeepSeek Harness plugin that adds a Bots entry and the v0.1 three-column shell: chat list, conversation with approval cards, details, setup and settings. Requires a Rayrun account and your own DeepSeek key; real bots and sessions run on your Rayrun cloud computer. Sample data only with ?preview=1."
  },
  "panel": {
    "label": "Bots",
    "showList": "Show bots",
    "showDetail": "Show details for {name}"
  },
  "brand": "Rayrun Bot",
  "preview": {
    "badge": "Preview",
    "demoBadge": "Demo",
    "sample": "Sample",
    "demoBanner": "Demo data. Nothing here is real.",
    "demoSnippet": "Sample conversation"
  },
  "chat": {
    "working": "Working",
    "workingWith": "Working with {name}",
    "phaseThinking": "Thinking",
    "phaseTool": "Using {tool}",
    "phaseProblem": "Found a problem — adjusting",
    "phaseSolving": "Working through the problem",
    "phaseWriting": "Writing the reply",
    "fromSuperagent": "Superagent",
    "delegationFromTo": "From {from} to {to}",
    "simulatedReply": "Done. This reply is simulated in the preview; the approval below is also local.",
    "simulatedSnippet": "Needs approval: simulated result",
    "simulatedApprovalTitle": "Post the simulated result to the team channel",
    "simulatedApprovalMeta": "Requested just now",
    "simulatedTarget": "Team channel",
    "sending": "Sending…",
    "sendFailed": "Could not send. Try again.",
    "runtimeUnavailable": "The cloud runtime is unavailable. Install dsh-rayrun-computer and reload DSH.",
    "connectRayrun": "Connect Rayrun in setup before sending.",
    "machineBusy": "The cloud computer is busy. Try again shortly.",
    "balanceLow": "The Rayrun balance is low. Add credit before sending.",
    "queueFull": "Too many messages are queued. Wait for a reply.",
    "messageInvalid": "That message can't be sent: it is empty, too long, or invalid.",
    "attachmentTooLarge": "An attachment is too large (max 10 MiB per file, 25 MiB total).",
    "attachmentsUnsupported": "File attachments need the cloud host runtime; update dsh-rayrun-computer or remove the files.",
    "historyFailed": "Could not load this conversation. Reload the page to retry.",
    "turnTimeout": "The page stopped waiting, but the cloud turn may still be running. Refresh to check the result.",
    "turnInterrupted": "The previous turn was interrupted. Send it again.",
    "archived": "This bot is archived. Restore it to continue.",
    "errorDetails": "Details",
    "retry": "Retry",
    "errorTitle": "Turn failed",
    "machineStopped": "Your cloud computer is stopped or unavailable. Open it from Details or the cloud-computer plugin, then send again.",
    "imageUnsupported": "This cloud computer image is missing or does not start a DSH worker, so no task was started. Use an image such as deepseek-harness@1.",
    "imageOutdated": "This cloud computer's image is too old for the cloud bot host. Update the computer in Settings → Bot, then send again.",
    "workerNoReply": "The cloud worker ended without writing reply.md. Check its session for the provider error; a missing DeepSeek credential (MISSING_CREDENTIAL) prevents a reply. Add a model credential or recreate the computer with one.",
    "workspaceStale": "The bound workspace is missing or has changed. Rebind or unbind it in details.",
    "workspaceTooLarge": "The bound workspace is too large to copy.",
    "workspaceInvalid": "The workspace binding is invalid.",
    "workspaceUnavailable": "Workspace binding is unavailable on this host.",
    "workspaceSync": "The workspace copy failed."
  },
  "list": {
    "search": "Search",
    "searchPlaceholder": "Search bots",
    "newBot": "New bot",
    "loading": "Loading bots…",
    "rosterFailed": "Couldn't load your bots.",
    "rosterFailedHint": "Check the Bots host and try again.",
    "retry": "Retry",
    "settings": "Settings",
    "empty": "No matching bots",
    "pinned": "Pinned",
    "showArchived": "Show archived ({n})",
    "hideArchived": "Hide archived",
    "backToHarness": "Back to DeepSeek Harness"
  },
  "context": {
    "menu": "Bot actions",
    "pin": "Pin to top",
    "unpin": "Unpin",
    "markUnread": "Mark as unread",
    "markRead": "Mark as read",
    "rename": "Rename bot",
    "copyId": "Copy conversation ID",
    "copied": "Conversation ID copied.",
    "copyFailed": "Could not copy the conversation ID.",
    "hide": "Hide from sidebar",
    "delete": "Delete",
    "pinned": "Pinned {name}.",
    "unpinned": "Unpinned {name}.",
    "markedUnread": "Marked unread.",
    "markedRead": "Marked read.",
    "actionFailed": "Could not update the bot: {message}"
  },
  "attention": {
    "needs": "needs attention",
    "unread": "unread",
    "working": "working"
  },
  "approval": {
    "title": "Needs approval",
    "allowOnce": "Allow once",
    "deny": "Deny",
    "waits": "waits for you",
    "newPending": "Needs approval: {count}.",
    "expires": "expires in {n} min",
    "expired": "Expired — the bot did not act",
    "irreversible": "This can't be undone.",
    "outside": "This shares data outside your computer.",
    "originChat": "From this chat",
    "originBackground": "From a routine",
    "viaSource": "via {name}",
    "riskOutside": "Outside your computer",
    "riskIrreversible": "Can't be undone",
    "warning": "This shares data outside your computer, and it can't be undone.",
    "allowedLocal": "Allowed once, on this page only. Nothing was sent.",
    "deniedLocal": "Denied, on this page only. Nothing was sent.",
    "snippetAllowed": "Allowed once — not sent",
    "snippetDenied": "Denied — not sent",
    "realStart": "Start cloud computer “{machine}”",
    "realStop": "Stop cloud computer “{machine}”",
    "realPause": "Pause cloud computer “{machine}”",
    "realResume": "Resume cloud computer “{machine}”",
    "realUnknown": "Run an approved action on “{machine}”",
    "realMeta": "Requested {time}",
    "allowedReal": "Approved and executed on your local side.",
    "deniedReal": "Denied. Nothing was executed.",
    "executionPending": "Approved. Waiting for local execution.",
    "executionFailed": "Approved, but local execution failed. Nothing more will run.",
    "executionRefused": "Approved, but this action is not supported locally. Nothing was executed.",
    "riskCost": "Spends machine time",
    "allowedSide": "Approved",
    "deniedSide": "Denied",
    "waitingSide": "Waiting to execute",
    "failedSide": "Execution failed",
    "continue": "Continue bot",
    "continuePrompt": "Continue from the approval result above. Do not repeat the approved action; ask before another controlled action.",
    "riskStart": "Starts your computer and spends machine time.",
    "riskResume": "Resumes your computer and spends machine time.",
    "riskStop": "Stops your computer. Running work stops.",
    "riskPause": "Pauses your computer. Running work pauses.",
    "riskUnknown": "Approves a controlled action on your computer.",
    "parseError": "The bot's approval request could not be parsed. No action was requested.",
    "expiredRunning": "This background request expired, but your cloud computer may still be running.",
    "stopComputer": "Stop computer",
    "stopConfirm": "Stop the cloud computer? Running work will stop.",
    "stopConfirmAction": "Stop",
    "cancel": "Cancel"
  },
  "draft": {
    "send": "Send",
    "discard": "Discard"
  },
  "details": {
    "activity": "Activity",
    "library": "Library",
    "memory": "Memory",
    "recent": "Recent",
    "recentEmpty": "No activity yet.",
    "recentEmptyHint": "Replies and receipts show up here after your bot works.",
    "upcoming": "Upcoming",
    "computer": "Computer",
    "usage": "Usage",
    "jobComputer": "{job} · {computer}",
    "workspace": "Workspace",
    "instructions": "Instructions",
    "noInstructions": "No extra instructions.",
    "createdBy": "Created by {name}",
    "edit": "Edit profile",
    "save": "Save",
    "cancel": "Cancel",
    "editRequired": "Name and job are required.",
    "editFailed": "Could not save: {message}",
    "edited": "Updated {name}.",
    "avatar": "Avatar",
    "avatarLetter": "Letter",
    "avatarColor": "Color",
    "avatarHint": "Letter avatar · pick a color for this bot.",
    "avatarInvalid": "Pick exactly one letter.",
    "delete": "Delete bot",
    "deleteConfirm": "Delete {name}? This removes its local session and transcript.",
    "deleted": "Deleted {name}.",
    "deleteFailed": "Could not delete {name}: {message}",
    "archive": "Archive",
    "archiveConfirm": "Archive {name}? It is hidden from the roster and stops receiving messages; its history is kept.",
    "archived": "Archived",
    "archivedNote": "This bot is archived. Restore it to send messages or delegate work.",
    "archivedFlash": "Archived {name}.",
    "archiveFailed": "Could not archive {name}: {message}",
    "restore": "Restore",
    "restored": "Restored {name}.",
    "restoreFailed": "Could not restore {name}: {message}",
    "deletePermanently": "Delete permanently",
    "deletePermanentlyConfirm": "Delete {name} permanently? This removes its local session and transcript.",
    "hostAuthoritative": "Saved to the bot host. The roster shows the host copy."
  },
  "receipt": {
    "ready": "Ready",
    "waiting": "Waiting",
    "done": "Done",
    "failed": "Failed"
  },
  "library": {
    "today": "Today",
    "week": "This week",
    "older": "Older",
    "files": "Files",
    "loading": "Loading the library…",
    "loadFailed": "Could not load the library: {message}",
    "previewFailed": "Could not load this file: {message}",
    "empty": "No artifacts yet.",
    "emptyHint": "Files your bot saves in its library folder show up here."
  },
  "files": {
    "refresh": "Refresh",
    "retry": "Retry",
    "previewLoading": "Loading the file…",
    "previewUnavailable": "Preview is not available for this file type. Download it to open.",
    "download": "Download",
    "close": "Close"
  },
  "memory": {
    "files": "Notes",
    "loading": "Loading memory…",
    "loadFailed": "Could not load memory: {message}",
    "previewFailed": "Could not load this note: {message}",
    "empty": "No notes yet.",
    "emptyHint": "Notes your bot saves in its memory folder show up here.",
    "status": "Status",
    "active": "Active",
    "inactive": "Expired or superseded",
    "type": "Type",
    "source": "Source",
    "confidence": "Confidence",
    "createdAt": "Created",
    "updatedAt": "Updated",
    "validUntil": "Valid until",
    "expiredAt": "Expired",
    "supersedes": "Supersedes",
    "supersededBy": "Superseded by",
    "tags": "Tags",
    "expire": "Expire",
    "expireConfirm": "Expire “{name}”? The note stays on disk but stops being active memory.",
    "expiredDone": "Memory marked as expired.",
    "supersede": "Supersede {name}",
    "supersedeConfirm": "Mark “{name}” as superseded by “{replacement}”? The old note stays on disk.",
    "supersededDone": "Memory marked as superseded.",
    "actionFailed": "Memory action failed: {message}",
    "rememberTitle": "Ask the bot to remember",
    "rememberHint": "Sends one message to your bot, which writes the note into memory. It uses a model turn and is visible in chat.",
    "rememberPlaceholder": "Something the bot should remember across sessions…",
    "remember": "Remember this",
    "rememberBusy": "Sending…",
    "rememberDone": "Sent to the bot. Refresh Notes after the turn finishes.",
    "rememberFailed": "Could not ask the bot to remember: {message}",
    "export": "Export",
    "exporting": "Exporting…",
    "exportedDone": "Memory export downloaded.",
    "secretWarning": "This note may contain sensitive content ({kinds}). Recall redacts it; download or share with care.",
    "delete": "Delete permanently",
    "deleteConfirm": "Delete “{name}” permanently? This removes the content and cannot be undone; only a deletion record is kept.",
    "deleting": "Deleting…",
    "deletedDone": "Memory file deleted.",
    "autoRetain": "Auto memory",
    "autoRetainHint": "After each chat or routine turn, the bot reviews it and updates its memory notes and pages in one extra model turn; updates may overwrite manual edits to pages.",
    "autoRetainUnsupported": "Auto memory needs the cloud host runtime (dsh-rayrun-computer 1.2.2+ with cloudHost enabled).",
    "autoRetainFailed": "Could not change auto memory: {message}",
    "refreshPages": "Update pages",
    "refreshPagesConfirm": "Ask the bot to update memory pages from the current notes? This sends one visible model turn and may overwrite manual edits to existing pages.",
    "refreshPagesDone": "Page update requested. Refresh Pages after the turn finishes.",
    "refreshPagesFailed": "Could not request a page update: {message}",
    "pages": {
      "files": "Pages",
      "loading": "Loading pages…",
      "loadFailed": "Could not load pages: {message}",
      "previewFailed": "Could not load this page: {message}",
      "empty": "No pages yet.",
      "emptyHint": "Pages your bot saves in the memory pages folder show up here."
    }
  },
  "routine": {
    "empty": "No routines yet.",
    "emptyHint": "Routines run on a schedule and stop for approval before acting outside your computer.",
    "paused": "All routines are paused.",
    "origin": "Scheduled routine",
    "every": "Every {minutes} min",
    "everyHours": "Every {hours} h",
    "everyDays": "Every {days} d",
    "add": "New routine",
    "titleLabel": "Routine name",
    "promptLabel": "What should the bot do?",
    "minutesLabel": "Every (minutes)",
    "costHint": "A due run may wake a stopped computer and incur machine-hour charges.",
    "create": "Create routine",
    "cancel": "Cancel",
    "remove": "Remove",
    "createFailed": "Could not create the routine: {message}",
    "updateFailed": "Could not update the routine: {message}",
    "removeFailed": "Could not remove the routine: {message}",
    "on": "on",
    "off": "off"
  },
  "computer": {
    "live": "live",
    "reconnecting": "reconnecting…",
    "unreachable": "Couldn't reach the computer.",
    "sleeping": "sleeping",
    "paused": "paused",
    "open": "Open",
    "view": "View",
    "onComputer": "On the computer · {where}",
    "desktopLater": "The desktop opens in the cloud-computer plugin. This page can't open it yet.",
    "noMachine": "No cloud computer yet. Create one in the cloud-computer plugin.",
    "noMachineShort": "No computer",
    "stop": "Stop",
    "stopConfirm": "Stop the computer? Running work will pause.",
    "stopConfirmAction": "Stop computer",
    "cancel": "Cancel",
    "stopping": "Stopping…",
    "stopped": "Computer stopped.",
    "stopTimeout": "The computer is still stopping.",
    "stopFailed": "Could not stop the computer: {message}",
    "connectFirst": "Connect Rayrun first (Settings → Set up).",
    "popupBlocked": "Pop-ups are blocked. Open the desktop from the link below.",
    "starting": "Starting the computer…",
    "startTimeout": "The computer did not start in time.",
    "noDesktop": "This computer has no remote desktop.",
    "openFailed": "Could not open the computer: {message}",
    "opened": "Computer opened in a new tab.",
    "openDesktop": "Open desktop",
    "passwordTitle": "Desktop password",
    "passwordBody": "Use this password on the desktop page.",
    "passwordEmpty": "No desktop password found.",
    "copy": "Copy",
    "copied": "Copied",
    "copyFailed": "Copy failed. Select the password manually.",
    "close": "Close",
    "hostManaged": "Managed by host",
    "burnLine": "Running now · {rate}/h · {hours} machine-hours to date",
    "image": "Image · {image}",
    "imageUnread": "Image could not be read. Detached turns will not start until it is known."
  },
  "notice": {
    "recovering": "The bot host is restarting. This conversation resumes on its own.",
    "reconnecting": "Computer reconnecting… retrying in 5s",
    "sleeping": "Computer is sleeping. Open it in the cloud-computer plugin to wake it.",
    "paused": "Computer is paused. Open it in the cloud-computer plugin to resume.",
    "preview": "In-memory preview. Nothing on this page is saved, and approvals are not sent to a worker.",
    "cloud": "Rayrun Bot is a DeepSeek Harness plugin. Bots run on your own Rayrun cloud computer with your DeepSeek key; approvals stay on your local host.",
    "teammateCreated": "Created teammate {name} ({label}). It will be available from your next message.",
    "teammateCreateFailed": "Could not create the requested teammate: {message}",
    "teammateCreateUnavailable": "The cloud host requested a new teammate, but bot creation is not available here.",
    "teammateUpdated": "Updated teammate {name} ({label}).",
    "teammateUpdateFailed": "Could not update the teammate: {message}",
    "teammateUpdateUnavailable": "The cloud host requested a teammate update, but bot updates are not available here.",
    "delegationMirrorBusy": "The task for {name} finished, but that chat was busy; the task and reply were not mirrored there.",
    "delegationMirrorFailed": "The task for {name} finished, but its chat mirror could not be saved: {message}",
    "memoryRetained": "Memory updated: {files}",
    "memoryRetainedNone": "Memory reviewed; no changes.",
    "memoryRetainedRedacted": "Sensitive content redacted in: {files}",
    "memoryRetainedRedactionFailed": "Could not redact sensitive content in: {files}",
    "memoryRetainedSupersedeFailed": "Could not mark notes as superseded: {files}",
    "memoryRetainedMore": "{count} more not shown",
    "memoryRetainFailed": "Auto memory failed: {message}"
  },
  "composer": {
    "placeholder": "Message {name}…",
    "send": "Send",
    "attach": "Attach files",
    "attachments": "Attachments",
    "removeAttachment": "Remove {name}",
    "uploading": "Uploading files…",
    "uploadFailed": "Could not upload the attachment. Try again.",
    "fileTooLarge": "{name} is larger than 10 MiB.",
    "totalTooLarge": "Attachments can total at most 25 MiB.",
    "tooManyFiles": "Attach at most 5 files.",
    "emptyFile": "{name} is empty."
  },
  "usage": {
    "balanceLine": "Balance {balance} · {hours} machine-hours",
    "weekLine": "This week {spend}",
    "liveLine": "Live from your Rayrun account",
    "botLine": "This bot: {last} tokens last turn · {total} total",
    "botTotal": "This bot: {total} tokens total",
    "sampleBalance": "¥41.20",
    "sampleHours": "38.4",
    "sampleSpend": "¥6.80"
  },
  "cost": {
    "low": "Balance is low — top up in the Rayrun console. Stop is safe; destroy is not.",
    "lowShort": "Balance low"
  },
  "empty": {
    "heading": "No bots yet",
    "body": "Create one with the plus button. It stays on this page until a bot host exists.",
    "bodyReal": "Create one with the plus button, or finish setup.",
    "thread": "No messages yet. What you type stays on this page.",
    "threadReal": "No messages yet. Say hello to start a cloud turn.",
    "snippet": "No messages yet"
  },
  "newBot": {
    "title": "New bot",
    "sub": "Give it a name and one job. Instructions can be changed later.",
    "monogramHint": "Letter avatar · color is assigned from the name",
    "name": "Name",
    "job": "Job, one line",
    "instructions": "Instructions, optional",
    "placeholder": "You are {name}, a teammate on the user's team. Your job: …",
    "defaultName": "Weekly Watch",
    "defaultJob": "Summarises weekly PRs and drafts the digest",
    "cancel": "Cancel",
    "create": "Create bot",
    "createTeammate": "Create teammate",
    "teammateHint": "Add a focused teammate without leaving this chat.",
    "createdRecovered": "Created {name}. The host already had it.",
    "templateTitle": "Start with a template",
    "template": {
      "assistant": {
        "name": "Assistant",
        "job": "Runs errands and keeps notes",
        "instructions": "You are a concise personal assistant. Keep track of asks, do what you can inside the cloud computer, and ask before anything external. Reply with what changed and what needs a decision."
      },
      "weekly": {
        "name": "Weekly Digest",
        "job": "Summarises the week and drafts updates",
        "instructions": "You are the weekly digest writer. Collect the week's work and open items, then draft a short update with facts and links. Do not post or send it before the user approves."
      },
      "research": {
        "name": "Researcher",
        "job": "Researches and reports",
        "instructions": "You are a researcher. Investigate one question at a time, keep sources and facts together, and report what is known, what is uncertain, and what to check next. Do not publish or spend without approval."
      }
    }
  },
  "persona": {
    "template": "You are {name}, a teammate on the user's team.\nYour job: {job}.\nWork in short, factual updates. Say what you did, what you did not do, and what you need next. Ask before any action that leaves this computer (messages, publishing, spending, another machine). Never claim work you have not verified.\nIf something is unclear, ask one question instead of guessing."
  },
  "setup": {
    "title": "Set up Rayrun Bot",
    "sub": "Four steps. Each one says what is missing and where to fix it.",
    "back": "Back",
    "skip": "Skip for now",
    "continue": "Continue",
    "steps": {
      "dependency": "Dependency",
      "rayrun": "Rayrun",
      "key": "Computer",
      "bot": "First bot"
    },
    "dependencyTitle": "Cloud-computer plugin",
    "dependencyBody": "Cloud computers come from the separate dsh-rayrun-computer plugin. The host checks whether it is installed; fix it and restart DSH before connecting Rayrun.",
    "dependencyStatus": "Not checked",
    "dependencyOk": "Installed · v{version}",
    "dependencyMissing": "Missing — install dsh-rayrun-computer, then restart DSH.",
    "dependencyIncompatible": "Not supported · {version} (need {required}).",
    "rayrunTitle": "Connect Rayrun",
    "rayrunBody": "The cloud computer is provided by Rayrun. Sign in with your Rayrun username and password, or WeChat; the cloud-computer plugin creates a token and stores it in the DSH vault. You can also paste an API token.",
    "notConnected": "Not connected",
    "loginTabAccount": "Account",
    "loginUsername": "Rayrun username or email",
    "loginPassword": "Password",
    "loginAction": "Sign in",
    "loginBusy": "Signing in…",
    "loginRequired": "Enter your Rayrun username and password.",
    "loginFailed": "Sign-in failed: {message}",
    "invalidCredentials": "Incorrect username or password.",
    "loginHint": "Rayrun creates an API token after sign-in; the cloud-computer plugin stores it in the DSH vault. Your password is not stored.",
    "loginOk": "Signed in.",
    "wechatAction": "Sign in with WeChat",
    "wechatWaiting": "Waiting for WeChat scan…",
    "wechatAuthorizing": "WeChat confirmed; finishing sign-in…",
    "wechatCancel": "Cancel",
    "wechatUnavailable": "This Rayrun deployment has WeChat sign-in disabled.",
    "wechatBrowser": "The Rayrun sign-in page opened in your browser. Finish signing in there; if the token is not stored automatically, paste an API token.",
    "wechatFailed": "WeChat sign-in failed: {message}",
    "wechatOk": "Signed in with WeChat.",
    "tokenPlaceholder": "Paste a Rayrun API token",
    "useToken": "Use API token",
    "tokenHint": "Paste a Rayrun API token from the console. The cloud-computer plugin stores it in the DSH vault.",
    "tokenRequired": "Paste a Rayrun API token first.",
    "connecting": "Connecting…",
    "connected": "Connected · balance {balance} · {machines} machines",
    "connectedShort": "Connected",
    "connectFailed": "Could not connect: {message}",
    "tokenRejected": "Rayrun rejected this API token. Check the token and try again.",
    "connect": "Connect",
    "computerTitle": "Cloud computer",
    "computerBody": "Bots creates a dedicated cloud computer named rayrun-bot on your Rayrun account. It is billable while it runs. The DeepSeek key becomes its model credential and does not go into the workspace.",
    "computerExisting": "Using the dedicated computer · {name}",
    "computerExistingHint": "Bots uses this machine for its bots; the cloud-computer plugin owns its settings and model credential.",
    "computerNeedsRayrun": "Connect Rayrun on the previous step before creating a computer.",
    "computerChecking": "Checking your Rayrun computers…",
    "computerLoadFailed": "Could not read your Rayrun computers: {message}",
    "computerReadFailed": "Could not read your cloud-computer state. Check the plugin connection and try again.",
    "computerName": "Computer name",
    "computerKeyPlaceholder": "Paste a DeepSeek API key (optional)",
    "computerKeyHint": "New computers need a DeepSeek credential for cloud DSH turns. Leave this blank only if this computer or your Rayrun defaults already provide one.",
    "computerCreate": "Create cloud computer",
    "computerCreating": "Creating… about 15 seconds",
    "computerCreated": "Created · {name}",
    "computerCreateFailed": "Could not create the computer: {message}",
    "computerCost": "Creates a billable machine on your Rayrun account. Bots never destroys it.",
    "computerConfirm": "Create cloud computer “{name}”? Machine-hour billing starts on your Rayrun account as soon as it is created. Bots never destroys it automatically.",
    "computerConfirmAction": "Create and start billing",
    "computerConfirmCancel": "Cancel",
    "botTitle": "First bot",
    "botBody": "Give it a name and one job. It is saved to your local roster and runs on your cloud computer.",
    "open": "Set up Rayrun Bot",
    "imageUnsupported": "This image runs a shell oneshot and will not start a DSH worker. Use deepseek-harness@1 or another image that starts DSH headless."
  },
  "settings": {
    "title": "Settings",
    "sub": "Account, usage, and the few settings this plugin owns.",
    "account": "Account",
    "usage": "Usage",
    "appearance": "Appearance",
    "rayrunAccount": "Rayrun account",
    "rayrunHint": "Token stays in the DSH vault · host side only",
    "setup": "Set up",
    "host": "Rayrun Bot host",
    "hostHint": "Same-origin health check. No Rayrun token or DeepSeek key.",
    "hostChecking": "Checking…",
    "hostLoaded": "Loaded · v{version} · bot layer not ready",
    "hostReady": "Ready · v{version}",
    "hostDepMissing": "Cloud-computer plugin missing — install dsh-rayrun-computer, then restart DSH.",
    "hostDepVersion": "Cloud-computer plugin {version} is not supported (need {required}).",
    "retry": "Retry",
    "plugin": "Cloud-computer plugin",
    "pluginHint": "dsh-rayrun-computer v{version}",
    "pluginOk": "OK",
    "pluginMissing": "Missing",
    "pluginIncompatible": "Incompatible",
    "pluginUnknown": "Unknown",
    "uninstall": "Uninstall Rayrun Bot",
    "uninstallHint": "Stops the cloud computers used by this app's bots (stop only; never destroys them), removes the app and shortcuts, and keeps your bots and sessions.",
    "uninstallAction": "Uninstall…",
    "usageHint": "From your Rayrun account. Same-origin RPC; no token in the page.",
    "usageLine": "Balance {balance} · {hours} machine-hours · {machines} machines",
    "usageConnect": "Connect Rayrun to see usage.",
    "usageFailed": "Could not read usage: {message}",
    "usageFailedShort": "Could not read usage. Check the cloud-computer plugin and try again.",
    "lowBalance": "Low-balance reminder",
    "lowBalanceHint": "Show a notice when the balance drops below this. This session only.",
    "language": "Language",
    "languageHint": "Chinese is primary; English is available.",
    "notifications": "Desktop notifications",
    "notificationsHint": "Show a notification when a bot finishes or needs approval while this page is hidden. This session only.",
    "notificationsEnable": "Enable",
    "notificationsOn": "Enabled",
    "notificationsDenied": "Blocked by your browser",
    "notificationsUnsupported": "Not available here",
    "langEn": "English",
    "langZh": "简体中文",
    "updates": "Updates",
    "updatesHint": "Check the npm registry for a newer dsh-rayrun-bots build. Nothing is downloaded or installed and no token is sent.",
    "checkUpdates": "Check for updates",
    "checkingUpdates": "Checking npm…",
    "updateAvailable": "{latest} is available (you have {current}).",
    "upToDate": "You are on the newest {channel} build (v{current}).",
    "updateCheckFailed": "Could not check npm: {message}",
    "updateCommandHint": "Run this in a terminal, then restart DSH. The cloud-computer plugin stays installed:",
    "copyUpdateCommand": "Copy command",
    "updateCopied": "Command copied",
    "updateCopyFailed": "Copy failed. Select the command manually.",
    "updateRestart": "This is a notice only; nothing is downloaded or installed automatically.",
    "computer": "Bot's computer",
    "computerHint": "Updates the computer all bots share. Files and sign-ins are kept; installed apps and packages are removed. After a successful update, the old computer and its workspace are destroyed. All bots update together.",
    "computerCurrent": "Current · {name} · {image}",
    "computerUpdate": "Update",
    "computerUpdateHint": "Creates a new computer and copies the preserved paths. After a successful update, the old computer and its workspace are destroyed (irreversible).",
    "computerTarget": "New image: {image}. Bots keeps the DeepSeek credential already bound to this computer, or uses the account's model credential.",
    "computerNoMachine": "No cloud computer found.",
    "computerNotConnected": "Connect Rayrun to manage the bot computer.",
    "computerBillable": "This creates a billable computer on your Rayrun account. On success the old computer is destroyed and cannot be recovered.",
    "computerConfirm": "Update computer (billable)",
    "computerCancel": "Cancel",
    "computerUpdating": "Updating… creating the new computer and copying data. Do not close this page.",
    "computerUpdated": "Computer updated to {image}. The previous computer {name} was destroyed.",
    "computerUpdateFailed": "Could not update the computer: {message}",
    "computerUpdatedKept": "Computer updated to {image}. The previous computer {name} could not be destroyed and is stopped; clean it up manually."
  },
  "sample": {
    "user": {
      "name": "Haoyi",
      "initials": "HY",
      "foot": "Rayrun connected · {balance}"
    },
    "nora": {
      "name": "Nora",
      "job": "weekly digest",
      "snippet": "Draft is in the library, waiting for you",
      "time": "20:07",
      "user": "Summarize last week's PRs and draft the weekly digest. Wait for me before publishing.",
      "day": "Today 20:07",
      "reply1": "The draft is ready. I kept it to five sections, and each item links back to its PR.\n\n- **Scope.** 14 merged PRs, 2 still open, 1 reverted.\n- **Draft.** `week-45-digest.md` in the workspace, 420 words.\n- **Next.** Publishing to `#weekly` needs your approval.",
      "reply2": "The draft is in the Library tab if you want to read it first. I'll wait for your answer.",
      "computerTitle": "On the computer · Feishu #weekly",
      "computerSub": "Pasted the digest, waiting for your approval",
      "approvalTitle": "Publish “Week 45 digest” to Feishu #weekly",
      "approvalMeta": "Requested 20:07",
      "r1": "Draft the weekly digest",
      "r1meta": "09:13 · 3 artifacts · today ¥3.10",
      "r2": "Publish to #weekly",
      "r2meta": "Needs your approval · waits for you",
      "r3": "Docs refresh",
      "r3meta": "08:40 · 3 pages · today ¥0.60",
      "f1": "week-45-digest.md",
      "f1badge": "420 words",
      "f1meta": "Created by Nora · 09:13",
      "f2": "channel-preview.png",
      "f2badge": "Image",
      "f2meta": "Sent in this chat · 09:12",
      "f3": "week-44-digest.md",
      "f3badge": "Done",
      "f3meta": "Created by Nora · Monday",
      "f4": "Feishu channel",
      "f4badge": "Link",
      "f4meta": "Last week"
    },
    "eli": {
      "name": "Eli",
      "job": "channel publish",
      "snippet": "Needs approval: publish the digest",
      "time": "09:13",
      "day": "Today 09:13",
      "reply": "Publishing would send the digest to the channel. I'm stopped here until you approve.",
      "approvalTitle": "Publish “Week 45 digest” to Feishu #weekly",
      "approvalMeta": "Requested 09:13",
      "expiredDay": "Yesterday 18:00",
      "expiredTitle": "Publish “Week 44 digest” to Feishu #weekly",
      "expiredMeta": "Requested yesterday 18:00"
    },
    "june": {
      "name": "June",
      "job": "docs",
      "snippet": "Docs refresh finished — 3 pages",
      "time": "08:40",
      "day": "Today 08:40",
      "reply": "Docs refresh is finished, 3 pages. Nothing needs your approval.",
      "r1": "Docs refresh",
      "r1meta": "08:40 · 3 pages · today ¥0.60"
    },
    "routine": {
      "weekly": "Weekly digest",
      "weeklyWhen": "Friday · 09:00",
      "inbox": "Inbox sweep",
      "inboxWhen": "Weekdays · 08:00",
      "standup": "Standup notes",
      "standupWhen": "Weekdays · 18:00"
    },
    "computerName": "dsh-workspace"
  },
  "error": {
    "hostDown": "The bot host is not responding.",
    "botCreate": "Could not save the bot: {message}",
    "botLimit": "The teammate roster is full (8 workers). Delete a bot before creating another.",
    "botExists": "A bot with that name already exists. Open it from the list.",
    "primaryProtected": "The primary bot cannot be deleted.",
    "workspace": "Could not change the workspace: {message}"
  },
  "primary": {
    "badge": "Primary",
    "defaultName": "Superagent",
    "defaultLabel": "Coordinates your bots",
    "setupHint": "This is your account's primary bot. It is pinned first and cannot be deleted.",
    "introTitle": "This is your primary bot.",
    "introBody": "It can answer directly or hand a task to one of your teammates. Your other bots are teammates; edit this one in Setup.",
    "introDismiss": "Got it",
    "introDismissFailed": "Could not save. Try again.",
    "setupTitle": "Finish setup to run bots",
    "setupConnect": "Connect Rayrun so bots can run on your cloud computer.",
    "setupComputer": "Create or adopt a cloud computer in Setup.",
    "setupAction": "Open setup",
    "rosterFullTitle": "Delegation is off",
    "rosterFullBody": "This profile has more than 8 teammates. The primary answers directly; delete teammates to restore delegation."
  },
  "workspace": {
    "none": "No workspace",
    "bind": "Bind",
    "unbind": "Unbind",
    "choose": "Workspace",
    "stale": "The bound workspace is missing or no longer matches. New local turns will fail until you rebind or unbind.",
    "unavailable": "Workspace binding is unavailable on this host.",
    "noOptions": "No DSH workspaces are registered yet.",
    "cloudHint": "Cloud turns use the computer's workspace; the local project is not uploaded in this version.",
    "busy": "The bot is busy. Wait for the current turn before changing its workspace."
  },
  "user": {
    "you": "You",
    "youInitials": "Y"
  }
}
    const ZH = {
  "meta": {
    "title": "Rayrun Bot",
    "description": "DeepSeek Harness 插件：在侧边栏加入 Bots 入口和 v0.1 三栏界面（会话列表、带审批卡的对话、详情面板、初始化与设置）。需要 Rayrun 账号和自己的 DeepSeek key；真实 bot 和会话运行在你的 Rayrun 云电脑上；示例数据只在显式 ?preview=1 演示中出现。"
  },
  "panel": {
    "label": "Bots",
    "showList": "显示 Bot 列表",
    "showDetail": "显示 {name} 的详情"
  },
  "brand": "Rayrun Bot",
  "preview": {
    "badge": "预览",
    "demoBadge": "演示",
    "sample": "示例",
    "demoBanner": "演示数据，内容不是真的。",
    "demoSnippet": "示例对话"
  },
  "chat": {
    "working": "正在处理",
    "workingWith": "正在和 {name} 一起处理",
    "phaseThinking": "正在思考",
    "phaseTool": "正在使用 {tool}",
    "phaseProblem": "发现问题，正在调整",
    "phaseSolving": "正在解决问题",
    "phaseWriting": "正在整理回答",
    "fromSuperagent": "Superagent",
    "delegationFromTo": "来自 {from}，发给 {to}",
    "simulatedReply": "完成。这是预览里的模拟回复；下面的审批也只在本页。",
    "simulatedSnippet": "待审批：模拟结果",
    "simulatedApprovalTitle": "把模拟结果发到团队频道",
    "simulatedApprovalMeta": "刚刚请求",
    "simulatedTarget": "团队频道",
    "sending": "正在发送…",
    "sendFailed": "发送失败，请重试。",
    "runtimeUnavailable": "云端 runtime 不可用。请安装 dsh-rayrun-computer 并重启 DSH。",
    "connectRayrun": "请先在设置里连接 Rayrun。",
    "machineBusy": "云电脑正忙，请稍后再试。",
    "balanceLow": "Rayrun 余额偏低，请先充值。",
    "queueFull": "排队消息太多，请等回复后再发送。",
    "messageInvalid": "这条消息无法发送：为空、过长或格式无效。",
    "attachmentTooLarge": "附件过大（单文件最多 10 MiB，总计最多 25 MiB）。",
    "attachmentsUnsupported": "当前 runtime 不支持附件；请更新 dsh-rayrun-computer 或移除文件。",
    "historyFailed": "无法加载这段对话。刷新页面后重试。",
    "turnTimeout": "页面已停止等待，但云端回合可能仍在运行。刷新页面查看结果。",
    "turnInterrupted": "上一回合被中断了。请重新发送。",
    "archived": "这个 Bot 已归档。恢复后才能继续。",
    "errorDetails": "详情",
    "retry": "重试",
    "errorTitle": "回合失败",
    "machineStopped": "云电脑已停止或不可用。请在详情面板或云电脑插件里打开它，再重新发送。",
    "imageUnsupported": "这台云电脑的镜像读不到，或者不会启动 DSH worker，因此没有创建任务。请使用 deepseek-harness@1 之类的镜像。",
    "imageOutdated": "这台云电脑的镜像太旧，无法运行云端 bot host。请在设置 → Bot 更新电脑后重试。",
    "workerNoReply": "云端 worker 结束了，但没有写 reply.md。请检查 worker session 的 provider 错误；缺少 DeepSeek 凭据（MISSING_CREDENTIAL）会导致无法回复。请添加模型凭据，或用带凭据的电脑重建。",
    "workspaceStale": "绑定的工作区不存在或已变化。请在详情中重新绑定或解绑。",
    "workspaceTooLarge": "绑定的工作区太大，无法复制。",
    "workspaceInvalid": "工作区绑定无效。",
    "workspaceUnavailable": "当前 host 不支持工作区绑定。",
    "workspaceSync": "工作区副本同步失败。"
  },
  "list": {
    "search": "搜索",
    "searchPlaceholder": "搜索 Bot",
    "newBot": "新建 Bot",
    "loading": "正在加载 Bot…",
    "rosterFailed": "无法加载 Bot 列表。",
    "rosterFailedHint": "检查 Bots host 后重试。",
    "retry": "重试",
    "settings": "设置",
    "empty": "没有匹配的 Bot",
    "pinned": "已置顶",
    "showArchived": "显示已归档（{n}）",
    "hideArchived": "隐藏已归档",
    "backToHarness": "回到 DeepSeek Harness"
  },
  "context": {
    "menu": "Bot 操作",
    "pin": "置顶",
    "unpin": "取消置顶",
    "markUnread": "标为未读",
    "markRead": "标为已读",
    "rename": "重命名 Bot",
    "copyId": "复制对话 ID",
    "copied": "已复制对话 ID。",
    "copyFailed": "无法复制对话 ID。",
    "hide": "从侧边栏隐藏",
    "delete": "删除",
    "pinned": "已置顶 {name}。",
    "unpinned": "已取消置顶 {name}。",
    "markedUnread": "已标为未读。",
    "markedRead": "已标为已读。",
    "actionFailed": "无法更新 Bot：{message}"
  },
  "attention": {
    "needs": "待你处理",
    "unread": "未读",
    "working": "工作中"
  },
  "approval": {
    "title": "需要审批",
    "allowOnce": "仅批准这一次",
    "deny": "拒绝",
    "waits": "等你处理",
    "newPending": "有 {count} 项审批需要你处理。",
    "expires": "{n} 分钟后过期",
    "expired": "已过期——Bot 没有执行",
    "irreversible": "此操作无法撤销。",
    "outside": "这会把数据发到你的电脑之外。",
    "originChat": "来自本对话",
    "originBackground": "来自定时任务",
    "viaSource": "来自 {name}",
    "riskOutside": "离开你的电脑",
    "riskIrreversible": "无法撤销",
    "warning": "这会把数据发到你的电脑之外，且无法撤销。",
    "allowedLocal": "只记在这一页：已批准一次。没有发送到任何地方。",
    "deniedLocal": "只记在这一页：已拒绝。没有发送到任何地方。",
    "snippetAllowed": "已批准一次 · 未发送",
    "snippetDenied": "已拒绝 · 未发送",
    "realStart": "启动云电脑“{machine}”",
    "realStop": "停止云电脑“{machine}”",
    "realPause": "暂停云电脑“{machine}”",
    "realResume": "恢复云电脑“{machine}”",
    "realUnknown": "在“{machine}”上执行已批准动作",
    "realMeta": "请求于 {time}",
    "allowedReal": "已批准，并已在本机执行。",
    "deniedReal": "已拒绝，没有执行任何动作。",
    "executionPending": "已批准，等待本机执行。",
    "executionFailed": "已批准，但本机执行失败。不会继续执行。",
    "executionRefused": "已批准，但本地不支持该动作。没有执行任何动作。",
    "riskCost": "消耗机时",
    "allowedSide": "已批准",
    "deniedSide": "已拒绝",
    "waitingSide": "等待执行",
    "failedSide": "执行失败",
    "continue": "让 bot 继续",
    "continuePrompt": "根据上面的审批结果继续。不要重复已批准的动作；下一个受控动作前先询问。",
    "riskStart": "启动你的电脑；运行期间消耗机时。",
    "riskResume": "恢复你的电脑；运行期间消耗机时。",
    "riskStop": "停止你的电脑；正在运行的工作会停止。",
    "riskPause": "暂停你的电脑；正在运行的工作会暂停。",
    "riskUnknown": "批准在你的电脑上执行一个受控动作。",
    "parseError": "bot 的审批请求无法解析，未执行任何动作。",
    "expiredRunning": "这个后台请求已过期，但云电脑可能仍在运行。",
    "stopComputer": "停止电脑",
    "stopConfirm": "停止云电脑？正在运行的工作会停止。",
    "stopConfirmAction": "停止",
    "cancel": "取消"
  },
  "draft": {
    "send": "发送",
    "discard": "丢弃"
  },
  "details": {
    "activity": "动态",
    "library": "资料库",
    "memory": "记忆",
    "recent": "最近",
    "recentEmpty": "还没有动态。",
    "recentEmptyHint": "Bot 开始工作后，回复和收据会出现在这里。",
    "upcoming": "即将进行",
    "computer": "电脑",
    "usage": "用量",
    "jobComputer": "{job} · {computer}",
    "workspace": "工作区",
    "instructions": "指令",
    "noInstructions": "没有额外指令。",
    "createdBy": "由 {name} 创建",
    "edit": "编辑资料",
    "save": "保存",
    "cancel": "取消",
    "editRequired": "名字和职责不能为空。",
    "editFailed": "保存失败：{message}",
    "edited": "已更新 {name}。",
    "avatar": "头像",
    "avatarLetter": "字母",
    "avatarColor": "颜色",
    "avatarHint": "字母头像 · 为这个 Bot 选择颜色。",
    "avatarInvalid": "请选择一个字母。",
    "delete": "删除 Bot",
    "deleteConfirm": "删除 {name}？这会同时删除它的本地 session 和 transcript。",
    "deleted": "已删除 {name}。",
    "deleteFailed": "无法删除 {name}：{message}",
    "archive": "归档",
    "archiveConfirm": "归档 {name}？它会从列表中隐藏并停止接收消息，历史记录保留。",
    "archived": "已归档",
    "archivedNote": "这个 Bot 已归档。恢复后才能发消息或委派任务。",
    "archivedFlash": "已归档 {name}。",
    "archiveFailed": "无法归档 {name}：{message}",
    "restore": "恢复",
    "restored": "已恢复 {name}。",
    "restoreFailed": "无法恢复 {name}：{message}",
    "deletePermanently": "彻底删除",
    "deletePermanentlyConfirm": "彻底删除 {name}？这会同时删除它的本地 session 和 transcript。",
    "hostAuthoritative": "已保存到 bot host；列表显示 host 的版本。"
  },
  "receipt": {
    "ready": "已就绪",
    "waiting": "等待中",
    "done": "已完成",
    "failed": "失败"
  },
  "library": {
    "today": "今天",
    "week": "本周",
    "older": "更早",
    "files": "文件",
    "loading": "正在加载资料库…",
    "loadFailed": "无法加载资料库：{message}",
    "previewFailed": "无法加载文件：{message}",
    "empty": "还没有产物。",
    "emptyHint": "Bot 保存到资料库目录的文件会显示在这里。"
  },
  "files": {
    "refresh": "刷新",
    "retry": "重试",
    "previewLoading": "正在加载文件…",
    "previewUnavailable": "此文件类型不支持预览，请下载后打开。",
    "download": "下载",
    "close": "关闭"
  },
  "memory": {
    "files": "笔记",
    "loading": "正在加载记忆…",
    "loadFailed": "无法加载记忆：{message}",
    "previewFailed": "无法读取这条笔记：{message}",
    "empty": "还没有笔记。",
    "emptyHint": "Bot 保存在 memory 目录里的笔记会显示在这里。",
    "status": "状态",
    "active": "生效中",
    "inactive": "已过期或被替代",
    "type": "类型",
    "source": "来源",
    "confidence": "置信度",
    "createdAt": "创建时间",
    "updatedAt": "更新时间",
    "validUntil": "有效期至",
    "expiredAt": "已过期",
    "supersedes": "替代",
    "supersededBy": "被替代于",
    "tags": "标签",
    "expire": "标记为遗忘",
    "expireConfirm": "将“{name}”标记为遗忘？笔记会留在磁盘上，但不再作为生效记忆。",
    "expiredDone": "已标记为遗忘。",
    "supersede": "替代 {name}",
    "supersedeConfirm": "将“{name}”标记为已被“{replacement}”替代？旧笔记会留在磁盘上。",
    "supersededDone": "已标记为被替代。",
    "actionFailed": "记忆操作失败：{message}",
    "rememberTitle": "让 Bot 记住",
    "rememberHint": "向 Bot 发送一条消息，由它把笔记写入记忆。会占用一次模型回合，并显示在对话中。",
    "rememberPlaceholder": "希望 Bot 跨会话记住的内容…",
    "remember": "记住这个",
    "rememberBusy": "正在发送…",
    "rememberDone": "已发送给 Bot；回合结束后点击刷新查看笔记。",
    "rememberFailed": "无法让 Bot 记住：{message}",
    "export": "导出",
    "exporting": "正在导出…",
    "exportedDone": "已下载记忆导出。",
    "secretWarning": "这条笔记可能包含敏感内容（{kinds}）。召回时会脱敏，下载或分享前请谨慎处理。",
    "delete": "彻底删除",
    "deleteConfirm": "彻底删除“{name}”？这会移除内容且无法恢复，只保留删除记录。",
    "deleting": "正在删除…",
    "deletedDone": "记忆文件已彻底删除。",
    "autoRetain": "自动记忆",
    "autoRetainHint": "每轮对话或例行任务结束后，Bot 会用一个额外模型回合回顾该轮并更新记忆笔记与页面；更新可能覆盖你对页面的手动修改。",
    "autoRetainUnsupported": "自动记忆需要 cloudHost 运行时（依赖 dsh-rayrun-computer 1.2.2+ 且启用 cloudHost）。",
    "autoRetainFailed": "无法修改自动记忆：{message}",
    "refreshPages": "更新页面",
    "refreshPagesConfirm": "让 Bot 根据当前笔记更新记忆页面？这会发送一条可见的模型回合，并可能覆盖你对现有页面的手动修改。",
    "refreshPagesDone": "已请求更新页面；回合结束后刷新页面列表查看。",
    "refreshPagesFailed": "无法请求更新页面：{message}",
    "pages": {
      "files": "页面",
      "loading": "正在加载页面…",
      "loadFailed": "无法加载页面：{message}",
      "previewFailed": "无法读取这个页面：{message}",
      "empty": "还没有页面。",
      "emptyHint": "Bot 保存在 memory pages 目录里的页面会显示在这里。"
    }
  },
  "routine": {
    "empty": "还没有日程。",
    "emptyHint": "日程按计划运行；在电脑之外执行动作前会停下来等审批。",
    "paused": "所有日程都已暂停。",
    "origin": "定时任务",
    "every": "每 {minutes} 分钟",
    "everyHours": "每 {hours} 小时",
    "everyDays": "每 {days} 天",
    "add": "例行任务",
    "titleLabel": "日程名称",
    "promptLabel": "Bot 要做什么？",
    "minutesLabel": "间隔（分钟）",
    "costHint": "到期运行可能会唤醒已停止的电脑，并产生机时费用。",
    "create": "创建日程",
    "cancel": "取消",
    "remove": "删除",
    "createFailed": "创建日程失败：{message}",
    "updateFailed": "更新日程失败：{message}",
    "removeFailed": "删除日程失败：{message}",
    "on": "开",
    "off": "关"
  },
  "computer": {
    "live": "在线",
    "reconnecting": "正在重连…",
    "unreachable": "连不上电脑。",
    "sleeping": "休眠",
    "paused": "已暂停",
    "open": "打开",
    "view": "查看",
    "onComputer": "电脑上 · {where}",
    "desktopLater": "桌面在云电脑插件里。这一页还打不开它。",
    "noMachine": "还没有云电脑。在云电脑插件里创建一台。",
    "noMachineShort": "还没有电脑",
    "stop": "停止",
    "stopConfirm": "停止云电脑？正在运行的工作会暂停。",
    "stopConfirmAction": "停止电脑",
    "cancel": "取消",
    "stopping": "正在停止…",
    "stopped": "云电脑已停止。",
    "stopTimeout": "云电脑仍在停止中。",
    "stopFailed": "停止云电脑失败：{message}",
    "connectFirst": "先连接 Rayrun（设置 → 首次设置）。",
    "popupBlocked": "弹窗被拦截了。用下面的链接打开桌面。",
    "starting": "正在启动云电脑…",
    "startTimeout": "云电脑没有在预期时间内启动。",
    "noDesktop": "这台云电脑没有远程桌面。",
    "openFailed": "打开云电脑失败：{message}",
    "opened": "云电脑已在新标签打开。",
    "openDesktop": "打开桌面",
    "passwordTitle": "桌面密码",
    "passwordBody": "在桌面页面输入这个密码。",
    "passwordEmpty": "没有读到桌面密码。",
    "copy": "复制",
    "copied": "已复制",
    "copyFailed": "复制失败，请手动选中密码。",
    "close": "关闭",
    "hostManaged": "由 host 管理",
    "burnLine": "正在运行 · {rate}/小时 · 累计 {hours} 机时",
    "image": "镜像 · {image}",
    "imageUnread": "读不到这台云电脑的镜像。在能核对镜像之前，detached 回合不会启动。"
  },
  "notice": {
    "recovering": "Bot host 正在重启，这个会话会自动恢复。",
    "reconnecting": "电脑正在重连… 5 秒后重试",
    "sleeping": "电脑正在休眠。打开云电脑插件即可唤醒。",
    "paused": "电脑已暂停。打开云电脑插件即可恢复。",
    "preview": "这是页内预览。内容不会保存，审批也不会发给 worker。",
    "cloud": "Rayrun Bot 是 DeepSeek Harness 的插件。Bot 运行在你自己的 Rayrun 云电脑上，用你的 DeepSeek key；审批决定留在本地 host。",
    "teammateCreated": "已创建 teammate {name}（{label}）。下一条消息起可用。",
    "teammateCreateFailed": "无法创建请求的 teammate：{message}",
    "teammateCreateUnavailable": "云 host 请求创建 teammate，但本地无法创建。",
    "teammateUpdated": "已更新 teammate {name}（{label}）。",
    "teammateUpdateFailed": "无法更新 teammate：{message}",
    "teammateUpdateUnavailable": "云 host 请求更新 teammate，但本地无法更新。",
    "delegationMirrorBusy": "给 {name} 的任务已完成，但它的聊天正忙；任务和回复没有镜像过去。",
    "delegationMirrorFailed": "给 {name} 的任务已完成，但聊天镜像保存失败：{message}",
    "memoryRetained": "记忆已更新：{files}",
    "memoryRetainedNone": "已检查记忆，没有变更。",
    "memoryRetainedRedacted": "已脱敏敏感内容的文件：{files}",
    "memoryRetainedRedactionFailed": "无法脱敏敏感内容的文件：{files}",
    "memoryRetainedSupersedeFailed": "无法完成替代标记的笔记：{files}",
    "memoryRetainedMore": "另有 {count} 项未显示",
    "memoryRetainFailed": "自动记忆失败：{message}"
  },
  "composer": {
    "placeholder": "给 {name} 发消息…",
    "send": "发送",
    "attach": "添加附件",
    "attachments": "附件",
    "removeAttachment": "移除 {name}",
    "uploading": "正在上传附件…",
    "uploadFailed": "附件上传失败，请重试。",
    "fileTooLarge": "{name} 超过 10 MiB。",
    "totalTooLarge": "附件总计不能超过 25 MiB。",
    "tooManyFiles": "最多添加 5 个附件。",
    "emptyFile": "{name} 是空文件。"
  },
  "usage": {
    "balanceLine": "余额 {balance} · {hours} 机时",
    "weekLine": "本周 {spend}",
    "liveLine": "来自你的 Rayrun 账号",
    "botLine": "此 Bot：最近一轮 {last} tokens · 累计 {total}",
    "botTotal": "此 Bot：累计 {total} tokens",
    "sampleBalance": "¥41.20",
    "sampleHours": "38.4",
    "sampleSpend": "¥6.80"
  },
  "cost": {
    "low": "余额偏低——去 Rayrun 控制台充值。停机会保留磁盘，销毁不会。",
    "lowShort": "余额偏低"
  },
  "empty": {
    "heading": "还没有 Bot",
    "body": "用加号新建一个。在 Bot host 出现之前，它只留在这一页。",
    "bodyReal": "用加号新建一个，或完成首次设置。",
    "thread": "还没有消息。你输入的内容只留在这一页。",
    "threadReal": "还没有消息。发一句话开始云端回合。",
    "snippet": "还没有消息"
  },
  "newBot": {
    "title": "新建 Bot",
    "sub": "给它一个名字和一项职责，指令之后可以再改。",
    "monogramHint": "字母头像 · 颜色由名字自动分配",
    "name": "名字",
    "job": "职责（一行）",
    "instructions": "指令（可选）",
    "placeholder": "你是 {name}，用户团队里的一名同事。你的职责： …",
    "defaultName": "Weekly Watch",
    "defaultJob": "Summarises weekly PRs and drafts the digest",
    "cancel": "取消",
    "create": "创建 Bot",
    "createTeammate": "创建队友",
    "teammateHint": "不用离开对话就能添加一个分工明确的队友。",
    "createdRecovered": "已创建 {name}；host 上已经有这个 Bot。",
    "templateTitle": "从模板开始",
    "template": {
      "assistant": {
        "name": "私人助理",
        "job": "处理杂事并记录要点",
        "instructions": "你是一名简洁的私人助理。记录待办，在云电脑里完成能做的事，任何对外动作先征求同意。回复时说明改了什么、还需要什么决定。"
      },
      "weekly": {
        "name": "周报汇总",
        "job": "总结本周并起草更新",
        "instructions": "你负责周报。整理本周工作和未完成项，起草一段带事实和链接的简短更新。未经用户批准不要发布或发送。"
      },
      "research": {
        "name": "调研员",
        "job": "调研并汇报",
        "instructions": "你是一名调研员。一次调查一个问题，记录来源和事实，汇报已知、不确定和下一步要核实的内容。未经批准不要发布或花钱。"
      }
    }
  },
  "persona": {
    "template": "你是 {name}，用户团队里的一名同事。\n你的职责：{job}。\n用简短、事实性的更新汇报：做了什么、没做什么、下一步需要什么。任何离开这台电脑的动作（发消息、发布、花钱、动另一台机器）先征求同意。不要声称未经验证的结果。不清楚时只问一个关键问题，不要猜。"
  },
  "setup": {
    "title": "设置 Rayrun Bot",
    "sub": "四步。每一步都会显示还缺什么、去哪里补。",
    "back": "返回",
    "skip": "暂时跳过",
    "continue": "继续",
    "steps": {
      "dependency": "依赖",
      "rayrun": "Rayrun",
      "key": "云电脑",
      "bot": "第一个 Bot"
    },
    "dependencyTitle": "检查云电脑插件",
    "dependencyBody": "云电脑由单独的 dsh-rayrun-computer 插件提供。Host 会检查它是否已安装；修好并重启 DSH 后再连接 Rayrun。",
    "dependencyStatus": "未检查",
    "dependencyOk": "已安装 · v{version}",
    "dependencyMissing": "缺失 — 安装 dsh-rayrun-computer 后重启 DSH。",
    "dependencyIncompatible": "不受支持 · {version}（需要 {required}）。",
    "rayrunTitle": "连接 Rayrun",
    "rayrunBody": "云电脑由 Rayrun 提供。用 Rayrun 用户名密码或微信登录；云电脑插件会自动创建 token 并存入 DSH 凭证库。也可以粘贴 API token。",
    "notConnected": "未连接",
    "loginTabAccount": "账号登录",
    "loginUsername": "Rayrun 用户名或邮箱",
    "loginPassword": "密码",
    "loginAction": "登录",
    "loginBusy": "登录中…",
    "loginRequired": "请输入 Rayrun 用户名和密码。",
    "loginFailed": "登录失败：{message}",
    "invalidCredentials": "用户名或密码不正确。",
    "loginHint": "登录后 Rayrun 会自动创建 API token；云电脑插件把它存进 DSH 凭证库，密码不会被保存。",
    "loginOk": "登录成功。",
    "wechatAction": "微信扫一扫登录",
    "wechatWaiting": "等待微信扫码…",
    "wechatAuthorizing": "微信已确认，正在完成登录…",
    "wechatCancel": "取消",
    "wechatUnavailable": "当前 Rayrun 部署未启用微信登录。",
    "wechatBrowser": "已在浏览器打开 Rayrun 登录页。完成微信登录后，如果 token 没有自动存入，请回到这里粘贴 API Token。",
    "wechatFailed": "微信登录失败：{message}",
    "wechatOk": "微信登录成功。",
    "tokenPlaceholder": "粘贴 Rayrun API token",
    "useToken": "使用 API Token",
    "tokenHint": "从 Rayrun 控制台粘贴 API token；云电脑插件会把它存进 DSH 凭证库。",
    "tokenRequired": "请先粘贴 Rayrun API token。",
    "connecting": "连接中…",
    "connected": "已连接 · 余额 {balance} · {machines} 台云电脑",
    "connectedShort": "已连接",
    "connectFailed": "连接失败：{message}",
    "tokenRejected": "Rayrun 拒绝了这个 API token。检查后重试。",
    "connect": "连接",
    "computerTitle": "云电脑",
    "computerBody": "Bots 会在你的 Rayrun 账号上创建一台名为 rayrun-bot 的独立云电脑。运行期间会计费。DeepSeek key 会成为它的模型凭据，不会进入工作区。",
    "computerExisting": "使用独立云电脑 · {name}",
    "computerExistingHint": "这台机器专供 Bots 使用；设置和模型凭据由云电脑插件管理。",
    "computerNeedsRayrun": "先在上一页连接 Rayrun，才能创建云电脑。",
    "computerChecking": "正在检查你的 Rayrun 云电脑…",
    "computerLoadFailed": "读取 Rayrun 云电脑失败：{message}",
    "computerReadFailed": "无法读取云电脑状态。检查云电脑插件连接后重试。",
    "computerName": "云电脑名称",
    "computerKeyPlaceholder": "粘贴 DeepSeek API key（可选）",
    "computerKeyHint": "新电脑需要 DeepSeek 凭据才能运行云端 DSH 回合。只有当这台电脑或你的 Rayrun 默认配置已提供凭据时才留空。",
    "computerCreate": "创建云电脑",
    "computerCreating": "创建中…约 15 秒",
    "computerCreated": "已创建 · {name}",
    "computerCreateFailed": "创建云电脑失败：{message}",
    "computerCost": "会在你的 Rayrun 账号上创建一台计费机器。Bots 永不销毁它。",
    "computerConfirm": "创建云电脑“{name}”？创建后会立即在你的 Rayrun 账号上开始按机时计费。Bots 不会自动销毁它。",
    "computerConfirmAction": "创建并开始计费",
    "computerConfirmCancel": "取消",
    "botTitle": "第一个 Bot",
    "botBody": "给它一个名字和一项职责。它会保存到本地名册，并在你的云电脑上运行。",
    "open": "首次设置",
    "imageUnsupported": "这个镜像的 oneshot 是 shell 命令，不会启动 DSH worker。请使用 deepseek-harness@1 或其他会启动 DSH headless 的镜像。"
  },
  "settings": {
    "title": "设置",
    "sub": "账号、用量，以及这个插件自己的少量设置。",
    "account": "账号",
    "usage": "用量",
    "appearance": "外观",
    "rayrunAccount": "Rayrun 账号",
    "rayrunHint": "token 存在 DSH 凭证库 · 只在 Host 侧",
    "setup": "首次设置",
    "host": "Rayrun Bot host",
    "hostHint": "同源健康检查，不携带 Rayrun token 或 DeepSeek key。",
    "hostChecking": "检查中…",
    "hostLoaded": "已加载 · v{version} · Bot 层尚未就绪",
    "hostReady": "已就绪 · v{version}",
    "hostDepMissing": "缺少云电脑插件 — 安装 dsh-rayrun-computer 后重启 DSH。",
    "hostDepVersion": "云电脑插件 {version} 不受支持（需要 {required}）。",
    "retry": "重试",
    "plugin": "云电脑插件",
    "pluginHint": "dsh-rayrun-computer v{version}",
    "pluginOk": "正常",
    "pluginMissing": "缺失",
    "pluginIncompatible": "不兼容",
    "pluginUnknown": "未知",
    "uninstall": "卸载 Rayrun Bot",
    "uninstallHint": "停止这个 App 的 bots 使用的云电脑（只停机，绝不销毁），删除 App 和快捷方式，并保留你的 bots 和会话。",
    "uninstallAction": "卸载…",
    "usageHint": "来自你的 Rayrun 账号。同源 RPC；页面不持有 token。",
    "usageLine": "余额 {balance} · {hours} 机时 · {machines} 台云电脑",
    "usageConnect": "连接 Rayrun 后显示用量。",
    "usageFailed": "读取用量失败：{message}",
    "usageFailedShort": "无法读取用量。检查云电脑插件后重试。",
    "lowBalance": "低余额提醒",
    "lowBalanceHint": "余额低于该值时显示提示。仅本次会话。",
    "language": "语言",
    "languageHint": "以简体中文为主，可切换 English。",
    "notifications": "桌面通知",
    "notificationsHint": "页面隐藏时，Bot 完成一轮任务或需要审批会发送桌面通知。仅本次会话。",
    "notificationsEnable": "启用",
    "notificationsOn": "已启用",
    "notificationsDenied": "已被浏览器阻止",
    "notificationsUnsupported": "当前环境不支持",
    "langEn": "English",
    "langZh": "简体中文",
    "updates": "更新",
    "updatesHint": "从 npm registry 检查更新的 dsh-rayrun-bots 构建。不会下载或安装，也不会发送 token。",
    "checkUpdates": "检查更新",
    "checkingUpdates": "正在检查 npm…",
    "updateAvailable": "有新版本 {latest}（当前 {current}）。",
    "upToDate": "已是最新的 {channel} 构建（v{current}）。",
    "updateCheckFailed": "无法检查 npm：{message}",
    "updateCommandHint": "在终端执行下面的命令，然后重启 DSH；云电脑插件保持已安装：",
    "copyUpdateCommand": "复制命令",
    "updateCopied": "命令已复制",
    "updateCopyFailed": "复制失败，请手动选中命令。",
    "updateRestart": "这里只做提示；页面不会自动下载或安装。",
    "computer": "Bot 的电脑",
    "computerHint": "更新你的 Bot 共用的电脑。你的文件和登录信息会保留，但已安装的应用和软件包会被移除；更新成功后，旧电脑及其 workspace 会被销毁。所有 Bot 会一起更新。",
    "computerCurrent": "当前 · {name} · {image}",
    "computerUpdate": "更新",
    "computerUpdateHint": "创建一台新电脑并复制保留的路径。更新成功后，旧电脑及其 workspace 会被销毁（不可恢复）。",
    "computerTarget": "新镜像：{image}。会自动沿用这台电脑已绑定的 DeepSeek 凭据，或使用账号里的模型凭据。",
    "computerNoMachine": "没有找到云电脑。",
    "computerNotConnected": "连接 Rayrun 后才能管理 Bot 的电脑。",
    "computerBillable": "这会在你的 Rayrun 账号上创建一台计费电脑。更新成功后旧电脑会被销毁，无法恢复。",
    "computerConfirm": "更新电脑（计费）",
    "computerCancel": "取消",
    "computerUpdating": "正在更新… 正在创建新电脑并复制数据。请不要关闭页面。",
    "computerUpdated": "电脑已更新到 {image}。旧电脑 {name} 已销毁。",
    "computerUpdateFailed": "更新电脑失败：{message}",
    "computerUpdatedKept": "电脑已更新到 {image}。旧电脑 {name} 未能销毁，已停止；请手动清理。"
  },
  "sample": {
    "user": {
      "name": "Haoyi",
      "initials": "HY",
      "foot": "Rayrun 已连接 · {balance}"
    },
    "nora": {
      "name": "Nora",
      "job": "每周摘要",
      "snippet": "草稿在资料库里，等你答复",
      "time": "20:07",
      "user": "总结上周的 PR，并起草每周摘要。发布前等我确认。",
      "day": "今天 20:07",
      "reply1": "草稿好了。我控制在五个小节，每一项都链回了对应 PR。\n\n- **范围。**14 个已合并 PR，2 个仍开着，1 个已回滚。\n- **草稿。**工作区里的 `week-45-digest.md`，420 字。\n- **下一步。**发布到 `#weekly` 需要你批准。",
      "reply2": "如果你想先看草稿，它在「资料库」标签里。我会等你答复。",
      "computerTitle": "电脑上 · Feishu #weekly",
      "computerSub": "已粘贴摘要，等待你的审批",
      "approvalTitle": "发布《Week 45 摘要》到 Feishu #weekly",
      "approvalMeta": "请求于 20:07",
      "r1": "起草每周摘要",
      "r1meta": "09:13 · 3 个产物 · 今日 ¥3.10",
      "r2": "发布到 #weekly",
      "r2meta": "需要你的审批 · 等你处理",
      "r3": "文档刷新",
      "r3meta": "08:40 · 3 页 · 今日 ¥0.60",
      "f1": "week-45-digest.md",
      "f1badge": "420 字",
      "f1meta": "由 Nora 创建 · 09:13",
      "f2": "channel-preview.png",
      "f2badge": "图片",
      "f2meta": "本对话中发送 · 09:12",
      "f3": "week-44-digest.md",
      "f3badge": "已完成",
      "f3meta": "由 Nora 创建 · 周一",
      "f4": "Feishu 频道",
      "f4badge": "链接",
      "f4meta": "上周"
    },
    "eli": {
      "name": "Eli",
      "job": "频道发布",
      "snippet": "待审批：发布摘要",
      "time": "09:13",
      "day": "今天 09:13",
      "reply": "发布会把摘要发到频道里，我停在这里等你批准。",
      "approvalTitle": "发布《Week 45 摘要》到 Feishu #weekly",
      "approvalMeta": "请求于 09:13",
      "expiredDay": "昨天 18:00",
      "expiredTitle": "发布《Week 44 摘要》到 Feishu #weekly",
      "expiredMeta": "请求于昨天 18:00"
    },
    "june": {
      "name": "June",
      "job": "文档",
      "snippet": "文档刷新完成 — 3 页",
      "time": "08:40",
      "day": "今天 08:40",
      "reply": "文档刷新完成，一共 3 页。没有需要你批准的动作。",
      "r1": "文档刷新",
      "r1meta": "08:40 · 3 页 · 今日 ¥0.60"
    },
    "routine": {
      "weekly": "每周摘要",
      "weeklyWhen": "周五 · 09:00",
      "inbox": "收件箱清扫",
      "inboxWhen": "工作日 · 08:00",
      "standup": "站会纪要",
      "standupWhen": "工作日 · 18:00"
    },
    "computerName": "dsh-workspace"
  },
  "error": {
    "hostDown": "Bot host 没有响应。",
    "botCreate": "无法保存 Bot：{message}",
    "botLimit": "teammate 名册已满（8 个 worker）。请先删除一个 Bot 再创建。",
    "botExists": "已有同名 Bot，请从列表打开它。",
    "primaryProtected": "主 Bot 不能删除。",
    "workspace": "无法修改工作区：{message}"
  },
  "primary": {
    "badge": "主 Bot",
    "defaultName": "Superagent",
    "defaultLabel": "协调你的 Bot",
    "setupHint": "这是你账户的主 Bot；它置顶显示且不能删除。",
    "introTitle": "这是你的主 Bot。",
    "introBody": "它可以直接回答，也可以把任务交给某个 teammate。其他 Bot 都是 teammate；可以在首次设置里修改它。",
    "introDismiss": "知道了",
    "introDismissFailed": "保存失败，请重试。",
    "setupTitle": "完成设置后才能运行 Bot",
    "setupConnect": "连接 Rayrun，Bot 才能在你的云电脑上运行。",
    "setupComputer": "在首次设置里创建或采用一台云电脑。",
    "setupAction": "打开设置",
    "rosterFullTitle": "委派已关闭",
    "rosterFullBody": "这个 profile 有超过 8 个 teammate。主 Bot 会直接回答；删除 teammate 后可恢复委派。"
  },
  "workspace": {
    "none": "不绑定工作区",
    "bind": "绑定",
    "unbind": "解绑",
    "choose": "工作区",
    "stale": "绑定的工作区不存在或已变化。重新绑定或解绑前，新的本地任务会失败。",
    "unavailable": "当前 host 不支持工作区绑定。",
    "noOptions": "还没有注册的 DSH 工作区。",
    "cloudHint": "云端任务使用云电脑自己的工作区；此版本不上传本地项目。",
    "busy": "Bot 正在运行，请等当前回合结束后再修改工作区。"
  },
  "user": {
    "you": "你",
    "youInitials": "你"
  }
}

    const PANEL_ID = 'rayrun-bots'
    const SAMPLE_COMPUTER = 'dsh-workspace'
    const DEFAULT_COMPUTER = 'rayrun-bot'
    const DETACHED_IMAGE = 'deepseek-harness@1'
    const CLOUD_HOST_IMAGE = 'dsh-bot@1'
    const SHELL_ONESHOT_IMAGES = new Set(['dsh-bot@1', 'dsh-bot-devcheck@1'])
    const SESSION_POLL_MS = 1000
    const SESSION_POLL_LIMIT_MS = 16 * 60 * 1000
    const APPROVAL_PARSE_ERROR = '[[rayrun-approval-parse-error]]'
    const pickMachine = (machines) => machines.find((item) => item.name === DEFAULT_COMPUTER)
      || machines.find((item) => item.status === 'Running' && item.remote_desktop && item.desktop_url)
      || machines.find((item) => item.status === 'Running')
      || machines.find((item) => item.remote_desktop && item.desktop_url)
      || machines[0]
    const machineStatus = (status) => status === 'Running' ? 'live'
      : status === 'Starting' || status === 'Stopping' ? 'reconnecting'
        : status === 'Paused' ? 'paused'
          : status === 'Stopped' ? 'sleeping'
            : 'unreachable'
    const MARK_PATHS = [
      'M2.97 12.92A2 2 0 0 0 2 14.63v3.24a2 2 0 0 0 .97 1.71l3 1.8a2 2 0 0 0 2.06 0L12 19v-5.5l-5-3-4.03 2.42Z',
      'm7 16.5-4.74-2.85',
      'm7 16.5 5-3',
      'M7 16.5v5.17',
      'M12 13.5V19l3.97 2.38a2 2 0 0 0 2.06 0l3-1.8a2 2 0 0 0 .97-1.71v-3.24a2 2 0 0 0-.97-1.71L17 10.5l-5 3Z',
      'm17 16.5-5-3',
      'm17 16.5 4.74-2.85',
      'M17 16.5v5.17',
      'M7.97 4.42A2 2 0 0 0 7 6.13v4.37l5 3 5-3V6.13a2 2 0 0 0-.97-1.71l-3-1.8a2 2 0 0 0-2.06 0l-3 1.8Z',
      'M12 8 7.26 5.15',
      'm12 8 4.74-2.85',
      'M12 13.5V8',
    ]
    const AVATAR_PALETTE = [
      ['#1d4ed8', '#e3eafc'],
      ['#1e40af', '#e7eefc'],
      ['#3730a3', '#ecebfe'],
      ['#0f766e', '#e7f4f2'],
      ['#9a3412', '#f8eee8'],
    ]
    const PINNED_AVATARS = new Set(['Nora', 'Eli', 'June', 'Weekly Watch', 'Haoyi'])
    const AVATAR_HUES = [0, 30, 60, 110, 160, 200, 250, 300]

    const CSS = `
.rb-frame, .rb-frame *, .rb-frame *::before, .rb-frame *::after { box-sizing: border-box; }
.rb-frame { position: fixed; inset: var(--dsh-frame-chrome-top, 0px) 0 0 0; z-index: 10; min-height: 0; display: flex; flex-direction: column; overflow: hidden; background: #fff; color: #0f172a; font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, "PingFang SC", "Microsoft YaHei", sans-serif; font-size: 14px; line-height: 1.55; -webkit-font-smoothing: antialiased; }
.rb-frame button, .rb-frame input, .rb-frame textarea, .rb-frame select { font: inherit; color: inherit; }
.rb-frame button.rb-icon { color: #5b6472; }
.rb-frame button.rb-send { color: #fff; }
.rb-frame button.rb-tab { color: #667085; }
.rb-frame button.rb-tab.rb-active { color: #0e2050; }
.rb-frame button.rb-textbtn { color: #667085; }
.rb-frame .rb-snav button { color: #667085; }
.rb-frame .rb-snav button.rb-active { color: #0e2050; }
.rb-frame button { cursor: pointer; }
.rb-frame :focus { outline: none; }
.rb-frame :focus-visible { outline: 2px solid #1d4ed8; outline-offset: 2px; }
.rb-frame ::-webkit-scrollbar { width: 9px; }
.rb-frame ::-webkit-scrollbar-thumb { background: #d5dbe6; border-radius: 5px; }
.rb-app { flex: 1; min-height: 0; display: grid; overflow: hidden; }
.rb-desktop-toast { position: fixed; right: 20px; bottom: 20px; z-index: 30; width: min(360px, calc(100vw - 40px)); background: #fff; border: 1px solid #e2e8f0; border-radius: 12px; box-shadow: 0 12px 32px rgba(15, 23, 42, 0.16); padding: 14px 16px; }
.rb-desktop-toast h3 { margin: 0 0 4px; font-size: 13px; font-weight: 650; color: #0e2050; }
.rb-desktop-toast p { margin: 0 0 8px; font-size: 12px; color: #64748b; }
.rb-desktop-toast code { display: block; padding: 8px 10px; border: 1px solid #e2e8f0; border-radius: 8px; background: #f8fafc; font-size: 13px; word-break: break-all; }
.rb-desktop-toast .rb-line { display: flex; gap: 8px; margin-top: 10px; }
.rb-sr { position: absolute; width: 1px; height: 1px; padding: 0; margin: -1px; overflow: hidden; clip: rect(0, 0, 0, 0); white-space: nowrap; border: 0; }
.rb-list { background: #f7f8fa; border-right: 1px solid #eef1f6; display: flex; flex-direction: column; min-height: 0; min-width: 0; }
.rb-list-top { display: flex; align-items: center; justify-content: space-between; padding: 14px 16px 8px; gap: 8px; }
.rb-brand { display: flex; align-items: center; gap: 8px; color: #0e2050; font-weight: 650; font-size: 13px; min-width: 0; }
.rb-preview-pill { padding: 1px 7px; border: 1px solid #d8e3f5; border-radius: 999px; background: #eef4ff; color: #1d4ed8; font-size: 10.5px; font-weight: 600; line-height: 1.7; letter-spacing: .02em; }
.rb-demo-banner { margin: 0 10px 8px; padding: 7px 10px; border: 1px solid #f1d9b5; border-radius: 8px; background: #fff8ec; color: #92400e; font-size: 11.5px; line-height: 1.45; }
.rb-sample-chip { padding: 0 5px; border: 1px solid #d8e3f5; border-radius: 999px; background: #eef4ff; color: #1d4ed8; font-size: 10.5px; font-weight: 600; line-height: 1.6; letter-spacing: .02em; }
.rb-primary-tag { padding: 0 5px; border: 1px solid #f0d7a8; border-radius: 999px; background: #fff7e8; color: #8a5a00; font-size: 10.5px; font-weight: 600; line-height: 1.6; letter-spacing: .02em; }
.rb-mark { flex: none; }
.rb-tools { display: flex; gap: 4px; }
.rb-icon { width: 28px; height: 28px; border: 0; border-radius: 8px; background: transparent; color: #5b6472; display: grid; place-items: center; padding: 0; }
.rb-icon:hover { background: #eef2f8; color: #0f172a; }
.rb-search { margin: 0 16px 8px; }
.rb-search input { width: 100%; background: #fff; border: 1px solid #e4e8f0; border-radius: 9px; padding: 6px 10px; font-size: 13px; }
.rb-current { display: grid; justify-items: center; gap: 5px; padding: 6px 16px 16px; text-align: center; }
.rb-avatar { border-radius: 50%; display: grid; place-items: center; font-weight: 600; color: #1d4ed8; background: #e3eafc; flex: none; position: relative; }
.rb-avatar.rb-state-working { animation: rb-presence-bob 1.8s ease-in-out infinite; }
.rb-avatar.rb-state-working::after { content: ''; position: absolute; inset: -3px; border-radius: 50%; border: 2px solid #1d4ed8; animation: rb-presence-pulse 1.4s ease-out infinite; pointer-events: none; }
@keyframes rb-presence-pulse { 0% { transform: scale(.92); opacity: .85; } 70% { transform: scale(1.2); opacity: 0; } 100% { opacity: 0; } }
@keyframes rb-presence-bob { 0%, 100% { transform: translateY(0); } 50% { transform: translateY(-1px); } }
@media (prefers-reduced-motion: reduce) {
  .rb-avatar.rb-state-working { animation: none; }
  .rb-avatar.rb-state-working::after { animation: none; opacity: .5; }
}
.rb-avatar.rb-big { width: 52px; height: 52px; font-size: 18px; }
.rb-avatar.rb-mid { width: 34px; height: 34px; font-size: 12px; }
.rb-avatar.rb-sm { width: 26px; height: 26px; font-size: 10px; }
.rb-avatar.rb-new { width: 38px; height: 38px; font-size: 13px; }
.rb-avatar-edit { display: flex; align-items: flex-end; gap: 12px; flex-wrap: wrap; margin: 10px 0; }
.rb-avatar-letter { width: 64px; text-align: center; }
.rb-swatches { display: flex; gap: 6px; flex-wrap: wrap; padding: 4px 0; }
.rb-swatch { width: 20px; height: 20px; border-radius: 50%; border: 2px solid transparent; padding: 0; }
.rb-swatch.rb-active { border-color: #0f172a; }
.rb-current .rb-name, .rb-profile .rb-name { font-size: 15px; font-weight: 600; }
.rb-current .rb-label, .rb-profile .rb-sub { color: #667085; font-size: 11.5px; }
.rb-profile .rb-sub { font-size: 11px; }
.rb-chats { overflow: auto; padding: 2px 10px 10px; display: flex; flex-direction: column; gap: 1px; min-height: 0; }
.rb-row { display: grid; grid-template-columns: 34px minmax(0, 1fr) auto; gap: 10px; align-items: center; padding: 8px 9px; border: 0; border-radius: 10px; background: transparent; text-align: left; width: 100%; }
.rb-row:hover { background: #eef2f8; }
.rb-row.rb-active { background: #eaf1fd; }
.rb-nm { font-size: 13px; font-weight: 500; display: flex; align-items: center; gap: 6px; }
.rb-pin { color: #667085; flex: none; }
.rb-sn { color: #667085; font-size: 11.5px; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.rb-tm { color: #667085; font-size: 11px; }
.rb-dot { width: 6px; height: 6px; border-radius: 50%; background: #8a93a3; flex: none; display: inline-block; }
.rb-dot.rb-needs { background: #b45309; }
.rb-dot.rb-working { background: #15803d; }
.rb-dot.rb-unread { background: #5b7fc4; }
.rb-dot.rb-danger { background: #b42318; }
.rb-foot { margin-top: auto; border-top: 1px solid #eef1f6; padding: 10px 14px; display: flex; align-items: center; gap: 9px; }
.rb-who { flex: 1; font-size: 12px; min-width: 0; }
.rb-who small { display: block; color: #667085; font-size: 11px; }
.rb-textbtn { border: 0; background: transparent; padding: 0; color: #667085; font-size: 11px; text-align: left; }
.rb-textbtn:hover { color: #0f172a; }
.rb-frame button.rb-textbtn.rb-textbtn-low { color: #b45309; }
.rb-textbtn .rb-dot { margin-right: 4px; vertical-align: middle; }
.rb-empty-list { color: #667085; font-size: 12px; padding: 8px 10px; }
.rb-firstrun { padding: 10px; display: grid; gap: 8px; }
.rb-roster-loading { color: #667085; font-size: 12px; padding: 8px 10px; }
.rb-roster-error { display: grid; gap: 6px; margin: 6px 10px; padding: 8px 10px; border: 1px solid #f1d5c7; border-radius: 10px; background: #fff8f4; color: #8a3b12; font-size: 12px; }
.rb-roster-error .rb-retry { justify-self: start; }
.rb-main { background: #fff; display: flex; flex-direction: column; min-width: 0; min-height: 0; }
.rb-thread { flex: 1; overflow: auto; padding: 26px 34px 12px; display: flex; flex-direction: column; gap: 20px; }
.rb-thread > * { max-width: 760px; width: 100%; align-self: center; }
.rb-day { text-align: center; color: #667085; font-size: 11px; margin: 4px 0 2px; }
.rb-msg { display: grid; grid-template-columns: 28px minmax(0, 1fr); gap: 12px; }
.rb-msg-avatar { margin-top: 2px; }
.rb-msg .rb-body { min-width: 0; }
.rb-msg .rb-who-line { font-size: 11.5px; color: #5b6472; margin-bottom: 3px; display: flex; gap: 8px; align-items: baseline; }
.rb-msg .rb-who-line b { color: #0f172a; font-weight: 600; font-size: 12.5px; }
.rb-msg p { margin: 0 0 9px; }
.rb-msg p:last-child { margin-bottom: 0; }
.rb-msg ul { margin: 0 0 9px; padding-left: 18px; }
.rb-msg li { margin-bottom: 3px; }
.rb-msg code { font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace; font-size: 12px; background: #eef2f8; border-radius: 4px; padding: 1px 4px; }
.rb-msg.rb-user { grid-template-columns: minmax(0, 1fr); justify-items: end; }
.rb-msg.rb-delegation { grid-template-columns: minmax(0, 1fr); justify-items: start; }
.rb-msg.rb-delegation .rb-body { background: #f7f8fb; border: 1px solid #e4e8f0; border-radius: 12px; padding: 10px 13px; max-width: 560px; }
.rb-msg.rb-delegation .rb-who-line { margin-bottom: 6px; }
.rb-system-notice { margin-top: 6px; padding: 6px 10px; border-left: 3px solid #c7d2fe; background: #f6f7fb; color: #4b5563; font-size: 12px; border-radius: 0 8px 8px 0; }
.rb-bubble { background: #f1f4f9; border-radius: 12px; padding: 8px 13px; max-width: 560px; font-size: 13.5px; overflow-wrap: anywhere; }
.rb-card { border: 1px solid #e4e8f0; background: #fff; border-radius: 12px; padding: 13px 15px; display: grid; gap: 8px; }
.rb-card-expired { opacity: .72; }
.rb-card-fields { display: flex; flex-wrap: wrap; gap: 6px; }
.rb-chip { border: 1px solid #e4e8f0; border-radius: 999px; padding: 1px 7px; color: #5b6472; font-size: 10.5px; line-height: 1.6; }
.rb-bubble .rb-chip { display: inline-block; margin-bottom: 4px; }
.rb-chip-target { color: #3a4351; background: #f6f8fb; }
.rb-card-top { display: flex; align-items: baseline; justify-content: space-between; gap: 12px; }
.rb-card-title { font-size: 13px; font-weight: 600; display: flex; align-items: center; gap: 6px; min-width: 0; }
.rb-warn { color: #b45309; }
.rb-m { color: #667085; font-size: 11px; white-space: nowrap; }
.rb-warnline { color: #b42318; font-size: 11.5px; }
.rb-meta { color: #667085; font-size: 11px; }
.rb-result { color: #5b6472; font-size: 12.5px; }
.rb-actions { display: flex; justify-content: flex-end; gap: 8px; padding-top: 2px; }
.rb-btn { border: 1px solid #e4e8f0; background: #fff; color: #0f172a; border-radius: 9px; padding: 5px 12px; font-size: 12.5px; font-weight: 500; white-space: nowrap; }
.rb-btn.rb-on { background: #eef4ff; border-color: #c9d8f5; color: #0e2050; }
.rb-btn:hover { background: #f5f7fb; }
.rb-btn.rb-primary { background: #0e2050; border-color: #0e2050; color: #fff; }
.rb-btn.rb-primary:hover { background: #16306e; }
.rb-btn.rb-wechat { background: #07C160; border-color: #07C160; color: #fff; }
.rb-btn.rb-wechat:hover { background: #06ad56; }
.rb-btn.rb-ghost { border-color: transparent; background: transparent; color: #5b6472; }
.rb-btn.rb-ghost:hover { color: #0f172a; background: #eef2f8; }
.rb-btn.rb-danger { border-color: #f1c7c4; color: #b42318; }
.rb-btn.rb-danger:hover { background: #fef3f2; }
.rb-btn:disabled { opacity: .45; cursor: not-allowed; }
.rb-notice { margin: 0 34px 8px; max-width: 760px; align-self: center; width: 100%; color: #b45309; font-size: 11.5px; display: flex; gap: 7px; align-items: center; }
.rb-notice.rb-quiet { color: #5b6472; }
.rb-notice.rb-error { color: #b42318; }
.rb-composer-wrap { max-width: 760px; width: 100%; align-self: center; display: flex; flex-direction: column; gap: 6px; margin: 0 34px 18px; }
.rb-composer { width: 100%; display: flex; align-items: flex-end; gap: 8px; border: 1px solid #e4e8f0; background: #fff; border-radius: 14px; padding: 7px 8px 7px 10px; }
.rb-composer textarea { flex: 1; border: 0; outline: 0; background: transparent; font-size: 13.5px; min-width: 0; resize: none; max-height: 140px; line-height: 1.5; padding: 4px 0; }
.rb-composer textarea:focus { outline: none; }
.rb-composer textarea::placeholder { color: #667085; }
.rb-attachments, .rb-attach-list { display: flex; flex-wrap: wrap; gap: 6px; }
.rb-attach-chip { display: inline-flex; align-items: center; gap: 6px; max-width: 100%; background: #eef2f8; border: 1px solid #e4e8f0; border-radius: 8px; padding: 4px 8px; font-size: 12px; }
.rb-attach-name { max-width: 220px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.rb-attach-size { color: #667085; font-size: 11px; }
.rb-attach-remove { border: 0; background: transparent; color: #667085; cursor: pointer; font-size: 14px; line-height: 1; padding: 0; }
.rb-attach-remove:disabled { opacity: .45; cursor: default; }
.rb-attach { width: 28px; height: 30px; border: 0; background: transparent; color: #667085; cursor: pointer; border-radius: 8px; display: grid; place-items: center; padding: 0; flex: none; }
.rb-attach:hover { background: #f1f4f9; color: #0e2050; }
.rb-attach:disabled { opacity: .45; cursor: default; }
.rb-library-file { display: flex; justify-content: space-between; gap: 8px; width: 100%; border: 0; background: transparent; text-align: left; padding: 7px 0; border-bottom: 1px solid #eef1f6; cursor: pointer; font-size: 12.5px; color: #0f172a; }
.rb-library-file:hover { background: #f7f8fa; }
.rb-library-name { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; min-width: 0; }
.rb-library-size { color: #667085; font-size: 11px; flex: none; }
.rb-library-toolbar { display: flex; justify-content: space-between; align-items: baseline; gap: 8px; }
.rb-library-preview img { max-width: 100%; border-radius: 6px; margin: 8px 0; display: block; }
.rb-library-preview pre { max-height: 240px; overflow: auto; white-space: pre-wrap; background: #fff; border: 1px solid #e4e8f0; border-radius: 6px; padding: 8px; font-size: 11px; margin: 8px 0; }
.rb-library-actions { display: flex; justify-content: flex-end; gap: 8px; margin-top: 8px; }
.rb-memory-meta { display: grid; gap: 3px; margin: 8px 0; padding: 8px; border: 1px solid #eef1f6; border-radius: 6px; font-size: 11px; }
.rb-memory-meta div { display: flex; justify-content: space-between; gap: 8px; }
.rb-memory-meta span:first-child { color: #667085; flex: none; }
.rb-memory-meta span:last-child { overflow-wrap: anywhere; text-align: right; }
.rb-send { width: 30px; height: 30px; border-radius: 50%; border: 0; background: #0e2050; color: #fff; font-size: 13px; display: grid; place-items: center; padding: 0; flex: none; }
.rb-send:hover { background: #16306e; }
.rb-send:disabled { opacity: .45; cursor: default; }
.rb-detail { background: #f7f8fa; border-left: 1px solid #eef1f6; display: flex; flex-direction: column; min-height: 0; min-width: 0; overflow: auto; }
.rb-profile { display: grid; justify-items: center; gap: 5px; padding: 22px 16px 12px; text-align: center; }
.rb-tabs { display: flex; justify-content: center; gap: 22px; border-bottom: 1px solid #eef1f6; padding: 4px 16px 0; }
.rb-tab { border: 0; background: transparent; color: #667085; font-size: 12px; padding: 7px 0 9px; border-bottom: 1.5px solid transparent; }
.rb-tab.rb-active { color: #0e2050; border-bottom-color: #1d4ed8; }
.rb-computer-act { display: grid; grid-template-columns: 44px minmax(0, 1fr) auto; gap: 10px; align-items: center; border: 1px solid #e4e8f0; background: #fff; border-radius: 10px; padding: 8px 10px; }
.rb-computer-act .rb-t, .rb-computer .rb-nm { font-size: 12px; }
.rb-computer-act .rb-s, .rb-computer .rb-st, .rb-act .rb-s, .rb-routine .rb-s { color: #667085; font-size: 11px; }
.rb-computer .rb-st { display: flex; align-items: center; gap: 5px; }
.rb-computer .rb-st.rb-st-live { color: #15803d; }
.rb-computer .rb-st.rb-st-reconnecting { color: #b45309; }
.rb-computer .rb-st.rb-st-sleeping,
.rb-computer .rb-st.rb-st-paused { color: #667085; }
.rb-computer .rb-st.rb-st-offline { color: #667085; }
.rb-computer .rb-st.rb-st-unreachable { color: #b42318; }
.rb-sections { padding: 14px 16px 24px; display: grid; gap: 20px; }
.rb-sec h3 { margin: 0 0 8px; color: #667085; font-size: 11px; font-weight: 500; letter-spacing: .08em; text-transform: uppercase; display: flex; align-items: baseline; justify-content: space-between; gap: 8px; }
.rb-sec > summary.rb-summary { list-style: none; cursor: pointer; margin: 0 0 8px; color: #667085; font-size: 11px; font-weight: 500; letter-spacing: .08em; text-transform: uppercase; display: flex; align-items: baseline; justify-content: space-between; gap: 8px; }
.rb-sec > summary.rb-summary::-webkit-details-marker { display: none; }
.rb-summary-state { color: #5b6472; font-size: 11.5px; font-weight: 400; letter-spacing: 0; text-transform: none; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.rb-summary-right { display: inline-flex; align-items: baseline; gap: 8px; min-width: 0; }
.rb-chevron { display: inline-block; color: #667085; transition: transform .12s; }
.rb-sec[open] > summary.rb-summary .rb-chevron { transform: rotate(90deg); }
.rb-count { color: #667085; font-size: 10.5px; font-weight: 500; letter-spacing: 0; text-transform: none; }
.rb-empty { background: #fff; border: 1px dashed #e4e8f0; border-radius: 10px; padding: 12px; display: grid; gap: 3px; }
.rb-empty-title { color: #5b6472; font-size: 12px; font-weight: 500; }
.rb-empty-hint { color: #667085; font-size: 11.5px; line-height: 1.5; }
.rb-act { background: #fff; border: 1px solid #e4e8f0; border-radius: 10px; padding: 10px 12px; display: grid; gap: 4px; margin-bottom: 7px; }
.rb-act .rb-t { font-size: 12px; font-weight: 600; display: flex; justify-content: space-between; gap: 8px; }
.rb-ok { color: #15803d; font-weight: 500; font-size: 11px; white-space: nowrap; }
.rb-paused { color: #667085; font-size: 11px; margin: 0 0 4px; }
.rb-routine { display: grid; grid-template-columns: minmax(0, 1fr) auto; gap: 10px; align-items: center; padding: 7px 0; border-bottom: 1px solid #eef1f6; }
.rb-routine:last-child { border-bottom: 0; }
.rb-routine .rb-t { font-size: 12px; }
.rb-routine-head, .rb-routine-actions { display: flex; align-items: center; gap: 8px; }
.rb-routine-form { margin-top: 12px; padding-top: 12px; border-top: 1px solid #eef1f6; }
.rb-toggle { width: 34px; height: 19px; border-radius: 10px; border: 0; background: #cbd5e1; position: relative; flex: none; padding: 0; }
.rb-toggle::after { content: ""; position: absolute; top: 2px; left: 2px; width: 15px; height: 15px; border-radius: 50%; background: #fff; transition: left .12s; }
.rb-toggle.rb-on { background: #0e2050; }
.rb-toggle.rb-on::after { left: 17px; }
.rb-computer { display: grid; gap: 8px; }
.rb-comp-row { display: flex; align-items: center; gap: 9px; }
.rb-thumb { width: 44px; height: 30px; border-radius: 5px; background: #0b1b3a; border: 1px solid #e4e8f0; position: relative; overflow: hidden; flex: none; }
.rb-thumb::before { content: ""; position: absolute; inset: 18% 46% 18% 8%; background: #14285a; border-radius: 2px; }
.rb-thumb::after { content: ""; position: absolute; inset: 28% 8% 22% 58%; background: #22407f; border-radius: 2px; }
.rb-comp-acts { display: flex; justify-content: flex-end; gap: 6px; }
.rb-stop-confirm { padding: 8px 10px; border: 1px solid #e2e8f0; border-radius: 8px; background: #f8fafc; }
.rb-stop-confirm p { margin: 0 0 6px; font-size: 11.5px; color: #5b6472; }
.rb-comp-acts .rb-btn { padding: 4px 9px; font-size: 11px; }
.rb-usage { color: #5b6472; font-size: 12px; display: grid; gap: 3px; }
.rb-usage b { color: #0f172a; font-weight: 600; }
.rb-usage .rb-usage-low b { color: #b45309; }
.rb-low { color: #b45309; font-size: 12px; }
.rb-faint { color: #667085; font-size: 11.5px; }
.rb-page { background: #fff; overflow: auto; display: flex; flex-direction: column; min-height: 0; min-width: 0; }
.rb-wizard-wrap { min-height: 100%; display: grid; place-items: center; padding: 40px 20px; }
.rb-wizard { width: 480px; max-width: 100%; }
.rb-wizard h1, .rb-page-inner h1 { margin: 0 0 4px; font-size: 18px; font-weight: 650; }
.rb-wizard .rb-sub { color: #667085; margin: 0 0 24px; font-size: 11.5px; }
.rb-steps { display: flex; gap: 6px; margin-bottom: 24px; }
.rb-step { flex: 1; display: grid; gap: 5px; }
.rb-bar { height: 2px; border-radius: 1px; background: #e4e8f0; }
.rb-step.rb-done .rb-bar { background: #b6c2d6; }
.rb-step.rb-step-current .rb-bar { background: #0f172a; }
.rb-lbl { font-size: 11px; color: #667085; }
.rb-step.rb-step-current .rb-lbl { color: #0f172a; }
.rb-wizard h2 { margin: 0 0 6px; font-size: 14px; font-weight: 600; }
.rb-say { color: #5b6472; margin: 0 0 16px; font-size: 12px; }
.rb-line { display: flex; gap: 8px; align-items: center; }
.rb-stack { display: grid; gap: 10px; }
.rb-field { flex: 1; width: 100%; background: #fff; border: 1px solid #e4e8f0; border-radius: 9px; color: #0f172a; padding: 8px 10px; font-size: 13px; }
.rb-field.rb-area { min-height: 66px; resize: vertical; }
.rb-flabel { display: grid; gap: 5px; font-size: 11px; color: #5b6472; }
.rb-form-foot { display: flex; justify-content: space-between; align-items: center; margin-top: 26px; padding-top: 14px; border-top: 1px solid #eef1f6; gap: 12px; }
.rb-mono { margin-bottom: 16px; }
.rb-hint { color: #667085; font-size: 11.5px; }
.rb-page-inner { max-width: 760px; width: 100%; align-self: center; padding: 34px 34px 60px; }
.rb-page-inner .rb-back { margin: 0 0 14px; padding-left: 0; }
.rb-page-inner .rb-sub { color: #667085; margin: 0 0 22px; font-size: 11.5px; }
.rb-snav { display: flex; gap: 16px; border-bottom: 1px solid #eef1f6; margin-bottom: 8px; }
.rb-snav button { border: 0; background: transparent; color: #667085; font-size: 12px; padding: 8px 0; border-bottom: 1.5px solid transparent; }
.rb-snav button.rb-active { color: #0e2050; border-bottom-color: #1d4ed8; }
.rb-srow { display: flex; align-items: center; justify-content: space-between; gap: 16px; padding: 13px 0; border-bottom: 1px solid #eef1f6; }
.rb-srow:last-child { border-bottom: 0; }
.rb-srow .rb-l { display: grid; gap: 1px; font-size: 13px; }
.rb-srow .rb-l small { color: #667085; font-size: 11px; }
.rb-srow select, .rb-srow input { background: #fff; border: 1px solid #e4e8f0; border-radius: 8px; color: #0f172a; font-size: 12.5px; padding: 5px 8px; }
.rb-money { display: flex; align-items: center; gap: 6px; color: #5b6472; font-size: 12.5px; }
.rb-update-row { align-items: flex-start; }
.rb-computer-card { display: grid; gap: 8px; margin: 14px 0; padding: 14px 16px; border: 1px solid #e4e8f0; border-radius: 12px; background: #fff; }
.rb-computer-head { display: flex; align-items: flex-start; justify-content: space-between; gap: 16px; }
.rb-computer-title { color: #0e2050; font-size: 13px; font-weight: 650; }
.rb-computer-desc { max-width: 560px; margin-top: 3px; color: #5b6472; font-size: 11.5px; line-height: 1.5; }
.rb-computer-meta { color: #667085; font-size: 11px; }
.rb-computer-error { color: #b42318; }
.rb-computer-form { display: grid; gap: 8px; padding-top: 10px; border-top: 1px solid #eef1f6; }
.rb-computer-form .rb-line { flex-wrap: wrap; }
.rb-computer-form select { max-width: 100%; padding: 5px 8px; border: 1px solid #e4e8f0; border-radius: 8px; background: #fff; color: #0f172a; font-size: 12.5px; }
.rb-update-col { display: grid; gap: 6px; justify-items: end; min-width: 0; max-width: 60%; }
.rb-update-msg { display: grid; gap: 4px; justify-items: end; color: #5b6472; font-size: 11.5px; text-align: right; }
.rb-update-error { color: #b42318; }
.rb-update-cmd { max-width: 100%; padding: 7px 9px; border: 1px solid #e4e8f0; border-radius: 8px; background: #f7f9fc; }
.rb-update-cmd code { display: block; white-space: pre-wrap; word-break: break-all; user-select: all; font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace; font-size: 10.5px; color: #0e2050; }
.rb-status { display: flex; align-items: center; gap: 6px; color: #5b6472; font-size: 11.5px; border: 0; background: transparent; padding: 0; }
.rb-status .rb-retry { padding: 2px 8px; font-size: 11px; }
.rb-center-empty { margin: auto; max-width: 420px; text-align: center; display: grid; gap: 8px; justify-items: center; padding: 48px 24px; }
.rb-center-empty h2 { margin: 0; font-size: 18px; font-weight: 650; }
.rb-center-empty p { margin: 0; color: #5b6472; font-size: 13px; }
.rb-thread-empty { color: #667085; font-size: 13px; text-align: center; padding: 24px 0; }
.rb-thread-welcome { margin: auto; display: grid; gap: 6px; justify-items: center; text-align: center; padding: 40px 16px; }
.rb-thread-welcome-title { font-size: 15px; font-weight: 650; }
.rb-thread-welcome-job { color: #667085; font-size: 12px; }
.rb-thread-welcome .rb-thread-empty { padding: 0; }
.rb-primary-banners { width: 100%; max-width: 760px; align-self: center; display: grid; gap: 8px; margin: 2px 0 10px; }
.rb-primary-banner { display: grid; gap: 6px; padding: 11px 13px; border: 1px solid #dbe4f0; border-radius: 10px; background: #f7faff; }
.rb-primary-banner h3 { margin: 0; color: #0e2050; font-size: 12.5px; font-weight: 650; }
.rb-primary-banner p { margin: 0; color: #5b6472; font-size: 11.5px; line-height: 1.5; }
.rb-primary-banner-actions { display: flex; justify-content: flex-end; gap: 8px; }
.rb-working-row { display: flex; align-items: center; gap: 8px; color: #5b6472; font-size: 13px; }
.rb-working-hint { opacity: 1; }
.rb-error-row { max-width: 760px; width: 100%; align-self: center; display: grid; gap: 3px; margin: 2px 0; padding: 9px 12px; border: 1px solid #f3d1d1; border-radius: 10px; background: #fff5f5; color: #9b1c1c; font-size: 12.5px; }
.rb-error-detail { font-size: 11px; opacity: .85; overflow-wrap: anywhere; }
.rb-error-code { font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace; font-size: 10.5px; opacity: .75; }
.rb-error-code summary { cursor: pointer; }
.rb-error-retry { justify-self: start; padding: 3px 9px; font-size: 11px; }
.rb-archived-chip { margin-left: 6px; padding: 1px 6px; border-radius: 999px; background: #eef1f6; color: #5b6472; font-size: 11px; font-weight: 600; }
.rb-row-archived { opacity: .7; }
.rb-archived-toggle { display: block; width: 100%; padding: 8px 12px; text-align: center; }
.rb-archived-note { padding: 9px 11px; border: 1px solid #e4e8f0; border-radius: 9px; background: #f7f8fb; color: #5b6472; font-size: 12px; line-height: 1.5; }
.rb-archived-banner { margin: 0 12px 8px; padding: 9px 11px; border: 1px solid #e4e8f0; border-radius: 9px; background: #f7f8fb; color: #5b6472; font-size: 12px; }
.rb-templates { display: flex; gap: 8px; flex-wrap: wrap; margin-bottom: 10px; }
.rb-templates .rb-flabel { flex-basis: 100%; }
.rb-template { display: grid; gap: 2px; text-align: left; padding: 8px 10px; border: 1px solid #e4e8f0; border-radius: 9px; background: #fff; cursor: pointer; }
.rb-template b { font-size: 12px; }
.rb-template span { color: #667085; font-size: 11px; }
.rb-chat-head { display: flex; align-items: center; gap: 10px; padding: 8px 14px; border-bottom: 1px solid #eef1f6; }
.rb-chat-title { display: flex; align-items: baseline; gap: 8px; min-width: 0; flex: 1; }
.rb-chat-title b { font-size: 13px; }
.rb-chat-title span { color: #667085; font-size: 11.5px; }
.rb-current-btn { width: 100%; border: 0; background: transparent; cursor: pointer; font: inherit; }
.rb-row-active { background: #f2f6ff; }
.rb-context { position: fixed; z-index: 100; min-width: 220px; padding: 6px; border: 1px solid #e4e8f0; border-radius: 10px; background: #fff; box-shadow: 0 12px 30px rgba(15, 23, 42, .18); display: grid; }
.rb-context-item { text-align: left; border: 0; background: transparent; padding: 7px 10px; border-radius: 7px; font-size: 12.5px; cursor: pointer; }
.rb-context-item:hover { background: #f2f6ff; }
.rb-context-danger { color: #b42318; }
.rb-context-sep { border-top: 1px solid #eef1f6; margin: 4px 0; }
.rb-new-teammate { padding: 4px 10px; font-size: 12px; }
.rb-error-text { line-height: 1.5; }
.rb-mini { display: flex; gap: 8px; padding: 8px 12px; border-bottom: 1px solid #eef1f6; }
@media (prefers-reduced-motion: reduce) {
  .rb-toggle::after { transition: none; }
  .rb-chevron { transition: none; }
}
`

    function lookup(catalog, key) {
      const parts = String(key || '').split('.')
      let cur = catalog
      for (const part of parts) {
        if (!cur || typeof cur !== 'object') return key
        cur = cur[part]
      }
      return typeof cur === 'string' ? cur : key
    }

    function fill(text, vars) {
      return String(text).replace(/\{(\w+)\}/g, (token, name) => {
        if (!vars || vars[name] == null || vars[name] === '') return token
        return String(vars[name])
      })
    }

    function makeT(catalog) {
      return (key, vars) => fill(lookup(catalog, key), vars)
    }

    function moneyNumber(value) {
      const n = Number(String(value ?? '').replace(/[^\d.]/g, ''))
      return Number.isFinite(n) ? n : NaN
    }

    /** Same-origin POST to one of the two plugin RPC routes. */
    async function pluginRpc(path, action, payload = {}) {
      const res = await fetch(path, {
        method: 'POST',
        mode: 'same-origin',
        credentials: 'same-origin',
        cache: 'no-store',
        headers: { Accept: 'application/json', 'Content-Type': 'application/json' },
        body: JSON.stringify({ action, ...payload }),
      })
      let body = null
      try { body = await res.json() } catch { body = null }
      if (!res.ok || body?.ok !== true) {
        const error = body?.error
        const code = typeof error === 'string' ? error : error?.code ?? `http_${res.status}`
        const message = error && typeof error === 'object' && error.message
          ? error.message
          : `RPC failed (${res.status}).`
        const failure = new Error(`${code}: ${message}`)
        failure.code = code
        throw failure
      }
      return body
    }

    /** Call into the cloud-computer plugin; the token never enters this plugin. */
    const rayRpc = (action, payload) => pluginRpc('/plugins/rayrun/rpc', action, payload)

    /** Call into this bundle's host half; health stays a GET. */
    const hostRpc = (action, payload) => pluginRpc('/plugins/rayrun-bots', action, payload)

    function balanceText(balance) {
      const cents = Number(balance?.balance_cents)
      if (!Number.isFinite(cents)) return '—'
      return `${balance?.currency === 'USD' ? '$' : '¥'}${(cents / 100).toFixed(2)}`
    }

    function monogram(name) {
      const trimmed = String(name || '').trim()
      if (!trimmed) return '?'
      const chars = Array.from(trimmed)
      return chars[0].toUpperCase()
    }

    function avatarHue(seed) {
      let hash = 0
      for (const ch of Array.from(String(seed || ''))) hash = (hash * 31 + ch.codePointAt(0)) >>> 0
      return hash % 360
    }

    async function copyText(text) {
      try {
        if (navigator.clipboard?.writeText) {
          await navigator.clipboard.writeText(text)
          return true
        }
      } catch {
        // Fall through to the selection-based copy.
      }
      try {
        const area = document.createElement('textarea')
        area.value = text
        area.setAttribute('readonly', '')
        area.style.position = 'fixed'
        area.style.opacity = '0'
        document.body.appendChild(area)
        area.focus()
        area.select()
        area.setSelectionRange(0, text.length)
        const copied = document.execCommand('copy')
        area.remove()
        return copied
      } catch {
        return false
      }
    }

    function avatarFor(name, avatar) {
      const letter = typeof avatar?.letter === 'string' && Array.from(avatar.letter.trim()).length === 1
        ? avatar.letter.trim()
        : monogram(name)
      const hue = Number.isInteger(avatar?.hue) && avatar.hue >= 0 && avatar.hue <= 359
        ? avatar.hue
        : avatarHue(name)
      return { letter, hue }
    }

    function avatarStyle(seed, avatar) {
      const key = String(seed || '')
      if (PINNED_AVATARS.has(key) && avatar === undefined) return { color: '#1d4ed8', background: '#e3eafc' }
      if (Number.isInteger(avatar?.hue) && avatar.hue >= 0 && avatar.hue <= 359) {
        return { color: `hsl(${avatar.hue} 65% 32%)`, background: `hsl(${avatar.hue} 70% 92%)` }
      }
      const [color, background] = AVATAR_PALETTE[avatarHue(key) % AVATAR_PALETTE.length]
      return { color, background }
    }

    /** Map one host routine to the client's display shape. */
    function realRoutine(routine) {
      return {
        id: routine.id,
        title: routine.title,
        everyMinutes: routine.everyMinutes,
        nextAt: routine.nextAt,
        on: routine.enabled === true,
        real: true,
      }
    }

    function realRoutines(list) {
      return Array.isArray(list) ? list.map(realRoutine) : []
    }

    function intervalLabel(t, minutes) {
      if (Number.isInteger(minutes) && minutes > 0 && minutes % 1440 === 0) {
        return t('routine.everyDays', { days: minutes / 1440 })
      }
      if (Number.isInteger(minutes) && minutes > 0 && minutes % 60 === 0) {
        return t('routine.everyHours', { hours: minutes / 60 })
      }
      return t('routine.every', { minutes })
    }

    /**
     * Bridge the DSH workspace standard prop into the Bots surface.
     * `useWorkspaces` is provided by the slot renderer, not the plugin ctx.
     */
    function BotsWithWorkspaces({ ctx, useWorkspaces }) {
      const workspaces = useWorkspaces((snapshot) => (
        Array.isArray(snapshot?.items) ? snapshot.items : null
      ))
      return h(BotsApp, { ctx, workspaces })
    }

    /** Primary first, then pinned bots, then the host's creation order. */
    function rosterOrder(a, b) {
      return Number(b.primary) - Number(a.primary)
        || Number(b.pinned) - Number(a.pinned)
        || String(a.createdAt ?? '').localeCompare(String(b.createdAt ?? ''))
        || String(a.id).localeCompare(String(b.id))
    }

    /** Map one host roster entry to the client's bot shape; its session comes from the host. */
    function realBot(bot, routines = [], computer = null, primaryBotId = null) {
      const primary = primaryBotId !== null && bot.id === primaryBotId
      return {
        id: bot.id,
        name: bot.name,
        job: bot.label,
        avatar: bot.avatar ?? null,
        createdAt: typeof bot.createdAt === 'string' ? bot.createdAt : '',
        archived: bot.deletedAt !== undefined,
        archivedAt: bot.deletedAt ?? null,
        pinned: bot.pinnedAt !== undefined,
        pinnedAt: bot.pinnedAt ?? null,
        unread: bot.unreadAt !== undefined,
        unreadAt: bot.unreadAt ?? null,
        instructions: typeof bot.instructions === 'string' ? bot.instructions : '',
        createdBy: typeof bot.createdBy === 'string' ? bot.createdBy : null,
        reason: typeof bot.reason === 'string' ? bot.reason : '',
        primary,
        primaryDefault: primary && bot.name === 'Superagent' && bot.label === 'Coordinates your bots',
        workspace: bot.workspace ?? null,
        workspaceStale: bot.stale === true,
        source: 'real',
        computer,
        attention: null,
        time: '',
        snippetKey: 'empty.snippet',
        messages: [],
        approvals: {},
        receipts: [],
        routines: realRoutines(routines),
        library: [],
        session: null,
        usage: null,
        sessionCursor: 0,
        historyLoaded: false,
        working: false,
      }
    }

    /**
     * Merge a fresh host roster without discarding the client-side session and
     * message state for bots that already exist. New bots get their history
     * when selected; deleted bots disappear and selection falls back.
     */
    function rosterState(current, body) {
      const bots = Array.isArray(body?.bots) ? body.bots : []
      const primaryCreatedAt = typeof body?.primaryCreatedAt === 'string' ? body.primaryCreatedAt : null
      const primaryIntroSeen = body?.primaryIntroSeen === true
      if (bots.length === 0) {
        return { bots: [], selectedId: null, demo: false, primaryCreatedAt, primaryIntroSeen, workspaceBinding: body?.workspaceBinding === true }
      }
      const primaryBotId = typeof body?.primaryBotId === 'string' ? body.primaryBotId : null
      const existing = new Map(current.bots.map((bot) => [bot.id, bot]))
      const roster = bots
        .map((bot) => {
          const mapped = realBot(bot, body.routines?.[bot.id], body.computers?.[bot.id], primaryBotId)
          const old = existing.get(mapped.id)
          if (old === undefined || old.source !== 'real') return mapped
          return {
            ...old,
            name: mapped.name,
            job: mapped.job,
            avatar: mapped.avatar,
            createdAt: mapped.createdAt,
            archived: mapped.archived,
            archivedAt: mapped.archivedAt,
            pinned: mapped.pinned,
            pinnedAt: mapped.pinnedAt,
            unread: mapped.unread,
            unreadAt: mapped.unreadAt,
            instructions: mapped.instructions,
            createdBy: mapped.createdBy,
            reason: mapped.reason,
            primary: mapped.primary,
            primaryDefault: mapped.primaryDefault,
            workspace: mapped.workspace,
            workspaceStale: mapped.workspaceStale,
            computer: mapped.computer,
            routines: mapped.routines,
            source: 'real',
          }
        })
        .sort(rosterOrder)
      const selectedId = roster.some((bot) => bot.id === current.selectedId)
        ? current.selectedId
        : (roster.find((bot) => bot.primary)?.id ?? roster[0].id)
      return {
        bots: roster,
        selectedId,
        primaryCreatedAt,
        primaryIntroSeen,
        workspaceBinding: body?.workspaceBinding === true,
        demo: false,
      }
    }

    /** Map a host approval into the card shape without trusting display fields. */
    function realApproval(approval, t) {
      const action = approval?.action && typeof approval.action === 'object' ? approval.action : {}
      const machine = typeof action.machine === 'string' ? action.machine : ''
      const kind = action.kind
      const execution = approval?.execution ?? null
      const source = approval?.source && typeof approval.source === 'object'
        && typeof approval.source.name === 'string' && approval.source.name.trim() !== ''
        ? {
          botId: typeof approval.source.botId === 'string' ? approval.source.botId : '',
          name: approval.source.name.trim(),
        }
        : null
      let state = approval?.state ?? 'pending'
      if (state === 'approved') {
        if (execution?.state === 'done') state = 'allowed'
        else if (execution?.state === 'failed' || execution?.state === 'refused') state = 'execution-failed'
        else state = 'approved-waiting'
      }
      let expiresMin
      if (state === 'pending' && approval?.expiresAt) {
        const remaining = Date.parse(approval.expiresAt) - Date.now()
        expiresMin = Number.isFinite(remaining) ? Math.max(0, Math.ceil(remaining / 60000)) : undefined
      }
      return {
        id: approval.id,
        real: true,
        title: t(kind === 'rayrun.machine.start'
          ? 'approval.realStart'
          : kind === 'rayrun.machine.stop'
            ? 'approval.realStop'
            : kind === 'rayrun.machine.pause'
              ? 'approval.realPause'
              : kind === 'rayrun.machine.resume' ? 'approval.realResume' : 'approval.realUnknown', { machine }),
        meta: t('approval.realMeta', { time: timeOf(approval.createdAt) }),
        state,
        origin: approval.origin,
        target: machine,
        ...(source === null ? {} : { source }),
        risk: Array.isArray(approval.risk) ? approval.risk : [],
        kind: typeof kind === 'string' ? kind : null,
        execution,
        ...(expiresMin === undefined ? {} : { expiresMin }),
      }
    }

    /** Replace the bot's real approval cards; other messages stay in place. */
    function applyApprovals(bot, list, t) {
      if (!Array.isArray(list)) return bot
      const entries = list.filter((approval) => approval && typeof approval.id === 'string')
      const approvals = { ...bot.approvals }
      const cards = []
      for (const approval of entries) {
        const mapped = realApproval(approval, t)
        approvals[mapped.id] = mapped
        cards.push({ id: `approval-${mapped.id}`, kind: 'approval', approvalId: mapped.id })
      }
      const messages = [...bot.messages.filter((entry) => entry.kind !== 'approval'), ...cards]
      const pending = cards.some((card) => approvals[card.approvalId]?.state === 'pending')
      return {
        ...bot,
        approvals,
        messages,
        attention: pending ? 'needs' : bot.attention === 'needs' ? null : bot.attention,
      }
    }

    /** Apply one decision/execution result without moving the card to the end twice. */
    function applyApprovalResult(bot, approval, t) {
      if (!approval || typeof approval.id !== 'string') return bot
      const mapped = realApproval(approval, t)
      const approvals = { ...bot.approvals, [mapped.id]: mapped }
      const exists = bot.messages.some((entry) => entry.kind === 'approval' && entry.approvalId === mapped.id)
      const messages = exists
        ? bot.messages
        : [...bot.messages, { id: `approval-${mapped.id}`, kind: 'approval', approvalId: mapped.id }]
      const pending = Object.values(approvals).some((item) => item.state === 'pending')
      return {
        ...bot,
        approvals,
        messages,
        attention: pending ? 'needs' : bot.attention === 'needs' ? null : bot.attention,
      }
    }

    let seq = 0
    function uid(prefix) {
      seq += 1
      return `${prefix}-${seq}`
    }

    function clock() {
      const now = new Date()
      const h = String(now.getHours()).padStart(2, '0')
      const m = String(now.getMinutes()).padStart(2, '0')
      return `${h}:${m}`
    }

    const SESSION_ERROR_KEYS = {
      E_DEP_MISSING: 'chat.runtimeUnavailable',
      E_RUNTIME_UNAVAILABLE: 'chat.runtimeUnavailable',
      E_TOKEN_REQUIRED: 'chat.connectRayrun',
      E_MACHINE_STOPPED: 'chat.machineStopped',
      E_IMAGE_UNSUPPORTED: 'chat.imageUnsupported',
      E_GUESTD_OUTDATED: 'chat.imageOutdated',
      E_WORKER_NO_REPLY: 'chat.workerNoReply',
      E_MACHINE_BUSY: 'chat.machineBusy',
      E_BALANCE_LOW: 'chat.balanceLow',
      E_QUEUE_FULL: 'chat.queueFull',
      E_SESSION_INVALID: 'chat.messageInvalid',
      E_HOST_DOWN: 'chat.turnInterrupted',
      E_BOT_ARCHIVED: 'chat.archived',
      E_WORKSPACE_STALE: 'chat.workspaceStale',
      E_WORKSPACE_TOO_LARGE: 'chat.workspaceTooLarge',
      E_WORKSPACE_INVALID: 'chat.workspaceInvalid',
      E_WORKSPACE_UNAVAILABLE: 'chat.workspaceUnavailable',
      E_WORKSPACE_SYNC: 'chat.workspaceSync',
      E_WORKSPACE_BUSY: 'workspace.busy',
      E_ATTACHMENT_INVALID: 'chat.messageInvalid',
      E_ATTACHMENT_TOO_LARGE: 'chat.attachmentTooLarge',
      E_ATTACHMENT_UNKNOWN: 'chat.sendFailed',
      E_ATTACHMENTS_UNSUPPORTED: 'chat.attachmentsUnsupported',
    }

    const RETRYABLE_SESSION_ERRORS = new Set(['E_HOST_DOWN', 'E_RUNTIME_UNAVAILABLE', 'E_TURN_POLL_TIMEOUT'])

    function timeOf(at) {
      const value = new Date(at)
      if (Number.isNaN(value.getTime())) return clock()
      return `${String(value.getHours()).padStart(2, '0')}:${String(value.getMinutes()).padStart(2, '0')}`
    }

    function sessionWorking(session) {
      return session?.state === 'running' || session?.state === 'queued'
    }

    function sessionErrorText(t, code, fallback) {
      const key = SESSION_ERROR_KEYS[code]
      return key ? t(key) : (fallback || t('chat.sendFailed'))
    }

    function noticeRosterPatches(messages) {
      const patches = []
      for (const message of Array.isArray(messages) ? messages : []) {
        for (const notice of Array.isArray(message?.notices) ? message.notices : []) {
          if (notice?.code !== 'teammate-updated' && notice?.code !== 'teammate-created') continue
          const data = notice.data && typeof notice.data === 'object' ? notice.data : {}
          if (typeof data.id !== 'string') continue
          const avatar = data.avatar && typeof data.avatar === 'object'
            && data.avatar.kind === 'monogram'
            && typeof data.avatar.letter === 'string'
            && Number.isInteger(data.avatar.hue)
            ? { kind: 'monogram', letter: data.avatar.letter, hue: data.avatar.hue }
            : null
          patches.push({
            id: data.id,
            name: typeof data.name === 'string' && data.name.trim() !== '' ? data.name : null,
            label: typeof data.label === 'string' && data.label.trim() !== '' ? data.label : null,
            avatar,
          })
        }
      }
      return patches
    }

    function noticeText(t, notice) {
      const data = notice?.data && typeof notice.data === 'object' ? notice.data : {}
      if (notice?.code === 'teammate-created') {
        return t('notice.teammateCreated', { name: String(data.name ?? ''), label: String(data.label ?? '') })
      }
      if (notice?.code === 'teammate-create-failed') {
        return t('notice.teammateCreateFailed', { message: String(data.message ?? '') })
      }
      if (notice?.code === 'teammate-create-unavailable') return t('notice.teammateCreateUnavailable')
      if (notice?.code === 'teammate-updated') {
        return t('notice.teammateUpdated', { name: String(data.name ?? ''), label: String(data.label ?? '') })
      }
      if (notice?.code === 'teammate-update-failed') {
        return t('notice.teammateUpdateFailed', { message: String(data.message ?? '') })
      }
      if (notice?.code === 'teammate-update-unavailable') return t('notice.teammateUpdateUnavailable')
      if (notice?.code === 'delegation-mirror-busy') {
        return t('notice.delegationMirrorBusy', { name: String(data.name || data.id || '') })
      }
      if (notice?.code === 'delegation-mirror-failed') {
        return t('notice.delegationMirrorFailed', { name: String(data.name || data.id || ''), message: String(data.message ?? '') })
      }
      if (notice?.code === 'memory-retained') {
        const files = Array.isArray(data.files)
          ? data.files.filter((item) => typeof item === 'string' && item !== '')
          : []
        const namesOf = (list) => (Array.isArray(list)
          ? list
            .map((item) => (typeof item?.file === 'string' && item.file !== '' ? item.file : ''))
            .filter(Boolean)
          : [])
        const redacted = namesOf(data.redacted)
        const redactionFailed = namesOf(data.redactionFailed)
        const supersedeFailed = namesOf(data.supersedeFailed)
        const moreSuffix = (list, extra) => {
          const omitted = Math.max(0, list.length - 5) + (Number.isSafeInteger(extra) && extra > 0 ? extra : 0)
          return omitted > 0 ? ` (${t('notice.memoryRetainedMore', { count: omitted })})` : ''
        }
        let text = files.length === 0
          ? t('notice.memoryRetainedNone')
          : `${t('notice.memoryRetained', { files: files.slice(0, 5).join(', ') })}${moreSuffix(files, data.filesMore)}`
        if (redacted.length > 0) {
          text += ` ${t('notice.memoryRetainedRedacted', { files: redacted.slice(0, 5).join(', ') })}${moreSuffix(redacted, data.redactedMore)}`
        }
        if (redactionFailed.length > 0) {
          text += ` ${t('notice.memoryRetainedRedactionFailed', { files: redactionFailed.slice(0, 5).join(', ') })}${moreSuffix(redactionFailed, data.redactionFailedMore)}`
        }
        if (supersedeFailed.length > 0) {
          text += ` ${t('notice.memoryRetainedSupersedeFailed', { files: supersedeFailed.slice(0, 5).join(', ') })}${moreSuffix(supersedeFailed, data.supersedeFailedMore)}`
        }
        return text
      }
      if (notice?.code === 'memory-retain-failed') {
        return t('notice.memoryRetainFailed', { message: String(data.message ?? '') })
      }
      return ''
    }

    function sessionEntry(message, t) {
      const entry = {
        id: `session-${message.seq}`,
        at: message.at,
        text: message.text,
        ...(Array.isArray(message.attachments) && message.attachments.length > 0
          ? { attachments: message.attachments.map(({ id, name, size }) => ({ id, name, size })) }
          : {}),
      }
      if (message.role === 'user') {
        if (message.from === 'superagent') {
          return {
            ...entry,
            kind: 'delegation',
            ...(typeof message.fromName === 'string' && message.fromName.trim() !== ''
              ? { fromName: message.fromName.trim() }
              : {}),
          }
        }
        return {
          ...entry,
          kind: 'user',
          ...(message.origin === 'routine' ? { origin: 'routine' } : {}),
        }
      }
      if (message.role === 'bot') {
        const notices = Array.isArray(message.notices) ? message.notices : []
        const marker = typeof message.text === 'string' ? message.text.indexOf(APPROVAL_PARSE_ERROR) : -1
        if (marker !== -1) {
          const text = message.text.slice(0, marker).trim()
          return {
            ...entry,
            kind: 'bot',
            text: text ? `${text}\n\n${t('approval.parseError')}` : t('approval.parseError'),
            ...(notices.length === 0 ? {} : { notices }),
          }
        }
        return { ...entry, kind: 'bot', ...(notices.length === 0 ? {} : { notices }) }
      }
      const error = {
        ...entry,
        kind: 'error',
        code: message.code || 'E_INTERNAL',
        text: sessionErrorText(t, message.code, message.text),
      }
      if (message.code === 'E_WORKER_NO_REPLY' && typeof message.text === 'string' && message.text.trim()) {
        error.detail = message.text
      }
      return error
    }

    function snippetOf(text) {
      const value = String(text || '').trim()
      return value.length > 48 ? `${value.slice(0, 47)}…` : value
    }

    /** Plain first-line summary for the recent feed; strip common Markdown. */
    function receiptTitleOf(text) {
      const line = String(text || '')
        .split('\n')
        .map((value) => value.trim())
        .find((value) => value !== '') ?? ''
      const plain = line
        .replace(/!\[([^\]]*)\]\([^)]*\)/g, '$1')
        .replace(/\[([^\]]+)\]\([^)]*\)/g, '$1')
        .replace(/^[>\s]*[-*+]\s+/, '')
        .replace(/^[>\s]*#{1,6}\s+/, '')
        .replace(/[*_~\x60]/g, '')
        .replace(/\s+/g, ' ')
        .trim()
      return plain.length > 48 ? `${plain.slice(0, 47)}…` : plain
    }

    /** Receipts need a date, and an invalid timestamp must not become "now". */
    function receiptTimeOf(at) {
      const value = new Date(at)
      if (!at || Number.isNaN(value.getTime())) return ''
      const date = `${value.getFullYear()}-${String(value.getMonth() + 1).padStart(2, '0')}-${String(value.getDate()).padStart(2, '0')}`
      const time = `${String(value.getHours()).padStart(2, '0')}:${String(value.getMinutes()).padStart(2, '0')}`
      return `${date} ${time}`
    }

    /** Stable chronological order for merged history and optimistic messages. */
    function chronological(entries) {
      const timed = []
      const rest = []
      for (const entry of entries) {
        if (typeof entry.at === 'string' && entry.at !== '') timed.push(entry)
        else rest.push(entry)
      }
      timed.sort((a, b) => a.at.localeCompare(b.at))
      return [...timed, ...rest]
    }

    function applySession(bot, payload, t, { append = false, unread = false } = {}) {
      const incoming = Array.isArray(payload?.messages)
        ? payload.messages.map((message) => sessionEntry(message, t))
        : []
      const base = append
        ? [...bot.messages.filter((entry) => entry.kind !== 'working'), ...incoming]
        : incoming
      const seen = new Set()
      const merged = []
      for (const entry of base) {
        if (seen.has(entry.id)) continue
        seen.add(entry.id)
        merged.push(entry)
      }
      const messages = chronological(merged)
      for (const entry of bot.messages) {
        if (entry.kind !== 'approval' || seen.has(entry.id)) continue
        seen.add(entry.id)
        messages.push(entry)
      }
      const session = payload?.session ?? null
      if (sessionWorking(session)) messages.push({ id: `working-${bot.id}`, kind: 'working' })
      const last = [...messages].reverse().find((entry) => entry.kind === 'bot' || entry.kind === 'error' || entry.kind === 'user')
      return {
        ...bot,
        session,
        usage: payload?.usage ?? bot.usage ?? null,
        computer: session?.computer ?? bot.computer,
        sessionCursor: Number.isInteger(session?.lastSeq) ? session.lastSeq : bot.sessionCursor,
        historyLoaded: true,
        working: sessionWorking(session),
        attention: sessionWorking(session)
          ? 'working'
          : session?.state === 'failed' || session?.state === 'interrupted'
            ? 'needs'
            : unread ? 'unread' : null,
        snippet: last ? snippetOf(last.text) : '',
        snippetKey: last ? null : 'empty.snippet',
        time: last?.at ? timeOf(last.at) : sessionWorking(session) ? clock() : '',
        timeKey: null,
        messages,
      }
    }

    function appendSessionError(bot, text, code, { retryText } = {}) {
      const value = String(text || '').trim() || code
      const lastUser = retryText ?? ([...bot.messages].reverse()
        .find((entry) => entry.kind === 'user' && typeof entry.text === 'string')?.text ?? null)
      return {
        ...bot,
        working: false,
        attention: 'needs',
        snippet: snippetOf(value),
        snippetKey: null,
        time: clock(),
        timeKey: null,
        messages: [
          ...bot.messages.filter((entry) => entry.kind !== 'working'),
          {
            id: uid('error'),
            kind: 'error',
            at: new Date().toISOString(),
            code,
            text: value,
            ...(lastUser === null ? {} : { retryText: lastUser }),
          },
        ],
      }
    }

    /**
     * Real bots have no stored receipts; derive a compact recent feed from the
     * transcript so the details panel can show what the bot just did without a
     * new host RPC. Demo bots keep their scripted receipts.
     */
    function recentReceipts(bot) {
      if (bot.source !== 'real') return bot.receipts
      const messages = Array.isArray(bot.messages) ? bot.messages : []
      return chronological(messages
        .filter((entry) => (
          (entry.kind === 'bot' || entry.kind === 'error')
          && typeof entry.text === 'string'
          && entry.text.trim() !== ''
        )))
        .map((entry) => ({ entry, title: receiptTitleOf(entry.text) }))
        .filter((item) => item.title !== '')
        .slice(-3)
        .reverse()
        .map(({ entry, title }) => ({
          title,
          stateKey: entry.kind === 'error' ? 'receipt.failed' : 'receipt.done',
          meta: receiptTimeOf(entry.at),
        }))
    }

    function markdownBlocks(text) {
      const blocks = []
      let paragraph = []
      let list = []
      const flushParagraph = () => {
        if (!paragraph.length) return
        const value = paragraph.join(' ').trim()
        if (value) blocks.push({ type: 'p', text: value })
        paragraph = []
      }
      const flushList = () => {
        if (!list.length) return
        blocks.push({ type: 'ul', items: list })
        list = []
      }
      for (const line of String(text || '').split('\n')) {
        const item = /^\s*[-*]\s+(.*)$/.exec(line)
        if (item) {
          flushParagraph()
          list.push(item[1])
          continue
        }
        if (line.trim() === '') {
          flushParagraph()
          flushList()
          continue
        }
        flushList()
        paragraph.push(line.trim())
      }
      flushParagraph()
      flushList()
      return blocks
    }

    function inlineNodes(text, keyPrefix) {
      const nodes = []
      const re = /(\*\*([^*]+)\*\*|`([^`]+)`)/g
      let last = 0
      let match = re.exec(text)
      let index = 0
      while (match) {
        if (match.index > last) nodes.push(text.slice(last, match.index))
        if (match[2] != null) nodes.push(h('strong', { key: `${keyPrefix}-b${index}` }, match[2]))
        else nodes.push(h('code', { key: `${keyPrefix}-c${index}` }, match[3]))
        last = match.index + match[0].length
        index += 1
        match = re.exec(text)
      }
      if (last < text.length) nodes.push(text.slice(last))
      return nodes
    }

    function RichText({ text }) {
      return markdownBlocks(text).map((block, index) => {
        if (block.type === 'ul') {
          return h(
            'ul',
            { key: `ul${index}` },
            block.items.map((item, itemIndex) => h('li', { key: itemIndex }, inlineNodes(item, `i${index}-${itemIndex}`))),
          )
        }
        return h('p', { key: `p${index}` }, inlineNodes(block.text, `p${index}`))
      })
    }

    function seedBots() {
      return [
        {
          id: 'nora',
          nameKey: 'sample.nora.name',
          jobKey: 'sample.nora.job',
          attention: 'working',
          timeKey: 'sample.nora.time',
          snippetKey: 'sample.nora.snippet',
          messages: [
            { id: 'nora-u', kind: 'user', textKey: 'sample.nora.user' },
            { id: 'nora-d', kind: 'day', textKey: 'sample.nora.day' },
            { id: 'nora-b1', kind: 'bot', textKey: 'sample.nora.reply1' },
            { id: 'nora-c', kind: 'computer', titleKey: 'sample.nora.computerTitle', subKey: 'sample.nora.computerSub' },
            { id: 'nora-a', kind: 'approval', approvalId: 'nora-pub' },
            { id: 'nora-b2', kind: 'bot', textKey: 'sample.nora.reply2' },
          ],
          approvals: {
            'nora-pub': {
              id: 'nora-pub',
              titleKey: 'sample.nora.approvalTitle',
              metaKey: 'sample.nora.approvalMeta',
              state: 'pending',
              origin: 'chat',
              target: 'Feishu #weekly',
              risk: ['outside', 'irreversible'],
            },
          },
          receipts: [
            { titleKey: 'sample.nora.r1', stateKey: 'receipt.ready', metaKey: 'sample.nora.r1meta' },
            { titleKey: 'sample.nora.r2', stateKey: 'receipt.waiting', metaKey: 'sample.nora.r2meta' },
            { titleKey: 'sample.nora.r3', stateKey: 'receipt.done', metaKey: 'sample.nora.r3meta' },
          ],
          routines: [
            { titleKey: 'sample.routine.weekly', scheduleKey: 'sample.routine.weeklyWhen', on: true },
            { titleKey: 'sample.routine.inbox', scheduleKey: 'sample.routine.inboxWhen', on: true },
            { titleKey: 'sample.routine.standup', scheduleKey: 'sample.routine.standupWhen', on: false },
          ],
          library: [
            { group: 'today', titleKey: 'sample.nora.f1', badgeKey: 'sample.nora.f1badge', metaKey: 'sample.nora.f1meta' },
            { group: 'today', titleKey: 'sample.nora.f2', badgeKey: 'sample.nora.f2badge', metaKey: 'sample.nora.f2meta' },
            { group: 'week', titleKey: 'sample.nora.f3', badgeKey: 'sample.nora.f3badge', metaKey: 'sample.nora.f3meta' },
            { group: 'older', titleKey: 'sample.nora.f4', badgeKey: 'sample.nora.f4badge', metaKey: 'sample.nora.f4meta' },
          ],
        },
        {
          id: 'eli',
          nameKey: 'sample.eli.name',
          jobKey: 'sample.eli.job',
          attention: 'needs',
          timeKey: 'sample.eli.time',
          snippetKey: 'sample.eli.snippet',
          messages: [
            { id: 'eli-xd', kind: 'day', textKey: 'sample.eli.expiredDay' },
            { id: 'eli-x', kind: 'approval', approvalId: 'eli-expired' },
            { id: 'eli-d', kind: 'day', textKey: 'sample.eli.day' },
            { id: 'eli-b', kind: 'bot', textKey: 'sample.eli.reply' },
            { id: 'eli-a', kind: 'approval', approvalId: 'eli-pub' },
          ],
          approvals: {
            'eli-expired': {
              id: 'eli-expired',
              titleKey: 'sample.eli.expiredTitle',
              metaKey: 'sample.eli.expiredMeta',
              state: 'expired',
              origin: 'background',
              target: 'Feishu #weekly',
              risk: ['outside', 'irreversible'],
            },
            'eli-pub': {
              id: 'eli-pub',
              titleKey: 'sample.eli.approvalTitle',
              metaKey: 'sample.eli.approvalMeta',
              state: 'pending',
              expiresMin: 1,
              origin: 'background',
              target: 'Feishu #weekly',
              risk: ['outside', 'irreversible'],
            },
          },
          receipts: [
            { titleKey: 'sample.nora.r2', stateKey: 'receipt.waiting', metaKey: 'sample.eli.approvalMeta' },
          ],
          routines: [],
          library: [],
        },
        {
          id: 'june',
          nameKey: 'sample.june.name',
          jobKey: 'sample.june.job',
          attention: 'unread',
          timeKey: 'sample.june.time',
          snippetKey: 'sample.june.snippet',
          messages: [
            { id: 'june-d', kind: 'day', textKey: 'sample.june.day' },
            { id: 'june-b', kind: 'bot', textKey: 'sample.june.reply' },
          ],
          approvals: {},
          receipts: [
            { titleKey: 'sample.june.r1', stateKey: 'receipt.done', metaKey: 'sample.june.r1meta' },
          ],
          routines: [],
          library: [],
        },
      ]
    }

    function demoBots() {
      return seedBots().map((bot) => ({
        ...bot,
        sample: true,
        attention: null,
        snippet: undefined,
        snippetKey: 'preview.demoSnippet',
        time: '',
        timeKey: undefined,
        approvals: {},
        receipts: [],
        routines: [],
        messages: bot.messages.filter((entry) => entry.kind !== 'approval' && entry.kind !== 'computer'),
      }))
    }

    function createState() {
      return {
        screen: OPEN_SETUP ? 'setup' : 'chat',
        selectedId: DEMO_PREVIEW && !FIRST_RUN_PREVIEW ? 'nora' : null,
        demo: DEMO_PREVIEW && !FIRST_RUN_PREVIEW,
        tab: 'activity',
        computer: COMPUTER_PREVIEW,
        realOverview: null,
        realMachine: null,
        realError: '',
        workspaceBinding: false,
        primaryCreatedAt: null,
        primaryIntroSeen: false,
        rosterLoading: !DEMO_PREVIEW,
        rosterLoaded: DEMO_PREVIEW,
        rosterError: null,
        searchOpen: false,
        search: '',
        showArchived: false,
        contextMenu: null,
        editRequest: null,
        composer: '',
        attachments: [],
        uploading: false,
        flash: null,
        live: '',
        focusComposer: false,
        settingsTab: 'account',
        setupStep: 0,
        forceList: false,
        forceDetail: false,
        settings: {
          lowBalance: '10',
          lang: null,
          notifications: false,
        },
        bots: FIRST_RUN_PREVIEW ? [] : DEMO_PREVIEW ? demoBots() : [],
      }
    }

    const INTERNAL_FAILURE = /(?:internal:\s*)?fetch failed|ECONNREFUSED|Failed to fetch|network error/i
    function isInternalFailure(message) {
      return INTERNAL_FAILURE.test(String(message ?? ''))
    }

    function tickApprovals(state) {
      let changed = false
      const bots = state.bots.map((bot) => {
        let botChanged = false
        let botExpired = false
        const approvals = {}
        for (const [id, approval] of Object.entries(bot.approvals)) {
          if (approval.state !== 'pending' || !Number.isFinite(approval.expiresMin)) {
            approvals[id] = approval
            continue
          }
          const next = approval.expiresMin - 1
          approvals[id] = next <= 0
            ? { ...approval, state: 'expired', expiresMin: 0 }
            : { ...approval, expiresMin: next }
          botChanged = true
          if (next <= 0) botExpired = true
        }
        if (!botChanged) return bot
        changed = true
        const stillPending = Object.values(approvals).some((approval) => approval.state === 'pending')
        return {
          ...bot,
          approvals,
          attention: bot.attention === 'needs' && !stillPending ? null : bot.attention,
          snippet: botExpired && !stillPending ? null : bot.snippet,
          snippetKey: botExpired && !stillPending ? 'approval.expired' : bot.snippetKey,
          time: botExpired && !stillPending ? clock() : bot.time,
          timeKey: botExpired && !stillPending ? null : bot.timeKey,
        }
      })
      return changed ? { ...state, bots } : state
    }

    function botName(bot, t) {
      if (bot.primaryDefault) return t('primary.defaultName')
      return bot.name || t(bot.nameKey)
    }

    function botJob(bot, t) {
      if (bot.primaryDefault) return t('primary.defaultLabel')
      return bot.job || (bot.jobKey ? t(bot.jobKey) : '')
    }

    function botSnippet(bot, t) {
      if (bot.snippet) return bot.snippet
      if (bot.snippetKey) return t(bot.snippetKey)
      return ''
    }

    function botTime(bot, t) {
      if (bot.time) return bot.time
      if (bot.timeKey) return t(bot.timeKey)
      return ''
    }

    function attentionText(bot, t) {
      if (bot.attention === 'needs') return t('attention.needs')
      if (bot.attention === 'unread') return t('attention.unread')
      if (bot.attention === 'working') return t('attention.working')
      return ''
    }

    /** The visible phase label for a working bot. */
    function workingAction(t, progress) {
      const phase = typeof progress?.phase === 'string' ? progress.phase : ''
      if (phase === 'worker' || phase === 'summary') {
        const name = typeof progress.targetBotName === 'string' ? progress.targetBotName.trim() : ''
        return name ? t('chat.workingWith', { name }) : t('chat.working')
      }
      if (phase === 'thinking') return t('chat.phaseThinking')
      if (phase === 'tool') {
        const tool = typeof progress.tool === 'string' ? progress.tool.trim() : ''
        return tool ? t('chat.phaseTool', { tool }) : t('chat.working')
      }
      if (phase === 'problem') return t('chat.phaseProblem')
      if (phase === 'solving') return t('chat.phaseSolving')
      if (phase === 'writing') return t('chat.phaseWriting')
      return t('chat.working')
    }

    function textOf(entry, t) {
      if (entry.text) return entry.text
      if (entry.textKey) return t(entry.textKey)
      return ''
    }

    function fieldText(entry, t, keyName) {
      if (entry.text) return entry.text
      const key = entry[keyName]
      return key ? t(key) : ''
    }

    function useDshLang(ctx) {
      const locale = ctx?.get?.('locale') ?? ctx?.locale
      const read = () => {
        try {
          return String(locale?.getLocale?.()?.active ?? '')
        } catch {
          return ''
        }
      }
      const [id, setId] = useState(read)
      useEffect(() => {
        if (typeof locale?.subscribe !== 'function') return undefined
        return locale.subscribe(() => setId(read()))
      }, [locale])
      return id
    }

    function resolveLang(dshId, override) {
      const chosen = String(override || '').toLowerCase()
      if (chosen === 'zh' || chosen === 'en') return chosen
      const id = String(dshId || '').toLowerCase()
      if (id.startsWith('zh')) return 'zh'
      if (id.startsWith('en')) return 'en'
      return 'zh'
    }

    const ATTACHMENT_MAX_FILES = 5
    const ATTACHMENT_MAX_BYTES = 10 * 1024 * 1024
    const ATTACHMENT_MAX_TOTAL_BYTES = 25 * 1024 * 1024

    function formatAttachmentSize(size) {
      if (!Number.isFinite(size) || size < 0) return ''
      if (size < 1024) return `${size} B`
      if (size < 1024 * 1024) return `${(size / 1024).toFixed(1)} KiB`
      return `${(size / (1024 * 1024)).toFixed(1)} MiB`
    }

    function base64ToBytes(value) {
      const binary = atob(String(value ?? ''))
      const bytes = new Uint8Array(binary.length)
      for (let index = 0; index < binary.length; index += 1) bytes[index] = binary.charCodeAt(index)
      return bytes
    }

    function base64ToText(value) {
      return new TextDecoder().decode(base64ToBytes(value))
    }

    function libraryKind(name) {
      const lower = String(name).toLowerCase()
      if (/\.(png|jpe?g|gif|webp|bmp|svg)$/.test(lower)) return 'image'
      if (/\.(md|markdown|txt|json|csv|tsv|log|ya?ml|js|mjs|ts|tsx|jsx|py|sh|html|css|xml|toml)$/.test(lower)) return 'text'
      return 'other'
    }

    function libraryMime(name) {
      const lower = String(name).toLowerCase()
      if (lower.endsWith('.png')) return 'image/png'
      if (/\.jpe?g$/.test(lower)) return 'image/jpeg'
      if (lower.endsWith('.gif')) return 'image/gif'
      if (lower.endsWith('.webp')) return 'image/webp'
      if (lower.endsWith('.bmp')) return 'image/bmp'
      if (lower.endsWith('.svg')) return 'image/svg+xml'
      return 'application/octet-stream'
    }

    function downloadLibraryFile(file) {
      const bytes = base64ToBytes(file.data)
      const url = URL.createObjectURL(new Blob([bytes], { type: libraryMime(file.name) }))
      const link = document.createElement('a')
      link.href = url
      link.download = file.name
      document.body.appendChild(link)
      link.click()
      link.remove()
      setTimeout(() => URL.revokeObjectURL(url), 1000)
    }

    function downloadTextFile(name, text, mime = 'application/json') {
      const url = URL.createObjectURL(new Blob([text], { type: mime }))
      const link = document.createElement('a')
      link.href = url
      link.download = name
      document.body.appendChild(link)
      link.click()
      link.remove()
      setTimeout(() => URL.revokeObjectURL(url), 1000)
    }

    function useContainerWidth(ref) {
      const [width, setWidth] = useState(1280)
      useEffect(() => {
        const el = ref.current
        if (!el || typeof ResizeObserver !== 'function') return undefined
        const measure = () => setWidth(el.clientWidth || 1280)
        measure()
        const observer = new ResizeObserver(measure)
        observer.observe(el)
        return () => observer.disconnect()
      }, [ref])
      return width
    }

    function Mark() {
      return h(
        'svg',
        {
          className: 'rb-mark',
          width: 22,
          height: 22,
          viewBox: '0 0 32 32',
          'aria-hidden': 'true',
        },
        h('rect', { width: 32, height: 32, rx: 8, fill: '#003d9b' }),
        h(
          'g',
          {
            transform: 'translate(5 5) scale(0.9166)',
            fill: 'none',
            stroke: '#fff',
            strokeWidth: 2.2,
            strokeLinecap: 'round',
            strokeLinejoin: 'round',
          },
          MARK_PATHS.map((d) => h('path', { key: d, d })),
        ),
      )
    }

    function SearchIcon() {
      return h(
        'svg',
        { width: 15, height: 15, viewBox: '0 0 24 24', fill: 'none', stroke: 'currentColor', strokeWidth: 1.8, strokeLinecap: 'round', 'aria-hidden': 'true' },
        h('circle', { cx: 11, cy: 11, r: 7 }),
        h('path', { d: 'm16.5 16.5 4.5 4.5' }),
      )
    }

    function BackIcon() {
      return h(
        'svg',
        { width: 15, height: 15, viewBox: '0 0 24 24', fill: 'none', stroke: 'currentColor', strokeWidth: 1.8, strokeLinecap: 'round', strokeLinejoin: 'round', 'aria-hidden': 'true' },
        h('path', { d: 'M15 5 8 12l7 7' }),
      )
    }

    function GearIcon() {
      return h(
        'svg',
        { width: 15, height: 15, viewBox: '0 0 24 24', fill: 'none', stroke: 'currentColor', strokeWidth: 1.8, strokeLinecap: 'round', 'aria-hidden': 'true' },
        h('path', { d: 'M4 7h9M18 7h2M4 12h3M11 12h9M4 17h7M15 17h5' }),
        h('circle', { cx: 15, cy: 7, r: 2 }),
        h('circle', { cx: 9, cy: 12, r: 2 }),
        h('circle', { cx: 13, cy: 17, r: 2 }),
      )
    }

    function PinIcon() {
      return h(
        'svg',
        { width: 11, height: 11, viewBox: '0 0 24 24', fill: 'none', stroke: 'currentColor', strokeWidth: 1.8, strokeLinecap: 'round', strokeLinejoin: 'round', 'aria-hidden': 'true' },
        h('path', { d: 'M12 17v5' }),
        h('path', { d: 'M9 10.8V4h6v6.8l2 2.6H7l2-2.6Z' }),
      )
    }

    function Avatar({ size, name, avatar, text, className, state }) {
      return h(
        'div',
        {
          className: `rb-avatar rb-${size}${className ? ` ${className}` : ''}${state ? ` rb-state-${state}` : ''}`,
          style: avatarStyle(name, avatar),
          'aria-hidden': 'true',
        },
        text || avatarFor(name, avatar).letter,
      )
    }

    function lineParts(template, vars, boldKeys) {
      const nodes = []
      const re = /\{(\w+)\}/g
      let last = 0
      let index = 0
      let match = re.exec(template)
      while (match) {
        if (match.index > last) nodes.push(template.slice(last, match.index))
        const name = match[1]
        const value = vars && vars[name] != null ? String(vars[name]) : ''
        nodes.push(boldKeys.has(name) ? h('b', { key: `${name}${index}` }, value) : value)
        last = match.index + match[0].length
        index += 1
        match = re.exec(template)
      }
      if (last < template.length) nodes.push(template.slice(last))
      return nodes
    }

    function Toggle({ on, label, onClick, disabled = false }) {
      return h('button', {
        type: 'button',
        className: on ? 'rb-toggle rb-on' : 'rb-toggle',
        'aria-pressed': on ? 'true' : 'false',
        'aria-label': label,
        disabled,
        onClick,
      })
    }

    function BotFields({ t, name, job, instructions, avatar, onName, onJob, onInstructions }) {
      return h(
        'div',
        null,
        h(
          'div',
          { className: 'rb-line rb-mono' },
          h(Avatar, { size: 'new', name: name || t('newBot.defaultName'), avatar }),
          h('div', { className: 'rb-hint' }, t(avatar ? 'details.avatarHint' : 'newBot.monogramHint')),
        ),
        h(
          'div',
          { className: 'rb-stack' },
          h(
            'label',
            { className: 'rb-flabel' },
            t('newBot.name'),
            h('input', {
              className: 'rb-field',
              value: name,
              maxLength: 40,
              autoFocus: true,
              'aria-required': 'true',
              onChange: (event) => onName(event.target.value),
            }),
          ),
          h(
            'label',
            { className: 'rb-flabel' },
            t('newBot.job'),
            h('input', {
              className: 'rb-field',
              value: job,
              maxLength: 80,
              'aria-required': 'true',
              onChange: (event) => onJob(event.target.value),
            }),
          ),
          h(
            'label',
            { className: 'rb-flabel' },
            t('newBot.instructions'),
            h('textarea', {
              className: 'rb-field rb-area',
              rows: 4,
              value: instructions,
              placeholder: t('newBot.placeholder', { name: name || t('newBot.defaultName') }),
              onChange: (event) => onInstructions(event.target.value),
            }),
          ),
        ),
      )
    }

    const FOCUSABLE = 'button:not([disabled]), [href], input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])'

    /**
     * The Bots frame covers the DSH layout but is mounted inside its main panel.
     * Inert the covered sidebar/rightbar/bottom columns so keyboard and screen
     * readers cannot reach the hidden Harness shell. Overlay layers stay live
     * so DSH modals (z-index 20) can still take focus.
     */
    function shellSiblings(frame) {
      // frame -> main panel -> center column -> DSH layout frame. The DSH
      // sidebar, right bar and bottom row are siblings of the center column.
      const mainPanel = frame.closest('[class*="mainPanel"]') ?? frame.parentElement
      const center = mainPanel?.parentElement
      const shell = center?.parentElement
      if (!shell) return []
      return [...shell.children].filter((element) => {
        if (element === center || element.contains(frame)) return false
        if (element.matches('[class*="overlayLayer"]')) return false
        const z = Number(getComputedStyle(element).zIndex)
        return !(Number.isFinite(z) && z >= 10)
      })
    }

    function BotsApp({ ctx, workspaces = null }) {
      const [state, setState] = useState(createState)
      const [host, setHost] = useState({ status: 'checking' })
      const [hostAttempt, setHostAttempt] = useState(0)
      const [rosterAttempt, setRosterAttempt] = useState(0)
      const [desktop, setDesktop] = useState(null)
      const dshLang = useDshLang(ctx)
      const lang = resolveLang(dshLang, state.settings.lang)
      const attentionCount = state.bots.filter((bot) => (
        !bot.archived && (bot.attention === 'needs' || bot.attention === 'unread' || bot.unread)
      )).length

      useEffect(() => {
        const previous = document.title
        return () => { document.title = previous }
      }, [])
      useEffect(() => {
        document.title = attentionCount > 0 ? `(${attentionCount}) Rayrun Bot` : 'Rayrun Bot'
      }, [attentionCount])
      const t = makeT(lang === 'zh' ? ZH : EN)
      const frameRef = useRef(null)
      const searchRef = useRef(null)
      const searchToggleRef = useRef(null)
      const searchReturnRef = useRef(null)
      const searchWasOpen = useRef(false)
      const composerRef = useRef(null)
      const replyTimers = useRef(new Map())
      const sessionPolls = useRef(new Map())
      const selectedIdRef = useRef(state.selectedId)
      const returnFocusRef = useRef(null)
      const contextTriggerRef = useRef(null)
      const seenApprovals = useRef(new Set())
      const notificationsRef = useRef(false)
      const width = useContainerWidth(frameRef)

      useEffect(() => {
        notificationsRef.current = state.settings.notifications === true
      }, [state.settings.notifications])

      useEffect(() => {
        const frame = frameRef.current
        if (!frame) return undefined
        const targets = shellSiblings(frame)
        const saved = targets.map((element) => ({
          element,
          inert: element.inert,
          ariaHidden: element.getAttribute('aria-hidden'),
        }))
        for (const element of targets) {
          element.inert = true
          element.setAttribute('aria-hidden', 'true')
        }
        const active = document.activeElement
        if (active && targets.some((element) => element.contains(active))) {
          frame.querySelector(FOCUSABLE)?.focus()
        }
        return () => {
          for (const item of saved) {
            item.element.inert = item.inert
            if (item.ariaHidden === null) item.element.removeAttribute('aria-hidden')
            else item.element.setAttribute('aria-hidden', item.ariaHidden)
          }
        }
      }, [])

      useEffect(() => {
        selectedIdRef.current = state.selectedId
      }, [state.selectedId])

      useEffect(() => {
        const onKey = (event) => {
          if (event.key !== 'Escape') return
          setState((current) => {
            if (current.searchOpen) return { ...current, searchOpen: false, search: '' }
            if (current.screen !== 'chat') return { ...current, screen: 'chat', flash: null }
            return current
          })
        }
        document.addEventListener('keydown', onKey)
        return () => document.removeEventListener('keydown', onKey)
      }, [])

      useEffect(() => () => {
        for (const timer of replyTimers.current.values()) clearTimeout(timer)
        replyTimers.current.clear()
        for (const record of sessionPolls.current.values()) {
          record.cancelled = true
          if (record.timer) clearTimeout(record.timer)
        }
        sessionPolls.current.clear()
      }, [])

      useEffect(() => {
        const timer = setInterval(() => setState(tickApprovals), 60 * 1000)
        return () => clearInterval(timer)
      }, [])

      useEffect(() => {
        if (state.searchOpen) searchRef.current?.focus()
        else if (searchWasOpen.current) searchReturnRef.current?.focus()
        searchWasOpen.current = state.searchOpen
      }, [state.searchOpen])

      useEffect(() => {
        const pending = []
        for (const bot of state.bots) {
          for (const approval of Object.values(bot.approvals ?? {})) {
            if (approval.state === 'pending' && !seenApprovals.current.has(approval.id)) {
              pending.push({ approval, bot })
            }
            seenApprovals.current.add(approval.id)
          }
        }
        if (pending.length) {
          setState((current) => ({ ...current, live: t('approval.newPending', { count: pending.length }) }))
          const first = pending[0]
          notifyUser(
            botName(first.bot, t),
            t('approval.newPending', { count: pending.length }),
            `approvals-${first.approval.id}`,
          )
        }
      }, [state.bots])

      useEffect(() => {
        if (width >= 900 || !state.forceList || !state.forceDetail) return
        setState((current) => ({ ...current, forceDetail: false }))
      }, [width, state.forceList, state.forceDetail])

      useEffect(() => {
        if (!state.focusComposer || state.screen !== 'chat') return
        composerRef.current?.focus()
        setState((current) => ({ ...current, focusComposer: false }))
      }, [state.focusComposer, state.screen])

      useEffect(() => {
        if (state.screen !== 'chat') return
        if (state.focusComposer) {
          returnFocusRef.current = null
          return
        }
        const target = returnFocusRef.current
        if (!target) return
        returnFocusRef.current = null
        requestAnimationFrame(() => {
          if (target.isConnected) target.focus()
        })
      }, [state.screen, state.focusComposer])

      useEffect(() => {
        const controller = new AbortController()
        const run = async () => {
          setHost({ status: 'checking' })
          try {
            const response = await fetch('/plugins/rayrun-bots?action=health', {
              method: 'GET',
              mode: 'same-origin',
              credentials: 'same-origin',
              cache: 'no-store',
              headers: { Accept: 'application/json' },
              signal: controller.signal,
            })
            if (!response.ok) throw new Error(`health ${response.status}`)
            const body = await response.json()
            if (!body || body.ok !== true || body.plugin !== 'rayrun-bots') throw new Error('bad health envelope')
            setHost({
              status: 'loaded',
              version: String(body.version ?? ''),
              ready: body.ready === true,
              dependency: body.dependency ?? null,
              runtime: body.runtime ?? null,
            })
          } catch (error) {
            if (error?.name === 'AbortError') return
            setHost({ status: 'down' })
          }
        }
        run()
        return () => controller.abort()
      }, [hostAttempt])

      useEffect(() => {
        if (host.status !== 'loaded' || DEMO_PREVIEW) return undefined
        let cancelled = false
        setState((current) => ({ ...current, rosterLoading: true, rosterError: null }))
        void (async () => {
          try {
            const body = await hostRpc('bots.list')
            if (cancelled) return
            setState((current) => ({
              ...current,
              ...rosterState(current, body),
              rosterLoading: false,
              rosterLoaded: true,
              rosterError: null,
            }))
          } catch (error) {
            if (cancelled) return
            setState((current) => ({
              ...current,
              rosterLoading: false,
              rosterError: typeof error?.code === 'string' ? error.code : 'E_ROSTER_UNAVAILABLE',
            }))
          }
        })()
        return () => { cancelled = true }
      }, [host.status, rosterAttempt])

      const primaryBot = state.bots.find((bot) => bot.primary) || null
      const selected = state.bots.find((bot) => bot.id === state.selectedId)
        || primaryBot
        || state.bots.find((bot) => !bot.archived)
        || state.bots[0]
        || null
      const createdByName = state.bots.find((bot) => bot.primary)?.name ?? ''
      const rosterLoading = state.rosterLoading || host.status === 'checking'
      const rosterError = state.rosterError ?? (host.status === 'down' ? 'host_down' : null)
      const retryRoster = () => {
        if (host.status === 'down') setHostAttempt((n) => n + 1)
        setRosterAttempt((n) => n + 1)
      }
      const listOn = width >= 900 || state.forceList
      const detailOn = state.screen === 'chat' && (width >= 1120 || state.forceDetail)
      const columns = `${listOn ? '296px ' : ''}minmax(0,1fr)${detailOn ? ' 328px' : ''}`

      const patch = (partial) => setState((current) => ({ ...current, ...partial }))

      useEffect(() => {
        if (state.screen !== 'chat') return undefined
        let cancelled = false
        void (async () => {
          try {
            const overview = await rayRpc('overview')
            if (cancelled) return
            const machines = Array.isArray(overview.machines) ? overview.machines : []
            patch({ realOverview: overview, realMachine: pickMachine(machines) || null, realError: '' })
          } catch (error) {
            if (!cancelled) patch({ realError: String(error?.message ?? error) })
          }
        })()
        return () => {
          cancelled = true
        }
      }, [state.screen])

      const cloudHost = host.runtime?.name === 'rayrun-cloud-host'
      const realConfigured = state.realOverview?.connection?.configured === true
      const realBalanceCents = Number(state.realOverview?.balance?.balance_cents)
      const realBalance = Number.isFinite(realBalanceCents) ? realBalanceCents / 100 : NaN
      const dismissPrimaryIntro = async () => {
        try {
          await hostRpc('bots.dismissPrimaryIntro')
          setState((current) => ({ ...current, primaryIntroSeen: true }))
        } catch {
          flash(t('primary.introDismissFailed'))
        }
      }
      const machineCount = Array.isArray(state.realOverview?.machines)
        ? state.realOverview.machines.filter((machine) => machine?.status !== 'Terminated').length
        : 0
      const setupChecked = state.realOverview !== null || state.realError !== ''
      const primaryIntro = selected?.primary === true
        && selected.source === 'real'
        && state.primaryCreatedAt !== null
        && state.primaryIntroSeen !== true
      const setupMessageKey = selected?.primary === true && setupChecked
        ? (!realConfigured ? 'primary.setupConnect' : machineCount === 0 ? 'primary.setupComputer' : '')
        : ''
      const rosterFull = selected?.primary === true
        && selected.source === 'real'
        && state.bots.filter((bot) => !bot.primary).length > 8
      const workingBotId = typeof primaryBot?.session?.progress?.targetBotId === 'string'
        ? primaryBot.session.progress.targetBotId
        : null

      const openScreen = (screen) => {
        if (screen !== 'chat') {
          const active = document.activeElement
          if (active instanceof HTMLElement && active.closest('.rb-frame')) returnFocusRef.current = active
        }
        patch({ screen, flash: null, searchOpen: false })
      }

      const selectBot = (id) => {
        selectedIdRef.current = id
        const target = state.bots.find((bot) => bot.id === id)
        setState((current) => ({
          ...current,
          selectedId: id,
          attachments: current.selectedId === id ? current.attachments : [],
          screen: 'chat',
          tab: 'activity',
          forceList: false,
          flash: null,
          contextMenu: null,
          bots: current.bots.map((bot) => (bot.id === id
            ? {
              ...bot,
              attention: bot.attention === 'unread' ? null : bot.attention,
              unread: false,
              unreadAt: null,
            }
            : bot)),
        }))
        if (target?.unread) void hostRpc('bots.markRead', { id }).catch(() => null)
      }

      const updateBot = (id, fn) => {
        setState((current) => ({
          ...current,
          bots: current.bots.map((bot) => (bot.id === id ? fn(bot) : bot)),
        }))
      }

      const notifyUser = (title, body, tag) => {
        if (!notificationsRef.current || state.demo) return
        if (typeof Notification === 'undefined' || Notification.permission !== 'granted') return
        if (!document.hidden) return
        try {
          new Notification(title, { body: String(body || '').slice(0, 180), tag })
        } catch {
          // Notifications are best-effort; never fail a turn or approval.
        }
      }

      const startPolling = (botId, after) => {
        if (sessionPolls.current.has(botId)) return
        const record = { cancelled: false, timer: null, startedAt: Date.now() }
        sessionPolls.current.set(botId, record)
        let cursor = Number.isInteger(after) ? after : 0
        const stop = () => {
          record.cancelled = true
          if (record.timer) clearTimeout(record.timer)
          sessionPolls.current.delete(botId)
        }
        const tick = async () => {
          if (record.cancelled) return
          if (Date.now() - record.startedAt > SESSION_POLL_LIMIT_MS) {
            updateBot(botId, (bot) => appendSessionError(bot, t('chat.turnTimeout'), 'E_TURN_POLL_TIMEOUT'))
            setState((current) => ({ ...current, live: t('chat.turnTimeout') }))
            stop()
            return
          }
          try {
            const body = await hostRpc('session.history', { botId, after: cursor })
            if (record.cancelled) return
            const session = body.session
            if (Number.isInteger(session?.lastSeq)) cursor = Math.max(cursor, session.lastSeq)
            const lastBot = [...(body.messages ?? [])].reverse().find((message) => message.role === 'bot')
            updateBot(botId, (bot) => applySession(bot, body, t, {
              append: true,
              unread: Boolean(lastBot) && selectedIdRef.current !== botId,
            }))
            if (lastBot?.text) {
              setState((current) => ({ ...current, live: String(lastBot.text).slice(0, 200) }))
              const actor = state.bots.find((bot) => bot.id === botId)
              notifyUser(
                actor ? botName(actor, t) : botId,
                snippetOf(lastBot.text),
                `turn-${botId}-${lastBot.seq}`,
              )
            }
            if (sessionWorking(session)) {
              record.timer = setTimeout(tick, SESSION_POLL_MS)
              return
            }
            try {
              const roster = await hostRpc('bots.list')
              if (!record.cancelled) {
                setState((current) => (DEMO_PREVIEW ? current : {
                  ...current,
                  ...rosterState(current, roster),
                  rosterLoading: false,
                  rosterLoaded: true,
                  rosterError: null,
                }))
              }
            } catch {
              // The next selection or poll retries the roster.
            }
            stop()
          } catch (error) {
            if (record.cancelled) return
            const message = sessionErrorText(t, error?.code, t('chat.historyFailed'))
            updateBot(botId, (bot) => appendSessionError(bot, message, error?.code ?? 'E_INTERNAL'))
            setState((current) => ({ ...current, live: message }))
            stop()
          }
        }
        record.timer = setTimeout(tick, SESSION_POLL_MS)
      }

      useEffect(() => {
        if (!selected || selected.source !== 'real' || selected.historyLoaded || host.status !== 'loaded') {
          return undefined
        }
        let cancelled = false
        void (async () => {
          try {
            void hostRpc('routines.sync', { botId: selected.id }).catch(() => null)
            const [body, approvalBody] = await Promise.all([
              hostRpc('session.history', { botId: selected.id, tail: true }),
              hostRpc('approvals.list', { botId: selected.id }).catch(() => null),
            ])
            if (cancelled) return
            updateBot(selected.id, (bot) => {
              const next = bot.messages.length > 0
                ? { ...bot, historyLoaded: true }
                : applySession(bot, body, t)
              return approvalBody?.approvals ? applyApprovals(next, approvalBody.approvals, t) : next
            })
            if (sessionWorking(body.session)) startPolling(selected.id, body.session.lastSeq ?? 0)
            const patches = noticeRosterPatches(body.messages)
            if (patches.length > 0) {
              setState((current) => ({
                ...current,
                bots: current.bots.map((bot) => {
                  const patch = patches.find((item) => item.id === bot.id)
                  return patch === undefined ? bot : {
                    ...bot,
                    name: patch.name ?? bot.name,
                    job: patch.label ?? bot.job,
                    avatar: patch.avatar ?? bot.avatar,
                  }
                }),
              }))
            }
          } catch (error) {
            if (cancelled) return
            const message = sessionErrorText(t, error?.code, t('chat.historyFailed'))
            updateBot(selected.id, (bot) => appendSessionError(bot, message, error?.code ?? 'E_INTERNAL'))
          }
        })()
        return () => { cancelled = true }
      }, [selected?.id, selected?.source, selected?.historyLoaded, host.status])

      useEffect(() => {
        if (!selected || selected.source !== 'real' || host.status !== 'loaded') return undefined
        let cancelled = false
        let timer
        let running = false
        const load = async () => {
          if (running) return
          running = true
          try {
            await hostRpc('approvals.sync', { botId: selected.id }).catch(() => null)
            if (cancelled) return
            await hostRpc('routines.sync', { botId: selected.id }).catch(() => null)
            if (cancelled) return
            const [body, history] = await Promise.all([
              hostRpc('approvals.list', { botId: selected.id }),
              hostRpc('session.history', { botId: selected.id, tail: true }),
            ])
            if (cancelled) return
            updateBot(selected.id, (bot) => {
              const stillWorking = sessionWorking(history.session)
              if (bot.working || stillWorking) {
                const next = applyApprovals(bot, body.approvals, t)
                if (!history.session) return next
                // Keep local optimistic messages while a turn runs, but still
                // refresh the session so delegation progress reaches the UI.
                const workingId = `working-${next.id}`
                const withoutWorking = next.messages.filter((entry) => entry.id !== workingId)
                return {
                  ...next,
                  session: history.session,
                  working: stillWorking,
                  attention: stillWorking ? 'working' : next.attention,
                  messages: stillWorking
                    ? [...withoutWorking, { id: workingId, kind: 'working' }]
                    : withoutWorking,
                }
              }
              const next = applySession(bot, history, t, { append: true })
              return applyApprovals(next, body.approvals, t)
            })
            const patches = noticeRosterPatches(history.messages)
            if (patches.length > 0) {
              setState((current) => ({
                ...current,
                bots: current.bots.map((bot) => {
                  const patch = patches.find((item) => item.id === bot.id)
                  return patch === undefined ? bot : {
                    ...bot,
                    name: patch.name ?? bot.name,
                    job: patch.label ?? bot.job,
                    avatar: patch.avatar ?? bot.avatar,
                  }
                }),
              }))
            }
            try {
              const roster = await hostRpc('bots.list')
              if (!cancelled) {
                setState((current) => (DEMO_PREVIEW ? current : {
                  ...current,
                  ...rosterState(current, roster),
                  rosterLoading: false,
                  rosterLoaded: true,
                  rosterError: null,
                }))
              }
            } catch {
              // Keep the current roster; the next poll retries it.
            }
          } catch {
            // Keep polling: sync can fail while the machine sleeps or before
            // Rayrun is connected; a later tick retries.
          } finally {
            running = false
          }
        }
        timer = setInterval(load, 5000)
        void load()
        return () => {
          cancelled = true
          if (timer) clearInterval(timer)
        }
      }, [selected?.id, selected?.source, host.status])

      const attachFiles = (files) => {
        const input = Array.from(files ?? [])
        if (input.length === 0) return
        setState((current) => {
          const next = [...current.attachments]
          let total = next.reduce((sum, item) => sum + item.size, 0)
          let flash = null
          for (const file of input) {
            if (next.length >= ATTACHMENT_MAX_FILES) {
              flash = t('composer.tooManyFiles')
              break
            }
            if (!(file.size > 0)) {
              flash = t('composer.emptyFile', { name: file.name })
              continue
            }
            if (file.size > ATTACHMENT_MAX_BYTES) {
              flash = t('composer.fileTooLarge', { name: file.name })
              continue
            }
            if (total + file.size > ATTACHMENT_MAX_TOTAL_BYTES) {
              flash = t('composer.totalTooLarge')
              break
            }
            next.push({ key: uid('attach'), file, name: file.name, size: file.size })
            total += file.size
          }
          return { ...current, attachments: next, flash: flash ?? current.flash }
        })
      }
      const removeAttachment = (key) => {
        setState((current) => ({
          ...current,
          attachments: current.attachments.filter((item) => item.key !== key),
        }))
      }
      const send = (override) => {
        const text = typeof override === 'string' ? override.trim() : state.composer.trim()
        const draft = typeof override === 'string' || selected?.source !== 'real' ? [] : state.attachments
        if ((!text && draft.length === 0) || !selected || selected.working || selected.archived || state.uploading) return
        const botId = selected.id
        const workingId = uid('working')
        const userId = uid('user')
        const at = new Date().toISOString()
        const displayAttachments = draft.map((item) => ({ name: item.name, size: item.size }))
        const snippetText = text || displayAttachments.map((item) => item.name).join(', ')
        const snippet = snippetText.length > 48 ? `${snippetText.slice(0, 47)}…` : snippetText
        const showWorking = () => setState((current) => ({
          ...current,
          composer: typeof override === 'string' ? current.composer : '',
          attachments: typeof override === 'string' ? current.attachments : [],
          uploading: false,
          flash: null,
          live: t('chat.sending'),
          bots: current.bots.map((bot) => {
            if (bot.id !== botId) return bot
            return {
              ...bot,
              working: true,
              attention: 'working',
              snippet,
              snippetKey: null,
              time: clock(),
              timeKey: null,
              messages: [
                ...bot.messages,
                {
                  id: userId,
                  kind: 'user',
                  text,
                  at,
                  ...(displayAttachments.length === 0 ? {} : { attachments: displayAttachments }),
                },
                { id: workingId, kind: 'working' },
              ],
            }
          }),
        }))
        if (selected.source === 'real') {
          void (async () => {
            const attachmentIds = []
            let workingShown = false
            try {
              if (draft.length > 0) {
                setState((current) => ({ ...current, uploading: true, live: t('composer.uploading') }))
                for (const item of draft) {
                  const response = await fetch(
                    `/plugins/rayrun-bots/attachments?botId=${encodeURIComponent(botId)}&name=${encodeURIComponent(item.name)}`,
                    {
                      method: 'POST',
                      headers: { 'content-type': 'application/octet-stream' },
                      body: item.file,
                    },
                  )
                  const body = await response.json().catch(() => null)
                  if (!response.ok || body?.ok !== true || typeof body?.attachment?.id !== 'string') {
                    const error = new Error(body?.error?.message || t('composer.uploadFailed'))
                    error.code = body?.error?.code || 'E_ATTACHMENT_UPLOAD'
                    throw error
                  }
                  attachmentIds.push(body.attachment.id)
                }
              }
              showWorking()
              workingShown = true
              const body = await hostRpc('session.send', {
                botId,
                text,
                ...(attachmentIds.length === 0 ? {} : { attachmentIds }),
              })
              const cursor = Number.isInteger(body.message?.seq)
                ? body.message.seq
                : Number.isInteger(body.session?.lastSeq) ? body.session.lastSeq : 0
              const serverId = Number.isInteger(body.message?.seq) ? `session-${body.message.seq}` : null
              const serverAttachments = Array.isArray(body.message?.attachments) ? body.message.attachments : null
              updateBot(botId, (bot) => ({
                ...bot,
                session: body.session ?? bot.session,
                sessionCursor: cursor,
                historyLoaded: true,
                messages: serverId
                  ? bot.messages.map((entry) => (entry.id === userId
                    ? { ...entry, id: serverId, ...(serverAttachments === null ? {} : { attachments: serverAttachments }) }
                    : entry))
                  : bot.messages,
              }))
              startPolling(botId, cursor)
            } catch (error) {
              const message = sessionErrorText(
                t,
                error?.code,
                error?.code === 'E_ATTACHMENT_UPLOAD' ? t('composer.uploadFailed') : t('chat.sendFailed'),
              )
              if (workingShown) {
                updateBot(botId, (bot) => appendSessionError(bot, message, error?.code ?? 'E_INTERNAL', {
                  retryText: text || undefined,
                }))
              }
              setState((current) => ({
                ...current,
                uploading: false,
                live: message,
                flash: message,
                composer: current.composer || text,
                attachments: current.attachments.length > 0 ? current.attachments : draft,
              }))
            }
          })()
          return
        }
        showWorking()
        const timer = setTimeout(() => {
          replyTimers.current.delete(botId)
          setState((current) => ({
            ...current,
            live: t('chat.simulatedReply'),
            bots: current.bots.map((bot) => {
              if (bot.id !== botId) return bot
              const approvalId = uid('approval')
              return {
                ...bot,
                working: false,
                attention: 'needs',
                snippet: null,
                snippetKey: 'chat.simulatedSnippet',
                time: clock(),
                timeKey: null,
                messages: [
                  ...bot.messages.filter((entry) => entry.id !== workingId),
                  { id: uid('bot'), kind: 'bot', textKey: 'chat.simulatedReply' },
                  { id: uid('approval-card'), kind: 'approval', approvalId },
                ],
                approvals: {
                  ...bot.approvals,
                  [approvalId]: {
                    id: approvalId,
                    titleKey: 'chat.simulatedApprovalTitle',
                    metaKey: 'chat.simulatedApprovalMeta',
                    state: 'pending',
                    origin: 'chat',
                    targetKey: 'chat.simulatedTarget',
                    risk: ['outside', 'irreversible'],
                  },
                },
              }
            }),
          }))
        }, 1200)
        replyTimers.current.set(botId, timer)
      }

      const decide = (approvalId, decision) => {
        if (!selected) return
        const allowed = decision === 'allowed'
        const currentApproval = selected.approvals[approvalId]
        if (selected.source === 'real' && currentApproval?.real) {
          const botId = selected.id
          void (async () => {
            try {
              const body = await hostRpc('approvals.decide', {
                botId,
                id: approvalId,
                decision: allowed ? 'approve' : 'deny',
              })
              const approval = body.approval
                ? { ...body.approval, execution: body.execution ?? body.approval.execution }
                : null
              let sentence
              if (!allowed) sentence = t('approval.deniedReal')
              else if (body.execution?.state === 'done') sentence = t('approval.allowedReal')
              else if (body.execution?.state === 'refused') sentence = t('approval.executionRefused')
              else if (body.execution?.state === 'failed') sentence = t('approval.executionFailed')
              else sentence = t('approval.executionPending')
              updateBot(botId, (bot) => (approval ? applyApprovalResult(bot, approval, t) : bot))
              setState((current) => ({ ...current, flash: sentence, live: sentence }))
            } catch (error) {
              const message = sessionErrorText(t, error?.code, t('approval.executionFailed'))
              updateBot(botId, (bot) => appendSessionError(bot, message, error?.code ?? 'E_INTERNAL'))
              setState((current) => ({ ...current, flash: message, live: message }))
            }
          })()
          return
        }
        const sentence = t(allowed ? 'approval.allowedLocal' : 'approval.deniedLocal')
        const snippet = t(allowed ? 'approval.snippetAllowed' : 'approval.snippetDenied')
        setState((current) => ({
          ...current,
          flash: sentence,
          live: sentence,
          bots: current.bots.map((bot) => {
            if (bot.id !== selected.id) return bot
            const currentApproval = bot.approvals[approvalId]
            if (!currentApproval || currentApproval.state !== 'pending') return bot
            const approvals = { ...bot.approvals, [approvalId]: { ...currentApproval, state: decision } }
            const stillPending = Object.values(approvals).some((item) => item.state === 'pending')
            return {
              ...bot,
              approvals,
              attention: bot.attention === 'needs' && !stillPending ? null : bot.attention,
              snippet: stillPending ? bot.snippet : snippet,
              snippetKey: stillPending ? bot.snippetKey : null,
            }
          }),
        }))
      }

      const createBot = async (draft) => {
        const name = draft.name.trim()
        if (!name) return
        const duplicate = state.bots.find((bot) => bot.source === 'real'
          && !bot.archived
          && bot.name.trim().toLowerCase() === name.toLowerCase())
        if (duplicate) {
          const error = new Error(`A bot named ${name} already exists.`)
          error.code = 'E_BOT_EXISTS'
          throw error
        }
        const job = draft.job.trim()
        const instructions = draft.instructions.trim() || t('persona.template', { name, job: job || '…' })
        const before = new Set(state.bots.map((bot) => bot.id))
        try {
          const body = await hostRpc('bots.create', {
            name,
            label: job,
            instructions,
            ...(draft.workspaceId ? { workspaceId: draft.workspaceId } : {}),
          })
          const bot = body.bot
          if (!bot || typeof bot.id !== 'string') throw new Error('bots.create returned no bot')
          setState((current) => ({
            ...current,
            screen: 'chat',
            selectedId: bot.id,
            tab: 'activity',
            flash: null,
            focusComposer: true,
            bots: [...current.bots.filter((item) => item.source === 'real'), realBot(bot)].sort(rosterOrder),
          }))
        } catch (error) {
          // A create can commit on the host and still fail on the way back.
          // Re-read the roster and adopt the new bot instead of leaving an orphan.
          try {
            const roster = await hostRpc('bots.list')
            const fresh = (roster.bots || []).filter((bot) => !before.has(bot.id) && bot.deletedAt === undefined)
            const adopted = fresh.find((bot) => bot.name === name) ?? (fresh.length === 1 ? fresh[0] : null)
            if (adopted) {
              setState((current) => ({
                ...current,
                ...rosterState(current, roster),
                screen: 'chat',
                selectedId: adopted.id,
                tab: 'activity',
                flash: t('newBot.createdRecovered', { name: adopted.name }),
                live: t('newBot.createdRecovered', { name: adopted.name }),
                focusComposer: true,
              }))
              return
            }
            setState((current) => ({
              ...current,
              ...rosterState(current, roster),
              rosterLoading: false,
              rosterLoaded: true,
              rosterError: null,
            }))
          } catch {
            // Keep the original error; the normal roster poll retries.
          }
          throw error
        }
      }

      const savePrimary = async (draft) => {
        const primary = state.bots.find((bot) => bot.primary)
        if (!primary) {
          await createBot(draft)
          return
        }
        const name = draft.name.trim()
        if (!name) return
        const job = draft.job.trim()
        const instructions = draft.instructions.trim() || t('persona.template', { name, job: job || '…' })
        const body = await hostRpc('bots.update', { id: primary.id, patch: { name, label: job, instructions } })
        const bot = body.bot
        if (!bot || typeof bot.id !== 'string') throw new Error('bots.update returned no bot')
        setState((current) => ({
          ...current,
          screen: 'chat',
          selectedId: primary.id,
          flash: null,
          focusComposer: true,
          bots: current.bots.map((item) => item.id === primary.id
            ? {
              ...item,
              name: bot.name,
              job: bot.label,
              instructions: typeof bot.instructions === 'string' ? bot.instructions : item.instructions,
              primaryDefault: item.primaryDefault
                && bot.name === 'Superagent'
                && bot.label === 'Coordinates your bots',
            }
            : item),
        }))
      }

      const saveBot = async (bot, draft) => {
        const name = draft.name.trim()
        const job = draft.job.trim()
        if (!name || !job) throw new Error(t('details.editRequired'))
        const avatar = draft.avatar && typeof draft.avatar === 'object'
          ? { kind: 'monogram', letter: String(draft.avatar.letter ?? '').trim(), hue: Number(draft.avatar.hue) }
          : undefined
        const body = await hostRpc('bots.update', {
          id: bot.id,
          patch: {
            name,
            label: job,
            instructions: draft.instructions.trim(),
            ...(avatar === undefined ? {} : { avatar }),
          },
        })
        const updated = body.bot
        if (!updated || updated.id !== bot.id) throw new Error('bots.update returned no bot')
        setState((current) => ({
          ...current,
          bots: current.bots.map((item) => item.id === bot.id
            ? {
              ...item,
              name: updated.name,
              job: updated.label,
              avatar: updated.avatar ?? item.avatar,
              instructions: updated.instructions,
              createdBy: updated.createdBy ?? item.createdBy,
              reason: updated.reason ?? item.reason,
            }
            : item),
          flash: t('details.edited', { name: updated.name }),
          live: t('details.edited', { name: updated.name }),
        }))
        void hostRpc('routines.sync', { botId: bot.id }).catch(() => null)
      }

      const bindWorkspace = async (bot, workspaceId) => {
        const body = await hostRpc('bots.update', { id: bot.id, workspaceId })
        const updated = body.bot
        if (!updated || typeof updated.id !== 'string') throw new Error('bots.update returned no bot')
        setState((current) => ({
          ...current,
          bots: current.bots.map((item) => item.id === bot.id
            ? {
              ...item,
              workspace: updated.workspace ?? null,
              workspaceStale: updated.stale === true,
            }
            : item),
        }))
      }

      const archiveBot = async (bot) => {
        if (bot.source !== 'real' || bot.primary) return
        const name = botName(bot, t)
        if (!window.confirm(t('details.archiveConfirm', { name }))) return
        try {
          const body = await hostRpc('bots.archive', { id: bot.id })
          setState((current) => {
            const bots = current.bots.map((item) => item.id === bot.id
              ? { ...item, archived: true, archivedAt: body.bot?.deletedAt ?? item.archivedAt ?? null }
              : item)
            const selectedId = current.selectedId === bot.id
              ? (bots.find((item) => item.primary)?.id ?? bots.find((item) => !item.archived)?.id ?? null)
              : current.selectedId
            return {
              ...current,
              bots,
              selectedId,
              flash: t('details.archivedFlash', { name }),
              live: t('details.archivedFlash', { name }),
            }
          })
          void hostRpc('routines.sync', { botId: bot.id }).catch(() => null)
        } catch (error) {
          flash(t('details.archiveFailed', { name, message: String(error?.message ?? error) }))
        }
      }

      const restoreBot = async (bot) => {
        if (bot.source !== 'real') return
        const name = botName(bot, t)
        try {
          await hostRpc('bots.restore', { id: bot.id })
          setState((current) => ({
            ...current,
            bots: current.bots.map((item) => item.id === bot.id
              ? { ...item, archived: false, archivedAt: null }
              : item),
            flash: t('details.restored', { name }),
            live: t('details.restored', { name }),
          }))
          void hostRpc('routines.sync', { botId: bot.id }).catch(() => null)
        } catch (error) {
          flash(t('details.restoreFailed', { name, message: String(error?.message ?? error) }))
        }
      }

      const deleteBot = async (bot) => {
        if (bot.source !== 'real' || bot.primary) return
        const name = botName(bot, t)
        if (!window.confirm(t(bot.archived ? 'details.deletePermanentlyConfirm' : 'details.deleteConfirm', { name }))) return
        try {
          await hostRpc('bots.delete', { id: bot.id })
          setState((current) => {
            const bots = current.bots.filter((item) => item.id !== bot.id)
            const selectedId = current.selectedId === bot.id
              ? (bots.find((item) => item.primary)?.id ?? bots[0]?.id ?? null)
              : current.selectedId
            return {
              ...current,
              bots,
              selectedId,
              flash: t('details.deleted', { name }),
              live: t('details.deleted', { name }),
            }
          })
        } catch (error) {
          flash(t('details.deleteFailed', { name, message: String(error?.message ?? error) }))
        }
      }

      const flash = (text) => patch({ flash: text, live: text })

      const openContextMenu = (bot, event) => {
        if (!bot || bot.primary || bot.archived) return
        event.preventDefault()
        event.stopPropagation()
        contextTriggerRef.current = event.currentTarget instanceof HTMLElement ? event.currentTarget : document.activeElement
        setState((current) => ({
          ...current,
          contextMenu: { botId: bot.id, x: event.clientX, y: event.clientY },
        }))
      }

      const closeContextMenu = () => setState((current) => ({ ...current, contextMenu: null }))

      const setBotFlags = (id, next) => setState((current) => ({
        ...current,
        bots: current.bots.map((bot) => (bot.id === id ? { ...bot, ...next } : bot)).sort(rosterOrder),
      }))

      const contextAction = async (action) => {
        const menu = state.contextMenu
        if (!menu) return
        const bot = state.bots.find((item) => item.id === menu.botId)
        setState((current) => ({ ...current, contextMenu: null }))
        if (!bot) return
        if (action === 'pin' || action === 'unpin') {
          try {
            const body = await hostRpc(action === 'pin' ? 'bots.pin' : 'bots.unpin', { id: bot.id })
            setBotFlags(bot.id, {
              pinned: body.bot?.pinnedAt !== undefined,
              pinnedAt: body.bot?.pinnedAt ?? null,
            })
            flash(t(action === 'pin' ? 'context.pinned' : 'context.unpinned', { name: bot.name }))
          } catch (error) {
            flash(t('context.actionFailed', { message: String(error?.message ?? error) }))
          }
          return
        }
        if (action === 'unread' || action === 'read') {
          try {
            const body = await hostRpc(action === 'unread' ? 'bots.markUnread' : 'bots.markRead', { id: bot.id })
            setBotFlags(bot.id, {
              unread: body.bot?.unreadAt !== undefined,
              unreadAt: body.bot?.unreadAt ?? null,
            })
            flash(t(action === 'unread' ? 'context.markedUnread' : 'context.markedRead'))
          } catch (error) {
            flash(t('context.actionFailed', { message: String(error?.message ?? error) }))
          }
          return
        }
        if (action === 'rename') {
          setState((current) => ({
            ...current,
            selectedId: bot.id,
            screen: 'chat',
            tab: 'activity',
            forceDetail: true,
            editRequest: { botId: bot.id, nonce: Date.now() },
          }))
          return
        }
        if (action === 'copyId') {
          const id = typeof bot.session?.sessionId === 'string' ? bot.session.sessionId : bot.id
          flash(t(await copyText(id) ? 'context.copied' : 'context.copyFailed'))
          return
        }
        if (action === 'hide') {
          await archiveBot(bot)
          return
        }
        if (action === 'delete') await deleteBot(bot)
      }

      const toggleRoutine = async (bot, index) => {
        const routine = bot.routines[index]
        if (!routine) return
        if (bot.source !== 'real') {
          updateBot(bot.id, (current) => ({
            ...current,
            routines: current.routines.map((item, routineIndex) => (
              routineIndex === index ? { ...item, on: !item.on } : item
            )),
          }))
          return
        }
        try {
          const body = await hostRpc('routines.update', {
            botId: bot.id,
            id: routine.id,
            patch: { enabled: !routine.on },
          })
          updateBot(bot.id, (current) => ({ ...current, routines: realRoutines(body.routines) }))
        } catch (error) {
          flash(t('routine.updateFailed', { message: String(error?.message ?? error) }))
        }
      }

      const createRoutine = async (bot, draft) => {
        const body = await hostRpc('routines.create', {
          botId: bot.id,
          title: draft.title,
          prompt: draft.prompt,
          everyMinutes: draft.everyMinutes,
        })
        updateBot(bot.id, (current) => ({ ...current, routines: realRoutines(body.routines) }))
      }

      const removeRoutine = async (bot, index) => {
        const routine = bot.routines[index]
        if (!routine) return
        try {
          const body = await hostRpc('routines.remove', { botId: bot.id, id: routine.id })
          updateBot(bot.id, (current) => ({ ...current, routines: realRoutines(body.routines) }))
        } catch (error) {
          flash(t('routine.removeFailed', { message: String(error?.message ?? error) }))
        }
      }

      const machineIn = (machines, bot) => {
        const name = bot?.computer
        if (!name) return null
        return machines.find((item) => item.name === name || item.id === name) ?? null
      }
      const machineFor = (bot) => machineIn(
        Array.isArray(state.realOverview?.machines) ? state.realOverview.machines : [],
        bot,
      )

      const desktopLink = (value) => {
        try {
          const url = new URL(String(value ?? ''))
          return url.protocol === 'https:' || url.protocol === 'http:' ? url.href : ''
        } catch {
          return ''
        }
      }

      const openComputer = async () => {
        let win = null
        try {
          win = window.open('', '_blank')
        } catch {
          win = null
        }
        if (win) win.opener = null
        const closeWindow = () => {
          if (win && !win.closed) win.close()
        }
        try {
          const overview = await rayRpc('overview')
          if (overview.connection?.configured !== true) {
            closeWindow()
            flash(t('computer.connectFirst'))
            return
          }
          const machines = Array.isArray(overview.machines) ? overview.machines : []
          const selectedMachine = machineIn(machines, selected)
          patch({ realOverview: overview, realMachine: selectedMachine || null, realError: '' })
          let machine = selectedMachine
          if (!machine) {
            closeWindow()
            flash(t('computer.noMachine'))
            return
          }
          if (machine.status !== 'Running') {
            flash(t('computer.starting'))
            await rayRpc('machine.action', {
              id: machine.id,
              verb: machine.status === 'Paused' ? 'resume' : 'start',
            })
            for (let i = 0; i < 40; i += 1) {
              await new Promise((resolve) => setTimeout(resolve, 1500))
              machine = (await rayRpc('machine.get', { id: machine.id })).machine
              if (machine?.status === 'Running') break
            }
          }
          if (machine?.status !== 'Running') {
            closeWindow()
            flash(t('computer.startTimeout'))
            return
          }
          patch({ realMachine: machine })
          await rayRpc('machine.desktopRepair', { id: machine.id }).catch(() => {})
          const url = desktopLink(machine.desktop_url)
          if (!url) {
            closeWindow()
            flash(t('computer.noDesktop'))
            return
          }
          const password = await rayRpc('machine.password', { id: machine.id })
          const result = password.result ?? {}
          const secret = [result.stdout, result.stderr].filter(Boolean).join('\n').trim()
          const opened = Boolean(win) && !win.closed
          if (opened) win.location = url
          setDesktop({ url, password: secret, copied: false, blocked: !opened })
          flash(opened ? t('computer.opened') : t('computer.popupBlocked'))
        } catch (error) {
          closeWindow()
          const detail = String(error?.message ?? error)
          flash(/token_required|unauthorized/i.test(detail)
            ? t('computer.connectFirst')
            : t('computer.openFailed', { message: detail }))
        }
      }

      const stopComputer = async () => {
        const machine = machineFor(selected)
        if (!machine?.id) {
          flash(t('computer.noMachineShort'))
          return
        }
        if (machine.status !== 'Running') return
        try {
          flash(t('computer.stopping'))
          const result = await rayRpc('machine.action', { id: machine.id, verb: 'stop' })
          let next = result?.machine ?? machine
          for (let i = 0; i < 20; i += 1) {
            await new Promise((resolve) => setTimeout(resolve, 1500))
            next = (await rayRpc('machine.get', { id: machine.id })).machine ?? next
            if (next?.status !== 'Running' && next?.status !== 'Stopping') break
          }
          patch({ realMachine: next })
          const overview = await rayRpc('overview').catch(() => null)
          if (overview) patch({ realOverview: overview })
          if (next?.status === 'Running' || next?.status === 'Stopping') flash(t('computer.stopTimeout'))
          else flash(t('computer.stopped'))
        } catch (error) {
          const detail = String(error?.message ?? error)
          flash(/token_required|unauthorized/i.test(detail)
            ? t('computer.connectFirst')
            : t('computer.stopFailed', { message: detail }))
        }
      }

      const catalog = lang === 'zh' ? ZH : EN
      const balance = Number.isFinite(realBalance) ? realBalance : moneyNumber(t('usage.sampleBalance'))
      const threshold = moneyNumber(state.settings.lowBalance)
      const low = LOW_BALANCE_PREVIEW
        || (realConfigured && Number.isFinite(realBalance) && Number.isFinite(threshold) && realBalance < threshold)

      const query = state.search.trim().toLowerCase()
      const rows = state.bots.filter((bot) => {
        if (bot.primary) return false
        if (bot.archived && !state.showArchived) return false
        if (!query) return true
        const hay = `${botName(bot, t)} ${botJob(bot, t)} ${botSnippet(bot, t)}`.toLowerCase()
        return hay.includes(query)
      })
      const archivedCount = state.bots.filter((bot) => bot.archived).length

      const center = renderCenter({
        state,
        t,
        lang,
        selected,
        primaryIntro,
        setupMessageKey,
        rosterFull,
        onDismissPrimaryIntro: dismissPrimaryIntro,
        low,
        onComposer: (composer) => patch({ composer }),
        onSend: send,
        attachments: state.attachments,
        uploading: state.uploading,
        onAttach: attachFiles,
        onRemoveAttachment: removeAttachment,
        onDecide: decide,
        onContinue: () => send(t('approval.continuePrompt')),
        onView: () => flash(t('computer.desktopLater')),
        machine: machineFor(selected),
        workspaces,
        onBindWorkspace: bindWorkspace,
        onStop: stopComputer,
        onCreate: createBot,
        onNew: () => openScreen('newbot'),
        primary: state.bots.find((bot) => bot.primary) || null,
        onSavePrimary: savePrimary,
        onScreen: openScreen,
        onSetupStep: (setupStep) => patch({ setupStep }),
        onFlash: flash,
        onSettings: (partial) => {
          let next = partial
          if (partial?.lang === 'zh' || partial?.lang === 'en') {
            try {
              const locale = ctx?.get?.('locale') ?? ctx?.locale
              if (typeof locale?.setLocale === 'function') {
                locale.setLocale(partial.lang)
                // DSH owns the persisted preference; follow it instead of
                // pinning a session-only override.
                next = { ...partial, lang: null }
              }
            } catch {
              // Keep the in-memory language when DSH cannot persist the choice.
            }
          }
          setState((current) => ({ ...current, settings: { ...current.settings, ...next } }))
        },
        onSettingsTab: (settingsTab) => patch({ settingsTab }),
        catalog,
        width,
        composerRef,
        host,
        rosterLoading,
        rosterError,
        onRetryRoster: retryRoster,
        onRetryHost: () => setHostAttempt((n) => n + 1),
        onToggleList: () => patch({
          forceList: !state.forceList,
          ...(!state.forceList && width < 900 ? { forceDetail: false } : {}),
        }),
        onToggleDetail: () => patch({
          forceDetail: !state.forceDetail,
          ...(!state.forceDetail && width < 900 ? { forceList: false } : {}),
        }),
      })

      return h(
        'div',
        { className: 'rb-frame', ref: frameRef, id: 'rayrun-bots-root' },
        h('style', null, CSS),
        h('p', { className: 'rb-sr' }, state.demo ? t('notice.preview') : t('notice.cloud')),
        h('div', { className: 'rb-sr', 'aria-live': 'polite' }, state.live),
        h(
          'div',
          { className: 'rb-app', style: { gridTemplateColumns: columns } },
          listOn ? h(ChatList, {
            t,
            state,
            rows,
            selected,
            primary: primaryBot,
            activeId: selected?.id ?? null,
            searchRef,
            low,
            connected: realConfigured,
            balance: realConfigured ? balanceText(state.realOverview?.balance) : null,
            rosterLoading,
            rosterError,
            workingBotId,
            showArchived: state.showArchived,
            archivedCount,
            hideBack: APP_SHELL,
            onToggleArchived: () => patch({ showArchived: !state.showArchived }),
            onRetryRoster: retryRoster,
            searchButtonRef: searchToggleRef,
            onSearchToggle: () => {
              if (!state.searchOpen) searchReturnRef.current = searchToggleRef.current
              patch({ searchOpen: !state.searchOpen, search: state.searchOpen ? '' : state.search })
            },
            onSearch: (search) => patch({ search }),
            onSelect: selectBot,
            onContextMenu: openContextMenu,
            onNew: () => openScreen('newbot'),
            onSettings: () => openScreen('settings'),
            onSetup: () => {
              patch({ screen: 'setup', setupStep: 0, flash: null, searchOpen: false })
            },
            onBackToHarness: () => {
              try {
                const layout = ctx.get?.('layout') ?? ctx.layout
                layout?.selectPanel?.(null)
              } catch (error) {
                ctx.logger?.warn?.(`dsh-rayrun-bots: could not return to DeepSeek Harness: ${String(error?.message ?? error)}`)
              }
            },
          }) : null,
          center,
          detailOn && selected ? h(Details, {
            t,
            catalog,
            bot: selected,
            createdByName,
            tab: state.tab,
            onTab: (tab) => patch({ tab }),
            computer: state.computer,
            cloudHost,
            machine: machineFor(selected),
            configured: realConfigured,
            overview: state.realOverview,
            usageError: state.realError,
            usagePreview: DEMO_PREVIEW || LOW_BALANCE_PREVIEW,
            low,
            onToggleRoutine: (index) => toggleRoutine(selected, index),
            onCreateRoutine: (draft) => createRoutine(selected, draft),
            onRemoveRoutine: (index) => removeRoutine(selected, index),
            onComputer: openComputer,
            onStop: stopComputer,
            workspaces: workspaces ?? null,
            workspaceBinding: state.workspaceBinding === true,
            onBindWorkspace: bindWorkspace,
            onSaveBot: saveBot,
            onArchive: archiveBot,
            onRestore: restoreBot,
            onDelete: deleteBot,
            onFlash: flash,
            editRequest: state.editRequest,
            onEditRequestHandled: () => setState((current) => ({ ...current, editRequest: null })),
          }) : null,
        ),
        state.contextMenu ? h(ContextMenu, {
          t,
          menu: state.contextMenu,
          bot: state.bots.find((bot) => bot.id === state.contextMenu.botId) ?? null,
          onClose: closeContextMenu,
          onAction: contextAction,
          onRestoreFocus: () => contextTriggerRef.current?.focus?.(),
        }) : null,
        desktop ? h(
          'div',
          { className: 'rb-desktop-toast', role: 'status' },
          h('h3', null, t('computer.passwordTitle')),
          h('p', null, desktop.blocked ? t('computer.popupBlocked') : t('computer.passwordBody')),
          h('code', null, desktop.password || t('computer.passwordEmpty')),
          h(
            'div',
            { className: 'rb-line' },
            desktop.url ? h('a', {
              className: 'rb-btn',
              href: desktop.url,
              target: '_blank',
              rel: 'noopener noreferrer',
              style: { textDecoration: 'none' },
            }, t('computer.openDesktop')) : null,
            h('button', {
              type: 'button',
              className: 'rb-btn',
              disabled: !desktop.password,
              onClick: async () => {
                try {
                  await navigator.clipboard.writeText(desktop.password)
                  setDesktop({ ...desktop, copied: true })
                } catch {
                  flash(t('computer.copyFailed'))
                }
              },
            }, desktop.copied ? t('computer.copied') : t('computer.copy')),
            h('button', { type: 'button', className: 'rb-btn rb-ghost', onClick: () => setDesktop(null) }, t('computer.close')),
          ),
        ) : null,
      )
    }

    function ContextMenu({ t, menu, bot, onClose, onAction, onRestoreFocus }) {
      const ref = useRef(null)
      useEffect(() => {
        ref.current?.querySelector('[role="menuitem"]')?.focus()
      }, [])
      useEffect(() => {
        const onPointer = (event) => {
          if (ref.current && !ref.current.contains(event.target)) onClose()
        }
        const onKey = (event) => {
          if (event.key !== 'Escape') return
          onClose()
          onRestoreFocus?.()
        }
        document.addEventListener('mousedown', onPointer)
        document.addEventListener('keydown', onKey)
        return () => {
          document.removeEventListener('mousedown', onPointer)
          document.removeEventListener('keydown', onKey)
        }
      }, [onClose, onRestoreFocus])
      if (!bot) return null
      const move = (delta) => {
        const items = [...(ref.current?.querySelectorAll('[role="menuitem"]') ?? [])]
        if (!items.length) return
        const index = items.indexOf(document.activeElement)
        const next = items[(index + delta + items.length) % items.length]
        next?.focus()
      }
      const onMenuKey = (event) => {
        if (event.key === 'ArrowDown') {
          event.preventDefault()
          move(1)
        } else if (event.key === 'ArrowUp') {
          event.preventDefault()
          move(-1)
        } else if (event.key === 'Home' || event.key === 'End') {
          event.preventDefault()
          const items = [...(ref.current?.querySelectorAll('[role="menuitem"]') ?? [])]
          items[event.key === 'Home' ? 0 : items.length - 1]?.focus()
        } else if (event.key === 'Escape') {
          event.preventDefault()
          onClose()
          onRestoreFocus?.()
        } else if (event.key === 'Tab') {
          onClose()
        }
      }
      const items = [
        { key: bot.pinned ? 'unpin' : 'pin', label: t(bot.pinned ? 'context.unpin' : 'context.pin') },
        { key: bot.unread ? 'read' : 'unread', label: t(bot.unread ? 'context.markRead' : 'context.markUnread') },
        { key: 'rename', label: t('context.rename') },
        { key: 'copyId', label: t('context.copyId') },
        { key: 'hide', label: t('context.hide'), separator: true },
        { key: 'delete', label: t('context.delete'), danger: true },
      ]
      const left = Math.max(8, Math.min(menu.x, (window.innerWidth || 0) - 232))
      const top = Math.max(8, Math.min(menu.y, (window.innerHeight || 0) - 280))
      return h(
        'div',
        {
          className: 'rb-context',
          style: { left, top },
          role: 'menu',
          'aria-label': t('context.menu'),
          ref,
          onKeyDown: onMenuKey,
          onContextMenu: (event) => event.preventDefault(),
        },
        items.map((item) => [
          item.separator ? h('div', { key: `${item.key}-sep`, className: 'rb-context-sep' }) : null,
          h(
            'button',
            {
              key: item.key,
              type: 'button',
              role: 'menuitem',
              tabIndex: -1,
              className: item.danger ? 'rb-context-item rb-context-danger' : 'rb-context-item',
              onClick: () => {
                onRestoreFocus?.()
                onAction(item.key)
              },
            },
            item.label,
          ),
        ]),
      )
    }

    function ChatList({ t, state, rows, selected, primary = null, activeId = null, searchRef, searchButtonRef, low, connected, balance, rosterLoading, rosterError, workingBotId = null, showArchived = false, archivedCount = 0, hideBack = false, onToggleArchived, onRetryRoster, onSearchToggle, onSearch, onSelect, onContextMenu, onNew, onSettings, onSetup, onBackToHarness }) {
      const userName = state.demo ? t('sample.user.name') : t('user.you')
      const userInitials = state.demo ? t('sample.user.initials') : t('user.youInitials')
      const setupLabel = !connected || state.bots.length === 0 ? t('setup.open') : t('sample.user.foot', { balance })
      const current = primary || selected
      const currentAttention = current?.id === workingBotId
        ? t('attention.working')
        : (current ? attentionText(current, t) : '')
      return h(
        'aside',
        { className: 'rb-list', 'aria-label': t('panel.label') },
        h(
          'div',
          { className: 'rb-list-top' },
          h('div', { className: 'rb-brand' }, h(Mark), h('span', null, t('brand')), state.demo ? h('span', { className: 'rb-preview-pill' }, t('preview.demoBadge')) : null),
          h(
            'div',
            { className: 'rb-tools' },
            hideBack ? null : h('button', { type: 'button', className: 'rb-icon', title: t('list.backToHarness'), 'aria-label': t('list.backToHarness'), onClick: onBackToHarness }, h(BackIcon)),
            h('button', { ref: searchButtonRef, type: 'button', className: 'rb-icon', title: t('list.search'), 'aria-label': t('list.search'), 'aria-pressed': state.searchOpen ? 'true' : 'false', onClick: onSearchToggle }, h(SearchIcon)),
            rosterLoading || rosterError ? null : h('button', { type: 'button', className: 'rb-icon', title: t('list.newBot'), 'aria-label': t('list.newBot'), onClick: onNew }, '+'),
          ),
        ),
        state.demo ? h('div', { className: 'rb-demo-banner', role: 'status' }, t('preview.demoBanner')) : null,
        state.searchOpen ? h(
          'div',
          { className: 'rb-search' },
          h('input', {
            ref: searchRef,
            value: state.search,
            placeholder: t('list.searchPlaceholder'),
            'aria-label': t('list.search'),
            onChange: (event) => onSearch(event.target.value),
          }),
        ) : null,
        current ? h(
          'button',
          {
            type: 'button',
            className: 'rb-current rb-current-btn',
            onClick: () => onSelect(current.id),
            'aria-label': botName(current, t),
          },
          h(Avatar, { size: 'big', name: botName(current, t), avatar: current.avatar }),
          h('div', { className: 'rb-name' }, botName(current, t), current.primary ? h('span', { className: 'rb-primary-tag' }, t('primary.badge')) : null, current.archived ? h('span', { className: 'rb-archived-chip' }, t('details.archived')) : null, state.demo ? h('span', { className: 'rb-sample-chip' }, t('preview.sample')) : null),
          h('div', { className: 'rb-label' }, currentAttention
            ? `${botJob(current, t)} · ${currentAttention}`
            : botJob(current, t)),
        ) : h(
          'div',
          { className: 'rb-current' },
          h('div', { className: 'rb-name' }, rosterError ? t('list.rosterFailed') : rosterLoading || !state.rosterLoaded ? t('list.loading') : t('empty.heading')),
          h('div', { className: 'rb-label' }, rosterError ? t('list.rosterFailedHint') : rosterLoading || !state.rosterLoaded ? '' : t(state.demo ? 'empty.body' : 'empty.bodyReal')),
        ),
        h(
          'div',
          { className: 'rb-chats' },
          rosterError ? h(
            'div',
            { className: 'rb-roster-error', role: 'alert' },
            h('span', null, rosterError === 'host_down' ? t('error.hostDown') : t('list.rosterFailed')),
            h('button', { type: 'button', className: 'rb-btn rb-ghost rb-retry', onClick: onRetryRoster }, t('list.retry')),
          ) : null,
          rows.length ? rows.map((bot) => {
            const name = botName(bot, t)
            const working = bot.working === true || bot.id === workingBotId
            const actionText = working ? workingAction(t, bot.session?.progress) : ''
            const snippet = working ? actionText : botSnippet(bot, t)
            const attention = working ? t('attention.working') : attentionText(bot, t)
            const dot = working ? null : (bot.attention || (bot.unread ? 'unread' : null))
            const ariaParts = [name, snippet, bot.pinned ? t('list.pinned') : '', attention].filter(Boolean)
            return h(
              'button',
              {
                type: 'button',
                key: bot.id,
                className: working
                  ? 'rb-row rb-row-working'
                  : bot.archived
                    ? 'rb-row rb-row-archived'
                    : bot.id === activeId ? 'rb-row rb-row-active' : 'rb-row',
                onClick: () => onSelect(bot.id),
                onContextMenu: (event) => {
                  if (bot.archived || !onContextMenu) return
                  event.preventDefault()
                  event.stopPropagation()
                  onContextMenu(bot, event)
                },
                onKeyDown: (event) => {
                  if (!onContextMenu || (event.key !== 'ContextMenu' && !(event.shiftKey && event.key === 'F10'))) return
                  event.preventDefault()
                  const rect = event.currentTarget.getBoundingClientRect()
                  onContextMenu(bot, {
                    clientX: rect.left + 16,
                    clientY: rect.top + 16,
                    currentTarget: event.currentTarget,
                    preventDefault() {},
                    stopPropagation() {},
                  })
                },
                'aria-current': bot.id === activeId ? 'true' : undefined,
                'aria-label': ariaParts.join('. '),
                title: working ? actionText : undefined,
              },
              h(Avatar, { size: 'mid', name, avatar: bot.avatar, state: working ? 'working' : null }),
              h(
                'div',
                { style: { minWidth: 0 } },
                h(
                  'div',
                  { className: 'rb-nm' },
                  name,
                  bot.pinned && !bot.primary ? h('span', { className: 'rb-pin', title: t('list.pinned') }, h(PinIcon)) : null,
                  bot.primary ? h('span', { className: 'rb-primary-tag' }, t('primary.badge')) : null,
                  bot.archived ? h('span', { className: 'rb-archived-chip' }, t('details.archived')) : null,
                  bot.sample ? h('span', { className: 'rb-sample-chip' }, t('preview.sample')) : null,
                  dot
                    ? h('span', {
                      className: `rb-dot rb-${dot}`,
                      title: dot === 'unread' ? t('attention.unread') : attention,
                    })
                    : null,
                ),
                h('div', { className: 'rb-sn' }, snippet),
              ),
              h('div', { className: 'rb-tm' }, botTime(bot, t)),
            )
          }) : rosterError
            ? null
            : rosterLoading || !state.rosterLoaded
              ? h('div', { className: 'rb-roster-loading', role: 'status' }, t('list.loading'))
              : state.bots.length === 0
                ? h(
                  'div',
                  { className: 'rb-firstrun' },
                  h('button', { type: 'button', className: 'rb-btn rb-primary', onClick: onNew }, t('newBot.create')),
                  h('button', { type: 'button', className: 'rb-btn rb-ghost', onClick: onSetup }, t('setup.open')),
                )
                : state.search.trim()
                  ? h('div', { className: 'rb-empty-list' }, t('list.empty'))
                  : null,
          archivedCount > 0 ? h(
            'button',
            {
              type: 'button',
              className: 'rb-textbtn rb-archived-toggle',
              'aria-pressed': showArchived ? 'true' : 'false',
              onClick: onToggleArchived,
            },
            showArchived ? t('list.hideArchived') : t('list.showArchived', { n: archivedCount }),
          ) : null,
        ),
        h(
          'div',
          { className: 'rb-foot' },
          h(Avatar, { size: 'sm', name: userName, text: userInitials }),
          h(
            'div',
            { className: 'rb-who' },
            userName,
            h(
              'small',
              null,
              h('button', {
                type: 'button',
                className: low ? 'rb-textbtn rb-textbtn-low' : 'rb-textbtn',
                onClick: onSetup,
                title: t('setup.title'),
              },
              low ? h('span', { className: 'rb-dot rb-needs', 'aria-hidden': 'true' }) : null,
              setupLabel,
              low ? h('span', { className: 'rb-sr' }, t('cost.lowShort')) : null),
            ),
          ),
          h('button', { type: 'button', className: 'rb-icon', title: t('list.settings'), 'aria-label': t('list.settings'), onClick: onSettings }, h(GearIcon)),
        ),
      )
    }

    function ApprovalCard({ t, approval, machine, onStop, onDecide, onContinue }) {
      const pending = approval.state === 'pending'
      const expired = approval.state === 'expired'
      const real = approval.real === true
      const executionFailed = approval.state === 'execution-failed'
      const waiting = approval.state === 'approved-waiting'
      const expiredRunning = expired && approval.origin === 'background' && machine?.status === 'Running'
      const [confirmStop, setConfirmStop] = useState(false)
      useEffect(() => {
        if (!expiredRunning) setConfirmStop(false)
      }, [expiredRunning])
      const title = approval.title || fieldText(approval, t, 'titleKey')
      const meta = approval.meta || fieldText(approval, t, 'metaKey')
      const origin = approval.origin === 'background'
        ? t('approval.originBackground')
        : approval.origin === 'chat'
          ? t('approval.originChat')
          : ''
      const sourceName = approval.source && typeof approval.source.name === 'string'
        ? approval.source.name
        : ''
      const target = approval.targetKey ? t(approval.targetKey) : approval.target || ''
      const actionRiskKey = !real
        ? null
        : approval.kind === 'rayrun.machine.start'
          ? 'approval.riskStart'
          : approval.kind === 'rayrun.machine.resume'
            ? 'approval.riskResume'
            : approval.kind === 'rayrun.machine.stop'
              ? 'approval.riskStop'
              : approval.kind === 'rayrun.machine.pause'
                ? 'approval.riskPause'
                : 'approval.riskUnknown'
      const risks = Array.isArray(approval.risk)
        ? approval.risk
          .map((risk) => risk === 'outside'
            ? t('approval.riskOutside')
            : risk === 'irreversible'
              ? t('approval.riskIrreversible')
              : risk === 'cost' ? t('approval.riskCost') : null)
          .filter(Boolean)
        : []
      const riskLine = actionRiskKey ? t(actionRiskKey) : risks.length ? risks.join(' · ') : t('approval.warning')
      let side = t('approval.waits')
      if (pending && Number.isFinite(approval.expiresMin)) side = t('approval.expires', { n: approval.expiresMin })
      if (approval.state === 'allowed') side = t(real ? 'approval.allowedSide' : 'approval.snippetAllowed')
      if (approval.state === 'denied') side = t(real ? 'approval.deniedSide' : 'approval.snippetDenied')
      if (waiting) side = t('approval.waitingSide')
      if (executionFailed) side = t('approval.failedSide')
      if (expired) side = t('approval.expired')
      let resultText = t(approval.state === 'allowed' ? 'approval.allowedLocal' : 'approval.deniedLocal')
      if (real && approval.state === 'allowed') resultText = t('approval.allowedReal')
      if (real && approval.state === 'denied') resultText = t('approval.deniedReal')
      if (real && waiting) resultText = t('approval.executionPending')
      if (real && executionFailed) {
        resultText = t(approval.execution?.code === 'E_APPROVAL_UNSUPPORTED'
          ? 'approval.executionRefused'
          : 'approval.executionFailed')
      }
      return h(
        'div',
        { className: expired ? 'rb-card rb-card-expired' : 'rb-card', 'data-state': approval.state, role: 'group', 'aria-label': title },
        h(
          'div',
          { className: 'rb-card-top' },
          h('span', { className: 'rb-card-title' }, h('span', { className: 'rb-warn', 'aria-hidden': 'true' }, '⚠'), title),
          h('span', { className: 'rb-m' }, side),
        ),
        origin || sourceName || target ? h(
          'div',
          { className: 'rb-card-fields' },
          sourceName
            ? h('span', { className: 'rb-chip' }, t('approval.viaSource', { name: sourceName }))
            : origin ? h('span', { className: 'rb-chip' }, origin) : null,
          target ? h('span', { className: 'rb-chip rb-chip-target' }, target) : null,
        ) : null,
        pending ? h('div', { className: 'rb-warnline' }, riskLine) : expired ? null : h('div', { className: 'rb-result' }, resultText),
        expiredRunning ? h(
          'div',
          { className: 'rb-result' },
          t('approval.expiredRunning'),
          onStop ? h(
            'div',
            { className: 'rb-line' },
            confirmStop ? h('span', null, t('approval.stopConfirm')) : null,
            h('button', {
              type: 'button',
              className: confirmStop ? 'rb-btn' : 'rb-btn rb-ghost',
              onClick: () => {
                if (!confirmStop) setConfirmStop(true)
                else {
                  setConfirmStop(false)
                  onStop()
                }
              },
            }, confirmStop ? t('approval.stopConfirmAction') : t('approval.stopComputer')),
            confirmStop ? h('button', { type: 'button', className: 'rb-btn rb-ghost', onClick: () => setConfirmStop(false) }, t('approval.cancel')) : null,
          ) : null,
        ) : null,
        h('div', { className: 'rb-meta' }, meta),
        pending ? h(
          'div',
          { className: 'rb-actions' },
          h('button', { type: 'button', className: 'rb-btn rb-ghost', onClick: () => onDecide(approval.id, 'denied') }, t('approval.deny')),
          h('button', { type: 'button', className: 'rb-btn rb-primary', onClick: () => onDecide(approval.id, 'allowed') }, t('approval.allowOnce')),
        ) : real && (approval.state === 'allowed' || approval.state === 'denied' || approval.state === 'execution-failed') ? h(
          'div',
          { className: 'rb-actions' },
          h('button', { type: 'button', className: 'rb-btn rb-primary', onClick: () => onContinue(approval.id) }, t('approval.continue')),
        ) : null,
      )
    }

    function Notice({ t, flash, computer }) {
      if (flash) {
        return h(
          'div',
          { className: 'rb-notice', role: 'status', 'data-computer': computer },
          h('span', { className: 'rb-dot rb-needs', 'aria-hidden': 'true' }),
          flash,
        )
      }
      if (!computer || computer === 'live') return null
      const sleeping = computer === 'sleeping'
      const paused = computer === 'paused'
      const unreachable = computer === 'unreachable'
      return h(
        'div',
        {
          className: unreachable ? 'rb-notice rb-error' : sleeping || paused ? 'rb-notice rb-quiet' : 'rb-notice',
          role: 'status',
          'data-computer': computer,
        },
        h('span', { className: `rb-dot${unreachable ? ' rb-danger' : sleeping || paused ? '' : ' rb-needs'}`, 'aria-hidden': 'true' }),
        t(paused ? 'notice.paused' : sleeping ? 'notice.sleeping' : unreachable ? 'computer.unreachable' : 'notice.reconnecting'),
      )
    }

    function PrimaryBanners({ t, intro, setupMessage, rosterFull, onDismissIntro, onSetup }) {
      if (!intro && !setupMessage && !rosterFull) return null
      return h(
        'div',
        { className: 'rb-primary-banners' },
        intro
          ? h(
            'div',
            { className: 'rb-primary-banner', role: 'status' },
            h('h3', null, t('primary.introTitle')),
            h('p', null, t('primary.introBody')),
            h(
              'div',
              { className: 'rb-primary-banner-actions' },
              h('button', { type: 'button', className: 'rb-btn rb-ghost', onClick: onDismissIntro }, t('primary.introDismiss')),
            ),
          )
          : null,
        setupMessage
          ? h(
            'div',
            { className: 'rb-primary-banner', role: 'status' },
            h('h3', null, t('primary.setupTitle')),
            h('p', null, setupMessage),
            h(
              'div',
              { className: 'rb-primary-banner-actions' },
              h('button', { type: 'button', className: 'rb-btn rb-primary', onClick: onSetup }, t('primary.setupAction')),
            ),
          )
          : null,
        rosterFull
          ? h(
            'div',
            { className: 'rb-primary-banner', role: 'status' },
            h('h3', null, t('primary.rosterFullTitle')),
            h('p', null, t('primary.rosterFullBody')),
          )
          : null,
      )
    }

    function Conversation({ t, state, bot, composerRef, onComposer, onSend, attachments = [], uploading = false, onAttach, onRemoveAttachment, onDecide, onContinue, onView, onNew, machine, onStop, showListButton, showDetailButton, primaryIntro = false, setupMessage = '', rosterFull = false, onDismissPrimaryIntro, onSetup, onToggleList, onToggleDetail }) {
      const name = botName(bot, t)
      const job = botJob(bot, t)
      const threadRef = useRef(null)
      const fileRef = useRef(null)
      useEffect(() => {
        const thread = threadRef.current
        if (thread) thread.scrollTop = thread.scrollHeight
      }, [bot.id, bot.messages.length, bot.session?.lastSeq])
      useEffect(() => {
        const composer = composerRef.current
        if (!composer) return
        composer.style.height = 'auto'
        composer.style.height = `${Math.min(composer.scrollHeight, 140)}px`
      }, [composerRef, state.composer, bot.id])
      return h(
        'main',
        { className: 'rb-main', 'data-screen': 'chat' },
        showListButton || showDetailButton ? h(
          'div',
          { className: 'rb-mini' },
          showListButton ? h('button', {
            type: 'button',
            className: state.forceList ? 'rb-btn rb-on' : 'rb-btn',
            'aria-pressed': state.forceList ? 'true' : 'false',
            'aria-label': t('panel.showList'),
            title: t('panel.showList'),
            onClick: onToggleList,
          }, t('panel.label')) : null,
          showDetailButton ? h('button', {
            type: 'button',
            className: state.forceDetail ? 'rb-btn rb-on' : 'rb-btn',
            'aria-pressed': state.forceDetail ? 'true' : 'false',
            'aria-label': t('panel.showDetail', { name }),
            title: t('panel.showDetail', { name }),
            onClick: onToggleDetail,
          }, `${name} ›`) : null,
        ) : null,
        h(
          'div',
          { className: 'rb-chat-head' },
          h(Avatar, { size: 'sm', name, avatar: bot.avatar, state: bot.working ? 'working' : null }),
          h(
            'div',
            { className: 'rb-chat-title' },
            h('b', null, name),
            h('span', null, job),
            bot.archived ? h('span', { className: 'rb-archived-chip' }, t('details.archived')) : null,
            state.demo && showListButton && !state.forceList
              ? h('span', { className: 'rb-preview-pill' }, t('preview.demoBadge'))
              : null,
          ),
          bot.primary ? h('button', {
            type: 'button',
            className: 'rb-btn rb-ghost rb-new-teammate',
            title: t('newBot.teammateHint'),
            onClick: onNew,
          }, t('newBot.createTeammate')) : null,
        ),
        h(
          'div',
          { className: 'rb-thread', ref: threadRef },
          h(PrimaryBanners, {
            t,
            intro: primaryIntro,
            setupMessage,
            rosterFull,
            onDismissIntro: onDismissPrimaryIntro,
            onSetup,
          }),
          bot.messages.length ? bot.messages.map((entry) => {
            if (entry.kind === 'working') {
              const action = workingAction(t, bot.session?.progress)
              return h(
                'div',
                { key: entry.id, className: 'rb-working-row', role: 'status', title: action },
                h(Avatar, { size: 'sm', name, avatar: bot.avatar, state: 'working' }),
                h('span', { className: 'rb-working-hint' }, action),
              )
            }
            if (entry.kind === 'error') {
              return h(
                'div',
                { key: entry.id, className: 'rb-error-row', role: 'alert' },
                h('div', { className: 'rb-error-text' }, entry.text),
                entry.detail ? h('div', { className: 'rb-error-detail' }, entry.detail) : null,
                h(
                  'details',
                  { className: 'rb-error-code' },
                  h('summary', null, t('chat.errorDetails')),
                  h('code', null, entry.code || t('chat.errorTitle')),
                ),
                RETRYABLE_SESSION_ERRORS.has(entry.code) && entry.retryText
                  ? h('button', {
                    type: 'button',
                    className: 'rb-btn rb-ghost rb-error-retry',
                    disabled: !!bot.working,
                    onClick: () => onSend(entry.retryText),
                  }, t('chat.retry'))
                  : null,
              )
            }
            if (entry.kind === 'day') return h('div', { key: entry.id, className: 'rb-day' }, textOf(entry, t))
            if (entry.kind === 'user') {
              return h(
                'div',
                { key: entry.id, className: 'rb-msg rb-user' },
                h(
                  'div',
                  { className: 'rb-bubble' },
                  entry.origin === 'routine'
                    ? h('div', { className: 'rb-chip' }, t('routine.origin'))
                    : null,
                  Array.isArray(entry.attachments) && entry.attachments.length > 0
                    ? h('div', { className: 'rb-attach-list', role: 'list' }, entry.attachments.map((item, index) => h(
                      'span',
                      { key: `${entry.id}-${index}`, className: 'rb-attach-chip', role: 'listitem' },
                      h('span', { className: 'rb-attach-name', title: item.name }, item.name),
                      h('span', { className: 'rb-attach-size' }, formatAttachmentSize(item.size)),
                    )))
                    : null,
                  textOf(entry, t),
                ),
              )
            }
            if (entry.kind === 'delegation') {
              return h(
                'div',
                { key: entry.id, className: 'rb-msg rb-delegation' },
                h(
                  'div',
                  { className: 'rb-body' },
                  h('div', { className: 'rb-who-line' },
                    h('span', { className: 'rb-chip' }, t('chat.delegationFromTo', {
                      from: entry.fromName || t('chat.fromSuperagent'),
                      to: name,
                    }))),
                  h(RichText, { text: textOf(entry, t) }),
                ),
              )
            }
            if (entry.kind === 'computer') {
              return h(
                'div',
                { key: entry.id, className: 'rb-computer-act' },
                h('div', { className: 'rb-thumb', 'aria-hidden': 'true' }),
                h('div', null, h('div', { className: 'rb-t' }, t(entry.titleKey)), h('div', { className: 'rb-s' }, t(entry.subKey))),
                h('button', { type: 'button', className: 'rb-btn rb-ghost', onClick: onView }, t('computer.view')),
              )
            }
            if (entry.kind === 'approval') {
              const approval = bot.approvals[entry.approvalId]
              if (!approval) return null
              return h(ApprovalCard, { key: entry.id, t, approval, machine, onStop, onDecide, onContinue })
            }
            return h(
              'div',
              { key: entry.id, className: 'rb-msg' },
              h(Avatar, { size: 'sm', name, avatar: bot.avatar, className: 'rb-msg-avatar' }),
              h(
                'div',
                { className: 'rb-body' },
                h('div', { className: 'rb-who-line' }, h('b', null, name), h('span', null, job)),
                h(RichText, { text: textOf(entry, t) }),
                ...(Array.isArray(entry.notices) ? entry.notices.map((notice, index) => {
                  const text = noticeText(t, notice)
                  return text === ''
                    ? null
                    : h('div', { key: `${entry.id}-notice-${index}`, className: 'rb-system-notice', role: 'status' }, text)
                }) : []),
              ),
            )
          }) : h(
            'div',
            { className: 'rb-thread-welcome' },
            h(Avatar, { size: 'big', name, avatar: bot.avatar }),
            h('div', { className: 'rb-thread-welcome-title' }, name),
            h('div', { className: 'rb-thread-welcome-job' }, job),
            h('p', { className: 'rb-thread-empty' }, t(bot.source === 'real' ? 'empty.threadReal' : 'empty.thread')),
          ),
        ),
        h(Notice, { t, flash: state.flash, computer: state.computer }),
        bot.archived ? h('div', { className: 'rb-archived-banner', role: 'status' }, t('chat.archived')) : null,
        h(
          'div',
          { className: 'rb-composer-wrap' },
          attachments.length > 0 ? h(
            'div',
            { className: 'rb-attachments', role: 'list', 'aria-label': t('composer.attachments') },
            attachments.map((item) => h(
              'span',
              { key: item.key, className: 'rb-attach-chip', role: 'listitem' },
              h('span', { className: 'rb-attach-name', title: item.name }, item.name),
              h('span', { className: 'rb-attach-size' }, formatAttachmentSize(item.size)),
              h('button', {
                type: 'button',
                className: 'rb-attach-remove',
                title: t('composer.removeAttachment', { name: item.name }),
                'aria-label': t('composer.removeAttachment', { name: item.name }),
                disabled: !!bot.working || bot.archived,
                onClick: () => onRemoveAttachment?.(item.key),
              }, '×'),
            )),
          ) : null,
          h(
            'div',
            { className: 'rb-composer' },
            h('input', {
              ref: fileRef,
              type: 'file',
              multiple: true,
              style: { display: 'none' },
              onChange: (event) => {
                const files = Array.from(event.target.files ?? [])
                event.target.value = ''
                if (files.length > 0) onAttach?.(files)
              },
            }),
            bot.source === 'real' ? h('button', {
              type: 'button',
              className: 'rb-attach',
              title: t('composer.attach'),
              'aria-label': t('composer.attach'),
              disabled: !!bot.working || bot.archived || uploading || attachments.length >= ATTACHMENT_MAX_FILES,
              onClick: () => fileRef.current?.click(),
            }, h('svg', {
              viewBox: '0 0 24 24',
              width: 16,
              height: 16,
              'aria-hidden': 'true',
              fill: 'none',
              stroke: 'currentColor',
              strokeWidth: 2,
              strokeLinecap: 'round',
              strokeLinejoin: 'round',
            }, h('path', { d: 'M21.44 11.05l-9.19 9.19a6 6 0 0 1-8.49-8.49l9.19-9.19a4 4 0 0 1 5.66 5.66l-9.2 9.19a2 2 0 0 1-2.83-2.83l8.49-8.48' }))) : null,
            h('textarea', {
              ref: composerRef,
              rows: 1,
              value: state.composer,
              disabled: !!bot.working || bot.archived,
              placeholder: bot.archived ? t('chat.archived') : t('composer.placeholder', { name }),
              'aria-label': bot.archived ? t('chat.archived') : t('composer.placeholder', { name }),
              onChange: (event) => onComposer(event.target.value),
              onKeyDown: (event) => {
                if (event.key === 'Enter' && !event.shiftKey) {
                  event.preventDefault()
                  onSend()
                }
              },
            }),
            h('button', {
              type: 'button',
              className: 'rb-send',
              disabled: !!bot.working || bot.archived || uploading || (!state.composer.trim() && attachments.length === 0),
              title: t('composer.send'),
              'aria-label': t('composer.send'),
              onClick: onSend,
            }, '↑'),
          ),
        ),
      )
    }

    function EmptyBlock({ name, title, hint }) {
      return h(
        'div',
        { className: 'rb-empty', 'data-empty': name },
        h('div', { className: 'rb-empty-title' }, title),
        h('div', { className: 'rb-empty-hint' }, hint),
      )
    }

    function WorkspaceBlock({ t, bot, workspaces, workspaceBinding, cloudHost, onBindWorkspace, onFlash }) {
      const [choice, setChoice] = useState('')
      const [pending, setPending] = useState(false)
      const current = bot.workspace
      const stale = bot.workspaceStale === true
      const options = Array.isArray(workspaces) ? workspaces : null
      const busy = bot.working === true
      const apply = async (workspaceId) => {
        if (pending || typeof onBindWorkspace !== 'function') return
        setPending(true)
        try {
          await onBindWorkspace(bot, workspaceId)
          setChoice('')
        } catch (error) {
          onFlash?.(t('error.workspace', { message: String(error?.message ?? error) }))
        } finally {
          setPending(false)
        }
      }
      const workspaceState = current
        ? (stale ? `⚠ ${current.title || current.path}` : current.title || current.path)
        : options === null || !workspaceBinding ? t('workspace.unavailable') : t('workspace.none')
      return h(
        'details',
        { className: 'rb-sec rb-workspace-sec' },
        h(
          'summary',
          { className: 'rb-summary' },
          h('span', null, t('details.workspace')),
          h(
            'span',
            { className: 'rb-summary-right' },
            h('span', { className: 'rb-summary-state' }, workspaceState),
            h('span', { className: 'rb-chevron', 'aria-hidden': 'true' }, '›'),
          ),
        ),
        h(
          'div',
          { className: 'rb-workspace' },
          current ? h(
            'div',
            null,
            h('div', { className: 'rb-t' }, current.title || current.path),
            h('div', { className: 'rb-s rb-workspace-path' }, current.path),
            stale ? h('div', { className: 'rb-s', role: 'status', style: { color: '#b45309' } }, t('workspace.stale')) : null,
            h(
              'div',
              { className: 'rb-workspace-actions' },
              h('button', {
                type: 'button',
                className: 'rb-btn rb-ghost',
                disabled: busy || pending,
                onClick: () => apply(null),
              }, t('workspace.unbind')),
            ),
          ) : h(
            'div',
            null,
            options === null
              ? h('div', { className: 'rb-s' }, t('workspace.unavailable'))
              : h(
                'div',
                { className: 'rb-workspace-actions' },
                h(
                  'select',
                  {
                    className: 'rb-field',
                    value: choice,
                    disabled: busy || pending || !workspaceBinding,
                    onChange: (event) => setChoice(event.target.value),
                  },
                  h('option', { value: '' }, t('workspace.none')),
                  options.map((item) => h(
                    'option',
                    { key: item.workspaceId, value: item.workspaceId },
                    `${item.title} — ${item.path}`,
                  )),
                ),
                h('button', {
                  type: 'button',
                  className: 'rb-btn',
                  disabled: busy || pending || !choice || !workspaceBinding,
                  onClick: () => apply(choice),
                }, t('workspace.bind')),
              ),
            options !== null && options.length === 0 ? h('div', { className: 'rb-s' }, t('workspace.noOptions')) : null,
            workspaceBinding ? null : h('div', { className: 'rb-s' }, t('workspace.unavailable')),
          ),
          cloudHost ? h('div', { className: 'rb-s rb-faint' }, t('workspace.cloudHint')) : null,
        ),
      )
    }

    function memoryMetaRows(t, file) {
      const metadata = file.metadata && typeof file.metadata === 'object' ? file.metadata : {}
      const rows = []
      if (Object.keys(metadata).length > 0 || file.effective === false) {
        rows.push([t('memory.status'), t(file.effective === false ? 'memory.inactive' : 'memory.active')])
      }
      if (typeof metadata.type === 'string') rows.push([t('memory.type'), metadata.type])
      if (typeof metadata.source === 'string') rows.push([t('memory.source'), metadata.source])
      if (typeof metadata.confidence === 'number') rows.push([t('memory.confidence'), String(metadata.confidence)])
      if (typeof metadata.createdAt === 'string') rows.push([t('memory.createdAt'), metadata.createdAt])
      if (typeof metadata.updatedAt === 'string') rows.push([t('memory.updatedAt'), metadata.updatedAt])
      if (typeof metadata.validUntil === 'string') rows.push([t('memory.validUntil'), metadata.validUntil])
      if (typeof metadata.expiredAt === 'string') rows.push([t('memory.expiredAt'), metadata.expiredAt])
      if (typeof metadata.supersedes === 'string') rows.push([t('memory.supersedes'), metadata.supersedes])
      if (typeof metadata.supersededBy === 'string') rows.push([t('memory.supersededBy'), metadata.supersededBy])
      if (Array.isArray(metadata.tags) && metadata.tags.length > 0) rows.push([t('memory.tags'), metadata.tags.join(', ')])
      return rows
    }

    function RealFiles({ t, bot, kind = 'library', autoRetain = false }) {
      const labels = kind === 'memory'
        ? {
          files: 'memory.files',
          loading: 'memory.loading',
          loadFailed: 'memory.loadFailed',
          previewFailed: 'memory.previewFailed',
          empty: 'memory.empty',
          emptyHint: 'memory.emptyHint',
        }
        : kind === 'pages'
          ? {
            files: 'memory.pages.files',
            loading: 'memory.pages.loading',
            loadFailed: 'memory.pages.loadFailed',
            previewFailed: 'memory.pages.previewFailed',
            empty: 'memory.pages.empty',
            emptyHint: 'memory.pages.emptyHint',
          }
          : {
            files: 'library.files',
            loading: 'library.loading',
            loadFailed: 'library.loadFailed',
            previewFailed: 'library.previewFailed',
            empty: 'library.empty',
            emptyHint: 'library.emptyHint',
          }
      const surface = kind === 'pages' ? 'memory.pages' : kind
      const [state, setState] = useState({
        loading: true,
        error: '',
        entries: [],
        reload: 0,
        preview: null,
        previewLoading: false,
        previewError: '',
      })
      const [actionState, setActionState] = useState({ busy: '', error: '', done: '' })
      useEffect(() => {
        let cancelled = false
        setActionState({ busy: '', error: '', done: '' })
        setState((current) => ({
          ...current,
          loading: true,
          error: '',
          entries: [],
          preview: null,
          previewLoading: false,
          previewError: '',
        }))
        void (async () => {
          try {
            const body = await hostRpc(`${surface}.list`, { botId: bot.id })
            if (cancelled) return
            setState((current) => ({
              ...current,
              loading: false,
              error: '',
              entries: Array.isArray(body.entries) ? body.entries : [],
            }))
          } catch (error) {
            if (cancelled) return
            setState((current) => ({
              ...current,
              loading: false,
              error: String(error?.message ?? error).slice(0, 300),
            }))
          }
        })()
        return () => { cancelled = true }
      }, [bot.id, state.reload])
      const reload = () => setState((current) => ({ ...current, reload: current.reload + 1 }))
      const open = async (entry) => {
        setActionState({ busy: '', error: '', done: '' })
        setState((current) => ({ ...current, previewLoading: true, previewError: '', preview: null }))
        try {
          const body = await hostRpc(`${surface}.read`, { botId: bot.id, name: entry.name })
          setState((current) => ({ ...current, previewLoading: false, preview: body.file }))
        } catch (error) {
          setState((current) => ({
            ...current,
            previewLoading: false,
            previewError: String(error?.message ?? error).slice(0, 300),
          }))
        }
      }
      const close = () => {
        setActionState({ busy: '', error: '', done: '' })
        setState((current) => ({
          ...current,
          preview: null,
          previewLoading: false,
          previewError: '',
        }))
      }
      const refreshMemory = async (name) => {
        const [listBody, fileBody] = await Promise.all([
          hostRpc('memory.list', { botId: bot.id }),
          hostRpc('memory.read', { botId: bot.id, name }),
        ])
        setState((current) => ({
          ...current,
          entries: Array.isArray(listBody.entries) ? listBody.entries : current.entries,
          preview: fileBody.file,
          previewLoading: false,
          previewError: '',
        }))
      }
      const runMemoryAction = async (name, request, confirmMessage, doneKey) => {
        if (!state.preview) return
        if (!window.confirm(confirmMessage)) return
        setActionState({ busy: name, error: '', done: '' })
        try {
          await request()
          await refreshMemory(state.preview.name)
          setActionState({ busy: '', error: '', done: t(doneKey) })
        } catch (error) {
          setActionState({
            busy: '',
            error: t('memory.actionFailed', { message: String(error?.message ?? error).slice(0, 300) }),
            done: '',
          })
        }
      }
      const exportMemory = async () => {
        if (kind !== 'memory') return
        setActionState({ busy: 'export', error: '', done: '' })
        try {
          const body = await hostRpc('memory.export', { botId: bot.id })
          downloadTextFile(`memory-export-${bot.id}.json`, JSON.stringify(body.export, null, 2))
          setActionState({ busy: '', error: '', done: t('memory.exportedDone') })
        } catch (error) {
          setActionState({
            busy: '',
            error: t('memory.actionFailed', { message: String(error?.message ?? error).slice(0, 300) }),
            done: '',
          })
        }
      }
      const deleteFile = async () => {
        if (!state.preview) return
        const name = state.preview.name
        if (!window.confirm(t('memory.deleteConfirm', { name }))) return
        setActionState({ busy: 'delete', error: '', done: '' })
        try {
          await hostRpc(kind === 'pages' ? 'memory.pages.delete' : 'memory.delete', { botId: bot.id, name })
          setState((current) => ({
            ...current,
            entries: current.entries.filter((entry) => entry.name !== name),
            preview: null,
            previewLoading: false,
            previewError: '',
          }))
          setActionState({ busy: '', error: '', done: t('memory.deletedDone') })
        } catch (error) {
          setActionState({
            busy: '',
            error: t('memory.actionFailed', { message: String(error?.message ?? error).slice(0, 300) }),
            done: '',
          })
        }
      }
      const refreshPages = async () => {
        if (kind !== 'pages') return
        if (!window.confirm(t('memory.refreshPagesConfirm'))) return
        setActionState({ busy: 'pages', error: '', done: '' })
        try {
          await hostRpc('memory.refreshPages', { botId: bot.id })
          setActionState({ busy: '', error: '', done: t('memory.refreshPagesDone') })
        } catch (error) {
          setActionState({
            busy: '',
            error: t('memory.refreshPagesFailed', { message: String(error?.message ?? error).slice(0, 300) }),
            done: '',
          })
        }
      }
      const previewKind = state.preview ? libraryKind(state.preview.name) : 'other'
      const metaRows = (kind === 'memory' || kind === 'pages') && state.preview ? memoryMetaRows(t, state.preview) : []
      return h(
        'div',
        { className: 'rb-sections', 'data-surface': kind },
        h(
          'section',
          { className: 'rb-sec' },
          h(
            'h3',
            null,
            t(labels.files),
            h(
              'span',
              { className: 'rb-routine-head' },
              h('span', { className: 'rb-count' }, String(state.entries.length)),
              kind === 'memory' ? h('button', {
                type: 'button',
                className: 'rb-textbtn',
                disabled: state.loading || actionState.busy !== '',
                onClick: () => { void exportMemory() },
              }, t(actionState.busy === 'export' ? 'memory.exporting' : 'memory.export')) : null,
              kind === 'pages' && !autoRetain ? h('button', {
                type: 'button',
                className: 'rb-textbtn',
                disabled: state.loading || actionState.busy !== '',
                onClick: () => { void refreshPages() },
              }, t('memory.refreshPages')) : null,
              h('button', {
                type: 'button',
                className: 'rb-textbtn',
                disabled: state.loading,
                onClick: reload,
              }, t('files.refresh')),
            ),
          ),
          state.loading ? h('div', { className: 'rb-s', role: 'status' }, t(labels.loading)) : null,
          state.error ? h(
            'div',
            { className: 'rb-s rb-error', role: 'alert' },
            t(labels.loadFailed, { message: state.error }),
            h('button', { type: 'button', className: 'rb-textbtn', onClick: reload }, t('files.retry')),
          ) : null,
          !state.loading && !state.error && state.entries.length === 0
            ? h(EmptyBlock, { name: kind, title: t(labels.empty), hint: t(labels.emptyHint) })
            : null,
          !state.loading && !state.error && state.entries.length > 0
            ? h('div', { role: 'list' }, state.entries.map((entry) => h(
              'button',
              {
                key: entry.name,
                type: 'button',
                className: 'rb-library-file',
                role: 'listitem',
                onClick: () => { void open(entry) },
              },
              h('span', { className: 'rb-library-name', title: entry.name }, entry.name),
              h('span', { className: 'rb-library-size' }, entry.size === null ? '' : formatAttachmentSize(entry.size)),
            )))
            : null,
        ),
        state.previewLoading ? h('div', { className: 'rb-s', role: 'status' }, t('files.previewLoading')) : null,
        state.previewError
          ? h('div', { className: 'rb-s rb-error', role: 'alert' }, t(labels.previewFailed, { message: state.previewError }))
          : null,
        state.preview ? h(
          'section',
          { className: 'rb-sec rb-library-preview', role: 'region', 'aria-label': state.preview.name },
          h(
            'div',
            { className: 'rb-library-toolbar' },
            h('div', { className: 'rb-t' }, state.preview.name),
            h('span', { className: 'rb-library-size' }, formatAttachmentSize(state.preview.size)),
          ),
          (kind === 'memory' || kind === 'pages') && metaRows.length > 0 ? h(
            'div',
            { className: 'rb-memory-meta' },
            metaRows.map(([label, value]) => h('div', { key: label }, h('span', null, label), h('span', null, value))),
          ) : null,
          (kind === 'memory' || kind === 'pages') && state.preview.scan?.flagged ? h(
            'div',
            { className: 'rb-s rb-error', role: 'alert' },
            t('memory.secretWarning', { kinds: (state.preview.scan.kinds ?? []).join(', ') }),
          ) : null,
          previewKind === 'image'
            ? h('img', { src: `data:${libraryMime(state.preview.name)};base64,${state.preview.data}`, alt: state.preview.name })
            : previewKind === 'text'
              ? h('pre', null, base64ToText(state.preview.data))
              : h('div', { className: 'rb-s' }, t('files.previewUnavailable')),
          h(
            'div',
            { className: 'rb-library-actions' },
            h('button', { type: 'button', className: 'rb-btn rb-ghost', onClick: close }, t('files.close')),
            kind === 'memory' && state.preview.effective !== false ? h('button', {
              type: 'button',
              className: 'rb-btn rb-ghost',
              disabled: actionState.busy !== '',
              onClick: () => {
                void runMemoryAction(
                  'expire',
                  () => hostRpc('memory.expire', { botId: bot.id, name: state.preview.name }),
                  t('memory.expireConfirm', { name: state.preview.name }),
                  'memory.expiredDone',
                )
              },
            }, t('memory.expire')) : null,
            kind === 'memory' && state.preview.effective !== false && typeof state.preview.metadata?.supersedes === 'string' ? h('button', {
              type: 'button',
              className: 'rb-btn rb-ghost',
              disabled: actionState.busy !== '',
              onClick: () => {
                void runMemoryAction(
                  'supersede',
                  () => hostRpc('memory.supersede', { botId: bot.id, name: state.preview.name }),
                  t('memory.supersedeConfirm', {
                    name: state.preview.metadata.supersedes,
                    replacement: state.preview.name,
                  }),
                  'memory.supersededDone',
                )
              },
            }, t('memory.supersede', { name: state.preview.metadata.supersedes })) : null,
            (kind === 'memory' || kind === 'pages') ? h('button', {
              type: 'button',
              className: 'rb-btn rb-ghost',
              disabled: actionState.busy !== '',
              onClick: () => { void deleteFile() },
            }, t(actionState.busy === 'delete' ? 'memory.deleting' : 'memory.delete')) : null,
            h('button', { type: 'button', className: 'rb-btn rb-primary', onClick: () => downloadLibraryFile(state.preview) }, t('files.download')),
          ),
        ) : null,
        actionState.error ? h('div', { className: 'rb-s rb-error', role: 'alert' }, actionState.error) : null,
        actionState.done ? h('div', { className: 'rb-s', role: 'status' }, actionState.done) : null,
      )
    }

    function RealLibrary({ t, bot }) {
      return h(RealFiles, { t, bot, kind: 'library' })
    }

    function RealMemory({ t, bot }) {
      const [draft, setDraft] = useState('')
      const [status, setStatus] = useState({ busy: false, error: '', done: '' })
      const [memorySettings, setMemorySettings] = useState({
        loading: true,
        supported: false,
        autoRetain: false,
        busy: false,
        error: '',
      })
      useEffect(() => {
        let cancelled = false
        setMemorySettings((current) => ({ ...current, loading: true, error: '' }))
        void (async () => {
          try {
            const body = await hostRpc('memory.settings.get', { botId: bot.id })
            if (cancelled) return
            setMemorySettings({
              loading: false,
              supported: body.supported === true,
              autoRetain: body.settings?.autoRetain === true,
              busy: false,
              error: '',
            })
          } catch (error) {
            if (cancelled) return
            setMemorySettings({
              loading: false,
              supported: false,
              autoRetain: false,
              busy: false,
              error: t('memory.autoRetainFailed', { message: String(error?.message ?? error).slice(0, 300) }),
            })
          }
        })()
        return () => { cancelled = true }
      }, [bot.id])
      const toggleAutoRetain = async () => {
        if (memorySettings.loading || memorySettings.busy || !memorySettings.supported) return
        const next = !memorySettings.autoRetain
        setMemorySettings((current) => ({ ...current, busy: true, error: '' }))
        try {
          const body = await hostRpc('memory.settings.update', { botId: bot.id, autoRetain: next })
          setMemorySettings({
            loading: false,
            supported: body.supported === true,
            autoRetain: body.settings?.autoRetain === true,
            busy: false,
            error: '',
          })
        } catch (error) {
          setMemorySettings((current) => ({
            ...current,
            busy: false,
            error: t('memory.autoRetainFailed', { message: String(error?.message ?? error).slice(0, 300) }),
          }))
        }
      }
      const submit = async () => {
        const text = draft.trim()
        if (!text || status.busy) return
        setStatus({ busy: true, error: '', done: '' })
        try {
          await hostRpc('memory.remember', { botId: bot.id, text })
          setDraft('')
          setStatus({ busy: false, error: '', done: t('memory.rememberDone') })
        } catch (error) {
          setStatus({
            busy: false,
            error: t('memory.rememberFailed', { message: String(error?.message ?? error).slice(0, 300) }),
            done: '',
          })
        }
      }
      return h(
        'div',
        null,
        h(
          'section',
          { className: 'rb-sec' },
          h(
            'h3',
            null,
            t('memory.autoRetain'),
            h(
              'span',
              { className: 'rb-routine-head' },
              h(Toggle, {
                on: memorySettings.autoRetain,
                label: t('memory.autoRetain'),
                disabled: memorySettings.loading || memorySettings.busy || !memorySettings.supported,
                onClick: () => { void toggleAutoRetain() },
              }),
            ),
          ),
          h('div', { className: 'rb-s' }, t(memorySettings.supported ? 'memory.autoRetainHint' : 'memory.autoRetainUnsupported')),
          memorySettings.error ? h('div', { className: 'rb-s rb-error', role: 'alert' }, memorySettings.error) : null,
        ),
        h(
          'section',
          { className: 'rb-sec' },
          h('h3', null, t('memory.rememberTitle')),
          h('div', { className: 'rb-s' }, t('memory.rememberHint')),
          h('textarea', {
            className: 'rb-field rb-area',
            value: draft,
            maxLength: 2000,
            placeholder: t('memory.rememberPlaceholder'),
            onChange: (event) => setDraft(event.target.value),
          }),
          h(
            'div',
            { className: 'rb-library-actions' },
            h('button', {
              type: 'button',
              className: 'rb-btn rb-primary',
              disabled: status.busy || draft.trim() === '',
              onClick: () => { void submit() },
            }, t(status.busy ? 'memory.rememberBusy' : 'memory.remember')),
          ),
          status.error ? h('div', { className: 'rb-s rb-error', role: 'alert' }, status.error) : null,
          status.done ? h('div', { className: 'rb-s', role: 'status' }, status.done) : null,
        ),
        h(RealFiles, { t, bot, kind: 'memory' }),
        h(RealFiles, { t, bot, kind: 'pages', autoRetain: memorySettings.supported && memorySettings.autoRetain }),
      )
    }

    function Details({ t, catalog, bot, createdByName = '', tab, onTab, computer, cloudHost, machine, configured, overview, usageError, usagePreview, low, onToggleRoutine, onCreateRoutine, onRemoveRoutine, onComputer, onStop, workspaces = null, workspaceBinding = false, onBindWorkspace, onSaveBot, onArchive, onRestore, onDelete, onFlash, editRequest = null, onEditRequestHandled }) {
      const name = botName(bot, t)
      const job = botJob(bot, t)
      const [editing, setEditing] = useState(false)
      const [draft, setDraft] = useState(() => ({ name: bot.name, job: bot.job, instructions: bot.instructions, avatar: avatarFor(bot.name, bot.avatar) }))
      const swatchHues = draft.avatar.hue !== undefined && !AVATAR_HUES.includes(draft.avatar.hue)
        ? [draft.avatar.hue, ...AVATAR_HUES]
        : AVATAR_HUES
      const [editError, setEditError] = useState('')
      const [editBusy, setEditBusy] = useState(false)
      useEffect(() => {
        setEditing(false)
        setDraft({ name: bot.name, job: bot.job, instructions: bot.instructions, avatar: avatarFor(bot.name, bot.avatar) })
        setEditError('')
        setEditBusy(false)
      }, [bot.id])
      useEffect(() => {
        if (editRequest?.botId !== bot.id) return
        setEditing(true)
        setDraft({ name: bot.name, job: bot.job, instructions: bot.instructions, avatar: avatarFor(bot.name, bot.avatar) })
        setEditError('')
        onEditRequestHandled?.()
      }, [editRequest?.nonce, bot.id])
      const saveEdit = async () => {
        if (editBusy) return
        const letter = Array.from(String(draft.avatar?.letter ?? '').trim())
        const hue = Number(draft.avatar?.hue)
        if (letter.length !== 1 || !Number.isInteger(hue) || hue < 0 || hue > 359) {
          setEditError(t('details.avatarInvalid'))
          return
        }
        setEditBusy(true)
        setEditError('')
        try {
          await onSaveBot(bot, {
            ...draft,
            avatar: { kind: 'monogram', letter: letter[0], hue },
          })
          setEditing(false)
        } catch (error) {
          setEditError(t('details.editFailed', { message: String(error?.message ?? error).slice(0, 300) }))
        } finally {
          setEditBusy(false)
        }
      }
      const [routineOpen, setRoutineOpen] = useState(false)
      const [routineTitle, setRoutineTitle] = useState('')
      const [routinePrompt, setRoutinePrompt] = useState('')
      const [routineMinutes, setRoutineMinutes] = useState('15')
      const [routineBusy, setRoutineBusy] = useState(false)
      const [routineError, setRoutineError] = useState('')
      const canEditRoutines = bot.source === 'real' && !bot.archived
      const receipts = recentReceipts(bot)
      const showRecent = bot.source !== 'real' || bot.historyLoaded
      const submitRoutine = async () => {
        const title = routineTitle.trim()
        const prompt = routinePrompt.trim()
        const everyMinutes = Number(routineMinutes)
        if (!title || !prompt || routineBusy) return
        setRoutineBusy(true)
        setRoutineError('')
        try {
          await onCreateRoutine({ title, prompt, everyMinutes })
          setRoutineTitle('')
          setRoutinePrompt('')
          setRoutineMinutes('15')
          setRoutineOpen(false)
        } catch (error) {
          setRoutineError(t('routine.createFailed', { message: String(error?.message ?? error) }))
        } finally {
          setRoutineBusy(false)
        }
      }
      const count = (n) => (n ? h('span', { className: 'rb-count' }, String(n)) : null)
      const routinesPaused = bot.routines.length > 0 && bot.routines.every((routine) => !routine.on)
      const groups = [
        ['today', 'library.today'],
        ['week', 'library.week'],
        ['older', 'library.older'],
      ]
      const computerStatus = computer || (machine ? machineStatus(machine.status) : 'offline')
      const computerName = machine?.name ?? bot.computer ?? (computer ? t('sample.computerName') : '—')
      const hostManaged = Boolean(bot.computer && !machine && configured)
      return h(
        'aside',
        { className: 'rb-detail', 'aria-label': name },
        h(
          'div',
          { className: 'rb-profile' },
          h(Avatar, { size: 'big', name, avatar: bot.avatar, state: bot.working ? 'working' : null }),
          h('div', { className: 'rb-name' }, name),
          h('div', { className: 'rb-sub' }, t('details.jobComputer', { job, computer: computerName })),
        ),
        bot.source === 'real' ? h(WorkspaceBlock, {
          t,
          bot,
          workspaces,
          workspaceBinding,
          cloudHost,
          onBindWorkspace,
          onFlash,
        }) : null,
        bot.source === 'real' && bot.createdBy ? h(
          'section',
          { className: 'rb-sec' },
          h('h3', null, t('details.createdBy', { name: createdByName || bot.createdBy })),
          bot.reason ? h('div', { className: 'rb-s', style: { whiteSpace: 'pre-wrap' } }, bot.reason) : null,
        ) : null,
        bot.source === 'real' && bot.archived ? h(
          'section',
          { className: 'rb-sec' },
          h('div', { className: 'rb-archived-note', role: 'status' }, t('details.archivedNote')),
        ) : null,
        bot.source === 'real' && !bot.archived ? h(
          'section',
          { className: 'rb-sec' },
          editing ? h(
            'div',
            null,
            h(BotFields, {
              t,
              name: draft.name,
              job: draft.job,
              instructions: draft.instructions,
              avatar: draft.avatar,
              onName: (value) => setDraft((current) => ({ ...current, name: value })),
              onJob: (value) => setDraft((current) => ({ ...current, job: value })),
              onInstructions: (value) => setDraft((current) => ({ ...current, instructions: value })),
            }),
            h(
              'div',
              { className: 'rb-avatar-edit', role: 'group', 'aria-label': t('details.avatar') },
              h(
                'label',
                { className: 'rb-flabel' },
                t('details.avatarLetter'),
                h('input', {
                  className: 'rb-field rb-avatar-letter',
                  value: draft.avatar.letter,
                  maxLength: 2,
                  onChange: (event) => setDraft((current) => ({
                    ...current,
                    avatar: { ...current.avatar, letter: event.target.value },
                  })),
                }),
              ),
              h(
                'div',
                { className: 'rb-flabel' },
                t('details.avatarColor'),
                h(
                  'div',
                  { className: 'rb-swatches', role: 'group', 'aria-label': t('details.avatarColor') },
                  swatchHues.map((hue) => h('button', {
                    key: hue,
                    type: 'button',
                    className: draft.avatar.hue === hue ? 'rb-swatch rb-active' : 'rb-swatch',
                    style: { background: `hsl(${hue} 70% 45%)` },
                    'aria-label': `${t('details.avatarColor')} ${hue}°`,
                    'aria-pressed': draft.avatar.hue === hue ? 'true' : 'false',
                    onClick: () => setDraft((current) => ({
                      ...current,
                      avatar: { ...current.avatar, hue },
                    })),
                  })),
                ),
              ),
            ),
            h('div', { className: 'rb-hint' }, t('details.hostAuthoritative')),
            editError ? h('div', { className: 'rb-s', role: 'alert', style: { color: '#b45309' } }, editError) : null,
            h(
              'div',
              { className: 'rb-line' },
              h('button', {
                type: 'button',
                className: 'rb-btn rb-primary',
                disabled: editBusy || !draft.name.trim() || !draft.job.trim(),
                onClick: saveEdit,
              }, t('details.save')),
              h('button', {
                type: 'button',
                className: 'rb-btn rb-ghost',
                onClick: () => {
                  setEditing(false)
                  setEditError('')
                  setDraft({ name: bot.name, job: bot.job, instructions: bot.instructions, avatar: avatarFor(bot.name, bot.avatar) })
                },
              }, t('details.cancel')),
            ),
          ) : h(
            'button',
            { type: 'button', className: 'rb-btn rb-ghost', onClick: () => setEditing(true) },
            t('details.edit'),
          ),
        ) : null,
        bot.source === 'real' && !editing ? h(
          'details',
          { className: 'rb-sec rb-instructions' },
          h(
            'summary',
            { className: 'rb-summary' },
            h('span', null, t('details.instructions')),
            h('span', { className: 'rb-chevron', 'aria-hidden': 'true' }, '›'),
          ),
          h('div', { className: 'rb-s', style: { whiteSpace: 'pre-wrap' } }, bot.instructions || t('details.noInstructions')),
        ) : null,
        bot.source === 'real' && !bot.primary ? h(
          'section',
          { className: 'rb-sec' },
          bot.archived ? h(
            'div',
            { className: 'rb-line' },
            h('button', { type: 'button', className: 'rb-btn rb-primary', onClick: () => onRestore(bot) }, t('details.restore')),
            h('button', {
              type: 'button',
              className: 'rb-btn rb-ghost',
              style: { color: '#b42318' },
              onClick: () => onDelete(bot),
            }, t('details.deletePermanently')),
          ) : h(
            'div',
            { className: 'rb-line' },
            h('button', { type: 'button', className: 'rb-btn rb-ghost', onClick: () => onArchive(bot) }, t('details.archive')),
            h('button', {
              type: 'button',
              className: 'rb-btn rb-ghost',
              style: { color: '#b42318' },
              onClick: () => onDelete(bot),
            }, t('details.delete')),
          ),
        ) : null,
        h(
          'div',
          { className: 'rb-tabs', role: 'tablist' },
          h('button', { type: 'button', className: tab === 'activity' ? 'rb-tab rb-active' : 'rb-tab', role: 'tab', 'aria-selected': tab === 'activity' ? 'true' : 'false', onClick: () => onTab('activity') }, t('details.activity')),
          h('button', { type: 'button', className: tab === 'library' ? 'rb-tab rb-active' : 'rb-tab', role: 'tab', 'aria-selected': tab === 'library' ? 'true' : 'false', onClick: () => onTab('library') }, t('details.library')),
          bot.source === 'real' ? h('button', { type: 'button', className: tab === 'memory' ? 'rb-tab rb-active' : 'rb-tab', role: 'tab', 'aria-selected': tab === 'memory' ? 'true' : 'false', onClick: () => onTab('memory') }, t('details.memory')) : null,
        ),
        tab !== 'library' && tab !== 'memory' ? h(
          'div',
          { className: 'rb-sections' },
          h(ComputerBlock, {
            t,
            status: computerStatus,
            name: computerName,
            machine,
            image: computerImageOf(machine, bot),
            configured,
            available: Boolean(machine),
            managed: hostManaged,
            cloudHost,
            onComputer,
            onStop,
          }),
          showRecent ? h(
            'section',
            { className: 'rb-sec' },
            h('h3', null, t('details.recent'), count(receipts.length)),
            receipts.length ? receipts.map((receipt, index) => h(
              'div',
              { key: index, className: 'rb-act' },
              h('div', { className: 'rb-t' }, h('span', null, receipt.titleKey ? t(receipt.titleKey) : receipt.title), h('span', { className: 'rb-ok' }, t(receipt.stateKey))),
              h('div', { className: 'rb-s' }, receipt.metaKey ? t(receipt.metaKey) : receipt.meta),
            )) : h(EmptyBlock, { name: 'recent', title: t('details.recentEmpty'), hint: t('details.recentEmptyHint') }),
          ) : null,
          h(
            'section',
            { className: 'rb-sec' },
            h(
              'h3',
              null,
              t('details.upcoming'),
              h(
                'span',
                { className: 'rb-routine-head' },
                count(bot.routines.length),
                canEditRoutines ? h('button', {
                  type: 'button',
                  className: 'rb-textbtn',
                  onClick: () => {
                    setRoutineOpen((open) => !open)
                    setRoutineError('')
                  },
                }, t('routine.add')) : null,
              ),
            ),
            routinesPaused ? h('div', { className: 'rb-paused', 'data-paused': 'true', role: 'status' }, t('routine.paused')) : null,
            bot.routines.length ? bot.routines.map((routine, index) => {
              const title = routine.titleKey ? t(routine.titleKey) : routine.title
              const schedule = routine.scheduleKey
                ? t(routine.scheduleKey)
                : intervalLabel(t, routine.everyMinutes)
              return h(
                'div',
                { key: routine.id ?? title, className: 'rb-routine' },
                h('div', null, h('div', { className: 'rb-t' }, title), h('div', { className: 'rb-s' }, schedule)),
                h(
                  'div',
                  { className: 'rb-routine-actions' },
                  h(Toggle, {
                    on: routine.on,
                    label: `${title} ${routine.on ? t('routine.on') : t('routine.off')}`,
                    onClick: () => onToggleRoutine(index),
                  }),
                  canEditRoutines ? h('button', {
                    type: 'button',
                    className: 'rb-textbtn',
                    onClick: () => onRemoveRoutine(index),
                  }, t('routine.remove')) : null,
                ),
              )
            }) : h(EmptyBlock, { name: 'routines', title: t('routine.empty'), hint: t('routine.emptyHint') }),
            canEditRoutines && routineOpen ? h(
              'div',
              { className: 'rb-stack rb-routine-form' },
              h(
                'label',
                { className: 'rb-flabel' },
                t('routine.titleLabel'),
                h('input', {
                  className: 'rb-field',
                  value: routineTitle,
                  maxLength: 80,
                  onChange: (event) => setRoutineTitle(event.target.value),
                }),
              ),
              h(
                'label',
                { className: 'rb-flabel' },
                t('routine.promptLabel'),
                h('textarea', {
                  className: 'rb-field rb-area',
                  rows: 3,
                  value: routinePrompt,
                  onChange: (event) => setRoutinePrompt(event.target.value),
                }),
              ),
              h(
                'label',
                { className: 'rb-flabel' },
                t('routine.minutesLabel'),
                h('input', {
                  className: 'rb-field',
                  type: 'number',
                  min: 1,
                  max: 10080,
                  value: routineMinutes,
                  onChange: (event) => setRoutineMinutes(event.target.value),
                }),
              ),
              h('p', { className: 'rb-faint' }, t('routine.costHint')),
              routineError ? h('p', { className: 'rb-say', role: 'alert', style: { color: '#b45309' } }, routineError) : null,
              h(
                'div',
                { className: 'rb-line' },
                h('button', {
                  type: 'button',
                  className: 'rb-btn rb-primary',
                  disabled: routineBusy || !routineTitle.trim() || !routinePrompt.trim(),
                  onClick: submitRoutine,
                }, t('routine.create')),
                h('button', {
                  type: 'button',
                  className: 'rb-btn rb-ghost',
                  disabled: routineBusy,
                  onClick: () => {
                    setRoutineOpen(false)
                    setRoutineError('')
                  },
                }, t('routine.cancel')),
              ),
            ) : null,
          ),
          h(UsageBlock, { t, catalog, low, overview, configured, error: usageError, preview: usagePreview, botUsage: bot.usage }),
        ) : tab === 'library' ? (bot.source === 'real' ? h(RealLibrary, { t, bot }) : h(
          'div',
          { className: 'rb-sections' },
          bot.library.length ? groups.map(([group, labelKey]) => {
            const items = bot.library.filter((item) => item.group === group)
            if (!items.length) return null
            return h(
              'section',
              { key: group, className: 'rb-sec' },
              h('h3', null, t(labelKey), count(items.length)),
              items.map((item, index) => h(
                'div',
                { key: `${group}-${index}`, className: 'rb-act' },
                h('div', { className: 'rb-t' }, h('span', null, t(item.titleKey)), h('span', { className: 'rb-ok' }, t(item.badgeKey))),
                h('div', { className: 'rb-s' }, t(item.metaKey)),
              )),
            )
          }) : h(EmptyBlock, { name: 'library', title: t('library.empty'), hint: t('library.emptyHint') }),
        )) : bot.source === 'real' ? h(RealMemory, { t, bot }) : h(
          EmptyBlock,
          { name: 'memory', title: t('memory.empty'), hint: t('memory.emptyHint') },
        ),
      )
    }

    function computerImageOf(machine, bot) {
      const live = typeof machine?.agent === 'string' ? machine.agent.trim() : ''
      const stored = typeof bot?.session?.image === 'string' ? bot.session.image.trim() : ''
      return live || stored
    }

    function ComputerBlock({ t, status, name, machine, image, configured, available, managed, cloudHost, onComputer, onStop }) {
      const [confirming, setConfirming] = useState(false)
      useEffect(() => {
        if (status !== 'live') setConfirming(false)
      }, [status])
      const canStop = status === 'live' && available && Boolean(onStop)
      const rateCents = Number(machine?.pricing?.vm_cents_per_hour)
      const rate = Number.isFinite(rateCents)
        ? `${machine?.pricing?.currency === 'USD' ? '$' : '¥'}${(rateCents / 100).toFixed(2)}`
        : ''
      const hours = Number(machine?.usage?.vm_hours)
      const burnLine = status === 'live' && rate
        ? t('computer.burnLine', { rate, hours: Number.isFinite(hours) ? hours.toFixed(1) : '—' })
        : ''
      const label = status === 'live' ? t('computer.live')
        : status === 'sleeping' ? t('computer.sleeping')
        : status === 'paused' ? t('computer.paused')
        : status === 'unreachable' ? t('computer.unreachable')
        : status === 'reconnecting' ? t('computer.reconnecting')
        : configured ? (managed ? t('computer.hostManaged') : t('computer.noMachineShort'))
        : t('setup.notConnected')
      const dot = status === 'live' ? 'rb-working'
        : status === 'unreachable' ? 'rb-danger'
        : status === 'sleeping' || status === 'paused' || status === 'offline' ? ''
        : 'rb-needs'
      return h(
        'section',
        { className: 'rb-sec' },
        h('h3', null, t('details.computer')),
        h(
          'div',
          { className: 'rb-computer', 'data-state': status },
          h(
            'div',
            { className: 'rb-comp-row' },
            h(
              'div',
              null,
              h('div', { className: 'rb-nm' }, name),
              h(
                'div',
                { className: `rb-st rb-st-${status}` },
                h('span', { className: `rb-dot ${dot}`.trim(), 'aria-hidden': 'true' }),
                label,
              ),
              burnLine ? h('div', { className: 'rb-s' }, burnLine) : null,
              image ? h('div', { className: 'rb-s' }, t('computer.image', { image })) : null,
              !image && machine ? h('div', { className: 'rb-s' }, t('computer.imageUnread')) : null,
              image && !cloudHost && SHELL_ONESHOT_IMAGES.has(image)
                ? h('p', { className: 'rb-say', role: 'status', style: { color: '#b45309' } }, t('setup.imageUnsupported'))
                : null,
            ),
            h('div', { className: 'rb-thumb', 'aria-hidden': 'true' }),
          ),
          h(
            'div',
            { className: 'rb-comp-acts' },
            h('button', { type: 'button', className: 'rb-btn', disabled: !available, onClick: onComputer }, t('computer.open')),
            canStop ? h('button', { type: 'button', className: 'rb-btn', onClick: () => setConfirming(true) }, t('computer.stop')) : null,
          ),
          canStop && confirming ? h(
            'div',
            { className: 'rb-stop-confirm', role: 'status' },
            h('p', null, t('computer.stopConfirm')),
            h(
              'div',
              { className: 'rb-line' },
              h('button', {
                type: 'button',
                className: 'rb-btn',
                onClick: () => {
                  setConfirming(false)
                  onStop()
                },
              }, t('computer.stopConfirmAction')),
              h('button', { type: 'button', className: 'rb-btn rb-ghost', onClick: () => setConfirming(false) }, t('computer.cancel')),
            ),
          ) : null,
        ),
      )
    }

    function UsageBlock({ t, catalog, low, overview, configured, error, preview, botUsage }) {
      const tokens = Number(botUsage?.totalTokens)
      const lastTokens = Number(botUsage?.lastTokens)
      const formatTokens = (value) => Number(value).toLocaleString()
      const tokenLine = Number.isFinite(tokens) && tokens > 0
        ? h(
          'span',
          { 'data-bot-tokens': String(tokens) },
          Number.isFinite(lastTokens) && lastTokens > 0
            ? t('usage.botLine', { last: formatTokens(lastTokens), total: formatTokens(tokens) })
            : t('usage.botTotal', { total: formatTokens(tokens) }),
        )
        : null
      if (preview) {
        const balance = t('usage.sampleBalance')
        const hours = t('usage.sampleHours')
        const spend = t('usage.sampleSpend')
        return h(
          'section',
          { className: 'rb-sec' },
          h('h3', null, t('details.usage')),
          h(
            'div',
            { className: 'rb-usage', 'data-low': low ? 'true' : 'false' },
            h('span', { className: low ? 'rb-usage-low' : '' }, lineParts(lookup(catalog, 'usage.balanceLine'), { balance, hours }, new Set(['balance']))),
            h('span', null, lineParts(lookup(catalog, 'usage.weekLine'), { spend }, new Set(['spend']))),
            low ? h('span', { className: 'rb-low' }, t('cost.low')) : null,
            tokenLine,
          ),
        )
      }
      if (configured) {
        const balance = balanceText(overview?.balance)
        const hours = Number(overview?.usage?.vm_hours)
        return h(
          'section',
          { className: 'rb-sec' },
          h('h3', null, t('details.usage')),
          h(
            'div',
            { className: 'rb-usage', 'data-low': low ? 'true' : 'false' },
            h('span', { className: low ? 'rb-usage-low' : '' }, lineParts(lookup(catalog, 'usage.balanceLine'), { balance, hours: Number.isFinite(hours) ? hours.toFixed(1) : '—' }, new Set(['balance']))),
            h('span', null, t('usage.liveLine')),
            tokenLine,
            low ? h('span', { className: 'rb-low' }, t('cost.low')) : null,
          ),
        )
      }
      return h(
        'section',
        { className: 'rb-sec' },
        h('h3', null, t('details.usage')),
        h(
          'div',
          { className: 'rb-usage', 'data-low': 'false' },
          h('span', null, error ? t('settings.usageFailedShort') : t('settings.usageConnect')),
          error ? h(
            'details',
            { className: 'rb-error-code' },
            h('summary', null, t('chat.errorDetails')),
            h('code', null, error),
          ) : null,
          tokenLine,
        ),
      )
    }

    function HostStatus({ t, host, onRetry }) {
      if (host.status === 'loaded') {
        if (host.dependency?.status === 'missing') {
          return h(
            'span',
            { className: 'rb-status', 'data-host': 'missing' },
            h('span', { className: 'rb-dot rb-danger', 'aria-hidden': 'true' }),
            t('settings.hostDepMissing'),
          )
        }
        if (host.dependency?.status === 'incompatible') {
          return h(
            'span',
            { className: 'rb-status', 'data-host': 'incompatible' },
            h('span', { className: 'rb-dot rb-danger', 'aria-hidden': 'true' }),
            t('settings.hostDepVersion', { version: host.dependency.version ?? '?', required: host.dependency.required ?? '' }),
          )
        }
        return h(
          'span',
          { className: 'rb-status', 'data-host': 'loaded' },
          h('span', { className: 'rb-dot rb-working', 'aria-hidden': 'true' }),
          t(host.ready ? 'settings.hostReady' : 'settings.hostLoaded', { version: host.version }),
        )
      }
      if (host.status === 'down') {
        return h(
          'span',
          { className: 'rb-status', 'data-host': 'down' },
          h('span', { className: 'rb-dot rb-danger', 'aria-hidden': 'true' }),
          t('error.hostDown'),
          h('button', { type: 'button', className: 'rb-btn rb-ghost rb-retry', onClick: onRetry }, t('settings.retry')),
        )
      }
      return h(
        'span',
        { className: 'rb-status', 'data-host': 'checking' },
        h('span', { className: 'rb-dot', 'aria-hidden': 'true' }),
        t('settings.hostChecking'),
      )
    }

    function renderCenter(ctx) {
      const { state, t, selected, width } = ctx
      if (state.screen === 'newbot') return h(NewBotScreen, {
        t,
        onCancel: () => ctx.onScreen('chat'),
        onCreate: ctx.onCreate,
        workspaces: ctx.workspaces ?? null,
        workspaceBinding: state.workspaceBinding === true,
      })
      if (state.screen === 'setup') {
        return h(SetupScreen, {
          t,
          step: state.setupStep,
          flash: state.flash,
          host: ctx.host,
          onRetryHost: ctx.onRetryHost,
          onStep: ctx.onSetupStep,
          onClose: () => ctx.onScreen('chat'),
          onCreate: ctx.onCreate,
          primary: ctx.primary ?? null,
          onSavePrimary: ctx.onSavePrimary,
          onFlash: ctx.onFlash,
        })
      }
      if (state.screen === 'settings') {
        return h(SettingsScreen, {
          t,
          lang: ctx.lang,
          state,
          host: ctx.host,
          machineName: ctx.machine?.name ?? null,
          onRetryHost: ctx.onRetryHost,
          onTab: ctx.onSettingsTab,
          onChange: ctx.onSettings,
          onClose: () => ctx.onScreen('chat'),
          onSetup: () => {
            ctx.onSetupStep(0)
            ctx.onScreen('setup')
          },
        })
      }
      if (!selected) {
        const rosterLoading = ctx.rosterLoading === true || ctx.host?.status === 'checking'
        const rosterError = ctx.rosterError ?? (ctx.host?.status === 'down' ? 'host_down' : null)
        if (rosterError || rosterLoading) {
          return h(
            'main',
            { className: 'rb-main', 'data-screen': 'chat' },
            h(
              'div',
              { className: 'rb-center-empty', role: rosterError ? 'alert' : 'status' },
              h('h2', null, rosterError
                ? (rosterError === 'host_down' ? t('error.hostDown') : t('list.rosterFailed'))
                : t('list.loading')),
              rosterError ? h('p', null, t('list.rosterFailedHint')) : null,
              rosterError && ctx.onRetryRoster
                ? h('button', { type: 'button', className: 'rb-btn rb-primary', onClick: ctx.onRetryRoster }, t('list.retry'))
                : null,
            ),
          )
        }
        return h(
          'main',
          { className: 'rb-main', 'data-screen': 'chat' },
          h('div', { className: 'rb-center-empty' }, h('h2', null, t('empty.heading')), h('p', null, t(state.demo ? 'empty.body' : 'empty.bodyReal')), h('button', { type: 'button', className: 'rb-btn rb-primary', onClick: () => ctx.onScreen('newbot') }, t('newBot.create')), h('button', { type: 'button', className: 'rb-btn rb-ghost', onClick: () => { ctx.onSetupStep(0); ctx.onScreen('setup') } }, t('setup.open'))),
        )
      }
      return h(Conversation, {
        t,
        state,
        bot: selected,
        composerRef: ctx.composerRef,
        onComposer: ctx.onComposer,
        onSend: ctx.onSend,
        attachments: ctx.attachments,
        uploading: ctx.uploading,
        onAttach: ctx.onAttach,
        onRemoveAttachment: ctx.onRemoveAttachment,
        onDecide: ctx.onDecide,
        onContinue: ctx.onContinue,
        onView: ctx.onView,
        onNew: ctx.onNew,
        machine: ctx.machine,
        onStop: ctx.onStop,
        showListButton: width < 900,
        showDetailButton: width < 1120,
        primaryIntro: ctx.primaryIntro === true,
        setupMessage: ctx.setupMessageKey ? t(ctx.setupMessageKey) : '',
        rosterFull: ctx.rosterFull === true,
        onDismissPrimaryIntro: ctx.onDismissPrimaryIntro,
        onSetup: () => {
          ctx.onSetupStep(0)
          ctx.onScreen('setup')
        },
        onToggleList: ctx.onToggleList,
        onToggleDetail: ctx.onToggleDetail,
      })
    }

    function NewBotScreen({ t, onCancel, onCreate, workspaces = null, workspaceBinding = false }) {
      const [name, setName] = useState(() => t('newBot.defaultName'))
      const [job, setJob] = useState(() => t('newBot.defaultJob'))
      const [instructions, setInstructions] = useState('')
      const [workspaceId, setWorkspaceId] = useState('')
      const [busy, setBusy] = useState(false)
      const [error, setError] = useState('')
      const templateKeys = ['assistant', 'weekly', 'research']
      const applyTemplate = (key) => {
        setName(t(`newBot.template.${key}.name`))
        setJob(t(`newBot.template.${key}.job`))
        setInstructions(t(`newBot.template.${key}.instructions`))
      }
      const submit = async () => {
        if (!name.trim() || !job.trim() || busy) return
        setBusy(true)
        setError('')
        try {
          await onCreate({ name, job, instructions, workspaceId: workspaceId || undefined })
        } catch (failure) {
          setError(failure?.code === 'E_BOT_LIMIT'
            ? t('error.botLimit')
            : failure?.code === 'E_BOT_EXISTS'
              ? t('error.botExists')
              : t('error.botCreate', { message: String(failure?.message ?? failure) }))
        } finally {
          setBusy(false)
        }
      }
      return h(
        'main',
        { className: 'rb-page', 'data-screen': 'newbot' },
        h(
          'div',
          { className: 'rb-wizard-wrap' },
          h(
            'div',
            { className: 'rb-wizard' },
            h('h1', null, t('newBot.title')),
            h('p', { className: 'rb-sub' }, t('newBot.sub')),
            h(
              'div',
              { className: 'rb-templates', role: 'group', 'aria-label': t('newBot.templateTitle') },
              h('div', { className: 'rb-flabel' }, t('newBot.templateTitle')),
              templateKeys.map((key) => h(
                'button',
                { key, type: 'button', className: 'rb-template', onClick: () => applyTemplate(key) },
                h('b', null, t(`newBot.template.${key}.name`)),
                h('span', null, t(`newBot.template.${key}.job`)),
              )),
            ),
            h(BotFields, { t, name, job, instructions, onName: setName, onJob: setJob, onInstructions: setInstructions }),
            workspaceBinding ? h(
              'label',
              { className: 'rb-field-label' },
              h('span', null, t('workspace.choose')),
              h(
                'select',
                {
                  className: 'rb-field',
                  value: workspaceId,
                  onChange: (event) => setWorkspaceId(event.target.value),
                },
                h('option', { value: '' }, t('workspace.none')),
                (workspaces ?? []).map((item) => h(
                  'option',
                  { key: item.workspaceId, value: item.workspaceId },
                  `${item.title} — ${item.path}`,
                )),
              ),
            ) : null,
            error ? h('p', { className: 'rb-say', role: 'alert', style: { color: '#b45309' } }, error) : null,
            h(
              'div',
              { className: 'rb-form-foot' },
              h('button', { type: 'button', className: 'rb-btn rb-ghost', onClick: onCancel }, t('newBot.cancel')),
              h('button', {
                type: 'button',
                className: 'rb-btn rb-primary',
                disabled: busy || !name.trim() || !job.trim(),
                onClick: submit,
              }, t('newBot.create')),
            ),
          ),
        ),
      )
    }

    function SetupScreen({ t, step, flash, host, onRetryHost, onStep, onClose, onCreate, primary = null, onSavePrimary, onFlash }) {
      const [name, setName] = useState(() => (
        primary?.primaryDefault ? t('primary.defaultName') : primary?.name || t('newBot.defaultName')
      ))
      const [job, setJob] = useState(() => (
        primary?.primaryDefault ? t('primary.defaultLabel') : primary?.job || t('newBot.defaultJob')
      ))
      const [instructions, setInstructions] = useState(() => primary?.instructions || '')
      const tokenRef = useRef(null)
      const keyRef = useRef(null)
      const [tokenBusy, setTokenBusy] = useState(false)
      const [tokenError, setTokenError] = useState('')
      const [loginTab, setLoginTab] = useState('account')
      const [username, setUsername] = useState('')
      const [password, setPassword] = useState('')
      const [loginBusy, setLoginBusy] = useState('')
      const [loginError, setLoginError] = useState('')
      const [loginNote, setLoginNote] = useState('')
      const [methods, setMethods] = useState(null)
      const [wechat, setWechat] = useState(null)
      const wechatRef = useRef(null)
      const [connection, setConnection] = useState(null)
      const [machine, setMachine] = useState(null)
      const [machineLoading, setMachineLoading] = useState(false)
      const [machineBusy, setMachineBusy] = useState(false)
      const [machineError, setMachineError] = useState('')
      const [confirmCreate, setConfirmCreate] = useState(false)
      const [creating, setCreating] = useState(false)
      const [computerName, setComputerName] = useState(DEFAULT_COMPUTER)
      const steps = [
        ['dependency', 'setup.steps.dependency'],
        ['rayrun', 'setup.steps.rayrun'],
        ['key', 'setup.steps.key'],
        ['bot', 'setup.steps.bot'],
      ]
      const cloudHost = host.runtime?.name === 'rayrun-cloud-host'
      const dependency = host.status === 'loaded' ? host.dependency : null
      const dependencyLine = dependency?.status === 'ok'
        ? t('setup.dependencyOk', { version: dependency.version ?? '?' })
        : dependency?.status === 'missing'
          ? t('setup.dependencyMissing')
          : dependency?.status === 'incompatible'
            ? t('setup.dependencyIncompatible', { version: dependency.version ?? '?', required: dependency.required ?? '' })
            : t('setup.dependencyStatus')
      const configured = connection?.connection?.configured === true
      const machineImage = String(machine?.agent ?? '').trim()
      const machineImageUnsupported = Boolean(machine && !cloudHost && SHELL_ONESHOT_IMAGES.has(machineImage))
      const machineImageUnread = Boolean(machine && !machineImage)
      const canContinue = step === 0
        ? dependency?.status === 'ok'
        : step === 1
          ? configured
          : step === 2
            ? Boolean(machine)
            : step === 3
              ? Boolean(name.trim() && job.trim())
              : false
      const refreshOverview = async () => {
        const overview = await rayRpc('overview')
        setConnection(overview)
        return overview
      }
      useEffect(() => {
        if (step !== 1) return undefined
        let cancelled = false
        setMethods(null)
        void (async () => {
          try {
            const data = await rayRpc('login.methods', {})
            if (!cancelled) setMethods(data.methods)
          } catch {
            if (!cancelled) setMethods({ wechat: false })
          }
        })()
        return () => {
          cancelled = true
        }
      }, [step])
      useEffect(() => {
        if (!wechat?.flowId || wechat.status !== 'pending') return undefined
        let cancelled = false
        const timer = setInterval(() => {
          void (async () => {
            try {
              const data = await rayRpc('login.wechat.status', { flowId: wechat.flowId })
              if (cancelled) return
              if (data.status === 'authorized') {
                setWechat(null)
                setLoginNote(t('setup.wechatOk'))
                try {
                  await refreshOverview()
                } catch (error) {
                  setLoginError(t('setup.connectFailed', { message: String(error?.message ?? error) }))
                }
              } else if (data.status === 'authorizing') {
                setWechat((prev) => (prev && prev.status !== 'authorizing' ? { ...prev, status: 'authorizing' } : prev))
              } else if (data.status !== 'pending') {
                setWechat(null)
                setLoginError(data.error || t('setup.wechatFailed', { message: data.status }))
              }
            } catch (error) {
              if (!cancelled) {
                setWechat(null)
                setLoginError(t('setup.wechatFailed', { message: String(error?.message ?? error) }))
              }
            }
          })()
        }, 1000)
        return () => {
          cancelled = true
          clearInterval(timer)
        }
      }, [wechat?.flowId, wechat?.status])
      useEffect(() => {
        wechatRef.current = wechat
      }, [wechat])
      useEffect(() => () => {
        const flowId = wechatRef.current?.flowId
        if (flowId) void rayRpc('login.wechat.cancel', { flowId }).catch(() => {})
      }, [])
      useEffect(() => {
        if (step === 1) return
        const flowId = wechatRef.current?.flowId
        if (!flowId) return
        setWechat(null)
        void rayRpc('login.wechat.cancel', { flowId }).catch(() => {})
      }, [step])
      useEffect(() => {
        if (step !== 1 && step !== 2) return undefined
        let cancelled = false
        setMachineLoading(true)
        setMachineError('')
        void (async () => {
          try {
            const overview = await rayRpc('overview')
            if (cancelled) return
            setConnection(overview)
            const machines = Array.isArray(overview.machines) ? overview.machines : []
            setMachine(machines.find((item) => item.name === DEFAULT_COMPUTER) || null)
          } catch (error) {
            const detail = String(error?.message ?? error)
            if (!cancelled) setMachineError(isInternalFailure(detail)
              ? t('setup.computerReadFailed')
              : t('setup.computerLoadFailed', { message: detail }))
          } finally {
            if (!cancelled) setMachineLoading(false)
          }
        })()
        return () => {
          cancelled = true
        }
      }, [step])
      const back = () => {
        if (step === 0) onClose()
        else onStep(step - 1)
      }
      const skip = () => {
        if (step >= 3) onClose()
        else onStep(step + 1)
      }
      const next = async () => {
        if (!canContinue || creating) return
        if (step < 3) {
          onStep(step + 1)
          return
        }
        setCreating(true)
        try {
          if (primary && typeof onSavePrimary === 'function') {
            await onSavePrimary({ name, job, instructions })
          } else {
            await onCreate({ name, job, instructions })
          }
        } catch (error) {
          onFlash(t('error.botCreate', { message: String(error?.message ?? error) }))
        } finally {
          setCreating(false)
        }
      }
      const loginPassword = async () => {
        const user = username.trim()
        if (!user || !password) {
          setLoginError(t('setup.loginRequired'))
          return
        }
        setLoginBusy('password')
        setLoginError('')
        setLoginNote('')
        try {
          await rayRpc('login.password', { username: user, password })
          setPassword('')
          setLoginNote(t('setup.loginOk'))
          try {
            await refreshOverview()
          } catch (error) {
            setLoginError(t('setup.connectFailed', { message: String(error?.message ?? error) }))
          }
        } catch (error) {
          setLoginError(error?.code === 'invalid_credentials'
            ? t('setup.invalidCredentials')
            : t('setup.loginFailed', { message: String(error?.message ?? error) }))
        } finally {
          setLoginBusy('')
        }
      }
      const startWechat = async () => {
        setLoginBusy('wechat')
        setLoginError('')
        setLoginNote('')
        try {
          const data = await rayRpc('login.wechat.start', {})
          if (data.mode === 'window' && data.flowId) {
            setWechat({ flowId: data.flowId, status: 'pending' })
          } else {
            if (data.url) window.open(data.url, '_blank', 'noopener,noreferrer')
            setLoginTab('token')
            setLoginNote(t('setup.wechatBrowser'))
          }
        } catch (error) {
          setLoginError(error?.code === 'wechat_not_configured'
            ? t('setup.wechatUnavailable')
            : t('setup.wechatFailed', { message: String(error?.message ?? error) }))
        } finally {
          setLoginBusy('')
        }
      }
      const cancelWechat = async () => {
        const flowId = wechat?.flowId
        setWechat(null)
        setLoginNote('')
        if (flowId) await rayRpc('login.wechat.cancel', { flowId }).catch(() => {})
      }
      const createComputer = async () => {
        const name = computerName.trim()
        const key = keyRef.current?.value.trim() ?? ''
        setConfirmCreate(false)
        setMachineBusy(true)
        setMachineError('')
        try {
          const overview = await rayRpc('overview')
          if (overview.connection?.configured !== true) {
            setConnection(overview)
            setMachineError(t('setup.computerNeedsRayrun'))
            return
          }
          const machines = Array.isArray(overview.machines) ? overview.machines : []
          const existing = machines.find((item) => item.name === name)
          if (existing) {
            setConnection(overview)
            setMachine(existing)
            onFlash(t('setup.computerExisting', { name: existing.name ?? existing.id ?? '—' }))
            return
          }
          const defaults = overview.defaults ?? {}
          const configuredAgent = String(defaults.agent ?? '').trim()
          const agent = cloudHost
            ? CLOUD_HOST_IMAGE
            : SHELL_ONESHOT_IMAGES.has(configuredAgent) || !configuredAgent
              ? DETACHED_IMAGE
              : configuredAgent
          const result = await rayRpc('machine.create', {
            name,
            agent,
            cpu_cores: Number(defaults.cpu_cores) || 2,
            memory_mb: Math.max(2048, Number(defaults.memory_mb) || 2048),
            remote_desktop: true,
            ...(key ? { modelKey: key } : {}),
          })
          if (keyRef.current) keyRef.current.value = ''
          setConnection({ ...overview, machines: [result.machine, ...(Array.isArray(overview.machines) ? overview.machines : [])] })
          setMachine(result.machine)
          onFlash(t('setup.computerCreated', { name: result.machine?.name ?? name }))
        } catch (error) {
          const detail = String(error?.message ?? error)
          setMachineError(/token_required|unauthorized/i.test(detail)
            ? t('setup.computerNeedsRayrun')
            : isInternalFailure(detail)
              ? t('setup.computerReadFailed')
              : t('setup.computerCreateFailed', { message: detail }))
        } finally {
          setMachineBusy(false)
        }
      }
      const connectToken = async () => {
        const token = tokenRef.current?.value.trim() ?? ''
        if (!token) {
          setTokenError(t('setup.tokenRequired'))
          return
        }
        setTokenBusy(true)
        setTokenError('')
        try {
          await rayRpc('connection.save', { token })
          const overview = await rayRpc('overview')
          if (tokenRef.current) tokenRef.current.value = ''
          setConnection(overview)
        } catch (error) {
          const detail = String(error?.message ?? error)
          setTokenError(/unauthorized/i.test(detail)
            ? t('setup.tokenRejected')
            : t('setup.connectFailed', { message: detail }))
        } finally {
          setTokenBusy(false)
        }
      }
      return h(
        'main',
        { className: 'rb-page', 'data-screen': 'setup' },
        h(
          'div',
          { className: 'rb-wizard-wrap' },
          h(
            'div',
            { className: 'rb-wizard' },
            h('h1', null, t('setup.title')),
            h('p', { className: 'rb-sub' }, t('setup.sub')),
            h(
              'div',
              { className: 'rb-steps' },
              steps.map(([id, labelKey], index) => h(
                'div',
                { key: id, className: index < step ? 'rb-step rb-done' : index === step ? 'rb-step rb-step-current' : 'rb-step' },
                h('div', { className: 'rb-bar' }),
                h('div', { className: 'rb-lbl' }, t(labelKey)),
              )),
            ),
            step === 0 ? h(
              'div',
              null,
              h('h2', null, t('setup.dependencyTitle')),
              h('p', { className: 'rb-say' }, t('setup.dependencyBody')),
              h('div', { className: 'rb-faint' }, dependencyLine),
              h(
                'div',
                { className: 'rb-line', style: { marginTop: 10 } },
                h('span', { className: 'rb-faint' }, t('settings.host')),
                h(HostStatus, { t, host, onRetry: onRetryHost }),
              ),
            ) : null,
            step === 1 ? h(
              'div',
              null,
              h('h2', null, t('setup.rayrunTitle')),
              h('p', { className: 'rb-say' }, t('setup.rayrunBody')),
              h(
                'div',
                { className: 'rb-faint', style: { marginTop: 6 } },
                configured
                  ? t('setup.connected', { balance: balanceText(connection.balance), machines: connection.machines.length })
                  : t('setup.notConnected'),
              ),
              h(
                'div',
                { className: 'rb-tabs', role: 'tablist', style: { justifyContent: 'flex-start', marginTop: 12, paddingLeft: 0, paddingRight: 0 } },
                h('button', {
                  type: 'button',
                  className: loginTab === 'account' ? 'rb-tab rb-active' : 'rb-tab',
                  role: 'tab',
                  'aria-selected': loginTab === 'account' ? 'true' : 'false',
                  onClick: () => {
                    setLoginTab('account')
                    setLoginError('')
                  },
                }, t('setup.loginTabAccount')),
                h('button', {
                  type: 'button',
                  className: loginTab === 'token' ? 'rb-tab rb-active' : 'rb-tab',
                  role: 'tab',
                  'aria-selected': loginTab === 'token' ? 'true' : 'false',
                  onClick: () => {
                    setLoginTab('token')
                    setLoginError('')
                  },
                }, t('setup.useToken')),
              ),
              loginTab === 'account' ? h(
                'div',
                null,
                h(
                  'div',
                  { className: 'rb-line', style: { marginTop: 10 } },
                  h('input', {
                    className: 'rb-field',
                    value: username,
                    autoComplete: 'username',
                    spellCheck: false,
                    placeholder: t('setup.loginUsername'),
                    'aria-label': t('setup.loginUsername'),
                    onChange: (event) => setUsername(event.target.value),
                  }),
                ),
                h(
                  'div',
                  { className: 'rb-line', style: { marginTop: 9 } },
                  h('input', {
                    className: 'rb-field',
                    type: 'password',
                    value: password,
                    autoComplete: 'current-password',
                    placeholder: t('setup.loginPassword'),
                    'aria-label': t('setup.loginPassword'),
                    onChange: (event) => setPassword(event.target.value),
                    onKeyDown: (event) => {
                      if (event.key === 'Enter' && !loginBusy) void loginPassword()
                    },
                  }),
                  h('button', {
                    type: 'button',
                    className: 'rb-btn rb-primary',
                    disabled: Boolean(loginBusy),
                    onClick: () => void loginPassword(),
                  }, loginBusy === 'password' ? t('setup.loginBusy') : t('setup.loginAction')),
                ),
                h('p', { className: 'rb-faint' }, t('setup.loginHint')),
                methods?.wechat ? (
                  wechat ? h(
                    'div',
                    { className: 'rb-line', style: { marginTop: 9 } },
                    h('span', { className: 'rb-faint' }, wechat.status === 'authorizing' ? t('setup.wechatAuthorizing') : t('setup.wechatWaiting')),
                    h('button', { type: 'button', className: 'rb-btn', onClick: () => void cancelWechat() }, t('setup.wechatCancel')),
                  ) : h(
                    'button',
                    {
                      type: 'button',
                      className: 'rb-btn rb-wechat',
                      style: { marginTop: 9 },
                      disabled: Boolean(loginBusy),
                      onClick: () => void startWechat(),
                    },
                    t('setup.wechatAction'),
                  )
                ) : methods ? h('p', { className: 'rb-faint' }, t('setup.wechatUnavailable')) : null,
              ) : h(
                'div',
                null,
                h(
                  'div',
                  { className: 'rb-line', style: { marginTop: 10 } },
                  h('input', {
                    ref: tokenRef,
                    className: 'rb-field',
                    type: 'password',
                    autoComplete: 'off',
                    spellCheck: false,
                    placeholder: t('setup.tokenPlaceholder'),
                    'aria-label': t('setup.tokenPlaceholder'),
                  }),
                  h('button', { type: 'button', className: 'rb-btn', disabled: tokenBusy, onClick: connectToken }, tokenBusy ? t('setup.connecting') : t('setup.connect')),
                ),
                h('p', { className: 'rb-faint' }, t('setup.tokenHint')),
              ),
              loginError ? h('p', { className: 'rb-say', role: 'alert', style: { color: '#b45309' } }, loginError) : null,
              tokenError ? h('p', { className: 'rb-say', role: 'alert', style: { color: '#b45309' } }, tokenError) : null,
              loginNote ? h('p', { className: 'rb-faint', role: 'status' }, loginNote) : null,
            ) : null,
            step === 2 ? h(
              'div',
              null,
              h('h2', null, t('setup.computerTitle')),
              h('p', { className: 'rb-say' }, t('setup.computerBody')),
              machineLoading ? h('p', { className: 'rb-faint' }, t('setup.computerChecking')) : null,
              !machineLoading && machine ? h(
                'div',
                null,
                h('p', { className: 'rb-say' }, t('setup.computerExisting', { name: machine.name ?? machine.id ?? '—' })),
                h('p', { className: 'rb-faint' }, t('setup.computerExistingHint')),
                machineImageUnsupported ? h('p', { className: 'rb-say', role: 'status', style: { color: '#b45309' } }, t('setup.imageUnsupported')) : null,
                machineImageUnread ? h('p', { className: 'rb-say', role: 'status', style: { color: '#b45309' } }, t('computer.imageUnread')) : null,
              ) : null,
              !machineLoading && !machine && !configured ? h('p', { className: 'rb-say', role: 'status' }, t('setup.computerNeedsRayrun')) : null,
              !machineLoading && !machine && configured ? h(
                'div',
                null,
                h(
                  'div',
                  { className: 'rb-line' },
                  h('input', {
                    className: 'rb-field',
                    value: computerName,
                    maxLength: 64,
                    placeholder: t('setup.computerName'),
                    'aria-label': t('setup.computerName'),
                    onChange: (event) => {
                      setComputerName(event.target.value)
                      setConfirmCreate(false)
                    },
                  }),
                ),
                h(
                  'div',
                  { className: 'rb-line', style: { marginTop: 9 } },
                  h('input', {
                    ref: keyRef,
                    className: 'rb-field',
                    type: 'password',
                    autoComplete: 'off',
                    spellCheck: false,
                    placeholder: t('setup.computerKeyPlaceholder'),
                    'aria-label': t('setup.computerKeyPlaceholder'),
                  }),
                ),
                h('p', { className: 'rb-faint' }, t('setup.computerKeyHint')),
                confirmCreate ? h(
                  'div',
                  { className: 'rb-stop-confirm', role: 'status', style: { marginTop: 10 } },
                  h('p', null, t('setup.computerConfirm', { name: computerName.trim() })),
                  h(
                    'div',
                    { className: 'rb-line' },
                    h('button', {
                      type: 'button',
                      className: 'rb-btn rb-primary',
                      disabled: machineBusy,
                      onClick: createComputer,
                    }, machineBusy ? t('setup.computerCreating') : t('setup.computerConfirmAction')),
                    h('button', {
                      type: 'button',
                      className: 'rb-btn rb-ghost',
                      disabled: machineBusy,
                      onClick: () => setConfirmCreate(false),
                    }, t('setup.computerConfirmCancel')),
                  ),
                ) : h(
                  'div',
                  { className: 'rb-line', style: { marginTop: 10 } },
                  h('button', {
                    type: 'button',
                    className: 'rb-btn rb-primary',
                    disabled: machineBusy || !computerName.trim(),
                    onClick: () => setConfirmCreate(true),
                  }, t('setup.computerCreate')),
                ),
                h('p', { className: 'rb-faint' }, t('setup.computerCost')),
              ) : null,
              machineError ? h('p', { className: 'rb-say', role: 'alert', style: { color: '#b45309' } }, machineError) : null,
            ) : null,
            step === 3 ? h(
              'div',
              null,
              h('h2', null, t('setup.botTitle')),
              h('p', { className: 'rb-say' }, t('setup.botBody')),
              primary ? h('p', { className: 'rb-faint' }, t('primary.setupHint')) : null,
              h(BotFields, { t, name, job, instructions, onName: setName, onJob: setJob, onInstructions: setInstructions }),
            ) : null,
            flash ? h('p', { className: 'rb-say', role: 'status', style: { color: '#b45309' } }, flash) : null,
            h(
              'div',
              { className: 'rb-form-foot' },
              h('button', { type: 'button', className: 'rb-btn rb-ghost', disabled: creating, onClick: back }, t('setup.back')),
              h(
                'div',
                { className: 'rb-line' },
                h('button', { type: 'button', className: 'rb-btn rb-ghost', disabled: creating, onClick: skip }, t('setup.skip')),
                h('button', { type: 'button', className: 'rb-btn rb-primary', disabled: creating || !canContinue, onClick: next }, t('setup.continue')),
              ),
            ),
          ),
        ),
      )
    }

    function SettingsScreen({ t, lang, state, host, machineName, onRetryHost, onTab, onChange, onClose, onSetup }) {
      const shownLang = state.settings.lang || lang || 'zh'
      const cloudHost = host.runtime?.name === 'rayrun-cloud-host'
      const targetImage = cloudHost ? CLOUD_HOST_IMAGE : DETACHED_IMAGE
      const [usage, setUsage] = useState(null)
      const [usageLoading, setUsageLoading] = useState(true)
      const [usageError, setUsageError] = useState('')
      const [computerOpen, setComputerOpen] = useState(false)
      const [computerBusy, setComputerBusy] = useState(false)
      const [computerError, setComputerError] = useState('')
      const [computerResult, setComputerResult] = useState(null)
      const [update, setUpdate] = useState(null)
      const [updateBusy, setUpdateBusy] = useState(false)
      const [updateError, setUpdateError] = useState('')
      const [updateCopy, setUpdateCopy] = useState('')
      const [notifyStatus, setNotifyStatus] = useState(() => {
        if (typeof Notification === 'undefined') return 'unsupported'
        return Notification.permission
      })
      useEffect(() => {
        let cancelled = false
        void (async () => {
          try {
            const overview = await rayRpc('overview')
            if (!cancelled) setUsage(overview)
          } catch (error) {
            if (!cancelled) setUsageError(String(error?.message ?? error))
          } finally {
            if (!cancelled) setUsageLoading(false)
          }
        })()
        return () => {
          cancelled = true
        }
      }, [])
      const usageConfigured = usage?.connection?.configured === true
      const usageHours = Number(usage?.usage?.vm_hours)
      const usageLine = usageLoading
        ? t('settings.hostChecking')
        : usageError
          ? t('settings.usageFailedShort')
          : usageConfigured
            ? t('settings.usageLine', {
                balance: balanceText(usage.balance),
                hours: Number.isFinite(usageHours) ? usageHours.toFixed(1) : '—',
                machines: Array.isArray(usage.machines) ? usage.machines.length : 0,
              })
            : t('settings.usageConnect')
      const checkUpdates = async () => {
        if (updateBusy) return
        setUpdateBusy(true)
        setUpdateError('')
        setUpdateCopy('')
        try {
          setUpdate(await hostRpc('update.check'))
        } catch (error) {
          setUpdate(null)
          setUpdateError(String(error?.message ?? error))
        } finally {
          setUpdateBusy(false)
        }
      }
      const copyUpdateCommand = async () => {
        if (!update?.command) return
        try {
          await navigator.clipboard.writeText(update.command)
          setUpdateCopy('copied')
        } catch {
          setUpdateCopy('failed')
        }
      }
      const notificationsOn = state.settings.notifications === true
      const notificationsBlocked = notifyStatus === 'denied' || notifyStatus === 'unsupported'
      const toggleNotifications = async () => {
        if (notificationsOn) {
          onChange({ notifications: false })
          return
        }
        if (typeof Notification === 'undefined') {
          setNotifyStatus('unsupported')
          return
        }
        let permission = Notification.permission
        if (permission === 'default') {
          try {
            permission = await Notification.requestPermission()
          } catch {
            permission = Notification.permission
          }
        }
        setNotifyStatus(permission)
        onChange({ notifications: permission === 'granted' })
      }
      const machines = Array.isArray(usage?.machines)
        ? usage.machines.filter((machine) => machine?.status !== 'Terminated')
        : []
      const currentMachine = (machineName
        ? machines.find((machine) => machine.name === machineName || machine.id === machineName)
        : null) || pickMachine(machines) || null
      const openComputer = () => {
        setComputerOpen(true)
        setComputerError('')
        setComputerResult(null)
      }
      const submitComputerUpdate = async () => {
        if (computerBusy || !currentMachine) return
        setComputerBusy(true)
        setComputerError('')
        setComputerResult(null)
        try {
          const body = await hostRpc('computer.update', {
            machine: currentMachine.name || currentMachine.id,
            confirmed: true,
          })
          setComputerResult(body)
          setComputerOpen(false)
          const overview = await rayRpc('overview').catch(() => null)
          if (overview) setUsage(overview)
        } catch (error) {
          setComputerError(String(error?.message ?? error))
        } finally {
          setComputerBusy(false)
        }
      }
      const tabs = ['account', 'usage', 'computer', 'updates', 'appearance']
      const onTabKey = (event, id) => {
        const index = tabs.indexOf(id)
        let next = null
        if (event.key === 'ArrowRight') next = (index + 1) % tabs.length
        else if (event.key === 'ArrowLeft') next = (index - 1 + tabs.length) % tabs.length
        else if (event.key === 'Home') next = 0
        else if (event.key === 'End') next = tabs.length - 1
        if (next === null) return
        event.preventDefault()
        const target = tabs[next]
        onTab(target)
        requestAnimationFrame(() => document.getElementById(`rb-settings-tab-${target}`)?.focus())
      }
      return h(
        'main',
        { className: 'rb-page', 'data-screen': 'settings' },
        h(
          'div',
          { className: 'rb-page-inner' },
          h('button', {
            type: 'button',
            className: 'rb-btn rb-ghost rb-back',
            'aria-label': t('setup.back'),
            onClick: onClose,
          }, `← ${t('setup.back')}`),
          h('h1', null, t('settings.title')),
          h('p', { className: 'rb-sub' }, t('settings.sub')),
          h(
            'div',
            { className: 'rb-snav', role: 'tablist', 'aria-label': t('settings.title') },
            tabs.map((id) => h(
              'button',
              {
                type: 'button',
                key: id,
                id: `rb-settings-tab-${id}`,
                role: 'tab',
                'aria-selected': state.settingsTab === id ? 'true' : 'false',
                'aria-controls': 'rb-settings-panel',
                tabIndex: state.settingsTab === id ? 0 : -1,
                className: state.settingsTab === id ? 'rb-active' : '',
                onClick: () => onTab(id),
                onKeyDown: (event) => onTabKey(event, id),
              },
              t(`settings.${id}`),
            )),
          ),
          h(
            'div',
            { className: 'rb-settings-panel', role: 'tabpanel', id: 'rb-settings-panel', 'aria-labelledby': `rb-settings-tab-${state.settingsTab}` },
          state.settingsTab === 'account' ? h(
            'div',
            { id: 'rb-settings-account' },
            h(
              'div',
              { className: 'rb-srow' },
              h('div', { className: 'rb-l' }, t('settings.rayrunAccount'), h('small', null, t('settings.rayrunHint'))),
              h(
                'button',
                { type: 'button', className: 'rb-status', onClick: onSetup },
                h('span', { className: 'rb-dot', 'aria-hidden': 'true' }),
                t('settings.setup'),
              ),
            ),
            h(
              'div',
              { className: 'rb-srow' },
              h('div', { className: 'rb-l' }, t('settings.host'), h('small', null, t('settings.hostHint'))),
              h(HostStatus, { t, host, onRetry: onRetryHost }),
            ),
            h(
              'div',
              { className: 'rb-srow' },
              h('div', { className: 'rb-l' }, t('settings.plugin'), h('small', null, t('settings.pluginHint', { version: host.dependency?.version ?? '—' }))),
              h(
                'span',
                { className: 'rb-status' },
                h('span', {
                  className: host.status === 'loaded' && (host.dependency?.status === 'missing' || host.dependency?.status === 'incompatible') ? 'rb-dot rb-danger' : 'rb-dot rb-working',
                  'aria-hidden': 'true',
                }),
                t(
                  host.status !== 'loaded'
                    ? 'settings.pluginUnknown'
                    : host.dependency?.status === 'missing'
                      ? 'settings.pluginMissing'
                      : host.dependency?.status === 'incompatible'
                        ? 'settings.pluginIncompatible'
                        : 'settings.pluginOk',
                ),
              ),
            ),
            APP_SHELL ? h(
              'div',
              { className: 'rb-srow' },
              h('div', { className: 'rb-l' }, t('settings.uninstall'), h('small', null, t('settings.uninstallHint'))),
              h('button', {
                type: 'button',
                className: 'rb-btn rb-danger',
                onClick: () => window.rayrunShell?.requestUninstall?.(),
              }, t('settings.uninstallAction')),
            ) : null,
          ) : null,
          state.settingsTab === 'usage' ? h(
            'div',
            { id: 'rb-settings-usage' },
            h(
              'div',
              { className: 'rb-srow' },
              h('div', { className: 'rb-l' }, t('settings.usage'), h('small', null, t('settings.usageHint'))),
              h(
                'span',
                { className: 'rb-status' },
                h('span', {
                  className: usageError ? 'rb-dot rb-danger' : usageLoading || !usageConfigured ? 'rb-dot' : 'rb-dot rb-working',
                  'aria-hidden': 'true',
                }),
                usageLine,
              ),
            ),
            h(
              'div',
              { className: 'rb-srow' },
              h('div', { className: 'rb-l' }, t('settings.lowBalance'), h('small', null, t('settings.lowBalanceHint'))),
              h(
                'label',
                { className: 'rb-money' },
                h('span', { 'aria-hidden': 'true' }, '¥'),
                h('input', {
                  value: state.settings.lowBalance,
                  style: { width: 76 },
                  inputMode: 'decimal',
                  'aria-label': t('settings.lowBalance'),
                  onChange: (event) => onChange({ lowBalance: event.target.value.replace(/[^\d.]/g, '').slice(0, 8) }),
                }),
              ),
            ),
          ) : null,
          state.settingsTab === 'computer' ? h(
            'section',
            { id: 'rb-settings-computer', className: 'rb-computer-card' },
            h(
              'div',
              { className: 'rb-computer-head' },
              h(
                'div',
                null,
                h('div', { className: 'rb-computer-title' }, t('settings.computer')),
                h('div', { className: 'rb-computer-desc' }, t('settings.computerHint')),
              ),
              h('button', {
                type: 'button',
                className: 'rb-btn',
                disabled: computerBusy || !usageConfigured || !currentMachine,
                onClick: openComputer,
              }, t('settings.computerUpdate')),
            ),
            usageLoading
              ? h('div', { className: 'rb-computer-meta' }, t('settings.hostChecking'))
              : !usageConfigured
                ? h('div', { className: 'rb-computer-meta' }, t('settings.computerNotConnected'))
                : !currentMachine
                  ? h('div', { className: 'rb-computer-meta' }, t('settings.computerNoMachine'))
                  : h('div', { className: 'rb-computer-meta' }, t('settings.computerCurrent', {
                      name: currentMachine.name ?? currentMachine.id,
                      image: currentMachine.agent || '—',
                    })),
            computerResult ? h('div', { className: 'rb-computer-meta' }, t(
              computerResult.previous?.destroyed ? 'settings.computerUpdated' : 'settings.computerUpdatedKept',
              {
                image: computerResult.machine?.image ?? targetImage,
                name: computerResult.previous?.name ?? '—',
              },
            )) : null,
            computerError ? h('div', { className: 'rb-computer-meta rb-computer-error', role: 'alert' }, t('settings.computerUpdateFailed', { message: computerError })) : null,
            computerOpen && currentMachine ? h(
              'div',
              { className: 'rb-computer-form' },
              h('div', { className: 'rb-faint' }, t('settings.computerTarget', { image: targetImage })),
              h('div', { className: 'rb-faint' }, t('settings.computerBillable')),
              h('div', { className: 'rb-faint' }, t('settings.computerUpdateHint')),
              h(
                'div',
                { className: 'rb-line' },
                h('button', {
                  type: 'button',
                  className: 'rb-btn rb-ghost',
                  disabled: computerBusy,
                  onClick: () => {
                    setComputerOpen(false)
                    setComputerError('')
                  },
                }, t('settings.computerCancel')),
                h('button', {
                  type: 'button',
                  className: 'rb-btn rb-primary',
                  disabled: computerBusy,
                  onClick: submitComputerUpdate,
                }, computerBusy ? t('settings.computerUpdating') : t('settings.computerConfirm')),
              ),
              computerBusy ? h('div', { className: 'rb-faint' }, t('settings.computerUpdating')) : null,
            ) : null,
          ) : null,
          state.settingsTab === 'updates' ? h(
            'div',
            { id: 'rb-settings-updates', className: 'rb-srow rb-update-row' },
            h('div', { className: 'rb-l' }, t('settings.updates'), h('small', null, t('settings.updatesHint'))),
            h(
              'div',
              { className: 'rb-update-col' },
              h('button', {
                type: 'button',
                className: 'rb-btn',
                disabled: updateBusy,
                onClick: checkUpdates,
              }, updateBusy ? t('settings.checkingUpdates') : t('settings.checkUpdates')),
              updateError ? h('div', { className: 'rb-update-msg rb-update-error', role: 'alert' }, t('settings.updateCheckFailed', { message: updateError })) : null,
              update && !updateError ? h(
                'div',
                { className: 'rb-update-msg' },
                update.updateAvailable ? h(
                  'div',
                  null,
                  h('div', null, t('settings.updateAvailable', { latest: update.latest, current: update.current })),
                  h('div', { className: 'rb-faint' }, t('settings.updateCommandHint')),
                  h('div', { className: 'rb-update-cmd' }, h('code', null, update.command || '')),
                  h(
                    'div',
                    { className: 'rb-line' },
                    h('button', {
                      type: 'button',
                      className: 'rb-btn rb-ghost',
                      onClick: copyUpdateCommand,
                    }, updateCopy === 'copied' ? t('settings.updateCopied') : t('settings.copyUpdateCommand')),
                    updateCopy === 'failed' ? h('span', { className: 'rb-faint' }, t('settings.updateCopyFailed')) : null,
                  ),
                  h('div', { className: 'rb-faint' }, t('settings.updateRestart')),
                ) : h('div', null, t('settings.upToDate', { channel: update.channel, current: update.current })),
              ) : null,
            ),
          ) : null,
          state.settingsTab === 'appearance' ? h(
            'div',
            { id: 'rb-settings-appearance' },
            h(
              'div',
              { className: 'rb-srow' },
              h('div', { className: 'rb-l' }, t('settings.language'), h('small', null, t('settings.languageHint'))),
              h(
                'select',
                {
                  value: shownLang,
                  'aria-label': t('settings.language'),
                  onChange: (event) => onChange({ lang: event.target.value }),
                },
                h('option', { value: 'zh' }, t('settings.langZh')),
                h('option', { value: 'en' }, t('settings.langEn')),
              ),
            ),
            h(
              'div',
              { className: 'rb-srow' },
              h('div', { className: 'rb-l' }, t('settings.notifications'), h('small', null, t('settings.notificationsHint'))),
              h('button', {
                type: 'button',
                className: 'rb-btn',
                disabled: !notificationsOn && notificationsBlocked,
                onClick: toggleNotifications,
              }, notificationsOn
                ? t('settings.notificationsOn')
                : notifyStatus === 'denied'
                  ? t('settings.notificationsDenied')
                  : notifyStatus === 'unsupported'
                    ? t('settings.notificationsUnsupported')
                    : t('settings.notificationsEnable')),
            ),
          ) : null,
        ),
        ),
      )
    }

    function PanelIcon({ size }) {
      const edge = typeof size === 'number' && size > 0 ? size : 20
      return h(
        'svg',
        {
          width: edge,
          height: edge,
          viewBox: '0 0 24 24',
          fill: 'none',
          stroke: 'currentColor',
          strokeWidth: 1.7,
          strokeLinecap: 'round',
          strokeLinejoin: 'round',
          'aria-hidden': 'true',
        },
        h('rect', { x: 3.2, y: 4.2, width: 17.6, height: 12.4, rx: 2 }),
        h('path', { d: 'M8 20.4h8M12 16.6v3.8' }),
        h('circle', { cx: 9, cy: 10.4, r: 1.1 }),
        h('circle', { cx: 15, cy: 10.4, r: 1.1 }),
      )
    }

    return {
      inject: ['slots', 'locale', 'workspaces'],
      apply(ctx) {
        ctx.slots.inject('sidebar.panellist', () =>
          ctx.slots.register(
            {
              name: 'sidebar.panellist',
              id: PANEL_ID,
              order: 30,
              label: () => {
                try {
                  const id = String((ctx.get?.('locale') ?? ctx.locale)?.getLocale?.()?.active ?? '')
                  return id.toLowerCase().startsWith('zh') ? ZH.panel.label : EN.panel.label
                } catch {
                  return 'Bots'
                }
              },
            },
            PanelIcon,
          ),
        )
        ctx.slots.inject('main', () => {
          const dispose = ctx.slots.register(
            {
              name: 'main',
              key: PANEL_ID,
            },
            (props) => (typeof props?.useWorkspaces === 'function'
              ? h(BotsWithWorkspaces, { ctx, useWorkspaces: props.useWorkspaces })
              : h(BotsApp, { ctx })),
          )
          // Bots is the product surface: activate it on entry when DSH exposes
          // the layout service. Without that service, stay on the DSH page.
          ctx.inject?.(['layout'], (child) => {
            try {
              child.layout.selectPanel(PANEL_ID)
            } catch (error) {
              ctx.logger?.warn?.(`dsh-rayrun-bots: could not activate Bots: ${String(error?.message ?? error)}`)
            }
          })
          return dispose
        })
      },
    }
  },
})
