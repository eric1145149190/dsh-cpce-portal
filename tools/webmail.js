/**
 * Webmail tools: CPCE student email through Outlook REST.
 * @module cpce-portal/tools/webmail
 */
import { defineTool, textOutput } from '../lib/toolkit.js'
import { requestSignal } from '../lib/http.js'
import { clamp, toInt } from '../lib/shared.js'
import { resolveCredentials } from '../lib/portal-credentials.js'
import {
  createDraft,
  emailOf,
  listFolders,
  listMessages,
  readMessage,
  renderFolders,
  renderMessage,
  renderMessageList,
  saveAttachment,
  searchMessages,
  sendMessage,
} from '../lib/webmail.js'
import { CREDENTIAL_PARAMS, withGuidance } from './portal-common.js'

const MAX_TIMEOUT = 45000

/** Base tool timeout: the old per-call timeout plus a generous network budget. */
function toolTimeout(settings) {
  return settings.timeoutMs + MAX_TIMEOUT
}

export function registerWebmailTools(ctx, settings) {
  ctx.tools.register(
    defineTool({
      name: 'webmail_folders',
      description:
        'List the CPCE student Webmail (Outlook) folders with total/unread counts and the folder id/name accepted by webmail_list and webmail_search.',
      parameters: { ...CREDENTIAL_PARAMS },
      output: textOutput(),
      timeoutMs: toolTimeout(settings),
      async execute(args, exec) {
        const signal = requestSignal(exec, toolTimeout(settings))
        const credentials = await resolveCredentials(ctx, settings, exec, { username: args.username, password: args.password })
        const folders = await listFolders(settings, credentials, signal, 100)
        return { text: withGuidance(renderFolders(folders), credentials, settings) }
      },
    }),
  )

  ctx.tools.register(
    defineTool({
      name: 'webmail_list',
      description:
        'List CPCE student Webmail messages newest first. folder accepts a well-known alias (inbox, drafts, sentitems, deleteditems, junkemail, archive, outbox), a folder display name, or an id from webmail_folders. Returns message ids for webmail_read.',
      parameters: {
        folder: { type: 'string', description: 'Folder alias, display name or id. Defaults to inbox.' },
        limit: { type: 'integer', description: 'Maximum messages to return (1–50, default 15).' },
        unread: { type: 'boolean', description: 'Only unread messages. Defaults to false (read and unread).' },
        since: { type: 'string', description: 'Only messages received on/after this date: YYYY-MM-DD or ISO 8601.' },
        ...CREDENTIAL_PARAMS,
      },
      output: textOutput(),
      timeoutMs: toolTimeout(settings),
      async execute(args, exec) {
        const signal = requestSignal(exec, toolTimeout(settings))
        const credentials = await resolveCredentials(ctx, settings, exec, { username: args.username, password: args.password })
        const result = await listMessages(settings, credentials, signal, {
          folder: args.folder,
          limit: clamp(toInt(args.limit, 15), 1, 50),
          unread: args.unread === true,
          since: args.since,
        })
        const text = renderMessageList(result.messages, { folderLabel: result.folder.label })
        return { text: withGuidance(text, credentials, settings) }
      },
    }),
  )

  ctx.tools.register(
    defineTool({
      name: 'webmail_search',
      description:
        'Search CPCE student Webmail through Outlook. By default searches the whole mailbox; pass folder to restrict it. Returns matching message ids for webmail_read.',
      parameters: {
        query: { type: 'string', required: true, description: 'Search text (sender, subject, body keywords).' },
        folder: { type: 'string', description: 'Optional folder alias, display name or id to restrict the search.' },
        limit: { type: 'integer', description: 'Maximum matches (1–50, default 15).' },
        ...CREDENTIAL_PARAMS,
      },
      output: textOutput(),
      timeoutMs: toolTimeout(settings),
      async execute(args, exec) {
        const signal = requestSignal(exec, toolTimeout(settings))
        const credentials = await resolveCredentials(ctx, settings, exec, { username: args.username, password: args.password })
        const messages = await searchMessages(settings, credentials, signal, {
          query: args.query,
          folder: args.folder,
          limit: clamp(toInt(args.limit, 15), 1, 50),
        })
        const text = renderMessageList(messages, { query: String(args.query).trim() })
        return { text: withGuidance(text, credentials, settings) }
      },
    }),
  )

  ctx.tools.register(
    defineTool({
      name: 'webmail_read',
      description:
        'Read one CPCE student Webmail message in full (text/HTML body converted to readable text), with attachment names/sizes and ids. Use markRead=true only when the user wants it marked as read.',
      parameters: {
        id: { type: 'string', required: true, description: 'Message id returned by webmail_list or webmail_search.' },
        markRead: { type: 'boolean', description: 'Mark the message as read in Outlook. Defaults to false.' },
        maxChars: { type: 'integer', description: 'Maximum body characters to return (1000–100000, default 12000).' },
        ...CREDENTIAL_PARAMS,
      },
      output: textOutput(),
      timeoutMs: toolTimeout(settings),
      async execute(args, exec) {
        const signal = requestSignal(exec, toolTimeout(settings))
        const credentials = await resolveCredentials(ctx, settings, exec, { username: args.username, password: args.password })
        const { message, attachments } = await readMessage(settings, credentials, signal, String(args.id).trim(), {
          markRead: args.markRead === true,
        })
        const text = renderMessage(message, attachments, clamp(toInt(args.maxChars, 12000), 1000, 100000))
        return { text: withGuidance(text, credentials, settings) }
      },
    }),
  )

  ctx.tools.register(
    defineTool({
      name: 'webmail_attachment',
      description:
        'Download one CPCE Webmail attachment to a file. By default saves under portal-materials/webmail-attachments/ in the session workspace. Use the attachmentId returned by webmail_read.',
      parameters: {
        messageId: { type: 'string', required: true, description: 'Message id returned by webmail_list/webmail_search.' },
        attachmentId: { type: 'string', required: true, description: 'attachmentId returned by webmail_read.' },
        path: { type: 'string', description: 'Optional destination inside the session workspace; defaults to portal-materials/webmail-attachments/<attachment name>.' },
        ...CREDENTIAL_PARAMS,
      },
      output: textOutput(),
      timeoutMs: toolTimeout(settings),
      async execute(args, exec) {
        const signal = requestSignal(exec, toolTimeout(settings))
        const credentials = await resolveCredentials(ctx, settings, exec, { username: args.username, password: args.password })
        const saved = await saveAttachment(ctx, exec, settings, credentials, signal, String(args.messageId).trim(), String(args.attachmentId).trim(), args.path)
        const text = `Saved Webmail attachment (${saved.size} bytes): ${saved.path}`
        return { text: withGuidance(text, credentials, settings) }
      },
    }),
  )

  const composeParams = {
    to: { type: 'array', items: { type: 'string' }, description: 'To recipients (email addresses or "Name <address>"). Required for webmail_send; a draft may use Cc/Bcc instead.' },
    cc: { type: 'array', items: { type: 'string' }, description: 'Optional Cc recipients.' },
    bcc: { type: 'array', items: { type: 'string' }, description: 'Optional Bcc recipients.' },
    subject: { type: 'string', description: 'Subject line.' },
    text: { type: 'string', description: 'Plain-text message body. Required unless html is supplied.' },
    html: { type: 'string', description: 'Optional HTML message body; takes precedence over text.' },
    attachments: { type: 'array', items: { type: 'string' }, description: 'Optional local file paths (workspace-relative or absolute) to attach.' },
  }

  ctx.tools.register(
    defineTool({
      name: 'webmail_draft',
      description:
        'Create a CPCE student Webmail draft in Outlook. This NEVER sends the message; it returns the draft id and Outlook web link so the user can review it.',
      parameters: { ...composeParams, ...CREDENTIAL_PARAMS },
      output: textOutput(),
      timeoutMs: toolTimeout(settings),
      async execute(args, exec) {
        const signal = requestSignal(exec, toolTimeout(settings))
        const credentials = await resolveCredentials(ctx, settings, exec, { username: args.username, password: args.password })
        const draft = await createDraft(ctx, exec, settings, credentials, signal, args)
        const lines = [
          'Webmail draft created (not sent).',
          `Account: ${emailOf(settings, credentials)}`,
          `Subject: ${draft.subject || '(no subject)'}`,
          `Draft id: ${draft.id}`,
          draft.webLink ? `Review in Outlook: ${draft.webLink}` : '',
        ].filter(Boolean)
        return { text: withGuidance(lines.join('\n'), credentials, settings) }
      },
    }),
  )

  ctx.tools.register(
    defineTool({
      name: 'webmail_send',
      description:
        'Send a CPCE student Webmail message through Outlook. Destructive/external side effect: ONLY call with confirmed=true after the user explicitly approved the exact recipients, subject and body in this conversation. Never infer approval.',
      parameters: {
        ...composeParams,
        confirmed: {
          type: 'boolean',
          required: true,
          description: 'Must be true, and only after the user approved the exact recipients, subject and content. Never set this yourself without that explicit approval.',
        },
        ...CREDENTIAL_PARAMS,
      },
      output: textOutput(),
      timeoutMs: toolTimeout(settings),
      async execute(args, exec) {
        if (args.confirmed !== true) {
          throw new Error(
            'Webmail was not sent. webmail_send requires confirmed=true after the user explicitly approves the exact recipients, subject and body. Show them the draft first (webmail_draft creates an unsent draft).',
          )
        }
        const signal = requestSignal(exec, toolTimeout(settings))
        const credentials = await resolveCredentials(ctx, settings, exec, { username: args.username, password: args.password })
        const result = await sendMessage(ctx, exec, settings, credentials, signal, args)
        const lines = [
          'Webmail message submitted to Outlook for delivery.',
          `Account: ${emailOf(settings, credentials)}`,
          `To: ${result.to.join(', ')}`,
          result.cc.length > 0 ? `Cc: ${result.cc.join(', ')}` : '',
          result.bcc.length > 0 ? `Bcc: ${result.bcc.join(', ')}` : '',
          `Subject: ${result.subject || '(no subject)'}`,
        ].filter(Boolean)
        return { text: withGuidance(lines.join('\n'), credentials, settings) }
      },
    }),
  )
}
