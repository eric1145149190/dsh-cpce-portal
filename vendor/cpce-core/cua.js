/**
 * CUA (Computer Use) handoff helpers.
 *
 * A plugin cannot drive the desktop itself: the model-facing CUA entry is
 * cua_run_code / the PTC cua object. What a plugin can do is prepare the target
 * and tell the model whether Computer Use is enabled in this profile, so the
 * model can take over the browser when the API path is blocked or missing.
 */

/** Whether a native Computer Use provider looks active in this profile. */
export function computerUseReady(ctx) {
  try {
    return ctx.get('cuaPrograms') !== undefined || ctx.get('cuaAccess') !== undefined
  } catch {
    return false
  }
}

/**
 * Build the standard fallback paragraph appended to a tool result.
 *
 * @param ctx - plugin context.
 * @param options.url - page to open.
 * @param options.task - what the model should do there.
 * @param options.readOnly - true for observation only; false for an action that
 *   needs explicit user confirmation.
 */
export function cuaFallbackHint(ctx, { url, task, readOnly = true } = {}) {
  const lines = ['', '—— Computer Use 兜底 ——']
  if (!computerUseReady(ctx)) {
    lines.push(
      '当前 profile 没有启用 Computer Use。用户可以在 Plugins → Built-in plugin settings → Computer use 打开；否则请按上面的链接手动处理。',
    )
    return lines.join('\n')
  }
  lines.push('Computer Use 已启用：请用 `cua_run_code` 接手用户已登录的浏览器。')
  if (url) lines.push(`- 目标地址：${url}`)
  if (task) lines.push(`- 任务：${task}`)
  lines.push(
    readOnly
      ? '- 这是只读操作；不要提交表单、不要付款、不要删除内容。'
      : '- 这是写操作；执行前必须让用户确认具体对象与内容。',
  )
  lines.push('- 先确认浏览器和登录状态；需要验证码、二次验证或扫码登录时停下来让用户完成，再继续。')
  lines.push('- 插件本身不能直接调用 CUA；这一步由 agent 通过 cua_run_code 完成。')
  return lines.join('\n')
}
