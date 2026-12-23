/**
 * Plugin settings: every key optional, defaults pointing at CPCE's Blackboard.
 * @module cpce-lms/settings
 */

import { clamp, toInt } from './shared.js'

const DEFAULTS = {
  baseUrl: 'https://lms.cpce-polyu.edu.hk',
  usernameRef: 'CPCE_USERNAME',
  passwordRef: 'CPCE_PASSWORD',
  usernamePrefix: '',
  usernameSuffix: '',
  loginPath: '/ultra/course',
  timeoutMs: 20000,
  sessionTtlMs: 600000,
  outlineTtlMs: 600000,
  maxResults: 20,
  maxDepth: 6,
  maxItems: 2000,
  maxFileBytes: 26214400,
  extractChars: 12000,
  materialsDir: 'lms-materials',
  timeZone: 'Asia/Hong_Kong',
}

/**
 * Resolve the row config into the settings the tools use.
 *
 * Config is read without a schema because a linked local bundle cannot import
 * `@deepseek-ai/schemastery`; every key is optional and falls back to the CPCE
 * deployment above.
 *
 * @param config - the bundle row's config, possibly absent.
 * @returns resolved settings.
 */
export function resolveSettings(config) {
  const options = config ?? {}
  const text = (key) => String(options[key] ?? DEFAULTS[key])
  return {
    baseUrl: text('baseUrl').replace(/\/+$/u, ''),
    usernameRef: text('usernameRef').trim() || DEFAULTS.usernameRef,
    passwordRef: text('passwordRef').trim() || DEFAULTS.passwordRef,
    usernamePrefix: text('usernamePrefix'),
    usernameSuffix: text('usernameSuffix'),
    loginPath: text('loginPath').startsWith('/') ? text('loginPath') : `/${text('loginPath')}`,
    timeoutMs: Math.max(2000, toInt(options.timeoutMs, DEFAULTS.timeoutMs)),
    sessionTtlMs: Math.max(0, toInt(options.sessionTtlMs, DEFAULTS.sessionTtlMs)),
    outlineTtlMs: Math.max(0, toInt(options.outlineTtlMs, DEFAULTS.outlineTtlMs)),
    maxResults: clamp(toInt(options.maxResults, DEFAULTS.maxResults), 1, 100),
    maxDepth: clamp(toInt(options.maxDepth, DEFAULTS.maxDepth), 1, 12),
    maxItems: clamp(toInt(options.maxItems, DEFAULTS.maxItems), 50, 10000),
    maxFileBytes: clamp(toInt(options.maxFileBytes, DEFAULTS.maxFileBytes), 1048576, 209715200),
    extractChars: clamp(toInt(options.extractChars, DEFAULTS.extractChars), 2000, 100000),
    materialsDir: text('materialsDir').trim() || DEFAULTS.materialsDir,
    timeZone: text('timeZone').trim() || DEFAULTS.timeZone,
    // Opt-in only: every bb_* tool is read-only unless this is explicitly true.
    allowBlackboardWrites: options.allowBlackboardWrites === true,
  }
}

/** The account string actually submitted to ADFS. */
export function accountOf(settings, username) {
  const suffix = settings.usernameSuffix.length > 0 ? `@${settings.usernameSuffix}` : ''
  return `${settings.usernamePrefix}${username}${suffix}`
}
