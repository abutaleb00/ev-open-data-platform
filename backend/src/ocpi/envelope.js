// The OCPI 2.2.1 response wrapper.
//
// Every OCPI response body is the same four-key object:
//
//   { "data": ..., "status_code": 1000, "status_message": "Success",
//     "timestamp": "2027-01-01T09:30:00Z" }
//
// The old feed returned `{ name, message, meta, data }` instead, which has none
// of the three fields an OCPI client actually reads, so a conforming consumer
// could not tell success from failure. Pagination in OCPI travels in HTTP
// headers (X-Total-Count / X-Limit / Link), not in the body.
//
// `meta` is still attached as a documented, additive extension because the
// portal's own preview screens read it; OCPI clients ignore unknown keys, and
// the spec-mandated keys above are all present and correct.

const { nowTimestamp } = require('./normalize');

const STATUS = {
    SUCCESS: 1000,
    CLIENT_ERROR: 2000,
    INVALID_PARAMETERS: 2001,
    NOT_ENOUGH_INFORMATION: 2002,
    UNKNOWN_LOCATION: 2003,
    SERVER_ERROR: 3000,
    UNABLE_TO_USE_CLIENT_API: 3001,
    NOT_ENOUGH_INFORMATION_SERVER: 3003
};

const DEFAULT_MESSAGES = {
    [STATUS.SUCCESS]: 'Success',
    [STATUS.CLIENT_ERROR]: 'Client error',
    [STATUS.INVALID_PARAMETERS]: 'Invalid or missing parameters',
    [STATUS.NOT_ENOUGH_INFORMATION]: 'Not enough information',
    [STATUS.UNKNOWN_LOCATION]: 'Unknown location',
    [STATUS.SERVER_ERROR]: 'Server error',
    [STATUS.UNABLE_TO_USE_CLIENT_API]: 'Unable to use the client API',
    [STATUS.NOT_ENOUGH_INFORMATION_SERVER]: 'Not enough information'
};

/**
 * Sets OCPI's pagination headers. The Link header is what a conforming client
 * follows to page; X-Total-Count/X-Limit let it size the job up front.
 */
const setPaginationHeaders = (req, res, { total, limit, page }) => {
    res.set('X-Total-Count', String(total));
    res.set('X-Limit', String(limit));

    const totalPages = limit > 0 ? Math.ceil(total / limit) : 0;
    if (page < totalPages) {
        const base = `${req.protocol}://${req.get('host')}${req.baseUrl}${req.path}`;
        const params = new URLSearchParams(req.query);
        params.set('page', String(page + 1));
        params.set('limit', String(limit));
        res.set('Link', `<${base}?${params.toString()}>; rel="next"`);
    }
};

/**
 * Sends a successful OCPI response.
 *
 * @param {object} res            Express response.
 * @param {*}      data           The payload (array for list endpoints).
 * @param {object} [options]
 * @param {object} [options.meta] Non-standard extension block kept for the portal.
 * @param {number} [options.httpStatus=200]
 */
const ocpiSuccess = (res, data, { meta = null, httpStatus = 200 } = {}) => {
    const body = {
        data,
        status_code: STATUS.SUCCESS,
        status_message: DEFAULT_MESSAGES[STATUS.SUCCESS],
        timestamp: nowTimestamp()
    };

    if (meta) body.meta = meta;

    return res.status(httpStatus).json(body);
};

/**
 * Sends an OCPI error. Note the HTTP status and the OCPI status_code are
 * separate concerns: OCPI servers commonly answer 200 with a 2xxx/3xxx
 * status_code, but returning a matching HTTP status as well is friendlier to
 * generic HTTP tooling, so both are set.
 */
const ocpiError = (res, statusCode, message = null, { httpStatus = null } = {}) => {
    const resolvedHttp = httpStatus !== null
        ? httpStatus
        : statusCode >= 3000 ? 500
            : statusCode === STATUS.UNKNOWN_LOCATION ? 404
                : 400;

    return res.status(resolvedHttp).json({
        data: null,
        status_code: statusCode,
        status_message: message || DEFAULT_MESSAGES[statusCode] || 'Error',
        timestamp: nowTimestamp()
    });
};

module.exports = { STATUS, ocpiSuccess, ocpiError, setPaginationHeaders };
