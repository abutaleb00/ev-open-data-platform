/**
 * Manual trigger for the connector tariff-link repair.
 *
 * The same repair runs automatically on every server boot (see
 * src/startup/repairConnectorTariffLinks.js, called from server.js), so a
 * deployment fixes live data on its own. This script exists for the cases where
 * you want it on demand and visible: checking a migration before a release, or
 * repairing without a restart.
 *
 *   node scripts/backfill-connector-tariffs.js
 *
 * It shares the startup module rather than reimplementing the matching, so the
 * two can't disagree about what counts as a resolvable reference.
 */

const prisma = require('../src/config/prisma');
const { repairConnectorTariffLinks } = require('../src/startup/repairConnectorTariffLinks');

(async () => {
    const result = await repairConnectorTariffLinks();

    if (result.error) {
        console.error(`Repair failed: ${result.error}`);
        await prisma.$disconnect();
        process.exit(1);
    }

    if (result.scanned === 0) {
        console.log('Nothing to do: every connector with tariff_ids already has a link.');
    } else {
        console.log(`Scanned ${result.scanned} connector(s) with tariff_ids and no link.`);
        console.log(`Linked  ${result.linked}.`);

        const remaining = result.scanned - result.linked;
        if (remaining > 0) {
            console.log(
                `${remaining} could not be resolved - their tariff_ids match no tariff in the ` +
                'same company. Sync that operator\'s tariffs before its locations.'
            );
        }
    }

    await prisma.$disconnect();
})().catch(async (error) => {
    console.error('Backfill failed:', error.message);
    await prisma.$disconnect();
    process.exit(1);
});
