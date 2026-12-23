/**
 * Dependency-free PDF text extraction, enough for the lecture notes and
 * teaching plans Blackboard distributes. It resolves the page tree, inflates
 * content streams, and decodes `Tj`/`TJ`/`'`/`"` operators through each font's
 * `ToUnicode` CMap or its single-byte encoding.
 *
 * Limitations: encrypted PDFs and image-only scans yield no text, and CID-keyed
 * fonts without a `ToUnicode` CMap are reported as undecodable rather than
 * guessed.
 * @module cpce-lms/pdf
 */

import { inflateSync } from 'node:zlib'

/** Windows-1252 code points 0x80–0xFF (the WinAnsiEncoding high range). */
const WINANSI_HIGH = [
  0x20ac, 0x0081, 0x201a, 0x0192, 0x201e, 0x2026, 0x2020, 0x2021,
  0x02c6, 0x2030, 0x0160, 0x2039, 0x0152, 0x008d, 0x017d, 0x008f,
  0x0090, 0x2018, 0x2019, 0x201c, 0x201d, 0x2022, 0x2013, 0x2014,
  0x02dc, 0x2122, 0x0161, 0x203a, 0x0153, 0x009d, 0x017e, 0x0178,
  0x00a0, 0x00a1, 0x00a2, 0x00a3, 0x00a4, 0x00a5, 0x00a6, 0x00a7,
  0x00a8, 0x00a9, 0x00aa, 0x00ab, 0x00ac, 0x00ad, 0x00ae, 0x00af,
  0x00b0, 0x00b1, 0x00b2, 0x00b3, 0x00b4, 0x00b5, 0x00b6, 0x00b7,
  0x00b8, 0x00b9, 0x00ba, 0x00bb, 0x00bc, 0x00bd, 0x00be, 0x00bf,
  0x00c0, 0x00c1, 0x00c2, 0x00c3, 0x00c4, 0x00c5, 0x00c6, 0x00c7,
  0x00c8, 0x00c9, 0x00ca, 0x00cb, 0x00cc, 0x00cd, 0x00ce, 0x00cf,
  0x00d0, 0x00d1, 0x00d2, 0x00d3, 0x00d4, 0x00d5, 0x00d6, 0x00d7,
  0x00d8, 0x00d9, 0x00da, 0x00db, 0x00dc, 0x00dd, 0x00de, 0x00df,
  0x00e0, 0x00e1, 0x00e2, 0x00e3, 0x00e4, 0x00e5, 0x00e6, 0x00e7,
  0x00e8, 0x00e9, 0x00ea, 0x00eb, 0x00ec, 0x00ed, 0x00ee, 0x00ef,
  0x00f0, 0x00f1, 0x00f2, 0x00f3, 0x00f4, 0x00f5, 0x00f6, 0x00f7,
  0x00f8, 0x00f9, 0x00fa, 0x00fb, 0x00fc, 0x00fd, 0x00fe, 0x00ff,
]

/** Decode a single-byte code with a WinAnsi-style encoding. */
function winAnsi(code) {
  if (code < 0x80) return code
  return WINANSI_HIGH[code - 0x80] ?? 0xfffd
}

/** Split on whitespace outside brackets, so dict arrays read cleanly. */
function splitRefs(text) {
  return String(text)
    .replace(/[[\]]/gu, ' ')
    .split(/\s+/u)
    .filter(Boolean)
}

/** Resolve `12 0 R` into the object number, or undefined. */
function refNumber(token) {
  const match = /^(\d+)\s+\d+\s+R$/u.exec(String(token).trim())
  return match === null ? undefined : Number.parseInt(match[1], 10)
}

/** Extract `<hex>` code and `<hex>` destination from a CMap line. */
function hexToken(text) {
  const match = /<([0-9a-f]*)>/iu.exec(String(text))
  return match === null ? undefined : match[1]
}

/**
 * A parsed PDF: a map of object number to its dictionary text, with the page
 * tree resolved and content streams inflatable.
 */
class PdfDocument {
  constructor(bytes) {
    this.bytes = Buffer.isBuffer(bytes) ? bytes : Buffer.from(bytes)
    this.text = this.bytes.toString('latin1')
    this.objs = new Map()
    this.pages = []
    this.index()
  }

  /** Scan numbered objects and expand object streams into the same map. */
  index() {
    const pattern = /(\d+)\s+(\d+)\s+obj\b/gu
    let match
    while ((match = pattern.exec(this.text)) !== null) {
      const number = Number.parseInt(match[1], 10)
      const bodyStart = pattern.lastIndex
      const end = this.text.indexOf('endobj', bodyStart)
      if (end < 0) continue
      this.objs.set(number, { body: this.text.slice(bodyStart, end), absStart: bodyStart })
      pattern.lastIndex = end + 6
    }
    this.expandObjectStreams()
    this.resolveRoot()
  }

  /** Inline objects held in `/Type /ObjStm` streams into the object map. */
  expandObjectStreams() {
    for (const entry of this.objs.values()) {
      if (!/\/Type\s*\/ObjStm/u.test(entry.body)) continue
      const stream = this.streamOfBody(entry)
      if (stream === undefined) continue
      const countMatch = /\/N\s+(\d+)/u.exec(entry.body)
      const firstMatch = /\/First\s+(\d+)/u.exec(entry.body)
      if (countMatch === null || firstMatch === null) continue
      const count = Number.parseInt(countMatch[1], 10)
      const first = Number.parseInt(firstMatch[1], 10)
      const numbers = stream.toString('latin1', 0, first).trim().split(/\s+/u).map(Number)
      for (let index = 0; index < count; index += 1) {
        const objNumber = numbers[index * 2]
        const offset = numbers[index * 2 + 1]
        if (!Number.isFinite(objNumber) || !Number.isFinite(offset)) continue
        const next = index + 1 < count ? numbers[(index + 1) * 2 + 1] : stream.length
        const slice = stream.subarray(first + offset, first + next)
        if (!this.objs.has(objNumber)) {
          this.objs.set(objNumber, { body: slice.toString('latin1'), absStart: -1 })
        }
      }
    }
  }

  /** Find the trailer root and collect the page tree. */
  resolveRoot() {
    let rootNumber
    const trailerRoot = /\/Root\s+(\d+)\s+\d+\s+R/u.exec(this.text)
    if (trailerRoot !== null) rootNumber = Number.parseInt(trailerRoot[1], 10)
    if (rootNumber === undefined) {
      for (const [number, entry] of this.objs) {
        if (/\/Type\s*\/Catalog/u.test(entry.body)) {
          rootNumber = number
          break
        }
      }
    }
    if (rootNumber === undefined) return
    this.rootNumber = rootNumber
    const root = this.objs.get(rootNumber)
    if (root === undefined) return
    const pagesMatch = /\/Pages\s+(\d+)\s+\d+\s+R/u.exec(root.body)
    if (pagesMatch !== null) this.collectPages(Number.parseInt(pagesMatch[1], 10))
  }

  /** Walk the page tree depth-first. */
  collectPages(nodeNumber) {
    const node = this.objs.get(nodeNumber)
    if (node === undefined) return
    if (/\/Type\s*\/Page\b/u.test(node.body)) {
      this.pages.push(nodeNumber)
      return
    }
    const kids = /\/Kids\s*\[([^\]]*)\]/u.exec(node.body)
    if (kids === null) return
    for (const ref of kids[1].matchAll(/(\d+)\s+\d+\s+R/gu)) {
      this.collectPages(Number.parseInt(ref[1], 10))
    }
  }

  /** Decode a stream stored inside an object body (FlateDecode aware). */
  streamOfBody(entry) {
    if (entry.absStart < 0) return undefined // object from an ObjStm has no inline bytes here
    const body = entry.body
    const streamMatch = /\bstream\r?\n/u.exec(body)
    if (streamMatch === null) return undefined
    const lengthMatch = /\/Length\s+(\d+)/u.exec(body)
    const dataStart = streamMatch.index + streamMatch[0].length
    let dataEnd
    if (lengthMatch !== null) dataEnd = dataStart + Number.parseInt(lengthMatch[1], 10)
    else dataEnd = body.indexOf('endstream', dataStart)
    if (dataEnd < 0) return undefined
    // A body is a substring of the latin1 text, whose indexes equal byte offsets.
    const raw = this.bytes.subarray(entry.absStart + dataStart, entry.absStart + dataEnd)
    const filter = /\/Filter\s*\/FlateDecode/u.test(body) || /\/Filter\s*\[\s*\/FlateDecode/u.test(body)
    if (!filter) return raw
    try {
      return inflateSync(raw)
    } catch {
      return undefined
    }
  }

  /** Stream bytes of an object by number, following an indirect `/Length`. */
  streamOf(number) {
    const entry = this.objs.get(number)
    if (entry === undefined) return undefined
    return this.streamOfBody(entry)
  }

  /** Resolve `/Key 12 0 R` to the referenced object's body, else undefined. */
  refOf(body, key) {
    const match = new RegExp(`/${key}\\s+(\\d+)\\s+\\d+\\s+R`, 'u').exec(body)
    if (match === null) return undefined
    return this.objs.get(Number.parseInt(match[1], 10))?.body
  }

  /** Resolve `/Key <inline dict>` (a `<< … >>` scope) to its text. */
  inlineOf(body, key) {
    const match = new RegExp(`/${key}\\s*<<([\\s\\S]*?)>>`, 'u').exec(body)
    return match === null ? undefined : match[1]
  }

  /** Walk `/Parent` chains collecting an inherited `/Resources` body. */
  resourcesOf(pageNumber) {
    let body = this.objs.get(pageNumber)?.body
    const seen = new Set()
    while (body !== undefined && !seen.has(pageNumber)) {
      seen.add(pageNumber)
      const direct = this.refOf(body, 'Resources')
      if (direct !== undefined) return direct
      const inline = this.inlineOf(body, 'Resources')
      if (inline !== undefined) return `<<${inline}>>`
      const parent = /\/Parent\s+(\d+)\s+\d+\s+R/u.exec(body)
      if (parent === null) break
      pageNumber = Number.parseInt(parent[1], 10)
      body = this.objs.get(pageNumber)?.body
    }
    return undefined
  }

  /** Parse a `/Font << … >>` dictionary into name → object number. */
  fontsOf(pageNumber) {
    const resources = this.resourcesOf(pageNumber)
    if (resources === undefined) return new Map()
    const fontScope = this.inlineOf(resources, 'Font')
    const target = fontScope ?? resources
    const map = new Map()
    const pattern = /\/([A-Za-z0-9_.+-]+)\s+(\d+)\s+\d+\s+R/gu
    let match
    while ((match = pattern.exec(target)) !== null) {
      map.set(match[1], Number.parseInt(match[2], 10))
    }
    return map
  }

  /** The content stream bytes of one page, concatenated. */
  contentOf(pageNumber) {
    const body = this.objs.get(pageNumber)?.body
    if (body === undefined) return []
    const chunks = []
    const direct = /\/Contents\s+(\d+)\s+\d+\s+R/u.exec(body)
    if (direct !== null) {
      const stream = this.streamOf(Number.parseInt(direct[1], 10))
      if (stream !== undefined) chunks.push(stream)
      return chunks
    }
    const array = /\/Contents\s*\[([^\]]*)\]/u.exec(body)
    if (array !== null) {
      for (const ref of array[1].matchAll(/(\d+)\s+\d+\s+R/gu)) {
        const stream = this.streamOf(Number.parseInt(ref[1], 10))
        if (stream !== undefined) chunks.push(stream)
      }
    }
    return chunks
  }

  /** The `ToUnicode` mapping (code → string) for a font, when present. */
  toUnicodeOf(fontNumber) {
    const font = this.objs.get(fontNumber)
    if (font === undefined) return undefined
    const refBody = this.refOf(font.body, 'ToUnicode')
    if (refBody === undefined) return undefined
    const number = /\/ToUnicode\s+(\d+)\s+\d+\s+R/u.exec(font.body)?.[1]
    if (number === undefined) return undefined
    const stream = this.streamOf(Number.parseInt(number, 10))
    if (stream === undefined) return undefined
    return parseCmap(stream.toString('latin1'))
  }

  /** Whether a font is a 2-byte CID font (no useful single-byte encoding). */
  isCidFont(fontNumber) {
    const font = this.objs.get(fontNumber)
    if (font === undefined) return false
    return /\/Subtype\s*\/Type0/u.test(font.body)
  }
}

/**
 * Parse a `ToUnicode` CMap into a code → text map.
 *
 * @param cmap - the CMap stream text.
 * @returns a Map from integer code to a decoded string, or undefined.
 */
function parseCmap(cmap) {
  const map = new Map()
  const add = (code, text) => map.set(code, text)

  const bfchar = /begincodespacerange[\s\S]*?endcodespacerange[\s\S]*?beginbfchar([\s\S]*?)endbfchar/u.exec(cmap)
  if (bfchar !== null) {
    const lines = bfchar[1].trim().split(/\r?\n/u)
    for (const line of lines) {
      const tokens = line.match(/<([0-9a-fA-F]+)>\s*<([0-9a-fA-F]+)>/u)
      if (tokens === null) continue
      const code = Number.parseInt(tokens[1], 16)
      add(code, decodeUtf16Hex(tokens[2]))
    }
  }

  const bfrange = /beginbfrange([\s\S]*?)endbfrange/u.exec(cmap)
  if (bfrange !== null) {
    const lines = bfrange[1].trim().split(/\r?\n/u)
    for (const line of lines) {
      const m = line.match(/<([0-9a-fA-F]+)>\s*<([0-9a-fA-F]+)>\s*(<[^>]*>|\[[\s\S]*?\])/u)
      if (m === null) continue
      const lo = Number.parseInt(m[1], 16)
      const hi = Number.parseInt(m[2], 16)
      const dst = m[3]
      const array = dst.startsWith('[')
        ? [...dst.matchAll(/<([0-9a-fA-F]+)>/gu)].map((x) => decodeUtf16Hex(x[1]))
        : null
      for (let code = lo; code <= hi; code += 1) {
        if (array !== null) {
          const value = array[code - lo]
          if (value !== undefined) add(code, value)
        } else {
          const single = hexToken(dst)
          if (single !== undefined) {
            const base = Number.parseInt(single, 16)
            add(code, String.fromCharCode(base + (code - lo)))
          }
        }
      }
    }
  }

  return map.size > 0 ? map : undefined
}

/** Decode a UTF-16BE hex string (e.g. `00410042` → `AB`). */
function decodeUtf16Hex(hex) {
  if (hex.length === 0) return ''
  if (hex.length <= 4) {
    const code = Number.parseInt(hex, 16)
    return code === 0 ? '' : String.fromCodePoint(code)
  }
  let out = ''
  for (let index = 0; index + 4 <= hex.length; index += 4) {
    const code = Number.parseInt(hex.slice(index, index + 4), 16)
    if (code !== 0) out += String.fromCodePoint(code)
  }
  return out
}

/** Tokenize a content stream into numbers, names, strings, arrays and ops. */
function tokenize(stream) {
  const source = stream.toString('latin1')
  const tokens = []
  let index = 0
  const isSpace = (ch) => /\s/u.test(ch)
  while (index < source.length) {
    const ch = source[index]
    if (isSpace(ch)) {
      index += 1
      continue
    }
    if (ch === '%') {
      while (index < source.length && source[index] !== '\n' && source[index] !== '\r') index += 1
      continue
    }
    if (ch === '<' && source[index + 1] === '<') {
      tokens.push({ type: 'dict-open' })
      index += 2
      continue
    }
    if (ch === '>' && source[index + 1] === '>') {
      tokens.push({ type: 'dict-close' })
      index += 2
      continue
    }
    if (ch === '<') {
      let end = index + 1
      while (end < source.length && source[end] !== '>') end += 1
      tokens.push({ type: 'hex', value: source.slice(index + 1, end) })
      index = end + 1
      continue
    }
    if (ch === '[') {
      const parsed = parseArray(source, index)
      tokens.push({ type: 'array', value: parsed.value })
      index = parsed.end
      continue
    }
    if (ch === '(') {
      const parsed = parseString(source, index)
      tokens.push({ type: 'string', value: parsed.value })
      index = parsed.end
      continue
    }
    if (ch === '/') {
      let end = index + 1
      while (end < source.length && !/[\s<>[\](){}%/]/u.test(source[end])) end += 1
      tokens.push({ type: 'name', value: source.slice(index + 1, end) })
      index = end
      continue
    }
    if (/[-+0-9.]/u.test(ch)) {
      let end = index
      while (end < source.length && /[-+0-9.]/u.test(source[end])) end += 1
      tokens.push({ type: 'number', value: Number.parseFloat(source.slice(index, end)) })
      index = end
      continue
    }
    let end = index
    while (end < source.length && !/[\s<>[\](){}%/]/u.test(source[end]) && !/[-+0-9.]/u.test(source[end])) end += 1
    if (end > index) {
      tokens.push({ type: 'op', value: source.slice(index, end) })
      index = end
      continue
    }
    index += 1
  }
  return tokens
}

/** Parse `[ … ]`, collecting only strings and numbers (enough for `TJ`). */
function parseArray(source, start) {
  let index = start + 1
  const value = []
  while (index < source.length) {
    const ch = source[index]
    if (/\s/u.test(ch)) {
      index += 1
      continue
    }
    if (ch === ']') return { value, end: index + 1 }
    if (ch === '(') {
      const parsed = parseString(source, index)
      value.push(parsed.value)
      index = parsed.end
      continue
    }
    if (/[-+0-9.]/u.test(ch)) {
      let end = index
      while (end < source.length && /[-+0-9.]/u.test(source[end])) end += 1
      value.push(Number.parseFloat(source.slice(index, end)))
      index = end
      continue
    }
    index += 1
  }
  return { value, end: index }
}

/** Parse a `( … )` literal, honouring escapes and balanced parentheses. */
function parseString(source, start) {
  let index = start + 1
  let out = ''
  let depth = 1
  while (index < source.length) {
    const ch = source[index]
    if (ch === '\\') {
      const next = source[index + 1]
      if (next === 'n') out += '\n'
      else if (next === 'r') out += '\r'
      else if (next === 't') out += '\t'
      else if (next === '(' || next === ')' || next === '\\') out += next
      else if (/[0-7]/u.test(next)) {
        let oct = next
        let count = 1
        while (count < 3 && /[0-7]/u.test(source[index + 1 + count])) {
          oct += source[index + 1 + count]
          count += 1
        }
        out += String.fromCharCode(Number.parseInt(oct, 8))
        index += count
      } else out += ch
      index += 2
      continue
    }
    if (ch === '(') depth += 1
    if (ch === ')') {
      depth -= 1
      if (depth === 0) {
        index += 1
        break
      }
    }
    out += ch
    index += 1
  }
  return { value: out, end: index }
}

/** Font decode info for one font object. */
function fontInfo(doc, fontNumber) {
  return { map: doc.toUnicodeOf(fontNumber), cid: doc.isCidFont(fontNumber) }
}

/** Turn a PDF string literal into Unicode through the active font. */
function decodeWithFont(font, str) {
  if (font === undefined || font === null) {
    let out = ''
    for (let index = 0; index < str.length; index += 1) out += String.fromCharCode(winAnsi(str.charCodeAt(index)))
    return out
  }
  if (font.cid) {
    if (font.map === undefined) return '\ufffd'.repeat(Math.ceil(str.length / 2))
    let out = ''
    for (let index = 0; index < str.length; index += 2) {
      const code = (str.charCodeAt(index) << 8) | (index + 1 < str.length ? str.charCodeAt(index + 1) : 0)
      const mapped = font.map.get(code)
      out += mapped ?? '\ufffd'
    }
    return out
  }
  let out = ''
  for (let index = 0; index < str.length; index += 1) {
    const code = str.charCodeAt(index)
    if (font.map !== undefined) {
      const mapped = font.map.get(code)
      out += mapped ?? (code >= 32 && code < 127 ? String.fromCharCode(code) : '')
    } else {
      out += String.fromCharCode(winAnsi(code))
    }
  }
  return out
}

/** Extract the text of one page. */
function extractPage(doc, pageNumber) {
  const streams = doc.contentOf(pageNumber)
  const fonts = doc.fontsOf(pageNumber)
  const cache = new Map()
  const lookup = (name) => {
    if (!cache.has(name)) {
      const number = fonts.get(name)
      cache.set(name, number === undefined ? undefined : fontInfo(doc, number))
    }
    return cache.get(name)
  }

  const lines = []
  let currentFont
  let tm = [1, 0, 0, 1, 0, 0]
  let lastY = null
  let lastXEnd = 0
  let line = ''

  const flush = () => {
    if (line.trim().length > 0) lines.push(line.trimEnd())
    line = ''
  }
  const show = (str) => {
    if (str.length === 0) return
    const size = currentFont?.size ?? 12
    const x = tm[4]
    const y = tm[5]
    if (lastY === null) lastY = y
    else if (Math.abs(y - lastY) > size * 0.5) {
      flush()
      lastY = y
      lastXEnd = 0
    } else if (line.length > 0 && x - lastXEnd > size * 0.12 && !/\s$/u.test(line)) {
      line += ' '
    }
    line += str
    lastXEnd = x + size * 0.5 * str.length
  }

  for (const stream of streams) {
    const tokens = tokenize(stream)
    for (let index = 0; index < tokens.length; index += 1) {
      const token = tokens[index]
      if (token.type !== 'op') continue
      const op = token.value
      if (op === 'BT') {
        tm = [1, 0, 0, 1, 0, 0]
      } else if (op === 'ET') {
        flush()
        lastY = null
        lastXEnd = 0
      } else if (op === 'Tf') {
        const name = tokens[index - 2]?.type === 'name' ? tokens[index - 2].value : undefined
        const size = tokens[index - 1]?.type === 'number' ? tokens[index - 1].value : 12
        currentFont = { name, size, ...(name === undefined ? { map: undefined, cid: false } : lookup(name)) }
      } else if (op === 'Tm') {
        if (tokens[index - 6]?.type === 'number') {
          tm = [
            tokens[index - 6].value,
            tokens[index - 5].value,
            tokens[index - 4].value,
            tokens[index - 3].value,
            tokens[index - 2].value,
            tokens[index - 1].value,
          ]
        }
      } else if (op === 'Td' || op === 'TD') {
        if (tokens[index - 2]?.type === 'number') {
          tm[4] += tokens[index - 2].value
          tm[5] += tokens[index - 1].value
        }
      } else if (op === 'T*') {
        tm[4] = 0
        tm[5] -= (currentFont?.size ?? 12) * 1.2
      } else if (op === 'Tj' || op === "'" || op === '"') {
        const value = tokens[index - 1]
        if (value?.type === 'string') show(decodeWithFont(currentFont, value.value))
      } else if (op === 'TJ') {
        const value = tokens[index - 1]
        if (value?.type === 'array') {
          for (const item of value.value) {
            if (typeof item === 'string') show(decodeWithFont(currentFont, item))
          }
        }
      }
    }
    flush()
  }
  return lines.join('\n')
}

/** Clean extracted text: drop stray control characters. */
function cleanText(text) {
  return String(text)
    .replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/gu, '')
    .replace(/[ \t]+\n/gu, '\n')
    .replace(/\n{3,}/gu, '\n\n')
    .trim()
}

/**
 * Extract text from a PDF buffer.
 *
 * @param bytes - the PDF bytes.
 * @returns `{ text, pageCount, empty }`.
 */
export function extractPdfText(bytes) {
  const doc = new PdfDocument(bytes)
  const pageTexts = []
  for (const pageNumber of doc.pages) {
    pageTexts.push(extractPage(doc, pageNumber))
  }
  const pages = pageTexts.map((pageText) => cleanText(pageText))
  const text = cleanText(pages.join('\n\n\u2014\u2014 page break \u2014\u2014\n\n'))
  return { text, pages, pageCount: doc.pages.length, empty: text.length === 0 }
}

export { PdfDocument }
