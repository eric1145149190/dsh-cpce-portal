/**
 * CNKI entry points: the library subscribes to three CNKI collections behind
 * the proxy, but the oversea platform is a JS app that cannot be scraped
 * reliably. This tool builds the search URL the user can open, and says so.
 * @module cpce-library/tools/cnki
 */

import { openInBrowser } from '../lib/open.js'
import { defineTool, textOutput } from '../lib/toolkit.js'
import { cuaFallbackHint } from '../vendor/cpce-core/cua.js'

/** CNKI oversea search page. */
const CNKI_BASE = 'https://oversea.cnki.net/kns8s/defaultresult/index'

/** Proxy sign-in entry that carries the subscription. */
const PROXY_LOGIN = 'https://libproxy.cpce-polyu.edu.hk/login?url='

/** Field name → CNKI's `korder` code. */
const FIELDS = {
  subject: { code: 'SU', label: '主题' },
  title: { code: 'TI', label: '篇名' },
  keyword: { code: 'KY', label: '关键词' },
  author: { code: 'AU', label: '作者' },
  journal: { code: 'LY', label: '文献来源' },
}

/**
 * Register the CNKI tool.
 *
 * @param ctx - context whose `tools` registry receives the definition.
 * @param settings - resolved configuration.
 */
export function registerCnkiTools(ctx, settings) {
  ctx.tools.register(
    defineTool({
      name: 'library_cnki',
      description:
        'Build a CNKI (中國期刊全文數據庫 / CNKI eBooks / 工具書庫) search URL routed through the library proxy, optionally opening it in the browser. The oversea platform cannot be queried programmatically here; the result also gives the model a Computer Use handoff so it can search the page in a real browser and read results.',
      parameters: {
        query: {
          type: 'string',
          required: true,
          description: 'Search terms, in Chinese or English.',
        },
        field: {
          type: 'string',
          enum: Object.keys(FIELDS),
          description: 'Which CNKI index to search. Defaults to `subject`.',
        },
        open: {
          type: 'boolean',
          description: 'Open the built URL in the default browser. Defaults to false.',
        },
      },
      output: textOutput(),
      timeoutMs: 15000,
      async execute(args) {
        const query = String(args.query ?? '').trim()
        if (query.length === 0) throw new Error('query must be a non-empty string')
        const field = Object.hasOwn(FIELDS, args.field) ? args.field : 'subject'
        const url = `${CNKI_BASE}?${new URLSearchParams({ kw: query, korder: FIELDS[field].code })}`
        const proxied = `${PROXY_LOGIN}${encodeURIComponent(url)}`
        const opened = args.open === true ? openInBrowser(proxied) : false

        return {
          text: [
            `CNKI · ${FIELDS[field].label} · ${query}`,
            '',
            proxied,
            '',
            opened ? 'Opened in your default browser.' : 'Open the link in a browser to search; pass open: true to do it from here.',
            '',
            'Subscribed collections: 中國期刊全文數據庫 (CAJ, ~8,700 journals), CNKI eBooks (~7,300 titles), 工具書庫 (reference works).',
            'Full text is served as CAJ/PDF behind the subscription; download it there — this bundle does not scrape CNKI.',
            cuaFallbackHint(ctx, {
              url: proxied,
              task: '在已登录图书馆代理的浏览器里打开这个检索页，输入检索词、读取结果；需要全文时下载 CAJ/PDF，下载后可用 library_import_file 归档到 library-materials/cnki/。',
              readOnly: true,
            }),
          ].join('\n'),
        }
      },
    }),
  )
}
