/**
 * Render PDF pages to PNG so a scanned paper can be read visually.
 * @module cpce-library/tools/pages
 */

import { basename } from 'node:path'
import { clamp } from '../lib/shared.js'
import { renderPages, resolvePdfPath } from '../lib/pdf-file.js'
import { resolveCwd } from '../lib/materials.js'
import { defineTool, textOutput } from '../lib/toolkit.js'

/**
 * Register the page renderer.
 *
 * @param ctx - context whose `tools` registry receives the definition.
 * @param settings - resolved configuration.
 */
export function registerPagesTools(ctx, settings) {
  ctx.tools.register(
    defineTool({
      name: 'library_pages',
      description:
        'Render pages of a collected PDF to PNG images (PyMuPDF) and return their paths, so scanned exam papers and figure-heavy articles can be read visually. Use library_read first when the PDF has a text layer; use this when it does not, or when the layout matters.',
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
          description: 'First page to render, 1-based. Defaults to 1.',
        },
        toPage: {
          type: 'integer',
          description: 'Last page to render, inclusive. Defaults to fromPage; at most 20 pages per call.',
        },
        dpi: {
          type: 'integer',
          description: 'Resolution, 60-220. Defaults to 110.',
        },
      },
      output: textOutput(),
      timeoutMs: 180000,
      async execute(args, exec) {
        const pdfPath = await resolvePdfPath(ctx, exec, settings, args)
        const from = Math.max(1, Number(args.fromPage) || 1)
        const requested = Number(args.toPage) || from
        const to = Math.min(Math.max(from, requested), from + 19)
        const dpi = clamp(Number(args.dpi) || 110, 60, 220)

        const cwd = await resolveCwd(ctx, exec)
        const { dir, files } = await renderPages(settings, pdfPath, from, to, dpi, exec.signal, cwd)
        if (files.length === 0) {
          throw new Error(`Rendering produced no images for ${basename(pdfPath)}; is PyMuPDF installed for the configured python?`)
        }

        return {
          text: [
            `${basename(pdfPath)} · pages ${from}-${to} · ${dpi} dpi`,
            `Output: ${dir}`,
            '',
            ...files,
            '',
            'Read these with read_image; for formulas and diagrams the image beats OCR.',
          ].join('\n'),
        }
      },
    }),
  )
}
