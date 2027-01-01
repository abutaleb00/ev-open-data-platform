// Express application assembly.
//
// Kept separate from server.js so the app can be required without binding a
// port (for a smoke test, or to mount it behind something else). server.js
// owns process concerns: env validation, listen, signals, shutdown.

const express = require('express');
const cors = require('cors');
const helmet = require('helmet');
const { rateLimit, ipKeyGenerator } = require('express-rate-limit');

const { env } = require('./config/env');
const apiRoutes = require('./routes');
const { errorHandler, notFoundHandler } = require('./core/errorHandler');

const API_BASE = '/api/v1';

/**
 * IIS's Application Request Routing appends the client's source port to
 * X-Forwarded-For ("1.2.3.4:56789"). express-rate-limit's IP validation
 * rejects that, which would key the limiter by ip:port and let one client
 * bypass the limit simply by opening new connections.
 */
const stripForwardedPort = (ip) => {
    if (!ip) return ip;
    const bracketedIpv6WithPort = ip.match(/^\[(.+)\]:\d+$/);
    if (bracketedIpv6WithPort) return bracketedIpv6WithPort[1];
    const ipv4WithPort = ip.match(/^(\d{1,3}\.\d{1,3}\.\d{1,3}\.\d{1,3}):\d+$/);
    if (ipv4WithPort) return ipv4WithPort[1];
    return ip;
};

const createApp = () => {
    const app = express();

    // Required for correct client-IP resolution behind Nginx/Cloudflare, both
    // for rate limiting and for RequestLog/AuditLog IP capture. Do not remove.
    app.set('trust proxy', 1);
    app.disable('x-powered-by');

    app.use(
        helmet({
            // Lets the Next.js frontend pull uploaded media and logos directly.
            crossOriginResourcePolicy: { policy: 'cross-origin' }
        })
    );

    app.use(
        cors({
            origin: (origin, callback) => {
                // Server-to-server and tooling (Postman, curl) send no Origin.
                if (!origin) return callback(null, true);
                if (env.cors.allowedOrigins.includes(origin)) return callback(null, true);
                return callback(new Error('Cross-Origin Request Blocked: origin not permitted.'));
            },
            credentials: true,
            methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
            allowedHeaders: ['Content-Type', 'Authorization', 'X-Requested-With', 'Accept', 'x-api-key'],
            // OCPI pagination travels in headers; a browser can't read them unless exposed.
            exposedHeaders: ['X-Total-Count', 'X-Limit', 'Link', 'Retry-After']
        })
    );

    app.use(express.json({ limit: '10mb' }));
    app.use(express.urlencoded({ extended: true, limit: '10mb' }));

    // Blanket flood protection. Separate from the DB-configurable feed limiter
    // in src/middlewares/requestTracker.js - don't conflate the two.
    app.use(
        '/api/',
        rateLimit({
            windowMs: env.rateLimit.globalWindowMs,
            limit: env.rateLimit.globalMax,
            standardHeaders: 'draft-7',
            legacyHeaders: false,
            keyGenerator: (req) => ipKeyGenerator(stripForwardedPort(req.ip)),
            message: {
                success: false,
                message: 'Too many requests from this network. Access temporarily throttled.'
            }
        })
    );

    app.use('/uploads', express.static(env.uploadsDir, { maxAge: '7d', fallthrough: true }));

    app.use(API_BASE, apiRoutes);

    app.use(notFoundHandler);
    app.use(errorHandler);

    return app;
};

module.exports = { createApp, API_BASE };
