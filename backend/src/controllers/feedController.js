// Everything that reads data out as OCPI: the two public host-scoped feeds,
// the portal's authenticated previews of those same feeds, the controlled
// vocabularies the portal's pickers are built from, and the compliance audit.
//
// Split out of the old 1548-line openDataController so the read path (which
// partners depend on and which must stay OCPI-exact) is separate from the
// write paths (partner ingest, key management).
//
// Every record goes through src/ocpi/serialize.js - the portal preview and the
// public feed therefore cannot drift apart, which was the point of the split.

const prisma = require('../config/prisma');
const asyncHandler = require('../core/asyncHandler');
const { parsePagination } = require('../core/http');
const { ok } = require('../core/respond');
const ApiError = require('../core/ApiError');
const {
    normalize: N,
    serializeLocation,
    serializeTariff,
    buildTariffIdResolver,
    auditLocation,
    summariseCompliance,
    vocabularies,
    ocpiSuccess,
    ocpiError,
    setPaginationHeaders,
    STATUS
} = require('../ocpi');

// The full object graph a Location needs to serialise. Declared once so the
// public feed, the preview and the compliance audit all read exactly the same
// shape - a missing include here would silently drop fields from one of them.
const LOCATION_INCLUDE = {
    company: { select: { id: true, name: true, operatorReferenceId: true } },
    media: { select: { id: true, url: true, type: true, category: true } },
    chargePoints: {
        include: {
            media: { select: { id: true, url: true, type: true, category: true } },
            connectors: {
                include: { tariff: { select: { id: true, tariffUid: true } } }
            }
        }
    }
};

const tenantScope = (user) =>
    user.role === 'SUPER_ADMIN' ? {} : { companyId: parseInt(user.companyId, 10) };

/**
 * The internal Tariff.id a partner-synced connector's tariff_ids point at, or
 * null. The array holds tariffUids, not internal ids, so a connector can carry
 * a perfectly valid reference while `tariffId` is null - which is what made
 * synced connectors look unpriced throughout the portal. Matching is against
 * the tariffs already loaded for this response, all of which belong to the
 * location's own company, so a UID can't resolve across tenants.
 */
const resolvePartnerTariffId = (conn, tariffs = []) => {
    const ids = N.parseJsonColumn(conn.tariffIdsJson);
    if (!Array.isArray(ids) || ids.length === 0) return null;

    const byUid = new Map(tariffs.filter((t) => t.tariffUid).map((t) => [String(t.tariffUid), t.id]));
    for (const raw of ids) {
        const match = byUid.get(String(raw).trim());
        if (match !== undefined) return match;
    }
    return null;
};

// ---------------------------------------------------------------------------
// 1. Public OCPI Location feed, scoped to a single host
// ---------------------------------------------------------------------------
// Deliberately requires a host reference ID in the path. There is no
// "return everything" mode, so this can never be used to bulk-scrape every
// operator in one call.
exports.getPublicLocationsByHost = asyncHandler(async (req, res) => {
    const operatorReferenceId = String(req.params.operatorReferenceId || '').trim();

    if (!operatorReferenceId) {
        return ocpiError(res, STATUS.UNKNOWN_LOCATION, 'A host reference ID is required.');
    }

    // Only a vetted, active operator is publishable - the same rule the tariff
    // feed has always applied, now applied here too.
    const hostCompany = await prisma.company.findFirst({
        where: { operatorReferenceId, status: 'ACTIVE' },
        select: { id: true }
    });

    if (!hostCompany) {
        return ocpiError(res, STATUS.UNKNOWN_LOCATION, 'No active host found for that reference ID.');
    }

    const { page, limit, skip } = parsePagination(req.query, { defaultLimit: 50 });

    // Unauthenticated and public: moderator-approved, and opted in to
    // publication. OCPI's `publish: false` means "do not expose this site
    // publicly", so honouring it is part of being a conforming server.
    const where = { companyId: hostCompany.id, isApproved: true, publish: true };

    const [locations, total] = await prisma.$transaction([
        prisma.location.findMany({
            where,
            skip,
            take: limit,
            include: LOCATION_INCLUDE,
            orderBy: { updatedAt: 'desc' }
        }),
        prisma.location.count({ where })
    ]);

    const resolveTariffId = buildTariffIdResolver();
    const data = locations.map((loc) =>
        serializeLocation(loc, { onlyApprovedEvses: true, tariffIdResolver: resolveTariffId })
    );

    setPaginationHeaders(req, res, { total, limit, page });

    return ocpiSuccess(res, data, {
        meta: {
            operator_reference_id: operatorReferenceId,
            total_records: total,
            current_page: page,
            limit_per_page: limit,
            total_pages: Math.ceil(total / limit)
        }
    });
});

// ---------------------------------------------------------------------------
// 1b. Public platform counters
// ---------------------------------------------------------------------------
// Aggregate counts only, and only of records that are ALREADY public through
// the host-scoped feeds above (active operator + approved + publish). No names,
// no ids, no coordinates - so this cannot be used to enumerate anything the
// feeds don't already hand out, and it can't be turned into a bulk scrape.
//
// Exists because the landing page advertises live numbers; without it that
// section would either be hardcoded marketing copy or call a route that no
// longer exists.
exports.getPublicStats = asyncHandler(async (req, res) => {
    const publicLocation = { isApproved: true, publish: true, company: { status: 'ACTIVE' } };

    const [operators, locations, chargePoints, connectors, tariffs] = await prisma.$transaction([
        prisma.company.count({ where: { status: 'ACTIVE' } }),
        prisma.location.count({ where: publicLocation }),
        prisma.chargePoint.count({ where: { isApproved: true, location: publicLocation } }),
        prisma.connector.count({ where: { chargePoint: { isApproved: true, location: publicLocation } } }),
        prisma.tariff.count({ where: { company: { status: 'ACTIVE' } } })
    ]);

    res.set('Cache-Control', 'public, max-age=300');

    return ok(res, {
        operators,
        locations,
        charge_points: chargePoints,
        connectors,
        tariffs,
        ocpi_version: '2.2.1'
    });
});

// ---------------------------------------------------------------------------
// 2. Public OCPI Tariff feed, scoped to a single host
// ---------------------------------------------------------------------------
// The ids published here are the same ids the Location feed's
// connector.tariff_ids reference - both come from serialize.js, so they line up
// by construction rather than by convention.
exports.getPublicTariffsByHost = asyncHandler(async (req, res) => {
    const operatorReferenceId = String(req.params.operatorReferenceId || '').trim();

    if (!operatorReferenceId) {
        return ocpiError(res, STATUS.UNKNOWN_LOCATION, 'A host reference ID is required.');
    }

    const hostCompany = await prisma.company.findFirst({
        where: { operatorReferenceId, status: 'ACTIVE' },
        select: { id: true }
    });

    if (!hostCompany) {
        return ocpiError(res, STATUS.UNKNOWN_LOCATION, 'No active host found for that reference ID.');
    }

    const { page, limit, skip } = parsePagination(req.query, { defaultLimit: 50 });
    const where = { companyId: hostCompany.id };

    const [tariffs, total, sampleLocation] = await prisma.$transaction([
        prisma.tariff.findMany({ where, skip, take: limit, orderBy: { id: 'desc' } }),
        prisma.tariff.count({ where }),
        // country_code/party_id are Location-level in this schema; a tariff
        // inherits the operator's own, so read one site to find them.
        prisma.location.findFirst({
            where: { companyId: hostCompany.id },
            select: { countryCode: true, partyId: true }
        })
    ]);

    const partyContext = {
        countryCode: sampleLocation?.countryCode || 'GB',
        partyId: sampleLocation?.partyId || 'CEV'
    };

    const data = tariffs.map((t) => serializeTariff(t, partyContext));

    setPaginationHeaders(req, res, { total, limit, page });

    return ocpiSuccess(res, data, {
        meta: {
            operator_reference_id: operatorReferenceId,
            total_records: total,
            current_page: page,
            limit_per_page: limit,
            total_pages: Math.ceil(total / limit)
        }
    });
});

// ---------------------------------------------------------------------------
// 3. Authenticated portal previews
// ---------------------------------------------------------------------------
// Same serializer, no approval/publish filter, plus the compliance report for
// each record so the portal can show what would block publication.
exports.getDashboardFeedPreview = asyncHandler(async (req, res) => {
    const { page, limit, skip } = parsePagination(req.query, { defaultLimit: 10 });
    const where = tenantScope(req.user);

    const search = String(req.query.search || '').trim();
    if (search) {
        where.OR = [
            { name: { contains: search } },
            { postcode: { contains: search } },
            { city: { contains: search } },
            { address: { contains: search } },
            { locationUid: { contains: search } }
        ];
    }

    const [locations, total] = await prisma.$transaction([
        prisma.location.findMany({
            where,
            skip,
            take: limit,
            include: LOCATION_INCLUDE,
            orderBy: { updatedAt: 'desc' }
        }),
        prisma.location.count({ where })
    ]);

    const resolveTariffId = buildTariffIdResolver();

    const data = locations.map((loc) => {
        const record = serializeLocation(loc, { onlyApprovedEvses: false, tariffIdResolver: resolveTariffId });
        const report = auditLocation(loc, { tariffIdResolver: resolveTariffId });

        return {
            ...record,
            // Portal-only annotations. These are not OCPI fields and are absent
            // from the public feed.
            _portal: {
                internal_id: loc.id,
                company_id: loc.companyId,
                company_name: loc.company?.name || null,
                is_approved: loc.isApproved,
                would_publish: Boolean(loc.isApproved && loc.publish),
                compliance: report
            }
        };
    });

    // The public URL this operator's consumers actually call. A Super Admin sees
    // all tenants at once, so there is no single feed URL to show them.
    let operatorReferenceId = null;
    if (req.user.role !== 'SUPER_ADMIN') {
        const company = await prisma.company.findUnique({
            where: { id: parseInt(req.user.companyId, 10) },
            select: { operatorReferenceId: true }
        });
        operatorReferenceId = company?.operatorReferenceId || null;
    }

    return res.json({
        success: true,
        meta: {
            total_records: total,
            total_pages: Math.ceil(total / limit),
            current_page: page,
            limit,
            operator_reference_id: operatorReferenceId
        },
        summary: summariseCompliance(data.map((d) => d._portal.compliance)),
        data
    });
});

exports.getDashboardTariffsPreview = asyncHandler(async (req, res) => {
    const { page, limit, skip } = parsePagination(req.query, { defaultLimit: 10 });
    const where = tenantScope(req.user);

    const [tariffs, total] = await prisma.$transaction([
        prisma.tariff.findMany({ where, skip, take: limit, orderBy: { id: 'desc' } }),
        prisma.tariff.count({ where })
    ]);

    const data = tariffs.map((t) => ({
        ...serializeTariff(t),
        _portal: { internal_id: t.id, name: t.name }
    }));

    return res.json({
        success: true,
        meta: { total_records: total, total_pages: Math.ceil(total / limit), current_page: page, limit },
        data
    });
});

// ---------------------------------------------------------------------------
// 4. Controlled vocabularies
// ---------------------------------------------------------------------------
// The portal builds every enum picker from this, so it can never offer a value
// the feed would have to reject. Cacheable and tenant-independent.
exports.getVocabularies = (req, res) => {
    res.set('Cache-Control', 'public, max-age=3600');
    return ok(res, { version: '2.2.1', ...vocabularies });
};

// ---------------------------------------------------------------------------
// 5. Compliance audit
// ---------------------------------------------------------------------------
exports.getComplianceOverview = asyncHandler(async (req, res) => {
    const where = tenantScope(req.user);

    const locations = await prisma.location.findMany({
        where,
        include: LOCATION_INCLUDE,
        orderBy: { updatedAt: 'desc' }
    });

    const resolveTariffId = buildTariffIdResolver();

    const records = locations.map((loc) => {
        const report = auditLocation(loc, { tariffIdResolver: resolveTariffId });
        return {
            id: loc.id,
            name: loc.name,
            city: loc.city,
            postcode: loc.postcode,
            is_approved: loc.isApproved,
            publish: loc.publish,
            company_name: loc.company?.name || null,
            ...report
        };
    });

    // Which problems are most worth a host's time? Rank by how many sites share them.
    const byField = new Map();
    for (const record of records) {
        for (const issue of record.issues) {
            const key = `${issue.level}:${issue.field}`;
            const entry = byField.get(key) || { level: issue.level, field: issue.field, fix: issue.fix, locations: 0 };
            entry.locations += 1;
            byField.set(key, entry);
        }
    }

    const topIssues = [...byField.values()]
        .sort((a, b) => b.locations - a.locations || a.level.localeCompare(b.level))
        .slice(0, 12);

    return ok(res, {
        summary: summariseCompliance(records),
        top_issues: topIssues,
        locations: records.sort((a, b) => a.score - b.score)
    });
});

// ---------------------------------------------------------------------------
// 6. Site editor payload
// ---------------------------------------------------------------------------
// Everything the /locations/enrich screen needs, in one call and in one shape.
//
// The editor previously fetched the whole /locations list and the whole
// /charge-points list and filtered both client-side, then fell back to a feed
// URL that doesn't exist - so it was guessing at field names and silently
// blanking anything it guessed wrong. This returns the stored values directly,
// already decoded out of the JSON string columns, alongside the operator's
// tariffs (for the per-connector price picker) and the compliance report.
exports.getLocationEditor = asyncHandler(async (req, res) => {
    const locationId = parseInt(req.params.id, 10);
    if (Number.isNaN(locationId)) throw ApiError.badRequest('Invalid location ID.');

    const location = await prisma.location.findUnique({
        where: { id: locationId },
        include: LOCATION_INCLUDE
    });

    if (!location) throw ApiError.notFound('Location not found.');

    const isSuperAdmin = req.user.role === 'SUPER_ADMIN';
    if (!isSuperAdmin && location.companyId !== parseInt(req.user.companyId, 10)) {
        throw ApiError.forbidden();
    }

    const tariffs = await prisma.tariff.findMany({
        where: { companyId: location.companyId },
        select: { id: true, name: true, pricePerKwh: true, currency: true, tariffUid: true },
        orderBy: { name: 'asc' }
    });

    const resolveTariffId = buildTariffIdResolver(tariffs);

    const csvToArray = (value) =>
        (value || '')
            .split(',')
            .map((v) => v.trim())
            .filter(Boolean);

    // directions is stored either as a JSON DisplayText array or as plain text,
    // depending on which path wrote it. The editor wants one string.
    const directionsText = (raw) => {
        const parsed = N.parseJsonColumn(raw);
        if (Array.isArray(parsed)) return parsed[0]?.text || '';
        if (parsed && typeof parsed === 'object') return parsed.text || '';
        return typeof raw === 'string' ? raw : '';
    };

    return ok(res, {
        permissions: {
            // Drives which controls render locked. The backend enforces the same
            // split regardless of what the form submits.
            canEditCoreDetails: isSuperAdmin,
            canApprove: isSuperAdmin,
            canChangeOperator: isSuperAdmin,
            canEditCoordinates: isSuperAdmin
        },

        location: {
            id: location.id,
            locationUid: location.locationUid,
            name: location.name || '',
            address: location.address || '',
            city: location.city || '',
            postcode: location.postcode || '',
            state: location.state || '',
            countryCode: location.countryCode || 'GB',
            partyId: location.partyId || '',
            countryISO: location.countryISO || '',
            latitude: location.latitude,
            longitude: location.longitude,
            parkingType: location.parkingType || '',
            timeZone: location.timeZone || 'Europe/London',
            facilities: csvToArray(location.amenities),
            directions: directionsText(location.directions),
            openingTimes: N.parseJsonColumn(location.openingTimesData),
            chargingWhenClosed: location.chargingWhenClosed,
            publish: location.publish,
            isApproved: location.isApproved,
            publishAllowedTo: N.parseJsonColumn(location.publishAllowedTo) || [],
            relatedLocations: N.parseJsonColumn(location.relatedLocations) || [],
            energyMix: N.parseJsonColumn(location.energyMix) || null,
            suboperator: {
                name: location.suboperatorName || '',
                website: location.suboperatorWebsite || '',
                logoUrl: location.suboperatorLogoUrl || ''
            },
            companyId: location.companyId,
            companyName: location.company?.name || '',
            operatorReferenceId: location.company?.operatorReferenceId || null,
            updatedAt: location.updatedAt,
            images: (location.media || []).map((m) => ({
                id: m.id,
                url: m.url,
                type: m.type,
                category: m.category,
                // Partner-synced rows are replaced by the next sync, so the
                // editor shows them read-only rather than letting a host edit
                // something that will be overwritten.
                isSynced: m.category === 'SYNC_IMPORTED'
            }))
        },

        evses: (location.chargePoints || []).map((cp) => ({
            id: cp.id,
            hardwareId: cp.hardwareId,
            evseUid: cp.evseUid,
            publishedEvseId: N.evseId(cp.hardwareId || cp.evseUid, {
                countryCode: location.countryCode,
                partyId: location.partyId
            }),
            status: cp.status,
            capabilities: csvToArray(cp.capabilities),
            parkingRestrictions: csvToArray(cp.parkingRestrictions),
            floorLevel: cp.floorLevel || '',
            physicalReference: cp.physicalReference || '',
            directions: directionsText(cp.directions),
            images: N.imageList(N.parseJsonColumn(cp.evseImages), 'CHARGER'),
            latitude: cp.evseLatitude,
            longitude: cp.evseLongitude,
            isApproved: cp.isApproved,
            updatedAt: cp.updatedAt,
            connectors: (cp.connectors || []).map((conn) => ({
                id: conn.id,
                connectorUid: conn.connectorUid,
                standard: conn.standard,
                format: conn.format,
                powerType: conn.powerType,
                status: conn.status,
                maxVoltage: conn.voltage,
                maxAmperage: conn.amperage,
                maxElectricPower: N.maxElectricPower(conn.maxPowerKw, {
                    voltage: N.maxVoltage(conn.voltage, conn.powerType),
                    amperage: conn.amperage,
                    powerType: conn.powerType
                }),
                storedMaxPowerKw: conn.maxPowerKw,
                termsAndConditions: conn.termsAndConditions || '',
                tariffId: conn.tariffId,
                // Partner-synced rows reference tariffs by UID in tariffIdsJson
                // and may carry no relational link at all. Resolve those here so
                // the editor can show the actual price instead of an unhelpful
                // "priced from feed" with no figure attached.
                resolvedTariffId: conn.tariffId ?? resolvePartnerTariffId(conn, tariffs),
                publishedTariffId: resolveTariffId(conn),
                // A partner-supplied tariff_ids array wins over the linked
                // tariff in the feed, so the editor has to show when one is set.
                hasPartnerTariffIds: Array.isArray(N.parseJsonColumn(conn.tariffIdsJson))
                    && N.parseJsonColumn(conn.tariffIdsJson).length > 0
            }))
        })),

        tariffs: tariffs.map((t) => ({
            id: t.id,
            name: t.name,
            pricePerKwh: t.pricePerKwh,
            currency: t.currency,
            publicId: t.tariffUid || `tariff_${t.id}`
        })),

        compliance: auditLocation(location, { tariffIdResolver: resolveTariffId })
    });
});

exports.getLocationCompliance = asyncHandler(async (req, res) => {
    const locationId = parseInt(req.params.id, 10);
    if (Number.isNaN(locationId)) throw ApiError.badRequest('Invalid location ID.');

    const location = await prisma.location.findUnique({
        where: { id: locationId },
        include: LOCATION_INCLUDE
    });

    if (!location) throw ApiError.notFound('Location not found.');

    if (req.user.role !== 'SUPER_ADMIN' && location.companyId !== parseInt(req.user.companyId, 10)) {
        throw ApiError.forbidden();
    }

    const resolveTariffId = buildTariffIdResolver();

    return ok(res, {
        location: { id: location.id, name: location.name, is_approved: location.isApproved, publish: location.publish },
        compliance: auditLocation(location, { tariffIdResolver: resolveTariffId }),
        // The exact record this site would publish, so a host can see the
        // consequence of a fix without waiting for the next feed read.
        preview: serializeLocation(location, { onlyApprovedEvses: false, tariffIdResolver: resolveTariffId })
    });
});
