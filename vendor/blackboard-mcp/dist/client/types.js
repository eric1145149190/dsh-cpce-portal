/**
 * Domain types for the Blackboard Learn **Ultra internal API** (`/learn/api/v1`).
 *
 * Shapes verified against a live-tenant HAR capture. Note this API differs
 * substantially from the documented public REST API: `contentHandler` is a bare
 * string rather than an object, rich text arrives as `{rawText, displayText}`,
 * and `paging` carries `count`/`offset` rather than only a next-page link.
 *
 * Treat nearly every field as optional. Tenants disable features and
 * instructors leave things unset.
 */
export {};
//# sourceMappingURL=types.js.map