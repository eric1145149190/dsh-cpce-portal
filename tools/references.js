/**
 * Save a topic's bibliography into the collected-materials tree.
 * @module cpce-library/tools/references
 */

import { asArray, mapLimit, normalizeDoi } from '../lib/shared.js'
import { requestSignal } from '../lib/http.js'
import { citationFromCrossref, fetchCrossrefWork } from '../lib/crossref.js'
import { fetchRecord, normalizeDocId } from '../lib/primo.js'
import { STYLES, projectCitation } from '../lib/citation.js'
import {
  mergeCitations,
  readJsonFile,
  referenceFolder,
  resolveCwd,
  writeReferenceBundle,
} from '../lib/materials.js'
import { defineTool, textOutput } from '../lib/toolkit.js'
import { join } from 'node:path'

/** How many record reads may run at once. */
const RECORD_CONCURRENCY = 4

/**
 * Register the reference-saving tool.
 *
 * @param ctx - context whose `tools` registry receives the definition.
 * @param settings - resolved configuration.
 */
export function registerReferenceTools(ctx, settings) {
  ctx.tools.register(
    defineTool({
      name: 'library_save_references',
      description:
        'Save references for one writing topic into library-materials/references/<topic>/, so each paper topic keeps its own bibliography. Accepts catalogue record ids and DOIs in the same call; entries accumulate across calls instead of replacing the folder, and the same work arriving through both routes is stored once.',
      parameters: {
        topic: {
          type: 'string',
          required: true,
          description:
            'Writing topic; it becomes the folder name, for example `supply chain finance` or `供应链金融`.',
        },
        docIds: {
          type: 'array',
          items: { type: 'string' },
          description: 'Record ids from library_search, up to 20 per call.',
        },
        dois: {
          type: 'array',
          items: { type: 'string' },
          description: 'DOIs from paper_search or elsewhere, up to 20 per call.',
        },
        style: {
          type: 'string',
          enum: STYLES,
          description: 'Style of the written list. Defaults to `apa`.',
        },
      },
      output: textOutput(),
      timeoutMs: settings.timeoutMs + 20000,
      async execute(args, exec) {
        const topic = String(args.topic ?? '').trim()
        if (topic.length === 0) throw new Error('topic must be a non-empty string')
        const rawIds = asArray(args.docIds)
          .map(String)
          .filter((entry) => entry.trim().length > 0)
        const rawDois = asArray(args.dois)
          .map((entry) => normalizeDoi(entry))
          .filter((entry) => entry.length > 0)
        if (rawIds.length === 0 && rawDois.length === 0) {
          throw new Error('pass at least one of `docIds` or `dois`')
        }
        if (rawIds.length > 20 || rawDois.length > 20) {
          throw new Error('each of docIds and dois accepts at most 20 entries per call')
        }
        const style = STYLES.includes(args.style) ? args.style : 'apa'
        const signal = requestSignal(exec, settings.timeoutMs)

        const skipped = []
        const fromRecords = await mapLimit(rawIds, RECORD_CONCURRENCY, async (rawId) => {
          try {
            return projectCitation(await fetchRecord(settings, normalizeDocId(rawId), signal))
          } catch (error) {
            skipped.push(`${rawId}: ${error instanceof Error ? error.message : String(error)}`)
            return undefined
          }
        })
        const fromDois = await mapLimit(rawDois, RECORD_CONCURRENCY, async (doi) => {
          try {
            const message = await fetchCrossrefWork(doi, signal)
            if (message === undefined) {
              skipped.push(`${doi}: Crossref has no record`)
              return undefined
            }
            return citationFromCrossref(message)
          } catch (error) {
            skipped.push(`${doi}: ${error instanceof Error ? error.message : String(error)}`)
            return undefined
          }
        })
        const incoming = [...fromRecords, ...fromDois].filter((entry) => entry !== undefined)
        if (incoming.length === 0) throw new Error(`Nothing to save. ${skipped.join('; ')}`)

        const cwd = await resolveCwd(ctx, exec)
        const folder = referenceFolder(cwd, settings.materialsDir, topic)
        const stored = await readJsonFile(join(folder, 'index.json'))
        const { merged, added } = mergeCitations(stored, incoming)
        const written = await writeReferenceBundle(folder, topic, style, merged)

        const lines = [
          `Topic folder: ${folder}`,
          `Added ${added} new reference${added === 1 ? '' : 's'}; the folder now holds ${merged.length}.`,
          '',
          `Written: ${written.join(', ')}, access.md, index.json`,
          'The reference list holds citations only; access.md records where each item is available.',
        ]
        if (skipped.length > 0) lines.push('', `Skipped: ${skipped.join('; ')}`)
        return { text: lines.join('\n') }
      },
    }),
  )
}
