// Value-level coercion and validation for OCPI 2.2.1.
//
// Everything here is total: give it whatever junk is in the database and it
// returns either a spec-legal value or null. Never throws, never partially
// emits. The serializers in ./serialize.js compose these; the compliance
// checker in ./compliance.js uses the same functions to report what was
// coerced or dropped, so the portal can tell a host exactly what to fix.

const { SETS, ALIASES } = require('./enums');

// ---------------------------------------------------------------------------
// Primitives
// ---------------------------------------------------------------------------

/**
 * Trim, collapse runs of whitespace, and truncate to an OCPI string length.
 * Returns null for anything that reduces to empty - callers then omit the key
 * rather than emitting "" (the client specifically asked for no blank fields).
 */
const str = (value, maxLength = null) => {
    if (value === null || value === undefined) return null;
    let out = String(value).replace(/\s+/g, ' ').trim();
    if (out === '') return null;
    if (maxLength && out.length > maxLength) out = out.slice(0, maxLength).trim();
    return out;
};

/** Like str(), but for identifier-ish fields: also strips leading/trailing separators. */
const idStr = (value, maxLength = null) => {
    const base = str(value, null);
    if (base === null) return null;
    const cleaned = base.replace(/^[\s*_\-|]+/, '').replace(/[\s*_\-|]+$/, '');
    return str(cleaned, maxLength);
};

const bool = (value, fallback = null) => {
    if (value === true || value === false) return value;
    if (value === 'true' || value === 1 || value === '1') return true;
    if (value === 'false' || value === 0 || value === '0') return false;
    return fallback;
};

const int = (value) => {
    if (value === null || value === undefined || value === '') return null;
    const n = typeof value === 'number' ? value : parseFloat(String(value).replace(/[^\d.\-]/g, ''));
    if (!Number.isFinite(n)) return null;
    return Math.round(n);
};

/**
 * OCPI DateTime: RFC 3339 in UTC with no fractional seconds ("2027-01-01T09:30:00Z").
 * JS toISOString() emits milliseconds, which some strict OCPI validators reject.
 */
const timestamp = (value) => {
    if (!value) return null;
    const d = value instanceof Date ? value : new Date(value);
    if (Number.isNaN(d.getTime())) return null;
    return d.toISOString().replace(/\.\d{3}Z$/, 'Z');
};

const nowTimestamp = () => timestamp(new Date());

/**
 * Picks the most recent of a set of dates. Used to roll a child's last_updated
 * up to its parent - a connector changing at 15:04 must not leave its location
 * still advertising a last_updated from three weeks ago.
 */
const latestTimestamp = (...values) => {
    let best = null;
    for (const v of values) {
        if (!v) continue;
        const d = v instanceof Date ? v : new Date(v);
        if (Number.isNaN(d.getTime())) continue;
        if (!best || d > best) best = d;
    }
    return best ? timestamp(best) : null;
};

/** Returns the value only if it parses as an absolute http(s) URL. */
const url = (value) => {
    const candidate = str(value, 255);
    if (!candidate) return null;
    try {
        const parsed = new URL(candidate);
        if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') return null;
        return parsed.toString();
    } catch (_) {
        return null;
    }
};

// ---------------------------------------------------------------------------
// Enums
// ---------------------------------------------------------------------------

const enumKey = (value) => {
    const base = str(value);
    if (!base) return null;
    return base.toUpperCase().replace(/[\s\-]+/g, '_');
};

/**
 * Coerce a single value onto a controlled vocabulary, consulting the alias map
 * first. `setName` keys both enums.SETS and enums.ALIASES.
 */
const enumValue = (value, setName, fallback = null) => {
    const key = enumKey(value);
    if (!key) return fallback;

    const allowed = SETS[setName];
    if (allowed.has(key)) return key;

    const aliased = ALIASES[setName] ? ALIASES[setName][key] : null;
    if (aliased && allowed.has(aliased)) return aliased;

    return fallback;
};

/**
 * Coerce a comma-separated string or array onto a controlled vocabulary.
 * Invalid members are dropped rather than poisoning the whole record - a
 * facilities list of ["CAFE", "rrrr"] becomes ["CAFE"], and the dropped value
 * is reported separately by the compliance checker.
 */
const enumList = (value, setName) => {
    let raw = [];
    if (Array.isArray(value)) raw = value;
    else if (typeof value === 'string') raw = value.split(',');
    else if (value !== null && value !== undefined) raw = [value];

    const out = [];
    for (const item of raw) {
        const coerced = enumValue(item, setName, null);
        if (coerced && !out.includes(coerced)) out.push(coerced);
    }
    return out;
};

/** Reports which members of a list could NOT be mapped (drives the UI warnings). */
const enumListRejects = (value, setName) => {
    let raw = [];
    if (Array.isArray(value)) raw = value;
    else if (typeof value === 'string') raw = value.split(',');
    else if (value !== null && value !== undefined) raw = [value];

    return raw
        .map((item) => str(item))
        .filter((item) => item && enumValue(item, setName, null) === null);
};

// ---------------------------------------------------------------------------
// Identity fields
// ---------------------------------------------------------------------------

/**
 * country_code: ISO 3166-1 alpha-2, exactly 2 uppercase letters. This is the
 * country of the *party* (the CPO), not of the site.
 */
const countryCode = (value, fallback = 'GB') => {
    const base = idStr(value);
    if (!base) return fallback;
    const letters = base.toUpperCase().replace(/[^A-Z]/g, '');
    if (letters.length === 2) return letters;
    // "GBR" / "United Kingdom" style input - take the alpha-3 path and shorten.
    const alpha3 = countryAlpha3(base, null);
    if (alpha3) {
        const back = ALPHA3_TO_ALPHA2[alpha3];
        if (back) return back;
    }
    return fallback;
};

/**
 * party_id: exactly 3 characters, A-Z/0-9. "CEVuuu" is not legal; neither is a
 * 2-char value. Longer input is truncated to its first 3 legal characters;
 * shorter input is padded from the fallback so the field is never malformed.
 */
const partyId = (value, fallback = 'CEV') => {
    const base = idStr(value);
    const cleaned = (base || '').toUpperCase().replace(/[^A-Z0-9]/g, '');
    if (cleaned.length >= 3) return cleaned.slice(0, 3);
    const padding = (fallback || 'CEV').toUpperCase().replace(/[^A-Z0-9]/g, '').padEnd(3, 'X');
    return (cleaned + padding).slice(0, 3);
};

// Minimal alpha-3 table: the countries this platform actually serves plus the
// spellings that have shown up in partner payloads. Anything already in valid
// alpha-3 form passes through untouched, so this never needs to be exhaustive.
const NAME_TO_ALPHA3 = {
    UNITED_KINGDOM: 'GBR',
    UK: 'GBR',
    GB: 'GBR',
    GBR: 'GBR',
    GREAT_BRITAIN: 'GBR',
    ENGLAND: 'GBR',
    SCOTLAND: 'GBR',
    WALES: 'GBR',
    NORTHERN_IRELAND: 'GBR',
    IRELAND: 'IRL',
    IE: 'IRL',
    IRL: 'IRL',
    FRANCE: 'FRA',
    FR: 'FRA',
    GERMANY: 'DEU',
    DE: 'DEU',
    NETHERLANDS: 'NLD',
    NL: 'NLD',
    BELGIUM: 'BEL',
    BE: 'BEL',
    SPAIN: 'ESP',
    ES: 'ESP',
    PORTUGAL: 'PRT',
    PT: 'PRT',
    ITALY: 'ITA',
    IT: 'ITA',
    NORWAY: 'NOR',
    NO: 'NOR',
    SWEDEN: 'SWE',
    SE: 'SWE',
    DENMARK: 'DNK',
    DK: 'DNK'
};

const ALPHA3_TO_ALPHA2 = {
    GBR: 'GB',
    IRL: 'IE',
    FRA: 'FR',
    DEU: 'DE',
    NLD: 'NL',
    BEL: 'BE',
    ESP: 'ES',
    PRT: 'PT',
    ITA: 'IT',
    NOR: 'NO',
    SWE: 'SE',
    DNK: 'DK'
};

/**
 * Location.country: ISO 3166-1 alpha-3, exactly 3 uppercase letters.
 * "United Kingdom" and "Country" are both rejected by a schema validator;
 * the former is mapped, the latter falls back.
 */
const countryAlpha3 = (value, fallback = 'GBR') => {
    const base = idStr(value);
    if (!base) return fallback;

    const key = base.toUpperCase().replace(/[\s\-.]+/g, '_').replace(/[^A-Z_]/g, '');
    if (NAME_TO_ALPHA3[key]) return NAME_TO_ALPHA3[key];

    const letters = base.toUpperCase().replace(/[^A-Z]/g, '');
    if (letters.length === 3) return letters;

    return fallback;
};

/**
 * GeoLocation coordinate. OCPI pins these as *strings* matching
 * `-?[0-9]{1,2}\.[0-9]{5,7}` (latitude) / `-?[0-9]{1,3}\.[0-9]{5,7}` (longitude),
 * i.e. a decimal point and at least five decimal places are mandatory - "53"
 * and "53.0" are both invalid. Returns null for out-of-range or unparseable
 * input so the caller can omit the record rather than publish a bad pin.
 */
const coordinate = (value, kind = 'latitude') => {
    if (value === null || value === undefined || value === '') return null;
    const n = typeof value === 'number' ? value : parseFloat(String(value).trim());
    if (!Number.isFinite(n)) return null;

    const limit = kind === 'latitude' ? 90 : 180;
    if (n < -limit || n > limit) return null;

    // 6dp sits inside the spec's 5-7 window and is ~0.1 m of precision, which is
    // finer than any charge point needs and keeps the string within the
    // string(10)/string(11) length caps even at three integer digits.
    return n.toFixed(6);
};

const geoLocation = (lat, lng) => {
    const latitude = coordinate(lat, 'latitude');
    const longitude = coordinate(lng, 'longitude');
    if (latitude === null || longitude === null) return null;
    return { latitude, longitude };
};

/**
 * EVSE ID in eMI3 form: `<2-alpha country>*<3-alnum party>*E<suffix>`,
 * e.g. "GB*ABC*E12345". Spaces, underscores and other punctuation are illegal
 * in the suffix, so "APIE ChargePointId_0" has to be rewritten rather than
 * passed through.
 *
 * Strategy: keep the raw value's own country/party prefix if it already has a
 * well-formed one, otherwise build the prefix from the owning location's
 * country_code/party_id. The suffix is the raw value with illegal characters
 * stripped. Returns null if nothing usable survives - evse_id is optional in
 * OCPI, so omitting it beats emitting a malformed one.
 */
const evseId = (value, { countryCode: cc = 'GB', partyId: pid = 'CEV' } = {}) => {
    const base = idStr(value, 96);
    if (!base) return null;

    const upper = base.toUpperCase();

    // Already well-formed (with or without the separators)?
    const structured = upper.match(/^([A-Z]{2})[*\-_ ]?([A-Z0-9]{3})[*\-_ ]?E([A-Z0-9*]+)$/);
    if (structured) {
        const suffix = structured[3].replace(/\*+/g, '*').replace(/^\*|\*$/g, '');
        if (suffix) return `${structured[1]}*${structured[2]}*E${suffix}`;
    }

    // Otherwise: strip everything illegal and rebuild behind the owner's prefix.
    let suffix = upper.replace(/[^A-Z0-9]/g, '');
    if (!suffix) return null;

    const prefixCc = countryCode(cc);
    const prefixPid = partyId(pid);

    // Don't double up if the raw value already starts with the owner's prefix.
    const redundant = `${prefixCc}${prefixPid}`;
    if (suffix.startsWith(redundant)) suffix = suffix.slice(redundant.length);
    if (suffix.startsWith('E') && suffix.length > 1) suffix = suffix.slice(1);
    if (!suffix) return null;

    // string(48) total: prefix is 2 + 1 + 3 + 1 + 1 = 8 characters.
    return `${prefixCc}*${prefixPid}*E${suffix.slice(0, 40)}`;
};

// ---------------------------------------------------------------------------
// Electrical values
// ---------------------------------------------------------------------------

/**
 * max_voltage is documented as "line to neutral for AC_3_PHASE". A UK 3-phase
 * supply is 400 V line-to-line and 230 V line-to-neutral, so a stored 400/415/440
 * is the wrong one of the pair and has to be converted.
 *
 * Anything at or above 300 V on a 3-phase connector is a line-to-line figure:
 * 415 V (the old UK nominal) pairs with 240 V, and every other spelling of a
 * UK three-phase supply pairs with the current 230 V statutory nominal. Sites
 * quote 400, 415 and 440 interchangeably for the same supply, so they all land
 * on 230 V unless the value is exactly the 415 V nominal.
 */
const AC3_LINE_TO_NEUTRAL = { 415: 240, 480: 277, 600: 347, 690: 400 };

const maxVoltage = (value, powerType) => {
    const v = int(value);
    if (v === null || v <= 0) return powerType === 'DC' ? 400 : 230;

    if (powerType && powerType.startsWith('AC_3_PHASE') && v >= 300) {
        return AC3_LINE_TO_NEUTRAL[v] || 230;
    }

    return v;
};

const maxAmperage = (value) => {
    const a = int(value);
    if (a === null || a <= 0) return 32;
    return a;
};

/**
 * Number of live phases carried by a PowerType, for deriving power from V x A.
 */
const phaseCount = (powerType) => {
    switch (powerType) {
        case 'AC_3_PHASE': return 3;
        case 'AC_2_PHASE':
        case 'AC_2_PHASE_SPLIT': return 2;
        default: return 1;
    }
};

// No connector on the public network exceeds this. Megawatt Charging System
// tops out around 3.75 MW and is not in scope for a UK public feed, so anything
// above this is a unit error, not a real rating.
const MAX_PLAUSIBLE_WATTS = 1000000;

/**
 * max_electric_power is in **watts**. Two failure modes are corrected here:
 *
 *  1. A kW column that actually holds watts (5000 "kW" -> 5,000,000 W). If the
 *     stored kW exceeds 1000 it cannot be kW, so it is read as watts directly.
 *  2. A value that contradicts the connector's own V x A x phases by more than
 *     2x in either direction. The electrical rating is the trustworthy one -
 *     230 V x 32 A x 3 = 22,080 W is right and 5,000,000 W is not.
 *
 * Returns null when nothing defensible can be produced; max_electric_power is
 * optional in OCPI, so omitting beats publishing a 5 MW lamp post.
 */
const maxElectricPower = (maxPowerKw, { voltage, amperage, powerType } = {}) => {
    const rawKw = maxPowerKw === null || maxPowerKw === undefined ? null : parseFloat(maxPowerKw);

    let declared = null;
    if (Number.isFinite(rawKw) && rawKw > 0) {
        declared = rawKw > 1000 ? Math.round(rawKw) : Math.round(rawKw * 1000);
    }

    const v = int(voltage);
    const a = int(amperage);
    const derived = v > 0 && a > 0 ? Math.round(v * a * phaseCount(powerType)) : null;

    if (declared === null) return derived !== null && derived <= MAX_PLAUSIBLE_WATTS ? derived : null;

    if (derived !== null) {
        const ratio = declared / derived;
        if (ratio > 2 || ratio < 0.5) return derived;
    }

    if (declared > MAX_PLAUSIBLE_WATTS) return derived;

    return declared;
};

// ---------------------------------------------------------------------------
// Composite structures
// ---------------------------------------------------------------------------

/**
 * Derives an OCPI Image.type (the *format*, max 4 chars) from a MIME type or a
 * file extension. "image/jpeg" and "OTHER" both become "jpeg"; ".PNG" becomes
 * "png". Falls back to jpeg, which is what the uploader writes.
 */
const imageType = (value, fallbackUrl = null) => {
    const raw = (str(value) || '').toLowerCase();

    const fromMime = raw.match(/^image\/([a-z0-9.+-]+)$/);
    let candidate = fromMime ? fromMime[1] : raw.replace(/^\./, '');

    if (candidate === 'jpg') candidate = 'jpeg';
    if (candidate === 'svg+xml') candidate = 'svg';

    if (SETS.IMAGE_TYPES.has(candidate)) return candidate;

    if (fallbackUrl) {
        const ext = String(fallbackUrl).split('?')[0].split('#')[0].split('.').pop().toLowerCase();
        const normalised = ext === 'jpg' ? 'jpeg' : ext;
        if (SETS.IMAGE_TYPES.has(normalised)) return normalised;
    }

    return 'jpeg';
};

/** An OCPI Image object, or null if it has no usable URL. */
const image = (raw, defaultCategory = 'LOCATION') => {
    if (!raw) return null;

    const source = typeof raw === 'string' ? { url: raw } : raw;
    const resolvedUrl = url(source.url);
    if (!resolvedUrl) return null;

    const out = {
        url: resolvedUrl,
        category: enumValue(source.category, 'IMAGE_CATEGORIES', defaultCategory),
        type: imageType(source.type, resolvedUrl)
    };

    const thumb = url(source.thumbnail);
    if (thumb) out.thumbnail = thumb;

    const width = int(source.width);
    const height = int(source.height);
    if (width !== null && width > 0) out.width = width;
    if (height !== null && height > 0) out.height = height;

    return out;
};

const imageList = (raw, defaultCategory = 'LOCATION') => {
    const items = Array.isArray(raw) ? raw : raw ? [raw] : [];
    return items.map((i) => image(i, defaultCategory)).filter(Boolean);
};

/**
 * GeoLocation list for related_locations. The spec wants AdditionalGeoLocation
 * objects; a stored "12, 12" or a bare pair of integers is neither valid nor
 * meaningful, so anything that isn't a real coordinate pair is dropped.
 */
const additionalGeoLocations = (raw) => {
    const items = Array.isArray(raw) ? raw : raw ? [raw] : [];
    const out = [];

    for (const item of items) {
        if (!item || typeof item !== 'object') continue;
        const point = geoLocation(item.latitude, item.longitude);
        if (!point) continue;

        const entry = { latitude: point.latitude, longitude: point.longitude };
        const name = displayText(item.name);
        if (name) entry.name = name;
        out.push(entry);
    }

    return out;
};

/** OCPI DisplayText: { language (2-char), text }. */
const displayText = (raw, defaultLanguage = 'en') => {
    if (!raw) return null;

    if (typeof raw === 'string') {
        const text = str(raw, 512);
        return text ? { language: defaultLanguage, text } : null;
    }

    if (typeof raw === 'object') {
        const text = str(raw.text, 512);
        if (!text) return null;
        const language = (str(raw.language) || defaultLanguage).toLowerCase().slice(0, 2);
        return { language, text };
    }

    return null;
};

const displayTextList = (raw, defaultLanguage = 'en') => {
    const items = Array.isArray(raw) ? raw : raw ? [raw] : [];
    return items.map((i) => displayText(i, defaultLanguage)).filter(Boolean);
};

/** OCPI BusinessDetails: name is required, website/logo optional. */
const businessDetails = (raw, fallbackName = null) => {
    const source = typeof raw === 'string' ? { name: raw } : raw || {};
    const name = str(source.name, 100) || str(fallbackName, 100);
    if (!name) return null;

    const out = { name };
    const site = url(source.website);
    if (site) out.website = site;

    const logo = image(source.logo, 'OPERATOR');
    if (logo) out.logo = logo;

    return out;
};

const HHMM = /^([01]\d|2[0-3]):([0-5]\d)$/;

const clockTime = (value) => {
    const base = str(value);
    if (!base) return null;
    const padded = base.length === 4 && base.includes(':') ? `0${base}` : base;
    if (HHMM.test(padded)) return padded;
    // "24:00" is a common end-of-day spelling; OCPI period_end allows it.
    if (/^24:00$/.test(padded)) return '24:00';
    return null;
};

const regularHours = (raw) => {
    const items = Array.isArray(raw) ? raw : [];
    const out = [];

    for (const item of items) {
        if (!item || typeof item !== 'object') continue;
        const weekday = int(item.weekday);
        const begin = clockTime(item.period_begin ?? item.periodBegin);
        const end = clockTime(item.period_end ?? item.periodEnd);
        if (weekday === null || weekday < 1 || weekday > 7) continue;
        if (!begin || !end) continue;
        out.push({ weekday, period_begin: begin, period_end: end });
    }

    return out.sort((a, b) => a.weekday - b.weekday || a.period_begin.localeCompare(b.period_begin));
};

const exceptionalPeriods = (raw) => {
    const items = Array.isArray(raw) ? raw : [];
    const out = [];

    for (const item of items) {
        if (!item || typeof item !== 'object') continue;
        const begin = timestamp(item.period_begin ?? item.periodBegin);
        const end = timestamp(item.period_end ?? item.periodEnd);
        if (!begin || !end) continue;
        out.push({ period_begin: begin, period_end: end });
    }

    return out;
};

/**
 * OCPI Hours. The rule the current feed breaks: `twentyfourseven: false` with an
 * empty `regular_hours` tells a consumer the site is open at no time at all.
 *
 * - explicit 24/7            -> { twentyfourseven: true }
 * - real regular hours       -> { twentyfourseven: false, regular_hours: [...] }
 * - nothing usable           -> null, and the caller omits opening_times
 *                               entirely. OCPI treats an absent opening_times
 *                               as "always open", which is both legal and
 *                               honest, unlike the contradictory pair above.
 */
const openingTimes = (raw) => {
    if (!raw || typeof raw !== 'object') return null;

    const hours = regularHours(raw.regular_hours ?? raw.regularHours);
    const openings = exceptionalPeriods(raw.exceptional_openings ?? raw.exceptionalOpenings);
    const closings = exceptionalPeriods(raw.exceptional_closings ?? raw.exceptionalClosings);
    const twentyfourseven = bool(raw.twentyfourseven ?? raw.twentyFourSeven, null);

    let out = null;

    if (twentyfourseven === true) {
        out = { twentyfourseven: true };
    } else if (hours.length > 0) {
        out = { twentyfourseven: false, regular_hours: hours };
    } else if (closings.length > 0 || openings.length > 0) {
        // Exceptions with no base schedule only make sense against 24/7.
        out = { twentyfourseven: true };
    } else {
        return null;
    }

    if (openings.length > 0) out.exceptional_openings = openings;
    if (closings.length > 0) out.exceptional_closings = closings;

    return out;
};

/** OCPI EnergyMix. is_green_energy is required once the object is present. */
const energyMix = (raw) => {
    if (!raw || typeof raw !== 'object') return null;

    const isGreen = bool(raw.is_green_energy ?? raw.isGreenEnergy, null);
    const supplier = str(raw.supplier_name ?? raw.supplierName, 64);
    const product = str(raw.energy_product_name ?? raw.energyProductName, 64);

    const sources = (Array.isArray(raw.energy_sources ?? raw.energySources) ? (raw.energy_sources ?? raw.energySources) : [])
        .map((s) => {
            const source = enumValue(s?.source, 'ENERGY_SOURCE_CATEGORIES');
            const percentage = s?.percentage === null || s?.percentage === undefined ? null : parseFloat(s.percentage);
            if (!source || !Number.isFinite(percentage)) return null;
            return { source, percentage };
        })
        .filter(Boolean);

    const impacts = (Array.isArray(raw.environ_impact ?? raw.environImpact) ? (raw.environ_impact ?? raw.environImpact) : [])
        .map((i) => {
            const category = enumValue(i?.category, 'ENVIRONMENTAL_IMPACT_CATEGORIES');
            const amount = i?.amount === null || i?.amount === undefined ? null : parseFloat(i.amount);
            if (!category || !Number.isFinite(amount)) return null;
            return { category, amount };
        })
        .filter(Boolean);

    // Nothing meaningful was supplied - omit rather than emit an all-null husk.
    if (isGreen === null && !supplier && !product && sources.length === 0 && impacts.length === 0) {
        return null;
    }

    const out = { is_green_energy: isGreen === null ? false : isGreen };
    if (sources.length > 0) out.energy_sources = sources;
    if (impacts.length > 0) out.environ_impact = impacts;
    if (supplier) out.supplier_name = supplier;
    if (product) out.energy_product_name = product;

    return out;
};

// ---------------------------------------------------------------------------
// Object assembly
// ---------------------------------------------------------------------------

/**
 * Drops keys whose value carries no information - null, undefined, "" and []
 * all go. `false` and `0` are kept, because they are real values.
 *
 * This is what satisfies "leave out empty or null optional fields": required
 * keys are placed by the serializer before this runs and are listed in `keep`
 * so they survive even when empty (OCPI's `publish`, for instance, is a
 * required boolean that is legitimately false).
 */
const compact = (obj, keep = []) => {
    const out = {};
    const keepSet = new Set(keep);

    for (const [key, value] of Object.entries(obj)) {
        if (keepSet.has(key)) {
            out[key] = value;
            continue;
        }
        if (value === null || value === undefined) continue;
        if (typeof value === 'string' && value.trim() === '') continue;
        if (Array.isArray(value) && value.length === 0) continue;
        if (typeof value === 'object' && !Array.isArray(value) && Object.keys(value).length === 0) continue;
        out[key] = value;
    }

    return out;
};

/** Parses a JSON-encoded String column without throwing. */
const parseJsonColumn = (value) => {
    if (value === null || value === undefined) return null;
    if (typeof value === 'object') return value;
    const text = String(value).trim();
    if (text === '') return null;
    try {
        return JSON.parse(text);
    } catch (_) {
        return null;
    }
};

module.exports = {
    str,
    idStr,
    bool,
    int,
    timestamp,
    nowTimestamp,
    latestTimestamp,
    url,
    enumValue,
    enumList,
    enumListRejects,
    countryCode,
    countryAlpha3,
    partyId,
    coordinate,
    geoLocation,
    evseId,
    maxVoltage,
    maxAmperage,
    maxElectricPower,
    phaseCount,
    imageType,
    image,
    imageList,
    additionalGeoLocations,
    displayText,
    displayTextList,
    businessDetails,
    clockTime,
    regularHours,
    exceptionalPeriods,
    openingTimes,
    energyMix,
    compact,
    parseJsonColumn,
    MAX_PLAUSIBLE_WATTS
};
