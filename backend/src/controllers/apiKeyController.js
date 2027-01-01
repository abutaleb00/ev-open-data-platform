// Partner API key lifecycle.
//
// Keys are stored twice (see src/utils/apiKeyHash.js and CLAUDE.md):
//   key          - one-way HMAC, used only for the indexed auth lookup
//   encryptedKey - reversible AES-256-GCM copy, so an authorised viewer can
//                  recover the raw value again at any time
//
// The encrypted blob itself is never returned; only its decrypted value, or
// null for legacy rows that predate the column and cannot be recovered.

const crypto = require('crypto');
const prisma = require('../config/prisma');
const asyncHandler = require('../core/asyncHandler');
const ApiError = require('../core/ApiError');
const { ok, created } = require('../core/respond');
const audit = require('../core/audit');
const { hashApiKey, encryptApiKey, decryptApiKey } = require('../utils/apiKeyHash');

exports.getCompanyKeys = asyncHandler(async (req, res) => {
    const { role, companyId } = req.user;

    let where = {};
    if (role !== 'SUPER_ADMIN') {
        if (!companyId) throw ApiError.badRequest('This account is not bound to a company profile.');
        where = { companyId: parseInt(companyId, 10) };
    }

    const keys = await prisma.apiKey.findMany({
        where,
        include: { company: { select: { id: true, name: true } } },
        orderBy: { createdAt: 'desc' }
    });

    const data = keys.map(({ key, encryptedKey, ...rest }) => ({
        ...rest,
        key: decryptApiKey(encryptedKey),
        // Tells the portal to offer "revoke and regenerate" rather than "copy".
        isRecoverable: Boolean(encryptedKey)
    }));

    return ok(res, data);
});

exports.generateApiKey = asyncHandler(async (req, res) => {
    const { name, companyId: requestedCompanyId, isMaster } = req.body;
    const { companyId, role } = req.user;

    const targetCompanyId =
        role === 'SUPER_ADMIN'
            ? (requestedCompanyId ? parseInt(requestedCompanyId, 10) : null)
            : (companyId ? parseInt(companyId, 10) : null);

    if (!targetCompanyId || Number.isNaN(targetCompanyId)) {
        throw ApiError.badRequest('A valid target company must be specified.');
    }

    const label = String(name || '').trim();
    if (!label) throw ApiError.badRequest('A name for the key is required.');

    const company = await prisma.company.findUnique({
        where: { id: targetCompanyId },
        select: { id: true, name: true }
    });
    if (!company) throw ApiError.notFound('Target company not found.');

    // Master/aggregator keys can create and overwrite ANY operator's data via
    // the sync endpoints, so only a Super Admin may grant the flag.
    const grantMaster = role === 'SUPER_ADMIN' && (isMaster === true || isMaster === 'true');

    const rawKey = `ev_live_${crypto.randomBytes(24).toString('hex')}`;

    const record = await prisma.apiKey.create({
        data: {
            key: hashApiKey(rawKey),
            encryptedKey: encryptApiKey(rawKey),
            name: label,
            companyId: targetCompanyId,
            isMaster: grantMaster
        }
    });

    await audit.record(req, {
        action: 'CREATE',
        entity: 'API_KEY',
        entityId: record.id,
        details: `Generated API key "${label}" for ${company.name}${grantMaster ? ' (master/aggregator)' : ''}`
    });

    const { encryptedKey, key, ...safeRecord } = record;
    return created(res, { ...safeRecord, key: rawKey, isRecoverable: true }, 'API key generated successfully.');
});

exports.updateApiKeyFlags = asyncHandler(async (req, res) => {
    const { role } = req.user;
    const keyId = parseInt(req.params.id, 10);
    const { isMaster } = req.body;

    if (role !== 'SUPER_ADMIN') {
        throw ApiError.forbidden('Only a Super Admin may grant or revoke master-key sync privileges.');
    }
    if (Number.isNaN(keyId)) throw ApiError.badRequest('Invalid key ID.');

    const existing = await prisma.apiKey.findUnique({ where: { id: keyId } });
    if (!existing) throw ApiError.notFound('API key not found.');

    const updated = await prisma.apiKey.update({
        where: { id: keyId },
        data: { isMaster: isMaster === true || isMaster === 'true' }
    });

    await audit.record(req, {
        action: 'UPDATE',
        entity: 'API_KEY',
        entityId: keyId,
        details: `${updated.isMaster ? 'Granted' : 'Revoked'} master-key sync privilege on "${existing.name}"`
    });

    const { key, encryptedKey, ...sanitized } = updated;
    return ok(res, sanitized, 'API key updated successfully.');
});

exports.revokeApiKey = asyncHandler(async (req, res) => {
    const { role, companyId } = req.user;
    const keyId = parseInt(req.params.id, 10);

    if (Number.isNaN(keyId)) throw ApiError.badRequest('Invalid key ID.');

    const existing = await prisma.apiKey.findUnique({ where: { id: keyId } });
    if (!existing) throw ApiError.notFound('API key not found.');

    if (role !== 'SUPER_ADMIN' && existing.companyId !== parseInt(companyId, 10)) {
        throw ApiError.forbidden('This key does not belong to your company.');
    }

    await prisma.apiKey.update({ where: { id: keyId }, data: { isActive: false } });

    await audit.record(req, {
        action: 'UPDATE',
        entity: 'API_KEY',
        entityId: keyId,
        details: `Revoked API key "${existing.name}"`
    });

    return ok(res, null, 'API key revoked successfully.');
});
