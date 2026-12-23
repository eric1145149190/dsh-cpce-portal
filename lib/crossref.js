/**
 * Crossref access shared by the paper search, the download manifest and the
 * reference tools: one client, one citation shape.
 * @module cpce-library/crossref
 */

/** Contact address for Crossref's polite pool. */
export const CROSSREF_MAILTO = 'test@example.com'

/** User agent for Crossref requests. */
export const CROSSREF_UA = 'deepseek-harness-cpce-library/0.5'

/** Result types Crossref accepts in a filter. */
export const CROSSREF_TYPES = [
  'journal-article',
  'proceedings-article',
  'book-chapter',
  'book',
  'posted-content',
  'dissertation',
  'report',
]

/** Wait, honouring cancellation. */
function delay(ms, signal) {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(resolve, ms)
    if (signal !== undefined) {
      signal.addEventListener('abort', () => {
        clearTimeout(timer)
        reject(new Error('cancelled'))
      })
    }
  })
}

/** Fetch JSON, retrying once when Crossref asks us to slow down. */
async function getJson(url, signal) {
  let response = await fetch(url, {
    headers: { 'user-agent': CROSSREF_UA, accept: 'application/json' },
    signal,
  })
  if (response.status === 429 || response.status === 503) {
    await delay(1600, signal)
    response = await fetch(url, {
      headers: { 'user-agent': CROSSREF_UA, accept: 'application/json' },
      signal,
    })
    if (response.status === 429 || response.status === 503) {
      throw new Error(
        `Crossref is rate-limiting this machine (HTTP ${response.status}); wait a minute and retry.`,
      )
    }
  }
  return response
}

/**
 * Search Crossref.
 *
 * @param options - query plus optional issn, journal, author, yearFrom, yearTo,
 *   type and limit.
 * @param signal - cancellation and timeout signal.
 * @returns `{ total, items }` of raw Crossref messages.
 */
export async function searchCrossref(options, signal) {
  const params = new URLSearchParams({
    rows: String(options.limit ?? 10),
    select: 'DOI,title,author,container-title,issued,type,publisher,volume,issue,page,ISSN',
    mailto: CROSSREF_MAILTO,
  })
  if (options.query) params.set('query', options.query)
  if (options.journal) params.set('query.container-title', options.journal)
  if (options.author) params.set('query.author', options.author)

  const filters = []
  if (options.issn) filters.push(`issn:${options.issn}`)
  if (options.yearFrom) filters.push(`from-pub-date:${options.yearFrom}-01-01`)
  if (options.yearTo) filters.push(`until-pub-date:${options.yearTo}-12-31`)
  if (options.type) filters.push(`type:${options.type}`)
  if (filters.length > 0) params.set('filter', filters.join(','))

  const response = await getJson(`https://api.crossref.org/works?${params}`, signal)
  if (!response.ok) {
    throw new Error(`Crossref answered HTTP ${response.status}; wait a moment and retry.`)
  }
  const payload = await response.json()
  return { total: payload?.message?.['total-results'] ?? 0, items: payload?.message?.items ?? [] }
}

/** One work's metadata, or undefined when Crossref has no such DOI. */
export async function fetchCrossrefWork(doi, signal) {
  const response = await getJson(
    `https://api.crossref.org/works/${encodeURIComponent(doi)}?mailto=${CROSSREF_MAILTO}`,
    signal,
  )
  if (response.status === 404) return undefined
  if (!response.ok) {
    throw new Error(`Crossref answered HTTP ${response.status} for ${doi}`)
  }
  return (await response.json()).message
}

/** First value of a possibly-array Crossref field. */
function first(value) {
  if (Array.isArray(value)) return value.length > 0 ? String(value[0]) : ''
  return value === undefined || value === null ? '' : String(value)
}

/**
 * Turn a Crossref work into the citation shape `projectCitation` produces, so
 * one bibliography can hold records from the catalogue and from Crossref alike.
 *
 * @param message - a Crossref work.
 * @returns the citation object.
 */
export function citationFromCrossref(message) {
  const authors = (message.author ?? [])
    .map((entry) => {
      if (entry.family) return entry.given ? `${entry.family}, ${entry.given}` : entry.family
      return entry.name ?? ''
    })
    .filter((entry) => entry.length > 0)

  const type = String(message.type ?? '')
  const isArticle = type === 'journal-article' || type === 'proceedings-article'

  return {
    docId: '',
    type: isArticle ? 'article' : first(message.type),
    title: first(message.title),
    authors,
    year: String(message.issued?.['date-parts']?.[0]?.[0] ?? ''),
    journal: first(message['container-title']),
    volume: first(message.volume),
    issue: first(message.issue),
    pages: first(message.page),
    doi: String(message.DOI ?? ''),
    publisher: first(message.publisher),
    place: '',
    isbn: '',
    issn: first(message.ISSN),
    edition: '',
    online: true,
    holdings: [],
  }
}
