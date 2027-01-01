// Process entry point. The Express app itself lives in src/app.js.

const { env, assertRequired } = require('./src/config/env');
const prisma = require('./src/config/prisma');
const { createApp } = require('./src/app');
const { refreshRateLimitCache } = require('./src/middlewares/requestTracker');
const { repairConnectorTariffLinks } = require('./src/startup/repairConnectorTariffLinks');

const start = async () => {
    assertRequired();

    // Prime the feed rate limiter from SystemConfig before accepting traffic,
    // rather than racing the first request at import time.
    await refreshRateLimitCache();

    // Idempotent data repair, so a deployment fixes historic rows without
    // anyone running a script. It never throws and the candidate set empties
    // after the first pass - see the module header for why it exists.
    await repairConnectorTariffLinks();

    const app = createApp();
    const server = app.listen(env.port, () => {
        console.log(`EV Open Data Platform API listening on port ${env.port} (${env.nodeEnv})`);
    });

    const shutdown = async (signal) => {
        console.log(`\n${signal} received - closing server.`);
        server.close(async () => {
            await prisma.$disconnect().catch(() => {});
            process.exit(0);
        });

        // Don't hang forever on a stuck keep-alive connection.
        setTimeout(() => process.exit(1), 10000).unref();
    };

    process.on('SIGTERM', () => void shutdown('SIGTERM'));
    process.on('SIGINT', () => void shutdown('SIGINT'));

    process.on('unhandledRejection', (reason) => {
        console.error('Unhandled promise rejection:', reason);
    });
};

start().catch((error) => {
    console.error('Failed to start server:', error.message);
    process.exit(1);
});
