/**
 * CPCE Portal integration for the vendored blackboard-mcp tools.
 *
 * Upstream `blackboard-mcp` stores its own browser cookie session on disk and
 * needs `blackboard-mcp auth login` after every few hours. The CPCE Portal
 * plugin already has an auto-renewing, in-memory Blackboard session obtained
 * with the student's stored CPCE account, so this module:
 *
 *   1. adapts that session to the tiny `HttpClient` surface the upstream
 *      `BlackboardClient` expects;
 *   2. binds one client to each tool call with AsyncLocalStorage, so the 31
 *      upstream tool handlers can keep calling `getClient()`;
 *   3. converts their zod input schemas to the JSON Schema shape the DSH tool
 *      registry wants, and registers them as native `bb_*` tools;
 *   4. replaces the upstream `bb_session_status` (which reads the old disk
 *      session) with one backed by the CPCE Portal session.
 *
 * The upstream MIT-licensed runtime is vendored under `dist/`. A handful of
 * small patches (all listed in `CPCE-PATCHES.md`) adapt it to this tenant:
 * `getClient()` delegation and login-retry propagation in `tools/helpers.js`,
 * 14-day `bb_todo` slices / grade fallback / attendance userIds / POST
 * keep-alive in `client/index.js`, role labels in `tools/courses.js`, compact
 * unread counts in `tools/comms.js`, and write-gate wording in `tools/raw.js`.
 */

import { AsyncLocalStorage } from 'node:async_hooks'
import path from 'node:path'

import { z } from 'zod'
import { zodToJsonSchema } from 'zod-to-json-schema'

import { BlackboardClient, displayName } from './dist/client/index.js'
import { BlackboardError } from './dist/lib/errors.js'
import { setLogLevel } from './dist/lib/logger.js'
import { registerAllTools } from './dist/tools/index.js'
import { openSession, probeUser, withSession } from '../../lms/lib/auth.js'
import { resolveCredentials } from '../../lms/lib/credentials.js'
import { LoginRejectedError } from '../../lms/lib/http.js'
import { requestSignal } from '../../lms/lib/shared.js'
import { defineTool, textOutput } from '../../lms/lib/toolkit.js'
import { CREDENTIAL_PARAMS, withGuidance } from '../../lms/tools/common.js'
import { resolveCwd } from '../cpce-core/paths.js'

// The upstream logger writes to stderr; the DSH host is not an MCP stdio pipe,
// but routine "ok" lines would only add noise to the host log.
setLogLevel('silent')

/** Per-tool-call Blackboard client (AsyncLocalStorage keeps parallel calls apart). */
const bridgeContext = new AsyncLocalStorage()

/**
 * The client bound to the currently executing CPCE Portal tool call.
 * This is what the patched upstream `getClient()` returns.
 */
export function getActiveBlackboardClient() {
  const client = bridgeContext.getStore()?.client
  if (client === undefined) {
    throw new Error('A vendored blackboard-mcp handler ran outside a CPCE Portal tool call.')
  }
  return client
}

/** Run `fn` with `client` visible to the upstream `getClient()`. */
export function runWithBlackboardClient(client, fn) {
  return bridgeContext.run({ client }, fn)
}

/** Paths that mean "you were bounced to a sign-in page", whatever the status. */
const LOGIN_PATH_MARKERS = [
  '/webapps/login',
  '/auth-saml/saml/login',
  '/adfs/ls',
  '/login.jsp',
  '/oidcAuth',
]

/** The upstream DefaultHttpClient imposes on outbound requests. */
const DEFAULT_TIMEOUT_MS = 30000

/**
 * Minimal HttpClient-compatible adapter over the portal's lms session.
 *
 * The upstream client only calls `json`, `text`, `bytes` and `request`; the
 * first three are built from `request`. Errors are mostly the upstream
 * BlackboardError taxonomy, with LoginRejectedError used as the sentinel that
 * lets `withSession()` retry once after a fresh CPCE ADFS sign-in.
 */
export class PortalBlackboardHttp {
  constructor(session, settings, signal, config) {
    this.rawSession = session
    this.settings = settings
    this.signal = signal
    this.config = config
    // `BlackboardClient.whoami()` writes this object; persist is a no-op because
    // the session is held in memory by the portal plugin, never on disk.
    this.session = {
      baseUrl: settings.baseUrl,
      user: null,
      userAgent: 'deepseek-harness-cpce-portal/1.0 (+local plugin)',
      persist: async () => {},
    }
    this.inFlight = 0
    this.maxConcurrent = 4
    this.minIntervalMs = 40
    this.lastStart = 0
  }

  allowedHost(hostname) {
    const base = new URL(this.settings.baseUrl).hostname
    return (
      hostname === base ||
      hostname.endsWith('.blackboard.com') ||
      hostname.endsWith('.bbcdn.io') ||
      hostname.endsWith('.cloudfront.net') ||
      hostname.endsWith('.cpce-polyu.edu.hk')
    )
  }

  resolve(urlPath, query) {
    const url = /^https?:\/\//iu.test(urlPath)
      ? new URL(urlPath)
      : new URL(urlPath.startsWith('/') ? urlPath : `/${urlPath}`, this.settings.baseUrl)
    if (!this.allowedHost(url.hostname)) {
      throw new BlackboardError('BAD_INPUT', `Refusing to send the session to ${url.hostname}.`)
    }
    for (const [key, value] of Object.entries(query ?? {})) {
      if (value !== undefined) url.searchParams.set(key, String(value))
    }
    return url
  }

  looksLikeLogin(pathAndQuery) {
    return LOGIN_PATH_MARKERS.some((marker) => pathAndQuery.includes(marker))
  }

  /** The Ultra CSRF double-submit value, read from the live session's cookie jar. */
  xsrfToken() {
    const header = this.rawSession.jar.header(`${this.settings.baseUrl}/ultra`)
    const direct = /(?:^|;\s*)xsrf=([^;]+)/iu.exec(header)
    const decode = (value) => {
      try {
        return decodeURIComponent(value)
      } catch {
        return value
      }
    }
    if (direct !== null) return decode(direct[1])
    // CPCE's tenant stores it inside the BbRouter cookie:
    //   expires:...,id:...,signature:...,xsrf:<token>,...
    const router = /(?:^|;\s*)BbRouter=([^;]+)/iu.exec(header)
    if (router !== null) {
      try {
        const decoded = decodeURIComponent(router[1])
        const match = /(?:^|,)xsrf:([^,]+)/u.exec(decoded)
        if (match !== null) return decode(match[1])
      } catch {
        // Fall through to the empty token below.
      }
    }
    return ''
  }

  /** A small politeness valve so bulk operations do not hammer the tenant. */
  async throttle(fn) {
    while (this.inFlight >= this.maxConcurrent) {
      await new Promise((resolve) => setTimeout(resolve, 20))
    }
    const gap = this.minIntervalMs - (Date.now() - this.lastStart)
    if (gap > 0) await new Promise((resolve) => setTimeout(resolve, gap))
    this.inFlight += 1
    this.lastStart = Date.now()
    try {
      return await fn()
    } finally {
      this.inFlight -= 1
    }
  }

  /**
   * Perform one logical request and return an upstream-shaped response record
   * `{ status, headers, url, body }`, where body exposes text/json/arrayBuffer.
   */
  async request(opts) {
    const url = this.resolve(opts.path, opts.query)
    const method = (opts.method ?? 'GET').toUpperCase()
    if (
      method !== 'GET' &&
      method !== 'HEAD' &&
      !this.config.allowWrites &&
      opts.forceAllowWrite !== true
    ) {
      throw new BlackboardError(
        'FORBIDDEN',
        `Write requests are disabled (${method} ${url.pathname}).`,
        { hint: 'CPCE Portal keeps Blackboard read-only by default; enable allowBlackboardWrites in the plugin config.' },
      )
    }
    const headers = { accept: 'application/json, text/plain, */*', ...(opts.headers ?? {}) }
    if (method !== 'GET' && method !== 'HEAD') {
      const xsrf = this.xsrfToken()
      if (xsrf.length > 0) headers['x-blackboard-xsrf'] = xsrf
      headers.origin ??= this.settings.baseUrl
      headers.referer ??= `${this.settings.baseUrl}/ultra`
    }
    let body = opts.body
    if (
      body !== undefined &&
      typeof body !== 'string' &&
      !(body instanceof Uint8Array) &&
      !(body instanceof FormData) &&
      !(body instanceof URLSearchParams)
    ) {
      body = JSON.stringify(body)
      if (!Object.keys(headers).some((key) => key.toLowerCase() === 'content-type')) {
        headers['content-type'] = 'application/json'
      }
    }
    const timeout = opts.timeoutMs ?? DEFAULT_TIMEOUT_MS
    const signal =
      this.signal === undefined
        ? AbortSignal.timeout(timeout)
        : AbortSignal.any([this.signal, AbortSignal.timeout(timeout)])

    let landing
    try {
      landing = await this.throttle(() =>
        this.rawSession.request(url.toString(), {
          method,
          headers,
          body,
          signal,
          binary: true,
          maxBytes: Math.max(this.settings.maxFileBytes ?? 25 * 1024 * 1024, 25 * 1024 * 1024),
        }),
      )
    } catch (error) {
      if (error?.name === 'TimeoutError' || error?.name === 'AbortError') {
        throw new BlackboardError('NETWORK', `Request to ${url.pathname} timed out.`, {
          hint: 'The tenant may be slow or unreachable. Try again.',
        })
      }
      throw error
    }

    const status = landing.response.status
    if (this.looksLikeLogin(`${new URL(landing.url).pathname}${new URL(landing.url).search}`)) {
      throw new LoginRejectedError('Blackboard redirected the request to its sign-in page.')
    }
    const bytes = landing.bytes ?? Buffer.from(landing.text ?? '', 'utf8')
    const text = bytes.toString('utf8')
    if (status === 401 || status === 403) {
      // A 403 saying "not associated with a valid session" is Blackboard's
      // CSRF response, not an expired sign-in; only 401 / explicit login
      // wording should trigger the CPCE ADFS retry.
      if (status === 401 || /login|authenticat/iu.test(text.slice(0, 2000))) {
        throw new LoginRejectedError('Blackboard rejected the CPCE Portal session.')
      }
      throw new BlackboardError('FORBIDDEN', `Access denied for ${url.pathname}.`, {
        status,
        hint: 'Your account may not have permission for this course or resource.',
        detail: text.slice(0, 400),
      })
    }
    if (status === 404) {
      if (opts.allowNotFound !== true) {
        throw new BlackboardError('NOT_FOUND', `Not found: ${url.pathname}`, { status: 404 })
      }
    } else if (status === 429) {
      throw new BlackboardError('RATE_LIMITED', 'Blackboard is rate limiting this session.', {
        status: 429,
        hint: 'Requests are throttled. Reduce concurrent tool calls if this persists.',
      })
    } else if (status >= 500) {
      throw new BlackboardError('UPSTREAM', `Blackboard returned ${status} for ${url.pathname}.`, { status })
    } else if (status >= 400) {
      throw new BlackboardError('UPSTREAM', `Unexpected ${status} for ${url.pathname}.`, {
        status,
        detail: text.slice(0, 400),
      })
    }

    let consumed = false
    const bodyFacade = {
      async text() {
        consumed = true
        return text
      },
      async json() {
        consumed = true
        return JSON.parse(text)
      },
      async arrayBuffer() {
        consumed = true
        return bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength)
      },
      body: {
        async cancel() {
          consumed = true
        },
      },
    }
    void consumed
    return { status, headers: landing.response.headers, url: landing.url, body: bodyFacade }
  }

  async json(opts) {
    const response = await this.request(opts)
    const text = await response.body.text()
    if (text === '') return undefined
    try {
      return JSON.parse(text)
    } catch {
      if (/<html/iu.test(text)) {
        throw new LoginRejectedError('Blackboard returned an HTML sign-in page instead of JSON.')
      }
      throw new BlackboardError('UPSTREAM', `Expected JSON from ${opts.path}, got something else.`, {
        detail: text.slice(0, 300),
      })
    }
  }

  async text(opts) {
    const response = await this.request(opts)
    return response.body.text()
  }

  async bytes(opts) {
    const response = await this.request(opts)
    return {
      data: Buffer.from(await response.body.arrayBuffer()),
      headers: response.headers,
      url: response.url,
    }
  }

  // Session renewal is owned by CPCE Portal's withSession(); the upstream
  // client's own silent-refresh hook therefore has nothing to do here.
  async tryRefresh() {
    return false
  }
}

/** Build the upstream BlackboardClient config object from portal settings. */
function bridgeConfig(settings, cwd = process.cwd()) {
  return {
    baseUrl: settings.baseUrl,
    label: new URL(settings.baseUrl).hostname,
    pageSize: 50,
    maxDownloadBytes: settings.maxFileBytes ?? 25 * 1024 * 1024,
    downloadDir: path.resolve(cwd, settings.materialsDir, 'blackboard'),
    allowWrites: settings.allowBlackboardWrites === true,
    extraHosts: [],
  }
}

/** One BlackboardClient bound to a live portal lms session and this tool call. */
export function createBridgeClient(session, settings, signal, cwd = process.cwd()) {
  const config = bridgeConfig(settings, cwd)
  const http = new PortalBlackboardHttp(session, settings, signal, config)
  return new BlackboardClient(http, config)
}

/** Convert an upstream zod raw shape into a DSH-ready JSON Schema object. */
export function jsonSchemaFor(shape) {
  const schema = zodToJsonSchema(z.object(shape ?? {}), {
    $refStrategy: 'none',
    target: 'openApi3',
  })
  delete schema.$schema
  schema.properties = {
    ...(schema.properties ?? {}),
    ...Object.fromEntries(
      Object.entries(CREDENTIAL_PARAMS).map(([key, value]) => [key, { ...value }]),
    ),
  }
  return schema
}

/** Resolve the session working directory, with a safe fallback for bare test harnesses. */
async function toolCwd(ctx, exec) {
  return typeof ctx?.get === 'function' ? resolveCwd(ctx, exec) : process.cwd()
}

/** Collapse an MCP-style `{content:[{type:'text',text}]}` result into one string. */
function resultText(result) {
  if (result === undefined || result === null) return ''
  if (Array.isArray(result.content)) {
    return result.content
      .filter((entry) => entry?.type === 'text')
      .map((entry) => String(entry.text ?? ''))
      .join('\n')
  }
  return typeof result === 'string' ? result : JSON.stringify(result)
}

/** Build the CPCE-flavoured bb_session_status definition. */
function sessionStatusTool(ctx, settings) {
  return defineTool({
    name: 'bb_session_status',
    description:
      'Report whether the CPCE Portal ↔ Blackboard session is live and how it is authenticated. Unlike the retired external MCP bridge, CPCE Portal signs in automatically with the stored CPCE student account and keeps the session in memory. Pass keepAlive=true to ping Blackboard\'s keep-alive endpoint.',
    parameters: {
      keepAlive: {
        type: 'boolean',
        description: 'Also ping the keep-alive endpoint to extend the session. Defaults to false.',
      },
      ...CREDENTIAL_PARAMS,
    },
    output: textOutput(),
    timeoutMs: settings.timeoutMs + 120000,
    async execute(args, exec) {
      const credentials = await resolveCredentials(ctx, settings, exec, {
        username: args.username,
        password: args.password,
      })
      // Start the request budget only after any interactive credential prompt:
      // waiting for the user must not eat the network timeout.
      const signal = requestSignal(exec, settings.timeoutMs + 60000)
      const opened = await openSession(settings, credentials, signal)
      const user = opened.user ?? (await probeUser(opened.session, settings, signal))
      const shownName = displayName(user ?? {}) || user?.userName || '(name not exposed)'
      const userName = user?.userName
      const lines = [
        'CPCE Blackboard session: LIVE',
        `User: ${shownName}${userName && shownName !== userName ? ` (${userName})` : ''}`,
        `Instance: ${settings.baseUrl}`,
        `Sign-in: CPCE Portal student account, automatic (${opened.reused ? 'reused cached session' : 'fresh sign-in'})`,
        'Session store: in memory only (no browser cookie jar or blackboard-mcp login needed)',
        `Writes: ${settings.allowBlackboardWrites === true ? 'enabled' : 'disabled (read-only)'}`,
      ]
      if (args.keepAlive === true) {
        try {
          const cwd = await toolCwd(ctx, exec)
          const client = createBridgeClient(opened.session, settings, signal, cwd)
          await client.keepAlive()
          lines.push('Keep-alive: ping sent')
        } catch (error) {
          lines.push(`Keep-alive: failed — ${String(error?.message ?? error).slice(0, 200)}`)
        }
      }
      lines.push('', 'Use bb_whoami to inspect the signed-in Blackboard identity, or bb_list_courses to verify course access.')
      return { text: withGuidance(lines.join('\n'), credentials, settings) }
    },
  })
}

/**
 * Register all 31 blackboard-mcp tools as native CPCE Portal `bb_*` tools,
 * sharing the portal's auto-renewing Blackboard session and credentials flow.
 */
export function registerBlackboardTools(ctx, settings) {
  const captured = new Map()
  const captureServer = {
    registerTool(name, config, handler) {
      captured.set(name, { config, handler })
    },
  }
  registerAllTools(captureServer)
  if (captured.size !== 31) {
    throw new Error(`Expected 31 vendored blackboard-mcp tools, captured ${captured.size}.`)
  }

  for (const [name, { config, handler }] of captured) {
    if (name === 'bb_session_status') continue
    const shape = config.inputSchema ?? {}
    const zodSchema = z.object(shape)
    const schema = jsonSchemaFor(shape)
    ctx.tools.register({
      name,
      description: config.description ?? config.title ?? name,
      parameters: schema,
      output: {
        schema: textOutput().schema,
        render: (_args, value) => [{ type: 'text', text: value.text }],
      },
      timeoutMs: settings.timeoutMs + 300000,
      async execute(args, exec) {
        const credentials = await resolveCredentials(ctx, settings, exec, {
          username: args.username,
          password: args.password,
        })
        const cwd = await toolCwd(ctx, exec)
        const signal = requestSignal(exec, settings.timeoutMs + 240000)
        const parsed = zodSchema.safeParse(args)
        if (!parsed.success) throw new Error(`Invalid arguments for ${name}: ${parsed.error.message}`)
        const result = await withSession(settings, credentials, signal, async (session) => {
          const client = createBridgeClient(session, settings, signal, cwd)
          return runWithBlackboardClient(client, () => handler(parsed.data))
        })
        const text = resultText(result)
        if (result?.isError === true) throw new Error(text)
        return { text: withGuidance(text, credentials, settings) }
      },
    })
  }

  ctx.tools.register(sessionStatusTool(ctx, settings))
}

/** Exposed for unit tests without registering anything on a real DSH ctx. */
export function capturedBlackboardToolNames() {
  const names = []
  registerAllTools({ registerTool: (name) => names.push(name) })
  return names
}
