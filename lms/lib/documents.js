/**
 * Text extraction from the file types Blackboard distributes as course notes:
 * PDF (via `pdf.js`), Office Open XML (`docx`/`xlsx`/`pptx` via `zip.js`), and
 * plain text / HTML. A per-course cache keeps repeated reads off the network.
 * @module cpce-lms/documents
 */

import { readFile, writeFile, mkdir } from 'node:fs/promises'
import { join } from 'node:path'
import { extractPdfText } from './pdf.js'
import { readZip } from './zip.js'
import { htmlToText, normalizeKey, truncate } from './shared.js'

/** Decode XML character references. */
function decodeXml(text) {
  return String(text ?? '')
    .replace(/&lt;/gu, '<')
    .replace(/&gt;/gu, '>')
    .replace(/&quot;/gu, '"')
    .replace(/&apos;/gu, "'")
    .replace(/&amp;/gu, '&')
    .replace(/&#x([0-9a-fA-F]+);/gu, (_, hex) => String.fromCodePoint(Number.parseInt(hex, 16)))
    .replace(/&#(\d+);/gu, (_, dec) => String.fromCodePoint(Number(dec)))
}

/** Extract paragraph text from a WordprocessingML document part. */
function docxPart(xml) {
  return decodeXml(
    String(xml ?? '')
      .replace(/<w:br\b[^>]*\/?>/gu, '\n')
      .replace(/<w:tab\b[^>]*\/?>/gu, '\t')
      .replace(/<\/w:p>/gu, '\n')
      .replace(/<\/w:tr>/gu, '\n')
      .replace(/<\/w:tc>/gu, '\t')
      .replace(/<[^>]*>/gu, ''),
  )
    .replace(/[ \t\u00a0]+/gu, ' ')
    .replace(/ *\n */gu, '\n')
    .replace(/\n{3,}/gu, '\n\n')
    .trim()
}

/** Extract text from a `.docx` buffer. */
function extractDocx(bytes) {
  const entries = readZip(bytes)
  const parts = []
  for (const name of ['word/document.xml', 'word/footnotes.xml', 'word/endnotes.xml']) {
    if (entries.has(name)) parts.push(docxPart(entries.get(name).toString('utf8')))
  }
  for (const name of entries.keys()) {
    if (/^word\/(header|footer)\d*\.xml$/u.test(name)) parts.push(docxPart(entries.get(name).toString('utf8')))
  }
  return parts.filter((part) => part.length > 0).join('\n\n')
}

/** Extract all shared strings from a `.xlsx` buffer. */
function xlsxSharedStrings(entries) {
  const raw = entries.get('xl/sharedStrings.xml')
  if (raw === undefined) return []
  const xml = raw.toString('utf8')
  const strings = []
  const itemPattern = /<si\b[^>]*>([\s\S]*?)<\/si>/gu
  let match
  while ((match = itemPattern.exec(xml)) !== null) {
    const runs = [...match[1].matchAll(/<t\b[^>]*>([\s\S]*?)<\/t>/gu)].map((run) => decodeXml(run[1]))
    strings.push(runs.join(''))
  }
  return strings
}

/** Render one worksheet XML as tab-separated rows. */
function xlsxSheet(xml, sharedStrings) {
  const rows = []
  const rowPattern = /<row\b[^>]*>([\s\S]*?)<\/row>/gu
  let rowMatch
  while ((rowMatch = rowPattern.exec(xml)) !== null) {
    const cells = []
    const cellPattern = /<c\b([^>]*?)(?:\/>|>([\s\S]*?)<\/c>)/gu
    let cellMatch
    while ((cellMatch = cellPattern.exec(rowMatch[1])) !== null) {
      const attrs = cellMatch[1]
      const inner = cellMatch[2] ?? ''
      const type = /(?:^|\s)t="([^"]*)"/u.exec(attrs)?.[1]
      if (type === 'inlineStr') {
        const texts = [...inner.matchAll(/<t\b[^>]*>([\s\S]*?)<\/t>/gu)].map((run) => decodeXml(run[1]))
        cells.push(texts.join(''))
      } else if (type === 's') {
        const value = /<v>([^<]*)<\/v>/u.exec(inner)?.[1]
        cells.push(sharedStrings[Number.parseInt(value ?? '', 10)] ?? '')
      } else {
        const value = /<v>([^<]*)<\/v>/u.exec(inner)?.[1]
        cells.push(value === undefined ? '' : decodeXml(value))
      }
    }
    if (cells.some((cell) => cell.length > 0)) rows.push(cells.join('\t'))
  }
  return rows.join('\n')
}

/** Extract text from a `.xlsx` buffer. */
function extractXlsx(bytes) {
  const entries = readZip(bytes)
  const sharedStrings = xlsxSharedStrings(entries)
  const sheets = [...entries.keys()]
    .filter((name) => /^xl\/worksheets\/sheet\d+\.xml$/u.test(name))
    .sort((left, right) => {
      const a = Number.parseInt(/sheet(\d+)\.xml/u.exec(left)?.[1] ?? '0', 10)
      const b = Number.parseInt(/sheet(\d+)\.xml/u.exec(right)?.[1] ?? '0', 10)
      return a - b
    })
  return sheets
    .map((name) => xlsxSheet(entries.get(name).toString('utf8'), sharedStrings))
    .filter((text) => text.length > 0)
    .join('\n\n')
}

/** Extract text from a `.pptx` buffer (slide text, in slide order). */
function extractPptx(bytes) {
  const entries = readZip(bytes)
  const slides = [...entries.keys()]
    .filter((name) => /^ppt\/slides\/slide\d+\.xml$/u.test(name))
    .sort((left, right) => {
      const a = Number.parseInt(/slide(\d+)\.xml/u.exec(left)?.[1] ?? '0', 10)
      const b = Number.parseInt(/slide(\d+)\.xml/u.exec(right)?.[1] ?? '0', 10)
      return a - b
    })
  const parts = []
  for (const name of slides) {
    const xml = entries.get(name).toString('utf8')
    const texts = [...xml.matchAll(/<a:t\b[^>]*>([\s\S]*?)<\/a:t>/gu)]
      .map((match) => decodeXml(match[1]).trim())
      .filter((text) => text.length > 0)
    if (texts.length > 0) parts.push(texts.join('\n'))
  }
  return parts.join('\n\n')
}

/** Decode a text/HTML buffer to plain text. */
function extractText(bytes, mimeType, fileName) {
  const lower = mimeType.toLowerCase()
  if (lower.includes('pdf')) {
    const result = extractPdfText(bytes)
    return { kind: 'pdf', text: result.text, pageCount: result.pageCount, empty: result.empty }
  }
  if (lower.includes('wordprocessingml') || /\.docx$/iu.test(fileName ?? '')) {
    try {
      return { kind: 'docx', text: extractDocx(bytes) }
    } catch {
      return { kind: 'unsupported', text: '' }
    }
  }
  if (lower.includes('spreadsheetml') || /\.xlsx$/iu.test(fileName ?? '')) {
    try {
      return { kind: 'xlsx', text: extractXlsx(bytes) }
    } catch {
      return { kind: 'unsupported', text: '' }
    }
  }
  if (lower.includes('presentationml') || /\.pptx$/iu.test(fileName ?? '')) {
    try {
      return { kind: 'pptx', text: extractPptx(bytes) }
    } catch {
      return { kind: 'unsupported', text: '' }
    }
  }
  if (lower.includes('html') || lower.includes('xml')) {
    return { kind: 'html', text: htmlToText(bytes.toString('utf8')) }
  }
  if (
    lower.includes('text/') ||
    lower.includes('json') ||
    lower.includes('csv') ||
    lower.includes('javascript') ||
    lower.includes('markdown') ||
    /\.(txt|md|csv|json|log)$/iu.test(fileName ?? '')
  ) {
    return { kind: 'text', text: bytes.toString('utf8') }
  }
  if (lower.startsWith('image/')) {
    return { kind: 'image', text: '' }
  }
  return { kind: 'unsupported', text: '' }
}

/** A per-course index of extracted text, keyed by attachment id. */
function indexPath(root, courseKey) {
  return join(root, '.index', `${courseKey}.json`)
}

/** Read a cached extraction, returning undefined on any failure. */
export async function readCache(root, courseKey, attachmentId) {
  try {
    const data = JSON.parse(await readFile(indexPath(root, courseKey), 'utf8'))
    return data[attachmentId]
  } catch {
    return undefined
  }
}

/** Persist one extraction, appending to the course index. */
export async function writeCache(root, courseKey, attachmentId, entry) {
  try {
    const path = indexPath(root, courseKey)
    await mkdir(join(root, '.index'), { recursive: true })
    let data = {}
    try {
      data = JSON.parse(await readFile(path, 'utf8'))
    } catch {
      data = {}
    }
    data[attachmentId] = entry
    await writeFile(path, `${JSON.stringify(data)}\n`)
  } catch {
    // Caching is best-effort; never fail a read over a cache write.
  }
}

/**
 * Extract text with a per-call character budget, so a single tool call never
 * returns an unbounded wall of text.
 *
 * @returns a description plus the (possibly truncated) text.
 */
export function budgetText(result, maxChars) {
  if (result.kind === 'image') return { label: 'image (no text layer)', text: '' }
  if (result.kind === 'unsupported') return { label: 'unsupported format', text: '' }
  const text = result.text.trim()
  if (text.length === 0) {
    const label = result.kind === 'pdf' && result.empty ? 'scanned PDF (no text layer)' : 'no extractable text'
    return { label, text: '' }
  }
  if (text.length <= maxChars) return { label: `${result.kind}, ${text.length} chars`, text }
  return { label: `${result.kind}, ${text.length} chars (truncated)`, text: truncate(text, maxChars) }
}

export { extractText, extractDocx, extractXlsx, extractPptx, normalizeKey }
