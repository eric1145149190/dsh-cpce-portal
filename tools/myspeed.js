/**
 * `my_speed`: read-only access to CPCE's My.SPEED student portal.
 * @module cpce-portal/tools/myspeed
 */
import { defineTool, textOutput } from '../lib/toolkit.js'
import { requestSignal } from '../lib/http.js'
import { resolveCredentials } from '../lib/portal-credentials.js'
import { withMySpeedSession, MySpeedExpiredError, PortalSessionError } from '../lib/portal-auth.js'
import {
  apiCurrentOverallResult,
  apiCurrentSubjectResults,
  apiExams,
  apiFullAcademicResult,
  apiPersonalInfo,
  apiStudentKeyInfo,
  apiStudyPrograms,
  apiSubjects,
  apiTimetable,
  MySpeedApiError,
  renderExams,
  renderOverview,
  renderProfile,
  renderProgrammes,
  renderResults,
  renderSubjects,
  renderTimetable,
} from '../lib/myspeed.js'
import { CREDENTIAL_PARAMS, withGuidance } from './portal-common.js'

export function registerMySpeedTools(ctx, settings) {
  ctx.tools.register(
    defineTool({
      name: 'my_speed',
      description:
        'Read the signed-in CPCE student\'s My.SPEED portal (read-only; no registration, add/drop, payment or profile changes). Actions: overview (student + programme + current subjects + next class/exam), timetable (weekly slots, or dated classes when from/to are given), exams (exam timetable with venue and seat), subjects (all subject enrolment records and grades/status), programmes, profile, results (current/full academic results; when the school has not opened results access yet, it says so directly).',
      parameters: {
        action: {
          type: 'string',
          enum: ['overview', 'timetable', 'exams', 'subjects', 'programmes', 'profile', 'results'],
          description: 'Which My.SPEED read-only view to return. Defaults to overview.',
        },
        from: {
          type: 'string',
          description: 'For action=timetable only: start date YYYY-MM-DD (Hong Kong) to expand repeating slots into dated classes.',
        },
        to: {
          type: 'string',
          description: 'For action=timetable only: end date YYYY-MM-DD (Hong Kong), inclusive. Defaults to from + 6 days when from is given.',
        },
        limit: {
          type: 'integer',
          description: 'For dated timetables: maximum total class occurrences to show (1–400, default 100).',
        },
        full: {
          type: 'boolean',
          description: 'For action=results: also request the full academic result (all terms). Defaults to false.',
        },
        ...CREDENTIAL_PARAMS,
      },
      output: textOutput(),
      timeoutMs: settings.timeoutMs + 50000,
      async execute(args, exec) {
        const action = String(args.action ?? 'overview').trim().toLowerCase()
        if (!['overview', 'timetable', 'exams', 'subjects', 'programmes', 'profile', 'results'].includes(action)) {
          throw new Error(`Unknown my_speed action “${action}”. Use overview, timetable, exams, subjects, programmes, profile or results.`)
        }
        const signal = requestSignal(exec, settings.timeoutMs + 40000)
        const credentials = await resolveCredentials(ctx, settings, exec, {
          username: args.username,
          password: args.password,
        })
        const text = await withMySpeedSession(settings, credentials, signal, async (speed) => {
          if (action === 'overview') {
            const [keyInfo, personal, programmes, subjects, timetable, exams] = await Promise.all([
              apiStudentKeyInfo(speed, settings, signal),
              apiPersonalInfo(speed, settings, signal),
              apiStudyPrograms(speed, settings, signal),
              apiSubjects(speed, settings, signal),
              apiTimetable(speed, settings, signal),
              apiExams(speed, settings, signal),
            ])
            return renderOverview({ keyInfo, personal, programmes, subjects, timetable, exams })
          }
          if (action === 'timetable') {
            const timetable = await apiTimetable(speed, settings, signal)
            return renderTimetable(timetable, {
              from: args.from !== undefined && String(args.from).trim().length > 0 ? String(args.from).trim() : undefined,
              to: args.to !== undefined && String(args.to).trim().length > 0 ? String(args.to).trim() : undefined,
              limit: args.limit,
            })
          }
          if (action === 'exams') return renderExams(await apiExams(speed, settings, signal))
          if (action === 'subjects') return renderSubjects(await apiSubjects(speed, settings, signal))
          if (action === 'programmes') return renderProgrammes(await apiStudyPrograms(speed, settings, signal))
          if (action === 'profile') {
            const [keyInfo, personal] = await Promise.all([
              apiStudentKeyInfo(speed, settings, signal),
              apiPersonalInfo(speed, settings, signal),
            ])
            return renderProfile(keyInfo, personal)
          }
          const capture = async (promise) => {
            try {
              return { doc: await promise }
            } catch (error) {
              if (error instanceof MySpeedApiError) {
                return { error: { status: error.status, reason: error.reason, code: error.code } }
              }
              if (error instanceof MySpeedExpiredError || error instanceof PortalSessionError) throw error
              throw error
            }
          }
          const [current, overall, full] = await Promise.all([
            capture(apiCurrentSubjectResults(speed, settings, signal)),
            capture(apiCurrentOverallResult(speed, settings, signal)),
            args.full === true ? capture(apiFullAcademicResult(speed, settings, signal)) : Promise.resolve(undefined),
          ])
          return renderResults({ current, overall, full })
        })
        return { text: withGuidance(text, credentials, settings) }
      },
    }),
  )
}
