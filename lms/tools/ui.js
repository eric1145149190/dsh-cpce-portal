/**
 * Computer Use handoff for Blackboard Ultra areas the REST API does not cover.
 * The plugin only prepares the entry point and task; the model drives the
 * browser with cua_run_code. Nothing here writes to Blackboard.
 */

import { defineTool, textOutput } from '../lib/toolkit.js'
import { openInBrowser } from '../../vendor/cpce-core/open.js'
import { cuaFallbackHint } from '../../vendor/cpce-core/cua.js'

const AREAS = {
  discussions: {
    label: '讨论区',
    task: '打开对应课程的讨论区，读取帖子标题、正文和回复。只读：不要发帖、回复或点赞。',
  },
  activity: {
    label: '动态/活动流',
    task: '打开课程动态或活动流，读取近期活动。只读。',
  },
  messages: {
    label: '站内消息',
    task: '打开站内消息/收件箱，读取会话列表和内容。只读：不要发送或回复。',
  },
  announcements: {
    label: '课程公告',
    task: '打开对应课程的公告，读取公告内容。只读。',
  },
  assignments: {
    label: '作业页',
    task: '打开对应课程的作业页，读取作业要求、截止时间和提交状态。只读：不要提交或上传文件。',
  },
}

/**
 * Register the read-only UI handoff tool.
 *
 * @param ctx - context whose `tools` registry receives the definition.
 * @param settings - resolved configuration.
 */
export function registerUiTool(ctx, settings) {
  ctx.tools.register(
    defineTool({
      name: 'lms_ui',
      description:
        'Prepare a read-only Computer Use handoff for a Blackboard Ultra area the REST tools do not cover (discussions, activity stream, messages, announcements, assignment pages). Returns the entry URL and task; it does not read the page itself — the agent then drives the browser with cua_run_code. Prefer lms_notes / lms_grades / lms_assignment for data the API already covers. Never submits, posts, replies or sends.',
      parameters: {
        area: {
          type: 'string',
          enum: Object.keys(AREAS),
          required: true,
          description: 'Which Blackboard Ultra surface to hand over.',
        },
        course: {
          type: 'string',
          description: 'Course code or title fragment, so the agent knows which course to open in the UI.',
        },
        open: {
          type: 'boolean',
          description: 'Open the Blackboard course entry page in the default browser. Defaults to false.',
        },
      },
      output: textOutput(),
      timeoutMs: 15000,
      async execute(args) {
        const area = AREAS[args.area] ?? AREAS.discussions
        const course = String(args.course ?? '').trim()
        const entry = `${settings.baseUrl}${settings.loginPath}`
        const opened = args.open === true ? openInBrowser(entry) : false
        return {
          text: [
            `Blackboard · ${area.label}${course ? ` · ${course}` : ''}`,
            '',
            `Entry page: ${entry}`,
            opened ? 'Opened it in your default browser.' : 'Pass open: true to open it from here.',
            '',
            'This tool only prepares the handoff; it did not read the page.',
            cuaFallbackHint(ctx, {
              url: entry,
              task: `${course ? `找到课程「${course}」并打开。` : '打开对应课程。'}${area.task}`,
              readOnly: true,
            }),
          ].join('\n'),
        }
      },
    }),
  )
}
