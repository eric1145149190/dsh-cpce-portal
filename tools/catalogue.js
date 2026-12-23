/**
 * Catalogue tools: search, one record, and a reference list from records.
 * @module cpce-library/tools/catalogue
 */

import { asArray, clamp, mapLimit, normalizeDoi, toInt } from '../lib/shared.js'
import { requestSignal } from '../lib/http.js'
import { citationFromCrossref, fetchCrossrefWork } from '../lib/crossref.js'
import {
  FIELD_MAP,
  FORMAT_VALUES,
  SORT_MAP,
  fetchRecord,
  matchesFormat,
  normalizeDocId,
  projectDoc,
  recordUrl,
  renderDoc,
  searchCatalogue,
  searchUrl,
} from '../lib/primo.js'
import { STYLES, accessLine, projectCitation, renderEntry } from '../lib/citation.js'
import { defineTool, textOutput } from '../lib/toolkit.js'

/** How many record reads may run at once. */
const RECORD_CONCURRENCY = 4

/** Styles whose list items carry a leading number. */
const NUMBERED_STYLES = new Set(['apa', 'chicago'])

/** Message shown with any generated reference list. */
const VERIFY_NOTE =
  'Check each entry against the item before submission: the catalogue supplies the metadata, but author order, edition and page ranges for articles are only as complete as the record.'

/**
 * Register the catalogue tools.
 *
 * @param ctx - context whose `tools` registry receives the definitions.
 * @param settings - resolved configuration.
 */
export function registerCatalogueTools(ctx, settings) {
  ctx.tools.register(
    defineTool({
      name: 'library_search',
      description:
        'Search the CPCE Library (PolyU) catalogue for books, e-books, journals, articles and audio-visual items. Returns matching records with author, year, format, holding location, call number and availability status, plus the docId to look one up in detail.',
      parameters: {
        query: {
          type: 'string',
          required: true,
          description: 'Search terms: keywords, a title, an author name, a subject, or an ISBN/ISSN.',
        },
        field: {
          type: 'string',
          enum: Object.keys(FIELD_MAP),
          description:
            'Which index the query is matched against. `any` searches all fields; `author` matches creator names; `subject` matches subject headings. Defaults to `any`.',
        },
        format: {
          type: 'string',
          enum: FORMAT_VALUES,
          description:
            'Restrict results to `physical` items with holdings, `online` e-resources, or `all`. A filter widens the underlying fetch, so up to `limit` matches come back. Defaults to `all`.',
        },
        sort: {
          type: 'string',
          enum: Object.keys(SORT_MAP),
          description: 'Result order: relevance, date (newest first), or title. Defaults to relevance.',
        },
        limit: {
          type: 'integer',
          description: `Records to return, 1-${settings.maxResults}. Defaults to 10.`,
        },
        offset: {
          type: 'integer',
          description: 'Records to skip for paging. Defaults to 0.',
        },
      },
      output: textOutput(),
      timeoutMs: settings.timeoutMs + 5000,
      async execute(args, exec) {
        const query = String(args.query ?? '').trim()
        if (query.length === 0) throw new Error('query must be a non-empty string')
        const field = FIELD_MAP[String(args.field ?? 'any')] ?? FIELD_MAP.any
        const format = FORMAT_VALUES.includes(args.format) ? args.format : 'all'
        const sort = SORT_MAP[String(args.sort ?? 'relevance')] ?? SORT_MAP.relevance
        const limit = clamp(toInt(args.limit, 10), 1, settings.maxResults)
        const offset = Math.max(0, toInt(args.offset, 0))
        // A narrow format filter can empty a relevance-ordered page, so widen the
        // fetch before filtering to keep the requested row count reachable.
        const fetchLimit = format === 'all' ? limit : Math.min(50, limit * 4)

        const payload = await searchCatalogue(
          settings,
          { field, query, limit: fetchLimit, offset, sort },
          requestSignal(exec, settings.timeoutMs),
        )
        const total = toInt(payload?.info?.total, 0)
        const docs = asArray(payload?.docs).map(projectDoc)
        const matching = docs.filter((doc) => matchesFormat(doc, format))
        const kept = matching.slice(0, limit)

        const lines = []
        if (total === 0) {
          lines.push(`No records found for \`${query}\`.`)
        } else {
          const noun = total === 1 ? 'record' : 'records'
          const verb = total === 1 ? 'matches' : 'match'
          lines.push(
            `${total.toLocaleString('en-US')} ${noun} ${verb} \`${query}\`; showing ${kept.length} of ${docs.length} fetched (offset ${offset}).`,
          )
          if (format !== 'all' && matching.length < docs.length) {
            const dropped = docs.length - matching.length
            lines.push(`(${dropped} fetched record${dropped === 1 ? '' : 's'} did not match format \`${format}\`.)`)
          }
          if (kept.length > 0) lines.push('')
          kept.forEach((doc, index) => lines.push(renderDoc(doc, index + 1)))
          if (offset + docs.length < total) {
            lines.push('', `More records available: call library_search again with offset ${offset + docs.length}.`)
          }
        }
        lines.push('', `Catalogue page: ${searchUrl(settings, field, query)}`)
        lines.push('Use library_record with a docId for full holdings, all call numbers and the record page.')
        return { text: lines.join('\n') }
      },
    }),
  )

  ctx.tools.register(
    defineTool({
      name: 'library_record',
      description:
        'Read one CPCE Library catalogue record in detail: full title, author, publisher, ISBN, every holding with location, call number and availability, whether it is an online resource, and the catalogue link.',
      parameters: {
        docId: {
          type: 'string',
          required: true,
          description:
            'Record id from a library_search result (for example `alma991004810591909021`), a bare record number, or a catalogue record URL.',
        },
      },
      output: textOutput(),
      timeoutMs: settings.timeoutMs + 5000,
      async execute(args, exec) {
        const docId = normalizeDocId(args.docId)
        let doc
        try {
          doc = projectDoc(await fetchRecord(settings, docId, requestSignal(exec, settings.timeoutMs)))
        } catch (error) {
          throw new Error(
            `Cannot read record ${docId}: ${error instanceof Error ? error.message : String(error)}. Confirm the docId came from library_search.`,
          )
        }

        const lines = [doc.title.length > 0 ? `# ${doc.title}` : '# (untitled record)']
        const facts = [
          doc.author.length > 0 ? `Author: ${doc.author}` : '',
          doc.publisher.length > 0 ? `Publisher: ${doc.publisher}` : '',
          doc.year.length > 0 ? `Year: ${doc.year}` : '',
          doc.type.length > 0 ? `Type: ${doc.type}` : '',
          doc.isbn.length > 0 ? `ISBN: ${doc.isbn}` : '',
        ].filter((line) => line.length > 0)
        if (facts.length > 0) lines.push('', ...facts)
        lines.push(
          '',
          doc.online ? 'Access: online resource (library-subscribed e-resource)' : 'Access: physical item',
        )
        if (doc.holdings.length > 0) {
          lines.push('', `Holdings (${doc.holdings.length}):`)
          for (const holding of doc.holdings) {
            const where = [holding.library, holding.location].filter((part) => part.length > 0).join(' › ')
            const call = holding.callNumber.length > 0 ? ` · ${holding.callNumber}` : ''
            lines.push(`- ${where || 'Unknown location'} · ${holding.status}${call}`)
            if (holding.stackMap !== undefined) lines.push(`  shelf map: ${holding.stackMap}`)
          }
        } else if (!doc.online) {
          lines.push('', 'Holdings: none reported for this record.')
        }
        lines.push('', `Record page: ${recordUrl(settings, doc.docId)}`, `docId: ${doc.docId}`)
        return { text: lines.join('\n') }
      },
    }),
  )

  ctx.tools.register(
    defineTool({
      name: 'library_cite',
      description:
        'Turn CPCE Library catalogue records and/or DOIs into references for a paper: APA 7, IEEE, Chicago, BibTeX or RIS. Each entry also reports how the library provides the item, so a reference list can prefer what the library actually has.',
      parameters: {
        docIds: {
          type: 'array',
          items: { type: 'string' },
          description: 'Record ids from library_search, up to 10 per call.',
        },
        dois: {
          type: 'array',
          items: { type: 'string' },
          description: 'DOIs (for example from paper_search), up to 10 per call. Mixed with docIds is fine.',
        },
        style: {
          type: 'string',
          enum: STYLES,
          description: 'Citation style. Defaults to `apa`. Use `bibtex` or `ris` for reference managers.',
        },
      },
      output: textOutput(),
      timeoutMs: settings.timeoutMs + 15000,
      async execute(args, exec) {
        const rawIds = asArray(args.docIds)
          .map(String)
          .filter((entry) => entry.trim().length > 0)
        const rawDois = asArray(args.dois)
          .map((entry) => normalizeDoi(entry))
          .filter((entry) => entry.length > 0)
        if (rawIds.length === 0 && rawDois.length === 0) {
          throw new Error('pass at least one of `docIds` or `dois`')
        }
        if (rawIds.length + rawDois.length > 10) {
          throw new Error('at most 10 entries per call (docIds plus dois)')
        }
        const style = STYLES.includes(args.style) ? args.style : 'apa'
        const signal = requestSignal(exec, settings.timeoutMs)

        const settled = await mapLimit(
          [...rawIds.map((value) => ({ kind: 'id', value })), ...rawDois.map((value) => ({ kind: 'doi', value }))],
          RECORD_CONCURRENCY,
          async ({ kind, value }) => {
            try {
              if (kind === 'doi') {
                const message = await fetchCrossrefWork(value, signal)
                if (message === undefined) return { failure: `${value}: Crossref has no record` }
                return { citation: citationFromCrossref(message) }
              }
              return { citation: projectCitation(await fetchRecord(settings, normalizeDocId(value), signal)) }
            } catch (error) {
              return { failure: `${value}: ${error instanceof Error ? error.message : String(error)}` }
            }
          },
        )
        const citations = settled.map((entry) => entry.citation).filter((entry) => entry !== undefined)
        const failures = settled.map((entry) => entry.failure).filter((entry) => entry !== undefined)
        if (citations.length === 0) throw new Error(`No citation could be built. ${failures.join('; ')}`)

        const labels = { apa: 'APA 7', ieee: 'IEEE', chicago: 'Chicago', bibtex: 'BibTeX', ris: 'RIS' }
        const lines = [
          `${labels[style]} — ${citations.length} reference${citations.length === 1 ? '' : 's'} from the catalogue and/or Crossref`,
          '',
        ]
        citations.forEach((cite, index) => {
          const body = renderEntry(cite, style, index + 1)
          lines.push(NUMBERED_STYLES.has(style) ? `${index + 1}. ${body}` : body)
          lines.push(`   Access: ${accessLine(cite)}`)
          if (cite.docId.length > 0) lines.push(`   Catalogue: ${recordUrl(settings, cite.docId)}`)
          lines.push('')
        })
        if (failures.length > 0) lines.push(`Skipped: ${failures.join('; ')}`, '')
        lines.push(VERIFY_NOTE)
        return { text: lines.join('\n').trimEnd() }
      },
    }),
  )
}

export { VERIFY_NOTE }
