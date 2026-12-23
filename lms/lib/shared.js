/**
 * Small pure helpers shared by every other module.
 * @module cpce-lms/shared
 */

/** User agent for every outbound request. */
export const USER_AGENT = 'deepseek-harness-cpce-lms/0.1 (+local plugin)'

/** Coerce a possibly-absent value into an array. */
export function asArray(value) {
  if (Array.isArray(value)) return value
  if (value === undefined || value === null) return []
  return [value]
}

/** Integer coercion with a fallback, for model-supplied numbers. */
export function toInt(value, fallback) {
  const parsed = typeof value === 'number' ? value : Number.parseInt(String(value ?? ''), 10)
  return Number.isFinite(parsed) ? Math.trunc(parsed) : fallback
}

/** Clamp an integer into an inclusive range. */
export function clamp(value, min, max) {
  return Math.min(max, Math.max(min, value))
}

/** Decode the HTML entities that course pages emit. */
export function decodeEntities(text) {
  return String(text ?? '')
    .replace(/&nbsp;/gu, ' ')
    .replace(/&amp;/gu, '&')
    .replace(/&lt;/gu, '<')
    .replace(/&gt;/gu, '>')
    .replace(/&quot;/gu, '"')
    .replace(/&#0?39;/gu, "'")
    .replace(/&apos;/gu, "'")
    .replace(/&#x([0-9a-f]+);/giu, (_, code) => String.fromCodePoint(Number.parseInt(code, 16)))
    .replace(/&#(\d+);/gu, (_, code) => String.fromCodePoint(Number(code)))
}

/**
 * Turn an HTML fragment into readable text, keeping block boundaries as line
 * breaks so paragraphs, list items and table cells do not run together.
 */
export function htmlToText(html) {
  const text = String(html ?? '')
    .replace(/<(script|style|head)[\s\S]*?<\/\1>/giu, ' ')
    .replace(/<br\s*\/?>/giu, '\n')
    .replace(/<\/(p|div|li|h[1-6]|tr|blockquote|section|article)>/giu, '\n')
    .replace(/<\/(td|th)>/giu, '\t')
    .replace(/<li[^>]*>/giu, '- ')
    .replace(/<[^>]*>/gu, ' ')
  return decodeEntities(text)
    .replace(/[ \t\u00a0]+/gu, ' ')
    .replace(/ *\n */gu, '\n')
    .replace(/\n{3,}/gu, '\n\n')
    .trim()
}

/** Strip tags and collapse whitespace into one line. */
export function stripTags(html) {
  return htmlToText(html).replace(/\s+/gu, ' ').trim()
}

/** Cut text at a word boundary near `length`, appending a marker. */
export function truncate(text, length) {
  const value = String(text ?? '')
  if (value.length <= length) return value
  const cut = value.slice(0, length)
  const boundary = cut.lastIndexOf('\n')
  const body = boundary > length * 0.6 ? cut.slice(0, boundary) : cut
  return `${body.trimEnd()}\n… [truncated ${value.length - body.length} characters]`
}

/** A comparable form of a course or content title: uppercase letters and digits. */
export function normalizeKey(text) {
  return String(text ?? '').toUpperCase().replace(/[^A-Z0-9]/gu, '')
}

/**
 * Run an async task over a list with a fixed concurrency ceiling, preserving
 * input order. Keeps Blackboard from being hit by a burst.
 *
 * @param items - inputs to map over.
 * @param limit - maximum in-flight tasks.
 * @param task - async mapper.
 * @returns the results in input order.
 */
export async function mapLimit(items, limit, task) {
  const results = new Array(items.length)
  let cursor = 0
  const workers = Array.from({ length: Math.min(Math.max(1, limit), items.length) }, async () => {
    for (;;) {
      const index = cursor
      cursor += 1
      if (index >= items.length) return
      results[index] = await task(items[index], index)
    }
  })
  await Promise.all(workers)
  return results
}

/** Human-readable byte size. */
export function formatBytes(bytes) {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 B'
  const units = ['B', 'KB', 'MB', 'GB']
  let value = bytes
  let unit = 0
  while (value >= 1024 && unit < units.length - 1) {
    value /= 1024
    unit += 1
  }
  return `${value >= 10 || unit === 0 ? Math.round(value) : value.toFixed(1)} ${units[unit]}`
}

/** Format an ISO timestamp as a short local date, or an empty string. */
export function formatDate(value, timeZone = 'Asia/Hong_Kong') {
  if (typeof value !== 'string' || value.length === 0) return ''
  const date = new Date(value)
  if (Number.isNaN(date.getTime())) return ''
  try {
    return new Intl.DateTimeFormat('en-CA', {
      timeZone,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    }).format(date)
  } catch {
    return date.toISOString().slice(0, 10)
  }
}

/** Compose the call signal with the configured request budget. */
export function requestSignal(exec, timeoutMs) {
  const timeout = AbortSignal.timeout(timeoutMs)
  if (exec?.signal === undefined) return timeout
  if (typeof AbortSignal.any === 'function') return AbortSignal.any([exec.signal, timeout])
  return exec.signal
}

/** Format an ISO timestamp as local date and time. */
export function formatDateTime(value, timeZone = 'Asia/Hong_Kong') {
  if (typeof value !== 'string' || value.length === 0) return ''
  const date = new Date(value)
  if (Number.isNaN(date.getTime())) return ''
  try {
    return new Intl.DateTimeFormat('en-CA', {
      timeZone,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      hour12: false,
    })
      .format(date)
      .replace(',', '')
  } catch {
    return date.toISOString().slice(0, 16).replace('T', ' ')
  }
}
