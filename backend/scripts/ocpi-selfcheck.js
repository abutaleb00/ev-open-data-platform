#!/usr/bin/env node
//
// Offline check of the OCPI 2.2.1 layer. No database, no server - it feeds a
// synthetic Location carrying every defect the client's review called out
// through src/ocpi/serialize.js and asserts the published result.
//
//   node scripts/ocpi-selfcheck.js
//
// Exits non-zero on the first failure, so it can gate a deploy.

const { serializeLocation, serializeTariff, auditLocation, buildTariffIdResolver } = require('../src/ocpi');

let passed = 0;
const failures = [];

const check = (label, actual, expected) => {
    const a = JSON.stringify(actual);
    const e = JSON.stringify(expected);
    if (a === e) {
        passed += 1;
        console.log(`  ok   ${label}`);
    } else {
        failures.push(`${label}\n       expected: ${e}\n       actual:   ${a}`);
        console.log(`  FAIL ${label}\n       expected: ${e}\n       actual:   ${a}`);
    }
};

const checkTruthy = (label, actual) => check(label, Boolean(actual), true);

// ---------------------------------------------------------------------------
// The row as it exists today, with every flagged defect present.
// ---------------------------------------------------------------------------
const OCT_7 = new Date('2026-10-07T09:00:00.000Z');
const NOV_3 = new Date('2026-11-03T14:22:31.487Z');

const badLocation = {
    id: 41,
    locationUid: '  89dbcfe0-88d1-4841-8cab-b8e43aad3a69  ',
    name: 'Name',
    address: '  1 Adam Street  ',
    city: 'London',
    postcode: 'WC2N 6AA',
    state: null,
    latitude: 53,
    longitude: -1,
    countryCode: 'GB',
    partyId: 'CEVuuu',
    countryISO: 'Country',
    parkingType: 'UNKNOWN',
    amenities: 'rrrr, CAFE',
    timeZone: 'Europe/London',
    publish: true,
    chargingWhenClosed: false,
    operatorData: JSON.stringify({ name: 'Tariff' }),
    suboperatorData: null,
    ownerData: null,
    openingTimesData: JSON.stringify({ twentyfourseven: false, regular_hours: [] }),
    directions: null,
    relatedLocations: JSON.stringify([12, 12]),
    publishAllowedTo: null,
    energyMix: null,
    updatedAt: OCT_7,
    company: { name: 'Adam Street Ltd' },
    media: [{ url: 'https://cdn.example.com/site/entrance.JPG', type: 'image/jpeg', category: 'OTHER' }],
    chargePoints: [
        {
            id: 77,
            hardwareId: ' APIE ChargePointId_0 ',
            evseUid: 'cd091bd0-ba47-463c-bc53-8e57000167e2',
            status: 'OFFLINE',
            capabilities: 'PointCapability',
            floorLevel: null,
            physicalReference: null,
            statusSchedule: null,
            parkingRestrictions: null,
            directions: null,
            evseImages: null,
            evseLatitude: null,
            evseLongitude: null,
            isApproved: true,
            updatedAt: NOV_3,
            media: [],
            connectors: [
                {
                    id: 201,
                    connectorUid: 'GBEV0667A',
                    standard: 'IEC_62196_T2',
                    format: 'Socket',
                    powerType: 'AC_3_PHASE',
                    voltage: 440,
                    amperage: 32,
                    maxPowerKw: 5000,
                    termsAndConditions: '',
                    tariffIdsJson: '[]',
                    tariffId: 9
                }
            ]
        },
        {
            id: 78,
            hardwareId: 'GB*ABC*E12345',
            evseUid: null,
            status: 'FAULT',
            capabilities: 'CONTACTLESS_CARD_SUPPORT,REMOTE_START_STOP_CAPABLE',
            floorLevel: '-1',
            physicalReference: 'Bay 4',
            statusSchedule: null,
            parkingRestrictions: 'DISABLED',
            directions: null,
            evseImages: null,
            evseLatitude: null,
            evseLongitude: null,
            isApproved: true,
            updatedAt: OCT_7,
            media: [],
            connectors: [
                {
                    id: 202,
                    connectorUid: 'GBEV0667B',
                    standard: 'CCS',
                    format: 'CABLE',
                    powerType: 'DC',
                    voltage: 920,
                    amperage: 200,
                    maxPowerKw: 150,
                    termsAndConditions: 'See our website',
                    tariffIdsJson: null,
                    tariffId: 9
                }
            ]
        }
    ]
};

const tariffRows = [
    {
        id: 9,
        tariffUid: '8EDFC2CF-0000-4E4E-9E3F-2247C1FE0001',
        name: 'Standard AC',
        pricePerKwh: 0.49,
        currency: 'gbp',
        ocpiTariffData: null,
        createdAt: OCT_7,
        updatedAt: NOV_3
    }
];

const resolver = buildTariffIdResolver(tariffRows);
const out = serializeLocation(badLocation, { onlyApprovedEvses: true, tariffIdResolver: resolver });

console.log('\nLocation level');
check('party_id is exactly 3 characters', out.party_id, 'CEV');
check('country is ISO alpha-3', out.country, 'GBR');
check('country_code is ISO alpha-2', out.country_code, 'GB');
check('latitude carries 5-7 decimals', out.coordinates.latitude, '53.000000');
check('longitude carries 5-7 decimals', out.coordinates.longitude, '-1.000000');
check('id is trimmed', out.id, '89dbcfe0-88d1-4841-8cab-b8e43aad3a69');
check('address is trimmed', out.address, '1 Adam Street');
check('invalid parking_type is omitted', 'parking_type' in out, false);
check('invalid facilities are dropped, valid kept', out.facilities, ['CAFE']);
check('operator.name comes from the company', out.operator.name, 'Adam Street Ltd');
check('non-coordinate related_locations are dropped', 'related_locations' in out, false);
check('contradictory opening_times is omitted', 'opening_times' in out, false);
check('image type is a format, not a MIME type', out.images[0].type, 'jpeg');
check('image category is a valid enum', out.images[0].category, 'OTHER');
check('state is omitted when null', 'state' in out, false);
check(
    'location last_updated rolls up from its newest EVSE',
    out.last_updated,
    '2026-11-03T14:22:31Z'
);
check('last_updated has no milliseconds', /\.\d+Z$/.test(out.last_updated), false);

console.log('\nEVSE level');
const [evseA, evseB] = out.evses;
check('every EVSE carries last_updated', out.evses.every((e) => Boolean(e.last_updated)), true);
check('OFFLINE maps to INOPERATIVE', evseA.status, 'INOPERATIVE');
check('FAULT maps to OUTOFORDER', evseB.status, 'OUTOFORDER');
check('evse_id is rebuilt in eMI3 form', evseA.evse_id, 'GB*CEV*EAPIECHARGEPOINTID0');
check('evse_id has no spaces or underscores', /^[A-Z]{2}\*[A-Z0-9]{3}\*E[A-Z0-9*]+$/.test(evseA.evse_id), true);
check('a well-formed evse_id is left alone', evseB.evse_id, 'GB*ABC*E12345');
check('invalid capabilities are dropped', 'capabilities' in evseA, false);
check('valid capabilities survive', evseB.capabilities, ['CONTACTLESS_CARD_SUPPORT', 'REMOTE_START_STOP_CAPABLE']);
check('EVSE inherits the site pin', evseA.coordinates, { latitude: '53.000000', longitude: '-1.000000' });
check('physical_reference is trimmed', evseB.physical_reference, 'Bay 4');
check('parking_restrictions are validated', evseB.parking_restrictions, ['DISABLED']);

console.log('\nConnector level');
const connA = evseA.connectors[0];
const connB = evseB.connectors[0];
check('3-phase max_voltage becomes line-to-neutral', connA.max_voltage, 230);
check('DC max_voltage is left alone', connB.max_voltage, 920);
check('5 MW is corrected to the real rating in watts', connA.max_electric_power, 22080);
check('a plausible DC rating is kept', connB.max_electric_power, 150000);
check('format casing is normalised', connA.format, 'SOCKET');
check('"CCS" maps to the OCPI standard', connB.standard, 'IEC_62196_T2_COMBO');
check('empty terms_and_conditions is omitted', 'terms_and_conditions' in connA, false);
check('non-URL terms_and_conditions is omitted', 'terms_and_conditions' in connB, false);
check('tariff_ids resolve to the published tariff id', connA.tariff_ids, ['8EDFC2CF-0000-4E4E-9E3F-2247C1FE0001']);
check('every connector carries last_updated', evseA.connectors.every((c) => Boolean(c.last_updated)), true);

console.log('\nTariff feed');
const tariff = serializeTariff(tariffRows[0], { countryCode: 'GB', partyId: 'CEV' });
check('tariff id matches the id connectors reference', tariff.id, connA.tariff_ids[0]);
check('currency is upper-case ISO 4217', tariff.currency, 'GBP');
check('tariff carries country_code', tariff.country_code, 'GB');
check('tariff carries party_id', tariff.party_id, 'CEV');
check('tariff has a priced ENERGY component', tariff.elements[0].price_components[0].price, 0.49);

console.log('\nNo blank or null optional fields survive');
const walk = (node, path = 'root') => {
    if (Array.isArray(node)) {
        node.forEach((v, i) => walk(v, `${path}[${i}]`));
        return;
    }
    if (node && typeof node === 'object') {
        for (const [k, v] of Object.entries(node)) {
            if (v === null || v === undefined) failures.push(`${path}.${k} is ${v}`);
            if (typeof v === 'string' && v.trim() === '') failures.push(`${path}.${k} is blank`);
            if (Array.isArray(v) && v.length === 0) failures.push(`${path}.${k} is an empty array`);
            walk(v, `${path}.${k}`);
        }
    }
};
const beforeWalk = failures.length;
walk(out);
check('no null, blank or empty-array values anywhere in the record', failures.length, beforeWalk);

console.log('\nCompliance report');
const report = auditLocation(badLocation, { tariffIdResolver: resolver });
checkTruthy('the audit flags the defects rather than hiding them', report.errorCount > 0);
check('a record this broken is not marked ready', report.status, 'blocked');
checkTruthy('party_id is reported', report.issues.some((i) => i.field === 'party_id'));
checkTruthy('country is reported', report.issues.some((i) => i.field === 'country'));
checkTruthy('evse_id is reported', report.issues.some((i) => i.field === 'evse_id'));
checkTruthy('max_electric_power is reported', report.issues.some((i) => i.field === 'max_electric_power'));
checkTruthy('max_voltage is reported', report.issues.some((i) => i.field === 'max_voltage'));
checkTruthy('opening_times is reported', report.issues.some((i) => i.field === 'opening_times'));
checkTruthy('the placeholder site name is reported', report.issues.some((i) => i.field === 'name'));
checkTruthy('bad facilities are reported', report.issues.some((i) => i.field === 'facilities'));
checkTruthy('bad parking_type is reported', report.issues.some((i) => i.field === 'parking_type'));
checkTruthy('bad related_locations are reported', report.issues.some((i) => i.field === 'related_locations'));

// ---------------------------------------------------------------------------
// A clean record must come through untouched and audit clean.
// ---------------------------------------------------------------------------
console.log('\nA well-formed record stays well-formed');
const goodLocation = {
    ...badLocation,
    name: 'Adam Street Car Park',
    partyId: 'ADA',
    countryISO: 'GBR',
    latitude: 51.509865,
    longitude: -0.118092,
    parkingType: 'UNDERGROUND_GARAGE',
    amenities: 'CAFE,SUPERMARKET',
    relatedLocations: JSON.stringify([{ latitude: '51.510000', longitude: '-0.118500', name: { language: 'en', text: 'Overflow bays' } }]),
    openingTimesData: JSON.stringify({ twentyfourseven: true }),
    chargePoints: [badLocation.chargePoints[1]]
};

const goodOut = serializeLocation(goodLocation, { onlyApprovedEvses: true, tariffIdResolver: resolver });
check('party_id passes through', goodOut.party_id, 'ADA');
check('coordinates keep their precision', goodOut.coordinates, { latitude: '51.509865', longitude: '-0.118092' });
check('parking_type passes through', goodOut.parking_type, 'UNDERGROUND_GARAGE');
check('facilities pass through', goodOut.facilities, ['CAFE', 'SUPERMARKET']);
check('24/7 opening times are published', goodOut.opening_times, { twentyfourseven: true });
check('valid related_locations survive', goodOut.related_locations.length, 1);

console.log(`\n${passed} passed, ${failures.length} failed\n`);

if (failures.length > 0) {
    console.error('Failures:\n' + failures.map((f) => `  - ${f}`).join('\n'));
    process.exit(1);
}
