/**
 * Authenticated access to CPCE Blackboard Learn through the SAML sign-in chain:
 * Blackboard → auth-saml → ADFS → back to Blackboard.
 *
 * A successful sign-in lands on `https://lms.cpce-polyu.edu.hk/ultra` with the
 * Blackboard session cookie set; the REST API under `/learn/api/public/v1/` is
 * then used with those cookies.
 * @module cpce-lms/auth
 */

import { USER_AGENT } from './shared.js'
import { accountOf } from './settings.js'
import { createSession, LoginRejectedError } from './http.js'
import { signIn as sharedSignIn } from '../../vendor/cpce-core/auth.js'

/**
 * Sign in to Blackboard through the SAML chain.
 *
 * @param settings - resolved configuration.
 * @param account - the account string to submit, prefix and suffix already applied.
 * @param password - the stored password.
 * @param signal - cancellation signal.
 * @returns the authenticated session and the final landing document.
 */
export async function signIn(settings, account, password, signal) {
  const session = createSession({ userAgent: USER_AGENT })
  return sharedSignIn({
    session,
    startUrl: `${settings.baseUrl}${settings.loginPath}`,
    account,
    password,
    signal,
    maxBytes: 10 * 1024 * 1024,
    selectStudentDomain: true,
    product: 'Blackboard',
    ErrorClass: LoginRejectedError,
  })
}

/**
 * Verify that a session can call the authenticated REST API.
 *
 * @returns the `/users/me` body when authenticated, otherwise `undefined`.
 */
export async function probeUser(session, settings, signal) {
  const landing = await session.request(`${settings.baseUrl}/learn/api/public/v1/users/me`, {
    headers: { accept: 'application/json' },
    signal,
    maxBytes: 1024 * 1024,
  })
  if (landing.response.status !== 200) return undefined
  try {
    return JSON.parse(landing.text)
  } catch {
    return undefined
  }
}

/** Live sessions keyed by target and account, with the moment they go stale. */
const sessionCache = new Map()

/**
 * Return a live Blackboard session, signing in only when the cache is empty or
 * stale, and probing the API so a dropped session is replaced transparently.
 *
 * @param settings - resolved configuration.
 * @param credentials - the pair to sign in with when a sign-in is needed.
 * @param signal - cancellation signal.
 * @param options.force - ignore the cache and sign in again.
 * @returns the session, account, and authenticated user.
 */
export async function openSession(settings, credentials, signal, options = {}) {
  const account = accountOf(settings, credentials.username)
  const key = `${settings.baseUrl}|${account}`

  const cached = sessionCache.get(key)
  if (options.force !== true && cached !== undefined && cached.expiresAt > Date.now()) {
    const user = await probeUser(cached.session, settings, signal)
    if (user !== undefined) {
      return { session: cached.session, account, user, reused: true }
    }
    // The cached session no longer answers: fall through and sign in again.
  }

  const { session, html, url } = await signIn(settings, account, credentials.password, signal)
  const user = await probeUser(session, settings, signal)
  if (user === undefined) {
    throw new LoginRejectedError(
      `Sign-in completed at ${url} but the Blackboard REST API did not answer with a user; the session may not be usable.`,
    )
  }
  sessionCache.set(key, { session, expiresAt: Date.now() + settings.sessionTtlMs })
  return { session, account, user, reused: false }
}

/**
 * Run one authenticated operation, re-signing in once if the session dropped
 * mid-flight (the REST API returns a 401 redirect to the login page).
 *
 * @param settings - resolved configuration.
 * @param credentials - the pair to sign in with, already resolved for this call.
 * @param signal - cancellation signal.
 * @param run - operation receiving a live session.
 * @returns whatever `run` returns.
 */
export async function withSession(settings, credentials, signal, run) {
  try {
    const { session } = await openSession(settings, credentials, signal)
    return await run(session)
  } catch (error) {
    if (!(error instanceof LoginRejectedError)) throw error
    sessionCache.clear()
    const { session } = await openSession(settings, credentials, signal, { force: true })
    return await run(session)
  }
}
