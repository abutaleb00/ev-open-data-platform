'use client';

import { useEffect, useState } from 'react';
import api from '@/lib/axios';
import { humanise } from '@/components/ui';

/**
 * The OCPI vocabularies, fetched once from the backend and shared.
 *
 * The lists live on the server (src/ocpi/enums.js) and are served by
 * GET /open-data/vocabularies. Keeping them there rather than duplicating them
 * here is the whole point: the portal physically cannot offer a value the feed
 * would reject, and a spec update lands in one file.
 */

let cache = null;
let inFlight = null;

export async function loadVocabularies() {
    if (cache) return cache;
    if (inFlight) return inFlight;

    inFlight = api
        .get('/open-data/vocabularies')
        .then((res) => {
            cache = res.data?.data || {};
            return cache;
        })
        .finally(() => {
            inFlight = null;
        });

    return inFlight;
}

export function useVocabularies() {
    // Seeded lazily from the module cache, so a second consumer mounting after
    // the first fetch renders with the data immediately rather than flashing
    // empty and then setting state from inside an effect.
    const [vocab, setVocab] = useState(() => cache || {});
    const [loading, setLoading] = useState(() => !cache);

    useEffect(() => {
        if (cache) return undefined;

        let active = true;
        loadVocabularies()
            .then((data) => { if (active) setVocab(data); })
            .catch(() => { if (active) setVocab({}); })
            .finally(() => { if (active) setLoading(false); });

        return () => { active = false; };
    }, []);

    return { vocab, loading };
}

/* ==========================================================================
   Plain-English labels

   OCPI constants are machine identifiers. Showing "IEC_62196_T2" to a site
   owner and expecting them to pick correctly is the reason so many of these
   fields were filled in wrong. The stored value never changes - only what is
   printed on the control.
   ========================================================================== */

const LABELS = {
    // EVSE status
    AVAILABLE: 'Available',
    BLOCKED: 'Blocked',
    CHARGING: 'In use (charging)',
    INOPERATIVE: 'Offline / inoperative',
    OUTOFORDER: 'Out of order (faulty)',
    PLANNED: 'Planned (not built yet)',
    REMOVED: 'Removed',
    RESERVED: 'Reserved',
    UNKNOWN: 'Unknown',

    // Capabilities
    CHARGING_PROFILE_CAPABLE: 'Accepts charging profiles',
    CHARGING_PREFERENCES_CAPABLE: 'Accepts charging preferences',
    CHIP_CARD_SUPPORT: 'Chip & PIN card',
    CONTACTLESS_CARD_SUPPORT: 'Contactless card',
    CREDIT_CARD_PAYABLE: 'Credit card',
    DEBIT_CARD_PAYABLE: 'Debit card',
    PED_TERMINAL: 'Card terminal on unit',
    REMOTE_START_STOP_CAPABLE: 'Start/stop from an app',
    RESERVABLE: 'Can be reserved',
    RFID_READER: 'RFID card reader',
    START_SESSION_CONNECTOR_REQUIRED: 'Connector must be chosen to start',
    TOKEN_GROUP_CAPABLE: 'Supports token groups',
    UNLOCK_CAPABLE: 'Connector can be unlocked remotely',

    // Parking type
    ALONG_MOTORWAY: 'Motorway services',
    PARKING_GARAGE: 'Multi-storey car park',
    PARKING_LOT: 'Surface car park',
    ON_DRIVEWAY: 'On a driveway',
    ON_STREET: 'On-street',
    UNDERGROUND_GARAGE: 'Underground car park',

    // Facilities
    HOTEL: 'Hotel',
    RESTAURANT: 'Restaurant',
    CAFE: 'Café',
    MALL: 'Shopping centre',
    SUPERMARKET: 'Supermarket',
    SPORT: 'Sports facility',
    RECREATION_AREA: 'Recreation area',
    NATURE: 'Park or nature reserve',
    MUSEUM: 'Museum',
    BIKE_SHARING: 'Bike hire',
    BUS_STOP: 'Bus stop',
    TAXI_STAND: 'Taxi rank',
    TRAM_STOP: 'Tram stop',
    METRO_STATION: 'Underground station',
    TRAIN_STATION: 'Train station',
    AIRPORT: 'Airport',
    CARPOOL_PARKING: 'Car-share parking',
    FUEL_STATION: 'Petrol station',
    WIFI: 'Wi-Fi',

    // Connector standards
    CHADEMO: 'CHAdeMO',
    CHAOJI: 'ChaoJi',
    GBT_AC: 'GB/T AC',
    GBT_DC: 'GB/T DC',
    IEC_62196_T1: 'Type 1 (J1772)',
    IEC_62196_T1_COMBO: 'CCS Type 1',
    IEC_62196_T2: 'Type 2 (Mennekes)',
    IEC_62196_T2_COMBO: 'CCS Type 2',
    IEC_62196_T3A: 'Type 3A',
    IEC_62196_T3C: 'Type 3C (Scame)',
    IEC_60309_2_single_16: 'Commando 16 A single-phase',
    IEC_60309_2_three_16: 'Commando 16 A three-phase',
    IEC_60309_2_three_32: 'Commando 32 A three-phase',
    IEC_60309_2_three_64: 'Commando 64 A three-phase',
    DOMESTIC_G: 'UK 3-pin (BS 1363)',
    DOMESTIC_F: 'Schuko (CEE 7/4)',
    DOMESTIC_B: 'US 3-pin (NEMA 5-15)',
    PANTOGRAPH_BOTTOM_UP: 'Pantograph (bottom-up)',
    PANTOGRAPH_TOP_DOWN: 'Pantograph (top-down)',
    TESLA_R: 'Tesla (Roadster)',
    TESLA_S: 'Tesla (Model S)',

    // Connector format / power
    SOCKET: 'Socket (bring your own cable)',
    CABLE: 'Tethered cable',
    AC_1_PHASE: 'AC single-phase',
    AC_2_PHASE: 'AC two-phase',
    AC_2_PHASE_SPLIT: 'AC split-phase',
    AC_3_PHASE: 'AC three-phase',
    DC: 'DC rapid',

    // Parking restrictions
    EV_ONLY: 'Electric vehicles only',
    PLUGGED: 'Must be plugged in',
    DISABLED: 'Blue badge holders',
    CUSTOMERS: 'Customers only',
    MOTORCYCLES: 'Motorcycles only',

    // Image categories
    CHARGER: 'The charge point itself',
    ENTRANCE: 'Entrance to the site',
    LOCATION: 'The site',
    NETWORK: 'Network logo',
    OPERATOR: 'Operator logo',
    OWNER: 'Owner logo',
    OTHER: 'Other',

    // Energy
    GENERAL_FOSSIL: 'Fossil fuels (mixed)',
    GENERAL_GREEN: 'Renewable (mixed)',
    NUCLEAR: 'Nuclear',
    COAL: 'Coal',
    GAS: 'Gas',
    SOLAR: 'Solar',
    WIND: 'Wind',
    WATER: 'Hydro',
    NUCLEAR_WASTE: 'Nuclear waste',
    CARBON_DIOXIDE: 'Carbon dioxide'
};

/** Human label for an OCPI constant, falling back to sentence case. */
export function ocpiLabel(value) {
    if (value === null || value === undefined) return '';
    return LABELS[String(value)] || humanise(value);
}

/** Options array for a <SelectField>, preserving the spec's own ordering. */
export function ocpiOptions(values = []) {
    return values.map((value) => ({ value, label: ocpiLabel(value) }));
}

/* ==========================================================================
   Shared formatting
   ========================================================================== */

export const WEEKDAYS = [
    { value: 1, label: 'Monday', short: 'Mon' },
    { value: 2, label: 'Tuesday', short: 'Tue' },
    { value: 3, label: 'Wednesday', short: 'Wed' },
    { value: 4, label: 'Thursday', short: 'Thu' },
    { value: 5, label: 'Friday', short: 'Fri' },
    { value: 6, label: 'Saturday', short: 'Sat' },
    { value: 7, label: 'Sunday', short: 'Sun' }
];

/** Watts -> "22 kW" / "150 kW", the unit drivers and operators actually use. */
export function formatPower(watts) {
    if (watts === null || watts === undefined || !Number.isFinite(Number(watts))) return '—';
    const kw = Number(watts) / 1000;
    return `${kw >= 10 ? Math.round(kw) : kw.toFixed(1).replace(/\.0$/, '')} kW`;
}

export function formatDateTime(value) {
    if (!value) return '—';
    const d = new Date(value);
    if (Number.isNaN(d.getTime())) return '—';
    return d.toLocaleString('en-GB', {
        day: '2-digit',
        month: 'short',
        year: 'numeric',
        hour: '2-digit',
        minute: '2-digit'
    });
}

export function formatDate(value) {
    if (!value) return '—';
    const d = new Date(value);
    if (Number.isNaN(d.getTime())) return '—';
    return d.toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' });
}

/** "3 minutes ago" / "in 2 days", for last_updated columns. */
export function formatRelative(value) {
    if (!value) return '—';
    const d = new Date(value);
    if (Number.isNaN(d.getTime())) return '—';

    const seconds = Math.round((d.getTime() - Date.now()) / 1000);
    const units = [
        ['year', 31536000],
        ['month', 2592000],
        ['day', 86400],
        ['hour', 3600],
        ['minute', 60]
    ];

    const formatter = new Intl.RelativeTimeFormat('en-GB', { numeric: 'auto' });
    for (const [unit, secondsPerUnit] of units) {
        if (Math.abs(seconds) >= secondsPerUnit) {
            return formatter.format(Math.round(seconds / secondsPerUnit), unit);
        }
    }
    return 'just now';
}
