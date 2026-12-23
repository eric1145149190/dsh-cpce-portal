/**
 * Course content tree: recursive collection over the REST contents/children
 * endpoints, plus compact renderers used by `lms_courses` and `lms_notes`.
 * @module cpce-lms/outline
 */

import { listContents } from './bb.js'
import { formatDateTime, normalizeKey, stripTags } from './shared.js'

/** Map a content handler id to a short human kind. */
function kindOf(item) {
  const id = item?.contentHandler?.id ?? ''
  if (id === 'resource/x-bb-file') return 'file'
  if (id === 'resource/x-bb-folder') return 'folder'
  if (id === 'resource/x-bb-lesson') return 'lesson'
  if (id === 'resource/x-bb-document') return 'document'
  if (id === 'resource/x-bb-externallink') return 'link'
  if (id === 'resource/x-bb-courselink') return 'courselink'
  if (id === 'resource/x-bb-asmt-test-link') return 'assessment'
  if (id === 'resource/x-bb-asmt-survey-link') return 'survey'
  if (id === 'resource/x-bb-blti-link') return 'lti'
  return 'other'
}

/** Map one content item into a compact node. */
function toNode(item) {
  const handler = item.contentHandler ?? {}
  const kind = kindOf(item)
  return {
    id: item.id,
    parentId: item.parentId,
    title: item.title ?? '(untitled)',
    kind,
    description: item.description ?? '',
    body: item.body ?? '',
    hasChildren: item.hasChildren === true,
    available: item.availability?.available ?? 'Yes',
    launchInNewWindow: item.launchInNewWindow === true,
    file: handler.file ? { fileName: handler.file.fileName, mimeType: handler.file.mimeType } : undefined,
    url: typeof handler.url === 'string' ? handler.url : undefined,
    assessmentId: handler.assessmentId,
    gradeColumnId: handler.gradeColumnId,
    children: [],
  }
}

/**
 * Recursively collect a course outline.
 *
 * @returns `{ nodes, count }`, the root-level nodes and the total node count.
 */
export async function collectOutline(session, settings, courseId, signal) {
  const count = { value: 0 }
  const root = await collectLevel(session, settings, courseId, undefined, 0, count, signal)
  return { nodes: root, count: count.value }
}

async function collectLevel(session, settings, courseId, parentId, depth, count, signal) {
  if (depth > settings.maxDepth) return []
  if (count.value >= settings.maxItems) return []
  const items = await listContents(session, settings, courseId, parentId, signal)
  const nodes = []
  for (const item of items) {
    if (count.value >= settings.maxItems) break
    count.value += 1
    const node = toNode(item)
    if (node.hasChildren && node.kind !== 'document') {
      node.children = await collectLevel(session, settings, courseId, node.id, depth + 1, count, signal)
    }
    nodes.push(node)
  }
  return nodes
}

/** Walk every node depth-first. */
export function walkNodes(nodes, visit) {
  for (const node of nodes) {
    visit(node)
    if (node.children.length > 0) walkNodes(node.children, visit)
  }
}

/** A one-line label for a node, used in tree output. */
function nodeLabel(node, showFiles) {
  const title = node.title.replace(/\s+/gu, ' ').trim()
  const extras = []
  if (node.kind === 'file' && node.file !== undefined) {
    if (showFiles) extras.push(node.file.fileName ?? title)
    else extras.push(node.file.mimeType ?? 'file')
  } else if (node.kind === 'link' && node.url !== undefined) {
    extras.push(node.url)
  } else if (node.kind === 'document' && node.body.length > 0) {
    extras.push(`${node.body.length} chars body`)
  } else if (node.kind === 'assessment') {
    extras.push('assessment')
  } else if (node.kind === 'survey') {
    extras.push('survey')
  } else if (node.kind === 'lti') {
    extras.push('external tool')
  }
  const suffix = extras.length > 0 ? ` — ${extras.join(' · ')}` : ''
  return `${title}${suffix}`
}

/** Render an outline as an indented tree. */
export function renderOutline(nodes, options = {}) {
  const lines = []
  const recurse = (level, depth) => {
    const pad = '  '.repeat(depth)
    for (const node of level) {
      lines.push(`${pad}- ${nodeLabel(node, options.showFiles === true)}`)
      if (node.children.length > 0) recurse(node.children, depth + 1)
    }
  }
  recurse(nodes, 0)
  return lines.join('\n')
}

/**
 * Resolve a user query to one enrolled course, preferring an exact internal id
 * (`_12345_1`) or course code.
 *
 * @returns the matched entry, or undefined.
 */
export function resolveCourse(courses, terms, query) {
  const needle = String(query ?? '').trim()
  if (needle.length === 0) return undefined
  const matches = matchCourses(courses, terms, needle)
  return matches[0]
}

/**
 * Match a user's course code/title query against enrolled courses.
 *
 * Each entry carries `internalId` (the `_12345_1` id the REST API needs) and
 * `code` (the human course code such as `2026_1_SEHS3313_centralized`).
 */
export function matchCourses(courses, terms, query) {
  const raw = String(query ?? '').trim()
  const needle = normalizeKey(raw)
  const has = (text) => normalizeKey(text).includes(needle)
  const termName = (id) => {
    const term = terms.get(id)
    if (term === undefined) return ''
    return `${term.name ?? ''}`.replace(/\//gu, '-')
  }
  const scored = []
  for (const membership of courses) {
    const course = membership.course ?? {}
    const internalId = membership.courseId ?? course.id ?? ''
    const code = course.courseId ?? course.externalId ?? ''
    const name = course.name ?? ''
    const externalId = course.externalId ?? code
    const term = termName(course.termId)
    let score = 0
    if (needle.length > 0) {
      if (internalId === raw) score = 200
      else if (normalizeKey(code) === needle) score = 100
      else if (normalizeKey(externalId) === needle) score = 99
      else if (normalizeKey(code).includes(needle)) score = 80
      else if (has(name)) score = 60
      else if (has(externalId)) score = 50
      else continue
    }
    scored.push({ membership, course, internalId, code, name, externalId, term, organization: course.organization === true, score })
  }
  scored.sort((left, right) => right.score - left.score || right.code.localeCompare(left.code))
  return scored
}

/** Render a course list, honouring a max line budget. */
export function renderCourseList(matches, options = {}) {
  const max = options.maxResults ?? 20
  const showOrganizations = options.organizations === true
  const visible = matches.filter((entry) => showOrganizations || !entry.organization).slice(0, max)
  const lines = []
  for (const entry of visible) {
    const role = entry.membership.courseRoleId ?? ''
    const parts = [entry.code]
    if (entry.term.length > 0) parts.push(entry.term)
    parts.push(`[${entry.organization ? 'org' : 'course'}]`)
    if (role.length > 0) parts.push(role)
    lines.push(`${parts.join(' · ')} — ${entry.name}`)
    lines.push(`    id: ${entry.internalId}`)
  }
  if (lines.length === 0) return 'No enrolled courses match.'
  return lines.join('\n')
}

/** Render a course's announcements. */
export function renderAnnouncements(rows, timeZone) {
  if (rows.length === 0) return ''
  const lines = []
  for (const row of rows) {
    const when = formatDateTime(row.created, timeZone)
    lines.push(`### ${row.title ?? '(untitled)'}${when.length > 0 ? ` (${when})` : ''}`)
    const body = stripTags(row.body ?? '').replace(/\s+/gu, ' ').trim()
    if (body.length > 0) lines.push(body)
    lines.push('')
  }
  return lines.join('\n').trimEnd()
}
