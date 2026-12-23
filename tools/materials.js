/**
 * Collected-materials listing tool.
 * @module cpce-library/tools/materials
 */

import { mkdir, readFile, writeFile } from 'node:fs/promises'
import { basename, isAbsolute, join } from 'node:path'
import { defineTool, textOutput } from '../lib/toolkit.js'
import { materialsRoot, describeMaterials, resolveCwd, slugify } from '../lib/materials.js'

/**
 * Register the materials listing tool.
 *
 * @param ctx - context whose `tools` registry receives the definition.
 * @param settings - resolved configuration.
 */
export function registerMaterialsTools(ctx, settings) {
  ctx.tools.register(
    defineTool({
      name: 'library_materials',
      description:
        'List what the library tools have collected under library-materials/, grouped by exam papers (per subject), downloaded articles (per platform) and reference lists (per writing topic).',
      parameters: {},
      output: textOutput(),
      async execute(_args, exec) {
        const root = materialsRoot(await resolveCwd(ctx, exec), settings.materialsDir)
        const { lines, total } = await describeMaterials(root)
        if (total === 0) return { text: `Nothing collected yet.\n${lines.join('\n')}` }
        return { text: lines.join('\n') }
      },
    }),
  )

  ctx.tools.register(
    defineTool({
      name: 'library_import_file',
      description:
        'Copy a file downloaded by hand (for example through Computer Use on CNKI or a blocked site) into library-materials/<folder>/<name> and report the saved path. Use library_import_pdf for DOI articles so the paper manifest is updated.',
      parameters: {
        path: {
          type: 'string',
          required: true,
          description: 'Local file path, absolute or relative to the session workspace.',
        },
        folder: {
          type: 'string',
          description: 'Target folder name under library-materials (for example `cnki`). Defaults to `imports`.',
        },
        name: {
          type: 'string',
          description: 'File name to save under. Defaults to the source file name.',
        },
      },
      output: textOutput(),
      timeoutMs: 30000,
      async execute(args, exec) {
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
        const folderName = slugify(String(args.folder ?? 'imports') || 'imports')
        const requested = String(args.name ?? '').trim() || basename(sourcePath)
        const leaf = requested.split(/[\\/]/u).pop() ?? 'file'
        const safeName = (leaf.replace(/[<>:"/\\|?*\u0000-\u001f]/gu, '_').replace(/^\.+/u, '') || 'file').slice(
          0,
          160,
        )
        const target = join(materialsRoot(cwd, settings.materialsDir), folderName, safeName)
        await mkdir(join(materialsRoot(cwd, settings.materialsDir), folderName), { recursive: true })
        await writeFile(target, buffer)
        return {
          text: [
            `Imported ${target}`,
            `${(buffer.length / 1024).toFixed(0)} KB`,
            `Folder: library-materials/${folderName}/`,
          ].join('\n'),
        }
      },
    }),
  )
}
