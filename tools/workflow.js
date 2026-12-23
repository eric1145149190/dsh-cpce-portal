/**
 * Exam-paper → answer-PDF workflow tool.
 *
 * The workflow itself (its SOP, the answer builder, the merge step and the
 * PDF index reader) ships inside this bundle under `workflows/exam-answers/`.
 * Keeping it here means the working directory holds only what the workflow
 * produced — downloaded papers, build intermediates and the finished PDFs —
 * instead of a kit directory plus a block of workspace instructions.
 *
 * The tool returns the SOP text and the absolute paths of the scripts, so a
 * session can follow the workflow without the paths being written down in the
 * workspace.
 * @module cpce-library/tools/workflow
 */

import { readFile, access } from 'node:fs/promises'
import { fileURLToPath } from 'node:url'
import path from 'node:path'

import { defineTool, textOutput } from '../lib/toolkit.js'

const KIT_DIR = path.resolve(fileURLToPath(new URL('../workflows/exam-answers/', import.meta.url)))

/** Files the workflow needs, in the order the SOP introduces them. */
const ASSETS = [
  'SOP.md',
  'pdf_index.py',
  'exam_answers.py',
  'exam_merge.py',
  'docx_style_cpce.py',
  'answers.example.json',
]

const SECTION_RE = /^##\s+([0-9]+[A-Z]?)\.?\s+(.+)$/u

/**
 * Pull one numbered section out of the SOP.
 *
 * @param sop - the whole document.
 * @param key - a section number such as `1B` or `3`.
 * @returns the section text, or undefined when no heading matches.
 */
function extractSection(sop, key) {
  const lines = sop.split(/\r?\n/u)
  const wanted = String(key).trim().toUpperCase()
  let start = -1
  for (let i = 0; i < lines.length; i += 1) {
    const match = SECTION_RE.exec(lines[i])
    if (match && match[1].toUpperCase() === wanted) {
      start = i
      continue
    }
    if (start >= 0 && /^##\s+/u.test(lines[i])) return lines.slice(start, i).join('\n').trim()
  }
  return start >= 0 ? lines.slice(start).join('\n').trim() : undefined
}

/**
 * List the SOP headings, so an unknown section key answers with the choices.
 *
 * @param sop - the whole document.
 * @returns one `key  title` line per section.
 */
function listSections(sop) {
  return sop
    .split(/\r?\n/u)
    .map((line) => SECTION_RE.exec(line))
    .filter(Boolean)
    .map((match) => `${match[1].padEnd(4)}${match[2]}`)
}

/**
 * Format the header that precedes the SOP text.
 *
 * @param python - the interpreter the SOP's commands should use.
 * @returns the header block.
 */
function header(python) {
  return [
    `KIT     ${KIT_DIR}`,
    `RUN     ${python} "${path.join(KIT_DIR, 'pdf_index.py')}" <pdf>`,
    `CACHE   <cwd>/build/.pdfcache/（按 SHA 分目录，可随时整目录删掉）`,
    '',
  ].join('\n')
}

/**
 * Register the exam-workflow tool.
 *
 * @param ctx - context whose `tools` registry receives the definition.
 * @param settings - resolved configuration.
 */
export function registerWorkflowTools(ctx, settings) {
  ctx.tools.register(
    defineTool({
      name: 'library_exam_guide',
      description:
        'Read the exam-paper → answer-PDF workflow that ships with this bundle: the SOP, the script paths, and the command to run them. ' +
        'Call it before building, revising or reviewing an answer PDF for a paper collected under library-materials/exam-papers/.',
      parameters: {
        section: {
          type: 'string',
          description:
            'Return one SOP section instead of the whole document: "1" delivery shape, "1B" where the answer goes, ' +
            '"2" collecting the paper, "3" reading the questions, "4" answer JSON, "4B" lecture citations, ' +
            '"5" build steps, "6" acceptance checks, "7" layout constants, "8" directory.',
        },
      },
      output: textOutput(),
      async execute(args) {
        let sop
        try {
          sop = await readFile(path.join(KIT_DIR, 'SOP.md'), 'utf8')
        } catch (error) {
          return { text: `The workflow's SOP.md is missing from ${KIT_DIR}: ${error.message}` }
        }

        const python = settings.pythonPath || 'python'
        const missing = []
        for (const asset of ASSETS) {
          try {
            await access(path.join(KIT_DIR, asset))
          } catch {
            missing.push(asset)
          }
        }

        const key = typeof args.section === 'string' ? args.section.trim() : ''
        if (key === '') {
          return {
            text: [
              header(python),
              missing.length > 0 ? `MISSING ${missing.join(', ')}\n` : '',
              sop.trim(),
              '',
              `SECTIONS ${listSections(sop).map((line) => line.split(/\s+/u)[0]).join(' ')}`,
              '（只要一节：再调一次带 section="3" 这种参数，省上下文。）',
            ]
              .filter((part, index) => part !== '' || index === 0)
              .join('\n'),
          }
        }

        const section = extractSection(sop, key)
        if (section === undefined) {
          return {
            text: `No section "${key}". Available:\n${listSections(sop).join('\n')}`,
          }
        }
        return { text: `${header(python)}${section}` }
      },
    }),
  )
}
