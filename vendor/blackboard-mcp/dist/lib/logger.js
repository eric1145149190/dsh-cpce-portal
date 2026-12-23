/**
 * Structured stderr logger.
 *
 * CRITICAL: never write to stdout. Under the stdio transport, stdout is the
 * JSON-RPC channel and any stray byte corrupts the protocol stream.
 */
const LEVELS = { silent: 0, error: 1, warn: 2, info: 3, debug: 4 };
function resolveLevel() {
    const raw = (process.env.BLACKBOARD_MCP_LOG_LEVEL ?? '').toLowerCase();
    return raw in LEVELS ? raw : 'info';
}
let current = resolveLevel();
export function setLogLevel(level) {
    current = level;
}
function emit(level, msg, meta) {
    if (LEVELS[current] < LEVELS[level])
        return;
    const ts = new Date().toISOString();
    let line = `${ts} ${level.toUpperCase().padEnd(5)} ${msg}`;
    if (meta !== undefined) {
        try {
            line += ` ${typeof meta === 'string' ? meta : JSON.stringify(meta)}`;
        }
        catch {
            line += ' [unserialisable meta]';
        }
    }
    process.stderr.write(`${line}\n`);
}
export const log = {
    error: (msg, meta) => emit('error', msg, meta),
    warn: (msg, meta) => emit('warn', msg, meta),
    info: (msg, meta) => emit('info', msg, meta),
    debug: (msg, meta) => emit('debug', msg, meta),
};
/** Redacts cookie/token-ish values before they reach a log line. */
export function redact(value) {
    if (value.length <= 8)
        return '***';
    return `${value.slice(0, 4)}…${value.slice(-2)} (${value.length} chars)`;
}
//# sourceMappingURL=logger.js.map