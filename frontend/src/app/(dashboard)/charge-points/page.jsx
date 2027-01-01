'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import {
    AlertTriangle, Building2, CheckCircle2, Clock, Eye, MapPin, PencilLine,
    Plug, Plus, Trash2, Zap
} from 'lucide-react';

import api from '@/lib/axios';
import { useAuthStore } from '@/store/authStore';
import {
    Badge, Button, Callout, Card, ConfirmDialog, DataTable, EmptyState,
    LoadingBlock, PageHeader, SearchInput, Segmented, StatGrid, StatTile,
    StatusBadge, Toolbar, useToast, toastApiError
} from '@/components/ui';

export default function ChargePointsPage() {
    const { user } = useAuthStore();
    const toast = useToast();
    const isSuperAdmin = user?.role === 'SUPER_ADMIN';

    const [chargePoints, setChargePoints] = useState([]);
    const [locations, setLocations] = useState([]);
    const [loading, setLoading] = useState(true);
    const [search, setSearch] = useState('');
    const [statusFilter, setStatusFilter] = useState('');

    const [pendingDelete, setPendingDelete] = useState(null);
    const [deleting, setDeleting] = useState(false);

    const fetchData = useCallback(async () => {
        try {
            const [cpResult, locResult] = await Promise.allSettled([
                api.get('/charge-points'),
                api.get('/locations')
            ]);

            if (cpResult.status === 'fulfilled' && cpResult.value.data?.success) {
                setChargePoints(cpResult.value.data.data);
            }
            if (locResult.status === 'fulfilled' && locResult.value.data?.success) {
                setLocations(locResult.value.data.data);
            }
        } catch (error) {
            toastApiError(toast, error, 'Could not load charge points.');
        } finally {
            setLoading(false);
        }
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, []);

    useEffect(() => { if (user) fetchData(); }, [user, fetchData]);

    const rows = useMemo(() => {
        const query = search.trim().toLowerCase();
        return chargePoints.filter((cp) => {
            if (statusFilter && cp.status !== statusFilter) return false;
            if (!query) return true;
            return [cp.hardwareId, cp.evseUid, cp.locationName, cp.companyName]
                .filter(Boolean)
                .some((value) => String(value).toLowerCase().includes(query));
        });
    }, [chargePoints, search, statusFilter]);

    const needsIdFix = chargePoints.filter(
        (cp) => cp.publishedEvseId && cp.hardwareId !== cp.publishedEvseId
    ).length;

    // Counted from the loaded rows so the tiles can't disagree with the table.
    const summary = useMemo(() => {
        const total = chargePoints.length;
        const available = chargePoints.filter((cp) => cp.status === 'AVAILABLE').length;
        const outOfService = chargePoints.filter(
            (cp) => cp.status === 'OUTOFORDER' || cp.status === 'INOPERATIVE' || cp.status === 'BLOCKED'
        ).length;
        const connectors = chargePoints.reduce((sum, cp) => sum + (cp.connectorsCount ?? 0), 0);
        const published = chargePoints.filter((cp) => cp.isApproved).length;
        return { total, available, outOfService, connectors, published };
    }, [chargePoints]);

    const confirmDelete = async () => {
        setDeleting(true);
        try {
            await api.delete(`/charge-points/${pendingDelete.id}`);
            toast.success('Charge point removed', `"${pendingDelete.hardwareId}" and its connectors were deleted.`);
            setPendingDelete(null);
            fetchData();
        } catch (error) {
            toastApiError(toast, error, 'Could not delete that charge point.');
        } finally {
            setDeleting(false);
        }
    };

    const columns = [
        {
            key: 'hardwareId',
            header: 'Unit',
            render: (cp) => {
                const mismatch = cp.publishedEvseId && cp.hardwareId !== cp.publishedEvseId;
                return (
                    <div className="min-w-0">
                        <p className="truncate font-mono text-sm font-medium text-ink-900">{cp.hardwareId}</p>
                        <p className="flex items-center gap-1.5 truncate text-xs text-ink-500">
                            {mismatch
                                ? <Badge tone="danger" icon={AlertTriangle}>Invalid ID format</Badge>
                                : <span className="font-mono">{cp.evseUid}</span>}
                            {cp.floorLevel && <span>· Level {cp.floorLevel}</span>}
                        </p>
                    </div>
                );
            }
        },
        {
            key: 'location',
            header: 'Site',
            hideBelow: 'sm',
            render: (cp) => (
                <span className="flex items-center gap-1.5 text-ink-700">
                    <MapPin size={13} className="shrink-0 text-ink-400" />
                    <span className="truncate">{cp.locationName}</span>
                </span>
            )
        },
        {
            key: 'operator',
            header: 'Operator',
            hideBelow: 'lg',
            render: (cp) => (
                <span className="flex items-center gap-1.5 text-ink-600">
                    <Building2 size={13} className="shrink-0 text-ink-400" />
                    <span className="truncate">{cp.companyName}</span>
                </span>
            )
        },
        {
            key: 'connectors',
            header: 'Connectors',
            align: 'center',
            hideBelow: 'md',
            width: '7rem',
            render: (cp) => <Badge tone="neutral"><Plug size={11} />{cp.connectorsCount ?? 0}</Badge>
        },
        {
            key: 'status',
            header: 'Status',
            render: (cp) => <StatusBadge status={cp.status} />
        },
        {
            key: 'approval',
            header: 'Feed',
            hideBelow: 'lg',
            render: (cp) =>
                cp.isApproved
                    ? <Badge tone="success" icon={CheckCircle2}>Approved</Badge>
                    : <Badge tone="warning" icon={Clock}>Awaiting</Badge>
        },
        {
            key: 'actions',
            header: '',
            align: 'right',
            width: '9rem',
            render: (cp) => (
                <div className="flex items-center justify-end gap-1">
                    <Link
                        prefetch={false}
                        href={`/charge-points/view?id=${cp.id}`}
                        className="btn btn-ghost btn-sm btn-icon"
                        aria-label={`View ${cp.hardwareId}`}
                    >
                        <Eye size={15} />
                    </Link>
                    {/* Everyone can open the editor: a Super Admin changes anything,
                        a host only the on-site details. The editor locks the rest
                        and labels each locked field. */}
                    <Link
                        prefetch={false}
                        href={`/charge-points/edit?id=${cp.id}`}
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
                            onClick={() => setPendingDelete(cp)}
                            aria-label={`Delete ${cp.hardwareId}`}
                        />
                    )}
                </div>
            )
        }
    ];

    return (
        <>
            <PageHeader
                title="Charge points"
                description="Every charging unit across your sites, and the status each one publishes."
                icon={Zap}
                breadcrumbs={[{ label: 'Infrastructure' }, { label: 'Charge points' }]}
                meta={!loading && <Badge tone="neutral">{chargePoints.length} units</Badge>}
                actions={
                    // Creating hardware is Super Admin only, matching the delete
                    // action below. Hidden rather than disabled for everyone else -
                    // a greyed-out button they can never use is just noise.
                    isSuperAdmin ? (
                        <Link
                            prefetch={false}
                            href="/charge-points/edit"
                            className={`btn btn-primary ${locations.length === 0 ? 'pointer-events-none opacity-55' : ''}`}
                        >
                            <Plus size={15} />
                            Add a charge point
                        </Link>
                    ) : null
                }
            />

            <div className="space-y-5">
                {!loading && chargePoints.length > 0 && (
                    <StatGrid columns={4}>
                        <StatTile
                            label="Available now"
                            value={summary.available}
                            icon={CheckCircle2}
                            tone="success"
                            hint={`of ${summary.total} ${summary.total === 1 ? 'unit' : 'units'}`}
                        />
                        <StatTile
                            label="Out of service"
                            value={summary.outOfService}
                            icon={AlertTriangle}
                            tone={summary.outOfService > 0 ? 'danger' : 'neutral'}
                            hint="faulted, blocked or inoperative"
                        />
                        <StatTile
                            label="Connectors"
                            value={summary.connectors}
                            icon={Plug}
                            tone="neutral"
                            hint="sockets a driver can use"
                        />
                        <StatTile
                            label="Publishable IDs"
                            value={`${summary.total - needsIdFix}/${summary.total}`}
                            icon={Zap}
                            tone={needsIdFix > 0 ? 'warning' : 'success'}
                            hint={needsIdFix > 0 ? `${needsIdFix} not eMI3 format` : 'all eMI3 format'}
                        />
                    </StatGrid>
                )}

                {needsIdFix > 0 && (
                    <Callout tone="danger" icon={AlertTriangle} title={`${needsIdFix} unit${needsIdFix === 1 ? '' : 's'} have an EVSE ID the feed can't publish as-is`}>
                        OCPI requires the eMI3 form — <code className="kbd-mono">GB*ABC*E12345</code>, with no spaces or
                        underscores. Open each unit and use the suggested ID.
                    </Callout>
                )}

                {locations.length === 0 && !loading && (
                    <Callout tone="warning" icon={MapPin} title="No sites yet">
                        A charge point has to live at a site. Add one before deploying hardware.
                    </Callout>
                )}

                <Card>
                    <Toolbar>
                        <SearchInput
                            value={search}
                            onChange={setSearch}
                            placeholder="Search by ID, site or operator"
                            className="w-full lg:max-w-sm"
                        />
                        <Segmented
                            value={statusFilter}
                            onChange={setStatusFilter}
                            options={[
                                { value: '', label: 'All' },
                                { value: 'AVAILABLE', label: 'Available' },
                                { value: 'CHARGING', label: 'In use' },
                                { value: 'OUTOFORDER', label: 'Out of order' },
                                { value: 'UNKNOWN', label: 'Unknown' }
                            ]}
                        />
                    </Toolbar>

                    {loading ? (
                        <LoadingBlock label="Loading charge points" />
                    ) : (
                        <DataTable
                            columns={columns}
                            rows={rows}
                            empty={
                                <EmptyState
                                    icon={Zap}
                                    title={search || statusFilter ? 'Nothing matches that' : 'No charge points yet'}
                                    description={
                                        search || statusFilter
                                            ? 'Try a different search or clear the filter.'
                                            : isSuperAdmin
                                                ? 'Add your first unit, or let a partner sync push them in.'
                                                : 'Units arrive from a partner sync, or a platform administrator adds them for you.'
                                    }
                                    action={
                                        isSuperAdmin && !search && !statusFilter && locations.length > 0 && (
                                            <Link prefetch={false} href="/charge-points/edit" className="btn btn-primary">
                                                <Plus size={15} />
                                                Add a charge point
                                            </Link>
                                        )
                                    }
                                />
                            }
                        />
                    )}
                </Card>
            </div>

            <ConfirmDialog
                open={Boolean(pendingDelete)}
                onClose={() => setPendingDelete(null)}
                onConfirm={confirmDelete}
                loading={deleting}
                title="Delete this charge point?"
                confirmLabel="Delete unit"
                message={
                    <>
                        <p>
                            <span className="font-mono font-medium text-ink-900">{pendingDelete?.hardwareId}</span> and
                            all {pendingDelete?.connectorsCount ?? 0} of its connectors will be deleted.
                        </p>
                        <p className="mt-2">It disappears from the public feed immediately. This cannot be undone.</p>
                    </>
                }
            />
        </>
    );
}
