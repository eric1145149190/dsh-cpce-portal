/**
 * Blackboard Learn REST client over the authenticated session. Every call
 * speaks to `/learn/api/public/v1/` with the session cookies.
 * @module cpce-lms/bb
 */

import { BudgetError } from './http.js'

const JSON_HEADERS = { accept: 'application/json' }

/** Parse a JSON body, tolerating empty responses. */
function parseJson(text) {
  if (text === undefined || text === '') return undefined
  try {
    return JSON.parse(text)
  } catch {
    return undefined
  }
}

/** Fetch one JSON document and return its status and parsed body. */
export async function getJson(session, settings, path, signal) {
  const landing = await session.request(`${settings.baseUrl}${path}`, {
    headers: JSON_HEADERS,
    signal,
    maxBytes: 20 * 1024 * 1024,
  })
  return { status: landing.response.status, body: parseJson(landing.text), url: landing.url }
}

/** The signed-in user. */
export async function getMe(session, settings, signal) {
  const result = await getJson(session, settings, '/learn/api/public/v1/users/me', signal)
  if (result.status !== 200) return undefined
  return result.body
}

/** Every course the user is enrolled in, with the course expanded. */
export async function listCourses(session, settings, signal, limit = 100) {
  const result = await getJson(
    session,
    settings,
    `/learn/api/public/v1/users/me/courses?expand=course&limit=${limit}`,
    signal,
  )
  if (result.status !== 200) return []
  return result.body.results ?? []
}

/** Terms, newest first is server order; index by id. */
export async function listTerms(session, settings, signal) {
  const result = await getJson(session, settings, '/learn/api/public/v1/terms?limit=100', signal)
  if (result.status !== 200) return new Map()
  return new Map((result.body.results ?? []).map((term) => [term.id, term]))
}

/** One content item. */
export async function getContent(session, settings, courseId, contentId, signal) {
  const result = await getJson(
    session,
    settings,
    `/learn/api/public/v1/courses/${encodeURIComponent(courseId)}/contents/${encodeURIComponent(contentId)}`,
    signal,
  )
  return result.status === 200 ? result.body : undefined
}

/** Root contents of a course, or children of a folder/lesson. */
export async function listContents(session, settings, courseId, parentId, signal, limit = 100) {
  const path =
    parentId === undefined
      ? `/learn/api/public/v1/courses/${encodeURIComponent(courseId)}/contents?limit=${limit}`
      : `/learn/api/public/v1/courses/${encodeURIComponent(courseId)}/contents/${encodeURIComponent(parentId)}/children?limit=${limit}`
  const result = await getJson(session, settings, path, signal)
  if (result.status !== 200) return []
  return result.body.results ?? []
}

/** File attachments for one content item. */
export async function listAttachments(session, settings, courseId, contentId, signal) {
  const result = await getJson(
    session,
    settings,
    `/learn/api/public/v1/courses/${encodeURIComponent(courseId)}/contents/${encodeURIComponent(contentId)}/attachments`,
    signal,
  )
  if (result.status !== 200) return []
  return result.body.results ?? []
}

/** Announcements for a course, newest first. */
export async function listAnnouncements(session, settings, courseId, signal, limit = 10) {
  const result = await getJson(
    session,
    settings,
    `/learn/api/public/v1/courses/${encodeURIComponent(courseId)}/announcements?limit=${limit}`,
    signal,
  )
  if (result.status !== 200) return []
  return result.body.results ?? []
}

/** Gradebook columns for a course. */
export async function listGradeColumns(session, settings, courseId, signal, limit = 100) {
  const result = await getJson(
    session,
    settings,
    `/learn/api/public/v1/courses/${encodeURIComponent(courseId)}/gradebook/columns?limit=${limit}`,
    signal,
  )
  if (result.status !== 200) return []
  return result.body.results ?? []
}

/** The signed-in user's grades for a course. */
export async function listGrades(session, settings, courseId, userId, signal, limit = 100) {
  const result = await getJson(
    session,
    settings,
    `/learn/api/public/v1/courses/${encodeURIComponent(courseId)}/gradebook/users/${encodeURIComponent(userId)}?limit=${limit}`,
    signal,
  )
  if (result.status !== 200) return []
  return result.body.results ?? []
}

/**
 * Download one attachment, following the redirect chain to the file CDN.
 *
 * @returns bytes, file name, mime type and final URL.
 */
export async function downloadAttachment(session, settings, courseId, contentId, attachmentId, signal) {
  const path = `/learn/api/public/v1/courses/${encodeURIComponent(courseId)}/contents/${encodeURIComponent(contentId)}/attachments/${encodeURIComponent(attachmentId)}/download`
  const landing = await session.request(`${settings.baseUrl}${path}`, {
    headers: { accept: '*/*' },
    signal,
    binary: true,
    maxBytes: settings.maxFileBytes,
  })
  if (landing.response.status !== 200) {
    throw new BudgetError(`The download for ${path} ended with status ${landing.response.status}.`)
  }
  const disposition = landing.response.headers.get('content-disposition') ?? ''
  const fileName = decodeFileName(disposition) ?? guessFileName(landing.url, contentId)
  return {
    bytes: landing.bytes,
    fileName,
    mimeType: landing.response.headers.get('content-type') ?? '',
    url: landing.url,
  }
}

/** Decode a `filename*=UTF-8''…` or plain `filename="…"` value. */
function decodeFileName(disposition) {
  const star = /filename\*\s*=\s*UTF-8''([^;]+)/iu.exec(disposition)
  if (star !== null) {
    try {
      return decodeURIComponent(star[1].trim().replace(/^"+|"+$/gu, ''))
    } catch {
      return star[1].trim().replace(/^"+|"+$/gu, '')
    }
  }
  const plain = /filename\s*=\s*"([^"]+)"/iu.exec(disposition)
  if (plain !== null) return plain[1]
  return undefined
}

/** A reasonable file name when the header does not carry one. */
function guessFileName(url, contentId) {
  const last = url.split('/').filter(Boolean).pop() ?? ''
  if (last.length > 0 && !/^[?&=]/.test(last)) return last.split('?')[0]
  return `${contentId}.bin`
}
