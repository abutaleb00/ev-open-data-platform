'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import {
    Activity, CheckCircle2, Clock, Globe, RefreshCw, ShieldAlert, Terminal, XCircle
} from 'lucide-react';

import api from '@/lib/axios';
import { useAuthStore } from '@/store/authStore';
import { formatDateTime, formatRelative } from '@/lib/ocpi';
import {
    Badge, Button, Callout, Card, DataTable, EmptyState, LoadingBlock, Modal,
    PageHeader, SearchInput, Segmented, SelectField, StatGrid, StatTile, Toolbar,
    useToast, toastApiError
} from '@/components/ui';

const PAGE_SIZE = 15;

const formatIp = (ip) => {
    if (!ip) return '127.0.0.1';
    if (ip === '::1' || ip === '::ffff:127.0.0.1') return '127.0.0.1';
    return ip;
};

function StatusBadgeForCode({ code }) {
    const status = Number(code);
    if (status >= 200 && status < 300) return <Badge tone="success" icon={CheckCircle2}>{status}</Badge>;
    if (status === 429) return <Badge tone="danger" icon={ShieldAlert}>429 throttled</Badge>;
    if (status >= 500) return <Badge tone="danger" icon={XCircle}>{status}</Badge>;
    return <Badge tone="warning" icon={XCircle}>{status || '—'}</Badge>;
}

export default function RequestLogsPage() {
    const { user } = useAuthStore();
    const toast = useToast();
    const isSuperAdmin = user?.role === 'SUPER_ADMIN';

    const [logs, setLogs] = useState([]);
    const [summary, setSummary] = useState(null);
    const [loading, setLoading] = useState(true);
    const [refreshing, setRefreshing] = useState(false);

    const [days, setDays] = useState('7');
    const [operatorRef, setOperatorRef] = useState('');
    const [search, setSearch] = useState('');
    const [statusFilter, setStatusFilter] = useState('ALL');
    const [selected, setSelected] = useState(null);

    const load = useCallback(async () => {
        try {
            const params = new URLSearchParams({ days, limit: '100' });
            if (operatorRef.trim()) params.append('operator_reference_id', operatorRef.trim());

            const response = await api.get(`/open-data/admin/traffic-metrics?${params.toString()}`);
            setLogs(response.data?.recent_logs || []);
            setSummary(response.data?.summary || null);
        } catch (error) {
            toastApiError(toast, error, 'Could not load request logs.');
        } finally {
            setLoading(false);
            setRefreshing(false);
        }
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [days, operatorRef]);

    useEffect(() => {
        const timer = setTimeout(() => load(), 300);
        return () => clearTimeout(timer);
    }, [load]);

    const filtered = useMemo(() => {
        const query = search.trim().toLowerCase();

        return logs.filter((log) => {
            const code = Number(log.status_code ?? log.statusCode ?? 0);

            const matchesStatus =
                statusFilter === 'ALL' ? true
                    : statusFilter === 'SUCCESS' ? code >= 200 && code < 300
                        : statusFilter === 'THROTTLED' ? code === 429
                            : code >= 400 && code !== 429;

            if (!matchesStatus) return false;
            if (!query) return true;

            return [log.ip, log.endpoint, log.operator_reference_id, log.user_agent]
                .filter(Boolean)
                .some((value) => String(value).toLowerCase().includes(query));
        });
    }, [logs, search, statusFilter]);

    const columns = [
        {
            key: 'when',
            header: 'When',
            width: '11rem',
            render: (log) => (
                <div className="min-w-0">
                    <p className="truncate text-ink-900">{formatRelative(log.timestamp)}</p>
                    <p className="truncate text-xs text-ink-500">{formatDateTime(log.timestamp)}</p>
                </div>
            )
        },
        {
            key: 'endpoint',
            header: 'Request',
            render: (log) => (
                <div className="min-w-0">
                    <p className="flex items-center gap-1.5 truncate">
                        <Badge tone="neutral">{log.method}</Badge>
                        <code className="truncate font-mono text-xs text-ink-700">{log.endpoint}</code>
                    </p>
                    {log.operator_reference_id && (
                        <p className="mt-0.5 truncate font-mono text-xs text-ink-400">{log.operator_reference_id}</p>
                    )}
                </div>
            )
        },
        {
            key: 'ip',
            header: 'From',
            hideBelow: 'md',
            width: '11rem',
            render: (log) => <code className="font-mono text-xs text-ink-600">{formatIp(log.ip)}</code>
        },
        {
            key: 'status',
            header: 'Result',
            width: '9rem',
            render: (log) => <StatusBadgeForCode code={log.status_code ?? log.statusCode} />
        },
        {
            key: 'agent',
            header: 'Client',
            hideBelow: 'lg',
            render: (log) => (
                <span className="block max-w-[18rem] truncate text-xs text-ink-500" title={log.user_agent || ''}>
                    {log.user_agent || 'Not reported'}
                </span>
            )
        }
    ];

    if (loading) return <LoadingBlock label="Loading request logs" />;

    return (
        <>
            <PageHeader
                title="Request logs"
                description="Every call made to the public feed, including the ones that were rate limited."
                icon={Terminal}
                breadcrumbs={[{ label: 'Open data' }, { label: 'Request logs' }]}
                actions={
                    <Button variant="primary" icon={RefreshCw} loading={refreshing} onClick={() => { setRefreshing(true); load(); }}>
                        Refresh
                    </Button>
                }
            />

            <div className="space-y-5">
                {summary && (
                    <StatGrid columns={4}>
                        <StatTile
                            label="Requests"
                            value={summary.total_requests}
                            icon={Activity}
                            tone="neutral"
                            hint={`in the last ${summary.timeframe_days} days`}
                        />
                        <StatTile label="Successful" value={summary.success_requests} icon={CheckCircle2} tone="success" />
                        <StatTile
                            label="Rate limited"
                            value={summary.rate_limited_requests}
                            icon={ShieldAlert}
                            tone={summary.rate_limited_requests > 0 ? 'warning' : 'neutral'}
                        />
                        <StatTile
                            label="Errors"
                            value={(summary.client_error_requests || 0) + (summary.server_error_requests || 0)}
                            icon={XCircle}
                            tone={(summary.client_error_requests || 0) + (summary.server_error_requests || 0) > 0 ? 'danger' : 'neutral'}
                        />
                    </StatGrid>
                )}

                <Card>
                    <Toolbar>
                        <div className="flex w-full flex-wrap gap-2 lg:max-w-2xl">
                            <SearchInput
                                value={search}
                                onChange={setSearch}
                                placeholder="Search by IP, endpoint or client"
                                className="min-w-[14rem] flex-1"
                            />
                            {isSuperAdmin && (
                                <SearchInput
                                    value={operatorRef}
                                    onChange={setOperatorRef}
                                    placeholder="Operator reference"
                                    className="min-w-[12rem] flex-1"
                                />
                            )}
                            <SelectField
                                className="w-36"
                                value={days}
                                onChange={(v) => setDays(v || '7')}
                                options={[
                                    { value: '1', label: 'Last 24 hours' },
                                    { value: '7', label: 'Last 7 days' },
                                    { value: '30', label: 'Last 30 days' },
                                    { value: '90', label: 'Last 90 days' }
                                ]}
                                required
                            />
                        </div>

                        <Segmented
                            value={statusFilter}
                            onChange={setStatusFilter}
                            options={[
                                { value: 'ALL', label: 'All' },
                                { value: 'SUCCESS', label: 'Successful' },
                                { value: 'THROTTLED', label: 'Throttled' },
                                { value: 'ERROR', label: 'Errors' }
                            ]}
                        />
                    </Toolbar>

                    {/* DataTable now pages and offers rows-per-page itself, so the
                        page no longer slices the rows or renders its own bar. */}
                    <DataTable
                        columns={columns}
                        rows={filtered}
                        pageSize={PAGE_SIZE}
                        onRowClick={(log) => setSelected(log)}
                        empty={
                            <EmptyState
                                icon={Globe}
                                title={logs.length === 0 ? 'No requests in this period' : 'Nothing matches those filters'}
                                description={
                                    logs.length === 0
                                        ? 'When someone reads your public feed, the call is recorded here.'
                                        : 'Try widening the time range or clearing the search.'
                                }
                            />
                        }
                    />
                </Card>
            </div>

            <Modal
                open={Boolean(selected)}
                onClose={() => setSelected(null)}
                size="md"
                title="Request detail"
                icon={Terminal}
                footer={<Button variant="secondary" onClick={() => setSelected(null)}>Close</Button>}
            >
                {selected && (
                    <div className="space-y-4">
                        {/* The request line itself, as it was made - method, path
                            and outcome in one place instead of three table rows. */}
                        <div className="overflow-hidden rounded-xl border border-ink-800 bg-ink-950">
                            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-white/10 px-3 py-2">
                                <span className="font-mono text-[11px] font-bold uppercase tracking-wider text-ink-400">
                                    Request
                                </span>
                                <StatusBadgeForCode code={selected.status_code ?? selected.statusCode} />
                            </div>
                            <div className="px-3 py-3">
                                <code className="flex flex-wrap items-baseline gap-2 font-mono text-xs leading-relaxed text-ink-200">
                                    <span className="font-bold text-volt-400">{selected.method}</span>
                                    <span className="break-all">{selected.endpoint}</span>
                                </code>
                            </div>
                        </div>

                        <dl className="grid gap-3 sm:grid-cols-2">
                            <DetailTile
                                icon={Globe}
                                label="Caller IP"
                                value={<code className="font-mono text-sm text-ink-900">{formatIp(selected.ip)}</code>}
                            />
                            <DetailTile
                                icon={Terminal}
                                label="Operator"
                                value={selected.operator_reference_id
                                    ? <code className="font-mono text-sm text-ink-900">{selected.operator_reference_id}</code>
                                    : <span className="text-sm text-ink-400">Not scoped to an operator</span>}
                            />
                            <DetailTile
                                icon={Clock}
                                label="When"
                                value={
                                    <span className="text-sm text-ink-900">
                                        {formatDateTime(selected.timestamp)}
                                        <span className="ml-1.5 text-xs text-ink-500">
                                            ({formatRelative(selected.timestamp)})
                                        </span>
                                    </span>
                                }
                            />
                            <DetailTile
                                icon={Activity}
                                label="Client"
                                value={
                                    <span className="break-all text-xs leading-relaxed text-ink-700">
                                        {selected.user_agent || 'Not reported'}
                                    </span>
                                }
                            />
                        </dl>

                        {Number(selected.status_code ?? selected.statusCode) === 429 && (
                            <Callout
                                tone="warning"
                                icon={ShieldAlert}
                                title="This caller hit the rate limit"
                            >
                                They were asked to retry later. If this is a legitimate partner, raise the feed
                                rate limit in System alerts.
                            </Callout>
                        )}
                    </div>
                )}
            </Modal>
        </>
    );
}

function DetailTile({ icon: Icon, label, value }) {
    return (
        <div className="min-w-0 rounded-xl border border-ink-200 bg-ink-50 px-3.5 py-3">
            <dt className="flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-ink-500">
                <Icon size={12} className="text-ink-400" />
                {label}
            </dt>
            <dd className="mt-1.5 min-w-0 break-words">{value}</dd>
        </div>
    );
}
