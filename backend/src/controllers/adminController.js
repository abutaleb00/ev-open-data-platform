const crypto = require('crypto');
const bcrypt = require('bcryptjs');
const prisma = require('../config/prisma');
const { refreshRateLimitCache } = require('../middlewares/requestTracker');
const { getClientIp } = require('../core/http');
const audit = require('../core/audit');

// 1. Update Company Status (Activate / Suspend)
exports.updateCompanyStatus = async (req, res) => {
    try {
        const { id } = req.params;
        const { status } = req.body; // "ACTIVE", "SUSPENDED"
        const adminId = req.user.id;
        const companyIdInt = parseInt(id, 10);
        const clientIp = getClientIp(req);

        if (!['ACTIVE', 'SUSPENDED'].includes(status)) {
            return res.status(400).json({ success: false, message: "Invalid status state value." });
        }

        // Execute changes inside an atomic transaction block
        const result = await prisma.$transaction(async (tx) => {
            const company = await tx.company.update({
                where: { id: companyIdInt },
                data: { status }
            });

            let detailsMessage = `Super Admin changed company "${company.name}" status to ${status}.`;

            if (status === 'ACTIVE') {
                const updateUsers = await tx.user.updateMany({
                    where: {
                        companyId: companyIdInt,
                        role: 'COMPANY_ADMIN',
                        isActivated: false
                    },
                    data: {
                        isActivated: true,
                        status: 'ACTIVE'
                    }
                });

                if (updateUsers.count > 0) {
                    detailsMessage += ` Cascaded auto-activation over ${updateUsers.count} nested company administrator accounts.`;
                }
            } else if (status === 'SUSPENDED') {
                await tx.user.updateMany({
                    where: { companyId: companyIdInt },
                    data: { status: 'SUSPENDED' }
                });
                detailsMessage += " Suspended status cascaded across all nested user profiles.";
            }

            return { company, detailsMessage };
        });

        await prisma.auditLog.create({
            data: {
                action: 'UPDATE',
                entity: 'COMPANY_STATUS',
                entityId: result.company.id,
                details: result.detailsMessage,
                ipAddress: clientIp,
                userId: adminId
            }
        });

        res.json({
            success: true,
            message: `Company state successfully updated to ${status}. Actions synchronized.`,
            data: result.company
        });
    } catch (error) {
        console.error("Administrative company status mutation failed:", error);
        res.status(500).json({ success: false, message: "Failed to update company control state." });
    }
};

// 2. Update User Account Control Status
// Full user edit, Super-Admin only (the whole router is role-locked above).
//
// Deliberately narrow about two things, because both are ways to lock the
// platform out of itself:
//   - an admin may not change their OWN role or status, which is how you
//     demote the last Super Admin or suspend the account you are using;
//   - the last remaining active Super Admin cannot be demoted or suspended by
//     anyone, or nobody can administer the platform afterwards.
//
// Everything that does change is written to the audit log as a field-level
// before/after diff. Passwords are not touched here - that is resetUserPassword,
// which deliberately keeps the generated value out of the audit trail.
const EDITABLE_ROLES = ['SUPER_ADMIN', 'COMPANY_ADMIN', 'STAFF'];
const EDITABLE_STATUSES = ['ACTIVE', 'SUSPENDED', 'DISABLED'];

exports.updateUser = async (req, res) => {
    try {
        const id = parseInt(req.params.id, 10);
        if (Number.isNaN(id)) {
            return res.status(400).json({ success: false, message: 'Invalid user ID.' });
        }

        const adminId = req.user.id;

        const target = await prisma.user.findUnique({ where: { id } });
        if (!target) {
            return res.status(404).json({ success: false, message: 'User not found.' });
        }

        const { name, email, phoneNumber, locationStr, role, status, isActivated, companyId } = req.body;
        const isSelf = target.id === adminId;

        if (role !== undefined && !EDITABLE_ROLES.includes(role)) {
            return res.status(400).json({ success: false, message: 'Unknown role.' });
        }
        if (status !== undefined && !EDITABLE_STATUSES.includes(status)) {
            return res.status(400).json({ success: false, message: 'Unknown status.' });
        }

        // Guard 1: no changing your own role or whether you are still allowed in.
        if (isSelf && role !== undefined && role !== target.role) {
            return res.status(400).json({
                success: false,
                message: 'You cannot change your own role. Ask another Super Admin to do it.'
            });
        }
        if (isSelf && status !== undefined && status !== target.status) {
            return res.status(400).json({
                success: false,
                message: 'You cannot change your own status. Ask another Super Admin to do it.'
            });
        }

        // Guard 2: never leave the platform with no usable Super Admin.
        const demoting = role !== undefined && role !== 'SUPER_ADMIN' && target.role === 'SUPER_ADMIN';
        const disabling = (status !== undefined && status !== 'ACTIVE' && target.status === 'ACTIVE')
            || (isActivated === false && target.isActivated === true);

        if (target.role === 'SUPER_ADMIN' && (demoting || disabling)) {
            const otherUsableAdmins = await prisma.user.count({
                where: {
                    id: { not: target.id },
                    role: 'SUPER_ADMIN',
                    status: 'ACTIVE',
                    isActivated: true
                }
            });
            if (otherUsableAdmins === 0) {
                return res.status(400).json({
                    success: false,
                    message: 'This is the last active Super Admin. Promote another account first, or nobody can administer the platform.'
                });
            }
        }

        // Email is unique platform-wide; report the clash rather than letting
        // Prisma throw a P2002 the client can't interpret.
        const nextEmail = typeof email === 'string' ? email.trim().toLowerCase() : undefined;
        if (nextEmail && nextEmail !== target.email) {
            const clash = await prisma.user.findUnique({ where: { email: nextEmail } });
            if (clash) {
                return res.status(409).json({ success: false, message: 'Another account already uses that email address.' });
            }
        }

        const data = {};
        if (name !== undefined) data.name = String(name).trim() || null;
        if (nextEmail !== undefined) data.email = nextEmail;
        if (phoneNumber !== undefined) data.phoneNumber = String(phoneNumber).trim() || null;
        if (locationStr !== undefined) data.locationStr = String(locationStr).trim() || null;
        if (role !== undefined) data.role = role;
        if (status !== undefined) data.status = status;
        if (isActivated !== undefined) data.isActivated = Boolean(isActivated);
        if (companyId !== undefined) {
            data.companyId = companyId === null || companyId === '' ? null : parseInt(companyId, 10);
            if (data.companyId !== null && Number.isNaN(data.companyId)) {
                return res.status(400).json({ success: false, message: 'Invalid company.' });
            }
            if (data.companyId !== null) {
                const company = await prisma.company.findUnique({ where: { id: data.companyId } });
                if (!company) {
                    return res.status(400).json({ success: false, message: 'That operator does not exist.' });
                }
            }
        }

        // Only report what genuinely changed, so the audit trail isn't padded
        // with fields the form happened to resubmit unchanged.
        const changes = Object.entries(data)
            .filter(([field, value]) => target[field] !== value)
            .map(([field, value]) => `${field}: ${JSON.stringify(target[field])} -> ${JSON.stringify(value)}`);

        if (changes.length === 0) {
            return res.json({ success: true, message: 'Nothing to change.', data: null });
        }

        const updated = await prisma.user.update({
            where: { id },
            data,
            select: {
                id: true, email: true, name: true, phoneNumber: true, locationStr: true,
                role: true, status: true, isActivated: true, companyId: true
            }
        });

        // Through the shared writer: an audit failure must never fail the
        // update it is recording (src/core/audit.js swallows its own errors).
        await audit.record(req, {
            action: 'UPDATE',
            entity: 'USER',
            entityId: updated.id,
            details: `Super Admin updated "${target.email}" - ${changes.join('; ')}.`
        });

        return res.json({
            success: true,
            message: 'User updated.',
            data: updated,
            changed: changes.length
        });
    } catch (error) {
        console.error('Administrative user update failed:', error);
        return res.status(500).json({ success: false, message: 'Failed to update that user.' });
    }
};

exports.updateUserStatus = async (req, res) => {
    try {
        const { id } = req.params;
        const { status } = req.body; // "ACTIVE", "SUSPENDED", "DISABLED"
        const adminId = req.user.id;
        const clientIp = getClientIp(req);

        if (!['ACTIVE', 'SUSPENDED', 'DISABLED'].includes(status)) {
            return res.status(400).json({ success: false, message: "Invalid user status configuration state." });
        }

        const extraDataUpdate = status === 'ACTIVE' ? { isActivated: true } : {};

        const updatedUser = await prisma.user.update({
            where: { id: parseInt(id, 10) },
            data: { status, ...extraDataUpdate },
            select: { id: true, email: true, name: true, status: true, role: true, isActivated: true }
        });

        await prisma.auditLog.create({
            data: {
                action: 'UPDATE',
                entity: 'USER_STATUS',
                entityId: updatedUser.id,
                details: `Administrative status alteration on user "${updatedUser.email}" configured to ${status}. (Activation Status: ${updatedUser.isActivated})`,
                ipAddress: clientIp,
                userId: adminId
            }
        });

        res.json({ success: true, message: `User status parameters successfully updated to ${status}.`, data: updatedUser });
    } catch (error) {
        console.error("Administrative user status mutation failed:", error);
        res.status(500).json({ success: false, message: "Failed to apply user state modification." });
    }
};

// 2a. GET ONE USER, with the context an administrator actually needs to act on
// them: who they belong to, whether they can currently sign in, when they last
// did, and what they have been changing.
exports.getUserById = async (req, res) => {
    try {
        const id = parseInt(req.params.id, 10);
        if (Number.isNaN(id)) {
            return res.status(400).json({ success: false, message: 'Invalid user ID.' });
        }

        const user = await prisma.user.findUnique({
            where: { id },
            select: {
                id: true, email: true, name: true, phoneNumber: true, avatarUrl: true,
                locationStr: true, role: true, isActivated: true, status: true,
                createdAt: true, companyId: true,
                company: {
                    select: {
                        id: true, name: true, status: true, contactEmail: true,
                        operatorReferenceId: true,
                        _count: { select: { locations: true, users: true } }
                    }
                }
            }
        });

        if (!user) {
            return res.status(404).json({ success: false, message: 'User not found.' });
        }

        const [recentActivity, totalActions, lastLogin] = await prisma.$transaction([
            prisma.auditLog.findMany({
                where: { userId: id },
                orderBy: { timestamp: 'desc' },
                take: 15,
                select: { id: true, action: true, entity: true, entityId: true, details: true, ipAddress: true, timestamp: true }
            }),
            prisma.auditLog.count({ where: { userId: id } }),
            prisma.auditLog.findFirst({
                where: { userId: id, action: 'LOGIN' },
                orderBy: { timestamp: 'desc' },
                select: { timestamp: true, ipAddress: true }
            })
        ]);

        // What the platform would actually do if this person tried to sign in -
        // the answer depends on their own state AND their company's, so it is
        // resolved here rather than left for the UI to infer.
        let signInState = 'ok';
        let signInReason = 'Can sign in normally.';

        if (user.status !== 'ACTIVE') {
            signInState = 'blocked';
            signInReason = `Account is ${user.status.toLowerCase()} — sign-in is refused.`;
        } else if (!user.isActivated) {
            signInState = 'blocked';
            signInReason = 'Email address has never been verified — sign-in is refused.';
        } else if (user.role !== 'SUPER_ADMIN' && user.company && user.company.status !== 'ACTIVE') {
            signInState = 'blocked';
            signInReason = `Their operator is ${user.company.status.toLowerCase()}, so their session is refused on the next request.`;
        }

        return res.json({
            success: true,
            data: {
                ...user,
                signIn: { state: signInState, reason: signInReason },
                lastLoginAt: lastLogin?.timestamp || null,
                lastLoginIp: lastLogin?.ipAddress || null,
                totalActions,
                recentActivity
            }
        });
    } catch (error) {
        console.error('Administrative user fetch failed:', error);
        return res.status(500).json({ success: false, message: 'Failed to fetch that user.' });
    }
};

// 2b. RESET A USER'S PASSWORD (Super Admin Only)
//
// For the support case where someone is locked out: there is no self-service
// forgot-password flow in this platform (see docs/ROADMAP.md), so an admin
// setting a new one is the only recovery path.
//
// The new password is returned in the response exactly once so the admin can
// pass it on, and is NEVER written to the audit trail - the trail records that
// a reset happened, by whom, and for whom, and nothing else.
exports.resetUserPassword = async (req, res) => {
    try {
        const id = parseInt(req.params.id, 10);
        const { newPassword } = req.body;
        const adminId = req.user.id;

        if (Number.isNaN(id)) {
            return res.status(400).json({ success: false, message: 'Invalid user ID.' });
        }

        const target = await prisma.user.findUnique({
            where: { id },
            select: { id: true, email: true, name: true, role: true, status: true }
        });

        if (!target) {
            return res.status(404).json({ success: false, message: 'User not found.' });
        }

        // Changing your own password must go through Account settings, which
        // requires the current one. Otherwise a hijacked admin session could
        // lock the real owner out without ever knowing their password.
        if (target.id === adminId) {
            return res.status(400).json({
                success: false,
                message: 'Use Account settings to change your own password - it asks for your current one.'
            });
        }

        // Matches the existing protection on this screen: a Super Admin account
        // cannot be altered by another administrator.
        if (target.role === 'SUPER_ADMIN') {
            return res.status(403).json({
                success: false,
                message: 'Super Admin accounts are protected and cannot have their password reset from here.'
            });
        }

        // An admin may supply a password, or leave it out and get a generated
        // one. Generated is the better default - it is long and random, and
        // nobody is tempted to reuse a memorable one across accounts.
        let password = typeof newPassword === 'string' ? newPassword.trim() : '';
        const wasGenerated = password === '';

        if (wasGenerated) {
            // Ambiguous characters (O/0, l/1/I) are excluded so the value can be
            // read aloud or copied by hand without transcription errors.
            const alphabet = 'ABCDEFGHJKMNPQRSTUVWXYZabcdefghijkmnpqrstuvwxyz23456789';
            const bytes = crypto.randomBytes(20);
            password = Array.from(bytes, (b) => alphabet[b % alphabet.length]).join('');
        } else if (password.length < 8) {
            return res.status(400).json({ success: false, message: 'A password must be at least 8 characters.' });
        }

        const hashed = await bcrypt.hash(password, 10);

        await prisma.user.update({
            where: { id },
            data: { password: hashed }
        });

        await prisma.auditLog.create({
            data: {
                action: 'UPDATE',
                entity: 'USER_SECURITY',
                entityId: id,
                // Deliberately records no part of the password.
                details: `Password reset for "${target.email}" by a platform administrator (${wasGenerated ? 'generated' : 'administrator-supplied'}).`,
                ipAddress: getClientIp(req),
                userId: adminId
            }
        });

        return res.json({
            success: true,
            message: `Password reset for ${target.email}.`,
            data: {
                user: { id: target.id, email: target.email, name: target.name },
                password,
                wasGenerated
            }
        });
    } catch (error) {
        console.error('Administrative password reset failed:', error);
        return res.status(500).json({ success: false, message: 'Failed to reset that password.' });
    }
};

// 3. Fetch all platform users with company contexts (Super Admin Only)
exports.getAllUsers = async (req, res) => {
    try {
        const users = await prisma.user.findMany({
            include: {
                company: { select: { name: true, status: true } }
            },
            orderBy: { createdAt: 'desc' }
        });

        const sanitizedUsers = users.map(({ password, ...user }) => user);

        res.json({ success: true, data: sanitizedUsers });
    } catch (error) {
        console.error("Failed to query user records index matrix:", error);
        res.status(500).json({ success: false, message: "Failed to fetch user registries." });
    }
};

// ------------------------------------------------------
// 4. DYNAMIC RATE LIMITING & SYSTEM CONFIGURATION
// ------------------------------------------------------

// Fetch System Rate Limit Settings
exports.getRateLimitConfig = async (req, res) => {
    try {
        let config = await prisma.systemConfig.findFirst();
        if (!config) {
            config = await prisma.systemConfig.create({
                data: {
                    alertMessage: "System Operational",
                    feedRateLimitMax: 100,
                    feedRateLimitWindow: 300, // Default 300 seconds
                    rateLimitingEnabled: true
                }
            });
        }

        res.json({
            success: true,
            data: {
                feedRateLimitMax: config.feedRateLimitMax,
                feedRateLimitWindow: config.feedRateLimitWindow, // Returned in SECONDS
                rateLimitingEnabled: config.rateLimitingEnabled,
                updatedAt: config.updatedAt
            }
        });
    } catch (error) {
        console.error("Get rate limit config error:", error);
        res.status(500).json({ success: false, message: "Failed to fetch rate limit settings." });
    }
};

// Update System Rate Limit Policies
exports.updateRateLimitConfig = async (req, res) => {
    try {
        const { feedRateLimitMax, feedRateLimitWindow, rateLimitingEnabled } = req.body;
        const adminId = req.user.id;
        const clientIp = getClientIp(req);

        const parsedMax = parseInt(feedRateLimitMax, 10);
        const parsedWindow = parseInt(feedRateLimitWindow, 10);

        if (isNaN(parsedMax) || parsedMax < 1) {
            return res.status(400).json({ success: false, message: "Max requests must be a positive integer." });
        }

        if (isNaN(parsedWindow) || parsedWindow < 1) {
            return res.status(400).json({ success: false, message: "Window size must be at least 1 second." });
        }

        let config = await prisma.systemConfig.findFirst();

        if (config) {
            config = await prisma.systemConfig.update({
                where: { id: config.id },
                data: {
                    feedRateLimitMax: parsedMax,
                    feedRateLimitWindow: parsedWindow, // Stores SECONDS
                    rateLimitingEnabled: Boolean(rateLimitingEnabled)
                }
            });
        } else {
            config = await prisma.systemConfig.create({
                data: {
                    alertMessage: "System Operational",
                    feedRateLimitMax: parsedMax,
                    feedRateLimitWindow: parsedWindow,
                    rateLimitingEnabled: Boolean(rateLimitingEnabled)
                }
            });
        }

        await prisma.auditLog.create({
            data: {
                action: 'UPDATE',
                entity: 'SYSTEM_CONFIG',
                entityId: config.id,
                details: `Super Admin updated rate limit policy: Max ${parsedMax} reqs / ${parsedWindow} seconds (Active: ${rateLimitingEnabled}).`,
                ipAddress: clientIp,
                userId: adminId
            }
        });

        if (typeof refreshRateLimitCache === 'function') {
            await refreshRateLimitCache();
        }

        res.json({
            success: true,
            message: "Rate limiting policies updated successfully.",
            data: {
                feedRateLimitMax: config.feedRateLimitMax,
                feedRateLimitWindow: config.feedRateLimitWindow,
                rateLimitingEnabled: config.rateLimitingEnabled,
                updatedAt: config.updatedAt
            }
        });
    } catch (error) {
        console.error("Update rate limit config error:", error);
        res.status(500).json({ success: false, message: "Failed to save rate limit settings." });
    }
};