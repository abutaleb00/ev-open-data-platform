'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import { Download, MapPin, Receipt, RefreshCw, Zap } from 'lucide-react';

import api from '@/lib/axios';
import { useAuthStore } from '@/store/authStore';
import { formatDateTime } from '@/lib/ocpi';
import {
    Badge, Button, Card, DataTable, EmptyState, LoadingBlock, PageHeader,
    SearchInput, StatGrid, StatTile, Toolbar, useToast, toastApiError
} from '@/components/ui';

const money = (value) => `£${Number(value || 0).toFixed(2)}`;

const formatDuration = (start, end) => {
    if (!start || !end) return '—';
    const ms = new Date(end) - new Date(start);
    if (!Number.isFinite(ms) || ms < 0) return '—';
    const hours = Math.floor(ms / 3600000);
    const minutes = Math.floor((ms % 3600000) / 60000);
    return hours > 0 ? `${hours}h ${minutes}m` : `${minutes}m`;
};

export default function TransactionsPage() {
    const { user } = useAuthStore();
    const toast = useToast();

    const [transactions, setTransactions] = useState([]);
    const [loading, setLoading] = useState(true);
    const [refreshing, setRefreshing] = useState(false);
    const [search, setSearch] = useState('');

    const fetchTransactions = useCallback(async () => {
        try {
            const response = await api.get('/sessions/transactions');
            if (response.data?.success) setTransactions(response.data.data);
        } catch (error) {
            toastApiError(toast, error, 'Could not load transactions.');
        } finally {
            setLoading(false);
            setRefreshing(false);
        }
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, []);

    useEffect(() => { if (user) fetchTransactions(); }, [user, fetchTransactions]);

    const rows = useMemo(() => {
        const query = search.trim().toLowerCase();
        if (!query) return transactions;
        return transactions.filter((t) =>
            [
                String(t.id),
                t.connector?.chargePoint?.location?.name,
                t.connector?.chargePoint?.hardwareId
            ]
                .filter(Boolean)
                .some((value) => String(value).toLowerCase().includes(query))
        );
    }, [transactions, search]);

    const totals = useMemo(
        () =>
            transactions.reduce(
                (acc, t) => ({
                    revenue: acc.revenue + (Number(t.totalCost) || 0),
                    energy: acc.energy + (Number(t.kwhConsumed) || 0)
                }),
                { revenue: 0, energy: 0 }
            ),
        [transactions]
    );

    /**
     * Built in the browser from what's already on screen - no extra endpoint,
     * and what you export is exactly what you were looking at.
     */
    const exportCsv = () => {
        if (rows.length === 0) {
            toast.warning('Nothing to export', 'There are no transactions in the current view.');
            return;
        }

        const escape = (value) => {
            const text = value === null || value === undefined ? '' : String(value);
            return /[",\n]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
        };

        const header = ['Session ID', 'Site', 'Charge point', 'Connector', 'Started', 'Ended', 'Duration', 'kWh', 'Cost'];
        const body = rows.map((t) => [
            t.id,
            t.connector?.chargePoint?.location?.name || '',
            t.connector?.chargePoint?.hardwareId || '',
            t.connectorId,
            t.startTime ? new Date(t.startTime).toISOString() : '',
            t.endTime ? new Date(t.endTime).toISOString() : '',
            formatDuration(t.startTime, t.endTime),
            Number(t.kwhConsumed || 0).toFixed(2),
            Number(t.totalCost || 0).toFixed(2)
        ]);

        const csv = [header, ...body].map((line) => line.map(escape).join(',')).join('\r\n');
        const blob = new Blob([`﻿${csv}`], { type: 'text/csv;charset=utf-8;' });
        const url = URL.createObjectURL(blob);

        const link = document.createElement('a');
        link.href = url;
        link.download = `transactions-${new Date().toISOString().slice(0, 10)}.csv`;
        link.click();
        URL.revokeObjectURL(url);

        toast.success('Exported', `${rows.length} transaction${rows.length === 1 ? '' : 's'} downloaded.`);
    };

    const columns = [
        {
            key: 'id',
            header: 'Session',
            width: '7rem',
            render: (t) => (
                <div className="flex items-center gap-2">
                    <code className="kbd-mono">#{t.id}</code>
                </div>
            )
        },
        {
            key: 'where',
            header: 'Where',
            render: (t) => (
                <div className="min-w-0">
                    <p className="flex items-center gap-1.5 truncate text-ink-900">
                        <MapPin size={13} className="shrink-0 text-ink-400" />
                        {t.connector?.chargePoint?.location?.name || 'Unknown site'}
                    </p>
                    <p className="flex items-center gap-1.5 truncate font-mono text-xs text-ink-500">
                        <Zap size={11} className="shrink-0 text-ink-400" />
                        {t.connector?.chargePoint?.hardwareId || '—'} · plug {t.connectorId}
                    </p>
                </div>
            )
        },
        {
            key: 'when',
            header: 'When',
            hideBelow: 'md',
            render: (t) => (
                <div className="min-w-0">
                    <p className="truncate text-ink-700">{formatDateTime(t.startTime)}</p>
                    <p className="text-xs text-ink-500">{formatDuration(t.startTime, t.endTime)}</p>
                </div>
            )
        },
        {
            key: 'energy',
            header: 'Energy',
            align: 'right',
            hideBelow: 'sm',
            render: (t) => (
                <span className="tabular-nums text-ink-900">{Number(t.kwhConsumed || 0).toFixed(2)} kWh</span>
            )
        },
        {
            key: 'cost',
            header: 'Cost',
            align: 'right',
            render: (t) => (
                <div>
                    <p className="font-medium tabular-nums text-ink-900">{money(t.totalCost)}</p>
                    <p className="text-xs text-ink-500">
                        {t.connector?.tariff ? t.connector.tariff.name : 'No tariff'}
                    </p>
                </div>
            )
        }
    ];

    return (
        <>
            <PageHeader
                title="Transactions"
                description="Completed charging sessions and the revenue they collected."
                icon={Receipt}
                breadcrumbs={[{ label: 'Pricing' }, { label: 'Transactions' }]}
                actions={
                    <>
                        <Button variant="secondary" icon={RefreshCw} loading={refreshing} onClick={() => { setRefreshing(true); fetchTransactions(); }}>
                            Refresh
                        </Button>
                        <Button variant="primary" icon={Download} onClick={exportCsv} disabled={rows.length === 0}>
                            Export CSV
                        </Button>
                    </>
                }
            />

            <div className="space-y-5">
                <StatGrid columns={3}>
                    <StatTile label="Completed sessions" value={transactions.length} icon={Receipt} tone="neutral" />
                    <StatTile label="Total revenue" value={money(totals.revenue)} icon={Receipt} tone="success" />
                    <StatTile
                        label="Total energy"
                        value={`${totals.energy.toLocaleString('en-GB', { maximumFractionDigits: 1 })} kWh`}
                        icon={Zap}
                        tone="brand"
                    />
                </StatGrid>

                <Card>
                    <Toolbar>
                        <SearchInput
                            value={search}
                            onChange={setSearch}
                            placeholder="Search by session, site or charge point"
                            className="w-full lg:max-w-sm"
                        />
                        {search && (
                            <Badge tone="neutral">
                                {rows.length} of {transactions.length}
                            </Badge>
                        )}
                    </Toolbar>

                    {loading ? (
                        <LoadingBlock label="Loading transactions" />
                    ) : (
                        <DataTable
                            columns={columns}
                            rows={rows}
                            empty={
                                <EmptyState
                                    icon={Receipt}
                                    title={search ? 'Nothing matches that' : 'No transactions yet'}
                                    description={
                                        search
                                            ? 'Try a different search.'
                                            : 'Completed charging sessions appear here once drivers start using your network.'
                                    }
                                />
                            }
                        />
                    )}
                </Card>
            </div>
        </>
    );
}
