// Prisma row -> OCPI 2.2.1 object.
//
// This is the single place the public feed, the partner feed and the portal
// preview all go through, so what a host sees in the portal is byte-for-byte
// what a consumer receives. Every value passes through ./normalize.js, so a
// malformed row degrades to "field omitted" rather than "invalid feed".
//
// Required-by-spec keys are listed in each compact() call's keep-list so they
// survive even when falsy; everything else is dropped when empty.

const N = require('./normalize');

/**
 * Connector -> OCPI Connector (8.3.2).
 *
 * `fallbackLastUpdated` is the parent EVSE's timestamp: the Connector table has
 * no timestamp columns of its own, so a connector inherits when it cannot speak
 * for itself.
 */
const serializeConnector = (conn, { fallbackLastUpdated, tariffIdResolver } = {}) => {
    const powerType = N.enumValue(conn.powerType, 'POWER_TYPES', 'AC_3_PHASE');
    const voltage = N.maxVoltage(conn.voltage, powerType);
    const amperage = N.maxAmperage(conn.amperage);

    // tariff_ids must line up with the ids the tariff feed publishes. Prefer the
    // partner's own stored array, then the linked Tariff's public uid.
    const storedTariffIds = N.parseJsonColumn(conn.tariffIdsJson);
    let tariffIds = Array.isArray(storedTariffIds)
        ? storedTariffIds.map((t) => N.idStr(t, 36)).filter(Boolean)
        : [];

    if (tariffIds.length === 0 && tariffIdResolver) {
        const resolved = tariffIdResolver(conn);
        if (resolved) tariffIds = [resolved];
    }

    return N.compact(
        {
            id: N.idStr(conn.connectorUid, 36) || String(conn.id),
            standard: N.enumValue(conn.standard, 'CONNECTOR_STANDARDS', 'IEC_62196_T2'),
            format: N.enumValue(conn.format, 'CONNECTOR_FORMATS', 'SOCKET'),
            power_type: powerType,
            max_voltage: voltage,
            max_amperage: amperage,
            max_electric_power: N.maxElectricPower(conn.maxPowerKw, { voltage, amperage, powerType }),
            tariff_ids: tariffIds,
            // Must be a URL. Free text here is a schema violation, so anything
            // that doesn't parse as http(s) is dropped instead of published.
            terms_and_conditions: N.url(conn.termsAndConditions),
            last_updated: N.timestamp(conn.updatedAt) || fallbackLastUpdated || N.nowTimestamp()
        },
        ['id', 'standard', 'format', 'power_type', 'max_voltage', 'max_amperage', 'last_updated']
    );
};

/**
 * ChargePoint -> OCPI EVSE (8.3.1).
 *
 * `last_updated` is mandatory on an EVSE and was missing from the feed entirely.
 * It is computed as the latest of the EVSE's own timestamp and every connector
 * below it, so a change at the bottom of the tree is visible at this level.
 */
const serializeEvse = (cp, locationContext = {}) => {
    const {
        countryCode = 'GB',
        partyId = 'CEV',
        latitude = null,
        longitude = null,
        tariffIdResolver = null
    } = locationContext;

    const ownLastUpdated = N.timestamp(cp.updatedAt);
    const connectorTimestamps = (cp.connectors || []).map((c) => c.updatedAt).filter(Boolean);
    const lastUpdated =
        N.latestTimestamp(cp.updatedAt, ...connectorTimestamps) || ownLastUpdated || N.nowTimestamp();

    const connectors = (cp.connectors || []).map((conn) =>
        serializeConnector(conn, { fallbackLastUpdated: lastUpdated, tariffIdResolver })
    );

    // An EVSE's own pin overrides the site pin; otherwise it inherits it.
    const coordinates =
        N.geoLocation(cp.evseLatitude, cp.evseLongitude) || N.geoLocation(latitude, longitude);

    const evseImages = N.imageList(N.parseJsonColumn(cp.evseImages), 'CHARGER');
    const mediaImages = N.imageList(cp.media || [], 'CHARGER');

    return N.compact(
        {
            uid: N.idStr(cp.evseUid, 36) || N.idStr(cp.hardwareId, 36) || String(cp.id),
            evse_id: N.evseId(cp.hardwareId || cp.evseUid, { countryCode, partyId }),
            status: N.enumValue(cp.status, 'EVSE_STATUS', 'UNKNOWN'),
            status_schedule: serializeStatusSchedule(cp.statusSchedule),
            capabilities: N.enumList(cp.capabilities, 'CAPABILITIES'),
            connectors,
            floor_level: N.str(cp.floorLevel, 4),
            coordinates,
            physical_reference: N.idStr(cp.physicalReference, 16),
            directions: N.displayTextList(N.parseJsonColumn(cp.directions) ?? cp.directions),
            parking_restrictions: N.enumList(cp.parkingRestrictions, 'PARKING_RESTRICTIONS'),
            images: [...evseImages, ...mediaImages],
            last_updated: lastUpdated
        },
        ['uid', 'status', 'connectors', 'last_updated']
    );
};

const serializeStatusSchedule = (raw) => {
    const parsed = N.parseJsonColumn(raw);
    const items = Array.isArray(parsed) ? parsed : parsed ? [parsed] : [];

    const out = items
        .map((item) => {
            const status = N.enumValue(item?.status, 'EVSE_STATUS');
            const begin = N.timestamp(item?.period_begin ?? item?.periodBegin);
            if (!status || !begin) return null;
            const end = N.timestamp(item?.period_end ?? item?.periodEnd);
            return N.compact({ period_begin: begin, period_end: end, status }, ['period_begin', 'status']);
        })
        .filter(Boolean);

    return out.length > 0 ? out : null;
};

const serializePublishAllowedTo = (raw) => {
    const parsed = N.parseJsonColumn(raw);
    const items = Array.isArray(parsed) ? parsed : parsed ? [parsed] : [];

    const out = items
        .map((item) => {
            if (!item || typeof item !== 'object') return null;
            const entry = N.compact({
                uid: N.idStr(item.uid, 36),
                type: N.str(item.type, 20),
                visual_number: N.str(item.visual_number ?? item.visualNumber, 64),
                issuer: N.str(item.issuer, 64),
                group_id: N.idStr(item.group_id ?? item.groupId, 36)
            });
            return Object.keys(entry).length > 0 ? entry : null;
        })
        .filter(Boolean);

    return out.length > 0 ? out : null;
};

/**
 * Location -> OCPI Location (8.3.x).
 *
 * @param {object}  loc                       Prisma Location, with chargePoints
 *                                            (incl. connectors), media and company.
 * @param {object}  [options]
 * @param {boolean} [options.onlyApprovedEvses=false]
 * @param {Function}[options.tariffIdResolver] (connector) => public tariff id.
 */
const serializeLocation = (loc, { onlyApprovedEvses = false, tariffIdResolver = null } = {}) => {
    const countryCode = N.countryCode(loc.countryCode, 'GB');
    const partyId = N.partyId(loc.partyId, 'CEV');

    const chargePoints = (loc.chargePoints || []).filter(
        (cp) => !onlyApprovedEvses || cp.isApproved === true
    );

    const evses = chargePoints.map((cp) =>
        serializeEvse(cp, {
            countryCode,
            partyId,
            latitude: loc.latitude,
            longitude: loc.longitude,
            tariffIdResolver
        })
    );

    // A change anywhere below the site must move the site's own timestamp, or a
    // consumer polling on last_updated will never re-read the branch that moved.
    const lastUpdated =
        N.latestTimestamp(loc.updatedAt, ...chargePoints.map((cp) => cp.updatedAt)) || N.nowTimestamp();

    // The Company row is the authoritative operator identity. Anything stored in
    // operatorData came from a partner payload and has been observed carrying
    // junk (a tariff name, for one), so it only supplies website/logo here.
    const storedOperator = N.parseJsonColumn(loc.operatorData) || {};
    const operator = N.businessDetails(
        { ...storedOperator, name: loc.company?.name || storedOperator.name },
        loc.company?.name
    );

    const suboperator =
        N.businessDetails(N.parseJsonColumn(loc.suboperatorData)) ||
        N.businessDetails({
            name: loc.suboperatorName,
            website: loc.suboperatorWebsite,
            logo: loc.suboperatorLogoUrl ? { url: loc.suboperatorLogoUrl } : null
        });

    const owner = N.businessDetails(N.parseJsonColumn(loc.ownerData));

    return N.compact(
        {
            country_code: countryCode,
            party_id: partyId,
            id: N.idStr(loc.locationUid, 36) || `loc_${loc.id}`,
            publish: loc.publish ?? true,
            publish_allowed_to: serializePublishAllowedTo(loc.publishAllowedTo),
            name: N.str(loc.name, 255),
            address: N.str(loc.address, 45),
            city: N.str(loc.city, 45),
            postal_code: N.str(loc.postcode, 10),
            state: N.str(loc.state, 20),
            country: N.countryAlpha3(loc.countryISO, 'GBR'),
            coordinates: N.geoLocation(loc.latitude, loc.longitude),
            related_locations: N.additionalGeoLocations(N.parseJsonColumn(loc.relatedLocations)),
            // No OCPI "UNKNOWN" member exists - an unset parking_type is omitted.
            parking_type: N.enumValue(loc.parkingType, 'PARKING_TYPES'),
            evses,
            directions: N.displayTextList(N.parseJsonColumn(loc.directions) ?? loc.directions),
            operator,
            suboperator,
            owner,
            facilities: N.enumList(loc.amenities, 'FACILITIES'),
            time_zone: N.str(loc.timeZone, 255) || 'Europe/London',
            opening_times: N.openingTimes(N.parseJsonColumn(loc.openingTimesData)),
            charging_when_closed: loc.chargingWhenClosed ?? false,
            images: N.imageList(loc.media || [], 'LOCATION'),
            energy_mix: N.energyMix(N.parseJsonColumn(loc.energyMix)),
            last_updated: lastUpdated
        },
        [
            'country_code',
            'party_id',
            'id',
            'publish',
            'address',
            'city',
            'country',
            'coordinates',
            'evses',
            'time_zone',
            'last_updated'
        ]
    );
};

/**
 * Tariff -> OCPI Tariff (11.3.1).
 *
 * A tariff synced as a full OCPI object keeps that object verbatim; the id,
 * currency, country_code/party_id and last_updated are re-asserted from our own
 * bookkeeping so they can't drift from the Location feed that references them.
 */
const serializeTariff = (tariff, { countryCode = 'GB', partyId = 'CEV' } = {}) => {
    const raw = N.parseJsonColumn(tariff.ocpiTariffData);
    const id = N.idStr(tariff.tariffUid, 36) || `tariff_${tariff.id}`;
    const lastUpdated =
        N.latestTimestamp(tariff.updatedAt, tariff.createdAt, raw?.last_updated) || N.nowTimestamp();
    const currency = (N.str(tariff.currency, 3) || N.str(raw?.currency, 3) || 'GBP').toUpperCase();

    if (raw && typeof raw === 'object' && Array.isArray(raw.elements) && raw.elements.length > 0) {
        return N.compact(
            {
                ...raw,
                country_code: N.countryCode(raw.country_code, countryCode),
                party_id: N.partyId(raw.party_id, partyId),
                id,
                currency,
                last_updated: lastUpdated
            },
            ['country_code', 'party_id', 'id', 'currency', 'elements', 'last_updated']
        );
    }

    const price = Number.parseFloat(tariff.pricePerKwh);

    return N.compact(
        {
            country_code: countryCode,
            party_id: partyId,
            id,
            currency,
            type: 'REGULAR',
            tariff_alt_text: N.displayTextList(tariff.name ? [{ language: 'en', text: tariff.name }] : []),
            elements: [
                {
                    price_components: [
                        {
                            type: 'ENERGY',
                            price: Number.isFinite(price) ? price : 0,
                            step_size: 1
                        }
                    ]
                }
            ],
            last_updated: lastUpdated
        },
        ['country_code', 'party_id', 'id', 'currency', 'elements', 'last_updated']
    );
};

/**
 * Builds the (connector) => public tariff id resolver used above, from the
 * tariff rows already loaded for this response. Keeps connector.tariff_ids in
 * step with the ids the tariff feed actually publishes.
 */
const buildTariffIdResolver = (tariffs = []) => {
    const byInternalId = new Map();
    for (const t of tariffs) {
        byInternalId.set(t.id, N.idStr(t.tariffUid, 36) || `tariff_${t.id}`);
    }

    return (conn) => {
        if (conn.tariff) {
            return N.idStr(conn.tariff.tariffUid, 36) || `tariff_${conn.tariff.id}`;
        }
        if (conn.tariffId !== null && conn.tariffId !== undefined) {
            return byInternalId.get(conn.tariffId) || null;
        }
        return null;
    };
};

module.exports = {
    serializeConnector,
    serializeEvse,
    serializeLocation,
    serializeTariff,
    buildTariffIdResolver
};
