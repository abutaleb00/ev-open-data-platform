const prisma = require('../config/prisma');
const asyncHandler = require('../core/asyncHandler');
const { ok } = require('../core/respond');
const { enums } = require('../ocpi');

/**
 * Network overview: how much infrastructure exists, what state it is in, and
 * how much of it has cleared moderation.
 *
 * The status breakdown is keyed on the OCPI 2.2.1 vocabulary rather than the
 * ad-hoc set this used to use (OCCUPIED / FAULTED / OUT_OF_SERVICE /
 * OPERATIONAL). That mattered: the old version's fallback branch counted any
 * unrecognised status as AVAILABLE, so an out-of-order unit was reported as
 * ready to use. Anything unrecognised now lands in UNKNOWN, which is both a
 * real OCPI value and an honest answer.
 */
exports.getOverviewStats = asyncHandler(async (req, res) => {
    const { role, companyId } = req.user;
    const isSuperAdmin = role === 'SUPER_ADMIN';

    const requestedCompanyId = req.query.filterCompanyId ? parseInt(req.query.filterCompanyId, 10) : null;
    const scopeCompanyId = isSuperAdmin ? requestedCompanyId : parseInt(companyId, 10);

    const locationWhere = scopeCompanyId ? { companyId: scopeCompanyId } : {};
    const chargePointWhere = scopeCompanyId ? { location: { companyId: scopeCompanyId } } : {};

    const [
        totalCompanies,
        totalLocations,
        approvedLocations,
        publishedLocations,
        totalChargePoints,
        approvedChargePoints,
        totalConnectors,
        pricedConnectors,
        chargePoints
    ] = await prisma.$transaction([
        isSuperAdmin ? prisma.company.count() : prisma.company.count({ where: { id: scopeCompanyId } }),
        prisma.location.count({ where: locationWhere }),
        prisma.location.count({ where: { ...locationWhere, isApproved: true } }),
        prisma.location.count({ where: { ...locationWhere, isApproved: true, publish: true } }),
        prisma.chargePoint.count({ where: chargePointWhere }),
        prisma.chargePoint.count({ where: { ...chargePointWhere, isApproved: true } }),
        prisma.connector.count({ where: scopeCompanyId ? { chargePoint: chargePointWhere } : {} }),
        prisma.connector.count({
            where: {
                ...(scopeCompanyId ? { chargePoint: chargePointWhere } : {}),
                tariffId: { not: null }
            }
        }),
        prisma.chargePoint.findMany({
            where: chargePointWhere,
            select: { status: true, isApproved: true, location: { select: { isApproved: true, publish: true } } }
        })
    ]);

    // Seed every OCPI status so the frontend gets a stable shape rather than
    // only the statuses that happen to be present.
    const byStatus = Object.fromEntries(enums.EVSE_STATUS.map((status) => [status, 0]));
    let notPublished = 0;

    for (const cp of chargePoints) {
        const reachesTheFeed = cp.isApproved && cp.location?.isApproved && cp.location?.publish;

        // A unit behind the moderation queue has no public state at all, so it
        // is counted separately rather than folded into one of the live ones.
        if (!reachesTheFeed) {
            notPublished += 1;
            continue;
        }

        const status = enums.SETS.EVSE_STATUS.has(cp.status) ? cp.status : 'UNKNOWN';
        byStatus[status] += 1;
    }

    return ok(res, {
        metrics: {
            companies: totalCompanies,
            locations: totalLocations,
            chargePoints: totalChargePoints,
            connectors: totalConnectors
        },
        health: {
            byStatus,
            notPublished,
            liveTotal: totalChargePoints - notPublished
        },
        approvals: {
            locations: {
                total: totalLocations,
                approved: approvedLocations,
                published: publishedLocations,
                pending: totalLocations - approvedLocations
            },
            chargePoints: {
                total: totalChargePoints,
                approved: approvedChargePoints,
                pending: totalChargePoints - approvedChargePoints
            }
        },
        pricing: {
            connectors: totalConnectors,
            priced: pricedConnectors,
            unpriced: totalConnectors - pricedConnectors
        }
    });
});
