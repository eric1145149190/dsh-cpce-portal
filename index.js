/**
 * CPCE Portal (The Hong Kong Polytechnic University) host plugin.
 *
 * One bundle for the student's day-to-day systems:
 *
 * - CPCE Portal SSO at `ssoportal4.cpce-polyu.edu.hk`, plus the portal's links
 *   to Webmail, My.SPEED and Blackboard Ultra.
 * - Webmail at `webmail.cpce-polyu.edu.hk` → Microsoft 365 Outlook. The plugin
 *   obtains a short-lived delegated Outlook token with the same student account
 *   and uses the Outlook REST API for folders, messages, search and sending.
 * - My.SPEED at `www48.polyu.edu.hk/myspeed_new`: signs in through CPCE SAML /
 *   PolyU Shibboleth, then calls the portal's own read-only JSON APIs for the
 *   personal timetable, exam timetable, enrolled subjects and programme.
 * - Blackboard Learn Ultra at `lms.cpce-polyu.edu.hk`: the complete lms_*
 *   course, material and grade toolset, migrated from the former lms plugin.
 * - Library catalogue, databases, closed exam papers and article workflow:
 *   the existing library_* / paper_* / read_* / pages_* / cnki_* / workflow
 *   tools are retained, so upgrading the library plugin loses no capability.
 *
 * The bundle has no third-party dependencies on purpose: a bundle installed from
 * a local directory is linked into the profile, so a bare import of a package
 * shipped with dsh would not resolve from this package's own directory.
 * @module cpce-portal
 */

import { clamp, toInt } from './lib/shared.js'
import { registerCatalogueTools } from './tools/catalogue.js'
import { registerCnkiTools } from './tools/cnki.js'
import { registerDatabaseTools } from './tools/databases.js'
import { registerExamTools } from './tools/exam.js'
import { registerMaterialsTools } from './tools/materials.js'
import { registerPagesTools } from './tools/pages.js'
import { registerPaperTools } from './tools/papers.js'
import { registerReadTools } from './tools/read.js'
import { registerReferenceTools } from './tools/references.js'
import { registerWorkflowTools } from './tools/workflow.js'
import { registerPortalTools } from './tools/portal.js'
import { registerMySpeedTools } from './tools/myspeed.js'
import { registerWebmailTools } from './tools/webmail.js'
import { resolveSettings as resolveLmsSettings } from './lms/lib/settings.js'
import { registerLoginTool } from './lms/tools/login.js'
import { registerCoursesTool } from './lms/tools/courses.js'
import { registerNotesTool } from './lms/tools/notes.js'
import { registerGradesTool } from './lms/tools/grades.js'
import { registerAssignmentTool } from './lms/tools/assignment.js'
import { registerMaterialsTool } from './lms/tools/materials.js'
import { registerUiTool } from './lms/tools/ui.js'
import { registerBlackboardTools } from './vendor/blackboard-mcp/portal-integration.js'

/** Cordis Loader identity. */
export const name = 'cpce-portal'

/** Services this plugin registers into. */
export const inject = ['tools']

const DEFAULTS = {
  primoHost: 'https://cpce-polyu.primo.exlibrisgroup.com',
  vid: '852HKPU_PCOPACE:CPCE',
  inst: '852HKPU_PCOPACE',
  tab: 'Default',
  scope: 'MyInstitution',
  lang: 'en',
  libguidesHost: 'https://cpce.libguides.com',
  libguidesSiteId: 21396,
  examUrl: 'https://libresaccess3-cpce-polyu-edu-hk.libproxy.cpce-polyu.edu.hk/exampaper/search',
  usernameRef: 'CPCE_USERNAME',
  passwordRef: 'CPCE_PASSWORD',
  usernamePrefix: '',
  usernameSuffix: '',
  timeoutMs: 20000,
  paperTimeoutMs: 60000,
  maxResults: 25,
  sessionTtlMs: 600000,
  catalogTtlMs: 1800000,
  materialsDir: 'library-materials',
  openOnFailure: true,
  persistSession: true,
  persistTtlMs: 28800000,
  pythonPath: '',
  portalBaseUrl: 'https://ssoportal4.cpce-polyu.edu.hk/',
  mySpeedUrl: 'https://www48.polyu.edu.hk/myspeed_new',
  webmailUrl: 'https://webmail.cpce-polyu.edu.hk',
  webmailApiBase: 'https://outlook.office.com/api/v2.0',
  webmailTokenUrl: 'https://login.microsoftonline.com/organizations/oauth2/v2.0/token',
  webmailClientId: '9199bf20-a13f-4107-85dc-02114787ef48',
  webmailScope: 'https://outlook.office.com/.default offline_access',
  emailDomain: 'common.cpce-polyu.edu.hk',
  portalDir: 'portal-materials',
  webmailMaxBytes: 26214400,
}

/**
 * Resolve the row config into the settings the tools use.
 *
 * Config is read without a schema because a linked local bundle cannot import
 * `@deepseek-ai/schemastery`; every key is optional and falls back to the CPCE
 * view above.
 *
 * @param config - the bundle row's config, possibly absent.
 * @returns resolved settings.
 */
function resolveSettings(config) {
  const options = config ?? {}
  const text = (key) => String(options[key] ?? DEFAULTS[key])
  return {
    primoHost: text('primoHost').replace(/\/+$/u, ''),
    vid: text('vid'),
    inst: text('inst'),
    tab: text('tab'),
    scope: text('scope'),
    lang: text('lang'),
    libguidesHost: text('libguidesHost').replace(/\/+$/u, ''),
    libguidesSiteId: toInt(options.libguidesSiteId, DEFAULTS.libguidesSiteId),
    examUrl: text('examUrl'),
    usernameRef: text('usernameRef'),
    passwordRef: text('passwordRef'),
    usernamePrefix: text('usernamePrefix'),
    usernameSuffix: text('usernameSuffix'),
    timeoutMs: Math.max(1000, toInt(options.timeoutMs, DEFAULTS.timeoutMs)),
    paperTimeoutMs: Math.max(1000, toInt(options.paperTimeoutMs, DEFAULTS.paperTimeoutMs)),
    maxResults: clamp(toInt(options.maxResults, DEFAULTS.maxResults), 1, 50),
    sessionTtlMs: Math.max(0, toInt(options.sessionTtlMs, DEFAULTS.sessionTtlMs)),
    catalogTtlMs: Math.max(0, toInt(options.catalogTtlMs, DEFAULTS.catalogTtlMs)),
    materialsDir: text('materialsDir').trim() || DEFAULTS.materialsDir,
    openOnFailure: options.openOnFailure !== false,
    persistSession: options.persistSession !== false,
    persistTtlMs: Math.max(0, toInt(options.persistTtlMs, DEFAULTS.persistTtlMs)),
    pythonPath: text('pythonPath').trim(),
    portalBaseUrl: text('portalBaseUrl').replace(/\/+$/u, ''),
    mySpeedUrl: text('mySpeedUrl').replace(/\/+$/u, ''),
    webmailUrl: text('webmailUrl').replace(/\/+$/u, ''),
    webmailApiBase: text('webmailApiBase').replace(/\/+$/u, ''),
    webmailTokenUrl: text('webmailTokenUrl'),
    webmailClientId: text('webmailClientId').trim(),
    webmailScope: text('webmailScope').trim(),
    emailDomain: text('emailDomain').trim(),
    portalDir: text('portalDir').trim() || DEFAULTS.portalDir,
    webmailMaxBytes: Math.max(1048576, toInt(options.webmailMaxBytes, DEFAULTS.webmailMaxBytes)),
  }
}

/**
 * Register the portal, My.SPEED, Webmail, Blackboard and library tools.
 *
 * @param ctx - Cordis context providing `ctx.tools` and the optional
 *   `credentials`, `userQuestions` and `workingDirectory` services.
 * @param config - the bundle row's config.
 */
export function apply(ctx, config) {
  const settings = resolveSettings(config)
  const lmsSettings = resolveLmsSettings(config)
  registerCatalogueTools(ctx, settings)
  registerDatabaseTools(ctx, settings)
  registerReferenceTools(ctx, settings)
  registerExamTools(ctx, settings)
  registerMaterialsTools(ctx, settings)
  registerPaperTools(ctx, settings)
  registerReadTools(ctx, settings)
  registerPagesTools(ctx, settings)
  registerCnkiTools(ctx, settings)
  registerWorkflowTools(ctx, settings)
  registerLoginTool(ctx, lmsSettings)
  registerCoursesTool(ctx, lmsSettings)
  registerNotesTool(ctx, lmsSettings)
  registerGradesTool(ctx, lmsSettings)
  registerAssignmentTool(ctx, lmsSettings)
  registerMaterialsTool(ctx, lmsSettings)
  registerUiTool(ctx, lmsSettings)
  registerPortalTools(ctx, settings)
  registerMySpeedTools(ctx, settings)
  registerWebmailTools(ctx, settings)
  registerBlackboardTools(ctx, lmsSettings)
}
