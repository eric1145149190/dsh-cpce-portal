# cpce-core

Shared source for the two local CPCE plugins (`library-plugin`,
`lms-plugin`). It is **not** a DSH plugin and has no
`cordis.patch.yml`; the plugins import its modules by relative path:

```js
import { signIn } from '../../插件源碼/cpce-core/auth.js'
```

What lives here:

- `forms.js` — HTML form parser (including ADFS radio groups).
- `auth.js` — SAML/ADFS sign-in flow shared by the library proxy and Blackboard.
- `credentials.js` — stored / inline / one-off credential resolution.
- `pdf.js` — pure-JS PDF text extraction.
- `paths.js` — session working directory, materials root, slugify.
- `cua.js` — Computer Use availability check and handoff text.
- `open.js` — open a URL in the user's default browser for a CUA handoff.

Because the plugins are linked from `C:/Users/32201/Documents/deepseek-harness/default-workspace`,
keep this directory beside them. If a plugin is packed for redistribution, copy
this directory into the package (or adjust the relative imports) first.
