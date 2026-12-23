/**
 * Publisher adapters: from a DOI to the PDF bytes, through the library proxy
 * where the title needs a subscription.
 * @module cpce-library/paper-platforms
 */

/** User agent for outbound publisher requests. */
const USER_AGENT = 'deepseek-harness-cpce-library/0.4 (+local plugin)'

/** Proxy host for an origin host: dots become dashes. */
export function proxyHost(host) {
  return `https://${host.replaceAll('.', '-')}.libproxy.cpce-polyu.edu.hk`
}

/**
 * The page a human should open when the automated download fails. It goes
 * through the proxy's sign-in entry, so the browser picks up a library session
 * and the publisher page loads with the subscription applied.
 */
export function detailUrl(doi, platform) {
  const arxivId = doi.replace(/^10\.48550\/arxiv\./iu, '')
  if (platform === 'arxiv') return `https://arxiv.org/abs/${arxivId}`
  return `https://libproxy.cpce-polyu.edu.hk/login?url=${encodeURIComponent(`https://doi.org/${doi}`)}`
}

/** Human-readable platform names and their access model. */
export const PLATFORMS = {
  emerald: { label: 'Emerald Insight', access: 'library proxy' },
  tandfonline: { label: 'Taylor & Francis Online', access: 'library proxy' },
  sage: { label: 'SAGE Journals', access: 'library proxy' },
  springer: { label: 'Springer Nature Link', access: 'library proxy' },
  ieee: { label: 'IEEE Xplore', access: 'library proxy' },
  acm: { label: 'ACM Digital Library', access: 'library proxy' },
  jstor: { label: 'JSTOR', access: 'library proxy, terms accepted once' },
  arxiv: { label: 'arXiv', access: 'open access, no sign-in' },
  sciencedirect: { label: 'ScienceDirect', access: 'blocked by anti-bot on the PDF endpoint' },
  wiley: { label: 'Wiley Online Library', access: 'blocked: PDF endpoint returns 403' },
  generic: { label: 'Publisher landing page', access: 'library proxy, citation_pdf_url' },
}

/** Platforms whose PDF endpoint is known to refuse automated requests. */
export const BLOCKED_PLATFORMS = new Set(['sciencedirect', 'wiley'])

/** Prefix → platform. Order matters only for readability. */
const PREFIXES = [
  ['10.1108/', 'emerald'],
  ['10.1080/', 'tandfonline'],
  ['10.1177/', 'sage'],
  ['10.1007/', 'springer'],
  ['10.1109/', 'ieee'],
  ['10.1145/', 'acm'],
  ['10.2307/', 'jstor'],
  ['10.48550/arxiv.', 'arxiv'],
  ['10.1016/', 'sciencedirect'],
  ['10.1002/', 'wiley'],
  ['10.1111/', 'wiley'],
]

/** Which adapter handles a DOI. */
export function platformForDoi(doi) {
  const lower = String(doi).toLowerCase()
  for (const [prefix, platform] of PREFIXES) {
    if (lower.startsWith(prefix)) return platform
  }
  return 'generic'
}

/** Read a URL into a buffer, reporting what came back. */
async function grab(session, url, signal, headers = {}) {
  const result = await session.request(url, { signal, headers })
  const buffer = Buffer.from(await result.response.arrayBuffer())
  return {
    url: result.url,
    status: result.response.status,
    contentType: result.response.headers.get('content-type') ?? '',
    buffer,
  }
}

function isPdf(buffer) {
  return buffer.subarray(0, 4).toString('latin1') === '%PDF'
}

/** Throw a readable error instead of saving an HTML page as a PDF. */
function notPdf(platform, result) {
  const title =
    result.buffer
      .subarray(0, 4000)
      .toString('utf8')
      .match(/<title[^>]*>([\s\S]*?)<\/title>/iu)?.[1]
      ?.replace(/\s+/gu, ' ')
      .trim() ?? ''
  const detail = title.length > 0 ? ` page title "${title}"` : ''
  return new Error(
    `${PLATFORMS[platform]?.label ?? platform} did not return a PDF (HTTP ${result.status}${detail}). ` +
      'The item may be outside the subscribed collection.',
  )
}

async function downloadFromPage(session, doi, signal) {
  const page = await grab(session, `${proxyHost('www.emerald.com')}/insight/content/doi/${doi}/full/html`, signal)
  const html = page.buffer.toString('utf8')
  // Emerald serves PDFs under a journal segment, e.g. /scm/article-pdf/... — keep it.
  const match = html.match(/href="([^"]*article-pdf[^"]*?\.pdf)"/iu)
  if (match === null) notPdf('emerald', page)
  const href = match[1]
  const pdfUrl = href.startsWith('http') ? href : `${proxyHost('www.emerald.com')}${href}`
  return grab(session, pdfUrl, signal, { referer: page.url })
}

async function downloadJstor(session, doi, signal) {
  const id = doi.replace(/^10\.2307\//iu, '')
  const base = `${proxyHost('www.jstor.org')}/stable/pdf/${id}.pdf`
  let result = await grab(session, base, signal)
  if (!isPdf(result.buffer)) {
    const html = result.buffer.toString('utf8')
    const action = /<form[^>]+action="([^"]*\/tc\/verify[^"]*)"/iu.exec(html)?.[1]
    if (action === undefined) return result
    const token = /name="csrfmiddlewaretoken"\s+value="([^"]*)"/iu.exec(html)?.[1] ?? ''
    const body = `csrfmiddlewaretoken=${encodeURIComponent(token)}`
    result = await grab(session, new URL(action, result.url).toString(), signal, {
      referer: base,
      'content-type': 'application/x-www-form-urlencoded',
    })
  }
  return result
}

async function downloadIeee(session, doi, signal) {
  const resolved = await grab(session, `${proxyHost('doi.org')}/${doi}`, signal)
  const arnumber = resolved.url.match(/document\/(\d+)/iu)?.[1]
  if (arnumber === undefined) throw new Error(`IEEE document number not found for ${doi}`)
  return grab(
    session,
    `${proxyHost('ieeexplore.ieee.org')}/stampPDF/getPDF.jsp?tp=&arnumber=${arnumber}&ref=`,
    signal,
    { referer: resolved.url },
  )
}

async function downloadGeneric(session, doi, signal) {
  const resolved = await grab(session, `${proxyHost('doi.org')}/${doi}`, signal)
  const html = resolved.buffer.toString('utf8')
  const pdf = /citation_pdf_url"\s+content="([^"]+)"/iu.exec(html)?.[1]
  if (pdf === undefined) {
    throw new Error(
      `No open PDF link found on the landing page (${resolved.url}). The library may not subscribe to this title.`,
    )
  }
  return grab(session, pdf, signal, { referer: resolved.url })
}

/**
 * Fetch the PDF bytes for a DOI.
 *
 * @param session - authenticated proxy session (ignored by arXiv).
 * @param doi - normalized DOI.
 * @param platform - adapter name.
 * @param signal - cancellation and timeout signal.
 * @returns `{ buffer, platform, url }`.
 */
export async function fetchPdf(session, doi, platform, signal) {
  if (platform === 'sciencedirect') {
    throw new Error(
      'ScienceDirect blocks automated PDF requests: the article page loads, but /pdfft returns a 403 challenge. ' +
        'Download it in a normal browser instead.',
    )
  }
  if (platform === 'wiley') {
    throw new Error(
      'Wiley returns 403 for both /doi/pdf and /doi/pdfdirect, so this bundle cannot fetch it. ' +
        'Check whether the title is subscribed, or download it in a browser.',
    )
  }

  let result
  switch (platform) {
    case 'emerald':
      result = await downloadFromPage(session, doi, signal)
      break
    case 'tandfonline':
      result = await grab(
        session,
        `${proxyHost('www.tandfonline.com')}/doi/pdf/${doi}?needAccess=true`,
        signal,
        { referer: `${proxyHost('www.tandfonline.com')}/doi/${doi}` },
      )
      break
    case 'sage':
      result = await grab(session, `${proxyHost('journals.sagepub.com')}/doi/pdf/${doi}`, signal)
      break
    case 'springer':
      result = await grab(session, `${proxyHost('link.springer.com')}/content/pdf/${doi}.pdf`, signal)
      break
    case 'ieee':
      result = await downloadIeee(session, doi, signal)
      break
    case 'acm':
      result = await grab(session, `${proxyHost('dl.acm.org')}/doi/pdf/${doi}`, signal)
      break
    case 'jstor':
      result = await downloadJstor(session, doi, signal)
      break
    case 'arxiv': {
      const id = doi.replace(/^10\.48550\/arxiv\./iu, '')
      const response = await fetch(`https://arxiv.org/pdf/${id}`, {
        headers: { 'user-agent': USER_AGENT },
        signal,
      })
      result = {
        url: `https://arxiv.org/pdf/${id}`,
        status: response.status,
        contentType: response.headers.get('content-type') ?? '',
        buffer: Buffer.from(await response.arrayBuffer()),
      }
      break
    }
    default:
      result = await downloadGeneric(session, doi, signal)
  }

  if (!isPdf(result.buffer)) throw notPdf(platform, result)
  return { buffer: result.buffer, platform, url: result.url }
}
