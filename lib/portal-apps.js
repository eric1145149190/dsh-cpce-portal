/**
 * Read the app links the signed-in CPCE Portal publishes. The portal is a
 * server-rendered page; the three services in scope are regular anchors.
 * @module cpce-portal/apps
 */
import { stripTags } from './shared.js'

/** Read href from an anchor's attributes (quoted or unquoted). */
function hrefOf(attrs) {
  const match = String(attrs).match(/(?:^|\s)href\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+))/iu)
  return match === null ? undefined : (match[1] ?? match[2] ?? match[3])
}

/**
 * Extract every visible external link on the portal page, preserving order and
 * dropping duplicate hrefs (the portal repeats image and text links).
 */
export function parsePortalLinks(html, baseUrl) {
  const links = []
  const seen = new Set()
  for (const match of String(html ?? '').matchAll(/<a\b([^>]*)>([\s\S]*?)<\/a>/giu)) {
    const href = hrefOf(match[1])
    const title = stripTags(match[2])
    if (href === undefined || title.length === 0) continue
    if (/^(?:#|javascript:)/iu.test(href)) continue
    let absolute
    try {
      absolute = new URL(href, baseUrl).toString()
    } catch {
      continue
    }
    if (!/^https?:\/\//iu.test(absolute) || seen.has(absolute)) continue
    seen.add(absolute)
    links.push({ title, href: absolute })
  }
  return links
}

/** The three in-scope services, keyed for stable tool output. */
export function corePortalApps(html, baseUrl) {
  const links = parsePortalLinks(html, baseUrl)
  const pick = (re) => links.find((link) => re.test(link.title))
  const matches = {
    webmail: pick(/^webmail$/iu),
    my_speed: pick(/^my\.speed$/iu),
    blackboard: pick(/^blackboard\b/iu),
  }
  return Object.entries(matches)
    .filter(([, link]) => link !== undefined)
    .map(([key, link]) => ({ key, ...link }))
}
