/**
 * One bibliography, two sources: catalogue records carry a docId, Crossref
 * records carry a DOI, and the same article can arrive through either. These
 * helpers give every entry a set of stable identities so a topic folder never
 * stores the same work twice.
 * @module cpce-library/identity
 */

import { normalizeDoi, normalizeKey } from './shared.js'

/**
 * Every key an entry can be recognised by: its record id, its DOI, and a
 * normalised title plus year. Matching any one of them means "same work".
 *
 * @param cite - a citation object.
 * @returns identity keys, most specific first.
 */
export function identitiesOf(cite) {
  const keys = []
  const docId = String(cite?.docId ?? '').trim()
  if (docId.length > 0) keys.push(`doc:${docId}`)
  const doi = normalizeDoi(cite?.doi ?? '').toLowerCase()
  if (doi.length > 0) keys.push(`doi:${doi}`)
  const title = normalizeKey(cite?.title ?? '')
  if (title.length > 0) keys.push(`title:${title}@${String(cite?.year ?? '').trim()}`)
  return keys
}

/**
 * Merge incoming entries into the stored list, keeping one entry per work.
 *
 * @param stored - entries already in the folder.
 * @param incoming - newly resolved entries.
 * @returns `{ merged, added }`.
 */
export function mergeByIdentity(stored, incoming) {
  const byKey = new Map()
  const merged = []

  for (const entry of Array.isArray(stored) ? stored : []) {
    merged.push(entry)
    for (const key of identitiesOf(entry)) byKey.set(key, entry)
  }

  let added = 0
  for (const cite of incoming) {
    const keys = identitiesOf(cite)
    let existing
    for (const key of keys) {
      if (byKey.has(key)) {
        existing = byKey.get(key)
        break
      }
    }
    if (existing === undefined) {
      merged.push(cite)
      added += 1
      existing = cite
    } else {
      // Refresh the stored entry in place so newer metadata wins.
      const index = merged.indexOf(existing)
      if (index >= 0) merged[index] = cite
      existing = cite
    }
    for (const key of identitiesOf(existing)) byKey.set(key, existing)
  }

  return { merged, added }
}
