/**
 * Anonymous HTTP access to the public catalogue and database endpoints.
 * @module cpce-library/http
 */

import { USER_AGENT } from './shared.js'

/** Compose the call signal with the configured request budget. */
export function requestSignal(exec, timeoutMs) {
  const timeout = AbortSignal.timeout(timeoutMs)
  if (exec?.signal === undefined) return timeout
  if (typeof AbortSignal.any === 'function') return AbortSignal.any([exec.signal, timeout])
  return exec.signal
}

/**
 * GET a JSON document.
 *
 * @param url - absolute URL.
 * @param signal - cancellation and timeout signal.
 * @returns the parsed body.
 */
export async function getJson(url, signal) {
  const response = await fetch(url, {
    method: 'GET',
    redirect: 'follow',
    signal,
    headers: { accept: 'application/json', 'user-agent': USER_AGENT },
  })
  if (!response.ok) throw new Error(`HTTP ${response.status} from ${url}`)
  return await response.json()
}
