/**
 * `lms_courses`: list the enrolled Blackboard courses, filtered by code/name.
 * @module cpce-lms/tools/courses
 */

import { listCourses, listTerms } from '../lib/bb.js'
import { openSession } from '../lib/auth.js'
import { resolveCredentials } from '../lib/credentials.js'
import { clamp, requestSignal, toInt } from '../lib/shared.js'
import { matchCourses, renderCourseList } from '../lib/outline.js'
import { defineTool, textOutput } from '../lib/toolkit.js'
import { CREDENTIAL_PARAMS, withGuidance } from './common.js'

const INTERACTIVE_TIMEOUT_MS = 300000

export function registerCoursesTool(ctx, settings) {
  ctx.tools.register(
    defineTool({
      name: 'lms_courses',
      description:
        'List the Blackboard Learn courses the signed-in CPCE student is enrolled in, optionally filtered by a course code or title fragment. Returns the internal course id (`_12345_1`) used by the other lms_* tools.',
      parameters: {
        query: {
          type: 'string',
          description: 'A course code (e.g. `SEHS3313`) or part of the course title to filter by. Omit to list every enrolled course.',
        },
        organizations: {
          type: 'boolean',
          description: 'Also list organisation pages (programme and support pages), not just credit courses. Defaults to false.',
        },
        limit: {
          type: 'integer',
          description: 'Maximum number of courses to list. Defaults to 20.',
        },
        ...CREDENTIAL_PARAMS,
      },
      output: textOutput(),
      timeoutMs: settings.timeoutMs + INTERACTIVE_TIMEOUT_MS,
      async execute(args, exec) {
        const signal = requestSignal(exec, settings.timeoutMs + 40000)
        const credentials = await resolveCredentials(ctx, settings, exec, {
          username: args.username,
          password: args.password,
        })
        const query = String(args.query ?? '').trim()
        const limit = clamp(toInt(args.limit, settings.maxResults), 1, 100)
        const { session } = await openSession(settings, credentials, signal)
        const [courses, terms] = await Promise.all([
          listCourses(session, settings, signal, 100),
          listTerms(session, settings, signal),
        ])
        const matches = matchCourses(courses, terms, query)
        const text = renderCourseList(matches, { maxResults: limit, organizations: args.organizations === true })
        return { text: withGuidance(text, credentials, settings) }
      },
    }),
  )
}
