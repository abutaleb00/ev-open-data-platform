// OCPI 2.2.1 layer.
//
//   enums.js      - the controlled vocabularies, plus aliases for the legacy
//                   spellings already sitting in the database.
//   normalize.js  - total value coercers. Junk in, spec-legal value or null out.
//   serialize.js  - Prisma row -> OCPI object, composed from the coercers.
//   compliance.js - the same rules run in reverse, to tell a host what to fix.
//   envelope.js   - the { data, status_code, status_message, timestamp } wrapper.
//
// Controllers should import from here, not from the individual files, so the
// internal layout can change without a sweep through the controllers.

const enums = require('./enums');
const normalize = require('./normalize');
const serialize = require('./serialize');
const compliance = require('./compliance');
const envelope = require('./envelope');

module.exports = {
    enums,
    normalize,
    ...serialize,
    auditLocation: compliance.auditLocation,
    summariseCompliance: compliance.summarise,
    ...envelope,

    /**
     * The vocabularies the portal's pickers need, in one payload. Served by
     * GET /api/v1/open-data/vocabularies so the frontend can never offer a
     * value this backend would have to reject.
     */
    vocabularies: {
        evse_status: enums.EVSE_STATUS,
        capabilities: enums.CAPABILITIES,
        payment_capabilities: compliance.PAYMENT_CAPABILITIES,
        parking_types: enums.PARKING_TYPES,
        facilities: enums.FACILITIES,
        connector_standards: enums.CONNECTOR_STANDARDS,
        connector_formats: enums.CONNECTOR_FORMATS,
        power_types: enums.POWER_TYPES,
        parking_restrictions: enums.PARKING_RESTRICTIONS,
        image_categories: enums.IMAGE_CATEGORIES,
        image_types: enums.IMAGE_TYPES,
        energy_source_categories: enums.ENERGY_SOURCE_CATEGORIES,
        environmental_impact_categories: enums.ENVIRONMENTAL_IMPACT_CATEGORIES
    }
};
