// Single shared PrismaClient for the whole process.
//
// Every controller/util used to call `new PrismaClient()` at module scope, which
// meant ~23 independent connection pools against the same database for one Node
// process. Under nodemon (which re-requires modules on reload) that leaks pools
// until the DB refuses new connections. Import this instead - never construct a
// PrismaClient anywhere else in src/.
const { PrismaClient } = require('@prisma/client');

const globalForPrisma = globalThis;

const prisma =
    globalForPrisma.__evPrisma ||
    new PrismaClient({
        log: process.env.PRISMA_LOG === 'query'
            ? ['query', 'warn', 'error']
            : ['warn', 'error']
    });

// Survive nodemon/hot-reload re-requires so a dev session doesn't accumulate pools.
globalForPrisma.__evPrisma = prisma;

module.exports = prisma;
