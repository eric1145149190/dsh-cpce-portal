/**
 * Workspace and materials-tree helpers shared by the CPCE library and LMS
 * plugins. Server-side plugins have no session working directory of their own,
 * so both resolve it through the same host service.
 */

import { join } from 'node:path'

/** A folder-safe name that keeps the user's own wording, including Chinese. */
export function slugify(text, maxLength = 60) {
  const cleaned = String(text ?? '')
    .trim()
    .toLowerCase()
    .replace(/[<>:"/\\|?*\u0000-\u001f]/gu, ' ')
    .replace(/\s+/gu, '-')
    .replace(/^[-.]+|[-.]+$/gu, '')
    .slice(0, maxLength)
  return cleaned.length > 0 ? cleaned : 'untitled'
}

/** `<cwd>/<dir>` */
export function materialsRoot(cwd, dir) {
  return join(cwd, dir)
}

/** Session working directory, the root of the collected-materials tree. */
export async function resolveCwd(ctx, exec) {
  const workingDirectory = ctx.get('workingDirectory')
  if (exec.agent !== undefined && workingDirectory !== undefined) {
    return await workingDirectory.ensure(exec.agent, exec.signal)
  }
  return process.cwd()
}
