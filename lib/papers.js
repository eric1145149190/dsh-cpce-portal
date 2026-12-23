/**
 * The collected-papers tree and its manifest: one folder per platform under
 * `library-materials/papers/`, with `manifest.json` beside them.
 * @module cpce-library/papers
 */

import { mkdir, readFile, writeFile } from 'node:fs/promises'
import { isAbsolute, join } from 'node:path'

/** Downloaded articles, one folder per platform. */
export const PAPER_SUBDIR = 'papers'

/** `<cwd>/<dir>/papers` */
export function papersRoot(cwd, dir) {
  return join(cwd, dir, PAPER_SUBDIR)
}

/**
 * Absolute path of one manifest row's file.
 *
 * Manifests written by older versions already carry `<dir>/papers/...`, newer
 * ones carry just `<platform>/<file>.pdf`; both resolve against the working
 * directory.
 *
 * @param cwd - session working directory.
 * @param dir - materials directory name.
 * @param row - a manifest entry.
 * @returns the absolute path.
 */
export function paperPath(cwd, dir, row) {
  const file = String(row?.file ?? '').replaceAll('\\', '/').trim()
  if (file.length === 0) return join(papersRoot(cwd, dir), 'missing.pdf')
  if (isAbsolute(file)) return file
  if (file.startsWith(`${dir}/`)) return join(cwd, file)
  if (file.startsWith(`${PAPER_SUBDIR}/`)) return join(cwd, dir, file)
  return join(papersRoot(cwd, dir), file)
}

/** Approximate page count from the PDF body (good enough for a manifest). */
export function countPages(buffer) {
  const text = buffer.toString('latin1')
  const matches = text.match(/\/Type\s*\/Page[^s]/gu)
  return matches === null ? undefined : matches.length
}

/** Read the manifest, treating a missing or unreadable file as empty. */
export async function readManifest(root) {
  try {
    const parsed = JSON.parse(await readFile(join(root, 'manifest.json'), 'utf8'))
    return Array.isArray(parsed) ? parsed : []
  } catch {
    return []
  }
}

/** Replace the manifest with the given rows. */
export async function writeManifest(root, rows) {
  await mkdir(root, { recursive: true })
  await writeFile(join(root, 'manifest.json'), `${JSON.stringify(rows, null, 2)}\n`)
  return rows.length
}

/** Insert or replace one entry, keeping the file sorted by platform then DOI. */
export async function upsertManifest(root, entry) {
  const rows = await readManifest(root)
  const index = rows.findIndex((row) => row.doi === entry.doi)
  if (index >= 0) rows[index] = entry
  else rows.push(entry)
  rows.sort((a, b) => a.database.localeCompare(b.database) || a.doi.localeCompare(b.doi))
  await mkdir(root, { recursive: true })
  await writeFile(join(root, 'manifest.json'), `${JSON.stringify(rows, null, 2)}\n`)
  return rows.length
}
