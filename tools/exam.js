/**
 * Exam-paper tools: authenticated search and download, plus a sign-in probe.
 * @module cpce-library/tools/exam
 */

import { mkdir, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { asArray, clamp, mapLimit, normalizeKey, toInt } from '../lib/shared.js'
import { requestSignal } from '../lib/http.js'
import {
  fetchExamPage,
  findPaperPdf,
  parsePaperKey,
  parsePaperKeys,
  parseSubjectIndex,
  subjectMatches,
  yearTokens,
} from '../lib/exam.js'
import { openSession, withSession } from '../lib/session.js'
import { resolveCredentials, saveGuidance } from '../lib/credentials.js'
import { EXAM_SUBDIR, examFolder, materialsRoot, resolveCwd } from '../lib/materials.js'
import { defineTool, textOutput } from '../lib/toolkit.js'

/** How many paper pages or PDF bodies may be in flight at once. */
const FETCH_CONCURRENCY = 3

/** Budget for a call that may wait on the user to type an account. */
const INTERACTIVE_TIMEOUT_MS = 300000

/** Cached subject index, so repeat searches skip the half-megabyte listing. */
let indexCache = { key: '', at: 0, subjects: [] }

/**
 * Optional one-shot account for a call whose credentials are not stored.
 * Both must be supplied together; they are never persisted.
 */
const CREDENTIAL_PARAMS = {
  username: {
    type: 'string',
    description:
      'Library username for this call only. Supplied when nothing is stored; never saved. Prompt for it instead of guessing.',
  },
  password: {
    type: 'string',
    description:
      'Library password for this call only. Supplied together with `username`; never saved and never echoed back.',
  },
}

/** Append the save-it-for-next-time guidance when a one-shot account was used. */
function withGuidance(text, credentials, settings) {
  return credentials.source === 'stored' ? text : `${text}\n${saveGuidance(settings)}`
}

/**
 * Read the subject index, from cache when it is still fresh.
 *
 * @param session - authenticated proxy session.
 * @param settings - resolved configuration.
 * @param signal - cancellation and timeout signal.
 * @returns every subject row the database advertises.
 */
async function loadSubjectIndex(session, settings, signal) {
  const now = Date.now()
  if (indexCache.key === settings.examUrl && now - indexCache.at < settings.catalogTtlMs) {
    return indexCache.subjects
  }
  const base = new URL(settings.examUrl).origin
  const page = await fetchExamPage(session, `${base}/exampaper/subject`, signal)
  const subjects = parseSubjectIndex(await page.response.text())
  if (subjects.length === 0) {
    throw new Error(
      `The exam-paper subject index could not be read (${page.url}). The site may have changed its markup.`,
    )
  }
  indexCache = { key: settings.examUrl, at: now, subjects }
  return subjects
}

/**
 * Register the exam-paper and sign-in tools.
 *
 * @param ctx - context whose `tools` registry receives the definitions.
 * @param settings - resolved configuration.
 */
export function registerExamTools(ctx, settings) {
  ctx.tools.register(
    defineTool({
      name: 'library_exam',
      description:
        'Find past examination papers in the CPCE exam-paper database by course code or subject title, and optionally download the PDFs. Signs in with the stored library account and accepts the database copyright undertaking before reading a paper.',
      parameters: {
        keyword: {
          type: 'string',
          required: true,
          description: 'Course code such as `SEHS 3313`, or part of the subject title.',
        },
        years: {
          type: 'array',
          items: { type: 'string' },
          description:
            'Academic years to keep, written as `2025/26`, `2526` or `2025`. Omit to keep every year the database holds.',
        },
        download: {
          type: 'boolean',
          description:
            'Download the matching PDFs into `library-materials/exam-papers/<subject>/` and report their paths. Defaults to false, which lists paper links only.',
        },
        limit: {
          type: 'integer',
          description: 'Maximum number of subjects to resolve when a keyword matches several. Defaults to 3.',
        },
        ...CREDENTIAL_PARAMS,
      },
      output: textOutput(),
      timeoutMs: settings.timeoutMs + INTERACTIVE_TIMEOUT_MS,
      async execute(args, exec) {
        const keyword = String(args.keyword ?? '').trim()
        if (keyword.length === 0) throw new Error('keyword must be a non-empty string')
        const wantedYears = asArray(args.years).map(normalizeKey).filter((entry) => entry.length > 0)
        const download = args.download === true
        const maxSubjects = clamp(toInt(args.limit, 3), 1, 5)
        const signal = requestSignal(exec, settings.timeoutMs + 40000)
        const base = new URL(settings.examUrl).origin
        const cwd = await resolveCwd(ctx, exec)
        const credentials = await resolveCredentials(ctx, settings, exec, {
          username: args.username,
          password: args.password,
        })

        const body = await withSession(settings, credentials, signal, async (session) => {
          const subjects = await loadSubjectIndex(session, settings, signal)
          const needle = normalizeKey(keyword)
          const matched = subjects.filter((subject) => subjectMatches(subject, needle)).slice(0, maxSubjects)

          if (matched.length === 0) {
            const sample = subjects.slice(0, 8).map((subject) => subject.codes[0] ?? subject.key)
            return [
              `No exam-paper subject matches \`${keyword}\`.`,
              '',
              `The index holds ${subjects.length} subjects; for example: ${sample.join(', ')}`,
            ].join('\n')
          }

          const lines = []
          const saved = []
          let listed = 0

          for (const subject of matched) {
            const label = subject.codes.find((code) => code.includes('/')) ?? subject.codes[0] ?? subject.key
            lines.push(`${label}${subject.title.length > 0 ? ` — ${subject.title}` : ''}`)

            const detail = await fetchExamPage(session, `${base}/exampaper/subject/${subject.key}`, signal)
            const rows = parsePaperKeys(await detail.response.text(), subject.key)
              .map((key) => ({ key, info: parsePaperKey(key) }))
              .filter((row) => row.info !== undefined)
              .filter((row) => {
                if (wantedYears.length === 0) return true
                const tokens = yearTokens(row.info)
                return wantedYears.some((wanted) => tokens.has(wanted))
              })
              .sort((left, right) => right.key.localeCompare(left.key))

            if (rows.length === 0) {
              lines.push('  (no paper matches the requested years)', '')
              continue
            }

            const papers = await mapLimit(rows, FETCH_CONCURRENCY, async (row) => {
              const page = await fetchExamPage(session, `${base}/exampaper/subject/${subject.key}/${row.key}`, signal)
              const pdf = findPaperPdf(await page.response.text())
              return pdf === undefined ? { row } : { row, pdfUrl: new URL(pdf, page.url).toString() }
            })

            if (!download) {
              papers.forEach((paper, index) => {
                listed += 1
                lines.push(
                  paper.pdfUrl === undefined
                    ? `  ${index + 1}. ${paper.row.info.label} — no PDF embedded`
                    : `  ${index + 1}. ${paper.row.info.label} — ${paper.pdfUrl}`,
                )
              })
              lines.push('')
              continue
            }

            const directory = examFolder(cwd, settings.materialsDir, subject.key)
            await mkdir(directory, { recursive: true })
            const written = await mapLimit(papers, FETCH_CONCURRENCY, async (paper) => {
              if (paper.pdfUrl === undefined) return { label: paper.row.info.label, problem: 'no PDF embedded' }
              const fetched = await session.request(paper.pdfUrl, { signal })
              const bytes = Buffer.from(await fetched.response.arrayBuffer())
              if (bytes.length === 0 || bytes.subarray(0, 4).toString('latin1') !== '%PDF') {
                return { label: paper.row.info.label, problem: 'download did not return a PDF' }
              }
              const target = join(directory, `${paper.row.key}.pdf`)
              await writeFile(target, bytes)
              saved.push(target)
              return { label: paper.row.info.label, target }
            })
            written.forEach((entry, index) => {
              lines.push(
                entry.problem === undefined
                  ? `  ${index + 1}. ${entry.label} — ${entry.target}`
                  : `  ${index + 1}. ${entry.label} — ${entry.problem}`,
              )
            })
            lines.push('')
          }

          lines.push(
            download
              ? `Saved ${saved.length} PDF(s) under ${join(materialsRoot(cwd, settings.materialsDir), EXAM_SUBDIR)}.`
              : `Listed ${listed} paper(s). Pass download: true to save the PDFs.`,
            "These papers are licensed for the user's own study and research only; do not redistribute them.",
          )
          return lines.join('\n').trimEnd()
        })

        return { text: withGuidance(body, credentials, settings) }
      },
    }),
  )

  ctx.tools.register(
    defineTool({
      name: 'library_login',
      description:
        'Sign in to the CPCE library proxy with the stored account and report whether the exam-paper database answers. Use it to check that the stored credentials still work before relying on authenticated library content.',
      parameters: { ...CREDENTIAL_PARAMS },
      output: textOutput(),
      timeoutMs: settings.timeoutMs + INTERACTIVE_TIMEOUT_MS,
      async execute(args, exec) {
        const signal = requestSignal(exec, settings.timeoutMs)
        const started = Date.now()
        const credentials = await resolveCredentials(ctx, settings, exec, {
          username: args.username,
          password: args.password,
        })
        const { account, landing } = await openSession(settings, credentials, signal, { force: true })
        if (landing === undefined) throw new Error('Sign-in returned no landing page.')
        const title = (landing.html.match(/<title[^>]*>([\s\S]*?)<\/title>/iu)?.[1] ?? '')
          .replace(/\s+/gu, ' ')
          .trim()
        const masked = account.length > 4 ? `${account.slice(0, 2)}***${account.slice(-2)}` : '***'
        const lines = [
          'Library sign-in succeeded.',
          `Account: ${masked}`,
          `Landed on: ${landing.url}`,
          `Page title: ${title.length > 0 ? title : '(none)'}`,
          `Elapsed: ${Date.now() - started} ms`,
          `Session cached for ${Math.round(settings.sessionTtlMs / 1000)} s.`,
        ]
        if (/exampaper/iu.test(landing.url)) {
          lines.push('', 'The exam-paper database answered with an authenticated page.')
        } else {
          lines.push('', 'The session did not land on the exam-paper database; inspect the URL above.')
        }
        return { text: withGuidance(lines.join('\n'), credentials, settings) }
      },
    }),
  )
}
