/**
 * `lms_assignment`: one assessment item in full — score, attempt, submitted
 * files and whatever written feedback the deployment exposes.
 * @module cpce-lms/tools/assignment
 */

import { mkdir, writeFile } from 'node:fs/promises'
import path from 'node:path'

import { openSession } from '../lib/auth.js'
import { resolveCredentials } from '../lib/credentials.js'
import { listCourses, listTerms } from '../lib/bb.js'
import { matchCourses, resolveCourse } from '../lib/outline.js'
import { formatDateTime, requestSignal } from '../lib/shared.js'
import { defineTool, textOutput } from '../lib/toolkit.js'
import {
  apiGet,
  cookieFile,
  downloadAbsolute,
  getAttempt,
  listAttempts,
  listColumns,
  openCookieSession,
  probe,
} from '../lib/ultra.js'
import { CREDENTIAL_PARAMS, withGuidance } from './common.js'

const INTERACTIVE_TIMEOUT_MS = 300000

/** Session for this call: the saved browser jar first, credentials second. */
async function openAnySession(ctx, settings, exec, args, signal) {
  const seeded = openCookieSession(settings)
  if (seeded !== undefined) {
    const user = await probe(seeded, settings, signal)
    if (user !== undefined) return { session: seeded, user, credentials: { source: 'cookies' } }
  }
  const credentials = await resolveCredentials(ctx, settings, exec, {
    username: args.username,
    password: args.password,
  })
  const { session, user } = await openSession(settings, credentials, signal)
  return { session, user, credentials }
}

export function registerAssignmentTool(ctx, settings) {
  ctx.tools.register(
    defineTool({
      name: 'lms_assignment',
      description:
        'Read one Blackboard assessment item in full: possible score, your score, the attempt (date, status), the files you submitted, and any written feedback or rubric the deployment exposes. Optionally downloads the submitted files so the answer itself can be reviewed against the published solution. Uses a saved browser cookie jar when one is present, and otherwise signs in with the stored account.',
      parameters: {
        course: {
          type: 'string',
          required: true,
          description: 'Course code (e.g. `SEHS3315`) or internal id (`_29477_1`).',
        },
        item: {
          type: 'string',
          description: 'Substring of the gradebook item name. Default `assignment`.',
        },
        download: {
          type: 'boolean',
          description: 'Download the submitted files into `lms-materials/<course>/submissions/`. Default true.',
        },
        ...CREDENTIAL_PARAMS,
      },
      output: textOutput(),
      timeoutMs: settings.timeoutMs + INTERACTIVE_TIMEOUT_MS,
      async execute(args, exec) {
        const signal = requestSignal(exec, settings.timeoutMs + 180000)
        const { session, user, credentials } = await openAnySession(ctx, settings, exec, args, signal)

        const [courses, terms] = await Promise.all([
          listCourses(session, settings, signal, 100),
          listTerms(session, settings, signal),
        ])
        const target = String(args.course).trim()
        const membership = target.startsWith('_')
          ? matchCourses(courses, terms, '').find((entry) => entry.internalId === target)
          : resolveCourse(courses, terms, target)
        if (membership === undefined) {
          throw new Error(`No enrolled course matches "${target}". Use lms_courses to list them.`)
        }
        const courseId = membership.internalId

        const wanted = String(args.item ?? 'assignment').toLowerCase()
        const columns = await listColumns(session, settings, courseId, signal)
        const column = columns.find((entry) => String(entry.name ?? '').toLowerCase().includes(wanted)) ?? columns[0]
        if (column === undefined) throw new Error(`No gradebook column matches "${wanted}" in ${courseId}.`)

        const possible = column.possible
        const lines = [
          `## ${membership.course.name} (${courseId})`,
          `- item: ${column.name}`,
          `- grade column: ${column.id}${possible === undefined ? '' : ` · out of ${possible}`}`,
        ]

        const attempts = await listAttempts(session, settings, courseId, column.id, signal)
        if (attempts.length === 0) {
          lines.push('- no attempt on record (nothing submitted, or the item is not an assessment)', '')
          return { text: withGuidance(lines.join('\n'), credentials, settings) }
        }

        const userId = user?.id
        for (const row of attempts) {
          if (userId !== undefined && row.userId !== undefined && row.userId !== userId) continue
          const score = row.displayGrade?.score ?? row.score
          lines.push(
            '',
            `### attempt ${row.id ?? '(unknown)'}`,
            `- status: ${row.status ?? '—'}` +
              (score === undefined ? '' : ` · score ${score}${possible === undefined ? '' : ` / ${possible}`}`),
            `- submitted: ${formatDateTime(row.attemptDate ?? row.creationDate, settings.timeZone) || '—'}`,
            `- graded: ${formatDateTime(row.attemptLastGradedDate, settings.timeZone) || '—'}`,
          )

          const files = row.studentSubmissionFiles ?? []
          for (const file of files) {
            lines.push(`- submitted file: ${file.name ?? file.linkName ?? file.id}`)
          }
          const text = row.studentSubmission?.displayText
          if (typeof text === 'string' && text.trim().length > 0) {
            lines.push('', 'submitted text:', text.trim().slice(0, 8000))
          }

          const attemptId = row.id
          if (attemptId !== undefined) {
            const detail = await getAttempt(session, settings, courseId, attemptId, signal)
            for (const key of ['notes', 'instructorNotes', 'annotation', 'attemptFeedback', 'feedback']) {
              const value = detail?.[key]
              if (value === undefined || value === null) continue
              const rendered = typeof value === 'string' ? value : JSON.stringify(value)
              if (rendered.trim().length > 2) lines.push(`- instructor ${key}: ${rendered.slice(0, 2000)}`)
            }
            if (detail?.rubric !== undefined) lines.push(`- rubric: ${JSON.stringify(detail.rubric).slice(0, 1500)}`)
          }

          if (args.download !== false && files.length > 0) {
            const dir = path.join(settings.materialsDir, courseSlug(membership), 'submissions')
            await mkdir(dir, { recursive: true })
            for (const file of files) {
              const url = file.file?.permanentUrl
              if (typeof url !== 'string') continue
              try {
                const got = await downloadAbsolute(session, settings, url, signal)
                const destination = path.join(dir, safeName(file.name ?? got.fileName))
                await writeFile(destination, got.bytes)
                lines.push(`- saved: ${destination} (${got.bytes.length} bytes)`)
              } catch (error) {
                lines.push(`- download failed: ${file.name ?? file.id} — ${String(error).slice(0, 160)}`)
              }
            }
          }
        }

        lines.push(
          '',
          `_Sign-in used: ${credentials.source === 'cookies' ? `saved browser jar (${cookieFile()})` : 'stored account'}. ` +
            'A written per-question breakdown only appears if the instructor left one; otherwise compare the ' +
            'submitted file against the published suggested solution._',
        )
        return { text: withGuidance(lines.join('\n'), credentials, settings) }
      },
    }),
  )
}

/** Directory-safe course slug for the download path. */
function courseSlug(membership) {
  const code = membership.course.courseId ?? membership.internalId
  return String(code).replace(/[^\w.-]+/gu, '_')
}

/** Keep the uploaded file name but strip characters Windows rejects. */
function safeName(name) {
  return String(name).replace(/[<>:"/\\|?*\u0000-\u001f]+/gu, '_').slice(0, 120) || 'submission.bin'
}

export { apiGet }
