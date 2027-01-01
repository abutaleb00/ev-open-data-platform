const prisma = require('../config/prisma');
const { touchCompany } = require('../utils/touchCompany');
const { getClientIp, safeJsonParse } = require('../core/http');
const { normalize: N } = require('../ocpi');

/**
 * Tariffs are per-company. Attaching one from another operator would publish a
 * price that isn't theirs and leak the tariff's existence across the tenant
 * boundary, so the link is checked against the connector's owning company
 * rather than trusted from the request body.
 *
 * @returns {null | string} an error message, or null when the link is allowed.
 */
const checkTariffOwnership = async (tariffId, companyId) => {
    if (tariffId === null || tariffId === undefined || tariffId === '') return null;

    const parsed = parseInt(tariffId, 10);
    if (Number.isNaN(parsed)) return 'Invalid tariff ID.';

    const tariff = await prisma.tariff.findUnique({
        where: { id: parsed },
        select: { companyId: true }
    });

    if (!tariff) return 'That tariff does not exist.';
    if (tariff.companyId !== companyId) return 'That tariff belongs to a different operator.';
    return null;
};

/** Derives the coarse AC/DC column from the OCPI power type. */
const acOrDc = (powerType) => (powerType === 'DC' ? 'DC' : 'AC');

// 1. GET ALL CONNECTORS (Supports Role Boundaries, OCPI 1:1 Pass-Through Mapping, & Tariff Metadata)
exports.getAllConnectors = async (req, res) => {
    try {
        const { role, companyId } = req.user;
        const isSuperAdmin = role === 'SUPER_ADMIN';

        const connectors = await prisma.connector.findMany({
            where: isSuperAdmin ? {} : {
                chargePoint: {
                    location: { companyId: parseInt(companyId, 10) }
                }
            },
            include: {
                chargePoint: {
                    select: {
                        id: true,
                        hardwareId: true,
                        evseUid: true,
                        location: {
                            select: {
                                id: true,
                                name: true,
                                locationUid: true,
                                company: { select: { id: true, name: true, operatorReferenceId: true } }
                            }
                        }
                    }
                },
                tariff: {
                    select: { id: true, name: true, pricePerKwh: true, currency: true }
                }
            },
            orderBy: { id: 'desc' }
        });

        const mappedConnectors = connectors.map((conn) => {
            const parsedTariffIds = safeJsonParse(conn.tariffIdsJson);

            return {
                id: conn.id,
                connectorUid: conn.connectorUid || `conn_${conn.id}`,
                type: conn.type,
                standard: conn.standard || 'IEC_62196_T2',
                format: conn.format || 'SOCKET',
                powerType: conn.powerType || 'AC_3_PHASE',
                maxPowerKw: conn.maxPowerKw,
                voltage: conn.voltage,
                amperage: conn.amperage,
                status: conn.status || 'AVAILABLE',
                termsAndConditions: conn.termsAndConditions || '',
                tariffIds: Array.isArray(parsedTariffIds) ? parsedTariffIds : [],
                createdAt: conn.createdAt,
                updatedAt: conn.updatedAt,

                // Parent Charge Point & Location Context
                chargePointId: conn.chargePointId,
                hardwareId: conn.chargePoint?.hardwareId || 'Unknown EVSE',
                evseUid: conn.chargePoint?.evseUid || null,
                locationId: conn.chargePoint?.location?.id || null,
                locationName: conn.chargePoint?.location?.name || 'Unknown Location',
                locationUid: conn.chargePoint?.location?.locationUid || null,
                companyId: conn.chargePoint?.location?.company?.id || null,
                companyName: conn.chargePoint?.location?.company?.name || 'Independent Operator',

                // Direct Relational Tariff Reference
                tariffId: conn.tariffId,
                tariff: conn.tariff || null
            };
        });

        res.json({ success: true, data: mappedConnectors });
    } catch (error) {
        console.error("Failed to query connectors matrix:", error);
        res.status(500).json({ success: false, message: "Failed to fetch connectors registry matrix." });
    }
};

// 1b. GET ONE CONNECTOR
// Backs the dedicated view/edit screens. Includes the charging history summary,
// because that is what decides whether the connector can be deleted at all.
exports.getConnectorById = async (req, res) => {
    try {
        const id = parseInt(req.params.id, 10);
        if (Number.isNaN(id)) {
            return res.status(400).json({ success: false, message: 'Invalid connector ID.' });
        }

        const { role, companyId } = req.user;

        const conn = await prisma.connector.findUnique({
            where: { id },
            include: {
                tariff: { select: { id: true, name: true, pricePerKwh: true, currency: true, tariffUid: true } },
                chargePoint: {
                    select: {
                        id: true, hardwareId: true, evseUid: true, status: true, isApproved: true,
                        location: {
                            select: {
                                id: true, name: true, address: true, city: true, postcode: true,
                                companyId: true, isApproved: true, publish: true,
                                company: { select: { id: true, name: true } }
                            }
                        }
                    }
                },
                sessions: {
                    select: { id: true, startTime: true, endTime: true, kwhConsumed: true, totalCost: true, status: true },
                    orderBy: { startTime: 'desc' },
                    take: 5
                }
            }
        });

        if (!conn) {
            return res.status(404).json({ success: false, message: 'Connector not found.' });
        }

        if (role !== 'SUPER_ADMIN' && conn.chargePoint.location.companyId !== parseInt(companyId, 10)) {
            return res.status(403).json({ success: false, message: 'Forbidden: access denied.' });
        }

        const sessionCount = await prisma.session.count({ where: { connectorId: id } });
        const powerType = conn.powerType;

        // A partner sync supplies tariff_ids as opaque UIDs. Resolve them to the
        // operator's real tariffs so the portal can show a name and a price
        // instead of a row of UUIDs the reader can do nothing with. Scoped to
        // the owning company - a UID must never resolve across tenants.
        const rawTariffIds = safeJsonParse(conn.tariffIdsJson) || [];
        const wantedUids = rawTariffIds.map((t) => String(t).trim()).filter(Boolean);
        const referencedTariffs = wantedUids.length
            ? await prisma.tariff.findMany({
                where: {
                    companyId: conn.chargePoint?.location?.companyId,
                    tariffUid: { in: wantedUids }
                },
                select: { id: true, tariffUid: true, name: true, pricePerKwh: true, currency: true }
            })
            : [];

        // Report them in the payload's own order, and say which didn't resolve.
        const tariffByUid = new Map(referencedTariffs.map((t) => [t.tariffUid, t]));
        const resolvedTariffs = wantedUids.map((uid) => tariffByUid.get(uid)).filter(Boolean);
        const unresolvedTariffIds = wantedUids.filter((uid) => !tariffByUid.has(uid));

        return res.json({
            success: true,
            data: {
                id: conn.id,
                connectorUid: conn.connectorUid,
                type: conn.type,
                standard: conn.standard,
                format: conn.format,
                powerType,
                status: conn.status,
                maxVoltage: conn.voltage,
                maxAmperage: conn.amperage,
                storedMaxPowerKw: conn.maxPowerKw,
                maxElectricPower: N.maxElectricPower(conn.maxPowerKw, {
                    voltage: N.maxVoltage(conn.voltage, powerType),
                    amperage: conn.amperage,
                    powerType
                }),
                termsAndConditions: conn.termsAndConditions,
                tariffId: conn.tariffId,
                // Prefer the relational link; fall back to the first tariff the
                // synced ids resolved to, so a partner-synced connector still
                // reports a price rather than looking unpriced.
                tariff: conn.tariff || resolvedTariffs[0] || null,
                tariffIds: rawTariffIds,
                referencedTariffs: resolvedTariffs,
                unresolvedTariffIds,

                chargePointId: conn.chargePointId,
                chargePoint: conn.chargePoint,
                locationId: conn.chargePoint?.location?.id || null,
                locationName: conn.chargePoint?.location?.name || null,
                companyName: conn.chargePoint?.location?.company?.name || null,

                // A connector with real sessions must never be deleted - the
                // cascade refuses it, so the UI needs to know up front.
                sessionCount,
                canDelete: sessionCount === 0,
                recentSessions: conn.sessions || []
            }
        });
    } catch (error) {
        console.error('Get connector error:', error);
        return res.status(500).json({ success: false, message: 'Failed to fetch that connector.' });
    }
};

// 2. CREATE A NEW CONNECTOR
exports.createConnector = async (req, res) => {
    try {
        const {
            type, maxPowerKw, status, chargePointId, tariffId,
            standard, format, powerType, voltage, amperage,
            connectorUid, termsAndConditions, tariffIds
        } = req.body;
        const { id: userId, role, companyId: userCompanyId } = req.user;
        const clientIp = getClientIp(req);

        const targetCpId = parseInt(chargePointId, 10);
        if (isNaN(targetCpId)) {
            return res.status(400).json({ success: false, message: "Valid chargePointId is required." });
        }

        // Security Check: Verify Charge Point ownership
        const targetCP = await prisma.chargePoint.findUnique({
            where: { id: targetCpId },
            include: { location: true }
        });

        if (!targetCP) {
            return res.status(404).json({ success: false, message: "Target charge point hardware node not found." });
        }

        if (role !== 'SUPER_ADMIN' && targetCP.location.companyId !== userCompanyId) {
            return res.status(403).json({ success: false, message: "Unauthorized: Targeted charge point hardware node belongs to a different network tenancy." });
        }

        const tariffError = await checkTariffOwnership(tariffId, targetCP.location.companyId);
        if (tariffError) {
            return res.status(403).json({ success: false, message: tariffError });
        }

        // Coerced onto the OCPI vocabulary on the way in. max_voltage is stored
        // line-to-neutral (a 400 V three-phase supply becomes 230 V), and the kW
        // figure is reconciled against V x A x phases so a unit mix-up can't
        // publish a 5 MW lamp post - see src/ocpi/normalize.js.
        const resolvedPowerType = N.enumValue(powerType, 'POWER_TYPES', 'AC_3_PHASE');
        const resolvedVoltage = N.maxVoltage(voltage, resolvedPowerType);
        const resolvedAmperage = N.maxAmperage(amperage);
        const watts = N.maxElectricPower(maxPowerKw, {
            voltage: resolvedVoltage,
            amperage: resolvedAmperage,
            powerType: resolvedPowerType
        });

        const connector = await prisma.connector.create({
            data: {
                type: type || acOrDc(resolvedPowerType),
                maxPowerKw: watts !== null ? watts / 1000 : 22.0,
                status: N.enumValue(status, 'EVSE_STATUS', 'AVAILABLE'),
                chargePointId: targetCpId,
                connectorUid: N.idStr(connectorUid, 36),
                ...(tariffId && { tariffId: parseInt(tariffId, 10) }),

                standard: N.enumValue(standard, 'CONNECTOR_STANDARDS', 'IEC_62196_T2'),
                format: N.enumValue(format, 'CONNECTOR_FORMATS', 'SOCKET'),
                powerType: resolvedPowerType,
                voltage: resolvedVoltage,
                amperage: resolvedAmperage,
                // Must be a URL or nothing - free text here is a schema violation.
                termsAndConditions: N.url(termsAndConditions),
                tariffIdsJson: Array.isArray(tariffIds) ? JSON.stringify(tariffIds) : (tariffIds ? JSON.stringify([tariffIds]) : null)
            }
        });

        await prisma.auditLog.create({
            data: {
                action: 'CREATE',
                entity: 'CONNECTOR',
                entityId: connector.id,
                details: `Created OCPI compliant connector (ID: ${connector.id}): Standard [${connector.standard}], Format [${connector.format}], Capacity [${maxPowerKw}kW].`,
                ipAddress: clientIp,
                userId: userId
            }
        });

        await touchCompany(targetCP.location.companyId);

        res.status(201).json({ success: true, data: connector });
    } catch (error) {
        console.error("Create connector error:", error);
        res.status(500).json({ success: false, message: "Failed to provision new hardware connector endpoint." });
    }
};

// 3. UPDATE AN EXISTING CONNECTOR
exports.updateConnector = async (req, res) => {
    try {
        const { id } = req.params;
        const {
            type, maxPowerKw, status, tariffId,
            standard, format, powerType, voltage, amperage,
            connectorUid, termsAndConditions, tariffIds
        } = req.body;
        const { id: userId, role, companyId: userCompanyId } = req.user;
        const clientIp = getClientIp(req);

        const parsedConnId = parseInt(id, 10);
        const existingConnector = await prisma.connector.findUnique({
            where: { id: parsedConnId },
            include: { chargePoint: { include: { location: true } } }
        });

        if (!existingConnector) {
            return res.status(404).json({ success: false, message: "Target connector endpoint item not found." });
        }

        if (role !== 'SUPER_ADMIN' && existingConnector.chargePoint.location.companyId !== userCompanyId) {
            return res.status(403).json({ success: false, message: "Unauthorized access or modification sequence violation to this asset tracker." });
        }

        const tariffError = await checkTariffOwnership(tariffId, existingConnector.chargePoint.location.companyId);
        if (tariffError) {
            return res.status(403).json({ success: false, message: tariffError });
        }

        // Electrical values are interdependent, so they are resolved together
        // against the record's current state rather than field by field - a
        // payload that changes only the power type still has to re-derive the
        // line-to-neutral voltage and the watt figure from it.
        const resolvedPowerType = powerType
            ? N.enumValue(powerType, 'POWER_TYPES', existingConnector.powerType)
            : existingConnector.powerType;
        const resolvedVoltage = voltage !== undefined
            ? N.maxVoltage(voltage, resolvedPowerType)
            : N.maxVoltage(existingConnector.voltage, resolvedPowerType);
        const resolvedAmperage = amperage !== undefined
            ? N.maxAmperage(amperage)
            : existingConnector.amperage;

        const touchesElectrical =
            maxPowerKw !== undefined || voltage !== undefined || amperage !== undefined || powerType !== undefined;

        const watts = touchesElectrical
            ? N.maxElectricPower(maxPowerKw !== undefined ? maxPowerKw : existingConnector.maxPowerKw, {
                voltage: resolvedVoltage,
                amperage: resolvedAmperage,
                powerType: resolvedPowerType
            })
            : null;

        const updateData = {
            ...(type && { type }),
            ...(touchesElectrical && {
                powerType: resolvedPowerType,
                voltage: resolvedVoltage,
                amperage: resolvedAmperage,
                ...(watts !== null && { maxPowerKw: watts / 1000 })
            }),
            ...(status && { status: N.enumValue(status, 'EVSE_STATUS', 'UNKNOWN') }),
            ...(tariffId !== undefined && { tariffId: tariffId ? parseInt(tariffId, 10) : null }),
            ...(connectorUid !== undefined && { connectorUid: N.idStr(connectorUid, 36) }),
            ...(standard && { standard: N.enumValue(standard, 'CONNECTOR_STANDARDS', 'IEC_62196_T2') }),
            ...(format && { format: N.enumValue(format, 'CONNECTOR_FORMATS', 'SOCKET') }),
            ...(termsAndConditions !== undefined && { termsAndConditions: N.url(termsAndConditions) }),
            ...(tariffIds !== undefined && { tariffIdsJson: Array.isArray(tariffIds) ? JSON.stringify(tariffIds) : JSON.stringify([tariffIds]) })
        };

        const connector = await prisma.connector.update({
            where: { id: parsedConnId },
            data: updateData
        });

        await prisma.auditLog.create({
            data: {
                action: 'UPDATE',
                entity: 'CONNECTOR',
                entityId: connector.id,
                details: `Updated compliance configurations for Connector Plug ID: ${connector.id}`,
                ipAddress: clientIp,
                userId: userId
            }
        });

        await touchCompany(existingConnector.chargePoint.location.companyId);

        res.json({ success: true, data: connector });
    } catch (error) {
        console.error("Update connector error:", error);
        res.status(500).json({ success: false, message: "Failed to synchronize changes to target hardware connector plug." });
    }
};

// 4. DELETE A CONNECTOR (Transactional Cascading Purge)
exports.deleteConnector = async (req, res) => {
    try {
        const { id } = req.params;
        const { id: userId, role, companyId: userCompanyId } = req.user;
        const parsedConnId = parseInt(id, 10);
        const clientIp = getClientIp(req);

        const connectorToDelete = await prisma.connector.findUnique({
            where: { id: parsedConnId },
            include: { chargePoint: { include: { location: true } } }
        });

        if (!connectorToDelete) {
            return res.status(404).json({ success: false, message: "Target connector entity not found." });
        }

        if (role !== 'SUPER_ADMIN' && connectorToDelete.chargePoint.location.companyId !== userCompanyId) {
            return res.status(403).json({ success: false, message: "Unauthorized execution attempt on this connector resource." });
        }

        // Execute Cascading Transaction to wipe dependent sessions first
        await prisma.$transaction(async (tx) => {
            await tx.session.deleteMany({ where: { connectorId: parsedConnId } });
            await tx.connector.delete({ where: { id: parsedConnId } });
        });

        await prisma.auditLog.create({
            data: {
                action: 'DELETE',
                entity: 'CONNECTOR',
                entityId: parsedConnId,
                details: `Permanently dropped ${connectorToDelete.type} connector node (Plug ID: ${parsedConnId})`,
                ipAddress: clientIp,
                userId: userId
            }
        });

        await touchCompany(connectorToDelete.chargePoint.location.companyId);

        res.json({ success: true, message: "Connector node dropped successfully." });
    } catch (error) {
        console.error("Delete connector error:", error);
        res.status(500).json({ success: false, message: "Failed to execute absolute deletion cycle." });
    }
};