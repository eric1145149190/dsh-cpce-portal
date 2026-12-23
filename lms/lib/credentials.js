/**
 * Credential acquisition for Blackboard. The flow lives in the shared
 * cpce-core package; only the wording differs per plugin.
 */
import {
  readStoredCredentials,
  promptForCredentials as promptShared,
  saveGuidance as saveShared,
  resolveCredentials as resolveShared,
} from '../../vendor/cpce-core/credentials.js'

const COPY = {
  product: 'Blackboard',
  usernameHeader: '学生账号',
  usernameQuestion: (prefix) =>
    `请输入 Blackboard 学生账号（学号）${prefix.length > 0 ? `，不含 ${prefix} 域前缀` : ''}，仅用于本次访问。`,
  usernamePlaceholder: '学号',
  guidanceTag: (settings) =>
    settings.usernameRef === 'CPCE_USERNAME' && settings.passwordRef === 'CPCE_PASSWORD'
      ? '（与其他 CPCE Portal 服务用的是同一条记录，已有则无需再加）'
      : '',
  missingMessage: (settings) => [
    `No Blackboard account is stored (${settings.usernameRef} / ${settings.passwordRef}).`,
    'Ask the user for the CPCE student ID and password, then call this tool again with the',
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
