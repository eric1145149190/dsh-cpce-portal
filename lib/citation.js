/**
 * Citation metadata and reference formatting for the styles the tools offer.
 * @module cpce-library/citation
 */

import { asArray, firstString, normalizeTitle } from './shared.js'
import { isOnline, readHoldings } from './primo.js'

/** Styles a caller may request. */
export const STYLES = ['apa', 'ieee', 'chicago', 'bibtex', 'ris']

/** Split a catalogue author string into family and given parts. */
export function splitName(raw) {
  const text = String(raw ?? '').replace(/\s+/gu, ' ').trim().replace(/[.,]+$/u, '')
  if (text.length === 0) return { family: '', given: '' }
  if (text.includes(',')) {
    const [family, ...rest] = text.split(',')
    return { family: family.trim(), given: rest.join(',').trim() }
  }
  const parts = text.split(' ')
  const family = parts.pop() ?? ''
  return { family, given: parts.join(' ') }
}

/** Given names to initials: `Ursula May` becomes `U. M.` */
function toInitials(given) {
  return given
    .split(/[\s.]+/u)
    .filter((part) => part.length > 0)
    .map((part) => `${part[0].toUpperCase()}.`)
    .join(' ')
}

/** APA 7 author list, with `&` before the final name. */
function apaAuthors(names) {
  const formatted = names.map((raw) => {
    const { family, given } = splitName(raw)
    return given.length > 0 ? `${family}, ${toInitials(given)}` : family
  })
  if (formatted.length === 1) return formatted[0]
  if (formatted.length === 2) return `${formatted[0]}, & ${formatted[1]}`
  return `${formatted.slice(0, -1).join(', ')}, & ${formatted.at(-1)}`
}

/** IEEE author list: initials before family names. */
function ieeeAuthors(names) {
  return names
    .map((raw) => {
      const { family, given } = splitName(raw)
      return given.length > 0 ? `${toInitials(given)} ${family}` : family
    })
    .join(', ')
}

/** Chicago author list: family, given; `and` before the final name. */
function chicagoAuthors(names) {
  const formatted = names.map((raw) => {
    const { family, given } = splitName(raw)
    return given.length > 0 ? `${family}, ${given}` : family
  })
  if (formatted.length === 1) return formatted[0]
  if (formatted.length === 2) return `${formatted[0]}, and ${formatted[1]}`
  return `${formatted.slice(0, -1).join(', ')}, and ${formatted.at(-1)}`
}

/** `spage`/`epage` to a page range. */
function formatPages(start, end) {
  if (start.length === 0) return ''
  if (end.length === 0 || end === start) return start
  return `${start}-${end}`
}

/** Catalogue placeholders that mean "unknown"; citations omit them. */
const UNKNOWN_PLACE = /place of publication not identified|publisher not identified|^not identified$|^unknown$/iu

/** Real value, or empty when the catalogue only supplied a placeholder. */
function usefulValue(value) {
  const text = firstString(value)
  return UNKNOWN_PLACE.test(text) ? '' : text
}

/** Full citation metadata for one Primo record. */
export function projectCitation(doc) {
  const pnx = doc?.pnx ?? {}
  const addata = pnx.addata ?? {}
  const display = pnx.display ?? {}
  const control = pnx.control ?? {}
  const delivery = doc?.delivery ?? {}
  const recordNumber = asArray(control.sourcerecordid).map(String)[0] ?? ''
  const authorList = asArray(addata.au)
    .map(String)
    .map((entry) => entry.trim())
    .filter((entry) => entry.length > 0)
  return {
    docId: /^\d{8,}$/u.test(recordNumber) ? `alma${recordNumber}` : '',
    type: firstString(display.type),
    title: normalizeTitle(
      firstString(addata.atitle) || firstString(addata.btitle) || firstString(display.title),
    ),
    authors:
      authorList.length > 0
        ? authorList
        : asArray(display.creator)
            .map(String)
            .map((entry) => entry.trim())
            .filter((entry) => entry.length > 0),
    year: firstString(addata.date).match(/\d{4}/u)?.[0] ?? '',
    journal: firstString(addata.jtitle),
    volume: firstString(addata.volume),
    issue: firstString(addata.issue),
    pages: formatPages(firstString(addata.spage), firstString(addata.epage)),
    doi: firstString(addata.doi),
    publisher: usefulValue(addata.pub),
    place: usefulValue(addata.cop),
    isbn: asArray(addata.isbn).map(String)[0] ?? '',
    issn: asArray(addata.issn).map(String)[0] ?? '',
    edition: usefulValue(addata.edition),
    online: isOnline(delivery),
    holdings: readHoldings(delivery),
  }
}

/** APA 7 reference for a book or journal article. */
export function formatApa(cite) {
  const authors = cite.authors.length > 0 ? `${apaAuthors(cite.authors)} ` : ''
  const year = cite.year.length > 0 ? cite.year : 'n.d.'
  const isArticle = cite.type === 'article' && cite.journal.length > 0
  if (isArticle) {
    const serial =
      cite.volume.length > 0 ? `${cite.volume}${cite.issue.length > 0 ? `(${cite.issue})` : ''}` : ''
    let text = `${authors}(${year}). ${cite.title}. ${cite.journal}`
    if (serial.length > 0) text += `, ${serial}`
    if (cite.pages.length > 0) text += `, ${cite.pages}`
    text += '.'
    if (cite.doi.length > 0) text += ` https://doi.org/${cite.doi.replace(/^https?:\/\/doi\.org\//u, '')}`
    return text
  }
  let text = `${authors}(${year}). ${cite.title}`
  if (cite.edition.length > 0) text += ` (${cite.edition})`
  text += '.'
  if (cite.publisher.length > 0) text += ` ${cite.publisher}.`
  return text
}

/** IEEE reference for a book or journal article. */
export function formatIeee(cite, index) {
  const authors = cite.authors.length > 0 ? `${ieeeAuthors(cite.authors)}, ` : ''
  const isArticle = cite.type === 'article' && cite.journal.length > 0
  const bits = [`[${index}] ${authors}`]
  if (isArticle) {
    bits.push(`"${cite.title}," ${cite.journal}`)
    if (cite.volume.length > 0) bits.push(`, vol. ${cite.volume}`)
    if (cite.issue.length > 0) bits.push(`, no. ${cite.issue}`)
    if (cite.pages.length > 0) bits.push(`, pp. ${cite.pages}`)
    if (cite.year.length > 0) bits.push(`, ${cite.year}`)
    bits.push('.')
    return bits.join('')
  }
  bits.push(`*${cite.title}*`)
  if (cite.edition.length > 0) bits.push(`, ${cite.edition.replace(/\.$/u, '')}`)
  if (cite.place.length > 0) bits.push(`. ${cite.place}`)
  if (cite.publisher.length > 0) bits.push(`: ${cite.publisher}`)
  if (cite.year.length > 0) bits.push(`, ${cite.year}`)
  bits.push('.')
  return bits.join('')
}

/** Chicago (notes-bibliography) reference for a book or journal article. */
export function formatChicago(cite) {
  const authors = cite.authors.length > 0 ? `${chicagoAuthors(cite.authors)}. ` : ''
  const isArticle = cite.type === 'article' && cite.journal.length > 0
  if (isArticle) {
    let text = `${authors}"${cite.title}." ${cite.journal}`
    if (cite.volume.length > 0) text += ` ${cite.volume}`
    if (cite.issue.length > 0) text += `, no. ${cite.issue}`
    if (cite.pages.length > 0) text += `: ${cite.pages}`
    if (cite.year.length > 0) text += ` (${cite.year})`
    return `${text}.`
  }
  let text = `${authors}${cite.title}.`
  if (cite.place.length > 0) text += ` ${cite.place}:`
  if (cite.publisher.length > 0) text += ` ${cite.publisher},`
  if (cite.year.length > 0) text += ` ${cite.year}`
  return `${text}.`
}

/** BibTeX entry for a book or journal article. */
export function formatBibtex(cite) {
  const isArticle = cite.type === 'article' && cite.journal.length > 0
  const family = cite.authors.length > 0 ? splitName(cite.authors[0]).family : 'anon'
  const key = `${family.toLowerCase().replace(/[^a-z]/gu, '')}${cite.year}`
  const lines = [`@${isArticle ? 'article' : 'book'}{${key},`]
  if (cite.authors.length > 0) lines.push(`  author    = {${cite.authors.join(' and ')}},`)
  lines.push(`  title     = {${cite.title}},`)
  if (isArticle) {
    lines.push(`  journal   = {${cite.journal}},`)
    if (cite.volume.length > 0) lines.push(`  volume    = {${cite.volume}},`)
    if (cite.issue.length > 0) lines.push(`  number    = {${cite.issue}},`)
    if (cite.pages.length > 0) lines.push(`  pages     = {${cite.pages}},`)
  } else {
    if (cite.publisher.length > 0) lines.push(`  publisher = {${cite.publisher}},`)
    if (cite.place.length > 0) lines.push(`  address   = {${cite.place}},`)
    if (cite.edition.length > 0) lines.push(`  edition   = {${cite.edition}},`)
    if (cite.isbn.length > 0) lines.push(`  isbn      = {${cite.isbn}},`)
  }
  if (cite.year.length > 0) lines.push(`  year      = {${cite.year}},`)
  if (cite.doi.length > 0) lines.push(`  doi       = {${cite.doi}},`)
  lines.push('}')
  return lines.join('\n')
}

/** RIS entry for a book or journal article. */
export function formatRis(cite) {
  const isArticle = cite.type === 'article' && cite.journal.length > 0
  const lines = [`TY  - ${isArticle ? 'JOUR' : 'BOOK'}`]
  for (const author of cite.authors) lines.push(`AU  - ${author}`)
  lines.push(`TI  - ${cite.title}`)
  if (isArticle) {
    lines.push(`JO  - ${cite.journal}`)
    if (cite.volume.length > 0) lines.push(`VL  - ${cite.volume}`)
    if (cite.issue.length > 0) lines.push(`IS  - ${cite.issue}`)
    if (cite.pages.length > 0) {
      const [start, end] = cite.pages.split('-')
      lines.push(`SP  - ${start}`)
      if (end !== undefined) lines.push(`EP  - ${end}`)
    }
  } else {
    if (cite.publisher.length > 0) lines.push(`PB  - ${cite.publisher}`)
    if (cite.place.length > 0) lines.push(`CY  - ${cite.place}`)
    if (cite.isbn.length > 0) lines.push(`SN  - ${cite.isbn}`)
  }
  if (cite.year.length > 0) lines.push(`PY  - ${cite.year}`)
  if (cite.doi.length > 0) lines.push(`DO  - ${cite.doi}`)
  if (isArticle && cite.issn.length > 0) lines.push(`SN  - ${cite.issn}`)
  lines.push('ER  - ')
  return lines.join('\n')
}

/** One-line access summary for a citation. */
export function accessLine(cite) {
  const parts = []
  if (cite.online) parts.push('online via library')
  if (cite.holdings.length > 0) {
    const firstHolding = cite.holdings[0]
    const where = [firstHolding.library, firstHolding.callNumber]
      .filter((part) => part.length > 0)
      .join(' ')
    parts.push(`print at ${where || 'library'}`)
  }
  return parts.length > 0 ? parts.join('; ') : 'not held locally'
}

/** Render one entry in the requested style. */
export function renderEntry(cite, style, index) {
  if (style === 'bibtex') return formatBibtex(cite)
  if (style === 'ris') return formatRis(cite)
  if (style === 'ieee') return formatIeee(cite, index)
  if (style === 'chicago') return formatChicago(cite)
  return formatApa(cite)
}
