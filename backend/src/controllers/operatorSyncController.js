const prisma = require('../config/prisma');
const bcrypt = require('bcryptjs');
const crypto = require('crypto');
const { resolveOperatorCompany } = require('../utils/resolveOperatorCompany');
const { pruneOperatorInfrastructure } = require('../utils/wipeOperatorInfrastructure');
const { touchCompany } = require('../utils/touchCompany');
const { extractEnergyPrice } = require('../utils/ocpiTariff');
const { applyIfProvided } = require('../utils/protectedFieldMerge');
const { getClientIp } = require('../core/http');

// MAIN SYNC OPERATOR CONTROLLER
//
// Two authorization modes, distinguished by ApiKey.isMaster (see authMiddleware.
// verifyPartnerApiKey, which sets req.isMasterKey):
//   - Regular keys (req.isMasterKey === false): this endpoint only ever creates/
//     updates data under the calling key's own company (req.partnerCompanyId). It
//     never searches for or mutates a different tenant by name/operatorReferenceId.
//   - Master/aggregator keys (req.isMasterKey === true, SUPER_ADMIN-granted only):
//     may resolve/auto-create ANY operator by operator_reference_id or name, exactly
//     like the original integration contract this endpoint was built for (a single
//     upstream aggregator pushing updates for many downstream operators it manages).
// In both modes, everything after company resolution (locations/EVSEs/connectors)
// is scoped strictly to the resolved company.id.
exports.syncOperatorData = async (req, res) => {
    try {
        const payload = req.body;
        const clientIp = getClientIp(req);
        const isMasterKey = req.isMasterKey === true;

        if (!payload || typeof payload !== 'object') {
            return res.status(400).json({
                success: false,
                message: "Validation Error: Request payload cannot be empty."
            });
        }

        // Accepts 'location'/'locations' (OCPI-style) as well as 'data' (the same array
        // key used by the standard ingest payload format) so partners don't need a
        // different payload shape just because a request needs operator auto-provisioning.
        const locationsToSync = Array.isArray(payload.location)
            ? payload.location
            : (Array.isArray(payload.locations)
                ? payload.locations
                : (Array.isArray(payload.data) ? payload.data : []));

        if (locationsToSync.length === 0) {
            return res.status(400).json({
                success: false,
                message: "Validation Error: Payload must contain a non-empty 'location', 'locations', or 'data' array."
            });
        }

        const embeddedOperator = payload.operator || locationsToSync[0]?.operator || {};

        const resolution = await resolveOperatorCompany({
            payload,
            embeddedOperator,
            isMasterKey,
            partnerCompanyId: req.partnerCompanyId,
            clientIp
        });

        if (resolution.error) {
            return res.status(resolution.suspended ? 403 : 400).json({
                success: false,
                message: resolution.suspended ? `Forbidden: ${resolution.error}` : `Validation Error: ${resolution.error}`
            });
        }

        if (!resolution.company) {
            return res.status(404).json({
                success: false,
                message: "The company associated with this API key could not be found."
            });
        }

        let company = resolution.company;

        if (!isMasterKey) {
            // Regular key: additionally allow updating its own company's display
            // name/contact email from the payload - unrelated to the operator
            // resolution above, which for a regular key always just returns its
            // own existing company untouched.
            const newName = embeddedOperator.name || payload.name;
            const newEmail = embeddedOperator.email || payload.email;

            if (newName || newEmail) {
                company = await prisma.company.update({
                    where: { id: company.id },
                    data: {
                        ...(newName && { name: newName }),
                        ...(newEmail && { contactEmail: newEmail })
                    }
                });

                await prisma.auditLog.create({
                    data: {
                        action: 'UPDATE',
                        entity: 'COMPANY',
                        entityId: company.id,
                        details: `Partner sync updated operator company "${company.name}" metadata.`,
                        ipAddress: clientIp
                    }
                });
            }
        }

        // Each sync call is treated as this operator's complete current state, but
        // host-entered enrichment (directions/related_locations/facilities/energy_mix at
        // the Location level; floor_level/directions/parking_restrictions/images per EVSE -
        // see /locations/enrich) must survive a sync that doesn't mention those fields.
        // So rather than wiping everything upfront and rebuilding fresh, every Location/
        // ChargePoint/Connector below is upserted in place (protected fields only applied
        // when the payload actually provides a non-null value - see applyIfProvided), and
        // anything this payload DIDN'T reference gets pruned once at the end via
        // pruneOperatorInfrastructure (same session-protection guarantee wipe used to give).
        const locationsSynced = [];
        const keptLocationIds = [];
        const keptChargePointIdsByLocation = {};
        const keptConnectorIdsByChargePoint = {};

        for (const locPayload of locationsToSync) {
            const locUid = (locPayload.id !== undefined && locPayload.id !== null && String(locPayload.id).trim() !== '')
                ? String(locPayload.id).trim()
                : `loc_${company.id}_${locationsSynced.length}`;
            const lat = locPayload.coordinates?.latitude ? parseFloat(locPayload.coordinates.latitude) : 0.0;
            const lng = locPayload.coordinates?.longitude ? parseFloat(locPayload.coordinates.longitude) : 0.0;

            let location = await prisma.location.findFirst({
                where: {
                    companyId: company.id,
                    OR: [
                        { locationUid: locUid },
                        { name: locPayload.name || '' }
                    ]
                }
            });

            const locationData = {
                name: locPayload.name || "Station Location",
                address: locPayload.address || "Street Address",
                postcode: locPayload.postal_code || locPayload.postcode || "00000",
                city: locPayload.city || "City",
                state: locPayload.state || null,
                countryCode: locPayload.country_code || "GB",
                countryISO: locPayload.country || "GBR",
                latitude: lat,
                longitude: lng,
                companyId: company.id,
                parkingType: locPayload.parking_type || "UNKNOWN",
                timeZone: locPayload.time_zone || "Europe/London",
                isApproved: true,
                locationUid: locUid,
                operatorReferenceId: company.operatorReferenceId,
                operatorData: JSON.stringify(locPayload.operator || embeddedOperator),
                suboperatorData: locPayload.suboperator ? JSON.stringify(locPayload.suboperator) : null,
                ownerData: locPayload.owner ? JSON.stringify(locPayload.owner) : null,
                openingTimesData: locPayload.opening_times ? JSON.stringify(locPayload.opening_times) : null
            };

            // Host-editable fields (see /locations/enrich) - only overwritten when this
            // payload actually supplies a non-null value, otherwise the host's prior edit
            // (or a previous sync's value) survives untouched.
            const facilitiesRaw = locPayload.facilities !== undefined ? locPayload.facilities : locPayload.amenities;
            applyIfProvided(locationData, 'amenities', facilitiesRaw, (v) => Array.isArray(v) ? v.join(', ') : v);
            applyIfProvided(locationData, 'directions', locPayload.directions, (v) => typeof v === 'object' ? JSON.stringify(v) : v);
            applyIfProvided(locationData, 'relatedLocations', locPayload.related_locations, (v) => typeof v === 'object' ? JSON.stringify(v) : v);
            applyIfProvided(locationData, 'energyMix', locPayload.energy_mix, (v) => typeof v === 'object' ? JSON.stringify(v) : v);

            if (location) {
                location = await prisma.location.update({
                    where: { id: location.id },
                    data: locationData
                });
            } else {
                location = await prisma.location.create({
                    data: locationData
                });
            }

            keptLocationIds.push(location.id);
            keptChargePointIdsByLocation[location.id] = [];

            // Location gallery images (OCPI 'images', stored as Media rows - see
            // locationController.getAllLocations) only get touched when this payload
            // actually provides a non-null images array, and only the rows THIS sync
            // previously created (category 'SYNC_IMPORTED') are replaced - any host-
            // uploaded Media (any other category, from /locations or /locations/enrich)
            // is never touched here.
            if (locPayload.images !== undefined && locPayload.images !== null) {
                await prisma.media.deleteMany({ where: { locationId: location.id, category: 'SYNC_IMPORTED' } });

                const syncedImages = Array.isArray(locPayload.images) ? locPayload.images : [];
                const mediaRows = syncedImages
                    .map((img) => ({
                        url: typeof img === 'string' ? img : img?.url,
                        type: (img && img.type) || 'image/jpeg',
                        category: 'SYNC_IMPORTED',
                        locationId: location.id
                    }))
                    .filter((m) => m.url);

                if (mediaRows.length > 0) {
                    await prisma.media.createMany({ data: mediaRows });
                }
            }

            // Sync EVSEs
            const evsesToSync = Array.isArray(locPayload.evses) ? locPayload.evses : [];

            for (const evsePayload of evsesToSync) {
                const hardwareId = evsePayload.evse_id || evsePayload.uid || `evse_${location.id}_${evsesToSync.indexOf(evsePayload)}`;

                // hardwareId is unique platform-wide, so scope the lookup to this
                // company's own locations to prevent a collision from reassigning
                // a device that belongs to a different tenant.
                let chargePoint = await prisma.chargePoint.findFirst({
                    where: {
                        OR: [
                            { hardwareId: hardwareId },
                            { evseUid: evsePayload.uid || hardwareId }
                        ],
                        location: { companyId: company.id }
                    }
                });

                const cpData = {
                    hardwareId: hardwareId,
                    evseUid: evsePayload.uid || hardwareId,
                    locationId: location.id,
                    status: (evsePayload.status || "AVAILABLE").toUpperCase(),
                    physicalReference: evsePayload.physical_reference || null,
                    capabilities: Array.isArray(evsePayload.capabilities) ? evsePayload.capabilities.join(',') : 'REMOTE_START_STOP_CAPABLE',
                    isApproved: true
                };

                // Host-editable fields (see /locations/enrich) - preserved unless this
                // payload supplies a real, non-null value - same rule as the Location
                // fields above.
                applyIfProvided(cpData, 'floorLevel', evsePayload.floor_level);
                applyIfProvided(cpData, 'directions', evsePayload.directions, (v) => typeof v === 'object' ? JSON.stringify(v) : v);
                applyIfProvided(cpData, 'parkingRestrictions', evsePayload.parking_restrictions, (v) => Array.isArray(v) ? v.join(',') : v);
                applyIfProvided(cpData, 'evseImages', evsePayload.images, (v) => typeof v === 'object' ? JSON.stringify(v) : v);

                if (chargePoint) {
                    chargePoint = await prisma.chargePoint.update({
                        where: { id: chargePoint.id },
                        data: cpData
                    });
                } else {
                    // hardwareId must be globally unique per the schema - if a device
                    // with this ID already exists under a different tenant, skip it
                    // rather than letting create() throw a unique-constraint error.
                    const collision = await prisma.chargePoint.findUnique({ where: { hardwareId } });
                    if (collision) continue;

                    chargePoint = await prisma.chargePoint.create({
                        data: cpData
                    });
                }

                keptChargePointIdsByLocation[location.id].push(chargePoint.id);
                keptConnectorIdsByChargePoint[chargePoint.id] = [];

                // Sync Connectors
                const connectorsToSync = Array.isArray(evsePayload.connectors) ? evsePayload.connectors : [];

                for (const connPayload of connectorsToSync) {
                    const connUid = connPayload.id ? String(connPayload.id) : null;
                    const maxPowerKw = connPayload.max_electric_power
                        ? parseFloat(connPayload.max_electric_power) / 1000
                        : (connPayload.max_power_kw ? parseFloat(connPayload.max_power_kw) : 22.0);

                    // Scope the connector lookup to this charge point so a connectorUid
                    // collision elsewhere in the table can't hijack a foreign device.
                    let connector = await prisma.connector.findFirst({
                        where: {
                            chargePointId: chargePoint.id,
                            OR: [
                                ...(connUid ? [{ connectorUid: connUid }] : []),
                                { standard: connPayload.standard || 'IEC_62196_T2' }
                            ]
                        }
                    });

                    const connData = {
                        connectorUid: connUid,
                        chargePointId: chargePoint.id,
                        type: connPayload.power_type && connPayload.power_type.includes('DC') ? 'DC' : 'TYPE_2',
                        standard: connPayload.standard || 'IEC_62196_T2',
                        format: (connPayload.format || 'SOCKET').toUpperCase(),
                        powerType: connPayload.power_type || 'AC_3_PHASE',
                        maxPowerKw: maxPowerKw,
                        voltage: connPayload.max_voltage ? parseInt(connPayload.max_voltage, 10) : 230,
                        amperage: connPayload.max_amperage ? parseInt(connPayload.max_amperage, 10) : 32,
                        status: (connPayload.status || 'AVAILABLE').toUpperCase(),
                        tariffIdsJson: connPayload.tariff_ids ? JSON.stringify(connPayload.tariff_ids) : null
                    };

                    // Resolve the payload's tariff_ids against this company's own
                    // tariffs and link the first match relationally. Without this
                    // the ids sat in tariffIdsJson as opaque strings: the feed
                    // echoed them happily, but the portal could not find a price
                    // for the connector and every tariff showed as "unused"
                    // despite being referenced. The full array is still stored -
                    // OCPI allows several - this just gives the portal one to
                    // read a price from.
                    if (Array.isArray(connPayload.tariff_ids) && connPayload.tariff_ids.length > 0) {
                        const wanted = connPayload.tariff_ids.map((t) => String(t).trim()).filter(Boolean);
                        const matches = wanted.length
                            ? await prisma.tariff.findMany({
                                where: { companyId: company.id, tariffUid: { in: wanted } },
                                select: { id: true, tariffUid: true }
                            })
                            : [];

                        // Keep the payload's own ordering rather than the database's.
                        const byUid = new Map(matches.map((t) => [t.tariffUid, t.id]));
                        const firstMatch = wanted.map((uid) => byUid.get(uid)).find((id) => id !== undefined);
                        connData.tariffId = firstMatch ?? null;
                    }

                    if (connector) {
                        connector = await prisma.connector.update({
                            where: { id: connector.id },
                            data: connData
                        });
                    } else {
                        connector = await prisma.connector.create({
                            data: connData
                        });
                    }

                    keptConnectorIdsByChargePoint[chargePoint.id].push(connector.id);
                }
            }

            locationsSynced.push(location.locationUid);
        }

        // Anything belonging to this company that this payload didn't reference is now
        // genuinely stale - remove it (still never touching a Connector with real Sessions).
        await pruneOperatorInfrastructure(company.id, {
            keptLocationIds,
            keptChargePointIdsByLocation,
            keptConnectorIdsByChargePoint
        });

        await touchCompany(company.id);

        return res.status(200).json({
            success: true,
            message: `Operator "${company.name}" and infrastructure synced successfully.`,
            data: {
                operator_id: company.id,
                operator_name: company.name,
                operator_reference_id: company.operatorReferenceId,
                contact_email: company.contactEmail,
                synced_locations_count: locationsSynced.length,
                synced_location_ids: locationsSynced
            }
        });

    } catch (error) {
        console.error("Operator sync error:", error);
        return res.status(500).json({
            success: false,
            message: "Failed to process operator and infrastructure sync payload."
        });
    }
};

// A full OCPI Tariff object has no flat 'name' field - derive one so the rest
// of the sync logic (which is written against the platform's flat tariff
// shape) doesn't need to know the difference. Prefers tariff_alt_text (OCPI's
// own human-readable display text) if present, otherwise falls back to the
// tariff's type plus the first restriction's day_of_week, if any.
const deriveOcpiTariffName = (t) => {
    if (Array.isArray(t.tariff_alt_text)) {
        const withText = t.tariff_alt_text.find((alt) => alt && alt.text);
        if (withText) return withText.text;
    }
    const dayOfWeek = t.elements?.[0]?.restrictions?.day_of_week;
    const label = t.type || 'REGULAR';
    return dayOfWeek ? `${label} - ${dayOfWeek}` : `${label} Tariff`;
};

// Normalizes either the platform's flat tariff shape ({ id, name, price_per_kwh,
// currency }) or a full OCPI Tariff object ({ id, currency, type, elements: [...],
// tariff_alt_text, ... }) into the flat shape, so nothing downstream needs to
// branch on which one was sent.
const normalizeTariffEntry = (t) => ({
    id: t.id,
    name: t.name || deriveOcpiTariffName(t),
    price_per_kwh: t.price_per_kwh !== undefined
        ? t.price_per_kwh
        : (t.pricePerKwh !== undefined ? t.pricePerKwh : extractEnergyPrice(t)),
    currency: t.currency
});

// TARIFF SYNC CONTROLLER
//
// Same authorization contract as syncOperatorData above (regular key -> only its
// own company via req.partnerCompanyId; master key -> may resolve/auto-provision
// any operator by operator_reference_id/name). Each tariff entry may carry its
// own stable 'id' (matched against Tariff.tariffUid, same convention as
// Location.locationUid) - a tariff already known under that id is updated in
// place, preserving its internal Tariff.id (which is what the public feed at
// GET /open-data/tariffs exposes as "id"), so anyone referencing that id (a
// connector's tariff_ids, a downstream consumer's cache) doesn't see it change
// out from under them on every sync. An id omitted from the payload falls back
// to a position-based generated id, same as location sync does for locationUid.
// "Clear older" means: any tariff this company owns that ISN'T present in this
// payload (by tariffUid) gets removed - connectors pointing at a removed tariff
// are detached (tariffId set to null) rather than deleted, matching
// tariffController.deleteTariff.
exports.syncOperatorTariffs = async (req, res) => {
    try {
        const payload = req.body;
        const clientIp = getClientIp(req);
        const isMasterKey = req.isMasterKey === true;

        if (!payload || typeof payload !== 'object') {
            return res.status(400).json({
                success: false,
                message: "Validation Error: Request payload cannot be empty."
            });
        }

        const rawTariffEntries = Array.isArray(payload.tariffs)
            ? payload.tariffs
            : (Array.isArray(payload.data) ? payload.data : []);
        const tariffsToSync = rawTariffEntries.map(normalizeTariffEntry);

        if (tariffsToSync.length === 0) {
            return res.status(400).json({
                success: false,
                message: "Validation Error: Payload must contain a non-empty 'tariffs' or 'data' array."
            });
        }

        for (const t of tariffsToSync) {
            const price = t.price_per_kwh;
            if (!t.name || price === undefined || price === null || price === '' || isNaN(parseFloat(price))) {
                return res.status(400).json({
                    success: false,
                    message: "Validation Error: Every tariff entry requires a 'name' and a numeric 'price_per_kwh' (or 'pricePerKwh') - or, for a full OCPI Tariff object, an 'elements' array with an ENERGY price_component."
                });
            }
        }

        const embeddedOperator = payload.operator || {};

        const resolution = await resolveOperatorCompany({
            payload,
            embeddedOperator,
            isMasterKey,
            partnerCompanyId: req.partnerCompanyId,
            clientIp
        });

        if (resolution.error) {
            return res.status(resolution.suspended ? 403 : 400).json({
                success: false,
                message: resolution.suspended ? `Forbidden: ${resolution.error}` : `Validation Error: ${resolution.error}`
            });
        }

        if (!resolution.company) {
            return res.status(404).json({
                success: false,
                message: "The company associated with this API key could not be found."
            });
        }

        const company = resolution.company;

        const syncedTariffs = await prisma.$transaction(async (tx) => {
            const synced = [];
            const keptUids = [];

            for (let i = 0; i < tariffsToSync.length; i++) {
                const t = tariffsToSync[i];
                const raw = rawTariffEntries[i];
                const tariffUid = (t.id !== undefined && t.id !== null && String(t.id).trim() !== '')
                    ? String(t.id).trim()
                    : `tariff_${company.id}_${i}`;

                keptUids.push(tariffUid);

                const tariffData = {
                    name: t.name,
                    pricePerKwh: parseFloat(t.price_per_kwh),
                    currency: t.currency || 'GBP',
                    companyId: company.id,
                    tariffUid,
                    // Only a full OCPI Tariff object (has an 'elements' array) carries
                    // the extra fields worth preserving losslessly - a flat
                    // { name, price_per_kwh } entry has nothing more to store.
                    ocpiTariffData: Array.isArray(raw?.elements) ? JSON.stringify(raw) : null
                };

                const existing = await tx.tariff.findFirst({
                    where: { companyId: company.id, tariffUid }
                });

                const tariff = existing
                    ? await tx.tariff.update({ where: { id: existing.id }, data: tariffData })
                    : await tx.tariff.create({ data: tariffData });

                synced.push(tariff);
            }

            // OR'd with tariffUid: null to also sweep up rows created before this field
            // existed - SQL NULL semantics mean a plain `notIn` never matches a NULL column.
            const staleTariffs = await tx.tariff.findMany({
                where: {
                    companyId: company.id,
                    OR: [{ tariffUid: null }, { tariffUid: { notIn: keptUids } }]
                },
                select: { id: true }
            });
            const staleIds = staleTariffs.map((t) => t.id);

            if (staleIds.length > 0) {
                await tx.connector.updateMany({
                    where: { tariffId: { in: staleIds } },
                    data: { tariffId: null }
                });
                await tx.tariff.deleteMany({ where: { id: { in: staleIds } } });
            }

            return synced;
        });

        await prisma.auditLog.create({
            data: {
                action: 'SYNC',
                entity: 'TARIFF',
                entityId: company.id,
                details: `Partner sync updated tariffs for "${company.name}": ${syncedTariffs.length} tariff(s) synced.`,
                ipAddress: clientIp
            }
        });

        await touchCompany(company.id);

        return res.status(200).json({
            success: true,
            message: `Operator "${company.name}" tariffs synced successfully.`,
            data: {
                operator_id: company.id,
                operator_name: company.name,
                operator_reference_id: company.operatorReferenceId,
                synced_tariffs_count: syncedTariffs.length,
                synced_tariffs: syncedTariffs.map((t) => ({ id: t.id, tariff_uid: t.tariffUid, name: t.name }))
            }
        });

    } catch (error) {
        console.error("Tariff sync error:", error);
        return res.status(500).json({
            success: false,
            message: "Failed to process tariff sync payload."
        });
    }
};

// OPERATOR LOGIN SYNC CONTROLLER
//
// Lets an upstream system provision (or rotate credentials for) the portal login
// an operator uses to sign in and manage their own Location/ChargePoint/Connector
// inventory directly - skipping self-registration + email verification entirely,
// since a valid API key is already the platform's trust signal for partner data
// (same reasoning documented on syncOperatorData/syncOperatorTariffs above).
//
// Same authorization contract as those two, via resolveOperatorCompany: a regular
// key may only ever create/update the login for its OWN company - 'operator_reference_id'
// in the payload is ignored, exactly like sync-operator/sync-tariffs. A master/
// aggregator key may resolve or auto-provision the target company by
// operator_reference_id and create/update a login under it.
//
// The incoming 'username' is stored directly in User.email - the column that
// already backs every login lookup in authController.login - rather than adding a
// parallel column, since nothing in the schema or login flow actually requires
// that value to be email-shaped (the login form's input accepts either). A
// username collision against a DIFFERENT company's existing account is refused
// (409) rather than silently reassigning that login; a resync against the SAME
// company's existing account just rotates its password hash in place.
//
// Accepts the flat shape documented in the Postman collection
// ({ operator_reference_id, username, password }) as well as an event-wrapper
// shape some upstream systems send ({ name: "ResetPassword", operator_reference_id,
// email, data: { operator_reference_id, username, password } }). The wrapper's
// top-level 'name' is the event label, not the operator's display name, so it's
// never used to touch company.name; 'email' IS treated as the operator's real
// contact address and upserts company.contactEmail if supplied and different.
exports.syncOperatorLogin = async (req, res) => {
    try {
        const payload = req.body || {};
        const credentials = (payload.data && typeof payload.data === 'object' && !Array.isArray(payload.data))
            ? payload.data
            : payload;
        const username = credentials.username;
        const password = credentials.password;
        const operator_reference_id = payload.operator_reference_id || credentials.operator_reference_id;
        const clientIp = getClientIp(req);
        const isMasterKey = req.isMasterKey === true;

        if (!username || typeof username !== 'string' || !username.trim() ||
            !password || typeof password !== 'string' || !password.trim()) {
            return res.status(400).json({
                success: false,
                message: "Validation Error: 'username' and 'password' are required."
            });
        }

        const resolution = await resolveOperatorCompany({
            payload: { operator_reference_id },
            embeddedOperator: {},
            isMasterKey,
            partnerCompanyId: req.partnerCompanyId,
            clientIp
        });

        if (resolution.error) {
            return res.status(resolution.suspended ? 403 : 400).json({
                success: false,
                message: resolution.suspended ? `Forbidden: ${resolution.error}` : `Validation Error: ${resolution.error}`
            });
        }

        if (!resolution.company) {
            return res.status(404).json({
                success: false,
                message: "The company associated with this API key could not be found."
            });
        }

        let company = resolution.company;

        // The event-wrapper shape's top-level 'email' is the operator's real contact
        // address (unlike its top-level 'name', which is the event label, e.g.
        // "ResetPassword" - deliberately not used to touch company.name). Update it
        // if supplied and different; leave it alone otherwise so a plain
        // { operator_reference_id, username, password } call is a no-op here.
        const contactEmail = payload.email || credentials.email;
        if (contactEmail && typeof contactEmail === 'string' && contactEmail.trim() && contactEmail.trim() !== company.contactEmail) {
            company = await prisma.company.update({
                where: { id: company.id },
                data: { contactEmail: contactEmail.trim() }
            });

            await prisma.auditLog.create({
                data: {
                    action: 'UPDATE',
                    entity: 'COMPANY',
                    entityId: company.id,
                    details: `Partner login sync updated operator "${company.name}" contact email.`,
                    ipAddress: clientIp
                }
            });
        }

        const loginIdentifier = username.trim();

        const existingUser = await prisma.user.findUnique({ where: { email: loginIdentifier } });

        if (existingUser && existingUser.companyId !== company.id) {
            return res.status(409).json({
                success: false,
                message: "Conflict: this username is already registered to a different operator account."
            });
        }

        const salt = await bcrypt.genSalt(10);
        const hashedPassword = await bcrypt.hash(password, salt);

        let user;
        let created = false;

        if (existingUser) {
            user = await prisma.user.update({
                where: { id: existingUser.id },
                data: { password: hashedPassword, status: 'ACTIVE', isActivated: true }
            });
        } else {
            try {
                user = await prisma.user.create({
                    data: {
                        email: loginIdentifier,
                        password: hashedPassword,
                        role: 'COMPANY_ADMIN',
                        companyId: company.id,
                        isActivated: true,
                        status: 'ACTIVE',
                        // activationToken is a nullable @unique column - on SQL Server (unlike
                        // MySQL/Postgres) a unique index treats multiple NULLs as duplicates, so
                        // leaving this unset collides with any other user that also has it unset
                        // (the seeded Super Admin does). This account skips email verification
                        // entirely, so the value itself is never read back - it only needs to be
                        // distinct, matching the ARCHIVED_* convention verifyEmailToken already
                        // uses for spent tokens.
                        activationToken: `SYNCED_${company.id}_${crypto.randomBytes(8).toString('hex')}`
                    }
                });
                created = true;
            } catch (createError) {
                // Lost a race against a concurrent sync call for this same username (the
                // findUnique check above and this create() aren't atomic together) - refetch
                // the row that won instead of surfacing a 500, and fall back to the same
                // ownership check/update path as if it had been found the first time.
                if (createError.code === 'P2002') {
                    const raceWinner = await prisma.user.findUnique({ where: { email: loginIdentifier } });

                    if (!raceWinner || raceWinner.companyId !== company.id) {
                        return res.status(409).json({
                            success: false,
                            message: "Conflict: this username is already registered to a different operator account."
                        });
                    }

                    user = await prisma.user.update({
                        where: { id: raceWinner.id },
                        data: { password: hashedPassword, status: 'ACTIVE', isActivated: true }
                    });
                } else {
                    throw createError;
                }
            }
        }

        await prisma.auditLog.create({
            data: {
                action: created ? 'CREATE' : 'UPDATE',
                entity: 'USER',
                entityId: user.id,
                details: `Partner sync ${created ? 'provisioned' : 'rotated credentials for'} operator login "${loginIdentifier}" for "${company.name}" (Ref: ${company.operatorReferenceId || 'n/a'}).`,
                ipAddress: clientIp
            }
        });

        await touchCompany(company.id);

        return res.status(200).json({
            success: true,
            message: `Synced ${company.name} successfully`
        });

    } catch (error) {
        console.error("Operator login sync error:", error);
        return res.status(500).json({
            success: false,
            message: "Failed to process operator login sync payload."
        });
    }
};
