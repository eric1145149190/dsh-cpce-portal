/**
 * Library entry point.
 *
 * Importing `blackboard-mcp` gives you the client and server pieces directly,
 * so the package is usable as a Blackboard SDK without going through MCP.
 */
export { BlackboardClient, displayName, courseLabel, isContainer, fileDetailOf } from './client/index.js';
export { HttpClient } from './client/http.js';
export * from './client/types.js';
export { DEFAULT_ENDPOINTS, loadEndpoints, expand, saveProfile, } from './client/endpoints.js';
export { Session, logout, DEFAULT_USER_AGENT } from './auth/session.js';
export { login, loginFromBrowser, parseCookieInput, } from './auth/login.js';
export { discoverProfiles, discoverInstances, readBrowserCookies, } from './auth/browsers.js';
export { refreshSession } from './auth/saml.js';
export { importHar } from './auth/har.js';
export { createServer, startStdio, SERVER_NAME, SERVER_VERSION } from './server.js';
export { install, CLIENTS, serverEntry } from './install.js';
export { loadConfigOrNull, saveConfig, normaliseBaseUrl, ConfigSchema } from './config.js';
export { BlackboardError, toBlackboardError } from './lib/errors.js';
export { downloadToDisk, rawFileUrl, safeFileName, fmtBytes } from './lib/files.js';
export { extractText, htmlToText, extractEmbeddedFiles } from './lib/extract.js';
export { recogniseExternalDocument, fetchExternalDocument, linkTargetOf, externalFileName, } from './lib/external.js';
export { setLogLevel } from './lib/logger.js';
//# sourceMappingURL=index.js.map