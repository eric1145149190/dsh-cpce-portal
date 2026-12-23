import test from 'node:test'
import assert from 'node:assert/strict'

import {
  PortalBlackboardHttp,
  capturedBlackboardToolNames,
  getActiveBlackboardClient,
  registerBlackboardTools,
  runWithBlackboardClient,
} from '../vendor/blackboard-mcp/portal-integration.js'
import { BlackboardClient } from '../vendor/blackboard-mcp/dist/client/index.js'
import { BlackboardError } from '../vendor/blackboard-mcp/dist/lib/errors.js'
import { LoginRejectedError } from '../lms/lib/http.js'

const settings = {
  baseUrl: 'https://lms.example.test',
  timeoutMs: 20000,
  maxFileBytes: 1024 * 1024,
  materialsDir: 'lms-materials',
  sessionTtlMs: 600000,
}

const response = (status, body) => ({
  response: new Response(body, { status, headers: { 'content-type': 'application/json' } }),
  url: 'https://lms.example.test/learn/api/v1/x',
  text: body,
  bytes: Buffer.from(body),
})

function fakeHttpSession(handler, cookieHeader = '') {
  const calls = []
  return {
    calls,
    jar: { header: () => cookieHeader },
    request: async (url, options) => {
      calls.push({ url: String(url), options })
      return handler(String(url), options)
    },
  }
}

test('the vendored bridge registers 31 native bb_* tools with JSON-Schema parameters', () => {
  const names = capturedBlackboardToolNames()
  assert.equal(names.length, 31)

  const registered = new Map()
  registerBlackboardTools({ tools: { register: (definition) => registered.set(definition.name, definition) } }, settings)
  assert.equal(registered.size, 31)
  assert.deepEqual([...registered.keys()].sort(), [...new Set(names)].sort())

  for (const [name, tool] of registered) {
    assert.equal(tool.parameters.type, 'object', name)
    assert.ok(tool.parameters.properties.username, `${name} should accept one-shot credentials`)
    assert.ok(tool.parameters.properties.password, `${name} should accept one-shot credentials`)
    assert.equal(typeof tool.execute, 'function')
  }
  assert.deepEqual(registered.get('bb_get_content').parameters.required, ['courseId', 'contentId'])
})

test('the adapter sends the BbRouter XSRF token on read-only POST/PUT operations', async () => {
  const router = encodeURIComponent('expires:1,id:2,signature:3,xsrf:tok%2B123,extra:4')
  const raw = fakeHttpSession(() => response(200, '{"ok":true}'), `BbRouter=${router}; other=1`)
  const http = new PortalBlackboardHttp(raw, settings, undefined, { allowWrites: false })

  assert.equal(http.xsrfToken(), 'tok+123')
  assert.deepEqual(await http.json({ path: '/learn/api/v1/users/me' }), { ok: true })
  assert.equal(raw.calls[0].url, 'https://lms.example.test/learn/api/v1/users/me')
  assert.equal(raw.calls[0].options.method, 'GET')
  assert.equal(raw.calls[0].options.binary, true)

  await http.request({ method: 'PUT', path: '/learn/api/v1/utilities/batch', body: [], forceAllowWrite: true })
  const sent = raw.calls[1].options
  assert.equal(sent.method, 'PUT')
  assert.equal(sent.body, '[]')
  assert.equal(sent.headers['x-blackboard-xsrf'], 'tok+123')
  assert.equal(sent.headers.origin, settings.baseUrl)
  assert.equal(sent.headers['content-type'], 'application/json')
})

test('the adapter keeps the read-only gate, but the batch endpoint remains whitelisted', async () => {
  const raw = fakeHttpSession(() => response(200, '[]'))
  const http = new PortalBlackboardHttp(raw, settings, undefined, { allowWrites: false })
  await assert.rejects(
    () => http.request({ method: 'POST', path: '/learn/api/v1/streams/ultra', body: {} }),
    (error) => error instanceof BlackboardError && error.code === 'FORBIDDEN',
  )
  assert.equal(raw.calls.length, 0, 'write refusal must happen before any network call')

  await http.request({ method: 'PUT', path: '/learn/api/v1/utilities/batch', body: [], forceAllowWrite: true })
  assert.equal(raw.calls.length, 1)
})

test('a 403 CSRF refusal is not mistaken for an expired sign-in, while a 401 is', async () => {
  const csrf = fakeHttpSession(() =>
    response(403, '{"status":403,"message":"This request is not associated with a valid session."}'),
  )
  const http = new PortalBlackboardHttp(csrf, settings, undefined, { allowWrites: false })
  await assert.rejects(
    () => http.json({ path: '/learn/api/v1/streams/ultra' }),
    (error) => error instanceof BlackboardError && error.code === 'FORBIDDEN' && !(error instanceof LoginRejectedError),
  )

  const expired = fakeHttpSession(() => response(401, '{"message":"Unauthorized"}'))
  const http2 = new PortalBlackboardHttp(expired, settings, undefined, { allowWrites: false })
  await assert.rejects(() => http2.json({ path: '/learn/api/v1/users/me' }), (error) => error instanceof LoginRejectedError)

  const html = fakeHttpSession(() => response(200, '<html>sign in</html>'))
  const http3 = new PortalBlackboardHttp(html, settings, undefined, { allowWrites: false })
  await assert.rejects(() => http3.json({ path: '/learn/api/v1/users/me' }), (error) => error instanceof LoginRejectedError)
})

test('not-found responses stay distinguishable for callers that opt into them', async () => {
  const raw = fakeHttpSession(() => response(404, '{"message":"no grade"}'))
  const http = new PortalBlackboardHttp(raw, settings, undefined, { allowWrites: false })
  const allowed = await http.request({ path: '/learn/api/v1/none', allowNotFound: true })
  assert.equal(allowed.status, 404)
  await assert.rejects(
    () => http.request({ path: '/learn/api/v1/none' }),
    (error) => error instanceof BlackboardError && error.code === 'NOT_FOUND',
  )

  const outside = new PortalBlackboardHttp(raw, settings, undefined, { allowWrites: false })
  assert.throws(() => outside.resolve('https://evil.example/steal'), /Refusing to send the session/u)
})

test('the per-call client is bound through AsyncLocalStorage', async () => {
  assert.throws(() => getActiveBlackboardClient(), /outside a CPCE Portal tool call/u)
  const token = { id: 'bound-client' }
  const seen = await runWithBlackboardClient(token, async () => getActiveBlackboardClient())
  assert.equal(seen, token)
  assert.equal(getActiveBlackboardClient.length, 0)
})

test('bb_todo splits CPCE 44-day windows into <=14-day slices and dedupes', async () => {
  const queries = []
  const http = {
    json: async ({ path, query }) => {
      assert.match(path, /studentItems/u)
      queries.push(query)
      return {
        overdueItems: [{ title: 'Same task', dueDate: '2026-01-02T00:00:00.000Z', column: { id: '_c1_1', courseId: '_x_1' } }],
        dueTodayItems: [],
        futureDueItems: [],
      }
    },
  }
  const client = new BlackboardClient(http, { pageSize: 50 })
  const items = await client.listTodo({ since: '2026-01-01T00:00:00.000Z', until: '2026-02-14T00:00:00.000Z' })
  assert.equal(queries.length, 4)
  for (const query of queries) {
    assert.ok(Date.parse(query.until) - Date.parse(query.since) <= 14 * 86400000)
  }
  assert.equal(items.length, 1, 'the overlapping task must not be counted twice')
  assert.equal(items[0]._bucket, 'overdue')
})

test('bb_get_grade_detail falls back to the course-wide grade list on CPCE no-grade 404s', async () => {
  const client = new BlackboardClient(
    {
      json: async ({ path }) => {
        if (path.includes('/gradebook/columns/')) {
          throw new BlackboardError('NOT_FOUND', 'specified user has no grade for this column', { status: 404 })
        }
        return {
          results: [
            { columnId: '_c1_1', status: 'NEEDS_GRADING', userId: '_me_1' },
            { columnId: '_c2_1', status: 'NEEDS_GRADING', userId: '_me_1' },
          ],
          paging: { nextPage: '' },
        }
      },
    },
    { pageSize: 50 },
  )
  const rows = await client.getColumnGrades('_course_1', '_c1_1', '_me_1')
  assert.equal(rows.length, 1)
  assert.equal(rows[0].columnId, '_c1_1')
})
