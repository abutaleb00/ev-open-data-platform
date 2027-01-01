'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import {
    AlertTriangle, Building2, Eye, MapPin, PencilLine, Plug, Plus, PoundSterling,
    Trash2, Zap
} from 'lucide-react';

import api from '@/lib/axios';
import { useAuthStore } from '@/store/authStore';
import { ocpiLabel, formatPower } from '@/lib/ocpi';
import {
    Badge, Button, Callout, Card, ConfirmDialog, DataTable, EmptyState, LoadingBlock,
    PageHeader, SearchInput, StatGrid, StatTile, StatusBadge, Toolbar, useToast,
    toastApiError
} from '@/components/ui';

export default function ConnectorsPage() {
    const { user } = useAuthStore();
    const toast = useToast();
    const isSuperAdmin = user?.role === 'SUPER_ADMIN';

    const [connectors, setConnectors] = useState([]);
    const [chargePoints, setChargePoints] = useState([]);
    const [loading, setLoading] = useState(true);
    const [search, setSearch] = useState('');

    const [pendingDelete, setPendingDelete] = useState(null);
    const [deleting, setDeleting] = useState(false);

    const fetchData = useCallback(async () => {
        try {
            const [connResult, cpResult] = await Promise.allSettled([
                api.get('/connectors'),
                api.get('/charge-points')
            ]);

            if (connResult.status === 'fulfilled' && connResult.value.data?.success) setConnectors(connResult.value.data.data);
            if (cpResult.status === 'fulfilled' && cpResult.value.data?.success) setChargePoints(cpResult.value.data.data);
        } catch (error) {
            toastApiError(toast, error, 'Could not load connectors.');
        } finally {
            setLoading(false);
        }
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, []);

    useEffect(() => { fetchData(); }, [fetchData]);

    const rows = useMemo(() => {
        const query = search.trim().toLowerCase();
        if (!query) return connectors;
        return connectors.filter((conn) =>
            [conn.connectorUid, conn.hardwareId, conn.locationName, conn.companyName, conn.standard]
                .filter(Boolean)
                .some((value) => String(value).toLowerCase().includes(query))
        );
    }, [connectors, search]);

    const unpriced = connectors.filter((c) => !c.tariffId && c.tariffIds.length === 0).length;

    // Counted from the loaded rows so the tiles can't disagree with the table.
    const summary = useMemo(() => {
        const total = connectors.length;
        const priced = total - unpriced;
        const rapid = connectors.filter((c) => (c.maxPowerKw ?? 0) >= 50).length;
        const standards = new Set(connectors.map((c) => c.standard).filter(Boolean)).size;
        const peak = connectors.reduce((max, c) => Math.max(max, c.maxPowerKw ?? 0), 0);
        return { total, priced, rapid, standards, peak };
    }, [connectors, unpriced]);

    const confirmDelete = async () => {
        setDeleting(true);
        try {
            await api.delete(`/connectors/${pendingDelete.id}`);
            toast.success('Connector removed');
            setPendingDelete(null);
            fetchData();
        } catch (error) {
            toastApiError(toast, error, 'Could not delete that connector.');
        } finally {
            setDeleting(false);
        }
    };

    const columns = [
        {
            key: 'connector',
            header: 'Connector',
            render: (conn) => (
                <div className="min-w-0">
                    <p className="truncate text-sm font-medium text-ink-900">{ocpiLabel(conn.standard)}</p>
                    <p className="truncate font-mono text-xs text-ink-500">{conn.connectorUid}</p>
                </div>
            )
        },
        {
            key: 'unit',
            header: 'Charge point',
            hideBelow: 'sm',
            render: (conn) => (
                <div className="min-w-0">
                    <p className="flex items-center gap-1.5 truncate font-mono text-xs text-ink-700">
                        <Zap size={12} className="shrink-0 text-ink-400" />
                        {conn.hardwareId}
                    </p>
                    <p className="flex items-center gap-1.5 truncate text-xs text-ink-500">
                        <MapPin size={11} className="shrink-0 text-ink-400" />
                        {conn.locationName}
                    </p>
                </div>
            )
        },
        {
            key: 'operator',
            header: 'Operator',
            hideBelow: 'lg',
            render: (conn) => (
                <span className="flex items-center gap-1.5 truncate text-ink-600">
                    <Building2 size={13} className="shrink-0 text-ink-400" />
                    {conn.companyName}
                </span>
            )
        },
        {
            key: 'power',
            header: 'Power',
            hideBelow: 'md',
            render: (conn) => (
                <div className="min-w-0">
                    <p className="text-ink-900">{formatPower((conn.maxPowerKw || 0) * 1000)}</p>
                    <p className="text-xs text-ink-500">
                        {ocpiLabel(conn.powerType)} · {conn.voltage} V · {conn.amperage} A
                    </p>
                </div>
            )
        },
        {
            key: 'price',
            header: 'Price',
            render: (conn) =>
                conn.tariff ? (
                    <Badge tone="success">
                        <PoundSterling size={11} />
                        {Number(conn.tariff.pricePerKwh).toFixed(2)}/kWh
                    </Badge>
                ) : conn.tariffIds.length > 0 ? (
                    <Badge tone="info">From feed</Badge>
                ) : (
                    <Badge tone="warning" icon={AlertTriangle}>No price</Badge>
                )
        },
        {
            key: 'status',
            header: 'Status',
            hideBelow: 'sm',
            render: (conn) => <StatusBadge status={conn.status} />
        },
        {
            key: 'actions',
            header: '',
            align: 'right',
            width: '9rem',
            render: (conn) => (
                <div className="flex items-center justify-end gap-1">
                    <Link
                        prefetch={false}
                        href={`/connectors/view?id=${conn.id}`}
                        className="btn btn-ghost btn-sm btn-icon"
                        aria-label={`View connector ${conn.connectorUid}`}
                    >
                        <Eye size={15} />
                    </Link>
                    {/* Editing hardware is Super Admin only; everyone else gets the
                        read-only view above. Hidden rather than disabled. */}
                    {isSuperAdmin && (
                        <Link prefetch={false} href={`/connectors/edit?id=${conn.id}`} className="btn btn-secondary btn-sm">
                            <PencilLine size={13} />
                            Edit
                        </Link>
                    )}
                    {isSuperAdmin && (
                        <Button
                            type="button"
                            variant="ghost"
                            size="sm"
                            icon={Trash2}
                            className="text-ink-400 hover:text-rose-600"
                            onClick={() => setPendingDelete(conn)}
                            aria-label="Delete connector"
                        />
                    )}
                </div>
            )
        }
    ];

    return (
        <>
            <PageHeader
                title="Connectors"
                description="Every plug across your charge points, what it can deliver, and what it costs."
                icon={Plug}
                breadcrumbs={[{ label: 'Infrastructure' }, { label: 'Connectors' }]}
                meta={!loading && <Badge tone="neutral">{connectors.length} connectors</Badge>}
                actions={
                    // Creating hardware is Super Admin only, matching the delete
                    // action below. Hidden rather than disabled for everyone else -
                    // a greyed-out button they can never use is just noise.
                    isSuperAdmin ? (
                        <Link
                            prefetch={false}
                            href="/connectors/edit"
                            className={`btn btn-primary ${chargePoints.length === 0 ? 'pointer-events-none opacity-55' : ''}`}
                        >
                            <Plus size={15} />
                            Add a connector
                        </Link>
                    ) : null
                }
            />

            <div className="space-y-5">
                {!loading && connectors.length > 0 && (
                    <StatGrid columns={4}>
                        <StatTile
                            label="Connectors"
                            value={summary.total}
                            icon={Plug}
                            tone="brand"
                            hint={`${summary.standards} ${summary.standards === 1 ? 'socket type' : 'socket types'}`}
                        />
                        <StatTile
                            label="With a price"
                            value={`${summary.priced}/${summary.total}`}
                            icon={PoundSterling}
                            tone={unpriced === 0 ? 'success' : 'warning'}
                            hint="required by the PCPR 2023"
                        />
                        <StatTile
                            label="Rapid or faster"
                            value={summary.rapid}
                            icon={Zap}
                            tone="neutral"
                            hint="50 kW and above"
                        />
                        <StatTile
                            label="Fastest connector"
                            value={summary.peak > 0 ? formatPower(summary.peak * 1000) : '—'}
                            icon={Zap}
                            tone="neutral"
                            hint="peak published power"
                        />
                    </StatGrid>
                )}

                {unpriced > 0 && (
                    <Callout tone="warning" icon={PoundSterling} title={`${unpriced} connector${unpriced === 1 ? '' : 's'} publish no price`}>
                        The Public Charge Point Regulations 2023 treat pricing as reference data you have to publish.
                        Attach a tariff to each connector.
                    </Callout>
                )}

                {chargePoints.length === 0 && !loading && (
                    <Callout tone="warning" icon={Zap} title="No charge points yet">
                        A connector belongs to a charge point. Add one first.
                    </Callout>
                )}

                <Card>
                    <Toolbar>
                        <SearchInput
                            value={search}
                            onChange={setSearch}
                            placeholder="Search by connector, charge point, site or operator"
                            className="w-full lg:max-w-md"
                        />
                        {search && <Badge tone="neutral">{rows.length} of {connectors.length}</Badge>}
                    </Toolbar>

                    {loading ? (
                        <LoadingBlock label="Loading connectors" />
                    ) : (
                        <DataTable
                            columns={columns}
                            rows={rows}
                            empty={
                                <EmptyState
                                    icon={Plug}
                                    title={search ? 'Nothing matches that' : 'No connectors yet'}
                                    description={
                                        search
                                            ? 'Try a different search.'
                                            : isSuperAdmin
                                                ? 'Add the plugs on each of your charge points.'
                                                : 'Connectors arrive from a partner sync, or a platform administrator adds them for you.'
                                    }
                                    action={
                                        isSuperAdmin && !search && chargePoints.length > 0 && (
                                            <Link prefetch={false} href="/connectors/edit" className="btn btn-primary">
                                                <Plus size={15} />
                                                Add a connector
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
                title="Delete this connector?"
                confirmLabel="Delete connector"
                message={
                    <p>
                        The <span className="font-medium text-ink-900">{ocpiLabel(pendingDelete?.standard)}</span>{' '}
                        connector on <span className="font-mono text-ink-900">{pendingDelete?.hardwareId}</span> will be
                        removed from the public feed. A connector with charging history cannot be deleted.
                    </p>
                }
            />
        </>
    );
}
