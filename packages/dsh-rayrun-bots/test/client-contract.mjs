/**
 * Client-shell contract.
 *
 * The page is one file, so the locale catalogs are embedded next to
 * locale/en.json and locale/zh.json. This check keeps those copies identical,
 * requires the v0.1 copy deck, and refuses a client that still shows the A1
 * placeholder or reaches off the machine. The only requests are the same-origin
 * host health check, the host roster/session RPC, and the cloud-computer
 * plugin's same-origin RPC.
 *
 *   node test/client-contract.mjs
 */
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const client = readFileSync(path.join(root, 'client.js'), 'utf8')
const proposal = readFileSync(path.join(root, 'cloud-host/lib/proposal.mjs'), 'utf8')
const en = JSON.parse(readFileSync(path.join(root, 'locale/en.json'), 'utf8'))
const zh = JSON.parse(readFileSync(path.join(root, 'locale/zh.json'), 'utf8'))

function extractCatalog(source, name) {
  const token = `const ${name} = `
  const start = source.indexOf(token)
  assert.notEqual(start, -1, `missing ${name} catalog`)
  let i = start + token.length
  while (source[i] === ' ' || source[i] === '\n') i += 1
  assert.equal(source[i], '{', `${name} catalog must be an object literal`)
  let depth = 0
  let inString = false
  let escaped = false
  for (let j = i; j < source.length; j += 1) {
    const ch = source[j]
    if (inString) {
      if (escaped) escaped = false
      else if (ch === '\\') escaped = true
      else if (ch === '"') inString = false
      continue
    }
    if (ch === '"') inString = true
    else if (ch === '{') depth += 1
    else if (ch === '}') {
      depth -= 1
      if (depth === 0) return JSON.parse(source.slice(i, j + 1))
    }
  }
  throw new Error(`unterminated ${name} catalog`)
}


function extractClientFunction(source, name) {
  const start = source.indexOf(`function ${name}(`)
  assert.notEqual(start, -1, `missing ${name}`)
  const signatureEnd = source.indexOf(') {', start)
  assert.notEqual(signatureEnd, -1, `missing body for ${name}`)
  const body = signatureEnd + 2
  let depth = 0
  let quote = null
  let escaped = false
  for (let index = body; index < source.length; index += 1) {
    const char = source[index]
    if (quote !== null) {
      if (escaped) escaped = false
      else if (char === '\\') escaped = true
      else if (char === quote) quote = null
      continue
    }
    if (char === '"' || char === "'" || char === '`') {
      quote = char
      continue
    }
    if (char === '{') depth += 1
    else if (char === '}') {
      depth -= 1
      if (depth === 0) return source.slice(start, index + 1)
    }
  }
  throw new Error(`unterminated ${name}`)
}

const embeddedEn = extractCatalog(client, 'EN')
const embeddedZh = extractCatalog(client, 'ZH')
assert.deepEqual(embeddedEn, en, 'client EN catalog drifted from locale/en.json')
assert.deepEqual(embeddedZh, zh, 'client ZH catalog drifted from locale/zh.json')

function flatten(value, prefix = '', out = []) {
  for (const [key, child] of Object.entries(value)) {
    const next = prefix ? `${prefix}.${key}` : key
    if (child && typeof child === 'object' && !Array.isArray(child)) flatten(child, next, out)
    else out.push(next)
  }
  return out
}

const keys = new Set(flatten(en))
const required = [
  'list.search',
  'list.newBot',
  'list.loading',
  'list.rosterFailed',
  'list.rosterFailedHint',
  'list.retry',
  'list.showArchived',
  'list.hideArchived',
  'list.pinned',
  'empty.bodyReal',
  'attention.needs',
  'attention.unread',
  'attention.working',
  'panel.label',
  'panel.showList',
  'panel.showDetail',
  'approval.title',
  'approval.allowOnce',
  'approval.deny',
  'approval.waits',
  'approval.newPending',
  'approval.expires',
  'approval.expired',
  'approval.irreversible',
  'approval.outside',
  'approval.originChat',
  'approval.originBackground',
  'approval.viaSource',
  'approval.riskOutside',
  'approval.riskIrreversible',
  'approval.riskStart',
  'approval.riskResume',
  'approval.riskStop',
  'approval.riskPause',
  'approval.riskUnknown',
  'approval.parseError',
  'approval.expiredRunning',
  'approval.stopComputer',
  'approval.stopConfirm',
  'approval.stopConfirmAction',
  'approval.cancel',
  'chat.working',
  'chat.workingWith',
  'chat.archived',
  'chat.errorDetails',
  'chat.retry',
  'chat.delegationFromTo',
  'notice.teammateCreated',
  'notice.teammateCreateFailed',
  'notice.teammateCreateUnavailable',
  'notice.teammateUpdated',
  'notice.teammateUpdateFailed',
  'notice.teammateUpdateUnavailable',
  'notice.memoryRetained',
  'notice.memoryRetainedNone',
  'notice.memoryRetainedRedacted',
  'notice.memoryRetainedRedactionFailed',
  'notice.memoryRetainedSupersedeFailed',
  'notice.memoryRetainedMore',
  'notice.memoryRetainFailed',
  'chat.simulatedReply',
  'chat.simulatedSnippet',
  'chat.simulatedApprovalTitle',
  'chat.simulatedApprovalMeta',
  'chat.simulatedTarget',
  'chat.sendFailed',
  'chat.runtimeUnavailable',
  'chat.historyFailed',
  'chat.turnTimeout',
  'chat.machineStopped',
  'chat.imageUnsupported',
  'chat.imageOutdated',
  'chat.workerNoReply',
  'chat.turnInterrupted',
  'empty.threadReal',
  'draft.send',
  'draft.discard',
  'details.recent',
  'details.recentEmpty',
  'details.recentEmptyHint',
  'details.memory',
  'memory.files',
  'memory.loading',
  'memory.loadFailed',
  'memory.previewFailed',
  'memory.empty',
  'memory.emptyHint',
  'memory.status',
  'memory.active',
  'memory.inactive',
  'memory.expire',
  'memory.expireConfirm',
  'memory.expiredDone',
  'memory.supersede',
  'memory.supersedeConfirm',
  'memory.supersededDone',
  'memory.actionFailed',
  'memory.rememberTitle',
  'memory.rememberHint',
  'memory.rememberPlaceholder',
  'memory.remember',
  'memory.rememberBusy',
  'memory.rememberDone',
  'memory.rememberFailed',
  'memory.export',
  'memory.exporting',
  'memory.exportedDone',
  'memory.secretWarning',
  'memory.delete',
  'memory.deleteConfirm',
  'memory.deleting',
  'memory.deletedDone',
  'memory.autoRetain',
  'memory.autoRetainHint',
  'memory.autoRetainUnsupported',
  'memory.autoRetainFailed',
  'memory.refreshPages',
  'memory.refreshPagesConfirm',
  'memory.refreshPagesDone',
  'memory.refreshPagesFailed',
  'memory.pages.files',
  'memory.pages.loading',
  'memory.pages.loadFailed',
  'memory.pages.previewFailed',
  'memory.pages.empty',
  'memory.pages.emptyHint',
  'receipt.failed',
  'details.upcoming',
  'details.computer',
  'details.usage',
  'details.createdBy',
  'details.edit',
  'details.save',
  'details.cancel',
  'details.editRequired',
  'details.editFailed',
  'details.edited',
  'details.avatar',
  'details.avatarLetter',
  'details.avatarColor',
  'details.avatarHint',
  'details.avatarInvalid',
  'details.archive',
  'details.archiveConfirm',
  'details.archived',
  'details.archivedNote',
  'details.archivedFlash',
  'details.archiveFailed',
  'details.restore',
  'details.restored',
  'details.restoreFailed',
  'details.deletePermanently',
  'details.deletePermanentlyConfirm',
  'details.hostAuthoritative',
  'routine.emptyHint',
  'routine.paused',
  'routine.every',
  'routine.everyHours',
  'routine.everyDays',
  'routine.origin',
  'routine.add',
  'routine.titleLabel',
  'routine.promptLabel',
  'routine.minutesLabel',
  'routine.costHint',
  'routine.create',
  'routine.cancel',
  'routine.remove',
  'routine.createFailed',
  'routine.updateFailed',
  'routine.removeFailed',
  'library.emptyHint',
  'computer.live',
  'computer.reconnecting',
  'computer.sleeping',
  'computer.paused',
  'computer.unreachable',
  'computer.burnLine',
  'computer.image',
  'computer.imageUnread',
  'computer.hostManaged',
  'computer.open',
  'computer.noMachine',
  'computer.noMachineShort',
  'computer.stop',
  'computer.stopConfirm',
  'computer.stopConfirmAction',
  'computer.cancel',
  'computer.stopping',
  'computer.stopped',
  'computer.stopTimeout',
  'computer.stopFailed',
  'computer.connectFirst',
  'computer.popupBlocked',
  'computer.openDesktop',
  'computer.starting',
  'computer.startTimeout',
  'computer.noDesktop',
  'computer.openFailed',
  'computer.opened',
  'computer.passwordTitle',
  'computer.passwordBody',
  'computer.passwordEmpty',
  'computer.copy',
  'computer.copied',
  'computer.copyFailed',
  'computer.close',
  'usage.liveLine',
  'usage.botLine',
  'usage.botTotal',
  'preview.badge',
  'preview.demoBadge',
  'preview.sample',
  'preview.demoBanner',
  'preview.demoSnippet',
  'notice.cloud',
  'user.you',
  'user.youInitials',
  'setup.open',
  'setup.imageUnsupported',
  'setup.rayrunTitle',
  'setup.loginTabAccount',
  'setup.loginUsername',
  'setup.loginPassword',
  'setup.loginAction',
  'setup.invalidCredentials',
  'setup.wechatAction',
  'setup.wechatWaiting',
  'setup.wechatBrowser',
  'setup.computerTitle',
  'setup.computerExisting',
  'setup.computerNeedsRayrun',
  'setup.computerLoadFailed',
  'setup.computerReadFailed',
  'setup.computerCreate',
  'setup.computerCreated',
  'setup.computerCreateFailed',
  'setup.computerCost',
  'setup.computerConfirm',
  'setup.computerConfirmAction',
  'setup.computerConfirmCancel',
  'notice.recovering',
  'notice.sleeping',
  'notice.paused',
  'cost.low',
  'cost.lowShort',
  'settings.setup',
  'settings.uninstall',
  'settings.uninstallHint',
  'settings.uninstallAction',
  'settings.usageHint',
  'settings.usageLine',
  'settings.usageConnect',
  'settings.usageFailed',
  'settings.usageFailedShort',
  'settings.notifications',
  'settings.notificationsHint',
  'settings.notificationsEnable',
  'settings.notificationsOn',
  'settings.notificationsDenied',
  'settings.notificationsUnsupported',
  'settings.computer',
  'settings.computerHint',
  'settings.computerCurrent',
  'settings.computerUpdate',
  'settings.computerUpdateHint',
  'settings.computerTarget',
  'settings.computerNoMachine',
  'settings.computerNotConnected',
  'settings.computerBillable',
  'settings.computerConfirm',
  'settings.computerCancel',
  'settings.computerUpdating',
  'settings.computerUpdated',
  'settings.computerUpdatedKept',
  'settings.computerUpdateFailed',
  'settings.updates',
  'settings.updatesHint',
  'settings.checkUpdates',
  'settings.checkingUpdates',
  'settings.updateAvailable',
  'settings.upToDate',
  'settings.updateCheckFailed',
  'settings.updateCommandHint',
  'settings.copyUpdateCommand',
  'settings.updateCopied',
  'settings.updateCopyFailed',
  'settings.updateRestart',
  'settings.host',
  'settings.hostHint',
  'settings.hostChecking',
  'settings.hostLoaded',
  'settings.hostReady',
  'settings.retry',
  'error.hostDown',
  'error.botCreate',
  'error.botExists',
  'newBot.createTeammate',
  'newBot.teammateHint',
  'newBot.createdRecovered',
  'newBot.templateTitle',
  'newBot.template.assistant.name',
  'newBot.template.weekly.name',
  'newBot.template.research.name',
  'context.menu',
  'context.pin',
  'context.unpin',
  'context.markUnread',
  'context.markRead',
  'context.rename',
  'context.copyId',
  'context.copied',
  'context.copyFailed',
  'context.hide',
  'context.delete',
  'context.pinned',
  'context.unpinned',
  'context.markedUnread',
  'context.markedRead',
  'context.actionFailed',
  'persona.template',
]
for (const key of required) assert.equal(keys.has(key), true, `missing copy-deck key ${key}`)

assert.equal(zh.approval.allowOnce, '仅批准这一次')
assert.equal(zh.approval.deny, '拒绝')
assert.equal(zh.approval.warning, '这会把数据发到你的电脑之外，且无法撤销。')
assert.equal(zh.sample.nora.user, '总结上周的 PR，并起草每周摘要。发布前等我确认。')
assert.equal(zh.notice.reconnecting, '电脑正在重连… 5 秒后重试')
assert.equal(zh.setup.useToken, '使用 API Token')
assert.equal(zh.setup.steps.key, '云电脑')
assert.equal(zh.setup.connectedShort, '已连接')
assert.equal(zh.newBot.title, '新建 Bot')
assert.equal(zh.settings.title, '设置')
assert.equal(en.newBot.defaultJob, zh.newBot.defaultJob)

// Chinese is the primary UI language: it is the fallback for an unknown locale,
// while an explicit DSH or in-product choice still wins.
const resolveSource = client.match(/function resolveLang\(dshId, override\) \{[\s\S]*?\n    \}/)
assert.ok(resolveSource, 'missing resolveLang')
const resolveLang = new Function(`${resolveSource[0]}\nreturn resolveLang`)()
assert.equal(resolveLang('', ''), 'zh', 'unknown locale falls back to Chinese')
assert.equal(resolveLang('zh-CN', ''), 'zh')
assert.equal(resolveLang('en-US', ''), 'en')
assert.equal(resolveLang('en-US', 'zh'), 'zh', 'the in-product choice wins over DSH')
assert.equal(resolveLang('zh-CN', 'en'), 'en')
assert.match(client, /inject: \['slots', 'locale', 'workspaces'\]/, 'the client waits for the DSH locale and workspace services')
assert.match(client, /getLocale\?\.\(\)\?\.active/, 'reads the active locale from the DSH snapshot')
assert.equal(client.includes('getLocale?.()?.id'), false, 'DSH locale snapshots have no id field')
assert.match(client, /locale\.setLocale\(partial\.lang\)/, 'language choice is written back to DSH')
const zhOption = client.indexOf("h('option', { value: 'zh' }")
const enOption = client.indexOf("h('option', { value: 'en' }")
assert.ok(zhOption !== -1 && enOption !== -1 && zhOption < enOption, 'Chinese option comes first')

assert.equal(client.includes('The bot layer is under construction'), false)
assert.equal(client.includes('A1 skeleton'), false)
assert.match(client, /M2\.97 12\.92A2 2 0 0 0 2 14\.63/)
assert.match(client, /fill: '#003d9b'/)
assert.match(client, /stroke: '#fff'/)
assert.equal((client.match(/fetch\(/g) || []).length, 3)
assert.match(client, /fetch\('\/plugins\/rayrun-bots\?action=health'/)
assert.ok(client.includes('/plugins/rayrun-bots/attachments?botId='), 'attachment upload stays same-origin')
assert.match(client, /fetch\(path, \{[\s\S]*?method: 'POST'/)
assert.match(client, /pluginRpc\('\/plugins\/rayrun\/rpc'/)
assert.match(client, /pluginRpc\('\/plugins\/rayrun-bots'/)
assert.match(client, /hostRpc\('bots\.list'\)/)
assert.match(client, /hostRpc\('bots\.create'/)
assert.match(client, /bots\.create returned no bot/)
assert.match(client, /newBot\.createdRecovered/)
assert.match(client, /rosterState\(current, roster\)/)
assert.match(client, /fresh\.find\(\(bot\) => bot\.name === name\)/)
assert.match(client, /rb-templates/)
assert.match(client, /rb-template/)
assert.match(client, /newBot\.templateTitle/)
assert.match(client, /newBot\.createTeammate/)
assert.match(client, /rb-new-teammate/)
assert.match(client, /error\.botExists/)
assert.match(client, /hostRpc\('session\.history'/)
assert.match(client, /tail: true/)
assert.match(client, /hostRpc\('session\.send'/)
assert.match(client, /sessionErrorText/)
assert.match(client, /sessionWorking\(/)
assert.match(client, /applySession/)
assert.match(client, /appendSessionError/)
assert.match(client, /SESSION_POLL_MS/)
assert.match(client, /SESSION_POLL_LIMIT_MS/)
assert.match(client, /kind === 'error'/)
assert.match(client, /empty\.threadReal/)
assert.match(client, /source: 'real'/)
assert.match(client, /machine\.password/)
assert.match(client, /overview\.connection\?\.configured !== true/)
assert.match(client, /machine\.desktopRepair/)
assert.match(client, /verb: 'stop'/)
assert.equal(client.includes("'destroy'"), false)
assert.match(client, /machine\.create/)
assert.match(client, /machines\.find\(\(item\) => item\.name === name\)/)
assert.match(client, /const pickMachine =/)
assert.match(client, /item\.remote_desktop && item\.desktop_url/)
assert.match(client, /item\.status === 'Running' && item\.remote_desktop && item\.desktop_url/)
assert.match(client, /machines\.find\(\(item\) => item\.status === 'Running'\)/)
assert.match(client, /machineStatus\(machine\.status\)/)
assert.match(client, /realOverview/)
assert.match(client, /realMachine/)
assert.match(client, /body\.computers\?\.\[bot\.id\]/)
assert.match(client, /machineFor\(selected\)/)
assert.match(client, /disabled: !available/)
assert.match(client, /computer: session\?\.computer \?\? bot\.computer/)
assert.equal(client.includes('computer.takeOver'), false)
assert.match(client, /onTab\('library'\)/)
// Real bots derive their recent feed from the transcript; demo bots keep the
// scripted receipts. No new host RPC or storage is involved. The executable
// checks live in test/receipts.mjs.
assert.match(client, /function recentReceipts\(bot\)/)
assert.match(client, /if \(bot\.source !== 'real'\) return bot\.receipts/)
assert.match(client, /function receiptTitleOf/)
assert.match(client, /function receiptTimeOf/)
assert.match(client, /function chronological/)
assert.match(client, /const messages = chronological\(merged\)/)
assert.match(client, /slice\(-3\)/)
assert.match(client, /stateKey: entry\.kind === 'error' \? 'receipt\.failed' : 'receipt\.done'/)
assert.match(client, /const receipts = recentReceipts\(bot\)/)
assert.match(client, /const showRecent = bot\.source !== 'real' \|\| bot\.historyLoaded/)
assert.match(client, /receipt\.titleKey \? t\(receipt\.titleKey\) : receipt\.title/)
assert.match(client, /receipt\.metaKey \? t\(receipt\.metaKey\) : receipt\.meta/)
// The real Library/Memory tabs share one cloud-file viewer.
assert.match(client, /hostRpc\(`\$\{surface\}\.list`/)
assert.match(client, /hostRpc\(`\$\{surface\}\.read`/)
assert.match(client, /function RealFiles/)
assert.match(client, /function RealLibrary/)
assert.match(client, /function RealMemory/)
assert.match(client, /kind: 'pages'/)
assert.match(client, /'data-surface': kind/)
assert.match(client, /onTab\('memory'\)/)
assert.match(client, /t\('details\.memory'\)/)
assert.match(client, /className: 'rb-library-file'/)
assert.match(client, /downloadLibraryFile/)
assert.match(client, /t\('files\.previewUnavailable'\)/)
assert.match(client, /function memoryMetaRows/)
assert.match(client, /hostRpc\('memory\.expire'/)
assert.match(client, /hostRpc\('memory\.supersede'/)
assert.match(client, /hostRpc\('memory\.export'/)
assert.match(client, /hostRpc\('memory\.remember'/)
assert.match(client, /kind === 'pages' \? 'memory\.pages\.delete' : 'memory\.delete'/)
assert.match(client, /hostRpc\('memory\.settings\.get'/)
assert.match(client, /hostRpc\('memory\.settings\.update'/)
assert.match(client, /hostRpc\('memory\.refreshPages'/)
assert.match(client, /notice\?\.code === 'memory-retained'/)
assert.match(client, /notice\?\.code === 'memory-retain-failed'/)
const translate = (key, vars = {}) => {
  const template = key.split('.').reduce((value, part) => (value == null ? undefined : value[part]), en)
  return String(template ?? key).replace(/\{(\w+)\}/g, (_, name) => String(vars[name] ?? ''))
}
const noticeText = new Function('t', `${extractClientFunction(client, 'noticeText')}\nreturn noticeText`)(translate)
const retainedNotice = noticeText(translate, {
  code: 'memory-retained',
  data: {
    files: ['memory/new.md'],
    redacted: [{ file: 'memory/new.md', kinds: ['token'] }],
    redactionFailed: [{ file: 'memory/bad.md', reason: 'file is not valid UTF-8' }],
    supersedeFailed: [{ file: 'memory/new.md', reason: 'replacement metadata is invalid' }],
    filesMore: 9,
  },
})
assert.match(retainedNotice, /Sensitive content redacted in: memory\/new\.md/)
assert.match(retainedNotice, /Could not redact sensitive content in: memory\/bad\.md/)
assert.match(retainedNotice, /Could not mark notes as superseded: memory\/new\.md/)
assert.match(retainedNotice, /\(9 more not shown\)/)
assert.match(client, /notice\.memoryRetainedRedacted/)
assert.match(client, /notice\.memoryRetainedRedactionFailed/)
assert.match(client, /memory\.deleteConfirm/)
assert.match(client, /memory\.autoRetainUnsupported/)
assert.match(client, /memory\.refreshPagesConfirm/)
assert.match(client, /downloadTextFile/)
assert.match(client, /memory\.secretWarning/)
assert.equal(/t\('library\.(?:refresh|retry|previewLoading|previewUnavailable|download|close)'\)/.test(client), false)
assert.match(client, /machine\?\.pricing\?\.vm_cents_per_hour/)
assert.match(client, /computer\.burnLine/)
assert.match(client, /E_MACHINE_STOPPED: 'chat\.machineStopped'/)
assert.match(client, /E_IMAGE_UNSUPPORTED: 'chat\.imageUnsupported'/)
assert.match(client, /E_GUESTD_OUTDATED: 'chat\.imageOutdated'/)
assert.match(client, /const CLOUD_HOST_IMAGE = 'dsh-bot@1'/)
assert.match(client, /cloudHost\s*\n\s*\? CLOUD_HOST_IMAGE/)
assert.match(client, /E_WORKER_NO_REPLY: 'chat\.workerNoReply'/)
assert.match(client, /message\.code === 'E_WORKER_NO_REPLY'/)
assert.match(client, /rb-error-detail/)
assert.match(client, /MISSING_CREDENTIAL/)
assert.match(client, /const DETACHED_IMAGE = 'deepseek-harness@1'/)
assert.match(client, /const SHELL_ONESHOT_IMAGES = new Set\(\['dsh-bot@1', 'dsh-bot-devcheck@1'\]\)/)
assert.match(client, /SHELL_ONESHOT_IMAGES\.has\(configuredAgent\)/)
assert.match(client, /!cloudHost && SHELL_ONESHOT_IMAGES\.has\(image\)/)
assert.match(client, /machineImageUnsupported/)
assert.match(client, /t\('setup\.imageUnsupported'\)/)
assert.match(client, /host\.runtime\?\.name === 'rayrun-cloud-host'/)
assert.match(client, /runtime: body\.runtime \?\? null/)
assert.match(client, /t\('computer\.image', \{ image \}\)/)
assert.match(client, /t\('computer\.imageUnread'\)/)
assert.match(client, /bot\?\.session\?\.image/)
assert.match(client, /machineImageUnread/)
assert.match(client, /agent,\s*\n\s*cpu_cores:/)
assert.match(client, /E_TURN_POLL_TIMEOUT/)
assert.match(client, /approval\.expiredRunning/)
assert.match(client, /approval\.stopComputer/)
assert.match(client, /h\('div', \{ className: 'rb-error-text' \}, entry\.text\)[\s\S]{0,400}h\(\s*'details',\s*\{ className: 'rb-error-code' \}/)
assert.match(client, /RETRYABLE_SESSION_ERRORS/)
assert.match(client, /rb-error-retry/)
assert.match(client, /E_BOT_ARCHIVED: 'chat\.archived'/)
assert.match(client, /archived: bot\.deletedAt !== undefined/)
assert.match(client, /hostRpc\('bots\.archive'/)
assert.match(client, /hostRpc\('bots\.restore'/)
assert.match(client, /details\.archiveConfirm/)
assert.match(client, /details\.archivedNote/)
assert.match(client, /details\.hostAuthoritative/)
assert.match(client, /list\.showArchived/)
assert.match(client, /rb-archived-toggle/)
assert.match(client, /disabled: !!bot\.working \|\| bot\.archived/)
assert.match(client, /canEditRoutines = bot\.source === 'real' && !bot\.archived/)
assert.match(client, /\['account', 'usage', 'computer', 'updates', 'appearance'\]/)
assert.match(client, /const targetImage = cloudHost \? CLOUD_HOST_IMAGE : DETACHED_IMAGE/)
assert.match(client, /t\('settings\.computerTarget', \{ image: targetImage \}\)/)
assert.match(client, /hostRpc\('computer\.update', \{\s*machine: currentMachine\.name \|\| currentMachine\.id,\s*confirmed: true,?\s*\}\)/s)
assert.equal(client.includes('settings.computerImage'), false)
assert.equal(client.includes('settings.computerCredential'), false)
assert.match(client, /settings\.computerUpdated/)
assert.match(client, /settings\.computerConfirm/)
assert.match(client, /hostRpc\('update\.check'\)/)
assert.match(client, /navigator\.clipboard\.writeText\(update\.command\)/)
assert.match(client, /settings\.updateAvailable/)
assert.match(client, /disabled: updateBusy/)
assert.equal(client.includes('settings.idle'), false)
assert.equal(client.includes('settings.notify'), false)
assert.equal(client.includes('state.settings.idle'), false)
// Notifications are opt-in and only fire while the page is hidden.
assert.equal(client.includes('state.settings.notifications'), true)
assert.match(client, /new Notification\(title, \{ body:/)
assert.match(client, /Notification\.permission !== 'granted'/)
assert.match(client, /document\.hidden/)
assert.match(client, /Notification\.requestPermission\(\)/)
assert.match(client, /document\.title = attentionCount > 0 \?/)
assert.match(client, /notificationsRef\.current = state\.settings\.notifications === true/)
assert.match(client, /modelKey/)
assert.match(client, /disabled: machineBusy \|\| !computerName\.trim\(\)/)
// Creating a billable computer needs an explicit second step; Cancel leaves
// billing untouched. Paused is distinct from Stopped and can be resumed.
assert.match(client, /const \[confirmCreate, setConfirmCreate\] = useState\(false\)/)
assert.match(client, /onClick: \(\) => setConfirmCreate\(true\)/)
assert.match(client, /confirmCreate \? h\(/)
assert.match(client, /t\('setup\.computerConfirm', \{ name: computerName\.trim\(\) \}\)/)
assert.match(client, /t\('setup\.computerConfirmAction'\)/)
assert.match(client, /t\('setup\.computerConfirmCancel'\)/)
assert.match(client, /setConfirmCreate\(false\)/)
assert.match(client, /status === 'Paused' \? 'paused'/)
assert.match(client, /t\('computer\.paused'\)/)
assert.match(client, /paused \? 'notice\.paused'/)
assert.match(client, /\['live', 'reconnecting', 'sleeping', 'paused', 'unreachable'\]/)
assert.equal(client.includes('setup.keySave'), false)
assert.equal(client.includes('setup.keyIgnored'), false)
assert.equal(client.includes('settings.connected'), false)
assert.match(client, /desktop_url/)
assert.match(client, /window\.open\(/)
assert.match(client, /const opened = Boolean\(win\) && !win\.closed/)
assert.match(client, /setDesktop\(\{ url, password: secret, copied: false, blocked: !opened \}\)/)
assert.match(client, /href: desktop\.url/)
assert.match(client, /rel: 'noopener noreferrer'/)
assert.match(client, /url\.protocol === 'https:' \|\| url\.protocol === 'http:'/)
assert.match(client, /mode: 'same-origin'/)
assert.match(client, /credentials: 'same-origin'/)
assert.match(client, /cache: 'no-store'/)
assert.match(client, /signal: controller\.signal/)
assert.match(client, /AbortController/)
assert.match(client, /body\.plugin !== 'rayrun-bots'/)
assert.match(client, /if \(!response\.ok\) throw/)
assert.match(client, /const body = await response\.json\(\)/)
assert.match(client, /version: String\(body\.version \?\? ''\)/)
assert.doesNotMatch(client, /Authorization|Bearer\s/)
assert.equal(client.includes('localStorage'), false)
assert.equal(client.includes('sessionStorage'), false)
assert.equal(/console\.(log|debug|info|warn|error)\(/.test(client), false)
// The page may only talk to its own host: no other transport, no absolute URL,
// and no HTML-injection sink for bot- or cloud-supplied text.
for (const forbidden of [
  'XMLHttpRequest', 'WebSocket', 'EventSource', 'sendBeacon',
  'dangerouslySetInnerHTML', 'innerHTML', 'outerHTML', 'insertAdjacentHTML',
]) {
  assert.equal(client.includes(forbidden), false, `client must not use ${forbidden}`)
}
assert.doesNotMatch(client, /https?:\/\//, 'client must not embed an absolute URL')
for (const screen of ['chat', 'newbot', 'setup', 'settings']) {
  assert.match(client, new RegExp(`data-screen': '${screen}'`))
}
assert.match(client, /data-screen': 'chat'[\s\S]*library/)
assert.match(client, /'data-state': approval\.state/)
assert.match(client, /approval\.state === 'expired'/)
assert.match(client, /t\('approval\.expired'\)/)
assert.match(client, /t\('approval\.expires', \{ n: approval\.expiresMin \}\)/)
assert.match(client, /rb-card-expired/)
assert.match(client, /FIRST_RUN_PREVIEW/)
assert.match(client, /const OPEN_SETUP = PREVIEW\.get\('setup'\) === '1'/)
assert.match(client, /screen: OPEN_SETUP \? 'setup' : 'chat'/)
assert.match(client, /PREVIEW\.get\('preview'\) === '1'/)
assert.match(client, /demoBots\(\)/)
assert.match(client, /state\.demo \? h\('span', \{ className: 'rb-preview-pill' \}/)
assert.match(client, /t\('notice\.cloud'\)/)
assert.match(client, /t\('user\.you'\)/)
assert.match(client, /t\('setup\.open'\)/)
assert.match(client, /t\('settings\.pluginHint', \{ version: host\.dependency\?\.version/)
assert.match(client, /state\.bots\.length === 0/)
assert.match(client, /rb-firstrun/)
assert.match(client, /rb-thread-welcome/)
assert.match(client, /kind === 'working'/)
assert.match(client, /rb-working-row/)
// Working presence is the avatar motion, with the action revealed on hover.
assert.match(client, /function Avatar\(\{ size, name, avatar, text, className, state \}\)/)
assert.match(client, /rb-state-working/)
assert.match(client, /rb-working-hint/)
assert.match(client, /state: working \? 'working' : null/)
assert.match(client, /title: working \? actionText : undefined/)
assert.match(client, /const snippet = working \? actionText : botSnippet\(bot, t\)/)
// A teammate-updated notice can carry a new monogram avatar.
assert.match(client, /data\.avatar\.kind === 'monogram'/)
assert.match(client, /avatar: patch\.avatar \?\? bot\.avatar/)
// Phase labels come from deterministic DSH events, not model-authored status.
assert.match(client, /function workingAction\(t, progress\)/)
assert.match(client, /chat\.phaseThinking/)
assert.match(client, /chat\.phaseTool/)
assert.match(client, /chat\.phaseProblem/)
assert.match(client, /chat\.phaseSolving/)
assert.match(client, /chat\.phaseWriting/)
assert.match(client, /chat\.simulatedApprovalTitle/)
assert.match(client, /setTimeout\(/)
assert.match(client, /disabled: !!bot\.working/)
assert.match(client, /rb-card-fields/)
assert.match(client, /rb-chip/)
assert.match(client, /approval\.originChat/)
assert.match(client, /approval\.riskOutside/)
assert.match(client, /targetKey/)
assert.match(client, /risk: \['outside', 'irreversible'\]/)
// A transient sync failure (sleeping machine, Rayrun not connected yet) must
// not stop the approval/list poll; the next tick retries.
assert.match(client, /await hostRpc\('approvals\.sync', \{ botId: selected\.id \}\)\.catch\(\(\) => null\)/)
assert.doesNotMatch(client, /catch \{\s*if \(timer\) clearInterval\(timer\)\s*\}/)
assert.match(client, /const APPROVAL_PARSE_ERROR = '\[\[rayrun-approval-parse-error\]\]'/)
assert.match(proposal, /export const APPROVAL_PARSE_ERROR = '\[\[rayrun-approval-parse-error\]\]'/)
assert.match(client, /kind: typeof kind === 'string' \? kind : null/)
assert.match(client, /approval\.kind === 'rayrun\.machine\.start'/)
assert.match(client, /approval\.kind === 'rayrun\.machine\.resume'/)
assert.match(client, /approval\.kind === 'rayrun\.machine\.stop'/)
assert.match(client, /approval\.kind === 'rayrun\.machine\.pause'/)
assert.match(client, /approval\.riskUnknown/)
assert.match(client, /t\('approval\.parseError'\)/)
assert.match(client, /approval\.state === 'allowed' \|\| approval\.state === 'denied' \|\| approval\.state === 'execution-failed'/)
assert.match(client, /function EmptyBlock/)
assert.match(client, /'data-empty': name/)
assert.match(client, /h\(EmptyBlock, \{ name: 'recent'/)
assert.match(client, /h\(EmptyBlock, \{ name: 'routines'/)
assert.match(client, /h\(EmptyBlock, \{ name: 'library'/)
assert.match(client, /details\.recentEmptyHint/)
assert.match(client, /routine\.emptyHint/)
assert.match(client, /library\.emptyHint/)
assert.match(client, /rb-count/)
assert.match(client, /count\(receipts\.length\)/)
assert.match(client, /count\(bot\.routines\.length\)/)
assert.match(client, /count\(items\.length\)/)
assert.match(client, /LOW_BALANCE_PREVIEW/)
assert.match(client, /COMPUTER_PREVIEW/)
assert.match(client, /computer: COMPUTER_PREVIEW/)
assert.match(client, /'data-state': status/)
assert.equal(client.includes('rb-st rb-st-${status}'), true)
assert.equal(client.includes("'data-low': low ? 'true' : 'false'"), true)
assert.equal(client.includes('rb-usage-low'), true)
assert.match(client, /usage: payload\?\.usage \?\? bot\.usage \?\? null/)
assert.match(client, /botUsage: bot\.usage/)
assert.match(client, /t\('usage\.botTotal', \{ total: formatTokens\(tokens\) \}\)/)
assert.equal(client.includes("t('usage.botTotal', { tokens:"), false)
assert.match(client, /'data-bot-tokens': String\(tokens\)/)
assert.match(client, /usage\.botLine/)
assert.match(client, /usage\.botTotal/)
assert.match(client, /function Notice/)
assert.match(client, /notice\.sleeping/)
assert.match(client, /!computer \|\| computer === 'live'\) return null/)
assert.match(client, /PREVIEW\.get\('computer'\)\s*: null/)
assert.match(client, /rb-danger/)
assert.match(client, /function ChatList\(\{ t, state, rows, selected, primary = null, activeId = null, searchRef, searchButtonRef, low,/)
assert.match(client, /const current = primary \|\| selected/)
assert.match(client, /rb-current rb-current-btn/)
assert.match(client, /rb-row rb-row-active/)
assert.match(client, /rb-chat-head/)
assert.match(client, /low \? 'rb-textbtn rb-textbtn-low' : 'rb-textbtn'/)
assert.match(client, /low \? h\('span', \{ className: 'rb-dot rb-needs'/)
assert.match(client, /cost\.lowShort/)
assert.match(client, /const threadRef = useRef\(null\)/)
assert.match(client, /className: 'rb-thread', ref: threadRef/)
assert.match(client, /thread\.scrollTop = thread\.scrollHeight/)
assert.match(client, /\[bot\.id, bot\.messages\.length, bot\.session\?\.lastSeq\]/)
assert.match(client, /autoFocus: true/)
assert.match(client, /focusComposer: false/)
assert.match(client, /focusComposer: true/)
assert.match(client, /const composerRef = useRef\(null\)/)
assert.match(client, /composerRef\.current\?\.focus\(\)/)
assert.match(client, /function Conversation\(\{ t, state, bot, composerRef,/)
assert.match(client, /ref: composerRef/)
assert.match(client, /function SettingsScreen\(\{ t, lang, state, host, machineName, onRetryHost, onTab, onChange, onClose, onSetup \}\)/)
assert.match(client, /position: fixed; inset: var\(--dsh-frame-chrome-top, 0px\) 0 0 0; z-index: 10;/)
assert.equal(client.includes('backToDsh'), false)
assert.equal(client.includes("t('list.backToHarness')"), true)
assert.match(client, /function BackIcon\(\)/)
assert.match(client, /layout\?\.selectPanel\?\.\(null\)/)
assert.match(client, /child\.layout\.selectPanel\(PANEL_ID\)/)
assert.match(client, /primaryBotId/)
assert.match(client, /primaryCreatedAt/)
assert.match(client, /primaryIntroSeen/)
assert.match(client, /hostRpc\('bots\.dismissPrimaryIntro'\)/)
assert.match(client, /primary\.introTitle/)
assert.match(client, /primary\.introDismissFailed/)
assert.match(client, /primary\.setupConnect/)
assert.match(client, /primary\.setupComputer/)
assert.match(client, /primary\.setupAction/)
assert.match(client, /primary\.rosterFullTitle/)
assert.match(client, /primary\.rosterFullBody/)
assert.match(client, /rosterFull/)
assert.match(client, /function PrimaryBanners/)
assert.match(client, /workingBotId/)
assert.match(client, /rb-row-working/)
assert.match(client, /delegation-mirror-busy/)
assert.match(client, /delegation-mirror-failed/)
assert.match(client, /Number\(b\.primary\) - Number\(a\.primary\)/)
assert.match(client, /primaryDefault/)
assert.match(client, /hostRpc\('bots\.update'/)
assert.equal(client.includes("t('primary.badge')"), true)
assert.equal(client.includes("t('primary.defaultName')"), true)
assert.equal(client.includes("t('primary.setupHint')"), true)
assert.match(client, /BotsWithWorkspaces/)
assert.match(client, /useWorkspaces/)
assert.match(client, /snapshot\?\.items/)
assert.match(client, /workspaceBinding/)
assert.match(client, /workspaceStale/)
assert.match(client, /workspaceId/)
assert.doesNotMatch(client, /hostRpc\('bots\.update', \{ id: [^,]+,\s*path:/)
assert.equal(client.includes("t('details.workspace')"), true)
assert.equal(client.includes("t('workspace.bind')"), true)
assert.equal(client.includes("t('workspace.stale')"), true)
assert.match(client, /document\.title = attentionCount > 0 \?/)
assert.match(client, /className: 'rb-preview-pill'/)
assert.equal(client.includes('rb-btn rb-ghost rb-back'), true)
assert.equal(client.includes("'aria-label': t('setup.back')"), true)
assert.match(client, /function HostStatus/)
assert.equal(client.includes("'data-host': 'checking'"), true)
assert.equal(client.includes("'data-host': 'loaded'"), true)
assert.equal(client.includes("'data-host': 'down'"), true)
assert.match(client, /settings\.hostLoaded/)
assert.match(client, /settings\.retry/)
assert.match(client, /function tickApprovals/)
assert.match(client, /setInterval\(\(\) => setState\(tickApprovals\), 60 \* 1000\)/)
assert.match(client, /state: 'expired', expiresMin: 0/)
assert.match(client, /bot\.attention === 'needs' && !stillPending/)
assert.match(client, /snippetKey: botExpired && !stillPending \? 'approval\.expired'/)
assert.match(client, /time: botExpired && !stillPending \? clock\(\) : bot\.time/)
assert.match(client, /Number\.isFinite\(approval\.expiresMin\)/)
assert.match(client, /const routinesPaused = bot\.routines\.length > 0 && bot\.routines\.every\(\(routine\) => !routine\.on\)/)
assert.equal(client.includes("'data-paused': 'true'"), true)
assert.match(client, /t\('routine\.paused'\)/)
assert.match(client, /rb-paused/)
assert.match(client, /function avatarFor\(/)
assert.match(client, /function avatarHue\(/)
assert.match(client, /avatar: bot\.avatar/)
assert.match(client, /avatar: current\.avatar/)
assert.match(client, /avatar: updated\.avatar \?\? item\.avatar/)
assert.match(client, /className: 'rb-avatar-edit'/)
assert.match(client, /className: draft\.avatar\.hue === hue \? 'rb-swatch rb-active' : 'rb-swatch'/)
assert.match(client, /function ContextMenu\(/)
assert.match(client, /className: 'rb-context'/)
assert.match(client, /onContextMenu: openContextMenu/)
assert.match(client, /hostRpc\(action === 'pin' \? 'bots\.pin' : 'bots\.unpin'/)
assert.match(client, /hostRpc\(action === 'unread' \? 'bots\.markUnread' : 'bots\.markRead'/)
assert.match(client, /pinned: bot\.pinnedAt !== undefined/)
assert.match(client, /unread: bot\.unreadAt !== undefined/)
assert.match(client, /editRequest: \{ botId: bot\.id, nonce: Date\.now\(\) \}/)
assert.match(client, /copyText\(id\)/)
assert.match(client, /document\.execCommand\('copy'\)/)
assert.match(client, /function rosterOrder\(/)
assert.match(client, /function noticeRosterPatches\(/)
assert.match(client, /noticeRosterPatches\(body\.messages\)/)
assert.match(client, /noticeRosterPatches\(history\.messages\)/)
assert.match(client, /details\.avatarHint/)
assert.match(client, /details\.avatarInvalid/)
assert.match(client, /function realRoutine/)
assert.match(client, /hostRpc\('routines\.sync'/)
assert.match(client, /hostRpc\('routines\.create'/)
assert.match(client, /hostRpc\('routines\.update'/)
assert.match(client, /hostRpc\('routines\.remove'/)
assert.match(client, /function intervalLabel/)
assert.match(client, /intervalLabel\(t, routine\.everyMinutes\)/)
assert.match(client, /routine\.everyDays/)
assert.match(client, /routine\.everyHours/)
assert.match(client, /t\('routine\.costHint'\)/)
assert.match(client, /message\.origin === 'routine'/)
assert.match(client, /t\('routine\.origin'\)/)
assert.match(client, /onCreateRoutine/)
assert.match(client, /onRemoveRoutine/)

// The Bots frame covers the Harness shell: covered columns are inert, overlays stay live.
assert.match(client, /function shellSiblings\(frame\)/)
assert.match(client, /\[class\*="overlayLayer"\]/)
assert.match(client, /element\.inert = true/)
assert.match(client, /element\.removeAttribute\('aria-hidden'\)/)
// The setup stepper must not collide with the chat-list .rb-current block.
assert.match(client, /rb-step rb-step-current/)
assert.equal(client.includes('rb-step rb-current'), false)
// Usage errors lead with a human line; the raw message stays in a disclosure.
assert.match(client, /t\('settings\.usageFailedShort'\)/)
assert.match(client, /DEMO_PREVIEW \|\| LOW_BALANCE_PREVIEW/)
// Narrow screens keep list and details mutually exclusive.
assert.match(client, /width < 900 \? \{ forceDetail: false \}/)
assert.match(client, /width < 900 \? \{ forceList: false \}/)
assert.match(client, /panel\.showList/)
assert.match(client, /panel\.showDetail/)
// Settings navigation is a real tablist/tabpanel, with arrow-key movement.
assert.match(client, /role: 'tablist'/)
assert.match(client, /role: 'tabpanel'/)
assert.match(client, /'aria-selected'/)
assert.match(client, /event\.key === 'ArrowRight'/)
// Composer is a growing textarea; Shift+Enter is a newline.
assert.match(client, /h\('textarea', \{/)
assert.match(client, /composer\.style\.height = 'auto'/)
// Attachments: a real attach button, a hidden file input, size limits and the
// dedicated upload route. The send path forwards only the returned ids.
assert.match(client, /t\('composer\.attach'\)/)
assert.match(client, /type: 'file'/)
assert.match(client, /ATTACHMENT_MAX_FILES = 5/)
assert.match(client, /ATTACHMENT_MAX_BYTES = 10 \* 1024 \* 1024/)
assert.match(client, /\/plugins\/rayrun-bots\/attachments\?botId=/)
assert.match(client, /attachmentIds/)
assert.match(client, /rb-attach-chip/)
assert.match(client, /attachments\.length >= ATTACHMENT_MAX_FILES/)
assert.match(client, /'aria-required': 'true'/)
assert.match(client, /Boolean\(name\.trim\(\) && job\.trim\(\)\)/)
assert.match(client, /if \(step !== 1 && step !== 2\) return undefined/)
assert.match(client, /disabled: busy \|\| !name\.trim\(\) \|\| !job\.trim\(\)/)
// Setup signs in through dsh-rayrun-computer's published RPC; the password
// stays in page memory and the host stores only the token.
assert.match(client, /rayRpc\('login\.methods'/)
assert.match(client, /rayRpc\('login\.password'/)
assert.match(client, /rayRpc\('login\.wechat\.start'/)
assert.match(client, /rayRpc\('login\.wechat\.status'/)
assert.match(client, /rayRpc\('login\.wechat\.cancel'/)
assert.match(client, /setPassword\(''\)/)
assert.match(client, /window\.open\(data\.url/)
// The setup computer step only reuses the dedicated rayrun-bot machine.
assert.match(client, /machines\.find\(\(item\) => item\.name === DEFAULT_COMPUTER\)/)
assert.doesNotMatch(client, /machines\.find\(\(item\) => item\.name === name\) \|\| pickMachine/)
// The native shell hides the back-to-Harness control; the DSH plugin keeps it.
assert.match(client, /const APP_SHELL =/)
assert.match(client, /rayrun_bot_shell=app/)
assert.match(client, /hideBack: APP_SHELL/)
assert.match(client, /hideBack \? null : h\('button'/)
assert.equal(client.includes("t('list.backToHarness')"), true)
// The App-only uninstall button asks the shell to run its native uninstaller.
assert.match(client, /window\.rayrunShell\?\.requestUninstall\?\.\(\)/)
assert.match(client, /settings\.uninstallAction/)
assert.match(client, /rb-btn rb-danger/)
// Context menu has a keyboard path and roving focus.
assert.match(client, /event\.key !== 'ContextMenu'/)
assert.match(client, /event\.key === 'ArrowDown'/)
assert.match(client, /tabIndex: -1/)
// Approval arrival is announced through the polite live region.
assert.match(client, /t\('approval\.newPending', \{ count: pending\.length \}\)/)
// A stored avatar hue outside the presets remains selectable and visible.
assert.match(client, /swatchHues/)
assert.match(client, /\[draft\.avatar\.hue, \.\.\.AVATAR_HUES\]/)
assert.match(client, /function PinIcon/)
assert.match(client, /state\.demo \? 'empty\.body' : 'empty\.bodyReal'/)
assert.match(client, /bot\.pinned && !bot\.primary/)
assert.match(client, /className: 'rb-money'/)
assert.match(client, /className: 'rb-sec rb-workspace-sec'/)
assert.match(client, /className: 'rb-sec rb-instructions'/)
assert.equal(client.includes("'details.workspace'"), true)
assert.ok(client.indexOf("h(ComputerBlock") < client.indexOf("showRecent ? h("), 'computer status leads the details activity')

console.log('client contract ok')
