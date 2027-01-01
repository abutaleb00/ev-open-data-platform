'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import {
    AlertTriangle, Building2, Check, Copy, Eye, KeyRound, Mail, RefreshCw,
    Shield, ShieldAlert, ShieldCheck, Users
} from 'lucide-react';

import api from '@/lib/axios';
import { useAuthStore } from '@/store/authStore';
import { humanise } from '@/components/ui';
import {
    Badge, Button, Callout, Card, ConfirmDialog, DataTable, EmptyState, LoadingBlock,
    Modal, PageHeader, SearchInput, Segmented, StatGrid, StatTile, TextField, Toolbar,
    useToast, toastApiError
} from '@/components/ui';

const ROLE_TONES = { SUPER_ADMIN: 'brand', COMPANY_ADMIN: 'info', STAFF: 'neutral' };

export default function PlatformUsersPage() {
    const toast = useToast();
    const { user: me } = useAuthStore();

    const [resetFor, setResetFor] = useState(null);
    const [customPassword, setCustomPassword] = useState('');
    const [resetting, setResetting] = useState(false);
    const [issued, setIssued] = useState(null);
    const [copied, setCopied] = useState(false);

    const [users, setUsers] = useState([]);
    const [loading, setLoading] = useState(true);
    const [refreshing, setRefreshing] = useState(false);
    const [search, setSearch] = useState('');
    const [roleFilter, setRoleFilter] = useState('');
    const [pendingToggle, setPendingToggle] = useState(null);
    const [toggling, setToggling] = useState(false);

    const fetchUsers = useCallback(async () => {
        try {
            const response = await api.get('/admin/users');
            if (response.data?.success) setUsers(response.data.data);
        } catch (error) {
            toastApiError(toast, error, 'Could not load users.');
        } finally {
            setLoading(false);
            setRefreshing(false);
        }
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, []);

    useEffect(() => { fetchUsers(); }, [fetchUsers]);

    const rows = useMemo(() => {
        const query = search.trim().toLowerCase();
        return users.filter((u) => {
            if (roleFilter && u.role !== roleFilter) return false;
            if (!query) return true;
            return [u.name, u.email, u.role, u.company?.name]
                .filter(Boolean)
                .some((value) => String(value).toLowerCase().includes(query));
        });
    }, [users, search, roleFilter]);

    const counts = useMemo(
        () => ({
            total: users.length,
            active: users.filter((u) => (u.status || 'ACTIVE') === 'ACTIVE').length,
            suspended: users.filter((u) => ['SUSPENDED', 'DISABLED'].includes(u.status)).length
        }),
        [users]
    );

    const resetPassword = async () => {
        setResetting(true);
        try {
            const response = await api.put(`/admin/users/${resetFor.id}/password`, {
                ...(customPassword.trim() && { newPassword: customPassword.trim() })
            });
            setIssued(response.data?.data || null);
            setResetFor(null);
            setCustomPassword('');
        } catch (error) {
            toastApiError(toast, error, 'Could not reset that password.');
        } finally {
            setResetting(false);
        }
    };

    const copyPassword = async () => {
        try {
            await navigator.clipboard.writeText(issued.password);
            setCopied(true);
            setTimeout(() => setCopied(false), 1800);
        } catch (_) {
            toast.error('Could not copy', 'Your browser blocked clipboard access.');
        }
    };

    const confirmToggle = async () => {
        const user = pendingToggle;
        const target = ['SUSPENDED', 'DISABLED'].includes(user.status) ? 'ACTIVE' : 'SUSPENDED';

        setToggling(true);
        try {
            const response = await api.put(`/admin/users/${user.id}/status`, { status: target });
            if (response.data?.success) {
                setUsers((current) => current.map((u) => (u.id === user.id ? { ...u, status: target } : u)));
                toast.success(
                    target === 'ACTIVE' ? 'Access restored' : 'Access revoked',
                    `${user.name || user.email} ${target === 'ACTIVE' ? 'can sign in again.' : 'can no longer sign in.'}`
                );
            }
            setPendingToggle(null);
        } catch (error) {
            toastApiError(toast, error, 'Could not change that account.');
        } finally {
            setToggling(false);
        }
    };

    const columns = [
        {
            key: 'user',
            header: 'Person',
            render: (u) => (
                <div className="flex items-center gap-3">
                    <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-ink-100 text-xs font-semibold uppercase text-ink-600">
                        {(u.name || u.email || '?').charAt(0)}
                    </span>
                    <div className="min-w-0">
                        <p className="truncate text-sm font-medium text-ink-900">{u.name || 'No name set'}</p>
                        <p className="flex items-center gap-1.5 truncate text-xs text-ink-500">
                            <Mail size={11} className="shrink-0" />
                            {u.email}
                        </p>
                    </div>
                </div>
            )
        },
        {
            key: 'company',
            header: 'Operator',
            hideBelow: 'md',
            render: (u) =>
                u.company?.name ? (
                    <span className="flex items-center gap-1.5 truncate text-ink-600">
                        <Building2 size={13} className="shrink-0 text-ink-400" />
                        {u.company.name}
                    </span>
                ) : (
                    <span className="text-xs text-ink-400">Not linked to an operator</span>
                )
        },
        {
            key: 'role',
            header: 'Role',
            render: (u) => (
                <Badge tone={ROLE_TONES[u.role] || 'neutral'} icon={Shield}>
                    {humanise(u.role)}
                </Badge>
            )
        },
        {
            key: 'status',
            header: 'Status',
            render: (u) => {
                const status = u.status || 'ACTIVE';
                const suspended = ['SUSPENDED', 'DISABLED'].includes(status);
                return (
                    <div className="flex flex-col items-start gap-1">
                        <Badge tone={suspended ? 'danger' : 'success'} dot>{humanise(status)}</Badge>
                        {!u.isActivated && <Badge tone="warning">Email not verified</Badge>}
                    </div>
                );
            }
        },
        {
            key: 'actions',
            header: '',
            align: 'right',
            width: '14rem',
            render: (u) => {
                const suspended = ['SUSPENDED', 'DISABLED'].includes(u.status);
                const isSelf = me?.id === u.id;
                const isProtected = u.role === 'SUPER_ADMIN';

                return (
                    <div className="flex items-center justify-end gap-1">
                        <Link
                            prefetch={false}
                            href={`/super-admin/users/view?id=${u.id}`}
                            className="btn btn-ghost btn-sm btn-icon"
                            aria-label={`View ${u.name || u.email}`}
                        >
                            <Eye size={15} />
                        </Link>

                        {/* A Super Admin cannot reset their own password here -
                            Account settings asks for the current one - nor another
                            Super Admin's, matching the protection on status. */}
                        {!isSelf && !isProtected && (
                            <Button
                                variant="secondary"
                                size="sm"
                                icon={KeyRound}
                                onClick={() => setResetFor(u)}
                            >
                                Reset password
                            </Button>
                        )}

                        {isProtected || isSelf ? (
                            <span className="text-xs text-ink-400">{isSelf ? 'You' : 'Protected'}</span>
                        ) : (
                            <Button
                                variant="ghost"
                                size="sm"
                                icon={suspended ? ShieldCheck : ShieldAlert}
                                className={suspended ? 'text-volt-600' : 'text-ink-400 hover:text-rose-600'}
                                onClick={() => setPendingToggle(u)}
                                aria-label={suspended ? 'Restore access' : 'Revoke access'}
                            />
                        )}
                    </div>
                );
            }
        }
    ];

    return (
        <>
            <PageHeader
                title="Users"
                description="Everyone who can sign in to the portal, and what each of them can do."
                icon={Users}
                breadcrumbs={[{ label: 'Platform admin' }, { label: 'Users' }]}
                actions={
                    <Button variant="secondary" icon={RefreshCw} loading={refreshing} onClick={() => { setRefreshing(true); fetchUsers(); }}>
                        Refresh
                    </Button>
                }
            />

            <div className="space-y-5">
                <StatGrid columns={3}>
                    <StatTile label="Total accounts" value={counts.total} icon={Users} tone="neutral" />
                    <StatTile label="Active" value={counts.active} icon={ShieldCheck} tone="success" />
                    <StatTile
                        label="Suspended"
                        value={counts.suspended}
                        icon={ShieldAlert}
                        tone={counts.suspended > 0 ? 'danger' : 'neutral'}
                    />
                </StatGrid>

                <Card>
                    <Toolbar>
                        <SearchInput
                            value={search}
                            onChange={setSearch}
                            placeholder="Search by name, email or operator"
                            className="w-full lg:max-w-sm"
                        />
                        <Segmented
                            value={roleFilter}
                            onChange={setRoleFilter}
                            options={[
                                { value: '', label: 'All roles' },
                                { value: 'SUPER_ADMIN', label: 'Super admin' },
                                { value: 'COMPANY_ADMIN', label: 'Company admin' },
                                { value: 'STAFF', label: 'Staff' }
                            ]}
                        />
                    </Toolbar>

                    {loading ? (
                        <LoadingBlock label="Loading users" />
                    ) : (
                        <DataTable
                            columns={columns}
                            rows={rows}
                            empty={
                                <EmptyState
                                    icon={Users}
                                    title="No matching accounts"
                                    description="Try a different search or clear the role filter."
                                />
                            }
                        />
                    )}
                </Card>
            </div>

            <Modal
                open={Boolean(resetFor)}
                onClose={() => { setResetFor(null); setCustomPassword(''); }}
                size="md"
                title={`Reset the password for ${resetFor?.name || resetFor?.email}?`}
                description="Use this when someone is locked out — there is no self-service reset on this platform."
                icon={KeyRound}
                footer={
                    <>
                        <Button variant="secondary" onClick={() => { setResetFor(null); setCustomPassword(''); }} disabled={resetting}>
                            Cancel
                        </Button>
                        <Button variant="primary" icon={KeyRound} loading={resetting} onClick={resetPassword}>
                            {customPassword.trim() ? 'Set this password' : 'Generate a password'}
                        </Button>
                    </>
                }
            >
                <div className="space-y-4">
                    <Callout tone="warning" icon={AlertTriangle} title="They lose their old password immediately">
                        Have a way to pass the new one on first. It is shown once and never stored anywhere you can
                        read it back.
                    </Callout>

                    <TextField
                        label="Set a specific password"
                        hint="Leave empty and a strong 20-character one is generated instead, which is the safer default."
                        placeholder="Leave empty to generate one"
                        value={customPassword}
                        onChange={setCustomPassword}
                        autoComplete="new-password"
                        error={
                            customPassword.trim() && customPassword.trim().length < 8
                                ? 'A password must be at least 8 characters.'
                                : undefined
                        }
                    />
                </div>
            </Modal>

            <Modal
                open={Boolean(issued)}
                onClose={() => setIssued(null)}
                size="md"
                title="Password reset"
                description={`Give this to ${issued?.user?.email || 'them'} now — it is not shown again.`}
                icon={KeyRound}
                footer={<Button variant="primary" onClick={() => setIssued(null)}>Done</Button>}
            >
                <div className="space-y-4">
                    <div className="flex items-center gap-2 rounded-xl border border-ink-200 bg-ink-50 p-3">
                        <code className="min-w-0 flex-1 break-all font-mono text-sm text-ink-900">{issued?.password}</code>
                        <Button variant="dark" size="sm" icon={copied ? Check : Copy} onClick={copyPassword}>
                            {copied ? 'Copied' : 'Copy'}
                        </Button>
                    </div>
                    <Callout tone="neutral" icon={ShieldCheck} title="What was recorded">
                        The audit log notes that you reset this password, for whom and when — never the password
                        itself, which is stored only as a one-way hash.
                    </Callout>
                </div>
            </Modal>

            <ConfirmDialog
                open={Boolean(pendingToggle)}
                onClose={() => setPendingToggle(null)}
                onConfirm={confirmToggle}
                loading={toggling}
                tone={['SUSPENDED', 'DISABLED'].includes(pendingToggle?.status) ? 'primary' : 'danger'}
                title={['SUSPENDED', 'DISABLED'].includes(pendingToggle?.status) ? 'Restore access?' : 'Revoke access?'}
                confirmLabel={['SUSPENDED', 'DISABLED'].includes(pendingToggle?.status) ? 'Restore access' : 'Revoke access'}
                message={
                    ['SUSPENDED', 'DISABLED'].includes(pendingToggle?.status) ? (
                        <p>
                            <span className="font-medium text-ink-900">{pendingToggle?.name || pendingToggle?.email}</span>{' '}
                            will be able to sign in again immediately.
                        </p>
                    ) : (
                        <>
                            <p>
                                <span className="font-medium text-ink-900">{pendingToggle?.name || pendingToggle?.email}</span>{' '}
                                will be signed out and blocked from signing in.
                            </p>
                            <p className="mt-2">Their data is kept, and you can restore access at any time.</p>
                        </>
                    )
                }
            />
        </>
    );
}
