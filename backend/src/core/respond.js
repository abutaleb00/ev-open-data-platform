// The internal admin-API response shape: { success, data?, message? }.
//
// The OCPI-flavoured public feeds deliberately use a different envelope - see
// src/ocpi/envelope.js. Do not mix the two: partners parse the OCPI one and
// the portal parses this one.

const ok = (res, data = null, message = null) => {
    const body = { success: true };
    if (data !== null) body.data = data;
    if (message) body.message = message;
    return res.status(200).json(body);
};

const created = (res, data = null, message = 'Created successfully.') => {
    const body = { success: true, message };
    if (data !== null) body.data = data;
    return res.status(201).json(body);
};

/** 200 with a page of results plus its pagination block. */
const paginated = (res, data, { total, page, limit }) =>
    res.status(200).json({
        success: true,
        data,
        meta: {
            total_records: total,
            total_pages: limit > 0 ? Math.ceil(total / limit) : 0,
            current_page: page,
            limit
        }
    });

const noContent = (res) => res.status(204).end();

module.exports = { ok, created, paginated, noContent };
