'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import {
    Building2, Check, Copy, Eye, Globe, Mail, PencilLine, Plus, RefreshCw,
    ShieldAlert, ShieldCheck, Trash2, Users
} from 'lucide-react';

import api from '@/lib/axios';
import { formatDateTime } from '@/lib/ocpi';
import {
    Badge, Button, Callout, Card, ConfirmDialog, DataTable, EmptyState, LoadingBlock,
    Modal, PageHeader, SearchInput, Segmented, StatGrid, StatTile, TextField,
    Toolbar, useToast, toastApiError
} from '@/components/ui';

const STATUS_TONES = { ACTIVE: 'success', PENDING: 'warning', SUSPENDED: 'danger' };
const STATUS_LABELS = { ACTIVE: 'Active', PENDING: 'Awaiting approval', SUSPENDED: 'Suspended' };

export default function OperatorsPage() {
    const toast = useToast();

    const [companies, setCompanies] = useState([]);
    const [loading, setLoading] = useState(true);
    const [refreshing, setRefreshing] = useState(false);
    const [search, setSearch] = useState('');
    const [statusFilter, setStatusFilter] = useState('');
    const [copiedRef, setCopiedRef] = useState(null);

    const [editing, setEditing] = useState(null);
    const [viewing, setViewing] = useState(null);
    const [pendingDelete, setPendingDelete] = useState(null);
    const [pendingStatus, setPendingStatus] = useState(null);
    const [submitting, setSubmitting] = useState(false);

    const fetchCompanies = useCallback(async () => {
        try {
            const response = await api.get('/companies');
            if (response.data?.success) setCompanies(response.data.data);
        } catch (error) {
            toastApiError(toast, error, 'Could not load operators.');
        } finally {
            setLoading(false);
            setRefreshing(false);
        }
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, []);

    useEffect(() => { fetchCompanies(); }, [fetchCompanies]);

    const rows = useMemo(() => {
        const query = search.trim().toLowerCase();
        return companies.filter((c) => {
            if (statusFilter && (c.status || 'PENDING') !== statusFilter) return false;
            if (!query) return true;
            return [c.name, c.contactEmail, c.operatorReferenceId, c.status]
                .filter(Boolean)
                .some((value) => String(value).toLowerCase().includes(query));
        });
    }, [companies, search, statusFilter]);

    const counts = useMemo(
        () => ({
            total: companies.length,
            active: companies.filter((c) => c.status === 'ACTIVE').length,
            pending: companies.filter((c) => (c.status || 'PENDING') === 'PENDING').length,
            suspended: companies.filter((c) => c.status === 'SUSPENDED').length
        }),
        [companies]
    );

    const copyReference = async (reference) => {
        try {
            await navigator.clipboard.writeText(reference);
            setCopiedRef(reference);
            setTimeout(() => setCopiedRef((v) => (v === reference ? null : v)), 1500);
        } catch (_) {
            toast.error('Could not copy', 'Your browser blocked clipboard access.');
        }
    };

    const save = async (event) => {
        event.preventDefault();
        setSubmitting(true);
        const { mode, id, data } = editing;
        try {
            if (mode === 'create') await api.post('/companies', data);
            else await api.put(`/companies/${id}`, data);

            toast.success(mode === 'create' ? 'Operator added' : 'Operator updated');
            setEditing(null);
            fetchCompanies();
        } catch (error) {
            toastApiError(toast, error, 'Could not save that operator.');
        } finally {
            setSubmitting(false);
        }
    };

    const confirmStatus = async () => {
        const { company, target } = pendingStatus;
        setSubmitting(true);
        try {
            const response = await api.put(`/admin/companies/${company.id}/status`, { status: target });
            if (response.data?.success) {
                setCompanies((current) => current.map((c) => (c.id === company.id ? { ...c, status: target } : c)));
                toast.success(
                    target === 'ACTIVE' ? 'Operator activated' : 'Operator suspended',
                    target === 'ACTIVE'
                        ? `${company.name} can sign in and publish data.`
                        : `${company.name} is blocked and their public feed stops returning data.`
                );
            }
            setPendingStatus(null);
        } catch (error) {
            toastApiError(toast, error, 'Could not change that operator.');
        } finally {
            setSubmitting(false);
        }
    };

    const confirmDelete = async () => {
        setSubmitting(true);
        try {
            await api.delete(`/companies/${pendingDelete.id}`);
            toast.success('Operator deleted', `${pendingDelete.name} and all of their data were removed.`);
            setPendingDelete(null);
            setViewing(null);
            fetchCompanies();
        } catch (error) {
            toastApiError(toast, error, 'Could not delete that operator.');
        } finally {
            setSubmitting(false);
        }
    };

    const columns = [
        {
            key: 'name',
            header: 'Operator',
            render: (c) => (
                <div className="min-w-0">
                    <p className="table-cell-strong truncate">{c.name}</p>
                    <p className="flex items-center gap-1.5 truncate text-xs text-ink-500">
                        <Mail size={11} className="shrink-0" />
                        {c.contactEmail}
                    </p>
                </div>
            )
        },
        {
            key: 'reference',
            header: 'Feed reference',
            hideBelow: 'md',
            render: (c) =>
                c.operatorReferenceId ? (
                    <button
                        type="button"
                        onClick={() => copyReference(c.operatorReferenceId)}
                        title="Copy"
                        className="inline-flex cursor-pointer items-center gap-1.5 rounded-md border border-ink-200 bg-ink-50 px-1.5 py-0.5 transition-colors hover:border-ink-300"
                    >
                        <code className="font-mono text-xs text-ink-600">{c.operatorReferenceId}</code>
                        {copiedRef === c.operatorReferenceId
                            ? <Check size={10} className="text-volt-600" />
                            : <Copy size={10} className="text-ink-400" />}
                    </button>
                ) : (
                    <Badge tone="warning">Not assigned</Badge>
                )
        },
        {
            key: 'scale',
            header: 'Sites',
            align: 'center',
            hideBelow: 'lg',
            width: '5rem',
            render: (c) => <Badge tone="neutral">{c._count?.locations ?? c.locationsCount ?? 0}</Badge>
        },
        {
            key: 'users',
            header: 'Users',
            align: 'center',
            hideBelow: 'lg',
            width: '5rem',
            render: (c) => <Badge tone="neutral"><Users size={11} />{c._count?.users ?? c.usersCount ?? 0}</Badge>
        },
        {
            key: 'status',
            header: 'Status',
            render: (c) => {
                const status = c.status || 'PENDING';
                return <Badge tone={STATUS_TONES[status] || 'neutral'} dot>{STATUS_LABELS[status] || status}</Badge>;
            }
        },
        {
            key: 'actions',
            header: '',
            align: 'right',
            width: '9rem',
            render: (c) => {
                const suspended = c.status === 'SUSPENDED';
                return (
                    <div className="flex items-center justify-end gap-1">
                        <Button variant="ghost" size="sm" icon={Eye} onClick={() => setViewing(c)} aria-label="View" />
                        <Button
                            variant="ghost"
                            size="sm"
                            icon={PencilLine}
                            onClick={() => setEditing({
                                mode: 'edit',
                                id: c.id,
                                data: {
                                    name: c.name || '',
                                    contactEmail: c.contactEmail || '',
                                    operatorReferenceId: c.operatorReferenceId || ''
                                }
                            })}
                            aria-label="Edit"
                        />
                        <Button
                            variant="ghost"
                            size="sm"
                            icon={suspended ? ShieldCheck : ShieldAlert}
                            className={suspended ? 'text-volt-600' : 'text-ink-400 hover:text-rose-600'}
                            onClick={() => setPendingStatus({ company: c, target: suspended ? 'ACTIVE' : 'SUSPENDED' })}
                            aria-label={suspended ? 'Activate' : 'Suspend'}
                        />
                    </div>
                );
            }
        }
    ];

    return (
        <>
            <PageHeader
                title="Operators"
                description="Every charge point operator on the platform, and whether their data is being published."
                icon={Building2}
                breadcrumbs={[{ label: 'Platform admin' }, { label: 'Operators' }]}
                actions={
                    <>
                        <Button variant="secondary" icon={RefreshCw} loading={refreshing} onClick={() => { setRefreshing(true); fetchCompanies(); }}>
                            Refresh
                        </Button>
                        <Button
                            variant="primary"
                            icon={Plus}
                            onClick={() => setEditing({ mode: 'create', data: { name: '', contactEmail: '', operatorReferenceId: '' } })}
                        >
                            Add an operator
                        </Button>
                    </>
                }
            />

            <div className="space-y-5">
                {counts.pending > 0 && (
                    <Callout tone="warning" icon={ShieldAlert} title={`${counts.pending} operator${counts.pending === 1 ? '' : 's'} awaiting approval`}>
                        A pending operator can&apos;t sign in and their feed returns nothing. Activate them once you
                        have verified who they are.
                    </Callout>
                )}

                <StatGrid columns={4}>
                    <StatTile label="Operators" value={counts.total} icon={Building2} tone="neutral" />
                    <StatTile label="Active" value={counts.active} icon={ShieldCheck} tone="success" />
                    <StatTile label="Awaiting approval" value={counts.pending} icon={ShieldAlert} tone={counts.pending ? 'warning' : 'neutral'} />
                    <StatTile label="Suspended" value={counts.suspended} icon={ShieldAlert} tone={counts.suspended ? 'danger' : 'neutral'} />
                </StatGrid>

                <Card>
                    <Toolbar>
                        <SearchInput
                            value={search}
                            onChange={setSearch}
                            placeholder="Search by name, email or feed reference"
                            className="w-full lg:max-w-sm"
                        />
                        <Segmented
                            value={statusFilter}
                            onChange={setStatusFilter}
                            options={[
                                { value: '', label: 'All' },
                                { value: 'ACTIVE', label: 'Active' },
                                { value: 'PENDING', label: 'Pending' },
                                { value: 'SUSPENDED', label: 'Suspended' }
                            ]}
                        />
                    </Toolbar>

                    {loading ? (
                        <LoadingBlock label="Loading operators" />
                    ) : (
                        <DataTable
                            columns={columns}
                            rows={rows}
                            empty={
                                <EmptyState
                                    icon={Building2}
                                    title={search || statusFilter ? 'Nothing matches that' : 'No operators yet'}
                                    description={search || statusFilter ? 'Try a different search or filter.' : 'Add the first operator to the platform.'}
                                />
                            }
                        />
                    )}
                </Card>
            </div>

            <OperatorEditor
                state={editing}
                onChange={(patch) => setEditing((e) => ({ ...e, data: { ...e.data, ...patch } }))}
                onClose={() => setEditing(null)}
                onSubmit={save}
                submitting={submitting}
            />

            <OperatorDetails
                company={viewing}
                onClose={() => setViewing(null)}
                onDelete={() => setPendingDelete(viewing)}
                onCopyReference={copyReference}
                copiedRef={copiedRef}
            />

            <ConfirmDialog
                open={Boolean(pendingStatus)}
                onClose={() => setPendingStatus(null)}
                onConfirm={confirmStatus}
                loading={submitting}
                tone={pendingStatus?.target === 'ACTIVE' ? 'primary' : 'danger'}
                title={pendingStatus?.target === 'ACTIVE' ? 'Activate this operator?' : 'Suspend this operator?'}
                confirmLabel={pendingStatus?.target === 'ACTIVE' ? 'Activate' : 'Suspend'}
                message={
                    pendingStatus?.target === 'ACTIVE' ? (
                        <p>
                            <span className="font-medium text-ink-900">{pendingStatus?.company?.name}</span> will be
                            able to sign in, and their approved sites will start appearing on their public feed.
                        </p>
                    ) : (
                        <>
                            <p>
                                <span className="font-medium text-ink-900">{pendingStatus?.company?.name}</span> will be
                                blocked from signing in, and their public feed will stop returning data.
                            </p>
                            <p className="mt-2">Their records are kept, and you can reactivate them at any time.</p>
                        </>
                    )
                }
            />

            <ConfirmDialog
                open={Boolean(pendingDelete)}
                onClose={() => setPendingDelete(null)}
                onConfirm={confirmDelete}
                loading={submitting}
                title="Delete this operator?"
                confirmLabel="Delete everything"
                message={
                    <>
                        <p>
                            <span className="font-medium text-ink-900">{pendingDelete?.name}</span> will be deleted,
                            along with every site, charge point, connector, tariff, user and API key belonging to them.
                        </p>
                        <p className="mt-2 font-medium text-rose-700">This cannot be undone. Suspending is usually what you want instead.</p>
                    </>
                }
            />
        </>
    );
}

function OperatorEditor({ state, onChange, onClose, onSubmit, submitting }) {
    if (!state) return null;

    const { mode, data } = state;

    return (
        <Modal
            open
            onClose={onClose}
            size="md"
            title={mode === 'create' ? 'Add an operator' : 'Edit operator'}
            description="The feed reference is how data consumers address this operator's public endpoint."
            icon={Building2}
            footer={
                <>
                    <Button variant="secondary" onClick={onClose} disabled={submitting}>Cancel</Button>
                    <Button variant="primary" onClick={onSubmit} loading={submitting}>
                        {mode === 'create' ? 'Add operator' : 'Save changes'}
                    </Button>
                </>
            }
        >
            <form onSubmit={onSubmit} className="space-y-4">
                <TextField
                    label="Company name"
                    required
                    hint="Published as the operator on every one of their sites."
                    value={data.name}
                    onChange={(v) => onChange({ name: v })}
                    placeholder="e.g. Adam Street Charging Ltd"
                />
                <TextField
                    label="Contact email"
                    required
                    type="email"
                    hint="Where platform notices go."
                    value={data.contactEmail}
                    onChange={(v) => onChange({ contactEmail: v })}
                    placeholder="ops@example.com"
                />
                <TextField
                    label="Feed reference"
                    hint="Used in their public feed URL. Leave blank to generate one automatically."
                    value={data.operatorReferenceId}
                    onChange={(v) => onChange({ operatorReferenceId: v })}
                    inputClassName="font-mono"
                    placeholder="e.g. ADAMSTREET01"
                />
            </form>
        </Modal>
    );
}

function OperatorDetails({ company, onClose, onDelete, onCopyReference, copiedRef }) {
    if (!company) return null;

    const status = company.status || 'PENDING';

    return (
        <Modal
            open
            onClose={onClose}
            size="md"
            title={company.name}
            description={company.contactEmail}
            icon={Building2}
            footer={
                <>
                    <Button variant="dangerGhost" icon={Trash2} onClick={onDelete} className="mr-auto">
                        Delete operator
                    </Button>
                    <Button variant="secondary" onClick={onClose}>Close</Button>
                </>
            }
        >
            <div className="space-y-4">
                <Badge tone={STATUS_TONES[status] || 'neutral'} dot>{STATUS_LABELS[status] || status}</Badge>

                <dl className="grid gap-3 sm:grid-cols-2">
                    <Detail label="Sites" value={company._count?.locations ?? company.locationsCount ?? 0} />
                    <Detail label="Users" value={company._count?.users ?? company.usersCount ?? 0} />
                    <Detail label="Added" value={formatDateTime(company.createdAt)} />
                    <Detail label="Last change" value={formatDateTime(company.updatedAt)} />
                </dl>

                <div>
                    <p className="section-title mb-2"><Globe size={14} /> Public feed</p>
                    {company.operatorReferenceId ? (
                        <button
                            type="button"
                            onClick={() => onCopyReference(company.operatorReferenceId)}
                            className="flex w-full cursor-pointer items-center gap-2 rounded-lg border border-ink-200 bg-ink-50 px-3 py-2.5 text-left transition-colors hover:border-ink-300"
                        >
                            <code className="min-w-0 flex-1 truncate font-mono text-xs text-ink-700">
                                /open-data/public/location/{company.operatorReferenceId}
                            </code>
                            {copiedRef === company.operatorReferenceId
                                ? <Check size={14} className="shrink-0 text-volt-600" />
                                : <Copy size={14} className="shrink-0 text-ink-400" />}
                        </button>
                    ) : (
                        <Callout tone="warning" icon={Globe} title="No feed reference">
                            Assign one before this operator&apos;s data can be published.
                        </Callout>
                    )}
                </div>

                <Link prefetch={false} href="/open-data/compliance" className="link text-sm">
                    Check this operator&apos;s data quality
                </Link>
            </div>
        </Modal>
    );
}

function Detail({ label, value }) {
    return (
        <div className="rounded-lg border border-ink-200 bg-ink-50/60 px-3 py-2">
            <dt className="text-xs font-medium text-ink-500">{label}</dt>
            <dd className="mt-0.5 text-sm text-ink-900">{value ?? '—'}</dd>
        </div>
    );
}
