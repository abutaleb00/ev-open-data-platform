const prisma = require('../config/prisma');
const { touchCompany } = require('../utils/touchCompany');
const { getClientIp, safeJsonParse } = require('../core/http');
const { normalize: N } = require('../ocpi');

/**
 * Validates an operator-entered EVSE ID against the eMI3 format OCPI requires
 * ("GB*ABC*E12345" - letters, digits and * only). Rejecting here, with the
 * corrected value in the message, is deliberate: silently rewriting the ID
 * would desync it from whatever the operator's own OCPP backend calls the unit.
 *
 * @returns {null | { message: string, suggestion: string|null }}
 */
const validateEvseId = (hardwareId, location) => {
    const raw = N.str(hardwareId);
    if (!raw) return { message: 'A hardware ID is required.', suggestion: null };

    const suggestion = N.evseId(raw, {
        countryCode: location?.countryCode || 'GB',
        partyId: location?.partyId || 'CEV'
    });

    if (suggestion && raw === suggestion) return null;

    return {
        message: suggestion
            ? `"${raw}" is not a valid OCPI EVSE ID. It must look like GB*ABC*E12345 - no spaces or underscores. Suggested: ${suggestion}`
            : `"${raw}" cannot be turned into a valid OCPI EVSE ID. Use the form GB*ABC*E12345.`,
        suggestion
    };
};

// 1. GET ALL CHARGE POINTS (Supports role boundary guards, 1:1 OCPI pass-through parsing, and child connectors)
exports.getAllChargePoints = async (req, res) => {
    try {
        const { role, companyId } = req.user;
        const isSuperAdmin = role === 'SUPER_ADMIN';

        const chargePoints = await prisma.chargePoint.findMany({
            where: isSuperAdmin ? {} : {
                location: { companyId: parseInt(companyId, 10) }
            },
            include: {
                location: {
                    select: {
                        id: true,
                        locationUid: true,
                        name: true,
                        address: true,
                        city: true,
                        postcode: true,
                        countryCode: true,
                        partyId: true,
                        companyId: true,
                        company: { select: { id: true, name: true, operatorReferenceId: true } }
                    }
                },
                connectors: true
            },
            orderBy: { createdAt: 'desc' }
        });

        const mappedChargePoints = chargePoints.map((cp) => {
            const parsedDirections = safeJsonParse(cp.directions);
            const parsedStatusSchedule = safeJsonParse(cp.statusSchedule);
            const parsedEvseImages = safeJsonParse(cp.evseImages);

            return {
                id: cp.id,
                hardwareId: cp.hardwareId,
                // What the public feed actually publishes for this unit. When it
                // differs from hardwareId, the stored ID isn't eMI3-legal and the
                // portal flags it - see validateEvseId.
                publishedEvseId: N.evseId(cp.hardwareId || cp.evseUid, {
                    countryCode: cp.location?.countryCode,
                    partyId: cp.location?.partyId
                }),
                evseUid: cp.evseUid || `evse_${cp.id}`,
                status: cp.status || 'UNKNOWN',
                floorLevel: cp.floorLevel || '',
                physicalReference: cp.physicalReference || null,
                isApproved: cp.isApproved,
                createdAt: cp.createdAt,
                updatedAt: cp.updatedAt,

                // Spatial & Direction Attributes
                evseLatitude: cp.evseLatitude || cp.location?.latitude || null,
                evseLongitude: cp.evseLongitude || cp.location?.longitude || null,
                directions: Array.isArray(parsedDirections) ? parsedDirections : (parsedDirections ? [parsedDirections] : []),
                capabilities: cp.capabilities ? cp.capabilities.split(',').map(c => c.trim()) : [],
                parkingRestrictions: cp.parkingRestrictions ? cp.parkingRestrictions.split(',').map(p => p.trim()) : [],
                statusSchedule: parsedStatusSchedule,
                images: Array.isArray(parsedEvseImages) ? parsedEvseImages : [],

                // Parent Location Relation
                locationId: cp.locationId,
                locationName: cp.location?.name || 'Unknown Location',
                locationUid: cp.location?.locationUid || null,
                companyId: cp.location?.companyId || null,
                companyName: cp.location?.company?.name || 'Independent Operator',

                // Child Connectors
                connectorsCount: cp.connectors?.length || 0,
                connectors: (cp.connectors || []).map((conn) => ({
                    id: conn.id,
                    connectorUid: conn.connectorUid || `conn_${conn.id}`,
                    type: conn.type,
                    standard: conn.standard,
                    format: conn.format,
                    powerType: conn.powerType,
                    maxPowerKw: conn.maxPowerKw,
                    voltage: conn.voltage,
                    amperage: conn.amperage,
                    status: conn.status,
                    termsAndConditions: conn.termsAndConditions,
                    tariffIds: safeJsonParse(conn.tariffIdsJson) || []
                }))
            };
        });

        res.json({ success: true, data: mappedChargePoints });
    } catch (error) {
        console.error("Failed to query charge point registry:", error);
        res.status(500).json({ success: false, message: "Failed to fetch charge point registry nodes." });
    }
};

// 1b. GET ONE CHARGE POINT
// Backs the dedicated view/edit screens, so they fetch one record instead of
// pulling the whole registry and filtering it client-side.
exports.getChargePointById = async (req, res) => {
    try {
        const id = parseInt(req.params.id, 10);
        if (Number.isNaN(id)) {
            return res.status(400).json({ success: false, message: 'Invalid charge point ID.' });
        }

        const { role, companyId } = req.user;

        const cp = await prisma.chargePoint.findUnique({
            where: { id },
            include: {
                location: {
                    select: {
                        id: true, name: true, address: true, city: true, postcode: true,
                        latitude: true, longitude: true, countryCode: true, partyId: true,
                        companyId: true, isApproved: true, publish: true,
                        company: { select: { id: true, name: true, operatorReferenceId: true } }
                    }
                },
                media: { select: { id: true, url: true, type: true, category: true } },
                connectors: { include: { tariff: { select: { id: true, name: true, pricePerKwh: true, currency: true } } } }
            }
        });

        if (!cp) {
            return res.status(404).json({ success: false, message: 'Charge point not found.' });
        }

        if (role !== 'SUPER_ADMIN' && cp.location.companyId !== parseInt(companyId, 10)) {
            return res.status(403).json({ success: false, message: 'Forbidden: access denied.' });
        }

        return res.json({
            success: true,
            data: {
                id: cp.id,
                hardwareId: cp.hardwareId,
                publishedEvseId: N.evseId(cp.hardwareId || cp.evseUid, {
                    countryCode: cp.location?.countryCode,
                    partyId: cp.location?.partyId
                }),
                evseUid: cp.evseUid,
                status: cp.status,
                capabilities: (cp.capabilities || '').split(',').map((v) => v.trim()).filter(Boolean),
                parkingRestrictions: (cp.parkingRestrictions || '').split(',').map((v) => v.trim()).filter(Boolean),
                floorLevel: cp.floorLevel || '',
                physicalReference: cp.physicalReference || '',
                directions: safeJsonParse(cp.directions),
                images: N.imageList(safeJsonParse(cp.evseImages), 'CHARGER'),
                media: cp.media || [],
                evseLatitude: cp.evseLatitude,
                evseLongitude: cp.evseLongitude,
                isApproved: cp.isApproved,
                rejectionNote: cp.rejectionNote,
                createdAt: cp.createdAt,
                updatedAt: cp.updatedAt,

                locationId: cp.locationId,
                location: cp.location,
                companyName: cp.location?.company?.name || null,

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
                    termsAndConditions: conn.termsAndConditions,
                    tariff: conn.tariff,
                    tariffIds: safeJsonParse(conn.tariffIdsJson) || []
                }))
            }
        });
    } catch (error) {
        console.error('Get charge point error:', error);
        return res.status(500).json({ success: false, message: 'Failed to fetch that charge point.' });
    }
};

// 2. CREATE A NEW CHARGE POINT
exports.createChargePoint = async (req, res) => {
    try {
        const {
            hardwareId, locationId, status, floorLevel, evseUid,
            physicalReference, parkingRestrictions, capabilities,
            directions, evseLatitude, evseLongitude
        } = req.body;
        const { id: userId, role, companyId: userCompanyId } = req.user;
        const clientIp = getClientIp(req);

        const targetLocationId = parseInt(locationId, 10);
        if (isNaN(targetLocationId)) {
            return res.status(400).json({ success: false, message: "Valid parent locationId is required." });
        }

        // Security Check: Verify location tenancy
        const targetLocation = await prisma.location.findUnique({ where: { id: targetLocationId } });
        if (!targetLocation) {
            return res.status(404).json({ success: false, message: "Target location node not found." });
        }

        if (role !== 'SUPER_ADMIN' && targetLocation.companyId !== userCompanyId) {
            return res.status(403).json({ success: false, message: "Unauthorized: Target location belongs to a different network operator profile." });
        }

        // Reject an EVSE ID the feed would have to rewrite, rather than storing
        // one value and publishing another.
        const idProblem = validateEvseId(hardwareId, targetLocation);
        if (idProblem) {
            return res.status(400).json({
                success: false,
                message: idProblem.message,
                details: { field: 'hardwareId', suggestion: idProblem.suggestion }
            });
        }

        const chargePoint = await prisma.chargePoint.create({
            data: {
                hardwareId: N.str(hardwareId),
                locationId: targetLocationId,
                evseUid: N.idStr(evseUid, 36),
                // Coerced onto the OCPI vocabulary on the way in, so the portal
                // and the feed can never show different statuses for one unit.
                status: N.enumValue(status, 'EVSE_STATUS', 'UNKNOWN'),
                floorLevel: N.str(floorLevel, 4),
                physicalReference: N.idStr(physicalReference, 16),
                parkingRestrictions: N.enumList(parkingRestrictions, 'PARKING_RESTRICTIONS').join(',') || null,
                capabilities: N.enumList(capabilities, 'CAPABILITIES').join(',') || 'REMOTE_START_STOP_CAPABLE',
                directions: typeof directions === 'object' ? JSON.stringify(directions) : directions || null,
                evseLatitude: evseLatitude ? parseFloat(evseLatitude) : null,
                evseLongitude: evseLongitude ? parseFloat(evseLongitude) : null,
                // See locationController.createLocation for the moderation rationale.
                isApproved: role === 'SUPER_ADMIN'
            }
        });

        await prisma.auditLog.create({
            data: {
                action: 'CREATE',
                entity: 'CHARGE_POINT',
                entityId: chargePoint.id,
                details: `Created new OCPI compliant EVSE hardware node: "${hardwareId}" at floor context [${floorLevel || 'Ground'}]`,
                ipAddress: clientIp,
                userId: userId
            }
        });

        await touchCompany(targetLocation.companyId);

        res.status(201).json({ success: true, data: chargePoint });
    } catch (error) {
        console.error("Create charge point error:", error);
        res.status(500).json({ success: false, message: "Failed to provision new charge point asset mapping." });
    }
};

// 3. UPDATE AN EXISTING CHARGE POINT
exports.updateChargePoint = async (req, res) => {
    try {
        const { id } = req.params;
        const {
            hardwareId, locationId, status, isApproved, floorLevel, evseUid,
            physicalReference, parkingRestrictions, capabilities, directions,
            evseLatitude, evseLongitude
        } = req.body;
        const { id: userId, role, companyId: userCompanyId } = req.user;
        const clientIp = getClientIp(req);

        const parsedCpId = parseInt(id, 10);
        const existingCP = await prisma.chargePoint.findUnique({
            where: { id: parsedCpId },
            include: { location: true }
        });

        if (!existingCP) {
            return res.status(404).json({ success: false, message: "Target charge point hardware node not found." });
        }

        if (role !== 'SUPER_ADMIN' && existingCP.location.companyId !== userCompanyId) {
            return res.status(403).json({ success: false, message: "Unauthorized access or modification attempt to this asset index." });
        }

        if (hardwareId && hardwareId !== existingCP.hardwareId) {
            const idProblem = validateEvseId(hardwareId, existingCP.location);
            if (idProblem) {
                return res.status(400).json({
                    success: false,
                    message: idProblem.message,
                    details: { field: 'hardwareId', suggestion: idProblem.suggestion }
                });
            }
        }

        const updateData = {
            ...(hardwareId && { hardwareId: N.str(hardwareId) }),
            ...(evseUid !== undefined && { evseUid: N.idStr(evseUid, 36) }),
            ...(locationId && { locationId: parseInt(locationId, 10) }),
            ...(status && { status: N.enumValue(status, 'EVSE_STATUS', 'UNKNOWN') }),
            // Moderation approval is a Super Admin-only decision - see createChargePoint.
            ...(isApproved !== undefined && role === 'SUPER_ADMIN' && { isApproved: Boolean(isApproved) }),
            ...(floorLevel !== undefined && { floorLevel: N.str(floorLevel, 4) }),
            ...(physicalReference !== undefined && { physicalReference: N.idStr(physicalReference, 16) }),
            ...(parkingRestrictions !== undefined && { parkingRestrictions: N.enumList(parkingRestrictions, 'PARKING_RESTRICTIONS').join(',') }),
            ...(capabilities !== undefined && { capabilities: N.enumList(capabilities, 'CAPABILITIES').join(',') }),
            ...(directions !== undefined && { directions: typeof directions === 'object' ? JSON.stringify(directions) : directions }),
            ...(evseLatitude !== undefined && { evseLatitude: parseFloat(evseLatitude) }),
            ...(evseLongitude !== undefined && { evseLongitude: parseFloat(evseLongitude) })
        };

        const chargePoint = await prisma.chargePoint.update({
            where: { id: parsedCpId },
            data: updateData
        });

        await prisma.auditLog.create({
            data: {
                action: 'UPDATE',
                entity: 'CHARGE_POINT',
                entityId: chargePoint.id,
                details: `Updated charge point configuration data matrices for: "${chargePoint.hardwareId}"`,
                ipAddress: clientIp,
                userId: userId
            }
        });

        await touchCompany(existingCP.location.companyId);

        res.json({ success: true, data: chargePoint });
    } catch (error) {
        console.error("Update charge point error:", error);
        res.status(500).json({ success: false, message: "Failed to compile updates to target asset profile configuration." });
    }
};

// 4. DELETE A CHARGE POINT (Transactional Cascading Purge)
exports.deleteChargePoint = async (req, res) => {
    try {
        const { id } = req.params;
        const { id: userId, role, companyId: userCompanyId } = req.user;
        const parsedCpId = parseInt(id, 10);
        const clientIp = getClientIp(req);

        const cpToDelete = await prisma.chargePoint.findUnique({
            where: { id: parsedCpId },
            include: { location: true }
        });

        if (!cpToDelete) {
            return res.status(404).json({ success: false, message: "Target entity reference trace not found." });
        }

        if (role !== 'SUPER_ADMIN' && cpToDelete.location.companyId !== userCompanyId) {
            return res.status(403).json({ success: false, message: "Unauthorized to invoke deletion sequences on this asset container." });
        }

        // Execute Cascading Purge Transaction
        await prisma.$transaction(async (tx) => {
            const connectors = await tx.connector.findMany({
                where: { chargePointId: parsedCpId },
                select: { id: true }
            });
            const connectorIds = connectors.map(c => c.id);

            if (connectorIds.length > 0) {
                await tx.session.deleteMany({ where: { connectorId: { in: connectorIds } } });
                await tx.connector.deleteMany({ where: { chargePointId: parsedCpId } });
            }

            await tx.media.deleteMany({ where: { chargePointId: parsedCpId } });
            await tx.chargePoint.delete({ where: { id: parsedCpId } });
        });

        await prisma.auditLog.create({
            data: {
                action: 'DELETE',
                entity: 'CHARGE_POINT',
                entityId: parsedCpId,
                details: `Permanently unmapped and dropped charge point node: "${cpToDelete.hardwareId}"`,
                ipAddress: clientIp,
                userId: userId
            }
        });

        await touchCompany(cpToDelete.location.companyId);

        res.json({ success: true, message: "Hardware tracking point unmapped successfully." });
    } catch (error) {
        console.error("Delete charge point error:", error);
        res.status(500).json({ success: false, message: "Failed to execute deletion cycle." });
    }
};