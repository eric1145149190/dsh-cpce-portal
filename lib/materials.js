/**
 * The collected-materials tree: exam papers per subject, downloaded articles per
 * platform, reference lists per writing topic.
 * @module cpce-library/materials
 */

import { mkdir, readdir, readFile, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { identitiesOf, mergeByIdentity } from './identity.js'
import { accessLine, renderEntry } from './citation.js'
import { PAPER_SUBDIR, readManifest } from './papers.js'
import {
  materialsRoot,
  resolveCwd,
  slugify as sharedSlugify,
} from '../vendor/cpce-core/paths.js'

export { materialsRoot, resolveCwd }

/** Exam papers, one folder per subject code. */
export const EXAM_SUBDIR = 'exam-papers'
/** Reference lists, one folder per writing topic. */
export const REFERENCE_SUBDIR = 'references'

/** A folder-safe name that keeps the user's own wording, including Chinese. */
export function slugify(text) {
  return sharedSlugify(text, 60)
}

/** `<cwd>/<dir>/exam-papers/<SUBJECT_CODE>` */
export function examFolder(cwd, dir, subjectKey) {
  return join(materialsRoot(cwd, dir), EXAM_SUBDIR, subjectKey)
}

/** `<cwd>/<dir>/references/<topic>` */
export function referenceFolder(cwd, dir, topic) {
  return join(materialsRoot(cwd, dir), REFERENCE_SUBDIR, slugify(topic))
}

/** Parse a JSON file, treating a missing or unreadable file as empty. */
export async function readJsonFile(path) {
  try {
    return JSON.parse(await readFile(path, 'utf8'))
  } catch {
    return undefined
  }
}

/** Stable identity for one bibliography entry. */
export function citationIdentity(cite) {
  return identitiesOf(cite)[0] ?? ''
}

/** File name for one style's reference list. */
export function referenceFileName(style) {
  if (style === 'bibtex') return 'references.bib'
  if (style === 'ris') return 'references.ris'
  return `references-${style}.md`
}

/** Reference list body for a markdown style. */
export function renderMarkdownList(topic, cites, style) {
  const lines = [
    `# ${topic}`,
    '',
    `_${cites.length} reference${cites.length === 1 ? '' : 's'}, formatted in ${style.toUpperCase()} from CPCE Library catalogue records._`,
    '',
  ]
  cites.forEach((cite, index) => lines.push(`${index + 1}. ${renderEntry(cite, style, index + 1)}`))
  return lines.join('\n')
}

/** Availability table, kept apart so the reference list stays copy-ready. */
export function renderAccessList(cites) {
  const lines = ['# Library access', '', '| # | Record | Access |', '| --- | --- | --- |']
  cites.forEach((cite, index) => {
    const title = cite.title.replace(/\|/gu, '\\|').slice(0, 80)
    lines.push(`| ${index + 1} | ${title} | ${accessLine(cite).replace(/\|/gu, '\\|')} |`)
  })
  lines.push('', 'Catalogue links:')
  cites.forEach((cite, index) => {
    if (cite.docId.length > 0) {
      lines.push(
        `${index + 1}. https://cpce-polyu.primo.exlibrisgroup.com/discovery/fulldisplay?docid=${cite.docId}`,
      )
    }
  })
  return lines.join('\n')
}

/** Merge incoming citations into the stored list, de-duplicated by identity. */
export function mergeCitations(stored, incoming) {
  return mergeByIdentity(stored, incoming)
}

/**
 * Write a topic's bibliography, refreshing every style the folder already has so
 * adding an entry never leaves an older list behind.
 *
 * @returns the file names written for reference lists.
 */
export async function writeReferenceBundle(folder, topic, style, merged) {
  await mkdir(folder, { recursive: true })
  await writeFile(join(folder, 'index.json'), `${JSON.stringify(merged, null, 2)}\n`)

  const styles = new Set([style])
  for (const name of await readdir(folder)) {
    if (name === 'references.bib') styles.add('bibtex')
    else if (name === 'references.ris') styles.add('ris')
    else {
      const match = /^references-(apa|ieee|chicago)\.md$/u.exec(name)
      if (match !== null) styles.add(match[1])
    }
  }

  const written = []
  for (const targetStyle of styles) {
    const name = referenceFileName(targetStyle)
    const body =
      targetStyle === 'bibtex' || targetStyle === 'ris'
        ? merged.map((cite, index) => renderEntry(cite, targetStyle, index + 1)).join('\n\n')
        : renderMarkdownList(topic, merged, targetStyle)
    await writeFile(join(folder, name), `${body}\n`)
    written.push(name)
  }
  await writeFile(join(folder, 'access.md'), `${renderAccessList(merged)}\n`)
  return written
}

/**
 * Describe the collected tree.
 *
 * @param root - the materials root.
 * @returns display lines, or a single explanation when nothing is there yet.
 */
export async function describeMaterials(root) {
  const sections = [
    { dir: EXAM_SUBDIR, pattern: /\.pdf$/iu },
    { dir: PAPER_SUBDIR, pattern: /\.pdf$/iu },
    { dir: REFERENCE_SUBDIR, pattern: /\.(md|bib|ris)$/iu },
  ]
  const lines = [root]
  let total = 0
  for (const section of sections) {
    let entries = []
    try {
      entries = await readdir(join(root, section.dir), { withFileTypes: true })
    } catch {
      entries = []
    }
    const folders = entries
      .filter((entry) => entry.isDirectory())
      .map((entry) => entry.name)
      .sort()
    if (folders.length === 0) {
      lines.push(`  ${section.dir}/ (empty)`)
      continue
    }
    lines.push(`  ${section.dir}/`)
    for (const folder of folders) {
      let files = []
      try {
        files = await readdir(join(root, section.dir, folder))
      } catch {
        files = []
      }
      const matching = files.filter((name) => section.pattern.test(name))
      total += matching.length
      lines.push(`    ${folder}/  ${matching.length} file${matching.length === 1 ? '' : 's'}`)
    }
  }
  const manifest = await readManifest(join(root, PAPER_SUBDIR))
  if (manifest.length > 0) {
    lines.push(`  ${PAPER_SUBDIR}/manifest.json — ${manifest.length} paper${manifest.length === 1 ? '' : 's'} recorded`)
  }
  return { lines, total: total + manifest.length }
}
