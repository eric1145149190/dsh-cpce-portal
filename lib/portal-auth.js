/**
 * Portal SSO and My.SPEED sessions.
 *
 * Both start at the CPCE ADFS. The portal itself is an ordinary SAML SP and
 * reuses the same sign-in helper as the library and Blackboard flows. My.SPEED
 * is reached through CPCE → PolyU Shibboleth and then a JavaScript-submitted
 * `myForm`; the session is kept in memory and never written to disk.
 * @module cpce-portal/auth
 */
import { createSession, LoginRejectedError } from '../lms/lib/http.js'
import { signIn as sharedSignIn } from '../vendor/cpce-core/auth.js'
import { autoSubmitForm, looseFormBody } from './portal-forms.js'

/** One consistent, honest UA for portal requests. */
export const PORTAL_USER_AGENT = 'deepseek-harness-cpce-portal/1.0 (+local plugin)'

/** The portal session cannot be established or was rejected. */
export class PortalSessionError extends Error {
  constructor(message) {
    super(message)
    this.name = 'PortalSessionError'
  }
}

/** My.SPEED dropped the session; the caller may sign in again once. */
export class MySpeedExpiredError extends Error {
  constructor(message = 'The My.SPEED session expired; signing in again is required.') {
    super(message)
    this.name = 'MySpeedExpiredError'
  }
}

/** My.SPEED answered with an explicit application error (for example 403). */
export class MySpeedApiError extends Error {
  constructor(status, reason, code) {
    super(`My.SPEED API error (${status}${code ? ` ${code}` : ''}): ${reason}`)
    this.name = 'MySpeedApiError'
    this.status = status
    this.code = code
    this.reason = reason
  }
}

/** Many API pages return this after the ADFS/Shibboleth session times out. */
function looksLikeSignInPage(html) {
  return /id=["']loginForm["']/iu.test(html) || /name=["']userNameInput["']/iu.test(html)
}

/** The account string submitted to ADFS, prefix and suffix already applied. */
export function accountOf(settings, username) {
  const suffix = settings.usernameSuffix.length > 0 ? `@${settings.usernameSuffix}` : ''
  return `${settings.usernamePrefix}${username}${suffix}`
}

/** Mask the student number so results never echo the full identifier. */
export function maskedAccount(account) {
  const raw = String(account ?? '')
  return raw.length > 4 ? `${raw.slice(0, 2)}***${raw.slice(-2)}` : '***'
}

/** Live CPCE Portal sessions, keyed by portal URL and account. */
const portalSessions = new Map()

/**
 * Sign in to the CPCE Portal through ADFS.
 * @returns the authenticated session and its landing page.
 */
export async function signInPortal(settings, credentials, signal) {
  const account = accountOf(settings, credentials.username)
  const session = createSession({ userAgent: PORTAL_USER_AGENT, maxHops: 30 })
  const landing = await sharedSignIn({
    session,
    startUrl: settings.portalBaseUrl,
    account,
    password: credentials.password,
    signal,
    maxBytes: 8 * 1024 * 1024,
    selectStudentDomain: true,
    product: 'CPCE Portal',
    ErrorClass: LoginRejectedError,
  })
  if (looksLikeSignInPage(landing.html)) {
    throw new PortalSessionError('CPCE Portal returned to its sign-in page after ADFS authentication.')
  }
  return { account, session, html: landing.html, url: landing.url }
}

/**
 * Return a live portal session, signing in only when the cache is empty or stale.
 * @param options.force - ignore the cache and sign in again.
 */
export async function openPortalSession(settings, credentials, signal, options = {}) {
  const account = accountOf(settings, credentials.username)
  const key = `${settings.portalBaseUrl}|${account}`
  const cached = portalSessions.get(key)
  if (options.force !== true && cached !== undefined && cached.expiresAt > Date.now()) {
    return { ...cached, key, account, reused: true }
  }
  const opened = await signInPortal(settings, credentials, signal)
  const entry = {
    ...opened,
    key,
    expiresAt: Date.now() + settings.sessionTtlMs,
    html: opened.html,
    url: opened.url,
  }
  portalSessions.set(key, entry)
  return { ...entry, reused: false }
}

/** Fetch the portal home page and replace a stale cached page if needed. */
export async function getPortalPage(settings, credentials, signal) {
  let entry = await openPortalSession(settings, credentials, signal)
  const read = async (current) => {
    const landing = await current.session.request(settings.portalBaseUrl, {
      signal,
      maxBytes: 8 * 1024 * 1024,
    })
    return { html: landing.text, url: landing.url, status: landing.response.status }
  }
  let page = await read(entry)
  if (looksLikeSignInPage(page.html)) {
    portalSessions.delete(entry.key)
    entry = await openPortalSession(settings, credentials, signal, { force: true })
    page = await read(entry)
    if (looksLikeSignInPage(page.html)) {
      portalSessions.delete(entry.key)
      throw new PortalSessionError('CPCE Portal still shows its sign-in page after signing in again.')
    }
  }
  entry.html = page.html
  entry.url = page.url
  return { ...entry, ...page }
}

/** Run an operation with a portal session, retrying once with a fresh login. */
export async function withPortalSession(settings, credentials, signal, run) {
  try {
    return await run(await openPortalSession(settings, credentials, signal))
  } catch (error) {
    if (!(error instanceof LoginRejectedError) && !(error instanceof PortalSessionError)) throw error
    portalSessions.clear()
    return await run(await openPortalSession(settings, credentials, signal, { force: true }))
  }
}

/** Live My.SPEED sessions, tied to the portal session they were opened with. */
const speedSessions = new Map()

/** Give a My.SPEED session a small `post(endpoint, body, signal)` convenience. */
function decorateSpeed(entry, settings) {
  const decorated = { ...entry }
  decorated.post = (endpoint, body, signal) => mySpeedPost(decorated, settings, endpoint, body, signal)
  return decorated
}

/**
 * Complete the My.SPEED login after the portal sign-in. The Shibboleth
 * auto-post form is followed verbatim; the final HTML form carries a signed
 * `data` token and is submitted with its unquoted action attribute intact.
 */
async function completeMySpeedLogin(session, settings, signal) {
  let landing = await session.request(settings.mySpeedUrl, {
    signal,
    maxBytes: 16 * 1024 * 1024,
  })
  for (let step = 0; step < 10; step += 1) {
    const form = autoSubmitForm(landing.text)
    if (form === undefined) break
    const action = new URL(form.action, landing.url).toString()
    landing = await session.request(action, {
      method: 'POST',
      body: looseFormBody(form),
      signal,
      maxBytes: 16 * 1024 * 1024,
    })
  }
  const finalUrl = String(landing.url)
  const expectedOrigin = new URL(settings.mySpeedUrl).origin
  if (!finalUrl.startsWith(expectedOrigin) || !/Student Portal|myspeed_new\/assets/iu.test(landing.text)) {
    throw new PortalSessionError(
      `My.SPEED did not reach its student portal after signing in (landed on ${finalUrl.split('?')[0]}). ` +
        'The CPCE SSO may have changed its Shibboleth bridge, or the account may not have My.SPEED access.',
    )
  }
  const cookieHeader = session.jar.header(finalUrl)
  const xsrf = cookieHeader.match(/(?:^|;\s*)XSRF-TOKEN=([^;]+)/u)?.[1] ?? ''
  if (xsrf.length === 0) {
    throw new PortalSessionError('My.SPEED loaded but did not set its XSRF-TOKEN cookie.')
  }
  return { session, xsrf, url: finalUrl, html: landing.text }
}

/**
 * Return an authenticated My.SPEED session, opening the portal first when needed.
 * @param options.force - ignore both caches and perform the full sign-in again.
 */
export async function openMySpeedSession(settings, credentials, signal, options = {}) {
  const portal = await openPortalSession(settings, credentials, signal, options)
  const cached = speedSessions.get(portal.account)
  if (
    options.force !== true &&
    cached !== undefined &&
    cached.session === portal.session &&
    cached.expiresAt > Date.now()
  ) {
    return decorateSpeed({ ...cached, reused: true, account: portal.account }, settings)
  }
  const speed = await completeMySpeedLogin(portal.session, settings, signal)
  const entry = {
    ...speed,
    account: portal.account,
    expiresAt: Date.now() + settings.sessionTtlMs,
  }
  speedSessions.set(portal.account, entry)
  return decorateSpeed({ ...entry, reused: false }, settings)
}

/**
 * POST one My.SPEED JSON API. Every endpoint is POST and expects the XSRF cookie
 * in the X-XSRF-TOKEN header; request bodies are JSON (or absent for no-arg calls).
 */
export async function mySpeedPost(speed, settings, endpoint, body, signal) {
  const target = `${settings.mySpeedUrl}${endpoint}`
  const headers = {
    'X-XSRF-TOKEN': speed.xsrf,
    accept: 'application/json',
  }
  if (body !== undefined) headers['content-type'] = 'application/json'
  const landing = await speed.session.request(target, {
    method: 'POST',
    headers,
    body: body === undefined ? undefined : JSON.stringify(body),
    signal,
    maxBytes: 16 * 1024 * 1024,
  })
  const finalUrl = String(landing.url)
  const base = new URL(settings.mySpeedUrl)
  if (
    landing.response.status === 401 ||
    !finalUrl.startsWith(`${base.origin}${base.pathname}`) ||
    looksLikeSignInPage(landing.text)
  ) {
    throw new MySpeedExpiredError()
  }
  let doc
  try {
    doc = JSON.parse(landing.text)
  } catch {
    throw new MySpeedExpiredError('My.SPEED returned a non-JSON page instead of the expected API response.')
  }
  if (landing.response.status >= 400 || (doc !== null && typeof doc === 'object' && doc.error)) {
    const error = doc?.error ?? {}
    throw new MySpeedApiError(
      landing.response.status >= 400 ? landing.response.status : 500,
      String(error.reason ?? 'My.SPEED refused the request.'),
      error.code,
    )
  }
  return doc
}

/**
 * Run an API call with a My.SPEED session, signing in again once if the cached
 * session dropped. Explicit API refusals (403 etc.) are passed to the caller.
 */
export async function withMySpeedSession(settings, credentials, signal, run) {
  let refreshed = false
  for (;;) {
    try {
      const speed = await openMySpeedSession(settings, credentials, signal, { force: refreshed })
      return await run(speed)
    } catch (error) {
      if (refreshed || (!(error instanceof MySpeedExpiredError) && !(error instanceof PortalSessionError))) {
        throw error
      }
      refreshed = true
      portalSessions.clear()
      speedSessions.clear()
    }
  }
}
