/**
 * Assignment / attempt reading on Ultra, over the internal gradebook API.
 *
 * The public API carries the score but not the attempt, the submitted files or
 * the instructor's feedback; those live under `/learn/api/v1/...`. Signing in
 * through ADFS only works when the login page does not insist on JavaScript, so
 * this module first tries a cookie jar saved from the signed-in browser and
 * falls back to the normal credential sign-in.
 * @module cpce-lms/ultra
 */

import { existsSync, readFileSync } from 'node:fs'
import { homedir } from 'node:os'
import path from 'node:path'

import { createSession, LoginRejectedError } from './http.js'
import { USER_AGENT } from './shared.js'

/** Where a browser cookie jar can be dropped for the sign-in-free path. */
export function cookieFile() {
  const home = process.env.DSH_HOME ?? path.join(homedir(), '.dsh')
  return path.join(home, 'lms-cookies.json')
}

/**
 * A session seeded with cookies saved from the browser.
 *
 * The file is either `{ "lms.cpce-polyu.edu.hk": { "JSESSIONID": "…" } }` or a
 * flat `{ "JSESSIONID": "…" }` for the configured host.
 *
 * @returns the session, or `undefined` when no usable file exists.
 */
export function openCookieSession(settings) {
  const file = cookieFile()
  if (!existsSync(file)) return undefined
  let saved
  try {
    saved = JSON.parse(readFileSync(file, 'utf8'))
  } catch {
    return undefined
  }
  const host = new URL(settings.baseUrl).hostname
  const jar = saved[host] ?? (saved.JSESSIONID === undefined ? undefined : saved)
  if (jar === undefined || typeof jar !== 'object') return undefined
  const session = createSession({ userAgent: USER_AGENT })
  let count = 0
  for (const [name, value] of Object.entries(jar)) {
    if (typeof value !== 'string' || value.length === 0) continue
    session.jar.seed(host, name, value)
    count += 1
  }
  return count === 0 ? undefined : session
}

/** One JSON GET against the deployment. */
export async function apiGet(session, settings, apiPath, signal) {
  const landing = await session.request(`${settings.baseUrl}${apiPath}`, {
    headers: { accept: 'application/json' },
    signal,
    maxBytes: 20 * 1024 * 1024,
  })
  let body
  try {
    body = JSON.parse(landing.text)
  } catch {
    body = undefined
  }
  return { status: landing.response.status, body, url: landing.url }
}

/** The signed-in user for a seeded session, so a stale jar is detected at once. */
export async function probe(session, settings, signal) {
  const { status, body } = await apiGet(session, settings, '/learn/api/public/v1/users/me', signal)
  return status === 200 ? body : undefined
}

/** Gradebook columns, from the internal API (it also carries `contentId`). */
export async function listColumns(session, settings, courseId, signal) {
  const { status, body } = await apiGet(
    session,
    settings,
    `/learn/api/v1/courses/${encodeURIComponent(courseId)}/gradebook/columns`,
    signal,
  )
  if (status !== 200) return []
  // 内部 API 用 columnName / effectiveColumnName，公开 API 才叫 name
  return (body?.results ?? []).map((column) => ({
    id: column.id,
    name: column.effectiveColumnName ?? column.columnName ?? column.localizedColumnName ?? column.id,
    possible: column.possible,
    contentId: column.contentId,
    multipleAttempts: column.multipleAttempts,
    raw: column,
  }))
}

/** Every attempt on one column, flattened out of the `lookup` map. */
export async function listAttempts(session, settings, courseId, columnId, signal) {
  const { status, body } = await apiGet(
    session,
    settings,
    `/learn/api/v1/courses/${encodeURIComponent(courseId)}/gradebook/columns/${encodeURIComponent(columnId)}/attempts`,
    signal,
  )
  if (status !== 200) return []
  return Object.values(body?.lookup ?? {}).flat()
}

/** One attempt with whatever detail the deployment exposes. */
export async function getAttempt(session, settings, courseId, attemptId, signal) {
  const { status, body } = await apiGet(
    session,
    settings,
    `/learn/api/v1/courses/${encodeURIComponent(courseId)}/gradebook/attempts/${encodeURIComponent(attemptId)}`,
    signal,
  )
  return status === 200 ? body : undefined
}

/**
 * Download an absolute Blackboard URL (submission files come with one).
 *
 * @returns bytes and the file name the response carries.
 */
export async function downloadAbsolute(session, settings, url, signal) {
  const landing = await session.request(url, {
    headers: { accept: '*/*' },
    signal,
    binary: true,
    maxBytes: settings.maxFileBytes,
  })
  if (landing.response.status !== 200) {
    throw new Error(`Download ended with status ${landing.response.status}: ${url}`)
  }
  const disposition = landing.response.headers.get('content-disposition') ?? ''
  const star = /filename\*\s*=\s*UTF-8''([^;]+)/iu.exec(disposition)
  const plain = /filename\s*=\s*"([^"]+)"/iu.exec(disposition)
  let fileName = plain?.[1]
  if (star !== null) {
    try {
      fileName = decodeURIComponent(star[1].trim().replace(/^"+|"+$/gu, ''))
    } catch {
      fileName = star[1].trim()
    }
  }
  if (fileName === undefined) {
    fileName = path.basename(new URL(url).pathname) || 'submission.bin'
  }
  return { bytes: landing.bytes, fileName }
}

export { LoginRejectedError }
