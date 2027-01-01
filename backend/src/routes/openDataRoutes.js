const express = require('express');

const feed = require('../controllers/feedController');
const apiKeys = require('../controllers/apiKeyController');
const partner = require('../controllers/partnerIngestController');
const metadata = require('../controllers/locationMetadataController');
const telemetry = require('../controllers/telemetryController');
const operatorSync = require('../controllers/operatorSyncController');

const { protect, verifyPartnerApiKey } = require('../middlewares/authMiddleware');
const { checkLocationsGate, checkTariffsGate } = require('../middlewares/maintenanceInterceptor');
const { feedRateLimiter, logApiRequest } = require('../middlewares/requestTracker');

const router = express.Router();

// ---------------------------------------------------------------------------
// 1. Public OCPI 2.2.1 feeds (rate limited, logged)
// ---------------------------------------------------------------------------
// Scoped to a single host by reference ID. There is no unscoped "give me
// everything" route - an unknown reference ID is a 404, never a bulk dump.
router.get(
    '/public/location/:operatorReferenceId',
    feedRateLimiter,
    logApiRequest,
    checkLocationsGate,
    feed.getPublicLocationsByHost
);

router.get(
    '/public/tariff/:operatorReferenceId',
    feedRateLimiter,
    logApiRequest,
    checkTariffsGate,
    feed.getPublicTariffsByHost
);

// Aggregate counters for what the feeds above already expose. Counts only -
// see feedController.getPublicStats for why that's safe to serve openly.
router.get('/public/stats', feed.getPublicStats);

// The controlled vocabularies behind every enum in the feeds. Public and
// cacheable: it's the published spec, not tenant data.
router.get('/vocabularies', feed.getVocabularies);

// ---------------------------------------------------------------------------
// 2. Partner ingestion and delta updates (x-api-key)
// ---------------------------------------------------------------------------
router.post('/sync-operator', verifyPartnerApiKey, operatorSync.syncOperatorData);
router.post('/sync-tariffs', verifyPartnerApiKey, operatorSync.syncOperatorTariffs);
router.post('/sync-operator-login', verifyPartnerApiKey, operatorSync.syncOperatorLogin);
router.post('/ingest', verifyPartnerApiKey, partner.ingestExternalData);

router.patch('/external/locations/:id', verifyPartnerApiKey, partner.patchExternalLocation);
router.patch('/external/locations/:locationId/evses/:evseId', verifyPartnerApiKey, partner.patchExternalEvse);
router.patch('/external/evses/:evseId/connectors/:connectorId', verifyPartnerApiKey, partner.patchExternalConnector);

// ---------------------------------------------------------------------------
// 3. Portal editing, previews and compliance (JWT)
// ---------------------------------------------------------------------------
router.patch('/location/:id/metadata', protect, metadata.updateLocationMetadata);

router.get('/preview/feed', protect, feed.getDashboardFeedPreview);
router.get('/preview/tariffs', protect, feed.getDashboardTariffsPreview);

router.get('/compliance', protect, feed.getComplianceOverview);
router.get('/compliance/:id', protect, feed.getLocationCompliance);

// Everything the site editor needs in one call - stored values, the operator's
// tariffs, and the compliance report.
router.get('/location/:id/editor', protect, feed.getLocationEditor);

router.get('/admin/traffic-metrics', protect, telemetry.getTrafficMetrics);
router.get('/admin/rate-limit-telemetry', protect, telemetry.getRateLimitTelemetry);

// ---------------------------------------------------------------------------
// 4. Partner credential management (JWT)
// ---------------------------------------------------------------------------
router.get('/keys', protect, apiKeys.getCompanyKeys);
router.post('/keys', protect, apiKeys.generateApiKey);
router.patch('/keys/:id', protect, apiKeys.updateApiKeyFlags);
router.delete('/keys/:id', protect, apiKeys.revokeApiKey);

module.exports = router;
