// Single, validated view of the environment.
//
// Reading process.env directly from a controller means a typo'd variable name
// fails silently at request time, in production, on one code path. Everything
// is resolved once here, at boot, and anything genuinely required is checked
// loudly before the server starts listening.

const path = require('path');
require('dotenv').config({ path: path.join(__dirname, '..', '..', '.env') });

const str = (name, fallback = null) => {
    const raw = process.env[name];
    if (raw === undefined || raw === null || String(raw).trim() === '') return fallback;
    return String(raw).trim();
};

const int = (name, fallback) => {
    const raw = str(name);
    if (raw === null) return fallback;
    const parsed = parseInt(raw, 10);
    return Number.isNaN(parsed) ? fallback : parsed;
};

const list = (name, fallback = []) => {
    const raw = str(name);
    if (raw === null) return fallback;
    return raw.split(',').map((v) => v.trim()).filter(Boolean);
};

const nodeEnv = str('NODE_ENV', 'development');

const env = {
    nodeEnv,
    isProduction: nodeEnv === 'production',
    port: int('PORT', 5000),

    databaseUrl: str('DATABASE_URL'),
    jwtSecret: str('JWT_SECRET'),

    // Falls back to JWT_SECRET for backwards compatibility, but set it
    // explicitly in production so rotating one secret doesn't invalidate the
    // other - see CLAUDE.md.
    apiKeyPepper: str('API_KEY_PEPPER') || str('JWT_SECRET'),

    frontendUrl: str('FRONTEND_URL', 'http://localhost:3000'),

    // Absolute base the API serves itself on, used to rewrite uploaded-media
    // URLs so they don't resolve to the backend's own loopback address.
    apiPublicUrl: str('API_PUBLIC_URL'),

    mail: {
        host: str('MAIL_HOST'),
        port: int('MAIL_PORT', 587),
        user: str('MAIL_USER'),
        pass: str('MAIL_PASS'),
        from: str('SYSTEM_EMAIL_FROM') || str('MAIL_USER'),
        get isConfigured() {
            return Boolean(this.host && this.user && this.pass);
        }
    },

    cors: {
        allowedOrigins: list('CORS_ALLOWED_ORIGINS', [
            'https://evopen.co.uk',
            'https://www.evopen.co.uk',
            'http://localhost:3000',
            'http://127.0.0.1:3000'
        ])
    },

    rateLimit: {
        globalWindowMs: int('GLOBAL_RATE_LIMIT_WINDOW_MS', 15 * 60 * 1000),
        globalMax: int('GLOBAL_RATE_LIMIT_MAX', 300)
    },

    uploadsDir: str('UPLOADS_DIR', path.join(__dirname, '..', '..', 'uploads'))
};

/**
 * Fails fast on anything the app genuinely cannot run without. Called from
 * server.js before listen(), never at import time, so tooling that only needs
 * to require a module (the OCPI self-check, for instance) still works.
 */
const assertRequired = () => {
    const missing = [];
    if (!env.databaseUrl) missing.push('DATABASE_URL');
    if (!env.jwtSecret) missing.push('JWT_SECRET');

    if (missing.length > 0) {
        throw new Error(
            `Missing required environment variable(s): ${missing.join(', ')}. ` +
            'Set them in backend/.env before starting the server.'
        );
    }

    if (env.isProduction && !str('API_KEY_PEPPER')) {
        console.warn('[env] API_KEY_PEPPER is unset; falling back to JWT_SECRET. Set it explicitly in production.');
    }

    if (!env.mail.isConfigured) {
        console.warn('[env] Mail is not configured (MAIL_HOST/MAIL_USER/MAIL_PASS); verification emails will be skipped.');
    }

    if (env.isProduction && !env.apiPublicUrl) {
        console.warn('[env] API_PUBLIC_URL is unset; uploaded media URLs will be derived from the request host.');
    }
};

module.exports = { env, assertRequired };
