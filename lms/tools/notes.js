/**
 * `lms_notes`: read a Blackboard course — outline, course materials, and the
 * extracted text of its notes/files — so the model can use them as reference
 * for answering or generating content.
 * @module cpce-lms/tools/notes
 */

import { mkdir, writeFile } from 'node:fs/promises'
import { basename, extname, join } from 'node:path'
import { downloadAttachment, listAnnouncements, listAttachments, listCourses, listTerms } from '../lib/bb.js'
import { openSession } from '../lib/auth.js'
import { resolveCredentials } from '../lib/credentials.js'
import { collectOutline, renderAnnouncements, renderOutline, resolveCourse, walkNodes } from '../lib/outline.js'
import { budgetText, extractText, readCache, writeCache } from '../lib/documents.js'
import { courseFolder, materialsRoot, resolveCwd, slugify } from '../lib/materials.js'
import { clamp, htmlToText, mapLimit, requestSignal, toInt } from '../lib/shared.js'
import { defineTool, textOutput } from '../lib/toolkit.js'
import { CREDENTIAL_PARAMS, withGuidance } from './common.js'

const INTERACTIVE_TIMEOUT_MS = 300000
const DOWNLOAD_CONCURRENCY = 3

/** Map a requested file-type filter to a predicate over a file node. */
function typePredicate(types) {
  const wanted = (types ?? []).map((entry) => String(entry).toLowerCase().trim()).filter(Boolean)
  if (wanted.length === 0) return () => true
  return (node) => {
    const mime = (node.file?.mimeType ?? '').toLowerCase()
    const name = (node.file?.fileName ?? '').toLowerCase()
    return wanted.some((type) => {
      if (type === 'pdf') return mime.includes('pdf') || name.endsWith('.pdf')
      if (type === 'word' || type === 'docx') return mime.includes('wordprocessingml') || name.endsWith('.docx')
      if (type === 'excel' || type === 'xlsx') return mime.includes('spreadsheetml') || name.endsWith('.xlsx')
      if (type === 'ppt' || type === 'pptx') return mime.includes('presentationml') || name.endsWith('.pptx')
      if (type === 'image') return mime.startsWith('image/')
      if (type === 'other') return !/(pdf|wordprocessingml|spreadsheetml|presentationml|image)/u.test(mime)
      return mime.includes(type) || name.includes(type)
    })
  }
}

/** Collect file nodes with their ancestor path. */
function collectFiles(nodes, path = [], out = []) {
  for (const node of nodes) {
    const next = [...path, node.title]
    if (node.kind === 'file') out.push({ node, path: next.slice(0, -1).join(' / ') })
    if (node.children.length > 0) collectFiles(node.children, next, out)
  }
  return out
}

/** Collect document/page nodes with inline body text. */
function collectPages(nodes, path = [], out = []) {
  for (const node of nodes) {
    const next = [...path, node.title]
    if (node.kind === 'document' && node.body.length > 0) out.push({ node, path: next.slice(0, -1).join(' / ') })
    if (node.children.length > 0) collectPages(node.children, next, out)
  }
  return out
}

export function registerNotesTool(ctx, settings) {
  ctx.tools.register(
    defineTool({
      name: 'lms_notes',
      description:
        'Read a CPCE Blackboard course: its outline, its course materials (PDF, Word, Excel, PowerPoint) and the extracted text of those notes, optionally filtered and downloaded. Extracted text is the reference source for answering questions or generating content about the subject.',
      parameters: {
        course: {
          type: 'string',
          required: true,
          description:
            'A course code (e.g. `SEHS3313`), part of a course title, or an internal course id (`_29467_1`) from `lms_courses`. The best match is used.',
        },
        mode: {
          type: 'string',
          enum: ['tree', 'list', 'text'],
          description:
            'How much to return. `tree` shows the outline titles only; `list` adds each file name and type; `text` (default) also downloads and extracts the text of the files and page bodies.',
        },
        query: {
          type: 'string',
          description: 'Optional keyword; only content whose title, body or file name matches is included.',
        },
        fileTypes: {
          type: 'array',
          items: { type: 'string' },
          description: 'Optional file kinds to keep: `pdf`, `word`, `excel`, `ppt`, `image`, `other`. Omit to keep everything.',
        },
        download: {
          type: 'boolean',
          description:
            'Save the matched files under `lms-materials/<course>/` and report their paths. Defaults to false.',
        },
        includePages: {
          type: 'boolean',
          description: 'Include the text of Ultra pages/documents embedded in the outline. Defaults to true.',
        },
        maxFiles: {
          type: 'integer',
          description: 'Maximum number of files to extract or download in this call. Defaults to 12.',
        },
        ...CREDENTIAL_PARAMS,
      },
      output: textOutput(),
      timeoutMs: settings.timeoutMs + INTERACTIVE_TIMEOUT_MS,
      async execute(args, exec) {
        const signal = requestSignal(exec, settings.timeoutMs + 300000)
        const credentials = await resolveCredentials(ctx, settings, exec, {
          username: args.username,
          password: args.password,
        })
        const mode = String(args.mode ?? 'text')
        const download = args.download === true
        const includePages = args.includePages !== false
        const maxFiles = clamp(toInt(args.maxFiles, 12), 1, 50)
        const matches = typePredicate(args.fileTypes)
        const needle = String(args.query ?? '').trim().toLowerCase()
        const cwd = await resolveCwd(ctx, exec)

        const { session } = await openSession(settings, credentials, signal)
        const [courses, terms] = await Promise.all([
          listCourses(session, settings, signal, 100),
          listTerms(session, settings, signal),
        ])
        const picked = resolveCourse(courses, terms, args.course)
        if (picked === undefined) {
          const sample = courses.slice(0, 10).map((membership) => membership.course?.courseId ?? '').join(', ')
          throw new Error(`No enrolled course matches "${args.course}". Use lms_courses to list them; for example: ${sample}`)
        }
        const course = picked.course
        const courseId = picked.internalId
        const courseKey = picked.code
        const outline = await collectOutline(session, settings, courseId, signal)

        const header = [
          `# ${course.name}`,
          `Course: ${courseKey} · internal id ${courseId}`,
          `Term: ${terms.get(course.termId)?.name ?? ''}`,
          '',
        ].join('\n')

        if (mode === 'tree') {
          const tree = renderOutline(outline.nodes, { showFiles: false })
          const text = `${header}\n## Outline\n\n${tree}\n\n${outline.count} content item(s). Use mode: "list" for file names or "text" for extracted content.`
          return { text: withGuidance(text, credentials, settings) }
        }

        // File candidates, filtered.
        const allFiles = collectFiles(outline.nodes)
        const files = allFiles.filter((entry) => {
          if (!matches(entry.node)) return false
          if (needle.length > 0) {
            const hay = `${entry.node.title} ${entry.node.file?.fileName ?? ''} ${entry.node.description}`.toLowerCase()
            if (!hay.includes(needle)) return false
          }
          return true
        })
        const limited = files.slice(0, maxFiles)

        if (mode === 'list') {
          const tree = renderOutline(outline.nodes, { showFiles: true })
          const listLines = limited.map((entry) => {
            const file = entry.node.file ?? {}
            return `- ${file.fileName ?? entry.node.title} — ${file.mimeType ?? 'unknown'}${entry.path.length > 0 ? `  (${entry.path})` : ''}`
          })
          const text = [
            header,
            '## Outline',
            tree,
            '',
            `## Files (${limited.length} of ${files.length} matching)`,
            listLines.join('\n') || '(no files match the filters)',
            '',
            'Use mode: "text" to extract the note text, or download: true to save the files.',
          ].join('\n')
          return { text: withGuidance(text, credentials, settings) }
        }

        // Text mode: announcements + extracted files + page bodies.
        const sections = [header]
        const announcements = await listAnnouncements(session, settings, courseId, signal, 5)
        const annText = renderAnnouncements(announcements, settings.timeZone)
        if (annText.length > 0) sections.push('## Announcements', annText)

        sections.push(`## Course notes (${limited.length} file(s), mode text)`)

        const root = materialsRoot(cwd, settings.materialsDir)
        const folder = courseFolder(cwd, settings.materialsDir, courseKey)

        const extracted = await mapLimit(limited, DOWNLOAD_CONCURRENCY, async (entry) => {
          const node = entry.node
          const label = node.file?.fileName ?? node.title
          try {
            const attachments = await listAttachments(session, settings, courseId, node.id, signal)
            if (attachments.length === 0) {
              return { label, kind: node.file?.mimeType ?? 'file', path: entry.path, problem: 'no downloadable attachment' }
            }
            const attachment = attachments[0]
            const cached = await readCache(root, courseKey, attachment.id)
            let result
            if (cached !== undefined && cached.text !== undefined && cached.text !== '') {
              result = budgetText({ kind: cached.kind, text: cached.text, empty: false }, settings.extractChars)
            } else {
              const fetched = await downloadAttachment(session, settings, courseId, node.id, attachment.id, signal)
              const extractedText = extractText(fetched.bytes, fetched.mimeType, fetched.fileName)
              result = budgetText(extractedText, settings.extractChars)
              if (download) {
                await mkdir(folder, { recursive: true })
                const ext = extname(fetched.fileName) || extname(label)
                const name = `${slugify(basename(fetched.fileName, ext))}${ext}`
                await writeFile(join(folder, name), fetched.bytes)
              }
              await writeCache(root, courseKey, attachment.id, {
                kind: extractedText.kind,
                text: extractedText.text,
                fileName: fetched.fileName,
                mimeType: fetched.mimeType,
                size: fetched.bytes.length,
              })
            }
            return { label, kind: node.file?.mimeType ?? 'file', path: entry.path, result, download }
          } catch (error) {
            return { label, kind: node.file?.mimeType ?? 'file', path: entry.path, problem: error.message }
          }
        })

        let saved = 0
        for (const entry of extracted) {
          const where = entry.path.length > 0 ? ` — ${entry.path}` : ''
          if (entry.problem !== undefined) {
            sections.push(`### ${entry.label}\n_${entry.problem}_${where}\n`)
            continue
          }
          const head = entry.result.label
          sections.push(`### ${entry.label}${where}\n_${head}_\n`)
          if (entry.result.text.length > 0) sections.push(entry.result.text)
          if (entry.download) saved += 1
          sections.push('')
        }

        const pages = includePages ? collectPages(outline.nodes).filter((entry) => {
          if (needle.length === 0) return true
          return `${entry.node.title} ${entry.node.body}`.toLowerCase().includes(needle)
        }) : []
        if (pages.length > 0) {
          sections.push(`## Pages (${pages.length})`)
          for (const entry of pages) {
            const body = htmlToText(entry.node.body)
            const text = body.length > settings.extractChars ? `${body.slice(0, settings.extractChars)}\n… [truncated]` : body
            sections.push(`### ${entry.node.title}${entry.path.length > 0 ? ` — ${entry.path}` : ''}\n${text}\n`)
          }
        }

        if (download) {
          sections.push(saved > 0 ? `Downloaded ${saved} file(s) to ${folder}.` : 'No files were downloaded (nothing matched).')
        } else {
          sections.push('Set download: true to save the files into the workspace.')
        }
        sections.push('These notes are for your own study and reference only; do not redistribute course material.')

        return { text: withGuidance(sections.join('\n\n').trimEnd(), credentials, settings) }
      },
    }),
  )
}
