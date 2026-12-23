/**
 * Authenticated access through the library proxy: EZproxy → SAML → ADFS.
 * Sessions are cached per account for a short TTL so a burst of exam lookups
 * does not replay the whole sign-in dance each time.
 * @module cpce-library/session
 */

import { chmod, mkdir, readFile, writeFile } from 'node:fs/promises'
import { homedir } from 'node:os'
import { dirname, join } from 'node:path'
import { USER_AGENT } from './shared.js'
import { signIn as sharedSignIn } from '../vendor/cpce-core/auth.js'

/** The proxy sent us back to its login page, so the cached session is dead. */
export class SessionExpiredError extends Error {
  constructor(url) {
    super(`The library proxy session expired (redirected to ${url}).`)
    this.name = 'SessionExpiredError'
  }
}

/** Whether a URL is the proxy's sign-in page rather than content. */
export function isLoginRedirect(url) {
  return /(?:login\.libproxy|\/login\?qurl=)/iu.test(String(url ?? ''))
}

/** A cookie jar plus a request wrapper, because fetch keeps no cookies itself. */
export function createSession(initial = []) {
  const jar = new Map()
  const hosts = new Map()
  for (const cookie of initial) {
    if (typeof cookie?.name !== 'string' || typeof cookie?.value !== 'string') continue
    jar.set(cookie.name, cookie.value)
    if (typeof cookie.host === 'string') hosts.set(cookie.name, cookie.host)
  }
  const cookieHeader = () => [...jar.entries()].map(([name, value]) => `${name}=${value}`).join('; ')

  const remember = (response, requestUrl) => {
    const list =
      typeof response.headers.getSetCookie === 'function'
        ? response.headers.getSetCookie()
        : [response.headers.get('set-cookie')].filter((entry) => entry !== null)
    let host = ''
    try {
      host = new URL(requestUrl).hostname
    } catch {
      host = ''
    }
    for (const raw of list) {
      const pair = raw.split(';')[0] ?? ''
      const equals = pair.indexOf('=')
      if (equals > 0) {
        const name = pair.slice(0, equals).trim()
        jar.set(name, pair.slice(equals + 1).trim())
        if (host.length > 0) hosts.set(name, host)
      }
    }
  }

  /** One logical request: follow redirects by hand so cookies survive every hop. */
  const request = async (url, options = {}) => {
    let target = url
    let method = options.method ?? 'GET'
    let body = options.body
    for (let hop = 0; hop < 12; hop += 1) {
      const headers = { 'user-agent': USER_AGENT, 'accept-language': 'en', ...options.headers }
      if (body !== undefined) headers['content-type'] = 'application/x-www-form-urlencoded'
      const cookie = cookieHeader()
      if (cookie.length > 0) headers.cookie = cookie
      const response = await fetch(target, {
        method,
        body,
        headers,
        redirect: 'manual',
        signal: options.signal,
      })
      remember(response, target)
      const location = response.headers.get('location')
      if (response.status >= 300 && response.status < 400 && location !== null) {
        target = new URL(location, target).toString()
        if (response.status === 303 || ((response.status === 301 || response.status === 302) && method !== 'GET')) {
          method = 'GET'
          body = undefined
        }
        continue
      }
      return { response, url: target }
    }
    throw new Error(`Gave up after 12 redirects starting at ${url}`)
  }

  return {
    jar,
    request,
    /**
     * Cookies set by one host, so only the proxy's own cookies are persisted.
     *
     * @param hostSuffix - for example `libproxy.cpce-polyu.edu.hk`.
     * @returns `{ name, value, host }` entries.
     */
    cookiesOf(hostSuffix) {
      const out = []
      for (const [name, value] of jar) {
        const host = hosts.get(name) ?? ''
        if (host.endsWith(hostSuffix)) out.push({ name, value, host })
      }
      return out
    },
  }
}

/**
 * Sign in to the library proxy.
 *
 * @param settings - resolved configuration.
 * @param account - the account string to submit, prefix and suffix already applied.
 * @param password - the stored password.
 * @param targetUrl - proxied URL that starts the flow.
 * @param signal - cancellation and timeout signal.
 * @returns the authenticated session and the document it landed on.
 */
export async function signIn(settings, account, password, targetUrl, signal) {
  const session = createSession()
  return sharedSignIn({
    session,
    startUrl: targetUrl,
    account,
    password,
    signal,
    product: 'CPCE library',
    ErrorClass: Error,
  })
}

/** Live sessions keyed by target and account, with the moment they go stale. */
const sessionCache = new Map()

/** The account string actually submitted to ADFS. */
export function accountOf(settings, username) {
  const suffix = settings.usernameSuffix.length > 0 ? `@${settings.usernameSuffix}` : ''
  return `${settings.usernamePrefix}${username}${suffix}`
}

/** Cookies from this host are the ones worth persisting. */
const PERSIST_HOST = 'libproxy.cpce-polyu.edu.hk'

/** Where the proxy session is remembered between DSH runs. */
function sessionFile() {
  const home = process.env.DSH_HOME ?? join(homedir(), '.dsh')
  return join(home, 'library-session.json')
}

/** How long a persisted session may be offered before a fresh sign-in. */
function persistTtl(settings) {
  return Number(settings.persistTtlMs) > 0 ? Number(settings.persistTtlMs) : 8 * 60 * 60 * 1000
}

/** Read a persisted session for this key, or undefined. */
async function loadPersisted(key) {
  try {
    const raw = JSON.parse(await readFile(sessionFile(), 'utf8'))
    if (raw?.key !== key) return undefined
    if (!(Number(raw.expiresAt) > Date.now())) return undefined
    return createSession(Array.isArray(raw.cookies) ? raw.cookies : [])
  } catch {
    return undefined
  }
}

/** Persist the proxy's own cookies so a restarted DSH does not re-sign-in. */
async function persistSession(key, account, session, settings) {
  if (settings.persistSession === false) return
  try {
    const cookies = session.cookiesOf(PERSIST_HOST)
    if (cookies.length === 0) return
    const file = sessionFile()
    await mkdir(dirname(file), { recursive: true })
    await writeFile(
      file,
      `${JSON.stringify(
        {
          key,
          account,
          cookies,
          savedAt: new Date().toISOString(),
          expiresAt: Date.now() + persistTtl(settings),
        },
        null,
        2,
      )}\n`,
      { mode: 0o600 },
    )
    await chmod(file, 0o600).catch(() => {})
  } catch {
    // Persistence is best-effort; a failure never blocks the sign-in.
  }
}

/**
 * Return a live proxy session, signing in only when the cache is empty or stale.
 *
 * @param settings - resolved configuration.
 * @param credentials - the pair to sign in with when a sign-in is needed.
 * @param signal - cancellation and timeout signal.
 * @param options.force - ignore the cache and sign in again.
 * @returns the session and whether it came from the cache.
 */
export async function openSession(settings, credentials, signal, options = {}) {
  const account = accountOf(settings, credentials.username)
  const key = `${settings.examUrl}|${account}`

  const cached = sessionCache.get(key)
  if (options.force !== true && cached !== undefined && cached.expiresAt > Date.now()) {
    return { session: cached.session, account, reused: true }
  }

  if (options.force !== true) {
    const restored = await loadPersisted(key)
    if (restored !== undefined) {
      sessionCache.set(key, { session: restored, expiresAt: Date.now() + settings.sessionTtlMs })
      return { session: restored, account, reused: true, restored: true }
    }
  }

  const { session, html, url } = await signIn(
    settings,
    account,
    credentials.password,
    settings.examUrl,
    signal,
  )
  sessionCache.set(key, { session, expiresAt: Date.now() + settings.sessionTtlMs })
  await persistSession(key, account, session, settings)
  return { session, account, reused: false, landing: { html, url } }
}

/**
 * Run one authenticated operation, re-signing in once if the proxy dropped the
 * cached session mid-flight.
 *
 * @param settings - resolved configuration.
 * @param credentials - the pair to sign in with, already resolved for this call.
 * @param signal - cancellation and timeout signal.
 * @param run - operation receiving a live session.
 * @returns whatever `run` returns.
 */
export async function withSession(settings, credentials, signal, run) {
  try {
    const { session } = await openSession(settings, credentials, signal)
    return await run(session)
  } catch (error) {
    if (!(error instanceof SessionExpiredError)) throw error
    sessionCache.clear()
    const { session } = await openSession(settings, credentials, signal, { force: true })
    return await run(session)
  }
}
