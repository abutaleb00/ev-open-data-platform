// Partner-authenticated write paths (x-api-key): bulk ingest plus the three
// OCPI-style delta PATCH endpoints.
//
// Authorisation rule, identical to the rest of the codebase but against
// req.partnerCompanyId instead of req.user.companyId: fetch the record, check
// it belongs to this key's company, then mutate.
//
// Values are normalised through src/ocpi/normalize.js *on the way in*, so the
// database accumulates spec-legal values rather than relying on the feed to
// repair them on every read. A payload saying "OFFLINE" is stored as
// "INOPERATIVE", which is what both the portal and the feed then show.

const prisma = require('../config/prisma');
const asyncHandler = require('../core/asyncHandler');
const ApiError = require('../core/ApiError');
const { ok } = require('../core/respond');
const { getClientIp, parseNumericId } = require('../core/http');
const { normalize: N } = require('../ocpi');
const { resolveOperatorCompany } = require('../utils/resolveOperatorCompany');
const { pruneOperatorInfrastructure } = require('../utils/wipeOperatorInfrastructure');
const { touchCompany } = require('../utils/touchCompany');
const { applyIfProvided } = require('../utils/protectedFieldMerge');

const jsonOrNull = (value) => (value === null || value === undefined ? null : JSON.stringify(value));

// ---------------------------------------------------------------------------
// 1. Bulk ingest
// ---------------------------------------------------------------------------
exports.ingestExternalData = asyncHandler(async (req, res) => {
    const locations = req.body.data;

    if (!Array.isArray(locations)) {
        throw ApiError.badRequest("Invalid payload: 'data' must be an array of locations.");
    }

    // A master key may target or auto-provision the operator named in the
    // payload; a regular key stays confined to its own existing company.
    const embeddedOperator = req.body.operator || locations[0]?.operator || {};
    const resolution = await resolveOperatorCompany({
        payload: req.body,
        embeddedOperator,
        isMasterKey: req.isMasterKey === true,
        partnerCompanyId: req.partnerCompanyId,
        clientIp: getClientIp(req)
    });

    if (resolution.error) {
        throw resolution.suspended ? ApiError.forbidden(resolution.error) : ApiError.badRequest(resolution.error);
    }
    if (!resolution.company) {
        throw ApiError.notFound('The company associated with this API key could not be found.');
    }

    const companyId = resolution.company.id;

    // Each call is this operator's complete current state, but host-entered
    // enrichment from /locations/enrich must survive a payload that doesn't
    // mention those fields. So: upsert in place rather than wipe-and-rebuild,
    // protected fields only overwrite on a real non-null value, and anything
    // unreferenced is pruned once at the end.
    const skipped = [];
    const keptLocationIds = [];
    const keptChargePointIdsByLocation = {};
    const keptConnectorIdsByChargePoint = {};
    let processedCount = 0;

    for (const loc of locations) {
        const externalLocId = N.idStr(loc.id, 36);
        if (!externalLocId) {
            skipped.push({ id: loc.id ?? null, reason: 'Missing location ID' });
            continue;
        }

        const coordinates = N.geoLocation(loc.coordinates?.latitude, loc.coordinates?.longitude);
        if (!coordinates) {
            skipped.push({ id: externalLocId, reason: 'Missing or out-of-range coordinates' });
            continue;
        }

        // Host-editable fields: only a real non-null value overwrites.
        const protectedFields = {};
        applyIfProvided(protectedFields, 'amenities', loc.facilities ?? loc.amenities, (v) =>
            N.enumList(v, 'FACILITIES').join(',')
        );
        applyIfProvided(protectedFields, 'directions', loc.directions, jsonOrNull);
        applyIfProvided(protectedFields, 'relatedLocations', loc.related_locations, jsonOrNull);
        applyIfProvided(protectedFields, 'energyMix', loc.energy_mix, jsonOrNull);
        applyIfProvided(protectedFields, 'openingTimesData', loc.opening_times, jsonOrNull);

        const core = {
            name: N.str(loc.name, 255) || externalLocId,
            address: N.str(loc.address, 45) || '',
            postcode: N.str(loc.postal_code, 10) || '',
            latitude: Number.parseFloat(coordinates.latitude),
            longitude: Number.parseFloat(coordinates.longitude),
            city: N.str(loc.city, 45) || 'Unknown City',
            state: N.str(loc.state, 20),
            countryCode: N.countryCode(loc.country_code, 'GB'),
            countryISO: N.countryAlpha3(loc.country, 'GBR'),
            partyId: N.partyId(loc.party_id, 'CEV'),
            parkingType: N.enumValue(loc.parking_type, 'PARKING_TYPES'),
            timeZone: N.str(loc.time_zone, 255) || 'Europe/London',
            chargingWhenClosed: N.bool(loc.charging_when_closed, false),
            publish: N.bool(loc.publish, true),
            operatorData: jsonOrNull(loc.operator),
            suboperatorData: jsonOrNull(loc.suboperator),
            ownerData: jsonOrNull(loc.owner),
            companyId,
            ...protectedFields
        };

        // locationUid is unique per-company, not globally, so different
        // operators can legitimately reuse the same partner-side ID text.
        const savedLocation = await prisma.location.upsert({
            where: { companyId_locationUid: { companyId, locationUid: externalLocId } },
            update: core,
            // A valid, active API key is treated as sufficient trust, so partner
            // data skips the moderation queue the portal's own creates enter.
            create: { ...core, locationUid: externalLocId, isApproved: true }
        });

        processedCount += 1;
        keptLocationIds.push(savedLocation.id);
        keptChargePointIdsByLocation[savedLocation.id] = [];

        // Only replaces rows this pipeline previously created - never a host's
        // own uploads, which carry a different category.
        if (loc.images !== undefined && loc.images !== null) {
            await prisma.media.deleteMany({ where: { locationId: savedLocation.id, category: 'SYNC_IMPORTED' } });

            const rows = N.imageList(loc.images, 'LOCATION').map((img) => ({
                url: img.url,
                type: img.type,
                category: 'SYNC_IMPORTED',
                locationId: savedLocation.id
            }));

            if (rows.length > 0) await prisma.media.createMany({ data: rows });
        }

        for (const evse of Array.isArray(loc.evses) ? loc.evses : []) {
            const hardwareId = N.idStr(evse.evse_id || evse.uid || evse.id, 96);
            if (!hardwareId) continue;

            // hardwareId is globally unique, so a collision must never let one
            // partner hijack another tenant's device.
            const existing = await prisma.chargePoint.findUnique({
                where: { hardwareId },
                include: { location: { select: { companyId: true } } }
            });

            if (existing && existing.location.companyId !== companyId) {
                skipped.push({ id: hardwareId, reason: 'EVSE ID belongs to another operator' });
                continue;
            }

            const protectedEvseFields = {};
            applyIfProvided(protectedEvseFields, 'floorLevel', evse.floor_level, (v) => N.str(v, 4));
            applyIfProvided(protectedEvseFields, 'directions', evse.directions, jsonOrNull);
            applyIfProvided(protectedEvseFields, 'parkingRestrictions', evse.parking_restrictions, (v) =>
                N.enumList(v, 'PARKING_RESTRICTIONS').join(',')
            );
            applyIfProvided(protectedEvseFields, 'evseImages', evse.images, jsonOrNull);

            const evseCore = {
                evseUid: N.idStr(evse.uid, 36),
                status: N.enumValue(evse.status, 'EVSE_STATUS', 'UNKNOWN'),
                physicalReference: N.idStr(evse.physical_reference, 16),
                statusSchedule: jsonOrNull(evse.status_schedule),
                evseLatitude: evse.coordinates ? Number.parseFloat(N.coordinate(evse.coordinates.latitude, 'latitude')) || null : undefined,
                evseLongitude: evse.coordinates ? Number.parseFloat(N.coordinate(evse.coordinates.longitude, 'longitude')) || null : undefined,
                locationId: savedLocation.id,
                ...protectedEvseFields
            };

            const capabilities = N.enumList(evse.capabilities, 'CAPABILITIES');

            const savedChargePoint = await prisma.chargePoint.upsert({
                where: { hardwareId },
                update: {
                    ...evseCore,
                    ...(capabilities.length > 0 && { capabilities: capabilities.join(',') })
                },
                create: {
                    ...evseCore,
                    hardwareId,
                    isApproved: true,
                    capabilities: capabilities.length > 0 ? capabilities.join(',') : 'REMOTE_START_STOP_CAPABLE'
                }
            });

            keptChargePointIdsByLocation[savedLocation.id].push(savedChargePoint.id);
            keptConnectorIdsByChargePoint[savedChargePoint.id] = [];

            // Match-and-update rather than delete-then-recreate: a connector
            // with real Session history must keep its id.
            for (const conn of Array.isArray(evse.connectors) ? evse.connectors : []) {
                const connUid = N.idStr(conn.id, 36);
                const powerType = N.enumValue(conn.power_type, 'POWER_TYPES', 'AC_3_PHASE');
                const voltage = N.maxVoltage(conn.max_voltage, powerType);
                const amperage = N.maxAmperage(conn.max_amperage);
                const watts = N.maxElectricPower(
                    conn.max_electric_power !== undefined && conn.max_electric_power !== null
                        ? Number.parseFloat(conn.max_electric_power) / 1000
                        : null,
                    { voltage, amperage, powerType }
                );

                const connData = {
                    chargePointId: savedChargePoint.id,
                    connectorUid: connUid,
                    type: powerType === 'DC' ? 'DC' : 'AC',
                    maxPowerKw: watts !== null ? watts / 1000 : 7.4,
                    status: N.enumValue(evse.status, 'EVSE_STATUS', 'UNKNOWN'),
                    standard: N.enumValue(conn.standard, 'CONNECTOR_STANDARDS', 'IEC_62196_T2'),
                    format: N.enumValue(conn.format, 'CONNECTOR_FORMATS', 'SOCKET'),
                    powerType,
                    voltage,
                    amperage,
                    termsAndConditions: N.url(conn.terms_and_conditions),
                    tariffIdsJson: Array.isArray(conn.tariff_ids) && conn.tariff_ids.length > 0
                        ? JSON.stringify(conn.tariff_ids)
                        : undefined
                };

                const match = connUid
                    ? await prisma.connector.findFirst({
                        where: { chargePointId: savedChargePoint.id, connectorUid: connUid }
                    })
                    : null;

                const savedConnector = match
                    ? await prisma.connector.update({ where: { id: match.id }, data: connData })
                    : await prisma.connector.create({ data: connData });

                keptConnectorIdsByChargePoint[savedChargePoint.id].push(savedConnector.id);
            }
        }
    }

    // Anything this payload didn't reference is genuinely stale now. Still
    // never touches a Connector with real Sessions behind it.
    await pruneOperatorInfrastructure(companyId, {
        keptLocationIds,
        keptChargePointIdsByLocation,
        keptConnectorIdsByChargePoint
    });

    await touchCompany(companyId);

    return res.json({
        success: true,
        message: skipped.length > 0
            ? 'Ingestion completed; some records were skipped - see skipped for reasons.'
            : 'Ingestion completed successfully.',
        data: { processedCount, skipped }
    });
});

// ---------------------------------------------------------------------------
// 2. Delta PATCH: location
// ---------------------------------------------------------------------------
exports.patchExternalLocation = asyncHandler(async (req, res) => {
    const locationId = parseNumericId(req.params.id);
    if (!locationId) throw ApiError.badRequest('Invalid location ID format.');

    const existing = await prisma.location.findUnique({ where: { id: locationId } });
    if (!existing) throw ApiError.notFound('Location not found.');
    if (existing.companyId !== req.partnerCompanyId) {
        throw ApiError.forbidden('This API key does not have access to the requested location.');
    }

    const body = req.body;
    const data = {};

    const assign = (column, value, transform = (v) => v) => {
        if (value === undefined) return;
        const next = transform(value);
        if (next !== undefined) data[column] = next;
    };

    assign('name', body.name, (v) => N.str(v, 255));
    assign('address', body.address, (v) => N.str(v, 45));
    assign('city', body.city, (v) => N.str(v, 45));
    assign('postcode', body.postal_code ?? body.postcode, (v) => N.str(v, 10));
    assign('state', body.state, (v) => N.str(v, 20));
    assign('countryCode', body.country_code, (v) => N.countryCode(v, existing.countryCode));
    assign('countryISO', body.country, (v) => N.countryAlpha3(v, existing.countryISO));
    assign('partyId', body.party_id, (v) => N.partyId(v, existing.partyId));
    assign('parkingType', body.parking_type, (v) => N.enumValue(v, 'PARKING_TYPES'));
    assign('timeZone', body.time_zone, (v) => N.str(v, 255));
    assign('publish', body.publish, (v) => N.bool(v, existing.publish));
    assign('chargingWhenClosed', body.charging_when_closed, (v) => N.bool(v, existing.chargingWhenClosed));
    assign('openingTimesData', body.opening_times, jsonOrNull);
    assign('publishAllowedTo', body.publish_allowed_to ?? body.publishAllowedTo, jsonOrNull);

    const latitude = body.coordinates?.latitude ?? body.latitude;
    const longitude = body.coordinates?.longitude ?? body.longitude;
    if (latitude !== undefined || longitude !== undefined) {
        const point = N.geoLocation(
            latitude !== undefined ? latitude : existing.latitude,
            longitude !== undefined ? longitude : existing.longitude
        );
        if (!point) throw ApiError.badRequest('Coordinates fall outside valid global ranges.');
        data.latitude = Number.parseFloat(point.latitude);
        data.longitude = Number.parseFloat(point.longitude);
    }

    // Host-editable via /locations/enrich: a partner payload that omits one, or
    // sends explicit null, must preserve what the host already set.
    applyIfProvided(data, 'directions', body.directions, jsonOrNull);
    applyIfProvided(data, 'relatedLocations', body.related_locations ?? body.relatedLocations, jsonOrNull);
    applyIfProvided(data, 'energyMix', body.energy_mix ?? body.energyMix, jsonOrNull);
    applyIfProvided(data, 'amenities', body.facilities ?? body.amenities, (v) =>
        N.enumList(v, 'FACILITIES').join(',')
    );

    const updated = await prisma.location.update({ where: { id: locationId }, data });
    await touchCompany(existing.companyId);

    return ok(res, updated, 'Location updated successfully.');
});

// ---------------------------------------------------------------------------
// 3. Delta PATCH: EVSE (and its connectors)
// ---------------------------------------------------------------------------
exports.patchExternalEvse = asyncHandler(async (req, res) => {
    const { locationId, evseId } = req.params;
    const parsedLocationId = parseNumericId(locationId);

    const existing = await prisma.chargePoint.findFirst({
        where: {
            OR: [{ hardwareId: String(evseId) }, { id: parseNumericId(evseId) ?? -1 }],
            ...(parsedLocationId ? { locationId: parsedLocationId } : {})
        },
        include: { connectors: true, location: { select: { companyId: true } } }
    });

    if (!existing) throw ApiError.notFound(`EVSE "${evseId}" not found.`);
    if (existing.location.companyId !== req.partnerCompanyId) {
        throw ApiError.forbidden('This API key does not have access to the requested EVSE.');
    }

    const body = req.body;
    const data = {};

    if (body.status !== undefined) data.status = N.enumValue(body.status, 'EVSE_STATUS', 'UNKNOWN');
    if (body.physical_reference !== undefined || body.physicalReference !== undefined) {
        data.physicalReference = N.idStr(body.physical_reference ?? body.physicalReference, 16);
    }
    if (body.capabilities !== undefined) {
        data.capabilities = N.enumList(body.capabilities, 'CAPABILITIES').join(',');
    }
    if (body.status_schedule !== undefined || body.statusSchedule !== undefined) {
        data.statusSchedule = jsonOrNull(body.status_schedule ?? body.statusSchedule);
    }
    if (body.coordinates && typeof body.coordinates === 'object') {
        const lat = N.coordinate(body.coordinates.latitude, 'latitude');
        const lng = N.coordinate(body.coordinates.longitude, 'longitude');
        if (lat !== null) data.evseLatitude = Number.parseFloat(lat);
        if (lng !== null) data.evseLongitude = Number.parseFloat(lng);
    }

    applyIfProvided(data, 'floorLevel', body.floor_level ?? body.floorLevel, (v) => N.str(v, 4));
    applyIfProvided(data, 'directions', body.directions, jsonOrNull);
    applyIfProvided(data, 'parkingRestrictions', body.parking_restrictions ?? body.parkingRestrictions, (v) =>
        N.enumList(v, 'PARKING_RESTRICTIONS').join(',')
    );
    applyIfProvided(data, 'evseImages', body.images, jsonOrNull);

    await prisma.chargePoint.update({ where: { id: existing.id }, data });

    for (const conn of Array.isArray(body.connectors) ? body.connectors : []) {
        const connectorData = {};
        const powerType = conn.power_type ?? conn.powerType;

        if (powerType !== undefined) connectorData.powerType = N.enumValue(powerType, 'POWER_TYPES', 'AC_3_PHASE');
        if (conn.standard !== undefined) connectorData.standard = N.enumValue(conn.standard, 'CONNECTOR_STANDARDS', 'IEC_62196_T2');
        if (conn.format !== undefined) connectorData.format = N.enumValue(conn.format, 'CONNECTOR_FORMATS', 'SOCKET');
        if (conn.status !== undefined) connectorData.status = N.enumValue(conn.status, 'EVSE_STATUS', 'UNKNOWN');

        const resolvedPowerType = connectorData.powerType ?? 'AC_3_PHASE';
        if (conn.max_voltage !== undefined || conn.voltage !== undefined) {
            connectorData.voltage = N.maxVoltage(conn.max_voltage ?? conn.voltage, resolvedPowerType);
        }
        if (conn.max_amperage !== undefined || conn.amperage !== undefined) {
            connectorData.amperage = N.maxAmperage(conn.max_amperage ?? conn.amperage);
        }
        if (conn.max_electric_power !== undefined || conn.maxPowerKw !== undefined) {
            const kw = conn.max_electric_power !== undefined
                ? Number.parseFloat(conn.max_electric_power) / 1000
                : Number.parseFloat(conn.maxPowerKw);
            const watts = N.maxElectricPower(kw, {
                voltage: connectorData.voltage ?? 230,
                amperage: connectorData.amperage ?? 32,
                powerType: resolvedPowerType
            });
            if (watts !== null) connectorData.maxPowerKw = watts / 1000;
        }
        if (conn.terms_and_conditions !== undefined || conn.termsAndConditions !== undefined) {
            connectorData.termsAndConditions = N.url(conn.terms_and_conditions ?? conn.termsAndConditions);
        }
        if (Array.isArray(conn.tariff_ids)) {
            connectorData.tariffIdsJson = JSON.stringify(conn.tariff_ids);
        }

        if (Object.keys(connectorData).length === 0) continue;

        const connId = parseNumericId(conn.id);
        const connUid = N.idStr(conn.id, 36);

        // Prefer matching on the partner's own connector id; fall back to the
        // internal PK. Never blanket-update every connector on the EVSE.
        const where = connUid
            ? { chargePointId: existing.id, connectorUid: connUid }
            : connId
                ? { chargePointId: existing.id, id: connId }
                : null;

        if (!where) continue;
        await prisma.connector.updateMany({ where, data: connectorData });
    }

    const updated = await prisma.chargePoint.findUnique({
        where: { id: existing.id },
        include: { connectors: true }
    });

    await touchCompany(existing.location.companyId);
    return ok(res, updated, 'EVSE and connectors updated successfully.');
});

// ---------------------------------------------------------------------------
// 4. Delta PATCH: connector
// ---------------------------------------------------------------------------
exports.patchExternalConnector = asyncHandler(async (req, res) => {
    const connectorId = parseNumericId(req.params.connectorId);
    if (!connectorId) throw ApiError.badRequest('Invalid connector ID format.');

    const existing = await prisma.connector.findUnique({
        where: { id: connectorId },
        include: { chargePoint: { include: { location: { select: { companyId: true } } } } }
    });

    if (!existing) throw ApiError.notFound('Connector not found.');
    if (existing.chargePoint.location.companyId !== req.partnerCompanyId) {
        throw ApiError.forbidden('This API key does not have access to the requested connector.');
    }

    const body = req.body;
    const data = {};

    if (body.status !== undefined) data.status = N.enumValue(body.status, 'EVSE_STATUS', 'UNKNOWN');
    if (body.standard !== undefined) data.standard = N.enumValue(body.standard, 'CONNECTOR_STANDARDS', 'IEC_62196_T2');
    if (body.format !== undefined) data.format = N.enumValue(body.format, 'CONNECTOR_FORMATS', 'SOCKET');

    const powerType = body.power_type ?? body.powerType;
    if (powerType !== undefined) data.powerType = N.enumValue(powerType, 'POWER_TYPES', 'AC_3_PHASE');

    const resolvedPowerType = data.powerType ?? existing.powerType;
    if (body.max_voltage !== undefined || body.voltage !== undefined) {
        data.voltage = N.maxVoltage(body.max_voltage ?? body.voltage, resolvedPowerType);
    }
    if (body.max_amperage !== undefined || body.amperage !== undefined) {
        data.amperage = N.maxAmperage(body.max_amperage ?? body.amperage);
    }
    if (body.max_electric_power !== undefined || body.max_power_kw !== undefined || body.maxPowerKw !== undefined) {
        const kw = body.max_electric_power !== undefined
            ? Number.parseFloat(body.max_electric_power) / 1000
            : Number.parseFloat(body.max_power_kw ?? body.maxPowerKw);
        const watts = N.maxElectricPower(kw, {
            voltage: data.voltage ?? existing.voltage,
            amperage: data.amperage ?? existing.amperage,
            powerType: resolvedPowerType
        });
        if (watts !== null) data.maxPowerKw = watts / 1000;
    }
    if (body.terms_and_conditions !== undefined || body.termsAndConditions !== undefined) {
        data.termsAndConditions = N.url(body.terms_and_conditions ?? body.termsAndConditions);
    }
    if (Array.isArray(body.tariff_ids)) {
        data.tariffIdsJson = JSON.stringify(body.tariff_ids);
    }
    if (body.tariffId !== undefined) {
        data.tariffId = parseNumericId(body.tariffId);
    }

    const updated = await prisma.connector.update({ where: { id: connectorId }, data });
    await touchCompany(existing.chargePoint.location.companyId);

    return ok(res, updated, 'Connector updated successfully.');
});
