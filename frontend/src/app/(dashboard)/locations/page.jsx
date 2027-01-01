'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import {
    Building2, Check, CheckCircle2, Clock, Copy, Eye, Image as ImageIcon,
    MapPin, PencilLine, Trash2, Zap
} from 'lucide-react';

import api from '@/lib/axios';
import { useAuthStore } from '@/store/authStore';
import {
    Badge, Button, Card, ComplianceScore, ConfirmDialog, DataTable,
    EmptyState, LoadingBlock, PageHeader, SearchInput, Segmented,
    StatGrid, StatTile, Toolbar, useToast, toastApiError
} from '@/components/ui';

const STATUS_FILTERS = [
    { value: '', label: 'All' },
    { value: 'approved', label: 'Published' },
    { value: 'pending', label: 'Awaiting approval' }
];

export default function SitesPage() {
    const { user } = useAuthStore();
    const toast = useToast();

    const [locations, setLocations] = useState([]);
    const [complianceById, setComplianceById] = useState({});
    const [loading, setLoading] = useState(true);
    const [search, setSearch] = useState('');
    const [statusFilter, setStatusFilter] = useState('');

    const [pendingDelete, setPendingDelete] = useState(null);
    const [deleting, setDeleting] = useState(false);
    const [copiedRef, setCopiedRef] = useState(null);

    const isSuperAdmin = user?.role === 'SUPER_ADMIN';

    const fetchLocations = useCallback(async () => {
        setLoading(true);
        try {
            const params = new URLSearchParams();
            if (search.trim()) params.append('search', search.trim());
            if (statusFilter) params.append('status', statusFilter);

            const response = await api.get(`/locations?${params.toString()}`);
            if (response.data?.success) setLocations(response.data.data);
        } catch (error) {
            toastApiError(toast, error, 'Could not load your sites.');
        } finally {
            setLoading(false);
        }
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [search, statusFilter]);

    useEffect(() => {
        const timer = setTimeout(fetchLocations, 300);
        return () => clearTimeout(timer);
    }, [fetchLocations]);

    // Data quality is fetched once alongside the list so every row can show
    // its score without the user having to open each site to discover there is
    // a problem with it.
    useEffect(() => {
        api.get('/open-data/compliance')
            .then((res) => {
                const byId = {};
                for (const row of res.data?.data?.locations || []) byId[row.id] = row;
                setComplianceById(byId);
            })
            .catch(() => setComplianceById({}));
    }, []);

    const copyReference = async (reference) => {
        try {
            await navigator.clipboard.writeText(reference);
            setCopiedRef(reference);
            setTimeout(() => setCopiedRef((v) => (v === reference ? null : v)), 1500);
        } catch (_) {
            toast.error('Could not copy', 'Your browser blocked clipboard access.');
        }
    };

    const confirmDelete = async () => {
        setDeleting(true);
        try {
            await api.delete(`/locations/${pendingDelete.id}`);
            toast.success('Site deleted', `"${pendingDelete.name}" and its charge points were removed.`);
            setPendingDelete(null);
            setDetailsFor(null);
            fetchLocations();
        } catch (error) {
            toastApiError(toast, error, 'Could not delete that site.');
        } finally {
            setDeleting(false);
        }
    };

    // Counted from the rows on screen rather than a separate query, so the
    // tiles can't disagree with the table underneath them.
    const summary = useMemo(() => {
        const published = locations.filter((l) => l.isApproved).length;
        const chargePoints = locations.reduce(
            (sum, l) => sum + (l.chargePointsCount ?? l.chargePoints?.length ?? 0),
            0
        );
        const withPhotos = locations.filter((l) => (l.images?.length ?? 0) > 0).length;

        const scored = locations
            .map((l) => complianceById[l.id]?.score)
            .filter((s) => typeof s === 'number');
        const averageScore = scored.length
            ? Math.round(scored.reduce((a, b) => a + b, 0) / scored.length)
            : null;
        const needsWork = locations.filter((l) => {
            const report = complianceById[l.id];
            return report && (report.errorCount > 0 || report.status === 'blocked');
        }).length;

        return {
            total: locations.length,
            published,
            pending: locations.length - published,
            chargePoints,
            withPhotos,
            averageScore,
            needsWork,
            scoredCount: scored.length
        };
    }, [locations, complianceById]);

    const columns = [
        {
            key: 'name',
            header: 'Site',
            render: (loc) => (
                <div className="min-w-0">
                    <p className="table-cell-strong truncate">{loc.name}</p>
                    <p className="truncate text-xs text-ink-500">{loc.address}</p>
                </div>
            )
        },
        {
            key: 'place',
            header: 'Town',
            hideBelow: 'sm',
            render: (loc) => (
                <div className="min-w-0">
                    <p className="truncate text-ink-700">{loc.city || '—'}</p>
                    <p className="font-mono text-xs text-ink-400">{loc.postcode}</p>
                </div>
            )
        },
        {
            key: 'operator',
            header: 'Operator',
            hideBelow: 'lg',
            render: (loc) => (
                <div className="min-w-0">
                    <p className="flex items-center gap-1.5 truncate text-ink-700">
                        <Building2 size={13} className="shrink-0 text-ink-400" />
                        {loc.operator?.name || loc.companyName || '—'}
                    </p>
                    {loc.operatorReferenceId ? (
                        <button
                            type="button"
                            onClick={() => copyReference(loc.operatorReferenceId)}
                            title="Copy this operator's feed reference"
                            className="mt-1 inline-flex cursor-pointer items-center gap-1.5 rounded-md border border-ink-200 bg-ink-50 px-1.5 py-0.5 transition-colors hover:border-ink-300"
                        >
                            <span className="font-mono text-xs text-ink-500">{loc.operatorReferenceId}</span>
                            {copiedRef === loc.operatorReferenceId
                                ? <Check size={10} className="text-volt-600" />
                                : <Copy size={10} className="text-ink-400" />}
                        </button>
                    ) : (
                        <span className="text-xs text-ink-400">No feed reference</span>
                    )}
                </div>
            )
        },
        {
            key: 'units',
            header: 'Units',
            align: 'center',
            hideBelow: 'md',
            width: '5rem',
            render: (loc) => (
                <Badge tone="neutral">
                    <Zap size={11} />
                    {loc.chargePointsCount ?? loc.chargePoints?.length ?? 0}
                </Badge>
            )
        },
        {
            key: 'photos',
            header: 'Photos',
            align: 'center',
            hideBelow: 'lg',
            width: '5.5rem',
            render: (loc) =>
                loc.images?.length > 0
                    ? <Badge tone="brand"><ImageIcon size={11} />{loc.images.length}</Badge>
                    : <span className="text-xs text-ink-400">None</span>
        },
        {
            key: 'quality',
            header: 'Data quality',
            hideBelow: 'md',
            width: '9rem',
            render: (loc) => {
                const report = complianceById[loc.id];
                if (!report) return <span className="text-xs text-ink-400">—</span>;
                return (
                    <div className="flex items-center gap-2">
                        <ComplianceScore score={report.score} status={report.status} size={30} />
                        <div className="min-w-0 text-xs">
                            {report.errorCount > 0
                                ? <span className="text-rose-600">{report.errorCount} to fix</span>
                                : report.warningCount > 0
                                    ? <span className="text-orange-600">{report.warningCount} to review</span>
                                    : <span className="text-volt-700">Clean</span>}
                        </div>
                    </div>
                );
            }
        },
        {
            key: 'status',
            header: 'Feed',
            render: (loc) =>
                loc.isApproved
                    ? <Badge tone="success" icon={CheckCircle2}>Published</Badge>
                    : <Badge tone="warning" icon={Clock}>Awaiting</Badge>
        },
        {
            key: 'actions',
            header: '',
            align: 'right',
            width: '8rem',
            render: (loc) => (
                <div className="flex items-center justify-end gap-1">
                    {/* Full page rather than a modal - a site has photos, charge
                        points, opening hours and its feed record, which is more
                        than a dialog should hold, and it gives the view its own
                        shareable URL. */}
                    <Link
                        prefetch={false}
                        href={`/locations/view?id=${loc.id}`}
                        className="btn btn-ghost btn-sm btn-icon"
                        aria-label={`View ${loc.name}`}
                    >
                        <Eye size={15} />
                    </Link>
                    <Link
                        prefetch={false}
                        href={`/locations/enrich?id=${loc.id}`}
                        className="btn btn-secondary btn-sm"
                    >
                        <PencilLine size={13} />
                        Edit
                    </Link>
                    {isSuperAdmin && (
                        <Button
                            type="button"
                            variant="ghost"
                            size="sm"
                            icon={Trash2}
                            className="text-ink-400 hover:text-rose-600"
                            onClick={() => setPendingDelete(loc)}
                            aria-label={`Delete ${loc.name}`}
                        />
                    )}
                </div>
            )
        }
    ];

    return (
        <>
            <PageHeader
                title="Sites"
                description="Every place where your charge points are installed, and how complete each one's open data is."
                icon={MapPin}
                meta={
                    !loading && (
                        <>
                            <Badge tone="neutral">{summary.total} total</Badge>
                            <Badge tone="success" dot>{summary.published} published</Badge>
                            {summary.pending > 0 && <Badge tone="warning" dot>{summary.pending} awaiting approval</Badge>}
                        </>
                    )
                }
            />

            {!loading && locations.length > 0 && (
                <StatGrid columns={4} className="mb-5">
                    <StatTile
                        label="Sites on the feed"
                        value={summary.published}
                        icon={MapPin}
                        tone="brand"
                        hint={summary.pending > 0
                            ? `${summary.pending} awaiting approval`
                            : 'all published'}
                    />
                    <StatTile
                        label="Charge points"
                        value={summary.chargePoints}
                        icon={Zap}
                        tone="neutral"
                        hint={`across ${summary.total} ${summary.total === 1 ? 'site' : 'sites'}`}
                    />
                    <StatTile
                        label="Sites with photos"
                        value={`${summary.withPhotos}/${summary.total}`}
                        icon={ImageIcon}
                        tone={summary.withPhotos === summary.total ? 'success' : 'warning'}
                        hint="drivers find the bays faster"
                    />
                    <StatTile
                        label="Average data quality"
                        value={summary.averageScore === null ? '—' : `${summary.averageScore}/100`}
                        icon={CheckCircle2}
                        tone={
                            summary.averageScore === null ? 'neutral'
                                : summary.averageScore >= 80 ? 'success'
                                    : summary.averageScore >= 50 ? 'warning' : 'danger'
                        }
                        hint={summary.needsWork > 0
                            ? `${summary.needsWork} need${summary.needsWork === 1 ? 's' : ''} fixing`
                            : 'nothing to fix'}
                    />
                </StatGrid>
            )}

            <Card>
                <Toolbar>
                    <SearchInput
                        value={search}
                        onChange={setSearch}
                        placeholder="Search by name, town or postcode"
                        className="w-full lg:max-w-sm"
                    />
                    <Segmented value={statusFilter} onChange={setStatusFilter} options={STATUS_FILTERS} />
                </Toolbar>

                {loading ? (
                    <LoadingBlock label="Loading sites" />
                ) : (
                    <DataTable
                        columns={columns}
                        rows={locations}
                        empty={
                            <EmptyState
                                icon={MapPin}
                                title={search || statusFilter ? 'No sites match that' : 'No sites yet'}
                                description={
                                    search || statusFilter
                                        ? 'Try a different search or clear the filter.'
                                        : 'Sites appear here once they are synced from your systems or added by an administrator.'
                                }
                            />
                        }
                    />
                )}
            </Card>

            <ConfirmDialog
                open={Boolean(pendingDelete)}
                onClose={() => setPendingDelete(null)}
                onConfirm={confirmDelete}
                loading={deleting}
                title="Delete this site?"
                confirmLabel="Delete site"
                message={
                    <>
                        <p>
                            <span className="font-medium text-ink-900">{pendingDelete?.name}</span> will be deleted,
                            along with every charge point, connector and photo attached to it.
                        </p>
                        <p className="mt-2">It disappears from the public feed immediately. This cannot be undone.</p>
                    </>
                }
            />
        </>
    );
}
function Detail({ label, value, mono = false }) {
    return (
        <div className="rounded-lg border border-ink-200 bg-ink-50/60 px-3 py-2">
            <dt className="text-xs font-medium text-ink-500">{label}</dt>
            <dd className={`mt-0.5 text-sm text-ink-900 ${mono ? 'font-mono' : ''}`}>{value || '—'}</dd>
        </div>
    );
}
