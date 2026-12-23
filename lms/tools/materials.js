/**
 * `lms_materials`: list everything collected under `lms-materials/` so far.
 * @module cpce-lms/tools/materials
 */

import { describeMaterials, materialsRoot, resolveCwd } from '../lib/materials.js'
import { defineTool, textOutput } from '../lib/toolkit.js'

export function registerMaterialsTool(ctx, settings) {
  ctx.tools.register(
    defineTool({
      name: 'lms_materials',
      description:
        'List what the Blackboard tools have collected under `lms-materials/`: downloaded course files and the extracted-text index.',
      parameters: {},
      output: textOutput(),
      timeoutMs: settings.timeoutMs,
      async execute(_args, exec) {
        const cwd = await resolveCwd(ctx, exec)
        const root = materialsRoot(cwd, settings.materialsDir)
        return { text: await describeMaterials(root) }
      },
    }),
  )
}
