/**
 * CPCE student Webmail through Microsoft Outlook REST.
 *
 * `webmail.cpce-polyu.edu.hk` is an Outlook on the web entry. The student's
 * CPCE account is federated as `studentnumber@common.cpce-polyu.edu.hk`. The
 * Outlook web client uses a first-party public client; the same delegated
 * Outlook resource can be acquired with the password grant from the
 * organisations token endpoint, then used against the Outlook REST API v2.0.
 * Only a short-lived access token is kept, in memory, for this process.
 * @module cpce-portal/webmail
 */
import { readFile, writeFile, mkdir } from 'node:fs/promises'
import { basename, dirname, isAbsolute, relative, resolve } from 'node:path'
import { decodeEntities } from './shared.js'
import { materialsRoot, resolveCwd } from '../vendor/cpce-core/paths.js'

/** A readable error for a rejected Webmail sign-in. */
export class WebmailAuthError extends Error {
  constructor(message) {
    super(message)
    this.name = 'WebmailAuthError'
  }
}

/** An Outlook REST error, with the HTTP status and Microsoft error code. */
export class WebmailApiError extends Error {
  constructor(status, code, message) {
    super(`${message}${code ? ` [${code}]` : ''}`)
    this.name = 'WebmailApiError'
    this.status = status
    this.code = code
  }
}

const WEBMAIL_SELECT =
  'Id,Subject,From,ToRecipients,CcRecipients,ReceivedDateTime,SentDateTime,IsRead,HasAttachments,BodyPreview,Importance,WebLink,InternetMessageId'

const MESSAGE_SELECT =
  'Id,Subject,From,ToRecipients,CcRecipients,BccRecipients,ReceivedDateTime,SentDateTime,IsRead,IsDraft,HasAttachments,Importance,Body,BodyPreview,WebLink,InternetMessageId'

/** The student's Outlook address: student number + @common.cpce-polyu.edu.hk. */
export function emailOf(settings, credentials) {
  const username = String(credentials.username ?? '').trim()
  if (username.includes('@')) return username
  return `${username}@${settings.emailDomain}`
}

/** Access tokens are deliberately memory-only and keyed by the mailbox. */
const tokenCache = new Map()

/**
 * Acquire a delegated Outlook token with the CPCE account and password.
 * @param options.force - request a fresh token instead of reusing the cache.
 * @returns the token response (never written to disk or returned from a tool).
 */
export async function getWebmailToken(settings, credentials, signal, options = {}) {
  const email = emailOf(settings, credentials)
  const cached = tokenCache.get(`${settings.webmailTokenUrl}|${email}`)
  if (options.force !== true && cached !== undefined && cached.expiresAt > Date.now()) {
    return cached.token
  }
  const body = new URLSearchParams({
    grant_type: 'password',
    username: email,
    password: credentials.password,
    client_id: settings.webmailClientId,
    scope: settings.webmailScope,
  })
  const response = await fetch(settings.webmailTokenUrl, {
    method: 'POST',
    headers: { 'content-type': 'application/x-www-form-urlencoded', accept: 'application/json' },
    body,
    signal,
  })
  const text = await response.text()
  let doc
  try {
    doc = JSON.parse(text)
  } catch {
    throw new WebmailAuthError(`Webmail sign-in returned HTTP ${response.status} without a JSON token response.`)
  }
  if (!response.ok || typeof doc.access_token !== 'string') {
    const code = doc.error_codes?.join(',') ?? doc.error ?? ''
    const description = String(doc.error_description ?? doc.error ?? `HTTP ${response.status}`)
      .replaceAll(credentials.password, '[redacted]')
      .replaceAll(email, '[student email]')
      .slice(0, 500)
    throw new WebmailAuthError(
      `Webmail sign-in was rejected (${code}): ${description}. ` +
        'The CPCE account or password may have changed, or the Microsoft sign-in flow may require interactive verification.',
    )
  }
  const expiresIn = Math.max(60, Number(doc.expires_in) || 3600)
  tokenCache.set(`${settings.webmailTokenUrl}|${email}`, {
    token: doc.access_token,
    expiresAt: Date.now() + Math.max(0, expiresIn - 120) * 1000,
  })
  return doc.access_token
}

/**
 * One authenticated Outlook REST request. A 401 invalidates the cached token
 * and retries once with a freshly acquired one.
 */
export async function outlookFetch(settings, credentials, signal, method, path, options = {}) {
  for (let attempt = 0; attempt < 2; attempt += 1) {
    const token = await getWebmailToken(settings, credentials, signal, { force: attempt > 0 })
    const url = /^https?:\/\//iu.test(path)
      ? path
      : `${settings.webmailApiBase}${path.startsWith('/') ? path : `/${path}`}`
    const headers = { authorization: `Bearer ${token}`, accept: 'application/json', ...(options.headers ?? {}) }
    let body
    if (options.body !== undefined) {
      headers['content-type'] = 'application/json'
      body = JSON.stringify(options.body)
    }
    const response = await fetch(url, { method, headers, body, signal })
    if (response.status === 401 && attempt === 0) continue
    const text = await response.text()
    let doc
    if (text.length > 0) {
      try {
        doc = JSON.parse(text)
      } catch {
        doc = undefined
      }
    }
    if (!response.ok) {
      const error = doc?.error ?? {}
      const message = String(error.message ?? `Outlook returned HTTP ${response.status}.`)
        .replaceAll(credentials.password, '[redacted]')
        .replaceAll(emailOf(settings, credentials), '[student email]')
        .slice(0, 500)
      throw new WebmailApiError(response.status, error.code, message)
    }
    return { status: response.status, doc, text, headers: response.headers }
  }
  throw new WebmailAuthError('Outlook rejected the freshly acquired Webmail token.')
}

/** Turn an HTML mail body into readable text without losing paragraphs. */
export function htmlToText(html) {
  const text = String(html ?? '')
    .replace(/<(script|style|head|noscript|template)[\s\S]*?<\/\1>/giu, ' ')
    .replace(/<br\s*\/?>/giu, '\n')
    .replace(/<\/(p|div|li|tr|h[1-6]|blockquote|section|article|pre)>/giu, '\n')
    .replace(/<\/(td|th)>/giu, '\t')
    .replace(/<li[^>]*>/giu, '- ')
    .replace(/<[^>]*>/gu, ' ')
  return decodeEntities(text)
    .replace(/\u00a0/gu, ' ')
    .replace(/\r\n?/gu, '\n')
    .replace(/[ \t]+/gu, ' ')
    .replace(/ *\n */gu, '\n')
    .replace(/\n{3,}/gu, '\n\n')
    .trim()
}

/** Cut long mail bodies at a nearby line boundary and say how much was left. */
export function clipText(text, maxChars) {
  const value = String(text ?? '')
  if (value.length <= maxChars) return value
  const head = value.slice(0, maxChars)
  const boundary = head.lastIndexOf('\n')
  const kept = boundary > maxChars * 0.6 ? head.slice(0, boundary) : head
  return `${kept.trimEnd()}\n… [truncated ${value.length - kept.length} more characters; raise maxChars or open webLink]`
}

/** The address part of an Outlook recipient. */
function addressOf(recipient) {
  return recipient?.EmailAddress?.Address ?? ''
}

/** "Display Name <address>" */
function formatRecipient(recipient) {
  const name = recipient?.EmailAddress?.Name?.trim()
  const address = addressOf(recipient)
  return name && name !== address ? `${name} <${address}>` : address || name || '(unknown)'
}

function formatRecipients(list) {
  return Array.isArray(list) ? list.map(formatRecipient).filter(Boolean).join(', ') : ''
}

/** Format an ISO timestamp in Hong Kong time as YYYY-MM-DD HH:mm. */
export function formatDateTime(value, timeZone = 'Asia/Hong_Kong') {
  if (typeof value !== 'string' || value.length === 0) return ''
  const date = new Date(value)
  if (Number.isNaN(date.getTime())) return value
  try {
    return new Intl.DateTimeFormat('en-CA', {
      timeZone,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      hour12: false,
    })
      .format(date)
      .replace(',', '')
  } catch {
    return value.replace('T', ' ').slice(0, 16)
  }
}

/** A compact human-readable list line. */
export function renderMessageList(messages, { folderLabel, query } = {}) {
  if (!Array.isArray(messages) || messages.length === 0) {
    return query ? `No Webmail messages matched “${query}”.` : 'No messages in this folder.'
  }
  const lines = [
    `${messages.length} Webmail message${messages.length === 1 ? '' : 's'}${query ? ` matching “${query}”` : ` in ${folderLabel ?? 'the mailbox'}`}:`,
    '',
  ]
  messages.forEach((message, index) => {
    const marker = message.IsRead === false ? '[unread]' : '[read]'
    const when = formatDateTime(message.ReceivedDateTime)
    const attach = message.HasAttachments === true ? ' [attachments]' : ''
    lines.push(
      `${index + 1}. ${marker}${attach} ${when} | ${formatRecipient(message.From) || '(no sender)'} | ${message.Subject || '(no subject)'}`,
    )
    if (message.BodyPreview) lines.push(`   ${String(message.BodyPreview).replace(/\s+/gu, ' ').trim().slice(0, 220)}`)
    lines.push(`   id: ${message.Id}`)
    lines.push('')
  })
  return lines.join('\n').trimEnd()
}

/** Fetch the mailbox's mail folders with size and unread counts. */
export async function listFolders(settings, credentials, signal, limit = 100) {
  const params = new URLSearchParams({
    $top: String(limit),
    $select: 'Id,DisplayName,TotalItemCount,UnreadItemCount,ChildFolderCount,ParentFolderId',
  })
  const { doc } = await outlookFetch(settings, credentials, signal, 'GET', `/me/mailfolders?${params}`)
  return Array.isArray(doc?.value) ? doc.value : []
}

/** Render folders for `webmail_folders`. */
export function renderFolders(folders) {
  if (folders.length === 0) return 'Outlook returned no mail folders.'
  const lines = ['Webmail folders (use the folder name or id with webmail_list / webmail_search):', '']
  for (const folder of folders) {
    const unread = Number(folder.UnreadItemCount) || 0
    const total = Number(folder.TotalItemCount) || 0
    lines.push(
      `- ${folder.DisplayName} — ${total} total${unread > 0 ? `, ${unread} unread` : ''}${folder.ChildFolderCount > 0 ? `, ${folder.ChildFolderCount} subfolder(s)` : ''}`,
    )
    lines.push(`  id: ${folder.Id}`)
  }
  lines.push('', 'Aliases accepted by folder=: inbox, drafts, sentitems, deleteditems, junkemail, archive, outbox.')
  return lines.join('\n')
}

const FOLDER_ALIASES = new Set([
  'inbox',
  'drafts',
  'sentitems',
  'deleteditems',
  'junkemail',
  'archive',
  'outbox',
  'conversationhistory',
])

/**
 * Resolve a folder alias, display name, or id. Well-known aliases are passed
 * straight to Outlook (folder display names are localized, aliases are not).
 */
export async function resolveFolder(settings, credentials, signal, input) {
  const target = String(input ?? 'inbox').trim()
  if (target.length === 0) return { id: 'inbox', label: 'Inbox' }
  const lowered = target.toLowerCase()
  if (FOLDER_ALIASES.has(lowered)) return { id: lowered, label: lowered }
  // Outlook ids are long opaque strings; asking for folders first would be needless.
  if (target.length >= 80) return { id: target, label: 'folder' }
  const folders = await listFolders(settings, credentials, signal, 200)
  const exact = folders.find((folder) => folder.Id === target)
  if (exact !== undefined) return { id: exact.Id, label: exact.DisplayName }
  const byName = folders.find((folder) => String(folder.DisplayName ?? '').toLowerCase() === lowered)
  if (byName !== undefined) return { id: byName.Id, label: byName.DisplayName }
  const partial = folders.find((folder) => String(folder.DisplayName ?? '').toLowerCase().includes(lowered))
  if (partial !== undefined) return { id: partial.Id, label: partial.DisplayName }
  throw new Error(
    `No Webmail folder matches “${target}”. Use webmail_folders to see the folder names and ids, or one of the aliases: ${[...FOLDER_ALIASES].join(', ')}.`,
  )
}

function messageSelectParams(top, select, extra = {}) {
  const params = new URLSearchParams({ $top: String(top), $select: select, ...extra })
  return params.toString()
}

/** List messages in a folder, newest first. */
export async function listMessages(settings, credentials, signal, options = {}) {
  const resolved = await resolveFolder(settings, credentials, signal, options.folder ?? 'inbox')
  const limit = Math.min(50, Math.max(1, Number(options.limit) || 15))
  const extra = { $orderby: 'ReceivedDateTime desc' }
  const filters = []
  if (options.unread === true) filters.push('IsRead eq false')
  if (typeof options.since === 'string' && options.since.length > 0) {
    const date = new Date(options.since)
    if (Number.isNaN(date.getTime())) throw new Error(`Invalid since date “${options.since}”; use YYYY-MM-DD or ISO 8601.`)
    filters.push(`ReceivedDateTime ge ${date.toISOString()}`)
  }
  if (filters.length > 0) extra.$filter = filters.join(' and ')
  const query = messageSelectParams(limit, WEBMAIL_SELECT, extra)
  const path = `/me/mailfolders/${encodeURIComponent(resolved.id)}/messages?${query}`
  const { doc } = await outlookFetch(settings, credentials, signal, 'GET', path)
  return { folder: resolved, messages: Array.isArray(doc?.value) ? doc.value : [] }
}

/** Search the mailbox (or one folder) with Outlook's `$search` operator. */
export async function searchMessages(settings, credentials, signal, options = {}) {
  const queryText = String(options.query ?? '').trim()
  if (queryText.length === 0) throw new Error('webmail_search needs a non-empty query.')
  const limit = Math.min(50, Math.max(1, Number(options.limit) || 15))
  const extra = { $search: `"${queryText.replaceAll('"', '\\"')}"` }
  let base = '/me/messages'
  if (options.folder !== undefined && String(options.folder).trim().length > 0) {
    const resolved = await resolveFolder(settings, credentials, signal, options.folder)
    base = `/me/mailfolders/${encodeURIComponent(resolved.id)}/messages`
  }
  const path = `${base}?${messageSelectParams(limit, WEBMAIL_SELECT, extra)}`
  const { doc } = await outlookFetch(settings, credentials, signal, 'GET', path)
  return Array.isArray(doc?.value) ? doc.value : []
}

/** Fetch one folder by name, alias or id (used to show the inbox total). */
export async function folderSummary(settings, credentials, signal, folder = 'inbox') {
  const resolved = await resolveFolder(settings, credentials, signal, folder)
  const params = new URLSearchParams({ $select: 'Id,DisplayName,TotalItemCount,UnreadItemCount' })
  const { doc } = await outlookFetch(
    settings,
    credentials,
    signal,
    'GET',
    `/me/mailfolders/${encodeURIComponent(resolved.id)}?${params}`,
  )
  return doc
}

/** List an individual message's attachment metadata. */
export async function listAttachments(settings, credentials, signal, id) {
  const params = new URLSearchParams({ $select: 'Id,Name,ContentType,Size,IsInline' })
  const { doc } = await outlookFetch(
    settings,
    credentials,
    signal,
    'GET',
    `/me/messages/${encodeURIComponent(id)}/attachments?${params}`,
  )
  return Array.isArray(doc?.value) ? doc.value : []
}

/** Read one message (full body plus attachment metadata). */
export async function readMessage(settings, credentials, signal, id, options = {}) {
  const params = new URLSearchParams({ $select: MESSAGE_SELECT })
  const { doc } = await outlookFetch(
    settings,
    credentials,
    signal,
    'GET',
    `/me/messages/${encodeURIComponent(id)}?${params}`,
  )
  const attachments = doc?.HasAttachments === true
    ? await listAttachments(settings, credentials, signal, id)
    : []
  if (options.markRead === true && doc?.IsRead === false) {
    await outlookFetch(settings, credentials, signal, 'PATCH', `/me/messages/${encodeURIComponent(id)}`, {
      body: { IsRead: true },
    })
    doc.IsRead = true
  }
  return { message: doc, attachments }
}

/** Render one full message as readable text. */
export function renderMessage(message, attachments, maxChars = 12000) {
  const body = message.Body
  const rawBody = typeof body?.Content === 'string' ? body.Content : ''
  const readable = (body?.ContentType ?? '').toLowerCase() === 'html' ? htmlToText(rawBody) : rawBody.trim()
  const lines = [
    `Subject: ${message.Subject || '(no subject)'}`,
    `From: ${formatRecipient(message.From)}`,
    `To: ${formatRecipients(message.ToRecipients) || '(none)'}`,
  ]
  if (Array.isArray(message.CcRecipients) && message.CcRecipients.length > 0) {
    lines.push(`Cc: ${formatRecipients(message.CcRecipients)}`)
  }
  lines.push(`Received: ${formatDateTime(message.ReceivedDateTime)}`)
  if (message.SentDateTime) lines.push(`Sent: ${formatDateTime(message.SentDateTime)}`)
  lines.push(`Status: ${message.IsRead === false ? 'unread' : 'read'}${message.IsDraft === true ? ', draft' : ''}${message.HasAttachments === true ? ', has attachments' : ''}`)
  if (message.Importance) lines.push(`Importance: ${message.Importance}`)
  if (attachments.length > 0) {
    lines.push('', `Attachments (${attachments.length}):`)
    for (const attachment of attachments) {
      lines.push(
        `- ${attachment.Name || '(unnamed)'} — ${attachment.ContentType || 'unknown type'}, ${Number(attachment.Size) || 0} bytes${attachment.IsInline ? ', inline' : ''}`,
      )
      lines.push(`  attachmentId: ${attachment.Id}`)
    }
  }
  if (message.WebLink) lines.push('', `Open in Outlook: ${message.WebLink}`)
  lines.push('', '--- Body ---', clipText(readable || '(empty body)', maxChars))
  return lines.join('\n')
}

/** Save one file attachment to the session workspace and return its absolute path. */
export async function saveAttachment(ctx, exec, settings, credentials, signal, messageId, attachmentId, target) {
  const { doc } = await outlookFetch(
    settings,
    credentials,
    signal,
    'GET',
    `/me/messages/${encodeURIComponent(messageId)}/attachments/${encodeURIComponent(attachmentId)}`,
  )
  if (typeof doc?.ContentBytes !== 'string') {
    throw new Error('That attachment has no downloadable file bytes (it may be an item attachment).')
  }
  const bytes = Buffer.from(doc.ContentBytes, 'base64')
  if (bytes.length > settings.webmailMaxBytes) {
    throw new Error(`The attachment is ${bytes.length} bytes, above the ${settings.webmailMaxBytes}-byte limit.`)
  }
  const cwd = await resolveCwd(ctx, exec)
  const safeName = String(doc.Name || `attachment-${String(attachmentId).slice(-8)}`)
    .replace(/[<>:"/\\|?*\u0000-\u001f]/gu, '_')
    .slice(0, 160) || 'attachment'
  let destination
  if (typeof target === 'string' && target.trim().length > 0) {
    const raw = target.trim()
    destination = isAbsolute(raw) ? resolve(raw) : resolve(cwd, raw)
  } else {
    destination = resolve(materialsRoot(cwd, settings.portalDir), 'webmail-attachments', safeName)
  }
  const rel = relative(resolve(cwd), destination)
  if (rel.startsWith('..') || isAbsolute(rel)) {
    throw new Error('Attachment destination must stay inside the session working directory.')
  }
  await mkdir(dirname(destination), { recursive: true })
  await writeFile(destination, bytes)
  return { path: destination, size: bytes.length }
}

/** Normalise `To`/`Cc`/`Bcc` input into Outlook recipient objects. */
function parseRecipients(value, fieldName) {
  const source = Array.isArray(value) ? value : value === undefined || value === null ? [] : [value]
  const out = []
  for (const entry of source) {
    for (const part of String(entry).split(/[;,]/u)) {
      let text = part.trim()
      if (text.length === 0) continue
      let name = ''
      const angle = text.match(/^(.*?)\s*<([^<>]+)>$/u)
      if (angle !== null) {
        name = angle[1].trim().replace(/^["']|["']$/gu, '')
        text = angle[2].trim()
      }
      if (!/^[^\s@<>]+@[^\s@<>]+\.[^\s@<>]+$/u.test(text)) {
        throw new Error(`Invalid email address in ${fieldName}: “${part.trim()}”.`)
      }
      out.push(name.length > 0 ? { EmailAddress: { Name: name, Address: text } } : { EmailAddress: { Address: text } })
    }
  }
  return out
}

/**
 * Build the Outlook Message body. Attachments are read from absolute or
 * session-relative files and kept under the configured size budget.
 */
async function buildMessage(ctx, exec, settings, args) {
  const message = {
    Subject: String(args.subject ?? '').trim(),
    Body: {
      ContentType: typeof args.html === 'string' && args.html.length > 0 ? 'HTML' : 'Text',
      Content: typeof args.html === 'string' && args.html.length > 0 ? args.html : String(args.text ?? ''),
    },
    ToRecipients: parseRecipients(args.to, 'To'),
    CcRecipients: parseRecipients(args.cc, 'Cc'),
    BccRecipients: parseRecipients(args.bcc, 'Bcc'),
  }
  if (message.Body.Content.length === 0) throw new Error('Provide a non-empty text or html message body.')
  const attachments = Array.isArray(args.attachments) ? args.attachments : []
  let total = 0
  const files = []
  const cwd = ctx === undefined ? process.cwd() : await resolveCwd(ctx, exec)
  for (const input of attachments) {
    const source = isAbsolute(String(input)) ? String(input) : resolve(cwd, String(input))
    const bytes = await readFile(source)
    total += bytes.length
    if (total > settings.webmailMaxBytes) {
      throw new Error(`Attachments exceed the ${settings.webmailMaxBytes}-byte Outlook limit.`)
    }
    files.push({
      '@odata.type': '#Microsoft.OutlookServices.FileAttachment',
      Name: basename(source),
      ContentBytes: bytes.toString('base64'),
    })
  }
  if (files.length > 0) message.Attachments = files
  return message
}

/** Create a draft (never sends). */
export async function createDraft(ctx, exec, settings, credentials, signal, args) {
  const message = await buildMessage(ctx, exec, settings, args)
  if (message.ToRecipients.length === 0 && message.CcRecipients.length === 0 && message.BccRecipients.length === 0) {
    throw new Error('A Webmail draft needs at least one To, Cc or Bcc recipient.')
  }
  const { doc } = await outlookFetch(settings, credentials, signal, 'POST', '/me/messages', { body: message })
  if (doc?.Id === undefined) throw new Error('Outlook created the draft but returned no message id.')
  return {
    id: doc.Id,
    subject: doc.Subject ?? message.Subject,
    webLink: doc.WebLink,
  }
}

/**
 * Send a message. Callers must obtain explicit user approval for the exact
 * recipients, subject and body before setting args.confirmed = true.
 */
export async function sendMessage(ctx, exec, settings, credentials, signal, args) {
  const message = await buildMessage(ctx, exec, settings, args)
  if (message.ToRecipients.length + message.CcRecipients.length + message.BccRecipients.length === 0) {
    throw new Error('A Webmail message needs at least one recipient.')
  }
  await outlookFetch(settings, credentials, signal, 'POST', '/me/sendmail', {
    body: { Message: message, SaveToSentItems: true },
  })
  return {
    subject: message.Subject,
    to: message.ToRecipients.map(addressOf),
    cc: message.CcRecipients.map(addressOf),
    bcc: message.BccRecipients.map(addressOf),
  }
}
