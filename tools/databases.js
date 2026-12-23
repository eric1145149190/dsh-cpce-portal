/**
 * LibGuides database A–Z tool.
 * @module cpce-library/tools/databases
 */

import { clamp, toInt } from '../lib/shared.js'
import { getJson, requestSignal } from '../lib/http.js'
import { parseAzResults } from '../lib/libguides.js'
import { defineTool, textOutput } from '../lib/toolkit.js'

/**
 * Register the database-list tool.
 *
 * @param ctx - context whose `tools` registry receives the definition.
 * @param settings - resolved configuration.
 */
export function registerDatabaseTools(ctx, settings) {
  ctx.tools.register(
    defineTool({
      name: 'library_databases',
      description:
        'Browse or search the CPCE Library databases A-Z list. Returns each database title, the link the library provides (usually through its proxy, so on-campus or signed-in access applies), and the description the library publishes.',
      parameters: {
        query: {
          type: 'string',
          description:
            'Text to match against database titles, alternate names and descriptions. Omit to list the A-Z from the start.',
        },
        limit: {
          type: 'integer',
          description: 'Databases to return, 1-50. Defaults to 20.',
        },
      },
      output: textOutput(),
      timeoutMs: settings.timeoutMs + 5000,
      async execute(args, exec) {
        const query = String(args.query ?? '').trim()
        const limit = clamp(toInt(args.limit, 20), 1, 50)
        const params = new URLSearchParams({
          search: query,
          page: '1',
          site_id: String(settings.libguidesSiteId),
          content_id: '0',
          is_widget: '0',
          bootstrap5: '1',
          page_size: '0',
        })
        const endpoint = query.length > 0 ? 'dbsearch' : 'dblist'
        const payload = await getJson(
          `${settings.libguidesHost}/process/az/${endpoint}?${params.toString()}`,
          requestSignal(exec, settings.timeoutMs),
        )
        if (toInt(payload?.errCode, 0) !== 200) {
          throw new Error(`The database list endpoint answered errCode ${payload?.errCode ?? 'unknown'}`)
        }

        const found = parseAzResults(payload?.data?.html)
        const total = toInt(payload?.data?.count, found.length)
        const kept = found.slice(0, limit)

        const lines = []
        if (kept.length === 0) {
          lines.push(query.length > 0 ? `No databases match \`${query}\`.` : 'No databases returned for this filter.')
        } else {
          const scope = query.length > 0 ? ` matching \`${query}\`` : ' in the A-Z list'
          const noun = total === 1 ? 'database' : 'databases'
          lines.push(`${total} ${noun}${scope}; showing ${kept.length}.`, '')
          kept.forEach((entry, index) => {
            lines.push(`[${index + 1}] ${entry.title}`)
            if (entry.description !== undefined) lines.push(`    ${entry.description}`)
            lines.push(`    ${entry.url}`)
          })
          if (total > kept.length) lines.push('', 'Refine with `query` or raise `limit` to see more.')
        }
        lines.push('', `A-Z list: ${settings.libguidesHost}/az/databases`)
        lines.push(
          'Database links route through the library proxy; full text normally needs a PolyU NetID or an on-campus network.',
        )
        return { text: lines.join('\n') }
      },
    }),
  )
}
