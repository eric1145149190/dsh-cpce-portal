/**
 * Shared parameter snippets for the new CPCE Portal tools.
 * @module cpce-portal/tools/common
 */
import { saveGuidance } from '../lib/portal-credentials.js'

/** Optional one-shot student account for a call when nothing is stored. */
export const CREDENTIAL_PARAMS = {
  username: {
    type: 'string',
    description:
      'CPCE student number for this call only. Supplied when nothing is stored; never saved. Prompt for it instead of guessing.',
  },
  password: {
    type: 'string',
    description:
      'CPCE Portal password for this call only. Supplied together with `username`; never saved and never echoed back.',
  },
}

/** Append the save-it-for-next-time note when one-shot credentials were used. */
export function withGuidance(text, credentials, settings) {
  return credentials.source === 'stored' ? text : `${text}\n${saveGuidance(settings)}`
}
