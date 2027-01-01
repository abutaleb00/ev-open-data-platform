'use client';

import { Suspense, useCallback, useEffect, useState } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import Link from 'next/link';
import {
    AlertTriangle, ArrowLeft, Building2, Check, CheckCircle2, Clock, Copy, Database,
    Globe, KeyRound, Mail, MapPin, PencilLine, Phone, RefreshCw, Save, Shield,
    ShieldAlert, ShieldCheck, User, XCircle
} from 'lucide-react';

import api from '@/lib/axios';
import { useAuthStore } from '@/store/authStore';
import { formatDateTime, formatRelative } from '@/lib/ocpi';
import {
    Badge, Button, Callout, Card, CardBody, CardHeader, ConfirmDialog, EmptyState,
    humanise, LoadingBlock, Modal, PageHeader, Panel, SelectField, SplitLayout,
    StatGrid, StatTile, TextField, ToggleField, useToast, toastApiError
} from '@/components/ui';

const ROLE_TONES = { SUPER_ADMIN: 'brand', COMPANY_ADMIN: 'info', STAFF: 'neutral' };
const ACTION_TONES = { CREATE: 'success', UPDATE: 'info', DELETE: 'danger', LOGIN: 'neutral' };
// Dot and card wash per action, so a run of deletes is visible before a word
// of it is read. Kept to the four actions the audit log actually records.
const ACTION_DOTS = {
    CREATE: 'bg-volt-500',
    UPDATE: 'bg-blue-500',
    DELETE: 'bg-rose-500',
    LOGIN: 'bg-brand-500'
};

const ACTION_CARDS = {
    CREATE: 'border-volt-200 bg-volt-50/60',
    UPDATE: 'border-blue-200 bg-blue-50/50',
    DELETE: 'border-rose-200 bg-rose-50/60',
    LOGIN: 'border-brand-200 bg-brand-50/50'
};

/** "Today" / "Yesterday" / a date, so a run of changes reads as one event. */
const dayLabel = (value) => {
    const then = new Date(value);
    if (Number.isNaN(then.getTime())) return 'Unknown date';

    const startOfDay = (d) => new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
    const days = Math.round((startOfDay(new Date()) - startOfDay(then)) / 86400000);

    if (days === 0) return 'Today';
    if (days === 1) return 'Yesterday';
    return then.toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' });
};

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

    const [editOpen, setEditOpen] = useState(false);
    const [form, setForm] = useState(null);
    const [saving, setSaving] = useState(false);
    const [companies, setCompanies] = useState([]);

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

    const openEditor = () => {
        setForm({
            name: person.name || '',
            email: person.email || '',
            phoneNumber: person.phoneNumber || '',
            locationStr: person.locationStr || '',
            role: person.role,
            status: person.status,
            isActivated: Boolean(person.isActivated),
            companyId: person.companyId ? String(person.companyId) : ''
        });
        setEditOpen(true);

        // Only needed once the editor is opened, so it isn't fetched on every
        // visit to a user page that is only being read.
        if (companies.length === 0) {
            api.get('/companies')
                .then((res) => { if (res.data?.success) setCompanies(res.data.data); })
                .catch(() => setCompanies([]));
        }
    };

    const saveUser = async (event) => {
        event.preventDefault();
        setSaving(true);
        try {
            const response = await api.put(`/admin/users/${id}`, {
                ...form,
                companyId: form.companyId === '' ? null : form.companyId
            });
            if (response.data?.changed) {
                toast.success('User updated', `${response.data.changed} field${response.data.changed === 1 ? '' : 's'} changed.`);
            } else {
                toast.info('No changes', 'Nothing on the form differed from the stored record.');
            }
            setEditOpen(false);
            load();
        } catch (error) {
            // The backend refuses self-demotion and last-admin lockout with a
            // plain-language 400; surface that rather than a generic failure.
            toastApiError(toast, error, 'Could not update that user.');
        } finally {
            setSaving(false);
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

    // Insertion order is preserved by Map, and the API already returns the
    // activity newest-first, so the groups come out in the right order too.
    const activityByDay = (() => {
        const groups = new Map();
        (person.recentActivity || []).forEach((entry) => {
            const label = dayLabel(entry.timestamp);
            if (!groups.has(label)) groups.set(label, []);
            groups.get(label).push(entry);
        });
        return [...groups.entries()];
    })();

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
                            <Button variant="secondary" icon={KeyRound} onClick={() => setResetOpen(true)}>
                                Reset password
                            </Button>
                        )}
                        {/* Available for every account, including Super Admins and
                            yourself - the backend refuses only the two changes that
                            would lock the platform out of itself. */}
                        <Button variant="primary" icon={PencilLine} onClick={openEditor}>
                            Edit user
                        </Button>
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
                            // Grouped by day and drawn as a rail: a flat list of fifteen
                            // identical cards made it hard to see when a burst of activity
                            // happened, which is usually the question being asked here.
                            <div className="space-y-5">
                                {activityByDay.map(([day, entries]) => (
                                    <section key={day}>
                                        <h4 className="mb-2 flex items-center gap-2 text-[11px] font-bold uppercase tracking-[0.12em] text-ink-400">
                                            <Clock size={11} />
                                            {day}
                                            <span className="font-semibold normal-case tracking-normal text-ink-400">
                                                · {entries.length} {entries.length === 1 ? 'change' : 'changes'}
                                            </span>
                                        </h4>

                                        {/* The rail sits at left-[7px] and each dot is 14px
                                            wide pulled back by its own half-width, so the
                                            line runs exactly through the middle of every
                                            dot instead of near it. */}
                                        <ul className="relative space-y-4 pl-8">
                                            <span
                                                aria-hidden="true"
                                                className="absolute bottom-2 left-[7px] top-2 w-px bg-ink-200"
                                            />

                                            {entries.map((entry) => (
                                                <li key={entry.id} className="relative">
                                                    <span
                                                        aria-hidden="true"
                                                        className={[
                                                            'absolute left-0 top-1 flex h-3.5 w-3.5 items-center justify-center rounded-full ring-4 ring-white',
                                                            ACTION_DOTS[entry.action] || 'bg-ink-300'
                                                        ].join(' ')}
                                                    />

                                                    <div
                                                        className={[
                                                            'rounded-xl border px-3.5 py-2.5',
                                                            ACTION_CARDS[entry.action] || ACTION_CARDS.LOGIN
                                                        ].join(' ')}
                                                    >
                                                        <div className="flex flex-wrap items-center gap-2">
                                                            <Badge tone={ACTION_TONES[entry.action] || 'neutral'}>
                                                                {humanise(entry.action)}
                                                            </Badge>
                                                            <span className="text-xs font-semibold text-ink-700">
                                                                {humanise(entry.entity)}
                                                            </span>
                                                            {entry.entityId ? <code className="kbd-mono">#{entry.entityId}</code> : null}
                                                            <span
                                                                className="ml-auto shrink-0 text-xs text-ink-500"
                                                                title={formatDateTime(entry.timestamp)}
                                                            >
                                                                {formatRelative(entry.timestamp)}
                                                            </span>
                                                        </div>

                                                        <p className="mt-1.5 text-sm leading-relaxed text-ink-700">{entry.details}</p>

                                                        {entry.ipAddress && (
                                                            <p className="mt-1.5 inline-flex items-center gap-1 font-mono text-[11px] text-ink-500">
                                                                <Globe size={10} />
                                                                {entry.ipAddress}
                                                            </p>
                                                        )}
                                                    </div>
                                                </li>
                                            ))}
                                        </ul>
                                    </section>
                                ))}
                            </div>
                        )}

                        <div className="mt-5 flex flex-wrap items-center justify-between gap-2 border-t border-ink-200 pt-4">
                            <p className="text-xs text-ink-500">
                                Showing the {person.recentActivity.length} most recent of {person.totalActions}.
                            </p>
                            <Link prefetch={false} href="/audit" className="link text-xs">
                                Open the full audit log
                            </Link>
                        </div>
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

            <Modal
                open={editOpen}
                onClose={() => setEditOpen(false)}
                size="lg"
                title="Edit user"
                description="Everything here is written to the audit log as a before-and-after diff."
                icon={PencilLine}
                footer={
                    <>
                        <Button variant="secondary" onClick={() => setEditOpen(false)} disabled={saving}>
                            Cancel
                        </Button>
                        <Button variant="primary" icon={Save} loading={saving} onClick={saveUser}>
                            Save changes
                        </Button>
                    </>
                }
            >
                {form && (
                    <form onSubmit={saveUser} className="space-y-6">
                        <section className="space-y-4">
                            <h3 className="section-title"><User size={14} /> Their details</h3>
                            <div className="grid gap-4 sm:grid-cols-2">
                                <TextField
                                    label="Full name"
                                    value={form.name}
                                    onChange={(v) => setForm({ ...form, name: v })}
                                    placeholder="Jane Okonjo"
                                    inputClassName="h-11"
                                />
                                <TextField
                                    label="Email address"
                                    type="email"
                                    required
                                    hint="This is what they sign in with. Must be unique."
                                    value={form.email}
                                    onChange={(v) => setForm({ ...form, email: v })}
                                    inputClassName="h-11"
                                />
                                <TextField
                                    label="Phone number"
                                    type="tel"
                                    value={form.phoneNumber}
                                    onChange={(v) => setForm({ ...form, phoneNumber: v })}
                                    placeholder="+44 7700 900000"
                                    inputClassName="h-11"
                                />
                                <TextField
                                    label="Where they're based"
                                    value={form.locationStr}
                                    onChange={(v) => setForm({ ...form, locationStr: v })}
                                    placeholder="Manchester, UK"
                                    inputClassName="h-11"
                                />
                            </div>
                        </section>

                        <hr className="divider" />

                        <section className="space-y-4">
                            <h3 className="section-title"><Shield size={14} /> Access</h3>

                            <div className="grid gap-4 sm:grid-cols-2">
                                <SelectField
                                    label="Role"
                                    hint={isSelf ? 'You cannot change your own role.' : 'What they can reach in the portal.'}
                                    locked={isSelf}
                                    lockReason="Ask another Super Admin to change your role."
                                    value={form.role}
                                    onChange={(v) => setForm({ ...form, role: v })}
                                    options={[
                                        { value: 'SUPER_ADMIN', label: 'Super Admin' },
                                        { value: 'COMPANY_ADMIN', label: 'Company Admin' },
                                        { value: 'STAFF', label: 'Staff' }
                                    ]}
                                />
                                <SelectField
                                    label="Status"
                                    hint={isSelf ? 'You cannot change your own status.' : 'Suspended and disabled accounts cannot sign in.'}
                                    locked={isSelf}
                                    lockReason="Ask another Super Admin to change your status."
                                    value={form.status}
                                    onChange={(v) => setForm({ ...form, status: v })}
                                    options={[
                                        { value: 'ACTIVE', label: 'Active' },
                                        { value: 'SUSPENDED', label: 'Suspended' },
                                        { value: 'DISABLED', label: 'Disabled' }
                                    ]}
                                />
                                <SelectField
                                    className="sm:col-span-2"
                                    label="Operator"
                                    hint="Which company's data they can see. Super Admins see every operator, so this can be left unassigned."
                                    value={form.companyId}
                                    onChange={(v) => setForm({ ...form, companyId: v || '' })}
                                    options={companies.map((c) => ({ value: String(c.id), label: c.name }))}
                                    placeholder="No operator"
                                />
                            </div>

                            <ToggleField
                                label="Email verified"
                                hint="An unverified account is refused at sign-in. Turn this on to let them in without the confirmation email."
                                checked={form.isActivated}
                                onChange={(v) => setForm({ ...form, isActivated: v })}
                            />
                        </section>

                        {isSelf && (
                            <Callout tone="neutral" icon={Shield} title="This is your own account">
                                Your name and contact details are yours to change. Role and status are locked so you
                                cannot remove your own access by accident.
                            </Callout>
                        )}

                        {!isSelf && person.role === 'SUPER_ADMIN' && (
                            <Callout tone="warning" icon={ShieldAlert} title="This is a Super Admin account">
                                Demoting or suspending it is refused if it is the last active Super Admin — otherwise
                                nobody could administer the platform.
                            </Callout>
                        )}
                    </form>
                )}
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
