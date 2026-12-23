/**
 * Small pure helpers shared by every other module.
 * @module cpce-library/shared
 */

/** User agent for every outbound request. */
export const USER_AGENT = 'deepseek-harness-cpce-library/0.2 (+local plugin)'

/** Coerce a possibly-absent value into an array. */
export function asArray(value) {
  if (Array.isArray(value)) return value
  if (value === undefined || value === null) return []
  return [value]
}

/** First non-empty string of a possibly-array field. */
export function firstString(value) {
  for (const item of asArray(value)) {
    if (typeof item === 'string' && item.trim().length > 0) return item.trim()
  }
  return ''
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

/** Escape a literal string for use inside a RegExp. */
export function escapeRegExp(text) {
  return String(text).replace(/[.*+?^${}()|[\]\\]/gu, '\\$&')
}

/**
 * Primo marks matched words in a title by separating every character with a
 * space and every word boundary with two or more. Rebuild the original string
 * only when the spacing is unambiguously that artefact.
 */
export function normalizeTitle(raw) {
  const text = String(raw ?? '').replace(/\u00a0/gu, ' ').trim()
  if (text.length === 0) return ''
  const multiSpace = /\s{2,}/u.test(text)
  const tokens = text.split(/\s+/u)
  if (multiSpace && tokens.length >= 6) {
    const singleChar = tokens.filter((token) => token.length === 1).length
    if (singleChar / tokens.length > 0.7) {
      return text
        .replace(/\s{2,}/gu, '\u0000')
        .replace(/\s/gu, '')
        .replace(/\u0000/gu, ' ')
        .trim()
    }
  }
  return text.replace(/\s+/gu, ' ')
}

/** Comparable form of a code or phrase: uppercase letters and digits only. */
export function normalizeKey(text) {
  return String(text ?? '').toUpperCase().replace(/[^A-Z0-9]/gu, '')
}

/** Decode the few HTML entities the catalogue pages emit. */
export function decodeEntities(text) {
  return String(text ?? '')
    .replace(/&nbsp;/gu, ' ')
    .replace(/&amp;/gu, '&')
    .replace(/&lt;/gu, '<')
    .replace(/&gt;/gu, '>')
    .replace(/&quot;/gu, '"')
    .replace(/&#0?39;/gu, "'")
    .replace(/&#(\d+);/gu, (_, code) => String.fromCodePoint(Number(code)))
}

/** Strip tags and collapse whitespace. */
export function stripTags(html) {
  return decodeEntities(String(html ?? '').replace(/<[^>]*>/gu, ' ')).replace(/\s+/gu, ' ').trim()
}

/**
 * Run an async task over a list with a fixed concurrency ceiling, preserving
 * input order. Keeps the library servers from being hit by a burst.
 *
 * @param items - inputs to map over.
 * @param limit - maximum in-flight tasks.
 * @param task - async mapper.
 * @returns the results in input order.
 */
export async function mapLimit(items, limit, task) {
  const results = new Array(items.length)
  let cursor = 0
  const workers = Array.from({ length: Math.min(limit, items.length) }, async () => {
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

/** Accept `10.x/...`, `doi:10.x/...` and `https://doi.org/10.x/...`. */
export function normalizeDoi(raw) {
  return String(raw ?? '')
    .trim()
    .replace(/^doi:\s*/iu, '')
    .replace(/^https?:\/\/(?:dx\.)?doi\.org\//iu, '')
    .trim()
}

/** File-system safe name for a DOI. */
export function doiFileName(doi) {
  return `${doi.replace(/[^a-zA-Z0-9._-]+/gu, '_')}.pdf`
}
