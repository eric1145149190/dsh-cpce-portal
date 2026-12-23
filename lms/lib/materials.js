/**
 * The collected-materials tree: downloaded course files live under
 * `<workspace>/lms-materials/<course>/…`, with an extracted-text index beside
 * them.
 * @module cpce-lms/materials
 */

import { mkdir, readdir, stat } from 'node:fs/promises'
import { join } from 'node:path'
import { formatBytes } from './shared.js'
import {
  materialsRoot,
  resolveCwd,
  slugify as sharedSlugify,
} from '../../vendor/cpce-core/paths.js'

export { materialsRoot, resolveCwd }

/** A folder-safe name that keeps the user's own wording, including Chinese. */
export function slugify(text) {
  return sharedSlugify(text, 80)
}

/** `<cwd>/<materialsDir>/<courseKey>` */
export function courseFolder(cwd, dir, courseKey) {
  return join(materialsRoot(cwd, dir), slugify(courseKey))
}

/** Recursively describe the materials tree with file sizes. */
export async function describeMaterials(root) {
  const lines = []
  let totalFiles = 0
  let totalBytes = 0

  const walk = async (dir, depth) => {
    let entries = []
    try {
      entries = await readdir(dir, { withFileTypes: true })
    } catch {
      return
    }
    entries.sort((left, right) => {
      if (left.isDirectory() && !right.isDirectory()) return -1
      if (!left.isDirectory() && right.isDirectory()) return 1
      return left.name.localeCompare(right.name)
    })
    for (const entry of entries) {
      const path = join(dir, entry.name)
      if (entry.isDirectory()) {
        if (entry.name === '.index') continue
        lines.push(`${'  '.repeat(depth)}${entry.name}/`)
        await walk(path, depth + 1)
      } else {
        let size = 0
        try {
          size = (await stat(path)).size
        } catch {
          size = 0
        }
        totalFiles += 1
        totalBytes += size
        lines.push(`${'  '.repeat(depth)}${entry.name}  ${formatBytes(size)}`)
      }
    }
  }

  if (lines.length === 0) {
    try {
      await mkdir(root, { recursive: true })
    } catch {
      // best effort
    }
  }
  lines.unshift(root)
  await walk(root, 1)
  if (totalFiles > 0) lines.push('', `${totalFiles} file(s), ${formatBytes(totalBytes)} total.`)
  return lines.join('\n')
}
