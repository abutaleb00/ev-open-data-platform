// OCPI 2.2.1 controlled vocabularies.
//
// These are the *only* legal values for the corresponding feed fields. They are
// exported as plain arrays (stable order, safe to send to the frontend so the
// portal's dropdowns can never offer a value the feed would have to reject) and
// as Sets for O(1) validation inside the serializers.
//
// Source: OCPI 2.2.1 spec, "Locations" module - chapters 8.4.x (data types).
// Do not add "convenience" values here. If a value isn't in the spec, a consumer
// validating against the official schema will reject the whole record.

/** EVSE status - OCPI 2.2.1 Status enum (8.4.22). */
const EVSE_STATUS = [
    'AVAILABLE',
    'BLOCKED',
    'CHARGING',
    'INOPERATIVE',
    'OUTOFORDER',
    'PLANNED',
    'REMOVED',
    'RESERVED',
    'UNKNOWN'
];

/** EVSE capabilities - Capability enum (8.4.3). */
const CAPABILITIES = [
    'CHARGING_PROFILE_CAPABLE',
    'CHARGING_PREFERENCES_CAPABLE',
    'CHIP_CARD_SUPPORT',
    'CONTACTLESS_CARD_SUPPORT',
    'CREDIT_CARD_PAYABLE',
    'DEBIT_CARD_PAYABLE',
    'PED_TERMINAL',
    'REMOTE_START_STOP_CAPABLE',
    'RESERVABLE',
    'RFID_READER',
    'START_SESSION_CONNECTOR_REQUIRED',
    'TOKEN_GROUP_CAPABLE',
    'UNLOCK_CAPABLE'
];

/**
 * Parking type (8.4.17). Note there is deliberately NO "UNKNOWN" member - the
 * field is optional, so "we don't know" is expressed by omitting it entirely,
 * not by inventing a value.
 */
const PARKING_TYPES = [
    'ALONG_MOTORWAY',
    'PARKING_GARAGE',
    'PARKING_LOT',
    'ON_DRIVEWAY',
    'ON_STREET',
    'UNDERGROUND_GARAGE'
];

/** Nearby amenities - Facility enum (8.4.7). */
const FACILITIES = [
    'HOTEL',
    'RESTAURANT',
    'CAFE',
    'MALL',
    'SUPERMARKET',
    'SPORT',
    'RECREATION_AREA',
    'NATURE',
    'MUSEUM',
    'BIKE_SHARING',
    'BUS_STOP',
    'TAXI_STAND',
    'TRAM_STOP',
    'METRO_STATION',
    'TRAIN_STATION',
    'AIRPORT',
    'PARKING_LOT',
    'CARPOOL_PARKING',
    'FUEL_STATION',
    'WIFI'
];

/** Connector standard - ConnectorType enum (8.4.5). */
const CONNECTOR_STANDARDS = [
    'CHADEMO',
    'CHAOJI',
    'DOMESTIC_A',
    'DOMESTIC_B',
    'DOMESTIC_C',
    'DOMESTIC_D',
    'DOMESTIC_E',
    'DOMESTIC_F',
    'DOMESTIC_G',
    'DOMESTIC_H',
    'DOMESTIC_I',
    'DOMESTIC_J',
    'DOMESTIC_K',
    'DOMESTIC_L',
    'GBT_AC',
    'GBT_DC',
    'IEC_60309_2_single_16',
    'IEC_60309_2_three_16',
    'IEC_60309_2_three_32',
    'IEC_60309_2_three_64',
    'IEC_62196_T1',
    'IEC_62196_T1_COMBO',
    'IEC_62196_T2',
    'IEC_62196_T2_COMBO',
    'IEC_62196_T3A',
    'IEC_62196_T3C',
    'NEMA_5_20',
    'NEMA_6_30',
    'NEMA_6_50',
    'NEMA_10_30',
    'NEMA_10_50',
    'NEMA_14_30',
    'NEMA_14_50',
    'PANTOGRAPH_BOTTOM_UP',
    'PANTOGRAPH_TOP_DOWN',
    'TESLA_R',
    'TESLA_S'
];

/** ConnectorFormat enum (8.4.4). */
const CONNECTOR_FORMATS = ['SOCKET', 'CABLE'];

/** PowerType enum (8.4.19). */
const POWER_TYPES = ['AC_1_PHASE', 'AC_2_PHASE', 'AC_2_PHASE_SPLIT', 'AC_3_PHASE', 'DC'];

/** ParkingRestriction enum (8.4.16). */
const PARKING_RESTRICTIONS = ['EV_ONLY', 'PLUGGED', 'DISABLED', 'CUSTOMERS', 'MOTORCYCLES'];

/** ImageCategory enum (8.4.11). */
const IMAGE_CATEGORIES = ['CHARGER', 'ENTRANCE', 'LOCATION', 'NETWORK', 'OPERATOR', 'OTHER', 'OWNER'];

/**
 * Image.type is NOT an enum - it's a CiString(4) holding the *file format*
 * ("jpeg", "png", "gif", "svg"). A MIME type like "image/jpeg" is both too long
 * and the wrong thing. These are the formats we can emit.
 */
const IMAGE_TYPES = ['jpeg', 'png', 'gif', 'svg', 'webp'];

/** EnergySourceCategory enum (8.4.6). */
const ENERGY_SOURCE_CATEGORIES = [
    'NUCLEAR',
    'GENERAL_FOSSIL',
    'COAL',
    'GAS',
    'GENERAL_GREEN',
    'SOLAR',
    'WIND',
    'WATER'
];

/** EnvironmentalImpactCategory enum (8.4.2). */
const ENVIRONMENTAL_IMPACT_CATEGORIES = ['NUCLEAR_WASTE', 'CARBON_DIOXIDE'];

/** Connector status is not an OCPI Connector field, but the portal tracks it. */
const CONNECTOR_STATUS = EVSE_STATUS;

const asSet = (arr) => new Set(arr);

module.exports = {
    EVSE_STATUS,
    CAPABILITIES,
    PARKING_TYPES,
    FACILITIES,
    CONNECTOR_STANDARDS,
    CONNECTOR_FORMATS,
    POWER_TYPES,
    PARKING_RESTRICTIONS,
    IMAGE_CATEGORIES,
    IMAGE_TYPES,
    ENERGY_SOURCE_CATEGORIES,
    ENVIRONMENTAL_IMPACT_CATEGORIES,
    CONNECTOR_STATUS,

    SETS: {
        EVSE_STATUS: asSet(EVSE_STATUS),
        CAPABILITIES: asSet(CAPABILITIES),
        PARKING_TYPES: asSet(PARKING_TYPES),
        FACILITIES: asSet(FACILITIES),
        CONNECTOR_STANDARDS: asSet(CONNECTOR_STANDARDS),
        CONNECTOR_FORMATS: asSet(CONNECTOR_FORMATS),
        POWER_TYPES: asSet(POWER_TYPES),
        PARKING_RESTRICTIONS: asSet(PARKING_RESTRICTIONS),
        IMAGE_CATEGORIES: asSet(IMAGE_CATEGORIES),
        IMAGE_TYPES: asSet(IMAGE_TYPES),
        ENERGY_SOURCE_CATEGORIES: asSet(ENERGY_SOURCE_CATEGORIES),
        ENVIRONMENTAL_IMPACT_CATEGORIES: asSet(ENVIRONMENTAL_IMPACT_CATEGORIES)
    },

    /**
     * Legacy/vendor spellings seen in real partner payloads and in data already
     * sitting in this database, mapped onto their OCPI 2.2.1 equivalents. Applied
     * before enum validation so historic records upgrade silently instead of
     * being dropped from the feed.
     */
    ALIASES: {
        EVSE_STATUS: {
            OFFLINE: 'INOPERATIVE',
            FAULT: 'OUTOFORDER',
            FAULTED: 'OUTOFORDER',
            ERROR: 'OUTOFORDER',
            OUT_OF_ORDER: 'OUTOFORDER',
            OUT_OF_SERVICE: 'INOPERATIVE',
            INOPERATIVE: 'INOPERATIVE',
            OCCUPIED: 'CHARGING',
            IN_USE: 'CHARGING',
            PREPARING: 'CHARGING',
            FINISHING: 'CHARGING',
            SUSPENDEDEV: 'CHARGING',
            SUSPENDEDEVSE: 'CHARGING',
            MAINTENANCE: 'INOPERATIVE',
            ACTIVE: 'AVAILABLE',
            FREE: 'AVAILABLE',
            IDLE: 'AVAILABLE',
            DECOMMISSIONED: 'REMOVED',
            RETIRED: 'REMOVED',
            COMING_SOON: 'PLANNED'
        },
        CAPABILITIES: {
            CONTACTLESS: 'CONTACTLESS_CARD_SUPPORT',
            CONTACTLESS_CARD: 'CONTACTLESS_CARD_SUPPORT',
            CREDIT_CARD: 'CREDIT_CARD_PAYABLE',
            DEBIT_CARD: 'DEBIT_CARD_PAYABLE',
            RFID: 'RFID_READER',
            REMOTE_START_STOP: 'REMOTE_START_STOP_CAPABLE',
            CHIP_CARD: 'CHIP_CARD_SUPPORT'
        },
        PARKING_TYPES: {
            CAR_PARK: 'PARKING_LOT',
            CARPARK: 'PARKING_LOT',
            GARAGE: 'PARKING_GARAGE',
            MULTI_STOREY: 'PARKING_GARAGE',
            UNDERGROUND: 'UNDERGROUND_GARAGE',
            MOTORWAY: 'ALONG_MOTORWAY',
            STREET: 'ON_STREET',
            DRIVEWAY: 'ON_DRIVEWAY'
        },
        FACILITIES: {
            SHOP: 'MALL',
            SHOPPING_CENTRE: 'MALL',
            SHOPPING_CENTER: 'MALL',
            COFFEE: 'CAFE',
            TOILETS: 'RECREATION_AREA',
            PARK: 'NATURE',
            PETROL_STATION: 'FUEL_STATION',
            GAS_STATION: 'FUEL_STATION',
            WI_FI: 'WIFI',
            WIFI_AVAILABLE: 'WIFI',
            TRAIN: 'TRAIN_STATION',
            BUS: 'BUS_STOP',
            PARKING: 'PARKING_LOT'
        },
        CONNECTOR_FORMATS: {
            SOCKETED: 'SOCKET',
            TETHERED: 'CABLE',
            ATTACHED: 'CABLE'
        },
        POWER_TYPES: {
            AC: 'AC_1_PHASE',
            AC1: 'AC_1_PHASE',
            AC3: 'AC_3_PHASE',
            AC_SINGLE_PHASE: 'AC_1_PHASE',
            AC_THREE_PHASE: 'AC_3_PHASE',
            THREE_PHASE: 'AC_3_PHASE',
            SINGLE_PHASE: 'AC_1_PHASE',
            DC_FAST: 'DC',
            DIRECT_CURRENT: 'DC'
        },
        CONNECTOR_STANDARDS: {
            TYPE_2: 'IEC_62196_T2',
            TYPE2: 'IEC_62196_T2',
            MENNEKES: 'IEC_62196_T2',
            TYPE_1: 'IEC_62196_T1',
            TYPE1: 'IEC_62196_T1',
            J1772: 'IEC_62196_T1',
            CCS: 'IEC_62196_T2_COMBO',
            CCS2: 'IEC_62196_T2_COMBO',
            COMBO_2: 'IEC_62196_T2_COMBO',
            CCS1: 'IEC_62196_T1_COMBO',
            CHADEMO_DC: 'CHADEMO',
            THREE_PIN: 'DOMESTIC_G',
            UK_3_PIN: 'DOMESTIC_G',
            BS1363: 'DOMESTIC_G',
            COMMANDO: 'IEC_60309_2_three_32'
        },
        PARKING_RESTRICTIONS: {
            DISABLED_ONLY: 'DISABLED',
            BLUE_BADGE: 'DISABLED',
            CUSTOMERS_ONLY: 'CUSTOMERS',
            EV: 'EV_ONLY',
            MOTORCYCLE: 'MOTORCYCLES'
        }
    }
};
