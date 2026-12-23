/**
 * Primo VE catalogue access: the public `primaws/rest/pub` endpoints the CPCE
 * discovery layer calls for guest search.
 * @module cpce-library/primo
 */

import { asArray, firstString, normalizeTitle } from './shared.js'
import { getJson } from './http.js'

/** Primo field keys accepted by the `q=<field>,contains,<value>` grammar. */
export const FIELD_MAP = {
  any: 'any',
  title: 'title',
  author: 'creator',
  subject: 'sub',
  isbn: 'isbn',
  issn: 'issn',
}

/** Sort keys Primo accepts; `rank` is relevance. */
export const SORT_MAP = {
  relevance: 'rank',
  date: 'date_d',
  title: 'title',
}

/** Resource shapes a caller can narrow a page to. */
export const FORMAT_VALUES = ['all', 'physical', 'online']

/** Human-readable deep link to one record. */
export function recordUrl(settings, docId) {
  const params = new URLSearchParams({
    docid: docId,
    context: 'L',
    vid: settings.vid,
    lang: settings.lang,
    search_scope: settings.scope,
    adaptor: 'Local Search Engine',
  })
  return `${settings.primoHost}/discovery/fulldisplay?${params.toString()}`
}

/** Human-readable deep link to a result list. */
export function searchUrl(settings, field, query) {
  const params = new URLSearchParams({
    query: `${field},contains,${query}`,
    tab: settings.tab,
    search_scope: settings.scope,
    vid: settings.vid,
    lang: settings.lang,
  })
  return `${settings.primoHost}/discovery/search?${params.toString()}`
}

/**
 * Run one catalogue search.
 *
 * @param settings - resolved configuration.
 * @param request - field, query, page size, offset and sort key.
 * @param signal - cancellation and timeout signal.
 * @returns the raw payload.
 */
export async function searchCatalogue(settings, request, signal) {
  const url = `${settings.primoHost}/primaws/rest/pub/pnxs?${new URLSearchParams({
    blendFacetsSeparately: 'false',
    disableCache: 'false',
    getMore: '0',
    inst: settings.inst,
    lang: settings.lang,
    limit: String(request.limit),
    mode: 'Basic',
    offset: String(request.offset),
    q: `${request.field},contains,${request.query}`,
    qInclude: '',
    refEntryActive: 'false',
    rtaLinks: 'true',
    scope: settings.scope,
    sort: request.sort,
    tab: settings.tab,
    vid: settings.vid,
  }).toString()}`
  return await getJson(url, signal)
}

/** Pick the single record document out of a payload, when the endpoint returned one. */
export function docFromPayload(payload) {
  const first = asArray(payload?.docs)[0]
  if (first !== undefined) return first
  return payload?.pnx === undefined ? undefined : payload
}

/**
 * Read one record by its `alma<n>` id.
 *
 * @param settings - resolved configuration.
 * @param docId - normalised record id.
 * @param signal - cancellation and timeout signal.
 * @returns the record document.
 */
export async function fetchRecord(settings, docId, signal) {
  const url = `${settings.primoHost}/primaws/rest/pub/pnxs/L/${docId}?${new URLSearchParams({
    vid: settings.vid,
    lang: settings.lang,
  }).toString()}`
  const doc = docFromPayload(await getJson(url, signal))
  if (doc === undefined) throw new Error(`record ${docId} was not returned by the catalogue`)
  return doc
}

/** Holding rows from a record's delivery block, de-duplicated. */
export function readHoldings(delivery) {
  const blocks = [delivery?.bestlocation, ...asArray(delivery?.holding)]
  const rows = []
  const seen = new Set()
  for (const block of blocks) {
    if (block === null || typeof block !== 'object') continue
    const row = {
      library: firstString(block.mainLocation) || firstString(block.libraryCode),
      location: firstString(block.subLocation),
      callNumber: firstString(block.callNumber),
      status: firstString(block.availabilityStatus) || 'unknown',
    }
    const stackMap = firstString(block.stackMapUrl)
    const key = `${row.library}|${row.location}|${row.callNumber}|${row.status}`
    if (seen.has(key)) continue
    seen.add(key)
    rows.push(stackMap.length > 0 ? { ...row, stackMap } : row)
  }
  return rows
}

/** Whether a record's delivery carries an electronic service. */
export function isOnline(delivery) {
  return asArray(delivery?.deliveryCategory).map(String).includes('Alma-E')
}

/** Normalise a record id: accept a bare number, `alma<number>`, or a URL. */
export function normalizeDocId(input) {
  const text = String(input ?? '').trim()
  if (text.length === 0) throw new Error('docId must be a non-empty string')
  const digits = text.match(/\d{8,}/u)
  if (digits === null) {
    throw new Error(`docId ${JSON.stringify(text)} has no numeric record id; pass a value from library_search`)
  }
  return `alma${digits[0]}`
}

/** Compact one record into the fields the list tools report. */
export function projectDoc(doc) {
  const pnx = doc?.pnx ?? {}
  const display = pnx.display ?? {}
  const addata = pnx.addata ?? {}
  const control = pnx.control ?? {}
  const delivery = doc?.delivery ?? {}
  const recordNumber = asArray(control.sourcerecordid).map(String)[0] ?? ''
  // Only local Alma records are addressable by the detail endpoint; Primo
  // Central hits without a numeric id stay search-only.
  const docId = /^\d{8,}$/u.test(recordNumber) ? `alma${recordNumber}` : ''
  return {
    docId,
    title: normalizeTitle(
      firstString(addata.btitle) || firstString(addata.atitle) || firstString(display.title),
    ),
    author: firstString(addata.au) || firstString(addata.creatorfull) || firstString(display.creator),
    year:
      firstString(addata.date).match(/\d{4}/u)?.[0] ??
      firstString(display.creationdate).match(/\d{4}/u)?.[0] ??
      '',
    publisher: firstString(addata.pub) || firstString(display.publisher),
    type: firstString(display.type),
    isbn: asArray(addata.isbn).map(String).slice(0, 3).join(', '),
    online: isOnline(delivery),
    holdings: readHoldings(delivery),
  }
}

/** Whether a projected record satisfies the requested resource format. */
export function matchesFormat(doc, format) {
  if (format === 'physical') return doc.holdings.length > 0
  if (format === 'online') return doc.online
  return true
}

/** Render one projected record as a compact markdown block. */
export function renderDoc(doc, index) {
  const lines = [`[${index}] ${doc.title.length > 0 ? doc.title : '(untitled record)'}`]
  const meta = [doc.author, doc.year, doc.type].filter((part) => part.length > 0)
  if (meta.length > 0) lines.push(`    ${meta.join(' · ')}`)
  if (doc.online) lines.push('    Online resource (library-subscribed e-resource)')
  if (doc.holdings.length === 0 && !doc.online) lines.push('    No holding information returned')
  for (const holding of doc.holdings.slice(0, 3)) {
    const where = [holding.library, holding.location].filter((part) => part.length > 0).join(' › ')
    const call = holding.callNumber.length > 0 ? ` · ${holding.callNumber}` : ''
    lines.push(`    ${where || 'Unknown location'} · ${holding.status}${call}`)
  }
  if (doc.holdings.length > 3) lines.push(`    (+${doc.holdings.length - 3} more holdings)`)
  if (doc.docId.length > 0) lines.push(`    docId: ${doc.docId}`)
  return lines.join('\n')
}
