/**
 * `lms_login`: sign in to CPCE Blackboard Learn and verify the session answers.
 * @module cpce-lms/tools/login
 */

import { openSession } from '../lib/auth.js'
import { resolveCredentials } from '../lib/credentials.js'
import { requestSignal } from '../lib/shared.js'
import { defineTool, textOutput } from '../lib/toolkit.js'
import { CREDENTIAL_PARAMS, maskedAccount, withGuidance } from './common.js'

/** Budget for a call that may wait on the user to type an account. */
const INTERACTIVE_TIMEOUT_MS = 300000

export function registerLoginTool(ctx, settings) {
  ctx.tools.register(
    defineTool({
      name: 'lms_login',
      description:
        'Sign in to the CPCE Blackboard Learn (Ultra) LMS with the stored CPCE student account and report whether the authenticated REST API answers. Use it to check that the stored credentials still work before relying on course content.',
      parameters: { ...CREDENTIAL_PARAMS },
      output: textOutput(),
      timeoutMs: settings.timeoutMs + INTERACTIVE_TIMEOUT_MS,
      async execute(args, exec) {
        const signal = requestSignal(exec, settings.timeoutMs + 40000)
        const started = Date.now()
        const credentials = await resolveCredentials(ctx, settings, exec, {
          username: args.username,
          password: args.password,
        })
        const { account, user } = await openSession(settings, credentials, signal, { force: true })
        const name =
          typeof user?.name === 'object' && user.name !== null
            ? [user.name.given, user.name.family].filter(Boolean).join(' ') || user.userName
            : user?.userName ?? 'unknown'
        const lines = [
          'Blackboard sign-in succeeded.',
          `Account: ${maskedAccount(account)}`,
          `User: ${name} (${user?.userName ?? ''})`,
          `Instance: ${settings.baseUrl}`,
          `Elapsed: ${Date.now() - started} ms`,
          `Session cached for ${Math.round(settings.sessionTtlMs / 1000)} s.`,
        ]
        return { text: withGuidance(lines.join('\n'), credentials, settings) }
      },
    }),
  )
}
