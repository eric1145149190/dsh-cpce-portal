/**
 * LibGuides A–Z database list.
 * @module cpce-library/libguides
 */

import { decodeEntities, stripTags } from './shared.js'

/**
 * Extract database rows from one A–Z HTML fragment.
 *
 * @param html - the fragment returned by the list endpoint.
 * @returns each database's title, link, and (when published) description.
 */
export function parseAzResults(html) {
  const results = []
  // Split only on the row container: `s-lg-az-result-title`/`-badges`/`-share`
  // share the prefix and must stay inside their row.
  const chunks = String(html ?? '').split(/(?=<div\s+class="s-lg-az-result(?=[\s"]))/u)
  for (const chunk of chunks.slice(1)) {
    // The title lives in its own div; other anchors in the row are badges/share.
    const titleBlock = chunk.match(/<div class="s-lg-az-result-title"[\s\S]*?<\/div>/u)
    const anchor = (titleBlock ?? [chunk])[0].match(/<a\s+[^>]*href="([^"]+)"[^>]*>([\s\S]*?)<\/a>/u)
    if (anchor === null) continue
    const url = decodeEntities(anchor[1])
    const title = stripTags(anchor[2])
    if (title.length === 0) continue
    const descriptionMatch = chunk.match(/class="[^"]*az-[^"]*description[^"]*"[^>]*>([\s\S]*?)<\/div>/u)
    const full = descriptionMatch === null ? '' : stripTags(descriptionMatch[1])
    const description = full.length > 220 ? `${full.slice(0, 217).trimEnd()}...` : full
    results.push(description.length > 0 ? { title, url, description } : { title, url })
  }
  return results
}
