'use client';

import { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import {
    Activity, AlertTriangle, Building2, CheckCircle2, Clock, Key, LayoutDashboard,
    MapPin, PoundSterling, RefreshCw, ShieldCheck, Users, Zap
} from 'lucide-react';

import api from '@/lib/axios';
import { useAuthStore } from '@/store/authStore';
import { SERIES } from '@/lib/chartPalette';
import { BarChart, ChartDataTable } from '@/components/charts/BarChart';
import {
    Badge, Button, Callout, Card, CardBody, CardHeader, LoadingBlock, PageHeader,
    Panel, Segmented, SelectField, StatGrid, StatTile, useToast, toastApiError
} from '@/components/ui';

const money = (value) =>
    `£${Number(value || 0).toLocaleString('en-GB', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

const energy = (value) =>
    `${Number(value || 0).toLocaleString('en-GB', { maximumFractionDigits: 1 })} kWh`;

export default function PlatformDashboardPage() {
    const { user } = useAuthStore();
    const toast = useToast();

    const [data, setData] = useState(null);
    const [compliance, setCompliance] = useState(null);
    const [loading, setLoading] = useState(true);
    const [refreshing, setRefreshing] = useState(false);
    const [operatorFilter, setOperatorFilter] = useState('');
    const [measure, setMeasure] = useState('revenue');

    const fetchMetrics = useCallback(async () => {
        try {
            const url = operatorFilter
                ? `/dashboard/metrics?filterCompanyId=${operatorFilter}`
                : '/dashboard/metrics';
            const response = await api.get(url);
            if (response.data?.success) setData(response.data);
        } catch (error) {
            toastApiError(toast, error, 'Could not load the dashboard.');
        } finally {
            setLoading(false);
            setRefreshing(false);
        }
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [operatorFilter]);

    useEffect(() => {
        if (!user) return undefined;
        fetchMetrics();
        // 30s keeps the live figures current without hammering the API.
        const interval = setInterval(() => fetchMetrics(), 30000);
        return () => clearInterval(interval);
    }, [user, fetchMetrics]);

    useEffect(() => {
        api.get('/open-data/compliance')
            .then((res) => setCompliance(res.data?.data?.summary || null))
            .catch(() => setCompliance(null));
    }, []);

    if (loading || !data) return <LoadingBlock label="Loading the platform" sublabel="Gathering live figures across every operator." />;

    const { summary, role, companies, chartData, systemStats } = data;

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
                title="Platform overview"
                description="Live figures across every operator on the platform."
                icon={LayoutDashboard}
                meta={
                    <>
                        <Badge tone="success" dot>Live · refreshes every 30s</Badge>
                        <Badge tone="neutral">{role?.replaceAll('_', ' ').toLowerCase()}</Badge>
                    </>
                }
                actions={
                    <>
                        {companies?.length > 0 && (
                            <SelectField
                                className="w-56"
                                value={operatorFilter}
                                onChange={(v) => setOperatorFilter(v || '')}
                                options={companies.map((c) => ({ value: String(c.id), label: c.name }))}
                                placeholder="All operators"
                            />
                        )}
                        <Button variant="primary" icon={RefreshCw} loading={refreshing} onClick={() => { setRefreshing(true); fetchMetrics(); }}>
                            Refresh
                        </Button>
                    </>
                }
            />

            <div className="space-y-5">
                {pendingTotal > 0 && (
                    <Callout
                        tone="warning"
                        icon={Clock}
                        title={`${pendingTotal} ${pendingTotal === 1 ? 'submission is' : 'submissions are'} waiting for approval`}
                        action={
                            <Link prefetch={false} href="/super-admin/approvals" className="btn btn-secondary btn-sm">
                                Review
                            </Link>
                        }
                    >
                        Nothing in the moderation queue reaches the public feed until it is approved.
                    </Callout>
                )}

                {compliance?.blocked > 0 && (
                    <Callout
                        tone="danger"
                        icon={AlertTriangle}
                        title={`${compliance.blocked} ${compliance.blocked === 1 ? 'site is' : 'sites are'} not OCPI compliant`}
                        action={
                            <Link prefetch={false} href="/open-data/compliance" className="btn btn-secondary btn-sm">
                                See what to fix
                            </Link>
                        }
                    >
                        The feed stays valid because bad values are repaired or omitted, but the underlying records
                        need correcting.
                    </Callout>
                )}

                <StatGrid columns={4}>
                    <StatTile
                        label="Sites"
                        value={summary?.locations?.total || 0}
                        icon={MapPin}
                        tone="brand"
                        hint={`${summary?.locations?.pendingApproval || 0} awaiting approval`}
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
                        <Panel title="How busy it is" subtitle="Share of connectors in use right now." icon={Activity}>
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
                                title="Connectors"
                                subtitle={`${summary?.hardware?.connectors?.total || 0} in total`}
                                icon={Zap}
                            />
                            <CardBody className="space-y-2">
                                <ConnectorRow
                                    label="Available"
                                    value={summary?.hardware?.connectors?.available || 0}
                                    tone="success"
                                    icon={CheckCircle2}
                                />
                                <ConnectorRow
                                    label="In use"
                                    value={summary?.hardware?.connectors?.occupied || 0}
                                    tone="info"
                                    icon={Activity}
                                />
                                <ConnectorRow
                                    label="Out of order"
                                    value={summary?.hardware?.connectors?.faulted || 0}
                                    tone="danger"
                                    icon={AlertTriangle}
                                />
                            </CardBody>
                        </Card>

                        {compliance && (
                            <Panel title="Open data quality" subtitle="Across every site you can see." icon={ShieldCheck}>
                                <div className="flex items-baseline justify-between">
                                    <span className="text-3xl font-semibold tabular-nums text-ink-900">
                                        {compliance.averageScore}
                                        <span className="ml-1 text-base font-normal text-ink-400">/100</span>
                                    </span>
                                    <Link prefetch={false} href="/open-data/compliance" className="link text-xs">
                                        Details
                                    </Link>
                                </div>
                                <div className="mt-3 flex flex-wrap gap-1.5">
                                    <Badge tone="success">{compliance.ready} ready</Badge>
                                    <Badge tone="warning">{compliance.attention} need attention</Badge>
                                    <Badge tone="danger">{compliance.blocked} not compliant</Badge>
                                </div>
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

                {role === 'SUPER_ADMIN' && systemStats && (
                    <Card className="border-ink-800 bg-ink-950">
                        <div className="card-pad">
                            <p className="mb-4 flex items-center gap-2 text-sm font-medium text-ink-300">
                                <Building2 size={15} className="text-brand-500" />
                                Platform
                            </p>
                            <div className="grid grid-cols-2 gap-5 lg:grid-cols-4">
                                <PlatformStat label="Operators" value={systemStats.totalCompanies} icon={Building2} />
                                <PlatformStat label="Users" value={systemStats.totalUsers} icon={Users} />
                                <PlatformStat
                                    label="Awaiting activation"
                                    value={systemStats.pendingUsersCount}
                                    icon={Clock}
                                    highlight={systemStats.pendingUsersCount > 0 ? 'text-brand-400' : undefined}
                                />
                                <PlatformStat
                                    label="Active API keys"
                                    value={systemStats.activeApiKeysCount}
                                    icon={Key}
                                    highlight="text-volt-400"
                                />
                            </div>
                        </div>
                    </Card>
                )}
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

function PlatformStat({ label, value, icon: Icon, highlight }) {
    return (
        <div>
            <p className="text-xs text-ink-500">{label}</p>
            <p className={`mt-1 flex items-center gap-2 text-lg font-semibold tabular-nums ${highlight || 'text-white'}`}>
                <Icon size={14} className="text-ink-600" />
                {value}
            </p>
        </div>
    );
}
