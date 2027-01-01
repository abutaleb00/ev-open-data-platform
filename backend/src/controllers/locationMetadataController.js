// The portal's single "edit this site" save, behind PATCH
// /open-data/location/:id/metadata. Backs the /locations/enrich screen.
//
// Field permissions (unchanged in principle from before, extended in scope):
//
//   Host-editable (COMPANY_ADMIN / STAFF) - descriptive and commercial content
//   the site operator is the authority on:
//     facilities, directions, related_locations, energy_mix, images,
//     opening_times, and per-EVSE floor_level, directions, parking_restrictions,
//     images, capabilities, status, plus per-connector tariff assignment.
//
//   Super-Admin only - registration identity and moderation:
//     name, address, postcode, city, state, country_code, party_id, country,
//     coordinates, parking_type, publish, publish_allowed_to, suboperator,
//     charging_when_closed, companyId, isApproved, per-EVSE coordinates.
//
// opening_times and capabilities were moved into the host-editable set because
// the feed cannot be compliant without them and the host is the only party who
// knows when the site opens or how a driver pays there.
//
// A host's payload for a Super-Admin-only field is ignored outright rather than
// merely hidden in the UI.

const prisma = require('../config/prisma');
const asyncHandler = require('../core/asyncHandler');
const ApiError = require('../core/ApiError');
const { ok } = require('../core/respond');
const { parseNumericId } = require('../core/http');
const audit = require('../core/audit');
const { normalize: N } = require('../ocpi');
const { touchCompany } = require('../utils/touchCompany');

const jsonOrNull = (value) => (value === null || value === undefined ? null : JSON.stringify(value));

exports.updateLocationMetadata = asyncHandler(async (req, res) => {
    const locationId = parseNumericId(req.params.id);
    if (!locationId) throw ApiError.badRequest('Invalid location ID format.');

    const existing = await prisma.location.findUnique({
        where: { id: locationId },
        include: { chargePoints: { select: { id: true, hardwareId: true } } }
    });

    if (!existing) throw ApiError.notFound('Location not found.');

    const isSuperAdmin = req.user.role === 'SUPER_ADMIN';
    if (!isSuperAdmin && existing.companyId !== parseInt(req.user.companyId, 10)) {
        throw ApiError.forbidden();
    }

    const body = req.body;
    const data = {};

    // --- Host-editable content -------------------------------------------
    if (body.facilities !== undefined || body.amenities !== undefined) {
        data.amenities = N.enumList(body.facilities ?? body.amenities, 'FACILITIES').join(',');
    }
    if (body.directions !== undefined) data.directions = jsonOrNull(body.directions);
    if (body.relatedLocations !== undefined || body.related_locations !== undefined) {
        data.relatedLocations = jsonOrNull(body.relatedLocations ?? body.related_locations);
    }
    if (body.energyMix !== undefined || body.energy_mix !== undefined) {
        data.energyMix = jsonOrNull(body.energyMix ?? body.energy_mix);
    }
    if (body.openingTimes !== undefined || body.opening_times !== undefined) {
        // Normalise before storing so a "closed at all times" pair can never be
        // persisted in the first place - see normalize.openingTimes.
        const hours = N.openingTimes(body.openingTimes ?? body.opening_times);
        data.openingTimesData = hours ? JSON.stringify(hours) : null;
    }

    // --- Super-Admin-only registration & moderation -----------------------
    if (isSuperAdmin) {
        const assign = (column, value, transform = (v) => v) => {
            if (value === undefined) return;
            data[column] = transform(value);
        };

        assign('name', body.name, (v) => N.str(v, 255));
        assign('address', body.address, (v) => N.str(v, 45));
        assign('postcode', body.postcode ?? body.postal_code, (v) => N.str(v, 10));
        assign('city', body.city, (v) => N.str(v, 45));
        assign('state', body.state, (v) => N.str(v, 20));
        assign('countryCode', body.countryCode ?? body.country_code, (v) => N.countryCode(v, existing.countryCode));
        assign('partyId', body.partyId ?? body.party_id, (v) => N.partyId(v, existing.partyId));
        assign('countryISO', body.countryISO ?? body.country, (v) => N.countryAlpha3(v, existing.countryISO));
        assign('timeZone', body.timeZone ?? body.time_zone, (v) => N.str(v, 255));
        assign('parkingType', body.parkingType ?? body.parking_type, (v) => N.enumValue(v, 'PARKING_TYPES'));
        assign('publish', body.publish, (v) => N.bool(v, existing.publish));
        assign('chargingWhenClosed', body.chargingWhenClosed ?? body.charging_when_closed, (v) =>
            N.bool(v, existing.chargingWhenClosed)
        );
        assign('suboperatorName', body.suboperatorName, (v) => N.str(v, 100));
        assign('suboperatorWebsite', body.suboperatorWebsite, (v) => N.url(v));
        assign('suboperatorLogoUrl', body.suboperatorLogoUrl, (v) => N.url(v));

        if (body.publishAllowedTo !== undefined) data.publishAllowedTo = jsonOrNull(body.publishAllowedTo);

        if (body.latitude !== undefined || body.longitude !== undefined) {
            const point = N.geoLocation(
                body.latitude !== undefined ? body.latitude : existing.latitude,
                body.longitude !== undefined ? body.longitude : existing.longitude
            );
            if (!point) {
                throw ApiError.badRequest(
                    'Latitude must be between -90 and 90 and longitude between -180 and 180.'
                );
            }
            data.latitude = Number.parseFloat(point.latitude);
            data.longitude = Number.parseFloat(point.longitude);
        }

        // Approval and operator reassignment stay here: a company's own admins
        // must never self-approve or move their site to another operator.
        if (body.companyId !== undefined) data.companyId = parseInt(body.companyId, 10);
        if (body.isApproved !== undefined) data.isApproved = Boolean(body.isApproved);
    }

    const evsePayload = Array.isArray(body.evses) ? body.evses : [];

    // Tariffs are per-company. Resolve the allowed set up front so a payload
    // can never attach another operator's tariff to this site's connectors.
    const owningCompanyId = data.companyId ?? existing.companyId;
    const allowedTariffIds = new Set(
        (
            await prisma.tariff.findMany({
                where: { companyId: owningCompanyId },
                select: { id: true }
            })
        ).map((t) => t.id)
    );

    await prisma.$transaction(async (tx) => {
        await tx.location.update({ where: { id: locationId }, data });

        // Gallery images. Only the host's own rows are replaced - never the
        // 'SYNC_IMPORTED' rows a partner sync created, so a save here cannot
        // clobber synced photos out from under the next sync.
        if (body.images !== undefined) {
            await tx.media.deleteMany({
                where: { locationId, category: { not: 'SYNC_IMPORTED' } }
            });

            const rows = N.imageList(body.images, 'LOCATION').map((img) => ({
                url: img.url,
                type: img.type,
                category: img.category,
                locationId
            }));

            if (rows.length > 0) await tx.media.createMany({ data: rows });
        }

        for (const evse of evsePayload) {
            // Resolve against this location's own EVSEs only - a payload must
            // not be able to reach a charge point at another site.
            const numericId = parseNumericId(evse.id);
            const hardwareId = N.str(evse.evse_id ?? evse.hardwareId);

            const target = existing.chargePoints.find(
                (cp) => (numericId !== null && cp.id === numericId) || (hardwareId && cp.hardwareId === hardwareId)
            );
            if (!target) continue;

            const evseData = {};

            if (evse.floor_level !== undefined) evseData.floorLevel = N.str(evse.floor_level, 4);
            if (evse.physical_reference !== undefined) evseData.physicalReference = N.idStr(evse.physical_reference, 16);
            if (evse.parking_restrictions !== undefined) {
                evseData.parkingRestrictions = N.enumList(evse.parking_restrictions, 'PARKING_RESTRICTIONS').join(',');
            }
            if (evse.capabilities !== undefined) {
                evseData.capabilities = N.enumList(evse.capabilities, 'CAPABILITIES').join(',');
            }
            if (evse.status !== undefined) {
                evseData.status = N.enumValue(evse.status, 'EVSE_STATUS', 'UNKNOWN');
            }
            if (evse.directions !== undefined) evseData.directions = jsonOrNull(evse.directions);
            if (evse.images !== undefined) {
                evseData.evseImages = JSON.stringify(N.imageList(evse.images, 'CHARGER'));
            }

            if (isSuperAdmin && (evse.latitude !== undefined || evse.longitude !== undefined)) {
                const lat = N.coordinate(evse.latitude, 'latitude');
                const lng = N.coordinate(evse.longitude, 'longitude');
                if (lat !== null) evseData.evseLatitude = Number.parseFloat(lat);
                if (lng !== null) evseData.evseLongitude = Number.parseFloat(lng);
            }

            if (Object.keys(evseData).length > 0) {
                await tx.chargePoint.update({ where: { id: target.id }, data: evseData });
            }

            // Per-connector tariff assignment. This is what puts a price into
            // the feed's connector.tariff_ids, which the PCPR 2023 expects.
            for (const conn of Array.isArray(evse.connectors) ? evse.connectors : []) {
                const connectorId = parseNumericId(conn.id ?? conn.internal_id);
                if (!connectorId) continue;

                const connectorData = {};

                if (conn.tariffId !== undefined || conn.tariff_id !== undefined) {
                    const requested = parseNumericId(conn.tariffId ?? conn.tariff_id);
                    if (requested !== null && !allowedTariffIds.has(requested)) {
                        throw ApiError.forbidden('That tariff belongs to a different operator.');
                    }
                    connectorData.tariffId = requested;
                    // An explicit assignment supersedes any partner-supplied
                    // tariff_ids array, otherwise the stale array would keep
                    // winning in the serializer.
                    connectorData.tariffIdsJson = null;
                }

                if (conn.terms_and_conditions !== undefined) {
                    connectorData.termsAndConditions = N.url(conn.terms_and_conditions);
                }

                if (Object.keys(connectorData).length === 0) continue;

                await tx.connector.updateMany({
                    where: { id: connectorId, chargePointId: target.id },
                    data: connectorData
                });
            }
        }
    });

    await audit.record(req, {
        action: 'UPDATE',
        entity: 'LOCATION_METADATA',
        entityId: locationId,
        details: `Updated open data details for "${existing.name}" (#${locationId})`
    });

    await touchCompany(existing.companyId);

    return ok(res, null, 'Open data settings updated successfully.');
});
