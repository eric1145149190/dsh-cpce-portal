/**
 * `portal_status` / `portal_apps`: verify the CPCE Portal SSO and show the
 * service entry points actually published by the signed-in portal page.
 * @module cpce-portal/tools/portal
 */
import { defineTool, textOutput } from '../lib/toolkit.js'
import { requestSignal } from '../lib/http.js'
import { resolveCredentials } from '../lib/portal-credentials.js'
import { getPortalPage, maskedAccount, accountOf } from '../lib/portal-auth.js'
import { corePortalApps, parsePortalLinks } from '../lib/portal-apps.js'
import { CREDENTIAL_PARAMS, withGuidance } from './portal-common.js'

/** Render the three in-scope services from links observed on the portal page. */
function renderCoreApps(html, baseUrl) {
  const apps = corePortalApps(html, baseUrl)
  const byKey = new Map(apps.map((app) => [app.key, app]))
  const lines = []
  for (const [key, label] of [
    ['webmail', 'Webmail (Outlook)'],
    ['my_speed', 'My.SPEED'],
    ['blackboard', 'Blackboard Ultra'],
  ]) {
    const app = byKey.get(key)
    lines.push(app ? `- ${label}: ${app.href}` : `- ${label}: not found on the portal page (the portal layout may have changed).`)
  }
  return lines.join('\n')
}

export function registerPortalTools(ctx, settings) {
  ctx.tools.register(
    defineTool({
      name: 'portal_status',
      description:
        'Check the CPCE Portal sign-in with the student account and show the Webmail, My.SPEED and Blackboard links currently published on the portal page. This reads the portal page only; use webmail_* / my_speed / lms_* to test each service.',
      parameters: { ...CREDENTIAL_PARAMS },
      output: textOutput(),
      timeoutMs: settings.timeoutMs + 40000,
      async execute(args, exec) {
        const signal = requestSignal(exec, settings.timeoutMs + 30000)
        const credentials = await resolveCredentials(ctx, settings, exec, {
          username: args.username,
          password: args.password,
        })
        const page = await getPortalPage(settings, credentials, signal)
        const account = maskedAccount(accountOf(settings, credentials.username))
        const lines = [
          'CPCE Portal sign-in: OK',
          `Account: ${account} (student domain)`,
          `Portal: ${settings.portalBaseUrl}`,
          '',
          'Published service links:',
          renderCoreApps(page.html, page.url),
        ]
        return { text: withGuidance(lines.join('\n'), credentials, settings) }
      },
    }),
  )

  ctx.tools.register(
    defineTool({
      name: 'portal_apps',
      description:
        'List the service links published on the signed-in CPCE Portal page. By default returns the three in-scope services (Webmail, My.SPEED, Blackboard Ultra); set all=true to also list the other external links the page shows.',
      parameters: {
        all: {
          type: 'boolean',
          description: 'Include every other external link on the portal page. Defaults to false (core three only).',
        },
        ...CREDENTIAL_PARAMS,
      },
      output: textOutput(),
      timeoutMs: settings.timeoutMs + 40000,
      async execute(args, exec) {
        const signal = requestSignal(exec, settings.timeoutMs + 30000)
        const credentials = await resolveCredentials(ctx, settings, exec, {
          username: args.username,
          password: args.password,
        })
        const page = await getPortalPage(settings, credentials, signal)
        const lines = ['CPCE Portal services:', '', renderCoreApps(page.html, page.url)]
        if (args.all === true) {
          const links = parsePortalLinks(page.html, page.url)
          const core = new Set(corePortalApps(page.html, page.url).map((app) => app.href))
          lines.push('', 'All other external links on the portal page:')
          for (const link of links) {
            if (core.has(link.href)) continue
            lines.push(`- ${link.title}: ${link.href}`)
          }
        } else {
          lines.push('', 'Other portal links are outside this stage; pass all=true to see them.')
        }
        return { text: withGuidance(lines.join('\n'), credentials, settings) }
      },
    }),
  )
}
