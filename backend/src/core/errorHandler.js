// Central error handling. Mounted last in src/app.js.
//
// Two rules, both from CLAUDE.md:
//   1. Never leak a raw error object or error.message to a client.
//   2. Log the full thing server-side so it is still diagnosable.
//
// Anything thrown that isn't an ApiError is a bug, and answers 500 with a
// generic message regardless of what it actually said.

const ApiError = require('./ApiError');

/** 404 for a path no router claimed. Mounted after the routes, before onError. */
const notFoundHandler = (req, res) => {
    res.status(404).json({
        success: false,
        message: `No route matches ${req.method} ${req.originalUrl}.`
    });
};

// Prisma's known request errors, mapped to something a client can act on.
const PRISMA_STATUS = {
    P2002: { status: 409, message: 'A record with those details already exists.' },
    P2003: { status: 400, message: 'That references a record which does not exist.' },
    P2025: { status: 404, message: 'The requested record no longer exists.' }
};

// eslint-disable-next-line no-unused-vars -- Express identifies an error handler by arity.
const errorHandler = (err, req, res, next) => {
    if (res.headersSent) return next(err);

    if (err instanceof ApiError || err?.isApiError) {
        const body = { success: false, message: err.message };
        if (err.code) body.code = err.code;
        if (err.details) body.details = err.details;
        return res.status(err.statusCode).json(body);
    }

    // CORS rejections from the origin allow-list read as 500s otherwise.
    if (err?.message?.startsWith('Cross-Origin Request Blocked')) {
        return res.status(403).json({ success: false, message: 'Origin not permitted.' });
    }

    if (err?.type === 'entity.too.large') {
        return res.status(413).json({ success: false, message: 'Payload too large.' });
    }

    if (err instanceof SyntaxError && 'body' in err) {
        return res.status(400).json({ success: false, message: 'Request body is not valid JSON.' });
    }

    const prismaMapping = err?.code ? PRISMA_STATUS[err.code] : null;
    if (prismaMapping) {
        console.error(`[${req.method} ${req.originalUrl}] Prisma ${err.code}:`, err.message);
        return res.status(prismaMapping.status).json({ success: false, message: prismaMapping.message });
    }

    console.error(`[${req.method} ${req.originalUrl}] Unhandled error:`, err);
    return res.status(500).json({ success: false, message: 'An unexpected server error occurred.' });
};

module.exports = { errorHandler, notFoundHandler };
