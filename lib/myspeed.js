/**
 * My.SPEED data: the portal's read-only JSON endpoints and readable renderers.
 * Every endpoint here is a POST with an empty body and the XSRF header supplied
 * by portal-auth. No add/drop, registration, payment or other write endpoint is
 * exposed by this plugin.
 * @module cpce-portal/myspeed
 */
import { MySpeedApiError } from './portal-auth.js'

const HK_OFFSET_MS = 8 * 60 * 60 * 1000
const DAY_MS = 24 * 60 * 60 * 1000

const hkParts = (milliseconds) => {
  const d = new Date(Number(milliseconds) + HK_OFFSET_MS)
  return { year: d.getUTCFullYear(), month: d.getUTCMonth() + 1, day: d.getUTCDate(), hour: d.getUTCHours(), minute: d.getUTCMinutes(), weekday: d.getUTCDay() }
}
const pad2 = (value) => String(value).padStart(2, '0')
const dateKeyOf = (milliseconds) => {
  const p = hkParts(milliseconds)
  return Date.UTC(p.year, p.month - 1, p.day)
}
const dateKeyText = (key) => {
  const d = new Date(key)
  return `${d.getUTCFullYear()}-${pad2(d.getUTCMonth() + 1)}-${pad2(d.getUTCDate())}`
}
const weekdayName = (day) => ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'][day] ?? '?'
const timeText = (value) => {
  const raw = String(value ?? '').padStart(4, '0')
  return /^\d{4}$/u.test(raw) ? `${raw.slice(0, 2)}:${raw.slice(2)}` : String(value ?? '')
}
const formatHKDateTime = (milliseconds) => {
  const p = hkParts(milliseconds)
  return `${p.year}-${pad2(p.month)}-${pad2(p.day)} ${pad2(p.hour)}:${pad2(p.minute)}`
}
const formatHKDate = (milliseconds) => {
  const p = hkParts(milliseconds)
  return `${p.year}-${pad2(p.month)}-${pad2(p.day)}`
}
const academicYearLabel = (year) => {
  const number = Number(year)
  if (!Number.isFinite(number)) return String(year ?? '')
  return `${number}/${String(number + 1).slice(-2)}`
}
const termLabel = (year, semester) => {
  const sem = String(semester ?? '').trim()
  const named = { '1': 'Semester 1', '2': 'Semester 2', '3': 'Summer Term' }[sem] ?? (sem ? `Semester ${sem}` : '')
  return `${academicYearLabel(year)}${named ? ` ${named}` : ''}`.trim()
}

/** Parse YYYY-MM-DD (or an ISO timestamp) as a Hong Kong calendar date key. */
export function parseDateKey(value, label = 'date') {
  const text = String(value ?? '').trim()
  const match = text.match(/^(\d{4})-(\d{2})-(\d{2})/u)
  if (match === null) throw new Error(`Invalid ${label} “${text}”; use YYYY-MM-DD.`)
  const key = Date.UTC(Number(match[1]), Number(match[2]) - 1, Number(match[3]))
  const check = new Date(key)
  if (check.getUTCFullYear() !== Number(match[1]) || check.getUTCMonth() !== Number(match[2]) - 1 || check.getUTCDate() !== Number(match[3])) {
    throw new Error(`Invalid ${label} “${text}”.`)
  }
  return key
}

const todayKey = () => {
  const now = new Date()
  const p = hkParts(now.getTime())
  return Date.UTC(p.year, p.month - 1, p.day)
}

// ---------------------------------------------------------------- API fetches

export async function apiStudentKeyInfo(speed, settings, signal) {
  return await speed.post('/me/studentInfo/retrieveStudentKeyInfo', undefined, signal)
}
export async function apiPersonalInfo(speed, settings, signal) {
  return await speed.post('/me/studentInfo/retrieveStudentPersonalInfo', undefined, signal)
}
export async function apiStudyPrograms(speed, settings, signal) {
  return await speed.post('/me/studyPrograms', undefined, signal)
}
export async function apiSubjects(speed, settings, signal) {
  return await speed.post('/me/studentSubjectEnrolment', undefined, signal)
}
export async function apiTimetable(speed, settings, signal) {
  return await speed.post('/me/studentTimetable/getPersonalTimetable', undefined, signal)
}
export async function apiExams(speed, settings, signal) {
  return await speed.post('/me/studentExamTimetable', undefined, signal)
}
export async function apiCurrentSubjectResults(speed, settings, signal) {
  return await speed.post('/me/currentSubjectResults', undefined, signal)
}
export async function apiCurrentOverallResult(speed, settings, signal) {
  return await speed.post('/me/currentOverallResult', undefined, signal)
}
export async function apiFullAcademicResult(speed, settings, signal) {
  return await speed.post('/me/fullAcademicResult', undefined, signal)
}

// ------------------------------------------------------- Timetable calculations

const WEEKDAY_FLAGS = [
  ['Sun', 'isSunday'],
  ['Mon', 'isMonday'],
  ['Tue', 'isTuesday'],
  ['Wed', 'isWednesday'],
  ['Thu', 'isThursday'],
  ['Fri', 'isFriday'],
  ['Sat', 'isSaturday'],
]

function classDays(entry) {
  return WEEKDAY_FLAGS.filter(([, field]) => entry?.[field] === 'Y').map(([name]) => name)
}

function subjectText(entry) {
  return `${entry.subjectCode ?? '?'} ${entry.subjectTitle ?? ''}`.trim()
}

/**
 * Expand a My.SPEED repeating timetable entry into concrete dates. The API's
 * startDate/endDate are inclusive date bounds (ms at Hong Kong midnight),
 * startWeek/endWeek count from the week containing startDate, and
 * forEveryNumberOfWeek=2 means alternate weeks.
 */
export function occurrencesOf(entry, fromKey, toKey) {
  if (!Number.isFinite(Number(entry.startDate)) || !Number.isFinite(Number(entry.endDate))) return []
  const startKey = dateKeyOf(entry.startDate)
  const endKey = dateKeyOf(entry.endDate)
  const startDay = new Date(startKey).getUTCDay()
  const weekStart = startKey - ((startDay + 6) % 7) * DAY_MS
  const startWeek = Number(entry.startWeek) || 1
  const endWeek = Number(entry.endWeek) || 9999
  const every = Math.max(1, Number(entry.forEveryNumberOfWeek) || 1)
  const days = new Set(classDays(entry))
  if (days.size === 0) return []
  const out = []
  const first = Math.max(fromKey, startKey)
  const last = Math.min(toKey, endKey)
  for (let key = first; key <= last; key += DAY_MS) {
    const day = new Date(key).getUTCDay()
    if (!days.has(weekdayName(day))) continue
    const weekNumber = startWeek + Math.floor((key - weekStart) / (7 * DAY_MS))
    if (weekNumber < startWeek || weekNumber > endWeek) continue
    if ((weekNumber - startWeek) % every !== 0) continue
    out.push({ dateKey: key, date: dateKeyText(key), weekday: weekdayName(day), entry })
  }
  return out
}

/** All concrete classes between two Hong Kong dates. */
export function classesBetween(entries, fromKey, toKey) {
  return entries
    .flatMap((entry) => occurrencesOf(entry, fromKey, toKey))
    .sort((a, b) => a.dateKey - b.dateKey || String(a.entry.startTime).localeCompare(String(b.entry.startTime)))
}

/** The next concrete class at or after now, searching 90 days ahead. */
export function nextClass(entries, now = new Date()) {
  const parts = hkParts(now.getTime())
  const from = Date.UTC(parts.year, parts.month - 1, parts.day)
  const nowTime = `${pad2(parts.hour)}${pad2(parts.minute)}`
  for (const occurrence of classesBetween(entries, from, from + 90 * DAY_MS)) {
    if (occurrence.dateKey === from && String(occurrence.entry.startTime).padStart(4, '0') < nowTime) continue
    return occurrence
  }
  return undefined
}

// ------------------------------------------------------------------ Rendering

/** Render `timetable` as weekly slots (default) or concrete dates in a range. */
export function renderTimetable(timetable, options = {}) {
  const entries = Array.isArray(timetable?.results) ? timetable.results : []
  const heading = timetable?.academicYearSem ? `My.SPEED timetable — ${timetable.academicYearSem}` : 'My.SPEED timetable'
  if (entries.length === 0) return `${heading}\n\nNo timetable entries were returned for this account.`
  if (options.from !== undefined || options.to !== undefined) {
    const fromKey = options.from !== undefined ? parseDateKey(options.from, 'from') : todayKey()
    const toKey = options.to !== undefined ? parseDateKey(options.to, 'to') : fromKey + 6 * DAY_MS
    if (toKey < fromKey) throw new Error('`to` must not be earlier than `from`.')
    const limit = Math.min(400, Math.max(1, Number(options.limit) || 100))
    const classes = classesBetween(entries, fromKey, toKey)
    const lines = [`${heading} — ${dateKeyText(fromKey)} to ${dateKeyText(toKey)}`, '']
    if (classes.length === 0) {
      lines.push('No scheduled classes in this date range.')
      return lines.join('\n')
    }
    for (const occurrence of classes.slice(0, limit)) {
      const e = occurrence.entry
      lines.push(
        `${occurrence.date} ${occurrence.weekday} ${timeText(e.startTime)}–${timeText(e.endTime)} | ${e.subjectCode} ${e.displayActivity ?? e.activity ?? ''} (${e.subjectGroup ?? '—'}) | ${e.venue ?? '—'}${e.campus ? ` (${e.campus})` : ''} | ${e.subjectTitle ?? ''}`,
      )
    }
    if (classes.length > limit) lines.push('', `… ${classes.length - limit} more class(es) omitted; narrow the date range or raise limit.`)
    return lines.join('\n')
  }
  const dayOrder = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun']
  const sorted = [...entries].sort(
    (a, b) => dayOrder.indexOf(classDays(a)[0] ?? 'Sun') - dayOrder.indexOf(classDays(b)[0] ?? 'Sun') ||
      String(a.startTime).localeCompare(String(b.startTime)) ||
      String(a.subjectCode).localeCompare(String(b.subjectCode)),
  )
  const lines = [heading, '', `${entries.length} weekly/repeating slot(s). Dates are Hong Kong time.`, '']
  for (const e of sorted) {
    const days = classDays(e).join(', ') || '—'
    const weeks = e.startWeek !== undefined && e.endWeek !== undefined
      ? `weeks ${e.startWeek}–${e.endWeek}${Number(e.forEveryNumberOfWeek) > 1 ? `, every ${e.forEveryNumberOfWeek} weeks` : ''}`
      : ''
    const dates = e.startDate !== undefined && e.endDate !== undefined
      ? `${formatHKDate(e.startDate)} → ${formatHKDate(e.endDate)}`
      : ''
    lines.push(
      `- ${days} ${timeText(e.startTime)}–${timeText(e.endTime)} | ${e.subjectCode} ${e.subjectTitle ?? ''} | ${e.displayActivity ?? e.activity ?? ''} ${e.subjectGroup ? `(${e.subjectGroup})` : ''} | ${e.venue ?? '—'}${e.campus ? ` (${e.campus})` : ''}`,
    )
    const extra = [weeks, dates, e.teacher && e.teacher !== 'TBA' ? `teacher ${e.teacher}` : ''].filter(Boolean)
    if (extra.length > 0) lines.push(`  ${extra.join(' · ')}`)
  }
  lines.push('', 'To expand into dated classes, call my_speed action=timetable with from and/or to (YYYY-MM-DD).')
  return lines.join('\n')
}

/** Render `exams` sorted by start time. */
export function renderExams(exams) {
  const list = Array.isArray(exams) ? [...exams].sort((a, b) => Number(a.startDatetime) - Number(b.startDatetime)) : []
  if (list.length === 0) return 'My.SPEED returned no scheduled exams for this account.'
  const now = Date.now()
  const lines = [`My.SPEED exam timetable — ${list.length} exam(s)`, '']
  for (const exam of list) {
    const when = formatHKDateTime(exam.startDatetime)
    const status = Number(exam.startDatetime) < now ? 'past' : 'upcoming'
    lines.push(
      `- ${when} (${weekdayName(hkParts(exam.startDatetime).weekday)}, ${status}) | ${exam.subjectCode} ${exam.subjectTitle ?? ''} | group ${exam.groupNumber ?? '—'} | ${exam.venue ?? '—'} | seat ${exam.seatNumber ?? '—'}${exam.remark && exam.remark !== '-' ? ` | remark: ${exam.remark}` : ''}`,
    )
  }
  lines.push('', 'Times are Hong Kong time. Check My.SPEED / Registry announcements for any venue or schedule changes.')
  return lines.join('\n')
}

/** Render the student's subject enrolment rows, grouped by term. */
export function renderSubjects(subjects) {
  const list = Array.isArray(subjects) ? [...subjects] : []
  if (list.length === 0) return 'My.SPEED returned no subject enrolment rows for this account.'
  const sortKey = (row) => `${row.academicYear ?? ''}-${String(row.semester ?? '').padStart(2, '0')}`
  list.sort((a, b) => sortKey(b).localeCompare(sortKey(a)) || String(a.subjectCode).localeCompare(String(b.subjectCode)))
  const groups = new Map()
  for (const row of list) {
    const key = termLabel(row.academicYear, row.semester)
    if (!groups.has(key)) groups.set(key, [])
    groups.get(key).push(row)
  }
  const lines = [`My.SPEED subject enrolment — ${list.length} record(s)`, '']
  for (const [term, rows] of groups) {
    const credits = rows.reduce((sum, row) => sum + (Number(row.cr) || 0), 0)
    lines.push(`## ${term} — ${rows.length} subject(s), ${credits} credit(s)`)
    for (const row of rows) {
      lines.push(
        `- ${row.subjectCode} ${row.subjectTitle ?? ''} — ${row.cr ?? '?'} cr — ${row.gradeOrStatus ?? '—'} | group ${row.subjectGroup ?? '—'} | ${row.compulsoryOrElective ?? '—'} | ${row.programmeTitle ?? ''}`,
      )
    }
    lines.push('')
  }
  return lines.join('\n').trimEnd()
}

/** Render `programmes`. */
export function renderProgrammes(programmes) {
  const list = Array.isArray(programmes) ? programmes : []
  if (list.length === 0) return 'My.SPEED returned no study programme for this account.'
  const lines = ['My.SPEED study programme(s):', '']
  for (const p of list) {
    lines.push(`- ${p.programTitle ?? '(untitled programme)'} — code ${p.programCode ?? '—'}${p.streamCode?.trim() ? `, stream ${p.streamCode.trim()}` : ''}, admitted ${p.yearAdmitted ?? '—'}, last attendance ${p.yearOfLastAttendance ?? '—'}`)
  }
  return lines.join('\n')
}

/** Render the personal profile returned by My.SPEED. */
export function renderProfile(keyInfo, personal) {
  const p = personal ?? {}
  const lines = ['My.SPEED profile (your own record, read-only):', '']
  const name = p.name ?? [p.firstName, p.lastName].filter(Boolean).join(' ')
  if (name) lines.push(`- Name: ${name}`)
  const studentNumber = p.studentNumber ?? keyInfo?.studentNumber
  if (studentNumber) lines.push(`- Student number: ${studentNumber}`)
  if (keyInfo?.departmentCode) lines.push(`- Department code: ${keyInfo.departmentCode}`)
  if (keyInfo?.awardClassification) lines.push(`- Award classification: ${keyInfo.awardClassification}`)
  if (p.emailAddress) lines.push(`- Email: ${p.emailAddress}`)
  if (p.mobilePhoneNumber) lines.push(`- Mobile: ${p.mobilePhoneNumber}`)
  if (p.officePhoneNumber) lines.push(`- Office phone: ${p.officePhoneNumber}`)
  if (p.residencePhoneNumber) lines.push(`- Residence phone: ${p.residencePhoneNumber}`)
  const address = [p.address1, p.address2, p.address3, p.address4].filter(Boolean).join(', ')
  if (address) lines.push(`- Address: ${address}`)
  if (p.emergencyContactName) lines.push(`- Emergency contact: ${p.emergencyContactName}${p.emergencyContactPhoneNumber ? ` (${p.emergencyContactPhoneNumber})` : ''}`)
  if (lines.length === 2) lines.push('(My.SPEED returned no personal fields.)')
  return lines.join('\n')
}

function formatUnknownResult(value) {
  return JSON.stringify(value, null, 2)
}

/** Format results. A 403 here means the school has not opened results access yet. */
export function renderResults({ current, overall, full }) {
  const lines = ['My.SPEED academic results', '']
  let any = false
  const sections = [
    ['Current subject results', current],
    ['Current overall result', overall],
    ['Full academic result', full],
  ]
  for (const [title, result] of sections) {
    if (result === undefined) continue
    if (result.error !== undefined) {
      const status = Number(result.error.status) || result.status
      lines.push(`## ${title} — not open yet${status ? ` (HTTP ${status})` : ''}`)
      if (status === 403) {
        lines.push('The school has not opened results access to students yet.')
      } else {
        lines.push(String(result.error.reason ?? result.error.message ?? 'My.SPEED did not return this result.'))
      }
      lines.push('')
      continue
    }
    any = true
    lines.push(`## ${title}`, '')
    const value = result.doc?.result ?? result.doc
    lines.push(formatUnknownResult(value).slice(0, 12000))
    lines.push('')
  }
  if (!any) {
    lines.push('Results are not open yet: the school has not opened results access to students. Try again after the school announces the release.')
    lines.push('Blackboard coursework grades that have already been published can still be read with lms_grades.')
  }
  return lines.join('\n').trimEnd()
}

/** A compact first screen: student, programme, current subjects, next class/exam. */
export function renderOverview({ keyInfo, personal, programmes, subjects, timetable, exams }) {
  const lines = ['My.SPEED overview', '']
  const name = personal?.name
  const studentNumber = personal?.studentNumber ?? keyInfo?.studentNumber
  if (name || studentNumber) lines.push(`Student: ${name ?? '—'}${studentNumber ? ` (${studentNumber})` : ''}`)
  const p = Array.isArray(programmes) ? programmes[0] : undefined
  if (p) lines.push(`Programme: ${p.programTitle ?? '—'} (${p.programCode ?? '—'})${p.yearAdmitted ? `, admitted ${p.yearAdmitted}` : ''}`)
  if (personal?.emailAddress) lines.push(`Email: ${personal.emailAddress}`)
  const rows = Array.isArray(subjects) ? [...subjects] : []
  if (rows.length > 0) {
    const sortKey = (row) => `${row.academicYear ?? ''}-${String(row.semester ?? '').padStart(2, '0')}`
    const latest = rows.reduce((best, row) => (sortKey(row) > sortKey(best) ? row : best), rows[0])
    const current = rows.filter((row) => sortKey(row) === sortKey(latest))
    const credits = current.reduce((sum, row) => sum + (Number(row.cr) || 0), 0)
    lines.push(`Latest enrolment (subject list): ${termLabel(latest.academicYear, latest.semester)} — ${current.length} subject(s), ${credits} credit(s)`)
    for (const row of current) lines.push(`  - ${row.subjectCode} ${row.subjectTitle ?? ''} (${row.cr ?? '?'} cr) — ${row.gradeOrStatus ?? '—'}`)
  }
  const entries = Array.isArray(timetable?.results) ? timetable.results : []
  const next = nextClass(entries)
  lines.push('', 'Next scheduled class:')
  if (next === undefined) {
    lines.push('- No remaining class found in the My.SPEED timetable (the teaching period may be over).')
  } else {
    const e = next.entry
    lines.push(`- ${next.date} ${next.weekday} ${timeText(e.startTime)}–${timeText(e.endTime)} | ${e.subjectCode} ${e.displayActivity ?? e.activity ?? ''} | ${e.venue ?? '—'}${e.campus ? ` (${e.campus})` : ''}`)
  }
  const examList = Array.isArray(exams) ? [...exams].sort((a, b) => Number(a.startDatetime) - Number(b.startDatetime)) : []
  const now = Date.now()
  const nextExam = examList.find((exam) => Number(exam.startDatetime) >= now)
  lines.push('', 'Next scheduled exam:')
  if (nextExam === undefined) lines.push('- No upcoming exam found in My.SPEED.')
  else lines.push(`- ${formatHKDateTime(nextExam.startDatetime)} | ${nextExam.subjectCode} ${nextExam.subjectTitle ?? ''} | ${nextExam.venue ?? '—'} | seat ${nextExam.seatNumber ?? '—'}`)
  lines.push('', 'Use my_speed action=timetable|exams|subjects|programmes|profile|results for the full read-only view.')
  return lines.join('\n')
}

export { MySpeedApiError }
