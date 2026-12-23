/**
 * Locating and rasterising collected PDFs: one resolver shared by the read and
 * render tools, and the PyMuPDF renderer.
 * @module cpce-library/pdf-file
 */

import { createHash } from 'node:crypto'
import { mkdir } from 'node:fs/promises'
import { isAbsolute, join } from 'node:path'
import { fileURLToPath } from 'node:url'

import { normalizeDoi } from './shared.js'
import { paperPath, papersRoot, readManifest } from './papers.js'
import { resolveCwd } from './materials.js'
import { runPython } from './python.js'

/** The renderer that ships with this bundle. */
const SCRIPT = fileURLToPath(new URL('./pdf_pages.py', import.meta.url))

/**
 * Resolve `path` or `doi` into an absolute PDF path.
 *
 * @param ctx - context reaching `workingDirectory`.
 * @param exec - the running tool call.
 * @param settings - resolved configuration.
 * @param args - tool arguments carrying `path` or `doi`.
 * @returns the absolute path.
 * @throws when neither is given or the DOI has no downloaded file.
 */
export async function resolvePdfPath(ctx, exec, settings, args) {
  const direct = String(args.path ?? '').trim()
  const cwd = await resolveCwd(ctx, exec)
  if (direct.length > 0) {
    return isAbsolute(direct) ? direct : join(cwd, direct)
  }

  const doi = normalizeDoi(args.doi ?? '')
  if (doi.length === 0) {
    throw new Error('Pass either `path` (a PDF on disk) or `doi` (a paper already downloaded).')
  }
  const root = papersRoot(cwd, settings.materialsDir)
  const rows = await readManifest(root)
  const row = rows.find((entry) => normalizeDoi(entry.doi).toLowerCase() === doi.toLowerCase())
  if (row === undefined) {
    throw new Error(`No downloaded paper for ${doi}. Call paper_download first, or pass the PDF path.`)
  }
  return paperPath(cwd, settings.materialsDir, row)
}

/**
 * Render a page range to PNG files with PyMuPDF.
 *
 * @param settings - resolved configuration (for `pythonPath`).
 * @param pdfPath - absolute PDF path.
 * @param fromPage - first page, 1-based.
 * @param toPage - last page, inclusive.
 * @param dpi - raster resolution.
 * @param signal - cancellation signal.
 * @param cwd - session working directory, where `build/pages/` goes.
 * @returns `{ dir, files, stderr }`.
 */
export async function renderPages(settings, pdfPath, fromPage, toPage, dpi, signal, cwd) {
  const key = createHash('sha1').update(pdfPath).digest('hex').slice(0, 10)
  const dir = join(cwd, 'build', 'pages', key)
  await mkdir(dir, { recursive: true })

  const { out, err } = await runPython(
    settings,
    SCRIPT,
    [pdfPath, dir, String(fromPage), String(toPage), String(dpi)],
    signal,
  )
  const files = out
    .split(/\r?\n/u)
    .map((line) => line.trim())
    .filter((line) => line.length > 0 && /\.png$/iu.test(line))
  return { dir, files, stderr: err }
}
