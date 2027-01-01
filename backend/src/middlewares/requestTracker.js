// Traffic logging and the DB-configurable rate limiter for the public feed.
//
// Two independent limiters exist in this app and must not be conflated:
//   - the static globalRateLimiter in src/app.js (300 req / 15 min, all of /api)
//   - feedRateLimiter here, which reads its max/window/enabled from SystemConfig
//
// Caveat carried over from before: the cache is per-process, so the limit is
// per Node worker rather than global. That is still wrong under horizontal
// scaling - see docs/GAP_ANALYSIS.md.

const { rateLimit } = require('express-rate-limit');
const prisma = require('../config/prisma');
const { getClientIp } = require('../core/http');
const { ocpiError, STATUS } = require('../ocpi/envelope');
const { nowTimestamp } = require('../ocpi/normalize');

const DEFAULTS = { max: 100, windowSeconds: 300, enabled: true };

let config = { ...DEFAULTS };
let activeLimiter = null;

const clientIpOrLoopback = (req) => getClientIp(req) || '127.0.0.1';

const operatorRefFromRequest = (req) => {
    const fromPath = req.params?.operatorReferenceId;
    if (fromPath) return String(fromPath);
    const fromQuery = req.query?.operator_reference_id;
    return fromQuery ? String(fromQuery) : null;
};

const writeRequestLog = async (req, statusCode) => {
    try {
        await prisma.requestLog.create({
            data: {
                ipAddress: clientIpOrLoopback(req),
                endpoint: req.originalUrl || req.url,
                method: req.method,
                operatorReferenceId: operatorRefFromRequest(req),
                statusCode,
                userAgent: req.headers['user-agent'] || null
            }
        });
    } catch (error) {
        console.error('[requestTracker] failed to write request log:', error.message);
    }
};

/**
 * express-rate-limit takes windowMs as a fixed value at construction time (only
 * `limit` may be a function), so changing the window in SystemConfig used to
 * have no effect while still being reported in the 429 body. The limiter is
 * rebuilt instead whenever the window actually changes.
 */
const buildLimiter = (windowSeconds) =>
    rateLimit({
        windowMs: windowSeconds * 1000,
        limit: () => config.max,
        keyGenerator: clientIpOrLoopback,
        // Our keyGenerator already normalises proxy/IPv6 forms.
        validate: { keyGeneratorIpFallback: false },
        skip: () => !config.enabled,
        standardHeaders: true,
        legacyHeaders: false,

        // 429s are written here rather than by logApiRequest, which explicitly
        // skips them - logging in both places would double-count every throttle.
        handler: async (req, res, next, options) => {
            const retryAfterSeconds = Math.ceil(options.windowMs / 1000);
            await writeRequestLog(req, 429);

            res.setHeader('Retry-After', retryAfterSeconds);
            res.setHeader('X-RateLimit-Reset-After', retryAfterSeconds);

            return ocpiError(
                res,
                STATUS.CLIENT_ERROR,
                `Rate limit exceeded: ${config.max} requests per ${retryAfterSeconds}s. Retry after ${retryAfterSeconds}s.`,
                { httpStatus: 429 }
            );
        }
    });

activeLimiter = buildLimiter(DEFAULTS.windowSeconds);

/**
 * Re-reads SystemConfig into the in-memory cache. Called on boot and whenever
 * adminController.updateRateLimitConfig changes the stored values.
 */
const refreshRateLimitCache = async () => {
    try {
        const stored = await prisma.systemConfig.findFirst();
        if (!stored) return;

        const next = {
            max: stored.feedRateLimitMax || DEFAULTS.max,
            windowSeconds: stored.feedRateLimitWindow || DEFAULTS.windowSeconds,
            enabled: stored.rateLimitingEnabled ?? DEFAULTS.enabled
        };

        const windowChanged = next.windowSeconds !== config.windowSeconds;
        config = { ...next, lastFetched: nowTimestamp() };
        if (windowChanged) activeLimiter = buildLimiter(next.windowSeconds);
    } catch (error) {
        console.error('[requestTracker] failed to refresh rate limit cache:', error.message);
    }
};

/** Delegates to whichever limiter instance is current. */
const feedRateLimiter = (req, res, next) => activeLimiter(req, res, next);

/** Records every non-429 response against the public feed. */
const logApiRequest = (req, res, next) => {
    res.on('finish', () => {
        if (res.statusCode === 429) return;
        void writeRequestLog(req, res.statusCode);
    });
    next();
};

const getRateLimitConfig = () => ({ ...config });

module.exports = { feedRateLimiter, logApiRequest, refreshRateLimitCache, getRateLimitConfig };
