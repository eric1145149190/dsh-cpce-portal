/**
 * Paper tools: Crossref search, PDF download, platform table, collected list.
 *
 * These live in the same bundle as the catalogue and exam-paper tools, so a
 * download reuses the sign-in the exam tools already opened, and the inline
 * username/password arguments work here too.
 * @module cpce-library/tools/papers
 */

import { mkdir, readFile, stat, writeFile } from 'node:fs/promises'
import { isAbsolute, join } from 'node:path'
import { clamp, doiFileName, normalizeDoi, toInt } from '../lib/shared.js'
import { requestSignal } from '../lib/http.js'
import { CROSSREF_TYPES, fetchCrossrefWork, searchCrossref } from '../lib/crossref.js'
import { BLOCKED_PLATFORMS, PLATFORMS, detailUrl, fetchPdf, platformForDoi } from '../lib/paper-platforms.js'
import { openInBrowser } from '../lib/open.js'
import { countPages, paperPath, papersRoot, readManifest, upsertManifest, writeManifest } from '../lib/papers.js'
import { resolveCwd } from '../lib/materials.js'
import { readPdfText } from '../lib/pdf-text.js'
import { resolveCredentials, saveGuidance } from '../lib/credentials.js'
import { withSession } from '../lib/session.js'
import { defineTool, textOutput } from '../lib/toolkit.js'
import { cuaFallbackHint } from '../vendor/cpce-core/cua.js'

/** Credential parameters, shared with the exam tools. */
const CREDENTIAL_PARAMS = {
  username: {
    type: 'string',
    description:
      'Library username for this call only, when nothing is stored. Never saved; prompt for it instead of guessing.',
  },
  password: {
    type: 'string',
    description:
      'Library password for this call only, supplied together with `username`; never saved and never echoed back.',
  },
}

/** Text returned when the automated fetch cannot produce a PDF. */
function failureText(doi, platform, error, settings, ctx) {
  const url = detailUrl(doi, platform)
  const wantsOpen = settings.openOnFailure !== false
  const opened = wantsOpen ? openInBrowser(url) : false
  return [
    `Automated download failed: ${error instanceof Error ? error.message : String(error)}`,
    '',
    `Article page: ${url}`,
    opened
      ? 'Opened it in your default browser — download the PDF there.'
      : 'Open that link in a browser; it goes through the library proxy sign-in, so the subscription applies.',
    cuaFallbackHint(ctx, {
      url,
      task: `在已登录图书馆代理的浏览器里下载这篇文章的 PDF；下载完成后把本机路径、DOI ${doi} 和平台 ${platform} 交给 library_import_pdf 归档。`,
      readOnly: true,
    }),
  ].join('\n')
}

/**
 * Register the paper tools.
 *
 * @param ctx - context whose `tools` registry receives the definitions.
 * @param settings - resolved configuration.
 */
export function registerPaperTools(ctx, settings) {
  ctx.tools.register(
    defineTool({
      name: 'paper_search',
      description:
        'Search Crossref for journal articles and conference papers by keyword, author, journal, year range and document type, then show which download platform each DOI maps to. Use paper_download with a DOI to fetch the PDF through the CPCE library proxy.',
      parameters: {
        query: {
          type: 'string',
          description: 'Keywords or a title fragment. Omit it when filtering by author or journal alone.',
        },
        author: {
          type: 'string',
          description: 'Author name to match.',
        },
        journal: {
          type: 'string',
          description: 'Journal or proceedings title to match.',
        },
        issn: {
          type: 'string',
          description: 'Optional journal ISSN, to restrict the search to one journal.',
        },
        yearFrom: {
          type: 'integer',
          description: 'Earliest publication year, for example 2020.',
        },
        yearTo: {
          type: 'integer',
          description: 'Latest publication year, for example 2026.',
        },
        type: {
          type: 'string',
          enum: CROSSREF_TYPES,
          description: 'Restrict to one Crossref document type.',
        },
        limit: {
          type: 'integer',
          description: `Results to return, 1-${settings.maxResults}. Defaults to 10.`,
        },
      },
      output: textOutput(),
      timeoutMs: settings.paperTimeoutMs,
      async execute(args, exec) {
        const query = String(args.query ?? '').trim()
        const author = String(args.author ?? '').trim()
        const journal = String(args.journal ?? '').trim()
        if (query.length === 0 && author.length === 0 && journal.length === 0) {
          throw new Error('pass at least one of `query`, `author` or `journal`')
        }
        const limit = clamp(toInt(args.limit, 10), 1, settings.maxResults)
        const yearFrom = toInt(args.yearFrom, 0)
        const yearTo = toInt(args.yearTo, 0)
        const type = CROSSREF_TYPES.includes(args.type) ? args.type : ''
        const issn = String(args.issn ?? '').trim()

        const { total, items } = await searchCrossref(
          { query, author, journal, issn, yearFrom, yearTo, type, limit },
          requestSignal(exec, settings.paperTimeoutMs),
        )

        const applied = []
        if (author.length > 0) applied.push(`author=${author}`)
        if (journal.length > 0) applied.push(`journal=${journal}`)
        if (issn.length > 0) applied.push(`issn=${issn}`)
        if (yearFrom > 0) applied.push(`from ${yearFrom}`)
        if (yearTo > 0) applied.push(`to ${yearTo}`)
        if (type.length > 0) applied.push(`type=${type}`)

        if (items.length === 0) {
          const note = applied.length > 0 ? ` (filters: ${applied.join(', ')})` : ''
          return { text: `No Crossref records for \`${query || author || journal}\`${note}.` }
        }

        const lines = [
          `Crossref: ${items.length} of ${total} record${total === 1 ? '' : 's'} for \`${query || author || journal}\``,
          applied.length > 0 ? `Filters: ${applied.join(', ')}` : '',
          '',
        ].filter((line, index) => line !== '' || index === 0)

        items.forEach((item, index) => {
          const doi = String(item.DOI ?? '')
          const title = (item.title ?? [''])[0]
          const container = (item['container-title'] ?? [''])[0]
          const year = (item.issued?.['date-parts'] ?? [[undefined]])[0][0]
          const platform = platformForDoi(doi)
          const blocked = BLOCKED_PLATFORMS.has(platform)
          lines.push(`${index + 1}. ${title}`)
          lines.push(
            `   ${container}${year === undefined ? '' : ` · ${year}`} · ${doi} · platform: ${PLATFORMS[platform]?.label ?? platform}${blocked ? ' (blocked)' : ''}`,
          )
        })
        lines.push('', 'Call paper_download with a DOI to save the PDF.')
        return { text: lines.join('\n') }
      },
    }),
  )

  ctx.tools.register(
    defineTool({
      name: 'paper_download',
      description:
        'Download one article PDF by DOI through the CPCE library proxy, verify it is a real PDF, and file it under library-materials/papers/<platform>/ with a manifest entry. Covers Emerald, Taylor & Francis, SAGE, Springer, IEEE, ACM, JSTOR and arXiv. When the download fails (ScienceDirect and Wiley block automated PDFs, or the title is outside the subscription), the article page is opened in the default browser and the result includes a Computer Use fallback; a PDF downloaded that way can then be filed with library_import_pdf.',
      parameters: {
        doi: {
          type: 'string',
          required: true,
          description: 'DOI, for example `10.1108/SCM-11-2025-1153` or `https://doi.org/10.1145/3860539`.',
        },
        platform: {
          type: 'string',
          enum: Object.keys(PLATFORMS),
          description: 'Override the adapter chosen from the DOI prefix.',
        },
        force: {
          type: 'boolean',
          description: 'Download again even when the file already exists.',
        },
        open: {
          type: 'boolean',
          description:
            'On failure, open the article page in the default browser (default true). Set false to only return the link.',
        },
        ...CREDENTIAL_PARAMS,
      },
      output: textOutput(),
      timeoutMs: Math.max(settings.paperTimeoutMs, 120000),
      async execute(args, exec) {
        const doi = normalizeDoi(args.doi)
        if (doi.length === 0) throw new Error('doi must be a non-empty string')
        const platform = String(args.platform ?? '') || platformForDoi(doi)
        const root = papersRoot(await resolveCwd(ctx, exec), settings.materialsDir)
        const folder = join(root, platform)
        const path = join(folder, doiFileName(doi))

        const force = args.force === true
        if (!force) {
          try {
            const existing = await stat(path)
            return {
              text: `Already downloaded: ${path} (${(existing.size / 1024).toFixed(0)} KB). Pass force: true to fetch it again.`,
            }
          } catch {
            // not there yet
          }
        }

        const signal = requestSignal(exec, Math.max(settings.paperTimeoutMs, 120000))
        const settingsWithOpen = { openOnFailure: args.open === false ? false : settings.openOnFailure }

        if (BLOCKED_PLATFORMS.has(platform)) {
          return { text: failureText(doi, platform, new Error('this platform refuses automated PDF requests'), settingsWithOpen, ctx) }
        }

        let buffer
        let credentials
        if (platform === 'arxiv') {
          try {
            buffer = (await fetchPdf(undefined, doi, platform, signal)).buffer
          } catch (error) {
            return { text: failureText(doi, platform, error, settingsWithOpen, ctx) }
          }
        } else {
          credentials = await resolveCredentials(ctx, settings, exec, {
            username: args.username,
            password: args.password,
          })
          try {
            buffer = await withSession(settings, credentials, signal, async (session) => {
              const fetched = await fetchPdf(session, doi, platform, signal)
              return fetched.buffer
            })
          } catch (error) {
            return { text: failureText(doi, platform, error, settingsWithOpen, ctx) }
          }
        }

        await mkdir(folder, { recursive: true })
        await writeFile(path, buffer)

        let meta
        try {
          meta = await fetchCrossrefWork(doi, requestSignal(exec, settings.timeoutMs))
        } catch {
          meta = undefined
        }
        const text = await readPdfText(settings, path, signal)
        const entry = {
          database: platform,
          file: `${platform}/${doiFileName(doi)}`,
          doi,
          title: String((meta?.title ?? [''])[0] ?? ''),
          journal: String((meta?.['container-title'] ?? [''])[0] ?? ''),
          year: (meta?.issued?.['date-parts'] ?? [[undefined]])[0][0],
          pages: text.pageCount || countPages(buffer),
          text_chars: text.text.length,
          size_kb: Math.round(buffer.length / 1024),
          downloaded_at: new Date().toISOString(),
        }
        const total = await upsertManifest(root, entry)

        const lines = [
          `Saved ${path}`,
          `${(buffer.length / 1048576).toFixed(2)} MB · ${entry.pages ?? '?'} pages · ${PLATFORMS[platform]?.label ?? platform}`,
          `${doi}${entry.title.length > 0 ? ` — ${entry.title}` : ''}`,
          text.empty
            ? 'Text layer: none (scanned PDF) — use library_pages to render it.'
            : `Text layer: ${entry.text_chars} chars — read it with library_read.`,
          `Manifest now lists ${total} paper${total === 1 ? '' : 's'}.`,
        ]
        if (credentials !== undefined && credentials.source !== 'stored') {
          lines.push(saveGuidance(settings))
        }
        return { text: lines.join('\n') }
      },
    }),
  )

  ctx.tools.register(
    defineTool({
      name: 'library_import_pdf',
      description:
        'Import a PDF you downloaded by hand (for example through Computer Use on a blocked publisher page) into library-materials/papers/<platform>/, verify it is a real PDF, update manifest.json and report whether it has a text layer. Use this after paper_download could not fetch the file.',
      parameters: {
        path: {
          type: 'string',
          required: true,
          description: 'Local PDF path, absolute or relative to the session workspace.',
        },
        doi: {
          type: 'string',
          required: true,
          description: 'DOI to file the PDF under, for example `10.1016/j.jclepro.2020.123456`.',
        },
        platform: {
          type: 'string',
          enum: Object.keys(PLATFORMS),
          description: 'Override the platform chosen from the DOI prefix.',
        },
      },
      output: textOutput(),
      timeoutMs: Math.max(settings.paperTimeoutMs, 120000),
      async execute(args, exec) {
        const doi = normalizeDoi(args.doi)
        if (doi.length === 0) throw new Error('doi must be a non-empty string')
        const platform = String(args.platform ?? '') || platformForDoi(doi)
        const source = String(args.path ?? '').trim()
        if (source.length === 0) throw new Error('path must be a non-empty string')
        const cwd = await resolveCwd(ctx, exec)
        const sourcePath = isAbsolute(source) ? source : join(cwd, source)
        let buffer
        try {
          buffer = await readFile(sourcePath)
        } catch (error) {
          throw new Error(`Cannot read ${sourcePath}: ${error.message}`)
        }
        if (buffer.subarray(0, 4).toString('latin1') !== '%PDF') {
          throw new Error(`Not a PDF: ${sourcePath}`)
        }

        const root = papersRoot(cwd, settings.materialsDir)
        const folder = join(root, platform)
        const target = join(folder, doiFileName(doi))
        await mkdir(folder, { recursive: true })
        await writeFile(target, buffer)

        let meta
        try {
          meta = await fetchCrossrefWork(doi, requestSignal(exec, settings.timeoutMs))
        } catch {
          meta = undefined
        }
        const text = await readPdfText(settings, target, requestSignal(exec, settings.paperTimeoutMs))
        const entry = {
          database: platform,
          file: `${platform}/${doiFileName(doi)}`,
          doi,
          title: String((meta?.title ?? [''])[0] ?? ''),
          journal: String((meta?.['container-title'] ?? [''])[0] ?? ''),
          year: (meta?.issued?.['date-parts'] ?? [[undefined]])[0][0],
          pages: text.pageCount || countPages(buffer),
          text_chars: text.text.length,
          size_kb: Math.round(buffer.length / 1024),
          downloaded_at: new Date().toISOString(),
        }
        const total = await upsertManifest(root, entry)
        return {
          text: [
            `Imported ${target}`,
            `${(buffer.length / 1048576).toFixed(2)} MB · ${entry.pages ?? '?'} pages · ${PLATFORMS[platform]?.label ?? platform}`,
            `${doi}${entry.title.length > 0 ? ` — ${entry.title}` : ''}`,
            text.empty
              ? 'Text layer: none (scanned PDF) — use library_pages to render it.'
              : `Text layer: ${entry.text_chars} chars — read it with library_read.`,
            `Manifest now lists ${total} paper${total === 1 ? '' : 's'}.`,
          ].join('\n'),
        }
      },
    }),
  )

  ctx.tools.register(
    defineTool({
      name: 'paper_list',
      description:
        'List the papers this bundle has downloaded, from library-materials/papers/manifest.json, and check each file is still on disk: platform, DOI, title, pages, size, plus any missing or stale entry. Pass fix: true to drop rows whose file is gone.',
      parameters: {
        fix: {
          type: 'boolean',
          description: 'Rewrite the manifest without rows whose file is missing. Defaults to false, which only reports.',
        },
      },
      output: textOutput(),
      timeoutMs: 20000,
      async execute(args, exec) {
        const cwd = await resolveCwd(ctx, exec)
        const root = papersRoot(cwd, settings.materialsDir)
        const rows = await readManifest(root)
        if (rows.length === 0) return { text: `No papers downloaded yet. Folder: ${root}` }

        const checked = []
        const missing = []
        let stale = 0
        for (const row of rows) {
          const path = paperPath(cwd, settings.materialsDir, row)
          let note = ''
          try {
            const info = await stat(path)
            const kb = info.size / 1024
            if (Number.isFinite(row.size_kb) && Math.abs(kb - row.size_kb) > 1) {
              note = `size now ${kb.toFixed(0)} KB`
              stale += 1
            }
          } catch {
            note = 'missing'
            missing.push(row)
          }
          checked.push({ row, note })
        }

        const lines = [
          `${root} — ${rows.length} paper${rows.length === 1 ? '' : 's'}${missing.length > 0 ? `, ${missing.length} missing` : ''}${stale > 0 ? `, ${stale} resized` : ''}`,
          '',
        ]
        for (const { row, note } of checked) {
          const title = row.title.length > 80 ? `${row.title.slice(0, 77)}...` : row.title
          const text = row.text_chars === undefined ? '' : ` · text ${row.text_chars} chars`
          lines.push(`- ${row.database} · ${row.doi} · ${row.pages ?? '?'}p · ${row.size_kb} KB${text}${note.length > 0 ? ` · ${note}` : ''}`)
          if (title.length > 0) lines.push(`  ${title}`)
        }

        if (args.fix === true && missing.length > 0) {
          const kept = rows.filter((row) => !missing.includes(row))
          await writeManifest(root, kept)
          lines.push('', `Dropped ${missing.length} missing entr${missing.length === 1 ? 'y' : 'ies'}; ${kept.length} left.`)
        } else if (missing.length > 0) {
          lines.push('', 'Some files are gone. Pass fix: true to drop those rows, or paper_download them again.')
        }
        return { text: lines.join('\n') }
      },
    }),
  )

  ctx.tools.register(
    defineTool({
      name: 'paper_platforms',
      description:
        'Show the platforms this bundle can download from, how each is reached, and which ones are known to be blocked.',
      parameters: {},
      output: textOutput(),
      timeoutMs: 10000,
      async execute() {
        const lines = ['Platform adapters (cpce-library bundle):', '']
        for (const [key, meta] of Object.entries(PLATFORMS)) {
          lines.push(`- ${key}: ${meta.label} — ${meta.access}`)
        }
        lines.push('', `Papers are filed under ${settings.materialsDir}/papers/<platform>/.`)
        return { text: lines.join('\n') }
      },
    }),
  )
}
