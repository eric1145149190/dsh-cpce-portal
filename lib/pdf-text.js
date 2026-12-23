/**
 * One reader for a PDF's text: the pure-JS extractor first, then PyMuPDF when
 * the fonts defeat it (CID-keyed fonts in most journal articles).
 * @module cpce-library/pdf-text
 */

import { readFile } from 'node:fs/promises'
import { fileURLToPath } from 'node:url'
import { extractPdfText } from './pdf.js'
import { runPython } from './python.js'

/** The PyMuPDF text reader that ships with this bundle. */
const TEXT_SCRIPT = fileURLToPath(new URL('./pdf_text.py', import.meta.url))

/**
 * Read a PDF's text layer, page by page.
 *
 * @param settings - resolved configuration (for `pythonPath`).
 * @param pdfPath - absolute PDF path.
 * @param signal - cancellation signal.
 * @returns `{ pages, pageCount, text, empty, source }`, where source is `js`
 *   or `pymupdf`.
 */
export async function readPdfText(settings, pdfPath, signal) {
  let bytes
  try {
    bytes = await readFile(pdfPath)
  } catch (error) {
    throw new Error(`Cannot read ${pdfPath}: ${error.message}`)
  }

  const fromJs = extractPdfText(bytes)
  if (fromJs.pageCount > 0 && fromJs.text.length >= fromJs.pageCount * 40) {
    return { ...fromJs, source: 'js' }
  }

  try {
    const { out } = await runPython(settings, TEXT_SCRIPT, [pdfPath], signal)
    const parsed = JSON.parse(out)
    const pages = Array.isArray(parsed.pages) ? parsed.pages.map((entry) => String(entry).trim()) : []
    const text = pages.join('\n\n').trim()
    if (text.length > fromJs.text.trim().length) {
      return {
        pages,
        pageCount: Number(parsed.pageCount) || pages.length,
        text,
        empty: text.length === 0,
        source: 'pymupdf',
      }
    }
  } catch {
    // PyMuPDF missing or the file unreadable there: keep the JS result.
  }

  return { ...fromJs, source: 'js' }
}
