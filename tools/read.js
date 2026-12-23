/**
 * Read the text layer of a collected PDF: exam papers and downloaded articles
 * both live under `library-materials/`, so one reader serves them all.
 * @module cpce-library/tools/read
 */

import { readPdfText } from '../lib/pdf-text.js'
import { resolvePdfPath } from '../lib/pdf-file.js'
import { defineTool, textOutput } from '../lib/toolkit.js'

/**
 * Register the PDF reader.
 *
 * @param ctx - context whose `tools` registry receives the definition.
 * @param settings - resolved configuration.
 */
export function registerReadTools(ctx, settings) {
  ctx.tools.register(
    defineTool({
      name: 'library_read',
      description:
        'Extract the text layer of a collected PDF (exam paper, downloaded article, course handout) one page window at a time. Pass `doi` for a paper already in the manifest, or `path` for any PDF. When the PDF is a scan it has no text layer: read the message, then call library_pages to render the pages for the vision model.',
      parameters: {
        path: {
          type: 'string',
          description: 'PDF path, absolute or relative to the session working directory.',
        },
        doi: {
          type: 'string',
          description: 'DOI of a paper already downloaded by paper_download.',
        },
        fromPage: {
          type: 'integer',
          description: 'First page, 1-based. Defaults to 1.',
        },
        maxPages: {
          type: 'integer',
          description: 'Pages to return, 1-20. Defaults to 5.',
        },
        maxChars: {
          type: 'integer',
          description: 'Character ceiling for the returned text. Defaults to 12000.',
        },
      },
      output: textOutput(),
      timeoutMs: 60000,
      async execute(args, exec) {
        const pdfPath = await resolvePdfPath(ctx, exec, settings, args)
        const { pages, pageCount, empty, source } = await readPdfText(settings, pdfPath, exec.signal)

        if (empty) {
          return {
            text: [
              `${pdfPath}`,
              `${pageCount} page${pageCount === 1 ? '' : 's'} · no text layer (scanned or image-only).`,
              '',
              'Call library_pages with the same path to render the pages as images, then read them visually.',
            ].join('\n'),
          }
        }

        const from = Math.max(1, Math.min(pageCount, Number(args.fromPage) || 1))
        const count = Math.max(1, Math.min(20, Number(args.maxPages) || 5))
        const ceiling = Math.max(500, Math.min(60000, Number(args.maxChars) || 12000))
        const selected = pages.slice(from - 1, from - 1 + count)
        const body = selected.map((text, index) => `--- page ${from + index} ---\n${text}`).join('\n\n')
        const clipped =
          body.length > ceiling ? `${body.slice(0, ceiling)}\n… [truncated ${body.length - ceiling} chars]` : body

        return {
          text: [
            pdfPath,
            `${pageCount} pages · showing ${from}-${from + selected.length - 1} · ${body.length} chars of text (${source})`,
            '',
            clipped,
          ].join('\n'),
        }
      },
    }),
  )
}
