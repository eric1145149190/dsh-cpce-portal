/**
 * `lms_grades`: the signed-in student's gradebook for one or all courses.
 * @module cpce-lms/tools/grades
 */

import { getMe, listCourses, listGradeColumns, listGrades, listTerms } from '../lib/bb.js'
import { openSession } from '../lib/auth.js'
import { resolveCredentials } from '../lib/credentials.js'
import { matchCourses, resolveCourse } from '../lib/outline.js'
import { formatDateTime, requestSignal } from '../lib/shared.js'
import { defineTool, textOutput } from '../lib/toolkit.js'
import { CREDENTIAL_PARAMS, withGuidance } from './common.js'

const INTERACTIVE_TIMEOUT_MS = 300000

export function registerGradesTool(ctx, settings) {
  ctx.tools.register(
    defineTool({
      name: 'lms_grades',
      description:
        'Read the signed-in student\'s Blackboard grades: the gradebook columns (with possible scores and due dates) and the student\'s own scores, for one course or across all enrolled courses.',
      parameters: {
        course: {
          type: 'string',
          description:
            'Optional course code (e.g. `SEHS3313`) or internal id. Omit to report every enrolled course.',
        },
        ...CREDENTIAL_PARAMS,
      },
      output: textOutput(),
      timeoutMs: settings.timeoutMs + INTERACTIVE_TIMEOUT_MS,
      async execute(args, exec) {
        const signal = requestSignal(exec, settings.timeoutMs + 60000)
        const credentials = await resolveCredentials(ctx, settings, exec, {
          username: args.username,
          password: args.password,
        })
        const { session, user } = await openSession(settings, credentials, signal)
        const [courses, terms] = await Promise.all([
          listCourses(session, settings, signal, 100),
          listTerms(session, settings, signal),
        ])
        const me = user ?? (await getMe(session, settings, signal))
        const userId = me?.id

        const target = String(args.course ?? '').trim()
        const selected = target.length > 0
          ? [resolveCourse(courses, terms, target)].filter(Boolean)
          : matchCourses(courses, terms, '')

        const lines = []
        if (target.length > 0 && selected.length === 0) {
          throw new Error(`No enrolled course matches "${target}". Use lms_courses to list them.`)
        }

        for (const membership of selected) {
          const course = membership.course
          const courseId = membership.internalId
          const columns = await listGradeColumns(session, settings, courseId, signal, 100)
          const grades = userId === undefined ? [] : await listGrades(session, settings, courseId, userId, signal, 100)
          const byColumn = new Map(grades.map((grade) => [grade.columnId, grade]))
          lines.push(`## ${course.name} (${courseId})`)
          if (columns.length === 0) {
            lines.push('(no gradebook columns)', '')
            continue
          }
          for (const column of columns) {
            const grade = byColumn.get(column.id)
            const possible = column.score?.possible
            const due = formatDateTime(column.grading?.due, settings.timeZone)
            const bits = []
            if (possible !== undefined) bits.push(`out of ${possible}`)
            if (due.length > 0) bits.push(`due ${due}`)
            const score = grade === undefined ? '—' : grade.status === 'NeedsGrading' ? 'pending' : String(grade.score ?? grade.status ?? '—')
            lines.push(`- ${column.name}: ${score}${bits.length > 0 ? ` (${bits.join(' · ')})` : ''}`)
          }
          lines.push('')
        }

        return { text: withGuidance(lines.join('\n').trimEnd(), credentials, settings) }
      },
    }),
  )
}
