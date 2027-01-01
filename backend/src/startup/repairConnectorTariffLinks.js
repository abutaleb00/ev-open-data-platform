/**
 * Links Connector.tariffId from Connector.tariffIdsJson where the relational
 * link is missing but the synced ids resolve to one of the operator's tariffs.
 *
 * Why this exists: partner syncs used to store the payload's tariff_ids array
 * and nothing else. Those entries are Tariff.tariffUid values, not internal
 * ids, so a connector could carry a perfectly valid reference while its
 * relational link stayed null. The public feed still published the ids, but the
 * portal could not find a price - tariffs reported as "unused", connectors as
 * "priced from feed" with no figure, and the PCPR pricing counts read zero.
 *
 * operatorSyncController now resolves the link on write, so this only repairs
 * rows synced before that. It runs on boot rather than as a manual script so a
 * deployment fixes live data without anyone remembering to run anything.
 *
 * Safe to run on every boot:
 *   - only ever fills a null tariffId, never overwrites an existing link
 *   - only matches tariffs belonging to the connector's own company
 *   - the candidate set shrinks to zero after the first successful pass, so
 *     steady-state cost is one indexed count query
 *   - never throws: a failed repair must not stop the API from starting
 */

const prisma = require('../config/prisma');
const { safeJsonParse } = require('../utils/ocpiTariff');

// A cap so a pathological dataset can't stall startup. Anything beyond this is
// left for the next boot, or for scripts/backfill-connector-tariffs.js.
const MAX_PER_BOOT = 5000;

const repairConnectorTariffLinks = async () => {
    try {
        const candidates = await prisma.connector.findMany({
            where: { tariffId: null, tariffIdsJson: { not: null } },
            select: {
                id: true,
                tariffIdsJson: true,
                chargePoint: { select: { location: { select: { companyId: true } } } }
            },
            take: MAX_PER_BOOT
        });

        if (candidates.length === 0) return { scanned: 0, linked: 0 };

        const companyIds = [...new Set(
            candidates.map((c) => c.chargePoint?.location?.companyId).filter((id) => id != null)
        )];
        if (companyIds.length === 0) return { scanned: candidates.length, linked: 0 };

        const tariffs = await prisma.tariff.findMany({
            where: { companyId: { in: companyIds }, tariffUid: { not: null } },
            select: { id: true, tariffUid: true, companyId: true }
        });

        const byCompany = new Map();
        for (const t of tariffs) {
            if (!byCompany.has(t.companyId)) byCompany.set(t.companyId, new Map());
            byCompany.get(t.companyId).set(String(t.tariffUid), t.id);
        }

        const updates = [];
        for (const conn of candidates) {
            const companyId = conn.chargePoint?.location?.companyId;
            const lookup = companyId == null ? null : byCompany.get(companyId);
            if (!lookup) continue;

            const ids = safeJsonParse(conn.tariffIdsJson);
            if (!Array.isArray(ids) || ids.length === 0) continue;

            // Honour the payload's ordering - the first id is the primary price.
            const tariffId = ids.map((raw) => lookup.get(String(raw).trim())).find((v) => v !== undefined);
            if (tariffId === undefined) continue;

            updates.push({ id: conn.id, tariffId });
        }

        if (updates.length === 0) return { scanned: candidates.length, linked: 0 };

        // Chunked rather than one transaction: a single 5000-statement
        // transaction is a long lock on a table the API is about to serve.
        const CHUNK = 200;
        for (let i = 0; i < updates.length; i += CHUNK) {
            await prisma.$transaction(
                updates.slice(i, i + CHUNK).map((u) =>
                    prisma.connector.update({ where: { id: u.id }, data: { tariffId: u.tariffId } }))
            );
        }

        console.log(
            `Connector tariff links repaired: ${updates.length} of ${candidates.length} candidate(s).`
        );
        return { scanned: candidates.length, linked: updates.length };
    } catch (error) {
        // Startup repair is best-effort. The feed is unaffected either way -
        // it reads tariff_ids straight from tariffIdsJson.
        console.warn('Connector tariff link repair skipped:', error.message);
        return { scanned: 0, linked: 0, error: error.message };
    }
};

module.exports = { repairConnectorTariffLinks };
