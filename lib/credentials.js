/**
 * Credential acquisition for the library proxy. The flow lives in the shared
 * cpce-core package; only the wording differs per plugin.
 */
import {
  readStoredCredentials,
  promptForCredentials as promptShared,
  saveGuidance as saveShared,
  resolveCredentials as resolveShared,
} from '../vendor/cpce-core/credentials.js'

const COPY = {
  product: '图书馆',
  usernameHeader: '图书馆账号',
  usernameQuestion: (prefix) =>
    `请输入图书馆账号${prefix.length > 0 ? `（不含 ${prefix} 前缀）` : ''}，仅用于本次访问。`,
  passwordQuestion: '请输入账号密码，仅用于本次访问。',
  usernamePlaceholder: '账号',
  missingMessage: (settings) => [
    `No library account is stored (${settings.usernameRef} / ${settings.passwordRef}).`,
    'Ask the user for the library username and password, then call this tool again with the',
    '`username` and `password` arguments: they are used for that call only and are never saved.',
    'Do not guess or reuse a value.',
  ].join(' '),
}

export { readStoredCredentials }

export function promptForCredentials(ctx, exec, settings) {
  return promptShared(ctx, exec, settings, COPY)
}

export function saveGuidance(settings) {
  return saveShared(settings, COPY)
}

export function resolveCredentials(ctx, settings, exec, inline = {}) {
  return resolveShared(ctx, settings, exec, inline, COPY)
}
