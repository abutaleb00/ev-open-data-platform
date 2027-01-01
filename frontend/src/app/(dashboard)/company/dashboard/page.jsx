'use client';

import { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import {
    Activity, AlertTriangle, CheckCircle2, Clock, Globe, LayoutDashboard, MapPin,
    PoundSterling, RefreshCw, ShieldCheck, Zap
} from 'lucide-react';

import api from '@/lib/axios';
import { useAuthStore } from '@/store/authStore';
import { SERIES } from '@/lib/chartPalette';
import { BarChart, ChartDataTable } from '@/components/charts/BarChart';
import {
    Badge, Button, Callout, Card, CardBody, CardHeader, EmptyState, LoadingBlock,
    PageHeader, Panel, Segmented, StatGrid, StatTile, useToast, toastApiError
} from '@/components/ui';

const money = (value) =>
    `£${Number(value || 0).toLocaleString('en-GB', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

const energy = (value) =>
    `${Number(value || 0).toLocaleString('en-GB', { maximumFractionDigits: 1 })} kWh`;

export default function CompanyDashboardPage() {
    const { user } = useAuthStore();
    const toast = useToast();

    const [data, setData] = useState(null);
    const [compliance, setCompliance] = useState(null);
    const [loading, setLoading] = useState(true);
    const [refreshing, setRefreshing] = useState(false);
    const [blocked, setBlocked] = useState(null);
    const [measure, setMeasure] = useState('revenue');

    const fetchMetrics = useCallback(async () => {
        try {
            const response = await api.get('/dashboard/metrics');
            if (response.data?.success) {
                setData(response.data);
                setBlocked(null);
            }
        } catch (error) {
            // A company awaiting approval gets a 403 here by design - that is a
            // state to explain, not an error to report.
            if (error.response?.status === 403) {
                setBlocked(error.response.data?.message || 'Your company is not active yet.');
            } else {
                toastApiError(toast, error, 'Could not load your dashboard.');
            }
        } finally {
            setLoading(false);
            setRefreshing(false);
        }
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, []);

    useEffect(() => {
        if (!user) return undefined;
        fetchMetrics();
        const interval = setInterval(() => fetchMetrics(), 30000);
        return () => clearInterval(interval);
    }, [user, fetchMetrics]);

    useEffect(() => {
        api.get('/open-data/compliance')
            .then((res) => setCompliance(res.data?.data?.summary || null))
            .catch(() => setCompliance(null));
    }, []);

    if (loading) return <LoadingBlock label="Loading your network" />;

    if (blocked) {
        return (
            <EmptyState
                icon={Clock}
                title="Your company is not active yet"
                description={`${blocked} A platform administrator needs to approve your company before this dashboard can load.`}
                action={
                    <Button variant="primary" icon={RefreshCw} loading={refreshing} onClick={() => { setRefreshing(true); fetchMetrics(); }}>
                        Try again
                    </Button>
                }
                className="py-24"
            />
        );
    }

    if (!data?.summary) return null;

    const { summary, chartData } = data;

    const chartPoints = (chartData || []).map((point) => ({
        label: point.date,
        value: measure === 'revenue' ? point.revenue : point.kwh,
        secondary: point.sessions
    }));

    const formatMeasure = measure === 'revenue' ? money : energy;
    const pendingTotal =
        (summary?.locations?.pendingApproval || 0) + (summary?.hardware?.pendingApproval || 0);

    return (
        <>
            <PageHeader
                title={user?.company?.name ? `${user.company.name} overview` : 'Your network'}
                description="How your charging network is performing, and whether your open data is in good shape."
                icon={LayoutDashboard}
                meta={<Badge tone="success" dot>Live · refreshes every 30s</Badge>}
                actions={
                    <Button variant="primary" icon={RefreshCw} loading={refreshing} onClick={() => { setRefreshing(true); fetchMetrics(); }}>
                        Refresh
                    </Button>
                }
            />

            <div className="space-y-5">
                {pendingTotal > 0 && (
                    <Callout tone="warning" icon={Clock} title={`${pendingTotal} ${pendingTotal === 1 ? 'record is' : 'records are'} waiting for approval`}>
                        A platform administrator has to approve new sites and charge points before they appear on
                        your public feed.
                    </Callout>
                )}

                {compliance?.blocked > 0 && (
                    <Callout
                        tone="danger"
                        icon={AlertTriangle}
                        title={`${compliance.blocked} of your ${compliance.total} sites ${compliance.blocked === 1 ? 'is' : 'are'} not OCPI compliant`}
                        action={
                            <Link prefetch={false} href="/open-data/compliance" className="btn btn-secondary btn-sm">
                                See what to fix
                            </Link>
                        }
                    >
                        Your feed still returns valid data because bad values are repaired or left out — but the
                        records behind it need correcting.
                    </Callout>
                )}

                <StatGrid columns={4}>
                    <StatTile
                        label="Your sites"
                        value={summary?.locations?.total || 0}
                        icon={MapPin}
                        tone="brand"
                        hint={summary?.locations?.pendingApproval > 0
                            ? `${summary.locations.pendingApproval} awaiting approval`
                            : 'all approved'}
                    />
                    <StatTile
                        label="Charge points"
                        value={summary?.hardware?.totalUnits || 0}
                        icon={Zap}
                        tone="info"
                        hint={`${summary?.hardware?.connectors?.total || 0} connectors`}
                    />
                    <StatTile
                        label="Revenue"
                        value={money(summary?.financials?.totalRevenueCollected)}
                        icon={PoundSterling}
                        tone="success"
                        hint={`${money(summary?.financials?.averageSessionValue)} average session`}
                    />
                    <StatTile
                        label="Energy delivered"
                        value={energy(summary?.financials?.totalKwhDispensated)}
                        icon={Activity}
                        tone="neutral"
                        hint={`${summary?.telemetry?.completedSessionsTotal || 0} completed sessions`}
                    />
                </StatGrid>

                <div className="grid gap-5 lg:grid-cols-12">
                    <div className="space-y-5 lg:col-span-4">
                        <Panel title="How busy you are" subtitle="Share of your connectors in use right now." icon={Activity}>
                            <div className="flex items-baseline justify-between">
                                <span className="text-3xl font-semibold tabular-nums text-ink-900">
                                    {summary?.telemetry?.liveUtilizationRatePercentage || 0}%
                                </span>
                                <Badge tone="neutral">
                                    {summary?.telemetry?.activeChargingSessions || 0} charging now
                                </Badge>
                            </div>
                            <div className="mt-3 h-2 overflow-hidden rounded-full bg-ink-100">
                                <div
                                    className="h-full rounded-full transition-all duration-500"
                                    style={{
                                        width: `${summary?.telemetry?.liveUtilizationRatePercentage || 0}%`,
                                        background: SERIES.sessions
                                    }}
                                />
                            </div>
                        </Panel>

                        <Card>
                            <CardHeader
                                title="Your connectors"
                                subtitle={`${summary?.hardware?.connectors?.total || 0} in total`}
                                icon={Zap}
                            />
                            <CardBody className="space-y-2">
                                <ConnectorRow label="Available" value={summary?.hardware?.connectors?.available || 0} tone="success" icon={CheckCircle2} />
                                <ConnectorRow label="In use" value={summary?.hardware?.connectors?.occupied || 0} tone="info" icon={Activity} />
                                <ConnectorRow label="Out of order" value={summary?.hardware?.connectors?.faulted || 0} tone="danger" icon={AlertTriangle} />
                            </CardBody>
                        </Card>

                        {compliance && (
                            <Panel
                                title="Open data quality"
                                subtitle="How your sites measure up to OCPI 2.2.1."
                                icon={ShieldCheck}
                                actions={
                                    <Link prefetch={false} href="/open-data/compliance" className="btn btn-ghost btn-sm">
                                        Details
                                    </Link>
                                }
                            >
                                <div className="flex items-baseline gap-2">
                                    <span className="text-3xl font-semibold tabular-nums text-ink-900">
                                        {compliance.averageScore}
                                    </span>
                                    <span className="text-base text-ink-400">/100</span>
                                </div>
                                <div className="mt-3 flex flex-wrap gap-1.5">
                                    <Badge tone="success">{compliance.ready} ready</Badge>
                                    <Badge tone="warning">{compliance.attention} need attention</Badge>
                                    <Badge tone="danger">{compliance.blocked} not compliant</Badge>
                                </div>
                                <Link prefetch={false} href="/open-data/preview" className="mt-3 inline-flex items-center gap-1.5 text-xs link">
                                    <Globe size={12} />
                                    See your public feed
                                </Link>
                            </Panel>
                        )}
                    </div>

                    <Card className="lg:col-span-8">
                        <CardHeader
                            title="Last 7 days"
                            subtitle={measure === 'revenue'
                                ? 'Revenue from completed charging sessions.'
                                : 'Energy delivered in completed charging sessions.'}
                            icon={Clock}
                            actions={
                                <Segmented
                                    value={measure}
                                    onChange={setMeasure}
                                    options={[
                                        { value: 'revenue', label: 'Revenue' },
                                        { value: 'energy', label: 'Energy' }
                                    ]}
                                />
                            }
                        />
                        <CardBody>
                            <BarChart
                                data={chartPoints}
                                color={measure === 'revenue' ? SERIES.revenue : SERIES.energy}
                                formatValue={formatMeasure}
                                formatSecondary={(sessions) => `${sessions} session${sessions === 1 ? '' : 's'}`}
                                emptyMessage="No completed sessions in the last 7 days."
                            />
                            <ChartDataTable
                                data={chartPoints}
                                formatValue={formatMeasure}
                                valueHeader={measure === 'revenue' ? 'Revenue' : 'Energy'}
                                labelHeader="Day"
                            />
                        </CardBody>
                    </Card>
                </div>
            </div>
        </>
    );
}

function ConnectorRow({ label, value, tone, icon: Icon }) {
    const tones = {
        success: 'border-volt-200 bg-volt-50 text-volt-800',
        info: 'border-blue-200 bg-blue-50 text-blue-800',
        danger: 'border-rose-200 bg-rose-50 text-rose-800'
    };

    return (
        <div className={`flex items-center justify-between rounded-xl border px-3.5 py-2.5 ${tones[tone]}`}>
            <span className="flex items-center gap-2 text-sm font-medium">
                <Icon size={14} />
                {label}
            </span>
            <span className="text-sm font-semibold tabular-nums">{value}</span>
        </div>
    );
}
