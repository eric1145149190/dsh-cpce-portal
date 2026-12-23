/**
 * Credential acquisition shared by the CPCE library and LMS plugins.
 *
 * Order: values supplied on the call itself, then the stored references, then a
 * one-off prompt to the human. Nothing here writes a secret anywhere; a prompted
 * or inline password lives only for the call that used it.
 */

/** Whether a resolved value counts as present. */
function present(value) {
  return typeof value === 'string' && value.trim().length > 0
}

/** Read one reference without throwing. */
async function resolveRef(credentials, name) {
  try {
    const resolved = await credentials.resolve(name)
    return resolved === undefined ? undefined : resolved.value
  } catch {
    return undefined
  }
}

/** Read both stored references. */
export async function readStoredCredentials(ctx, settings) {
  const credentials = ctx.get('credentials')
  if (credentials === undefined) return undefined
  const [username, password] = await Promise.all([
    resolveRef(credentials, settings.usernameRef),
    resolveRef(credentials, settings.passwordRef),
  ])
  if (!present(username) || !present(password)) return undefined
  return { username: username.trim(), password, source: 'stored' }
}

/** Pull one free-text answer out of a returned batch. */
function answerText(answer, id) {
  const item = answer?.answers?.find((entry) => entry.id === id)
  if (item === undefined) return ''
  if (present(item.custom)) return item.custom.trim()
  const selected = Array.isArray(item.selected) ? item.selected[0] : undefined
  return present(selected) ? selected.trim() : ''
}

/** Ask the human for the account once, through the user-questions seam. */
export async function promptForCredentials(ctx, exec, settings, copy = {}) {
  const questions = ctx.get('userQuestions')
  if (questions === undefined) return undefined
  const prefix = settings.usernamePrefix.length > 0 ? settings.usernamePrefix : ''
  const question =
    typeof copy.usernameQuestion === 'function'
      ? copy.usernameQuestion(prefix)
      : `请输入 ${copy.product ?? 'CPCE'} 账号${prefix.length > 0 ? `（不含 ${prefix} 前缀）` : ''}，仅用于本次访问。`
  let answer
  try {
    answer = await questions.ask({
      agent: exec.agent,
      signal: exec.signal,
      questions: [
        {
          id: 'username',
          header: copy.usernameHeader ?? `${copy.product ?? 'CPCE'} 账号`,
          question,
          detail: '只用于这一次登录，不会写入配置或凭据库。',
        },
        {
          id: 'password',
          header: '密码',
          question: copy.passwordQuestion ?? '请输入账号密码，仅用于本次访问。',
          detail: '只用于这一次登录，不会写入配置或凭据库。',
        },
      ],
    })
  } catch {
    return undefined
  }
  const username = answerText(answer, 'username')
  const password = answerText(answer, 'password')
  if (!present(username) || !present(password)) return undefined
  return { username, password, source: 'prompted' }
}

/** Guidance appended after a one-shot sign-in succeeds. */
export function saveGuidance(settings, copy = {}) {
  const home = process.env.DSH_HOME
  const file = home === undefined ? '$DSH_HOME/.credentials.yaml' : `${home}\\.credentials.yaml`
  const placeholder = copy.usernamePlaceholder ?? '账号'
  const tag = typeof copy.guidanceTag === 'function' ? copy.guidanceTag(settings) : (copy.guidanceTag ?? '')
  return [
    '',
    '———',
    `本次账号密码仅用于这一次访问，没有保存。${tag}`,
    '若希望日后免填写，把它写入凭据库文件：',
    `  ${file}`,
    '在顶层的 refs: 下加两行：',
    `  ${settings.usernameRef}: <${placeholder}>`,
    `  ${settings.passwordRef}: <密码>`,
    '保存后文件会被自动重载，无需重启；下次调用将直接使用库里的账号。',
  ].join('\n')
}

/** Obtain credentials for one call. */
export async function resolveCredentials(ctx, settings, exec, inline = {}, copy = {}) {
  const inlineUsername = present(inline.username) ? inline.username.trim() : ''
  const inlinePassword = present(inline.password) ? inline.password : ''
  if (inlineUsername.length > 0 && inlinePassword.length > 0) {
    return { username: inlineUsername, password: inlinePassword, source: 'inline' }
  }

  const stored = await readStoredCredentials(ctx, settings)
  if (stored !== undefined) return stored

  const prompted = await promptForCredentials(ctx, exec, settings, copy)
  if (prompted !== undefined) return prompted

  const message =
    typeof copy.missingMessage === 'function'
      ? copy.missingMessage(settings)
      : `No CPCE account is stored (${settings.usernameRef} / ${settings.passwordRef}). Ask the user for the account, then call this tool again with the username and password arguments: they are used for that call only and are never saved. Do not guess or reuse a value.`
  throw new Error(message)
}
