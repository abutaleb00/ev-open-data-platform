// The API surface, in one place.
//
// server.js used to import fourteen routers and mount them inline, which made
// it impossible to see the shape of the API without reading past the security
// middleware. Adding a domain now means one line here.

const express = require('express');

const router = express.Router();

const ROUTES = [
    ['/auth', require('./authRoutes')],
    ['/companies', require('./companyRoutes')],
    ['/locations', require('./locationRoutes')],
    ['/charge-points', require('./chargePointRoutes')],
    ['/connectors', require('./connectorRoutes')],
    ['/tariffs', require('./tariffRoutes')],
    ['/analytics', require('./analyticsRoutes')],
    ['/sessions', require('./sessionRoutes')],
    ['/users', require('./userRoutes')],
    ['/audit', require('./auditRoutes')],
    ['/dashboard', require('./dashboardRoutes')],
    ['/open-data', require('./openDataRoutes')],
    // Mount order matters: the moderation router claims /admin/moderation and
    // must be registered before the broader /admin router.
    ['/admin/moderation', require('./moderationRoutes')],
    ['/admin', require('./adminRoutes')]
];

for (const [mountPath, handler] of ROUTES) {
    router.use(mountPath, handler);
}

/** Liveness probe for PM2/uptime checks. Deliberately unauthenticated. */
router.get('/health', (req, res) => {
    res.json({ success: true, data: { status: 'ok', uptimeSeconds: Math.round(process.uptime()) } });
});

module.exports = router;
