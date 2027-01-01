// Request-shaped helpers that were previously copy-pasted into most
// controllers. One definition means one place to fix when a proxy, a header or
// a pagination default changes.

/**
 * The real client IP behind Nginx/Cloudflare/IIS ARR.
 *
 * `app.set('trust proxy', 1)` already makes req.ip correct in most setups, but
 * IIS's Application Request Routing appends the client's source port
 * ("1.2.3.4:56789"), so the raw header is read and the port stripped.
 */
const getClientIp = (req) => {
    const forwardedFor = req.headers['x-forwarded-for'];
    const candidate = forwardedFor
        ? String(forwardedFor).split(',')[0].trim()
        : req.ip || req.socket?.remoteAddress || null;

    if (!candidate) return null;

    const bracketedIpv6WithPort = candidate.match(/^\[(.+)\]:\d+$/);
    if (bracketedIpv6WithPort) return bracketedIpv6WithPort[1];

    const ipv4WithPort = candidate.match(/^(\d{1,3}\.\d{1,3}\.\d{1,3}\.\d{1,3}):\d+$/);
    if (ipv4WithPort) return ipv4WithPort[1];

    return candidate;
};

/**
 * Pulls an integer primary key out of a path/body value that may be an OCPI
 * GUID, a prefixed string ("loc_42") or an actual number. Returns null when
 * there is no integer to be had, so callers can 400 instead of querying id 0.
 */
const parseNumericId = (value) => {
    if (value === null || value === undefined || value === '') return null;
    if (typeof value === 'number') return Number.isInteger(value) ? value : null;
    const cleaned = String(value).replace(/^\D+/g, '');
    const parsed = parseInt(cleaned, 10);
    return Number.isNaN(parsed) ? null : parsed;
};

const DEFAULT_PAGE_SIZE = 25;
const MAX_PAGE_SIZE = 100;

/** Clamped, never-NaN pagination derived from ?page= and ?limit=. */
const parsePagination = (query = {}, { defaultLimit = DEFAULT_PAGE_SIZE, maxLimit = MAX_PAGE_SIZE } = {}) => {
    const page = Math.max(1, parseInt(query.page, 10) || 1);
    const limit = Math.max(1, Math.min(maxLimit, parseInt(query.limit, 10) || defaultLimit));
    return { page, limit, skip: (page - 1) * limit };
};

/** Parses a JSON-encoded String column without throwing. */
const safeJsonParse = (value, fallback = null) => {
    if (value === null || value === undefined) return fallback;
    if (typeof value === 'object') return value;
    const text = String(value).trim();
    if (text === '') return fallback;
    try {
        return JSON.parse(text);
    } catch (_) {
        return fallback;
    }
};

module.exports = {
    getClientIp,
    parseNumericId,
    parsePagination,
    safeJsonParse,
    DEFAULT_PAGE_SIZE,
    MAX_PAGE_SIZE
};
