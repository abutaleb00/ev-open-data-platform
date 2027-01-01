// Per-location OCPI 2.2.1 / PCPR 2023 compliance audit.
//
// The serializers repair what they can and omit what they can't. That keeps the
// feed valid but hides the underlying data quality problem from the host, so
// this module re-reads the same raw row and reports what is actually wrong, in
// language a site owner can act on. The portal renders it as a checklist and
// the Super Admin dashboard aggregates it.
//
// Levels:
//   error   - the feed is missing something required, or is publishing a value
//             only because we repaired it. Must be fixed at source.
//   warning - legal OCPI, but the Public Charge Point Regulations 2023 expect
//             it (pricing, payment method, opening hours) or it materially
//             degrades the record.

const N = require('./normalize');
const { SETS } = require('./enums');

// Values that show up when a field was filled in with its own label or with
// scaffolding left over from an integration test.
const PLACEHOLDER_TEXT = new Set([
    'NAME',
    'GUID',
    'STRING',
    'TEST',
    'TESTING',
    'TBC',
    'TBD',
    'N/A',
    'NA',
    'NONE',
    'NULL',
    'UNDEFINED',
    'UNKNOWN',
    'COUNTRY',
    'CITY',
    'ADDRESS',
    'POSTCODE',
    'POSTAL_CODE',
    'OPERATOR',
    'TARIFF',
    'LOCATION',
    'EXAMPLE',
    'SAMPLE',
    'DEFAULT',
    'PLACEHOLDER',
    'XXX',
    'ABC'
]);

const isPlaceholder = (value) => {
    const base = N.str(value);
    if (!base) return false;
    return PLACEHOLDER_TEXT.has(base.toUpperCase().replace(/[\s\-]+/g, '_'));
};

// Capabilities that answer "how does a driver pay at this unit?", which the
// PCPR 2023 open data duty treats as reference data.
const PAYMENT_CAPABILITIES = [
    'CONTACTLESS_CARD_SUPPORT',
    'CREDIT_CARD_PAYABLE',
    'DEBIT_CARD_PAYABLE',
    'CHIP_CARD_SUPPORT',
    'PED_TERMINAL',
    'RFID_READER'
];

class IssueCollector {
    constructor() {
        this.issues = [];
    }

    add(level, path, field, message, fix) {
        this.issues.push({ level, path, field, message, fix });
    }

    error(path, field, message, fix) {
        this.add('error', path, field, message, fix);
    }

    warn(path, field, message, fix) {
        this.add('warning', path, field, message, fix);
    }
}

const auditConnector = (conn, path, collector, { tariffIdResolver }) => {
    const powerType = N.enumValue(conn.powerType, 'POWER_TYPES', null);
    if (!powerType) {
        collector.error(path, 'power_type', `"${conn.powerType}" is not an OCPI power type.`, 'Pick AC_1_PHASE, AC_3_PHASE or DC.');
    }

    if (!N.enumValue(conn.standard, 'CONNECTOR_STANDARDS', null)) {
        collector.error(path, 'standard', `"${conn.standard}" is not an OCPI connector standard.`, 'Pick the socket type, e.g. IEC_62196_T2 for Type 2.');
    }

    if (!N.enumValue(conn.format, 'CONNECTOR_FORMATS', null)) {
        collector.error(path, 'format', `"${conn.format}" is not an OCPI connector format.`, 'Pick SOCKET (untethered) or CABLE (tethered).');
    }

    const resolvedPowerType = powerType || 'AC_3_PHASE';
    const rawVoltage = N.int(conn.voltage);
    const correctedVoltage = N.maxVoltage(conn.voltage, resolvedPowerType);
    if (rawVoltage !== null && rawVoltage !== correctedVoltage) {
        collector.error(
            path,
            'max_voltage',
            `max_voltage is ${rawVoltage} V but OCPI wants line-to-neutral for ${resolvedPowerType}.`,
            `Record ${correctedVoltage} V. A UK 3-phase supply is 400 V line-to-line and ${correctedVoltage} V line-to-neutral.`
        );
    }

    const amperage = N.maxAmperage(conn.amperage);
    const declaredKw = Number.parseFloat(conn.maxPowerKw);
    const published = N.maxElectricPower(conn.maxPowerKw, {
        voltage: correctedVoltage,
        amperage,
        powerType: resolvedPowerType
    });
    const naiveWatts = Number.isFinite(declaredKw) ? Math.round(declaredKw * 1000) : null;

    if (naiveWatts !== null && published !== null && naiveWatts !== published) {
        collector.error(
            path,
            'max_electric_power',
            `Stored power of ${declaredKw} kW publishes as ${naiveWatts.toLocaleString()} W, which the connector's ${correctedVoltage} V / ${amperage} A rating cannot deliver.`,
            `max_electric_power is in watts. Record ${(published / 1000).toFixed(1)} kW (${published.toLocaleString()} W).`
        );
    }

    if (conn.termsAndConditions && !N.url(conn.termsAndConditions)) {
        collector.error(
            path,
            'terms_and_conditions',
            'terms_and_conditions must be a URL, not free text.',
            'Enter the full https:// link to your terms page, or clear the field.'
        );
    }

    const storedTariffIds = N.parseJsonColumn(conn.tariffIdsJson);
    const hasStored = Array.isArray(storedTariffIds) && storedTariffIds.length > 0;
    const hasLinked = Boolean(tariffIdResolver && tariffIdResolver(conn));

    if (!hasStored && !hasLinked) {
        collector.warn(
            path,
            'tariff_ids',
            'No tariff is attached, so this connector publishes no price.',
            'Attach a tariff. The Public Charge Point Regulations 2023 treat pricing as reference data you have to publish.'
        );
    }
};

const auditEvse = (cp, index, collector, context) => {
    const path = `evses[${index}]`;
    const label = N.str(cp.hardwareId) || N.str(cp.evseUid) || `#${cp.id}`;

    if (!N.timestamp(cp.updatedAt)) {
        collector.error(path, 'last_updated', `EVSE ${label} has no last_updated timestamp.`, 'Required on every EVSE. Re-save the charge point to stamp it.');
    }

    const rawStatus = N.str(cp.status);
    const coercedStatus = N.enumValue(cp.status, 'EVSE_STATUS', null);
    if (!coercedStatus) {
        collector.error(path, 'status', `"${rawStatus}" is not an OCPI status, so EVSE ${label} publishes as UNKNOWN.`, 'Use AVAILABLE, CHARGING, INOPERATIVE, OUTOFORDER, BLOCKED, RESERVED, PLANNED, REMOVED or UNKNOWN.');
    } else if (rawStatus && rawStatus.toUpperCase() !== coercedStatus) {
        collector.warn(path, 'status', `Status "${rawStatus}" was translated to "${coercedStatus}" for the feed.`, `Store "${coercedStatus}" directly so the portal and the feed agree.`);
    }

    const rawEvseId = N.str(cp.hardwareId);
    const publishedEvseId = N.evseId(cp.hardwareId || cp.evseUid, context);
    if (!publishedEvseId) {
        collector.error(path, 'evse_id', `EVSE ${label} has no usable evse_id.`, 'Give it an eMI3 ID, e.g. GB*ABC*E12345.');
    } else if (rawEvseId && rawEvseId !== publishedEvseId) {
        collector.error(
            path,
            'evse_id',
            `evse_id "${rawEvseId}" is not eMI3 format (spaces and underscores are not allowed).`,
            `Rename it to "${publishedEvseId}" or another ID of the form GB*ABC*E12345.`
        );
    }

    const capabilities = N.enumList(cp.capabilities, 'CAPABILITIES');
    const badCapabilities = N.enumListRejects(cp.capabilities, 'CAPABILITIES');
    if (badCapabilities.length > 0) {
        collector.error(path, 'capabilities', `Not OCPI capabilities: ${badCapabilities.join(', ')}.`, 'Pick from the capability list, e.g. CONTACTLESS_CARD_SUPPORT.');
    }
    if (capabilities.length === 0) {
        collector.warn(path, 'capabilities', `EVSE ${label} declares no capabilities.`, 'List at least how a driver starts a session and how they pay.');
    } else if (!capabilities.some((c) => PAYMENT_CAPABILITIES.includes(c))) {
        collector.warn(
            path,
            'capabilities',
            `EVSE ${label} does not say how a driver pays.`,
            'Add the payment capabilities it supports (e.g. CONTACTLESS_CARD_SUPPORT). Payment method is reference data under the PCPR 2023.'
        );
    }

    const badRestrictions = N.enumListRejects(cp.parkingRestrictions, 'PARKING_RESTRICTIONS');
    if (badRestrictions.length > 0) {
        collector.error(path, 'parking_restrictions', `Not OCPI parking restrictions: ${badRestrictions.join(', ')}.`, 'Pick from EV_ONLY, PLUGGED, DISABLED, CUSTOMERS, MOTORCYCLES.');
    }

    if (cp.floorLevel && N.str(cp.floorLevel).length > 4) {
        collector.warn(path, 'floor_level', 'floor_level is limited to 4 characters and will be truncated.', 'Use a short code such as "-1", "G" or "L2".');
    }

    const connectors = cp.connectors || [];
    if (connectors.length === 0) {
        collector.error(path, 'connectors', `EVSE ${label} has no connectors.`, 'Every EVSE must publish at least one connector.');
    }

    connectors.forEach((conn, connIndex) => {
        auditConnector(conn, `${path}.connectors[${connIndex}]`, collector, context);
    });
};

/**
 * Audits one Location (with chargePoints -> connectors, media and company
 * loaded) and returns a structured report.
 *
 * @returns {{ score: number, status: 'ready'|'attention'|'blocked',
 *             errorCount: number, warningCount: number, issues: Array }}
 */
const auditLocation = (loc, { tariffIdResolver = null } = {}) => {
    const collector = new IssueCollector();

    const rawPartyId = N.str(loc.partyId);
    const partyId = N.partyId(loc.partyId, 'CEV');
    if (!rawPartyId || rawPartyId.toUpperCase() !== partyId) {
        collector.error(
            'location',
            'party_id',
            `party_id "${rawPartyId || '(empty)'}" is not a 3-character party ID.`,
            `OCPI party IDs are exactly 3 characters. This publishes as "${partyId}".`
        );
    }

    const rawCountry = N.str(loc.countryISO);
    const country = N.countryAlpha3(loc.countryISO, 'GBR');
    if (!rawCountry || rawCountry.toUpperCase() !== country) {
        collector.error(
            'location',
            'country',
            `country "${rawCountry || '(empty)'}" is not a 3-letter ISO country code.`,
            `Use the alpha-3 code - "${country}" for the United Kingdom.`
        );
    }

    const rawCountryCode = N.str(loc.countryCode);
    const countryCode = N.countryCode(loc.countryCode, 'GB');
    if (!rawCountryCode || rawCountryCode.toUpperCase() !== countryCode) {
        collector.error('location', 'country_code', `country_code "${rawCountryCode || '(empty)'}" is not a 2-letter ISO code.`, `Use the alpha-2 code - "${countryCode}" for the United Kingdom.`);
    }

    const coordinates = N.geoLocation(loc.latitude, loc.longitude);
    if (!coordinates) {
        collector.error('location', 'coordinates', 'The site has no valid coordinates.', 'Set a latitude between -90 and 90 and a longitude between -180 and 180.');
    } else {
        const rawLat = N.str(loc.latitude);
        if (rawLat && !rawLat.includes('.')) {
            collector.error(
                'location',
                'coordinates',
                `Latitude is stored as "${rawLat}", which is whole-degree precision - about 111 km.`,
                `OCPI requires 5 to 7 decimal places. Drop a pin on the map to capture ${coordinates.latitude}.`
            );
        }
    }

    if (!N.str(loc.name)) {
        collector.warn('location', 'name', 'The site has no name.', 'Give it the name a driver would recognise on arrival.');
    } else if (isPlaceholder(loc.name)) {
        collector.error('location', 'name', `The site name is "${N.str(loc.name)}", which looks like a placeholder.`, 'Replace it with the real site name.');
    }

    if (!N.str(loc.address)) collector.error('location', 'address', 'The site has no address.', 'Required by OCPI.');
    if (!N.str(loc.city) || isPlaceholder(loc.city)) collector.error('location', 'city', 'The site has no real town or city.', 'Required by OCPI.');
    if (!N.str(loc.postcode)) collector.warn('location', 'postal_code', 'The site has no postcode.', 'Drivers and journey planners search by postcode.');

    const rawParkingType = N.str(loc.parkingType);
    const parkingType = N.enumValue(loc.parkingType, 'PARKING_TYPES', null);
    if (rawParkingType && !parkingType) {
        collector.error(
            'location',
            'parking_type',
            `"${rawParkingType}" is not an OCPI parking type, so the field is omitted from the feed.`,
            'Pick ON_STREET, PARKING_LOT, PARKING_GARAGE, UNDERGROUND_GARAGE, ON_DRIVEWAY or ALONG_MOTORWAY - or leave it blank.'
        );
    }

    const badFacilities = N.enumListRejects(loc.amenities, 'FACILITIES');
    if (badFacilities.length > 0) {
        collector.error('location', 'facilities', `Not OCPI facilities: ${badFacilities.join(', ')}.`, 'Pick from the facility list, e.g. CAFE, SUPERMARKET, TRAIN_STATION - or leave it blank.');
    }

    const storedRelated = N.parseJsonColumn(loc.relatedLocations);
    const relatedCount = Array.isArray(storedRelated) ? storedRelated.length : 0;
    const validRelated = N.additionalGeoLocations(storedRelated).length;
    if (relatedCount > 0 && validRelated < relatedCount) {
        collector.error(
            'location',
            'related_locations',
            `${relatedCount - validRelated} of ${relatedCount} related locations are not real coordinate pairs and were dropped.`,
            'Each entry needs its own latitude and longitude, or remove them all.'
        );
    }

    const openingTimes = N.openingTimes(N.parseJsonColumn(loc.openingTimesData));
    if (!openingTimes) {
        collector.warn(
            'location',
            'opening_times',
            'The site never says when it is open.',
            'Mark it as open 24/7, or add the weekly opening hours. Without this, consumers have to assume 24/7.'
        );
    }

    const images = N.imageList(loc.media || [], 'LOCATION');
    if (images.length === 0) {
        collector.warn('location', 'images', 'The site has no photos.', 'Add at least one photo of the entrance or the bays so drivers can find it.');
    }

    const badImages = (loc.media || []).length - images.length;
    if (badImages > 0) {
        collector.error('location', 'images', `${badImages} image(s) have no usable URL and were dropped.`, 'Re-upload them.');
    }

    if (!N.str(loc.company?.name) || isPlaceholder(loc.company?.name)) {
        collector.error('location', 'operator', 'The operator has no real name.', "Set the operating company's registered name in Company Settings.");
    }

    const chargePoints = loc.chargePoints || [];
    if (chargePoints.length === 0) {
        collector.error('location', 'evses', 'The site has no charge points.', 'A location with no EVSEs publishes nothing useful.');
    }

    const context = { countryCode, partyId, tariffIdResolver };
    chargePoints.forEach((cp, index) => auditEvse(cp, index, collector, context));

    const errorCount = collector.issues.filter((i) => i.level === 'error').length;
    const warningCount = collector.issues.length - errorCount;

    // Weighted so a single warning can't drag a clean site below "ready", but a
    // handful of errors clearly can.
    const penalty = Math.min(100, errorCount * 12 + warningCount * 4);
    const score = Math.max(0, 100 - penalty);

    return {
        score,
        status: errorCount > 0 ? 'blocked' : warningCount > 0 ? 'attention' : 'ready',
        errorCount,
        warningCount,
        issues: collector.issues
    };
};

/** Rolls several location audits into one headline figure. */
const summarise = (reports) => {
    const total = reports.length;
    if (total === 0) {
        return { total: 0, ready: 0, attention: 0, blocked: 0, averageScore: 100, errorCount: 0, warningCount: 0 };
    }

    const counts = { ready: 0, attention: 0, blocked: 0 };
    let scoreSum = 0;
    let errorCount = 0;
    let warningCount = 0;

    for (const r of reports) {
        counts[r.status] += 1;
        scoreSum += r.score;
        errorCount += r.errorCount;
        warningCount += r.warningCount;
    }

    return {
        total,
        ...counts,
        averageScore: Math.round(scoreSum / total),
        errorCount,
        warningCount
    };
};

module.exports = { auditLocation, summarise, PAYMENT_CAPABILITIES, isPlaceholder, SETS };
