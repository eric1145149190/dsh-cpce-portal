/**
 * Credential acquisition for the CPCE Portal tools.
 *
 * All CPCE services (Portal, My.SPEED, Webmail and Blackboard) accept the same
 * student account, stored under the neutral CPCE_USERNAME / CPCE_PASSWORD refs.
 */
import {
  readStoredCredentials,
  promptForCredentials as promptShared,
  saveGuidance as saveShared,
  resolveCredentials as resolveShared,
} from '../vendor/cpce-core/credentials.js'

const COPY = {
  product: 'CPCE Portal',
  usernameHeader: 'CPCE 学生账号',
  usernameQuestion: (prefix) =>
    `请输入 CPCE 学生编号${prefix.length > 0 ? `（不含 ${prefix} 前缀）` : ''}，仅用于本次访问。`,
  passwordQuestion: '请输入 CPCE Portal 密码，仅用于本次访问。',
  usernamePlaceholder: '学生编号',
  missingMessage: (settings) => [
    `No CPCE student account is stored (${settings.usernameRef} / ${settings.passwordRef}).`,
    'Ask the user for the student number and CPCE Portal password, then call this tool again with the',
    '`username` and `password` arguments: they are used for that call only and are never saved.',
    'The Webmail address is the student number followed by @common.cpce-polyu.edu.hk.',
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
