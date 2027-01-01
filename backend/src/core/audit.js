// Audit-trail writer.
//
// Every controller used to inline the same prisma.auditLog.create({ ... })
// block, which meant an audit write failing (a FK to a deleted user, a closed
// connection) could take down the request that had already succeeded. Writing
// the trail must never be able to fail the action it is recording, so failures
// are logged and swallowed here.

const prisma = require('../config/prisma');
const { getClientIp } = require('./http');

/**
 * @param {object} req                Express request (for the actor and IP).
 * @param {object} entry
 * @param {string} entry.action       CREATE | UPDATE | DELETE | LOGIN | ...
 * @param {string} entry.entity       LOCATION | CHARGE_POINT | API_KEY | ...
 * @param {number} entry.entityId
 * @param {string} entry.details      Human-readable summary.
 */
const record = async (req, { action, entity, entityId, details }) => {
    try {
        await prisma.auditLog.create({
            data: {
                action,
                entity,
                entityId: entityId ?? 0,
                details,
                ipAddress: getClientIp(req),
                userId: req?.user?.id ?? null
            }
        });
    } catch (error) {
        console.error(`[audit] failed to record ${action} ${entity}#${entityId}:`, error.message);
    }
};

module.exports = { record };
