/**
 * CPCE examination-papers database: index parsing, paper keys, and the
 * copyright gate in front of every paper.
 * @module cpce-library/exam
 */

import { escapeRegExp, normalizeKey, stripTags } from './shared.js'
import { formBody, parseForms } from './forms.js'
import { SessionExpiredError, isLoginRedirect } from './session.js'

/** Paper key: `2526_1_SEHS3313`, `2526_1_LA_SEHS3313`. */
const PAPER_KEY = /^(\d{2})(\d{2})_(\d)(?:_(LA))?_/u

/** Academic year, term and late-assessment flag from a paper key. */
export function parsePaperKey(key) {
  const match = PAPER_KEY.exec(key)
  if (match === null) return undefined
  const year = `20${match[1]}/${match[2]}`
  const term = match[3] === '1' ? 'First' : 'Second'
  const late = match[4] === 'LA'
  return {
    year,
    key: `${match[1]}${match[2]}`,
    term,
    label: `${year} ${term}${late ? ' (Late Assessment)' : ''}`,
  }
}

/** Year spellings a paper matches: `2526`, `202526`, `2025`, `2026`. */
export function yearTokens(info) {
  const [full, short] = info.year.split('/')
  return new Set([info.key, `${full}${short}`, full, `20${short}`])
}

/** Whether a row label looks like one or more course codes. */
export function isSubjectCode(text) {
  return /^[A-Z]{2,6}\d{3,4}(?:[/_][A-Z]{2,6}\d{3,4})*$/u.test(String(text).trim())
}

/**
 * Subject rows from the database index.
 *
 * The index links subjects relatively (`subject/<KEY>`), and paper rows add a
 * further path segment, which the href boundary deliberately rejects.
 *
 * @param html - the index page.
 * @returns each subject's key, code variants, and title.
 */
export function parseSubjectIndex(html) {
  const rows = new Map()
  const pattern = /<a\b[^>]*href="([^"]*?subject\/([^/"?#]+))"[^>]*>([\s\S]*?)<\/a>/giu
  for (const match of String(html).matchAll(pattern)) {
    const href = match[1]
    const key = match[2]
    const text = stripTags(match[3])
    if (text.length === 0) continue
    const row = rows.get(key) ?? { key, href, codes: [], title: '' }
    if (isSubjectCode(text)) {
      if (!row.codes.includes(text)) row.codes.push(text)
    } else if (row.title.length === 0) {
      row.title = text
    }
    rows.set(key, row)
  }
  return [...rows.values()]
}

/** Paper keys linked from one subject page. */
export function parsePaperKeys(html, subjectKey) {
  const keys = new Set()
  const pattern = new RegExp(`/exampaper/subject/${escapeRegExp(subjectKey)}/([^/"?#]+)`, 'gu')
  for (const match of String(html).matchAll(pattern)) keys.add(match[1])
  return [...keys]
}

/** Link to the PDF embedded in one paper page. */
export function findPaperPdf(html) {
  const embed = String(html).match(/<(?:embed|iframe|object)\b[^>]*?(?:src|data)="([^"]+\.pdf[^"]*)"/iu)
  if (embed !== null) return embed[1]
  const anchor = String(html).match(/href="([^"]+\.pdf[^"]*)"/iu)
  return anchor === null ? undefined : anchor[1]
}

/** Match one subject row against a caller's keyword. */
export function subjectMatches(subject, needle) {
  return (
    subject.codes.some((code) => normalizeKey(code).includes(needle)) ||
    normalizeKey(subject.title).includes(needle)
  )
}

/**
 * Fetch an exam-database page, accepting the copyright undertaking once if the
 * site demands it first.
 *
 * @param session - authenticated proxy session.
 * @param url - page to read.
 * @param signal - cancellation and timeout signal.
 * @returns the response and its final URL.
 */
export async function fetchExamPage(session, url, signal) {
  const first = await session.request(url, { signal })
  if (isLoginRedirect(first.url)) throw new SessionExpiredError(first.url)
  if (!/\/exampaper\/copyright/u.test(first.url)) return first

  const page = await first.response.text()
  const form = parseForms(page).find((candidate) => candidate.inputs.some((input) => input.name === 'copyright'))
  const target = new URL(form?.action ?? '/exampaper/copyright', first.url).toString()
  await session.request(target, {
    method: 'POST',
    body: form === undefined ? 'copyright=agree' : formBody(form),
    signal,
  })

  const retry = await session.request(url, { signal })
  if (isLoginRedirect(retry.url)) throw new SessionExpiredError(retry.url)
  return retry
}
