'use client';

import { Suspense, useCallback, useEffect, useState } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import Link from 'next/link';
import {
    AlertTriangle, ArrowLeft, Building2, Check, CheckCircle2, Clock, Copy, Database,
    Globe, KeyRound, Mail, MapPin, Phone, RefreshCw, Shield, ShieldAlert,
    ShieldCheck, User, XCircle
} from 'lucide-react';

import api from '@/lib/axios';
import { useAuthStore } from '@/store/authStore';
import { formatDateTime, formatRelative } from '@/lib/ocpi';
import {
    Badge, Button, Callout, Card, CardBody, CardHeader, ConfirmDialog, EmptyState,
    humanise, LoadingBlock, Modal, PageHeader, Panel, SplitLayout, StatGrid,
    StatTile, TextField, useToast, toastApiError
} from '@/components/ui';

const ROLE_TONES = { SUPER_ADMIN: 'brand', COMPANY_ADMIN: 'info', STAFF: 'neutral' };
const ACTION_TONES = { CREATE: 'success', UPDATE: 'info', DELETE: 'danger', LOGIN: 'neutral' };

function UserView() {
    const router = useRouter();
    const searchParams = useSearchParams();
    const toast = useToast();
    const { user: me } = useAuthStore();

    const id = (searchParams.get('id') || '').trim();

    const [loading, setLoading] = useState(true);
    const [notFound, setNotFound] = useState(false);
    const [person, setPerson] = useState(null);

    const [resetOpen, setResetOpen] = useState(false);
    const [customPassword, setCustomPassword] = useState('');
    const [resetting, setResetting] = useState(false);
    const [issued, setIssued] = useState(null);
    const [copied, setCopied] = useState(false);

    const [pendingStatus, setPendingStatus] = useState(null);
    const [savingStatus, setSavingStatus] = useState(false);

    const load = useCallback(async () => {
        if (!id) { setLoading(false); setNotFound(true); return; }
        try {
            const response = await api.get(`/admin/users/${id}`);
            setPerson(response.data?.data || null);
        } catch (error) {
            if (error.response?.status === 404) setNotFound(true);
            else toastApiError(toast, error, 'Could not load this user.');
        } finally {
            setLoading(false);
        }
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [id]);

    useEffect(() => { load(); }, [load]);

    const resetPassword = async () => {
        setResetting(true);
        try {
            const response = await api.put(`/admin/users/${id}/password`, {
                ...(customPassword.trim() && { newPassword: customPassword.trim() })
            });
            setIssued(response.data?.data || null);
            setResetOpen(false);
            setCustomPassword('');
            load();
        } catch (error) {
            toastApiError(toast, error, 'Could not reset that password.');
        } finally {
            setResetting(false);
        }
    };

    const confirmStatus = async () => {
        setSavingStatus(true);
        try {
            await api.put(`/admin/users/${id}/status`, { status: pendingStatus });
            toast.success(
                pendingStatus === 'ACTIVE' ? 'Access restored' : 'Access revoked',
                pendingStatus === 'ACTIVE' ? 'They can sign in again.' : 'They can no longer sign in.'
            );
            setPendingStatus(null);
            load();
        } catch (error) {
            toastApiError(toast, error, 'Could not change that account.');
        } finally {
            setSavingStatus(false);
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

    if (loading) return <LoadingBlock label="Opening user" />;

    if (notFound || !person) {
        return (
            <EmptyState
                icon={AlertTriangle}
                title="User not found"
                description={id ? `No user with the reference ${id}.` : 'No user reference was supplied.'}
                action={
                    <Button variant="primary" icon={ArrowLeft} onClick={() => router.push('/super-admin/users')}>
                        Back to users
                    </Button>
                }
                className="py-24"
            />
        );
    }

    const isSelf = me?.id === person.id;
    const isProtected = person.role === 'SUPER_ADMIN';
    const suspended = ['SUSPENDED', 'DISABLED'].includes(person.status);
    const canReset = !isSelf && !isProtected;

    const initials = person.name
        ? person.name.split(' ').map((p) => p[0]).join('').toUpperCase().slice(0, 2)
        : (person.email?.charAt(0).toUpperCase() || '?');

    return (
        <>
            <PageHeader
                title={person.name || person.email}
                description={person.name ? person.email : undefined}
                icon={User}
                breadcrumbs={[
                    { label: 'Platform admin' },
                    { label: 'Users', href: '/super-admin/users' },
                    { label: 'View' }
                ]}
                meta={
                    <>
                        <Badge tone={ROLE_TONES[person.role] || 'neutral'} icon={Shield}>{humanise(person.role)}</Badge>
                        <Badge tone={suspended ? 'danger' : 'success'} dot>{humanise(person.status)}</Badge>
                        {!person.isActivated && <Badge tone="warning">Email not verified</Badge>}
                        {person.company?.name && <Badge tone="neutral"><Building2 size={12} />{person.company.name}</Badge>}
                    </>
                }
                actions={
                    <>
                        <Button variant="ghost" icon={ArrowLeft} onClick={() => router.push('/super-admin/users')}>
                            Back
                        </Button>
                        <Button variant="secondary" icon={RefreshCw} onClick={load}>
                            Reload
                        </Button>
                        {canReset && (
                            <Button variant="primary" icon={KeyRound} onClick={() => setResetOpen(true)}>
                                Reset password
                            </Button>
                        )}
                    </>
                }
            />

            <SplitLayout
                aside={
                    <>
                        <Card>
                            <CardBody className="text-center">
                                {person.avatarUrl ? (
                                    <img src={person.avatarUrl} alt="" className="mx-auto h-20 w-20 rounded-full border border-ink-200 object-cover" />
                                ) : (
                                    <span className="mx-auto flex h-20 w-20 items-center justify-center rounded-full bg-ink-900 text-xl font-semibold text-white">
                                        {initials}
                                    </span>
                                )}
                                <p className="mt-3 truncate text-sm font-medium text-ink-900">{person.name || 'No name set'}</p>
                                <p className="truncate text-xs text-ink-500">{person.email}</p>
                            </CardBody>
                        </Card>

                        <Panel
                            title="Can they sign in?"
                            subtitle="The answer the platform would give right now."
                            icon={person.signIn.state === 'ok' ? ShieldCheck : ShieldAlert}
                        >
                            <Callout
                                tone={person.signIn.state === 'ok' ? 'success' : 'danger'}
                                icon={person.signIn.state === 'ok' ? CheckCircle2 : XCircle}
                            >
                                {person.signIn.reason}
                            </Callout>

                            {!isProtected && !isSelf && (
                                <Button
                                    variant={suspended ? 'dark' : 'dangerGhost'}
                                    size="sm"
                                    icon={suspended ? ShieldCheck : ShieldAlert}
                                    className="mt-3 w-full"
                                    onClick={() => setPendingStatus(suspended ? 'ACTIVE' : 'SUSPENDED')}
                                >
                                    {suspended ? 'Restore access' : 'Revoke access'}
                                </Button>
                            )}
                        </Panel>

                        {(isSelf || isProtected) && (
                            <Callout tone="neutral" icon={Shield} title={isSelf ? 'This is you' : 'Protected account'}>
                                {isSelf
                                    ? 'Change your own password from Account settings — it asks for your current one.'
                                    : 'Super Admin accounts cannot be suspended or have their password reset from here.'}
                            </Callout>
                        )}
                    </>
                }
            >
                <StatGrid columns={3}>
                    <StatTile
                        label="Last signed in"
                        value={person.lastLoginAt ? formatRelative(person.lastLoginAt) : 'Never'}
                        icon={Clock}
                        tone={person.lastLoginAt ? 'neutral' : 'warning'}
                        hint={person.lastLoginAt ? formatDateTime(person.lastLoginAt) : 'no recorded sign-in'}
                    />
                    <StatTile label="Recorded actions" value={person.totalActions} icon={Database} tone="brand" />
                    <StatTile
                        label="Member since"
                        value={formatRelative(person.createdAt)}
                        icon={User}
                        tone="neutral"
                        hint={formatDateTime(person.createdAt)}
                    />
                </StatGrid>

                <Card>
                    <CardHeader title="Account" subtitle="How to reach them and what they can do." icon={User} />
                    <CardBody>
                        <dl className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                            <Detail label="Full name" value={person.name} icon={User} />
                            <Detail label="Email address" value={person.email} icon={Mail} />
                            <Detail label="Phone number" value={person.phoneNumber} icon={Phone} />
                            <Detail label="Based in" value={person.locationStr} icon={MapPin} />
                            <Detail label="Role" value={humanise(person.role)} icon={Shield} />
                            <Detail label="Email verified" value={person.isActivated ? 'Yes' : 'No'} icon={CheckCircle2} />
                        </dl>
                    </CardBody>
                </Card>

                {person.company ? (
                    <Card>
                        <CardHeader title="Operator" subtitle="The company this account belongs to." icon={Building2} />
                        <CardBody>
                            <dl className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                                <Detail label="Company" value={person.company.name} />
                                <Detail label="Status" value={humanise(person.company.status)} />
                                <Detail label="Contact email" value={person.company.contactEmail} />
                                <Detail label="Feed reference" value={person.company.operatorReferenceId} mono />
                                <Detail label="Sites" value={person.company._count?.locations ?? 0} />
                                <Detail label="People" value={person.company._count?.users ?? 0} />
                            </dl>
                            <Link prefetch={false} href="/super-admin/companies" className="mt-4 inline-block link text-xs">
                                Manage operators
                            </Link>
                        </CardBody>
                    </Card>
                ) : (
                    <Card>
                        <CardHeader title="Operator" icon={Building2} />
                        <CardBody>
                            <Callout tone="neutral" icon={Globe}>
                                Not linked to an operator. Platform administrators work across every tenant rather than
                                belonging to one.
                            </Callout>
                        </CardBody>
                    </Card>
                )}

                <Card>
                    <CardHeader
                        title="Recent activity"
                        subtitle="The last fifteen changes this person made."
                        icon={Database}
                        actions={<Badge tone="neutral">{person.totalActions} total</Badge>}
                    />
                    <CardBody>
                        {person.recentActivity.length === 0 ? (
                            <EmptyState icon={Database} title="Nothing recorded yet" description="Their actions will appear here." />
                        ) : (
                            <ul className="space-y-2">
                                {person.recentActivity.map((entry) => (
                                    <li key={entry.id} className="rounded-xl border border-ink-200 bg-ink-50/60 px-3.5 py-3">
                                        <div className="flex flex-wrap items-center gap-2">
                                            <Badge tone={ACTION_TONES[entry.action] || 'neutral'}>{humanise(entry.action)}</Badge>
                                            <span className="text-xs text-ink-600">{humanise(entry.entity)}</span>
                                            {entry.entityId ? <code className="kbd-mono">#{entry.entityId}</code> : null}
                                            <span className="ml-auto text-xs text-ink-400">{formatRelative(entry.timestamp)}</span>
                                        </div>
                                        <p className="mt-1.5 text-sm leading-relaxed text-ink-700">{entry.details}</p>
                                        {entry.ipAddress && (
                                            <p className="mt-0.5 font-mono text-xs text-ink-400">{entry.ipAddress}</p>
                                        )}
                                    </li>
                                ))}
                            </ul>
                        )}
                        <Link prefetch={false} href="/audit" className="mt-4 inline-block link text-xs">
                            Open the full audit log
                        </Link>
                    </CardBody>
                </Card>
            </SplitLayout>

            {/* Reset form */}
            <Modal
                open={resetOpen}
                onClose={() => { setResetOpen(false); setCustomPassword(''); }}
                size="md"
                title={`Reset the password for ${person.name || person.email}?`}
                description="Use this when someone is locked out — there is no self-service reset on this platform."
                icon={KeyRound}
                footer={
                    <>
                        <Button variant="secondary" onClick={() => { setResetOpen(false); setCustomPassword(''); }} disabled={resetting}>
                            Cancel
                        </Button>
                        <Button variant="primary" icon={KeyRound} loading={resetting} onClick={resetPassword}>
                            {customPassword.trim() ? 'Set this password' : 'Generate a password'}
                        </Button>
                    </>
                }
            >
                <div className="space-y-4">
                    <Callout tone="warning" icon={AlertTriangle} title="They will be locked out of their old password immediately">
                        Have a way to pass the new one on before you do this. It is shown once, here, and never stored
                        anywhere you can read it back.
                    </Callout>

                    <TextField
                        label="Set a specific password"
                        hint="Leave this empty and a strong 20-character one is generated instead, which is the safer default."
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

            {/* One-time reveal */}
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
                        The audit log notes that you reset this password, for whom and when. The password itself is not
                        written to it, and is stored only as a one-way hash.
                    </Callout>

                    <Callout tone="warning" icon={AlertTriangle} title="Ask them to change it">
                        There is no forced password change on first sign-in yet, so this stays valid until they set
                        their own from Account settings.
                    </Callout>
                </div>
            </Modal>

            <ConfirmDialog
                open={Boolean(pendingStatus)}
                onClose={() => setPendingStatus(null)}
                onConfirm={confirmStatus}
                loading={savingStatus}
                tone={pendingStatus === 'ACTIVE' ? 'primary' : 'danger'}
                title={pendingStatus === 'ACTIVE' ? 'Restore access?' : 'Revoke access?'}
                confirmLabel={pendingStatus === 'ACTIVE' ? 'Restore access' : 'Revoke access'}
                message={
                    pendingStatus === 'ACTIVE' ? (
                        <p><span className="font-medium text-ink-900">{person.name || person.email}</span> will be able to sign in again immediately.</p>
                    ) : (
                        <>
                            <p><span className="font-medium text-ink-900">{person.name || person.email}</span> will be blocked from signing in.</p>
                            <p className="mt-2">Their data is kept, and you can restore access at any time.</p>
                        </>
                    )
                }
            />
        </>
    );
}

function Detail({ label, value, mono = false, icon: Icon }) {
    return (
        <div className="min-w-0 rounded-lg border border-ink-200 bg-ink-50/60 px-3 py-2">
            <dt className="flex items-center gap-1.5 text-xs font-medium text-ink-500">
                {Icon && <Icon size={11} />}
                {label}
            </dt>
            <dd className={`mt-0.5 truncate text-sm ${value ? 'text-ink-900' : 'text-ink-400'} ${mono ? 'font-mono' : ''}`}>
                {value || 'Not set'}
            </dd>
        </div>
    );
}

export default function UserViewPage() {
    return (
        <Suspense fallback={<LoadingBlock label="Opening user" />}>
            <UserView />
        </Suspense>
    );
}
