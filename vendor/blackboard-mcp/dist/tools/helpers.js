import { toBlackboardError } from '../lib/errors.js';
import { log } from '../lib/logger.js';
import { getActiveBlackboardClient } from '../../portal-integration.js';
export const text = (body) => ({
    content: [{ type: 'text', text: body }],
});
/**
 * Wraps a tool handler so every failure reaches the model as actionable text
 * rather than a protocol-level error.
 *
 * A thrown MCP error tells the model only that something broke. A returned
 * error with a hint ("run `blackboard-mcp auth login`") lets it either recover
 * or tell the user exactly what to do, which is the difference between a dead
 * end and a working session.
 */
export function guard(name, handler) {
    return async (args) => {
        const started = Date.now();
        try {
            const result = await handler(args);
            log.debug(`${name} ok`, { ms: Date.now() - started });
            return result;
        }
        catch (err) {
            // A dropped CPCE Portal session is retried by withSession() in the
            // portal integration; let that sentinel bubble up instead of
            // turning it into a dead-end MCP-style error payload.
            if (err && err.name === 'LoginRejectedError') throw err;
            const be = toBlackboardError(err);
            log.warn(`${name} failed: ${be.code}`, be.message);
            return { content: [{ type: 'text', text: be.describe() }], isError: true };
        }
    };
}
/**
 * A single client per process, created lazily.
 *
 * Construction reads the session off disk and decrypts it, so doing it per
 * tool call would mean a keychain round trip every time.
 */
export function getClient() {
    // The CPCE Portal integration binds one BlackboardClient to the current
    // tool call through AsyncLocalStorage; no on-disk bridge session is read.
    return Promise.resolve(getActiveBlackboardClient());
}
export function resetClient() {
    // Kept for source compatibility with the upstream call sites.
}
// ── output formatting ─────────────────────────────────────────────────────
/**
 * Renders rows as a compact markdown table.
 *
 * Tables beat JSON here: they cost roughly half the tokens for tabular data
 * and models read them accurately. Columns whose every value is empty are
 * dropped, so a tenant that does not populate a field does not pay for it.
 */
export function table(rows) {
    if (rows.length === 0)
        return '_No results._';
    const keys = Object.keys(rows[0]).filter((k) => rows.some((r) => r[k] !== undefined && r[k] !== ''));
    if (keys.length === 0)
        return '_No results._';
    const cell = (v) => v === undefined || v === null ? '' : String(v).replace(/\|/g, '\\|').replace(/\n/g, ' ');
    const lines = [
        `| ${keys.join(' | ')} |`,
        `| ${keys.map(() => '---').join(' | ')} |`,
        ...rows.map((r) => `| ${keys.map((k) => cell(r[k])).join(' | ')} |`),
    ];
    return lines.join('\n');
}
/** Truncates a string for display, marking that it was cut. */
export function clip(s, max = 300) {
    if (!s)
        return '';
    const flat = s.replace(/\s+/g, ' ').trim();
    return flat.length > max ? `${flat.slice(0, max)}...` : flat;
}
/** Formats an ISO timestamp (or epoch ms) as a short local date-time. */
export function when(value) {
    if (value === undefined || value === null || value === '')
        return '';
    const d = typeof value === 'number' ? new Date(value) : new Date(value);
    if (Number.isNaN(d.getTime()))
        return String(value);
    return d.toISOString().slice(0, 16).replace('T', ' ');
}
/** Days from now, as a signed human string ("in 3d", "4d overdue", "today"). */
export function relativeDue(iso) {
    if (!iso)
        return '';
    const d = new Date(iso);
    if (Number.isNaN(d.getTime()))
        return '';
    const days = Math.round((d.getTime() - Date.now()) / 86_400_000);
    if (days === 0)
        return 'today';
    if (days === 1)
        return 'tomorrow';
    if (days === -1)
        return '1d overdue';
    if (days < 0)
        return `${-days}d overdue`;
    return `in ${days}d`;
}
/** Section heading plus body, skipped entirely when the body is empty. */
export function section(title, body) {
    const trimmed = body.trim();
    return trimmed ? `\n## ${title}\n\n${trimmed}\n` : '';
}
/**
 * Normalises an ISO date/window from loose user input.
 *
 * Models pass "next week", "2026-09-15", or nothing at all; the calendar and
 * to-do endpoints require a concrete `since`/`until` pair.
 */
export function dateWindow(opts) {
    const now = new Date();
    const days = opts.days ?? 14;
    const since = opts.since ? new Date(opts.since) : new Date(now.getTime() - 7 * 86_400_000);
    const until = opts.until ? new Date(opts.until) : new Date(now.getTime() + days * 86_400_000);
    return { since: since.toISOString(), until: until.toISOString() };
}
//# sourceMappingURL=helpers.js.map
