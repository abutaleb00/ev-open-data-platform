'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import {
    Activity, BarChart3, CheckCircle2, Gauge, Globe, RefreshCw, ShieldAlert,
    Terminal, XCircle
} from 'lucide-react';

import api from '@/lib/axios';
import { useAuthStore } from '@/store/authStore';
import { formatRelative } from '@/lib/ocpi';
import { CATEGORICAL, STATUS } from '@/lib/chartPalette';
import { ChartDataTable } from '@/components/charts/BarChart';
import {
    Badge, Button, Callout, Card, CardBody, CardHeader, EmptyState, LoadingBlock,
    PageHeader, Panel, SearchInput, SelectField, StatGrid, StatTile, Toolbar,
    useToast, toastApiError
} from '@/components/ui';

const formatIp = (ip) => {
    if (!ip) return '127.0.0.1';
    if (ip === '::1' || ip === '::ffff:127.0.0.1') return '127.0.0.1';
    return ip;
};

/** Colour by what the status class means, from the reserved status palette. */
const classColour = (code) => {
    const status = Number(code);
    if (status >= 200 && status < 300) return STATUS.good;
    if (status === 429) return STATUS.serious;
    if (status >= 500) return STATUS.critical;
    if (status >= 400) return STATUS.warning;
    return CATEGORICAL[0];
};

export default function TrafficAnalyticsPage() {
    const { user } = useAuthStore();
    const toast = useToast();
    const isSuperAdmin = user?.role === 'SUPER_ADMIN';

    const [metrics, setMetrics] = useState(null);
    const [telemetry, setTelemetry] = useState(null);
    const [loading, setLoading] = useState(true);
    const [refreshing, setRefreshing] = useState(false);
    const [days, setDays] = useState('7');
    const [operatorRef, setOperatorRef] = useState('');

    const load = useCallback(async () => {
        try {
            const params = new URLSearchParams({ days });
            if (operatorRef.trim()) params.append('operator_reference_id', operatorRef.trim());

            const [metricsResult, telemetryResult] = await Promise.allSettled([
                api.get(`/open-data/admin/traffic-metrics?${params.toString()}`),
                api.get('/open-data/admin/rate-limit-telemetry')
            ]);

            if (metricsResult.status === 'fulfilled') setMetrics(metricsResult.value.data);
            else toastApiError(toast, metricsResult.reason, 'Could not load traffic metrics.');

            if (telemetryResult.status === 'fulfilled' && telemetryResult.value.data?.success) {
                setTelemetry(telemetryResult.value.data.data);
            }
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

    const statusBreakdown = useMemo(() => {
        const breakdown = metrics?.summary?.status_breakdown || {};
        return Object.entries(breakdown)
            .map(([code, count]) => ({ label: code, value: count }))
            .sort((a, b) => Number(a.label) - Number(b.label));
    }, [metrics]);

    const topIps = metrics?.top_client_ips || [];
    const maxIpCount = topIps.length > 0 ? Math.max(...topIps.map((i) => i.count)) : 0;

    if (loading) return <LoadingBlock label="Loading traffic" sublabel="Counting calls to your public feed." />;

    const summary = metrics?.summary || {};
    const errorTotal = (summary.client_error_requests || 0) + (summary.server_error_requests || 0);

    return (
        <>
            <PageHeader
                title="Traffic"
                description="Who is reading your open data feed, how often, and how many of them are being turned away."
                icon={BarChart3}
                breadcrumbs={[{ label: 'Open data' }, { label: 'Traffic' }]}
                actions={
                    <>
                        <Link prefetch={false} href="/open-data/request-logs" className="btn btn-secondary">
                            <Terminal size={15} />
                            Request logs
                        </Link>
                        <Button variant="primary" icon={RefreshCw} loading={refreshing} onClick={() => { setRefreshing(true); load(); }}>
                            Refresh
                        </Button>
                    </>
                }
            />

            <div className="space-y-5">
                <Card>
                    <Toolbar>
                        <div className="flex w-full flex-wrap gap-2 lg:max-w-lg">
                            <SelectField
                                className="w-40"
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
                            {isSuperAdmin && (
                                <SearchInput
                                    value={operatorRef}
                                    onChange={setOperatorRef}
                                    placeholder="Filter by operator reference"
                                    className="min-w-[14rem] flex-1"
                                />
                            )}
                        </div>
                    </Toolbar>
                </Card>

                <StatGrid columns={4}>
                    <StatTile
                        label="Total requests"
                        value={(summary.total_requests || 0).toLocaleString('en-GB')}
                        icon={Activity}
                        tone="neutral"
                        hint={`over ${summary.timeframe_days || days} days`}
                    />
                    <StatTile
                        label="Served successfully"
                        value={(summary.success_requests || 0).toLocaleString('en-GB')}
                        icon={CheckCircle2}
                        tone="success"
                        hint={summary.total_requests
                            ? `${Math.round((summary.success_requests / summary.total_requests) * 100)}% of traffic`
                            : undefined}
                    />
                    <StatTile
                        label="Rate limited"
                        value={(summary.rate_limited_requests || 0).toLocaleString('en-GB')}
                        icon={ShieldAlert}
                        tone={summary.rate_limited_requests > 0 ? 'warning' : 'neutral'}
                        hint="callers asked to slow down"
                    />
                    <StatTile
                        label="Errors"
                        value={errorTotal.toLocaleString('en-GB')}
                        icon={XCircle}
                        tone={errorTotal > 0 ? 'danger' : 'neutral'}
                        hint={summary.server_error_requests > 0 ? `${summary.server_error_requests} from our side` : 'none from our side'}
                    />
                </StatGrid>

                {summary.rate_limited_requests > 0 && (
                    <Callout tone="warning" icon={ShieldAlert} title="Some callers are hitting the rate limit">
                        If a legitimate partner is being throttled, raise the feed limit in System alerts. The limit
                        is currently {telemetry?.active?.max ?? telemetry?.feedRateLimitMax ?? '—'} requests per{' '}
                        {telemetry?.active?.windowSeconds ?? telemetry?.feedRateLimitWindow ?? '—'} seconds.
                    </Callout>
                )}

                <div className="grid gap-5 lg:grid-cols-12">
                    <Card className="lg:col-span-7">
                        <CardHeader
                            title="How requests ended"
                            subtitle="Every HTTP result returned by the public feed in this period."
                            icon={Activity}
                        />
                        <CardBody>
                            {statusBreakdown.length === 0 ? (
                                <EmptyState
                                    icon={Globe}
                                    title="No traffic in this period"
                                    description="Calls to your public feed are counted here as they arrive."
                                />
                            ) : (
                                <>
                                    <div className="mb-4 flex flex-wrap gap-3">
                                        {statusBreakdown.map((row) => (
                                            <span key={row.label} className="flex items-center gap-1.5 text-xs text-ink-600">
                                                <span
                                                    className="h-2.5 w-2.5 rounded-full"
                                                    style={{ background: classColour(row.label) }}
                                                />
                                                {row.label}
                                            </span>
                                        ))}
                                    </div>

                                    <div className="space-y-2.5">
                                        {statusBreakdown.map((row) => {
                                            const pct = summary.total_requests
                                                ? Math.round((row.value / summary.total_requests) * 100)
                                                : 0;
                                            return (
                                                <div key={row.label}>
                                                    <div className="mb-1 flex items-center justify-between text-sm">
                                                        <span className="text-ink-700">HTTP {row.label}</span>
                                                        <span className="tabular-nums text-ink-600">
                                                            {row.value.toLocaleString('en-GB')}
                                                            <span className="ml-1.5 text-xs text-ink-400">{pct}%</span>
                                                        </span>
                                                    </div>
                                                    <div className="h-2 overflow-hidden rounded-full bg-ink-100">
                                                        <div
                                                            className="h-full rounded-full transition-all duration-500"
                                                            style={{ width: `${pct}%`, background: classColour(row.label) }}
                                                        />
                                                    </div>
                                                </div>
                                            );
                                        })}
                                    </div>

                                    <ChartDataTable
                                        data={statusBreakdown}
                                        labelHeader="HTTP status"
                                        valueHeader="Requests"
                                        formatValue={(v) => Number(v).toLocaleString('en-GB')}
                                    />
                                </>
                            )}
                        </CardBody>
                    </Card>

                    <div className="space-y-5 lg:col-span-5">
                        <Card>
                            <CardHeader
                                title="Busiest callers"
                                subtitle="The ten IP addresses reading your feed most."
                                icon={Globe}
                            />
                            <CardBody>
                                {topIps.length === 0 ? (
                                    <EmptyState icon={Globe} title="No callers yet" description="Nobody has read your feed in this period." />
                                ) : (
                                    <ul className="space-y-2.5">
                                        {topIps.map((entry) => (
                                            <li key={entry.ip}>
                                                <div className="mb-1 flex items-center justify-between text-sm">
                                                    <code className="font-mono text-xs text-ink-700">{formatIp(entry.ip)}</code>
                                                    <span className="tabular-nums text-ink-600">{entry.count.toLocaleString('en-GB')}</span>
                                                </div>
                                                <div className="h-1.5 overflow-hidden rounded-full bg-ink-100">
                                                    <div
                                                        className="h-full rounded-full"
                                                        style={{
                                                            width: `${maxIpCount ? (entry.count / maxIpCount) * 100 : 0}%`,
                                                            background: CATEGORICAL[0]
                                                        }}
                                                    />
                                                </div>
                                            </li>
                                        ))}
                                    </ul>
                                )}
                            </CardBody>
                        </Card>

                        {telemetry && (
                            <Panel title="Rate limit" subtitle="What this server is currently enforcing." icon={Gauge}>
                                <dl className="space-y-2.5 text-sm">
                                    <Row label="Enabled">
                                        <Badge tone={telemetry.rateLimitingEnabled ? 'success' : 'neutral'} dot>
                                            {telemetry.rateLimitingEnabled ? 'On' : 'Off'}
                                        </Badge>
                                    </Row>
                                    <Row label="Requests allowed">
                                        <span className="tabular-nums text-ink-900">
                                            {telemetry.active?.max ?? telemetry.feedRateLimitMax}
                                        </span>
                                    </Row>
                                    <Row label="Per window">
                                        <span className="tabular-nums text-ink-900">
                                            {telemetry.active?.windowSeconds ?? telemetry.feedRateLimitWindow}s
                                        </span>
                                    </Row>
                                    <Row label="Last changed">
                                        <span className="text-ink-600">{formatRelative(telemetry.lastUpdated)}</span>
                                    </Row>
                                </dl>

                                <Callout tone="neutral" className="mt-4">
                                    The limit is counted per server process, so with more than one instance running the
                                    effective limit is higher than the number above.
                                </Callout>

                                {isSuperAdmin && (
                                    <Link prefetch={false} href="/maintenance" className="mt-3 inline-block link text-xs">
                                        Change the rate limit
                                    </Link>
                                )}
                            </Panel>
                        )}
                    </div>
                </div>
            </div>
        </>
    );
}

function Row({ label, children }) {
    return (
        <div className="flex items-center justify-between">
            <dt className="text-ink-500">{label}</dt>
            <dd>{children}</dd>
        </div>
    );
}
