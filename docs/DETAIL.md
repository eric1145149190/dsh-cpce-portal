# CPCE library search

Indexes the two catalogue surfaces the CPCE Library actually runs, so an agent can
answer "does the library have this, where is it, and can I read it online" without
opening a browser.

## Tools

### `library_search`

Searches the Primo VE catalogue at `cpce-polyu.primo.exlibrisgroup.com` for the
configured view (`852HKPU_PCOPACE:CPCE`). Each row reports title, author, year,
format, holding location, call number, availability status, whether the record has
an online service, and the `docId` for the detail tool.

Parameters: `query`, and optionally `field` (`any`, `title`, `author`, `subject`,
`isbn`, `issn`), `format` (`all`, `physical`, `online`), `sort` (`relevance`,
`date`, `title`), `limit`, `offset`.

### `library_record`

Reads one record by `docId` and reports every holding: library, sub-location,
call number, availability, and the shelf-map link Primo publishes, plus the
catalogue page URL. Accepts `alma991004810591909021`, a bare record number, or a
record URL.

### `library_cite`

Turns records from `library_search` into references for a paper in APA 7 (default),
IEEE, Chicago, BibTeX or RIS. Each entry also states how the library provides the
item — print location and call number, or online access — so a reference list can
prefer what the library actually holds.

Parameters: `docIds` (1–10 record ids) and `style`.

### `library_databases`

Browses or searches the LibGuides database A-Z list at `cpce.libguides.com`,
returning each database title, its library-provided link, and its description.
`query` matches titles, alternate names and descriptions; omit it to list the
A-Z from the start.

### `library_exam`

Finds past examination papers by course code or subject title in the CPCE
examination-papers database, and optionally downloads the PDFs.

It signs in through the library proxy, posts the copyright undertaking once per
session, reads the subject index, and resolves each matching paper to its PDF.
Papers are keyed by academic year and term (`2526_1` = 2025/26 First term,
`2526_1_LA` = First term late assessment).

Parameters: `keyword`, and optionally `years` (`2025/26`, `2526` or `2025`),
`download`, and `limit`. With `download: true` the PDFs are written to
`exam-papers/<SUBJECT_CODE>/` under the session working directory. It also
accepts `username` and `password` for a one-shot sign-in; see *When no account is
stored*.

### `library_login`

Signs in to the library proxy and reports what the exam-paper database answers.
The flow is EZproxy → SAML request → ADFS sign-in form → SAML response → proxy
session, run over one cookie jar. It never writes the password anywhere it could
be logged. It also accepts `username` and `password` for a one-shot sign-in.

The bundle reads these references by default; set them in
`$DSH_HOME/.credentials.yaml` under `refs:`, or in `$DSH_HOME/.env`:

```yaml
refs:
  CPCE_USERNAME: your-student-id-or-account
  CPCE_PASSWORD: your-password
```

The ADFS at CPCE expects the AD domain prefix, so the row sets
`usernamePrefix: 'student\'`; the account is sent as `student\<id>`.
`usernameRef`, `passwordRef`, `usernamePrefix`, `usernameSuffix` and `examUrl`
in the bundle config override those defaults.

### When no account is stored

`library_exam` and `library_login` resolve the account in one order:

1. `username` + `password` passed on the call itself
2. the two stored references
3. a one-off question to the user, through the user-questions seam

A prompted or in-call account is used for that sign-in only. It is never written
to the config, the credential store, or a file, and it is scrubbed from any error
text. The proxy session it creates stays in memory for `sessionTtlMs`, so an
immediately following lookup does not ask again.

After a successful one-shot sign-in the result ends with a short note stating
that nothing was saved, and naming the exact `refs:` lines and file path that
would make it permanent. When no prompt is possible (headless run, no answerer,
or a subagent caller) the tool instead throws an error telling the agent to ask
for the account and retry with `username`/`password`.

### `library_save_references`

Saves references for one writing topic into `library-materials/references/<topic>/`.
One folder per topic, and entries accumulate across calls, so a topic folder grows
into the bibliography for that paper.

Parameters: `topic` (the folder name, any language), `docIds` (1–20), and
`style`. Each call writes:

- `references-<style>.md`, `references.bib` or `references.ris` — citations only,
  ready to paste
- `access.md` — where each item is available in the library, plus catalogue links
- `index.json` — the accumulated metadata every style is regenerated from

Every style the folder already has is rewritten on each save, so lists never drift
out of sync. The folder name is slugged (spaces to hyphens, unsafe characters
removed) but keeps Chinese characters.

### `library_materials`

Lists the collected tree: exam papers per subject, references per topic.

## Collected materials

Everything the tools save goes under one root in the session working directory:

```
library-materials/
  exam-papers/
    SEHS3313_SPD3313/          one folder per subject code
      2425_1_SEHS3313.pdf
      ...
  references/
    maintainable-software-design/   one folder per writing topic
      references-apa.md
      access.md
      index.json
```

## Behaviour and limits

- Catalogue search and the database list are anonymous guest reads. No credential
  is sent for them.
- The exam-paper tools sign in through the library proxy with the stored account.
  The proxy session is cached for `sessionTtlMs` so a follow-up lookup does not
  replay ADFS, and a dropped session is re-established once automatically. A
  first search also caches the subject index for `catalogTtlMs`; the index is
  about half a megabyte, and repeat searches skip it.
- Availability reflects what Primo reports at request time; it is not a live
  shelf check and can lag a physical reshelving.
- Per-record item-level status (on loan, due date, hold count) needs a signed-in
  catalogue session and is not returned.
- Database and e-resource links route through the library proxy. Full text
  normally requires a PolyU NetID or the campus network; the plugin returns the
  link and does not download subscribed articles.
- Requests, renewals, holds and fine payments are account writes and are
  intentionally out of scope.
- `format` filtering widens the underlying fetch and then trims to `limit`, so a
  narrow filter still fills a page; page with `offset` to see more.
- Exam papers and reference files are written with the session working directory
  as the root. A different workspace therefore starts with its own materials tree.

## Configuration

The bundle patch inserts one row; every field of the config is optional and
defaults to the CPCE view:

| Key | Default |
| --- | --- |
| `primoHost` | `https://cpce-polyu.primo.exlibrisgroup.com` |
| `vid` | `852HKPU_PCOPACE:CPCE` |
| `inst` | `852HKPU_PCOPACE` |
| `tab` | `Default` |
| `scope` | `MyInstitution` |
| `lang` | `en` |
| `libguidesHost` | `https://cpce.libguides.com` |
| `libguidesSiteId` | `21396` |
| `timeoutMs` | `20000` |
| `maxResults` | `25` |
| `examUrl` | `https://libresaccess3-cpce-polyu-edu-hk.libproxy.cpce-polyu.edu.hk/exampaper/search` |
| `usernameRef` | `CPCE_USERNAME` |
| `passwordRef` | `CPCE_PASSWORD` |
| `usernamePrefix` | `student\` (set by the bundle row) |
| `usernameSuffix` | empty |
| `sessionTtlMs` | `600000` (10 minutes) |
| `catalogTtlMs` | `1800000` (30 minutes) |
| `materialsDir` | `library-materials` |

Pointing `primoHost`/`vid`/`inst` at another Ex Libris view reuses the same tools
for a different institution's catalogue.

## Package layout

```
index.js            settings resolution, apply(), tool groups
lib/shared.js       string and collection helpers, bounded concurrency
lib/http.js         anonymous JSON fetch and request signals
lib/primo.js        Primo VE queries, record projection, holdings
lib/citation.js     citation metadata and APA/IEEE/Chicago/BibTeX/RIS formatting
lib/libguides.js    databases A-Z parsing
lib/forms.js        HTML form reader and urlencoded bodies
lib/session.js      cookie jar, EZproxy/SAML sign-in, session cache
lib/credentials.js  credential order: in-call, stored, one-off prompt
lib/exam.js         exam index, paper keys, copyright gate
lib/materials.js    collected-materials tree and bibliography files
tools/*.js          one module per tool group
```

The library tools have no third-party dependencies: a bundle installed from a local
directory is linked into the profile, so bare imports of packages shipped with
DSH would not resolve from this directory. The v1.1.0 Blackboard bridge vendors
its own small runtime under `vendor/blackboard-mcp/` (zod, unpdf and friends).
