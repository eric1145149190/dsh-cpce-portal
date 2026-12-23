/**
 * Shared SAML/ADFS sign-in flow for CPCE services.
 *
 * The caller supplies a session object (`request(url, options)` returning the
 * final response, its URL, and optionally its text) so the library proxy and
 * Blackboard can keep their own cookie/persistence rules while sharing the
 * form-following and credential-submission logic.
 */

import { autoForm, formBody, loginForm } from './forms.js'

async function landingText(landing) {
  if (typeof landing?.text === 'string') return landing.text
  if (landing?.response && typeof landing.response.text === 'function') {
    return await landing.response.text()
  }
  return ''
}

/** Strip secrets and collapse visible text from a login error page. */
function visibleError(html, account, password) {
  const title = (html.match(/<title[^>]*>([\s\S]*?)<\/title>/iu)?.[1] ?? '').replace(/\s+/gu, ' ').trim()
  const visible = String(html)
    .replace(/<(script|style)[\s\S]*?<\/\1>/giu, ' ')
    .replace(/<[^>]*>/gu, ' ')
    .replace(/&nbsp;/gu, ' ')
    .replace(/\s+/gu, ' ')
    .trim()
  const scrub = (text) =>
    [account, password].reduce(
      (out, secret) => (secret.length >= 3 ? out.split(secret).join('[redacted]') : out),
      String(text),
    )
  return { title: scrub(title), visible: scrub(visible) }
}

/** Submit hidden auto-submit forms until the page stops offering one. */
async function followAutoForms(session, html, url, options) {
  let currentHtml = html
  let currentUrl = url
  for (let step = 0; step < (options.maxSteps ?? 6); step += 1) {
    const form = autoForm(currentHtml)
    if (form === undefined) break
    const landing = await session.request(new URL(form.action, currentUrl).toString(), {
      method: 'POST',
      body: formBody(form),
      signal: options.signal,
      maxBytes: options.maxBytes,
    })
    currentHtml = await landingText(landing)
    currentUrl = landing.url
  }
  return { html: currentHtml, url: currentUrl }
}

/**
 * Run one SAML/ADFS sign-in.
 *
 * @param options.session - cookie-aware request wrapper.
 * @param options.startUrl - page that begins the SSO dance.
 * @param options.account - account string already carrying any domain prefix/suffix.
 * @param options.password - stored password.
 * @param options.signal - cancellation signal.
 * @param options.maxBytes - optional body budget for the session implementation.
 * @param options.maxSteps - how many hidden auto-submit forms to follow (default 6).
 * @param options.selectStudentDomain - select the student radio on ADFS forms.
 * @param options.ErrorClass - error type used for a rejected sign-in.
 * @param options.product - shown in the rejection message.
 */
export async function signIn({
  session,
  startUrl,
  account,
  password,
  signal,
  maxBytes,
  maxSteps = 6,
  selectStudentDomain = false,
  ErrorClass = Error,
  product = 'CPCE',
}) {
  let landing = await session.request(startUrl, { signal, maxBytes })
  let html = await landingText(landing)
  let url = landing.url

  ;({ html, url } = await followAutoForms(session, html, url, { signal, maxBytes, maxSteps }))

  const form = loginForm(html)
  if (form === undefined) {
    throw new ErrorClass(
      `No sign-in form at ${url}; the site may accept anonymous access or changed its flow.`,
    )
  }

  const overrides = {}
  let sawPassword = false
  for (const input of form.inputs) {
    if (input.type === 'password') {
      overrides[input.name] = password
      sawPassword = true
    } else if (/user(name)?|email|login/iu.test(input.name)) {
      overrides[input.name] = account
    }
  }
  if (!sawPassword) throw new ErrorClass(`The sign-in form at ${url} did not expose a password field.`)

  if (selectStudentDomain) {
    // ADFS 用单选按钮区分职工域与学生域，哪个都没选（或两个都发）都会被判登录失败。
    const domains = form.inputs.filter((input) => input.type === 'radio' && /domain/iu.test(input.name))
    if (domains.length > 0) {
      const wantStudent = /s$/iu.test(String(account).trim())
      const pick =
        domains.find((input) => /student/iu.test(`${input.value}${input.name}`) === wantStudent) ?? domains[0]
      overrides[pick.name] = pick.value
    }
  }

  landing = await session.request(new URL(form.action, url).toString(), {
    method: 'POST',
    body: formBody(form, overrides),
    signal,
    maxBytes,
  })
  html = await landingText(landing)
  url = landing.url

  ;({ html, url } = await followAutoForms(session, html, url, { signal, maxBytes, maxSteps }))

  if (loginForm(html) !== undefined) {
    const error = visibleError(html, account, password)
    throw new ErrorClass(
      `${product} rejected the sign-in. ADFS answered at ${url} — title "${error.title}", text: ${error.visible.slice(0, 400)}`,
    )
  }

  return { session, html, url }
}
