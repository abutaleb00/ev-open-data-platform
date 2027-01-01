// A thrown error that the central error handler turns into a clean HTTP
// response. Anything NOT an ApiError is treated as a bug: it is logged in full
// server-side and answered with a generic 500, so an error message can never
// leak a stack trace, a Prisma query or a connection string to a client.

class ApiError extends Error {
    constructor(statusCode, message, { code = null, details = null } = {}) {
        super(message);
        this.name = 'ApiError';
        this.statusCode = statusCode;
        this.code = code;
        this.details = details;
        this.isApiError = true;
        Error.captureStackTrace?.(this, ApiError);
    }

    static badRequest(message = 'Invalid request.', options) {
        return new ApiError(400, message, options);
    }

    static unauthorized(message = 'Authentication required.', options) {
        return new ApiError(401, message, options);
    }

    /** Use for cross-tenant access attempts - see the multi-tenancy guard in CLAUDE.md. */
    static forbidden(message = 'Forbidden: access denied.', options) {
        return new ApiError(403, message, options);
    }

    static notFound(message = 'Resource not found.', options) {
        return new ApiError(404, message, options);
    }

    static conflict(message = 'That conflicts with an existing record.', options) {
        return new ApiError(409, message, options);
    }

    static unprocessable(message = 'The request could not be processed.', options) {
        return new ApiError(422, message, options);
    }
}

module.exports = ApiError;
