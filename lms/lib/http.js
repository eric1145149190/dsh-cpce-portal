/**
 * A cookie jar and a request wrapper that follows redirects by hand, because
 * `fetch` keeps no cookies itself and the Blackboard sign-in is a long redirect
 * chain across two hosts.
 * @module cpce-lms/http
 */

import { USER_AGENT } from './shared.js'

/** The sign-in chain took us back to a page that asks for a password again. */
export class LoginRejectedError extends Error {
  constructor(message) {
    super(message)
    this.name = 'LoginRejectedError'
  }
}

/** A response body or a redirect chain exceeded the configured budget. */
export class BudgetError extends Error {
  constructor(message) {
    super(message)
    this.name = 'BudgetError'
  }
}

/**
 * Split a `Set-Cookie` header into name, value and attributes.
 *
 * @param raw - one header value.
 * @returns the parsed cookie, or `undefined` when it has no name.
 */
function parseSetCookie(raw) {
  const parts = String(raw ?? '').split(';')
  const pair = parts[0] ?? ''
  const equals = pair.indexOf('=')
  if (equals <= 0) return undefined
  const cookie = {
    name: pair.slice(0, equals).trim(),
    value: pair.slice(equals + 1).trim(),
    path: undefined,
    secure: false,
    expired: false,
  }
  for (const part of parts.slice(1)) {
    const [rawKey, ...rest] = part.split('=')
    const key = (rawKey ?? '').trim().toLowerCase()
    const value = rest.join('=').trim()
    if (key === 'path') cookie.path = value
    else if (key === 'secure') cookie.secure = true
    else if (key === 'max-age' && Number.parseInt(value, 10) <= 0) cookie.expired = true
    else if (key === 'expires' && Date.parse(value) <= Date.now()) cookie.expired = true
  }
  return cookie
}

/**
 * Cookies per host. Blackboard downloads hop to a second Blackboard host and
 * then to a file CDN; a per-host jar sends nothing where it does not belong.
 */
export function createJar() {
  /** @type {Map<string, Map<string, { name: string, value: string, path: string, secure: boolean }>>} */
  const hosts = new Map()

  const store = (url, response) => {
    const host = new URL(url).hostname
    const list =
      typeof response.headers.getSetCookie === 'function'
        ? response.headers.getSetCookie()
        : [response.headers.get('set-cookie')].filter((entry) => entry !== null && entry !== undefined)
    if (list.length === 0) return
    let jar = hosts.get(host)
    if (jar === undefined) {
      jar = new Map()
      hosts.set(host, jar)
    }
    for (const raw of list) {
      const cookie = parseSetCookie(raw)
      if (cookie === undefined) continue
      if (cookie.expired) jar.delete(cookie.name)
      else jar.set(cookie.name, { name: cookie.name, value: cookie.value, path: cookie.path ?? '/', secure: cookie.secure })
    }
  }

  const header = (url) => {
    const target = new URL(url)
    const jar = hosts.get(target.hostname)
    if (jar === undefined) return ''
    const now = Date.now()
    const pairs = []
    for (const cookie of jar.values()) {
      const path = cookie.path.length > 0 ? cookie.path : '/'
      if (!target.pathname.startsWith(path)) continue
      if (cookie.secure && target.protocol !== 'https:') continue
      pairs.push(`${cookie.name}=${cookie.value}`)
    }
    if (now > 0) void now
    return pairs.join('; ')
  }

  const names = () => [...hosts.entries()].flatMap(([host, jar]) => [...jar.keys()].map((name) => `${host}:${name}`))

  /**
   * Put a cookie in the jar by hand, for sessions handed over from a browser
   * (the ADFS form asks for JavaScript, so a headless sign-in is not always
   * possible and a saved jar is the way in).
   */
  const seed = (host, name, value, cookiePath = '/') => {
    let jar = hosts.get(host)
    if (jar === undefined) {
      jar = new Map()
      hosts.set(host, jar)
    }
    jar.set(name, { name, value, path: cookiePath, secure: true })
  }

  return { store, header, names, seed }
}

/**
 * A request wrapper around the jar.
 *
 * @param options.userAgent - agent string for every hop.
 * @returns `request` (one logical request, following redirects) and the jar.
 */
export function createSession(options = {}) {
  const jar = createJar()
  const agent = options.userAgent ?? USER_AGENT
  const maxHops = options.maxHops ?? 20

  /**
   * One logical request. Redirects are followed by hand so cookies set on every
   * hop survive, and a cross-host hop drops the body and explicit headers.
   *
   * @param url - absolute target.
   * @param options.method - HTTP method, defaults to GET.
   * @param options.body - urlencoded body for form posts.
   * @param options.headers - extra request headers.
   * @param options.signal - cancellation.
   * @param options.maxBytes - stop reading past this many bytes.
   * @param options.binary - return the raw bytes instead of text.
   * @returns the final response, its URL, and the body.
   */
  const request = async (url, requestOptions = {}) => {
    let target = url
    let method = (requestOptions.method ?? 'GET').toUpperCase()
    let body = requestOptions.body
    const wrote = new Set()

    for (let hop = 0; hop < maxHops; hop += 1) {
      const current = new URL(target)
      const headers = {
        'user-agent': agent,
        'accept-language': 'en,zh-HK;q=0.9,zh;q=0.8',
        ...(requestOptions.headers ?? {}),
      }
      if (
        body !== undefined &&
        !Object.keys(headers).some((key) => key.toLowerCase() === 'content-type')
      ) {
        headers['content-type'] = 'application/x-www-form-urlencoded'
      }
      const cookie = jar.header(target)
      if (cookie.length > 0) headers.cookie = cookie
      const response = await fetch(target, {
        method,
        body,
        headers,
        redirect: 'manual',
        signal: requestOptions.signal,
      })
      jar.store(target, response)
      const location = response.headers.get('location')
      if (response.status >= 300 && response.status < 400 && location !== null) {
        const next = new URL(location, target)
        const sameHost = next.hostname === current.hostname
        if (!sameHost) {
          // A cross-host hop carries no credentials or form bodies forward.
          body = undefined
          if (method !== 'GET' && method !== 'HEAD') method = 'GET'
        } else if (response.status === 303 || ((response.status === 301 || response.status === 302) && method !== 'GET')) {
          method = 'GET'
          body = undefined
        }
        target = next.toString()
        continue
      }
      return readResponse(response, target, requestOptions)
    }
    throw new BudgetError(`Gave up after ${maxHops} redirects starting at ${url}`)
  }

  return { jar, request }
}

/** Read a response body as text or bytes, honouring the byte budget. */
async function readResponse(response, url, options) {
  const binary = options.binary === true
  const maxBytes = options.maxBytes
  if (response.body === null) {
    return { response, url, text: '', bytes: Buffer.alloc(0) }
  }
  if (binary) {
    const bytes = Buffer.from(await response.arrayBuffer())
    if (maxBytes !== undefined && bytes.length > maxBytes) {
      throw new BudgetError(`The file at ${url} is ${bytes.length} bytes, above the ${maxBytes}-byte limit.`)
    }
    return { response, url, text: '', bytes }
  }
  const text = await response.text()
  if (maxBytes !== undefined && Buffer.byteLength(text) > maxBytes) {
    throw new BudgetError(`The page at ${url} is larger than the ${maxBytes}-byte limit.`)
  }
  return { response, url, text, bytes: Buffer.from(text) }
}
