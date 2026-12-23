/**
 * Minimal HTML form reader, enough for the SAML pages the Blackboard sign-in
 * chain serves (ADFS forms authentication and hidden auto-submit hops).
 * @module cpce-lms/forms
 */

/** Read one attribute out of a raw HTML tag body. */
function attributeOf(attrs, name) {
  const match = String(attrs).match(new RegExp(`${name}\\s*=\\s*"([^"]*)"`, 'iu'))
  return match === null ? undefined : match[1]
}

/**
 * Parse every form in a document.
 *
 * @param html - the page body.
 * @returns each form's action, method, and named inputs.
 */
export function parseForms(html) {
  const forms = []
  const formPattern = /<form\b([^>]*)>([\s\S]*?)<\/form>/giu
  let formMatch
  while ((formMatch = formPattern.exec(String(html))) !== null) {
    const attrs = formMatch[1]
    const body = formMatch[2]
    const inputs = []
    const inputPattern = /<input\b([^>]*?)\/?>/giu
    let inputMatch
    while ((inputMatch = inputPattern.exec(body)) !== null) {
      const inputAttrs = inputMatch[1]
      const name = attributeOf(inputAttrs, 'name')
      if (name === undefined) continue
      inputs.push({
        name,
        value: attributeOf(inputAttrs, 'value') ?? '',
        type: (attributeOf(inputAttrs, 'type') ?? 'text').toLowerCase(),
        checked: /\bchecked\b/iu.test(inputAttrs),
      })
    }
    forms.push({
      action: attributeOf(attrs, 'action'),
      method: (attributeOf(attrs, 'method') ?? 'get').toLowerCase(),
      inputs,
    })
  }
  return forms
}

/** A form the browser would submit on its own: POST, all hidden, has an action. */
export function autoForm(html) {
  return parseForms(html).find(
    (form) =>
      form.method === 'post' &&
      form.action !== undefined &&
      form.inputs.length > 0 &&
      form.inputs.every((input) => input.type === 'hidden'),
  )
}

/** The form that carries credential fields. */
export function loginForm(html) {
  return parseForms(html).find(
    (form) =>
      form.method === 'post' &&
      form.action !== undefined &&
      form.inputs.some((input) => input.type === 'password'),
  )
}

/**
 * Serialise a form's inputs as a urlencoded body, applying overrides by name.
 *
 * @param form - the parsed form.
 * @param overrides - values to substitute, keyed by input name.
 * @returns the request body.
 */
export function formBody(form, overrides = {}) {
  const fields = new URLSearchParams()
  const doneGroups = new Set()
  for (const input of form.inputs) {
    // 单选组只能提交一个值；整组一起塞进 body 会被 ADFS 判成非法登录
    if (input.type === 'radio') {
      if (doneGroups.has(input.name)) continue
      if (Object.hasOwn(overrides, input.name)) {
        doneGroups.add(input.name)
        fields.append(input.name, overrides[input.name])
        continue
      }
      if (!input.checked) continue
      doneGroups.add(input.name)
      fields.append(input.name, input.value)
      continue
    }
    if (Object.hasOwn(overrides, input.name)) {
      fields.append(input.name, overrides[input.name])
      continue
    }
    if (input.type === 'checkbox') {
      if (input.checked) fields.append(input.name, input.value.length > 0 ? input.value : 'on')
      continue
    }
    fields.append(input.name, input.value)
  }
  return fields.toString()
}
