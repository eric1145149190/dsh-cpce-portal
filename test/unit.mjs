import test from 'node:test'
import assert from 'node:assert/strict'
import { autoSubmitForm, looseFormBody, parseLooseForms } from '../lib/portal-forms.js'
import { occurrencesOf, parseDateKey, renderResults, renderTimetable } from '../lib/myspeed.js'
import { clipText, emailOf, htmlToText, sendMessage } from '../lib/webmail.js'
import { registerWebmailTools } from '../tools/webmail.js'

const settings = {
  webmailTokenUrl: 'https://login.example.test/token',
  webmailApiBase: 'https://outlook.example.test/api/v2.0',
  webmailClientId: 'test-client',
  webmailScope: 'test-scope offline_access',
  emailDomain: 'common.cpce-polyu.edu.hk',
  webmailMaxBytes: 1024 * 1024,
  portalDir: 'portal-materials',
  timeoutMs: 20000,
  sessionTtlMs: 600000,
  maxResults: 25,
}

test('loose parser recognises the unquoted PolyU myForm bridge', () => {
  const html = '<form name="myForm" id="myForm" action=https://www48.polyu.edu.hk/myspeed_new/ method="POST"><input name="data" value=abc.def.ghi /><input type="submit" value="Submit" /></form>'
  const form = autoSubmitForm(html)
  assert.ok(form)
  assert.equal(form.action, 'https://www48.polyu.edu.hk/myspeed_new/')
  assert.equal(looseFormBody(form), 'data=abc.def.ghi')
  assert.equal(parseLooseForms(html).length, 1)
})

test('loose parser still recognises a SAML hidden auto-post form', () => {
  const html = '<form method="POST" action="https://rapidauth.example/SAML2/POST"><input type="hidden" name="SAMLResponse" value="x" /><input type="submit" value="Submit" /></form>'
  const form = autoSubmitForm(html)
  assert.ok(form)
  assert.match(looseFormBody(form), /SAMLResponse=x/)
})

test('timetable expansion honours weekday, week range and alternating weeks', () => {
  const entry = {
    startDate: Date.UTC(2026, 8, 7) - 8 * 3600 * 1000,
    endDate: Date.UTC(2026, 10, 29) - 8 * 3600 * 1000,
    startWeek: 1,
    endWeek: 7,
    forEveryNumberOfWeek: 2,
    isMonday: 'Y',
    isTuesday: 'N',
    isWednesday: 'N',
    isThursday: 'N',
    isFriday: 'N',
    isSaturday: 'N',
    isSunday: 'N',
  }
  const dates = occurrencesOf(entry, parseDateKey('2026-09-01'), parseDateKey('2026-10-31')).map((item) => item.date)
  assert.deepEqual(dates, ['2026-09-07', '2026-09-21', '2026-10-05', '2026-10-19'])
})

test('weekly timetable renderer includes the module slot and date bounds', () => {
  const text = renderTimetable({
    academicYearSem: 'Semester 1, 2026/27',
    results: [{
      subjectCode: 'SEHS3315',
      subjectTitle: 'MATERIAL SCIENCE',
      displayActivity: 'Lecture',
      subjectGroup: 'A05',
      startTime: '1200',
      endTime: '1500',
      venue: 'S803',
      campus: 'WK',
      isFriday: 'Y',
      startWeek: 1,
      endWeek: 11,
      forEveryNumberOfWeek: 1,
      startDate: Date.UTC(2026, 8, 11) - 8 * 3600 * 1000,
      endDate: Date.UTC(2026, 10, 20) - 8 * 3600 * 1000,
    }],
  })
  assert.match(text, /Semester 1, 2026\/27/)
  assert.match(text, /Fri 12:00–15:00 \| SEHS3315 MATERIAL SCIENCE \| Lecture \(A05\) \| S803 \(WK\)/)
  assert.match(text, /weeks 1–11/)
  assert.match(text, /2026-09-11 → 2026-11-20/)
})

test('mail formatting helpers behave on HTML and long text', () => {
  assert.equal(htmlToText('<p>Hello&nbsp;<b>there</b></p><p>Next line</p>'), 'Hello there\nNext line')
  assert.equal(emailOf(settings, { username: '12345678s' }), '12345678s@common.cpce-polyu.edu.hk')
  assert.equal(emailOf(settings, { username: '12345678s@common.cpce-polyu.edu.hk' }), '12345678s@common.cpce-polyu.edu.hk')
  assert.match(clipText('a\nb\nc', 3), /truncated/)
})

test('a My.SPEED 403 says directly that the school has not opened results access', () => {
  const denied = { error: { status: 403, reason: 'You are not authorised to access this function.' } }
  const text = renderResults({ current: denied, overall: denied, full: undefined })
  assert.match(text, /not open yet/i)
  assert.match(text, /school has not opened results access to students/i)
  assert.doesNotMatch(text, /usually means|Registry has not released/i)
})

test('sendMessage posts the documented Outlook sendmail envelope and respects confirmation at tool level', async () => {
  const realFetch = globalThis.fetch
  const calls = []
  globalThis.fetch = async (url, init = {}) => {
    calls.push({ url: String(url), init })
    if (String(url) === settings.webmailTokenUrl) {
      return new Response(JSON.stringify({ access_token: 'test-token', expires_in: 3600 }), { status: 200, headers: { 'content-type': 'application/json' } })
    }
    if (String(url) === `${settings.webmailApiBase}/me/sendmail`) return new Response('', { status: 202 })
    throw new Error(`unexpected fetch ${url}`)
  }
  try {
    const credentials = { username: 'unit-test-student', password: 'unit-test-password' }
    const result = await sendMessage(undefined, {}, settings, credentials, new AbortController().signal, {
      to: ['student@example.test'],
      cc: ['copy@example.test'],
      subject: 'Unit test subject',
      text: 'Unit test body',
    })
    assert.deepEqual(result.to, ['student@example.test'])
    assert.equal(result.cc[0], 'copy@example.test')
    const sendCall = calls.find((call) => call.url.endsWith('/me/sendmail'))
    assert.ok(sendCall)
    assert.equal(sendCall.init.method, 'POST')
    assert.equal(sendCall.init.headers.authorization, 'Bearer test-token')
    const body = JSON.parse(sendCall.init.body)
    assert.equal(body.SaveToSentItems, true)
    assert.equal(body.Message.Subject, 'Unit test subject')
    assert.deepEqual(body.Message.Body, { ContentType: 'Text', Content: 'Unit test body' })
    assert.equal(body.Message.ToRecipients[0].EmailAddress.Address, 'student@example.test')
    assert.equal(body.Message.CcRecipients[0].EmailAddress.Address, 'copy@example.test')

    const registered = new Map()
    registerWebmailTools({ tools: { register: (definition) => registered.set(definition.name, definition) } }, settings)
    const sendTool = registered.get('webmail_send')
    assert.ok(sendTool)
    const before = calls.length
    await assert.rejects(
      () => sendTool.execute({ to: ['student@example.test'], subject: 'no', text: 'no', confirmed: false }, {}),
      /confirmed=true/,
    )
    assert.equal(calls.length, before, 'guard must refuse before any network call')
  } finally {
    globalThis.fetch = realFetch
  }
})
