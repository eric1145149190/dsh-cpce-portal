/**
 * Loose HTML form parsing for the CPCE login hops. The shared cpce-core parser
 * used by the library/LMS flows only recognises quoted attributes; the PolyU
 * Shibboleth bridge emits `<form action=… method="POST">` and `<input …>` with
 * unquoted values, so the portal needs this slightly more forgiving reader.
 * @module cpce-portal/forms
 */

/** Read one attribute, accepting double, single or unquoted values. */
function attributeOf(attrs, name) {
  const pattern = new RegExp(
    `(?:^|\\s)${name}\\s*=\\s*(?:"([^"]*)"|'([^']*)'|([^\\s>]+))`,
    'iu',
  )
  const match = String(attrs).match(pattern)
  if (match === null) return undefined
  return match[1] ?? match[2] ?? match[3]
}

/**
 * Parse the forms in a page. `<input>` elements without a `type` stay `text`,
 * exactly as browsers treat them; the one JS-submitted Shibboleth form is
 * recognised separately by its `myForm` name/id.
 */
export function parseLooseForms(html) {
  const forms = []
  const formPattern = /<form\b([^>]*)>([\s\S]*?)<\/form>/giu
  let formMatch
  while ((formMatch = formPattern.exec(String(html ?? ''))) !== null) {
    const attrs = formMatch[1]
    const body = formMatch[2]
    const inputs = []
    const inputPattern = /<(input|button|textarea|select)\b([^>]*?)(?:\/?>)/giu
    let inputMatch
    while ((inputMatch = inputPattern.exec(body)) !== null) {
      const tag = inputMatch[1].toLowerCase()
      const inputAttrs = inputMatch[2]
      const name = attributeOf(inputAttrs, 'name')
      if (name === undefined) continue
      const explicitType = attributeOf(inputAttrs, 'type')
      inputs.push({
        name,
        value: attributeOf(inputAttrs, 'value') ?? '',
        type: (explicitType ?? (tag === 'button' ? 'submit' : tag === 'input' ? 'text' : tag)).toLowerCase(),
        checked: /\bchecked\b/iu.test(inputAttrs),
      })
    }
    forms.push({
      name: attributeOf(attrs, 'name'),
      id: attributeOf(attrs, 'id'),
      action: attributeOf(attrs, 'action'),
      method: (attributeOf(attrs, 'method') ?? 'get').toLowerCase(),
      inputs,
    })
  }
  return forms
}

/**
 * A form the page's own JavaScript submits without asking the user: either all
 * of its controls are hidden/submit buttons (SAML auto-post), or it is the
 * PolyU bridge's `myForm` carrying a signed `data` field.
 */
export function autoSubmitForm(html) {
  return parseLooseForms(html).find((form) => {
    if (form.method !== 'post' || form.action === undefined || form.inputs.length === 0) return false
    if (form.inputs.every((input) => ['hidden', 'submit', 'button'].includes(input.type))) return true
    return /^myForm$/iu.test(form.id ?? '') || /^myForm$/iu.test(form.name ?? '')
  })
}

/** Serialise a parsed form, applying overrides. Submit buttons are not sent. */
export function looseFormBody(form, overrides = {}) {
  const fields = new URLSearchParams()
  const doneRadios = new Set()
  for (const input of form.inputs) {
    if (input.type === 'submit' || input.type === 'button' || input.type === 'image' || input.type === 'reset') {
      continue
    }
    if (input.type === 'radio') {
      if (doneRadios.has(input.name)) continue
      if (Object.hasOwn(overrides, input.name)) {
        doneRadios.add(input.name)
        fields.append(input.name, overrides[input.name])
        continue
      }
      if (!input.checked) continue
      doneRadios.add(input.name)
      fields.append(input.name, input.value)
      continue
    }
    if (input.type === 'checkbox') {
      if (input.checked) fields.append(input.name, input.value.length > 0 ? input.value : 'on')
      continue
    }
    fields.append(input.name, Object.hasOwn(overrides, input.name) ? overrides[input.name] : input.value)
  }
  return fields.toString()
}
