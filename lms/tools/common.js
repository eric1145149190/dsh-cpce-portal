/**
 * Shared bits for the tool modules: the optional one-shot credential
 * parameters and the "save it for next time" guidance suffix.
 * @module cpce-lms/tools/common
 */

import { saveGuidance } from '../lib/credentials.js'

/** Optional one-shot account for a call whose credentials are not stored. */
export const CREDENTIAL_PARAMS = {
  username: {
    type: 'string',
    description:
      'CPCE student ID for this call only. Supplied when nothing is stored; never saved. Prompt for it instead of guessing.',
  },
  password: {
    type: 'string',
    description:
      'Password for this call only. Supplied together with `username`; never saved and never echoed back.',
  },
}

/** Append the save-it-for-next-time guidance when a one-shot account was used. */
export function withGuidance(text, credentials, settings) {
  return credentials.source === 'stored' ? text : `${text}\n${saveGuidance(settings)}`
}

/** Mask an account string so the result never echoes the full id. */
export function maskedAccount(account) {
  return account.length > 4 ? `${account.slice(0, 2)}***${account.slice(-2)}` : '***'
}
