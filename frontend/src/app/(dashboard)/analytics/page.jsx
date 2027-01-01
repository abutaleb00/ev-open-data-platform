'use client';

import { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import {
    Activity, BarChart3, Building2, CheckCircle2, Clock, MapPin, Plug,
    PoundSterling, RefreshCw, ShieldCheck, Zap
} from 'lucide-react';

import api from '@/lib/axios';
import { useAuthStore } from '@/store/authStore';
import { ocpiLabel } from '@/lib/ocpi';
import { CATEGORICAL, STATUS } from '@/lib/chartPalette';
import {
    Badge, Button, Callout, Card, CardBody, CardHeader, EmptyState, LoadingBlock,
    PageHeader, Panel, SelectField, StatGrid, StatTile, useToast, toastApiError
} from '@/components/ui';

/**
 * Colour per EVSE status. These are state, not series, so they come from the
 * reserved status palette rather than the categorical one - and each is always
 * paired with its label, never colour alone.
 */
const STATUS_COLOURS = {
    AVAILABLE: STATUS.good,
    CHARGING: CATEGORICAL[0],
    RESERVED: CATEGORICAL[2],
    PLANNED: CATEGORICAL[2],
    BLOCKED: STATUS.warning,
    INOPERATIVE: STATUS.serious,
    OUTOFORDER: STATUS.critical,
    REMOVED: '#94a1b2',
    UNKNOWN: '#94a1b2'
};

export default function AnalyticsPage() {
    const { user } = useAuthStore();
    const toast = useToast();
    const isSuperAdmin = user?.role === 'SUPER_ADMIN';

    const [stats, setStats] = useState(null);
    const [companies, setCompanies] = useState([]);
    const [operatorFilter, setOperatorFilter] = useState('');
    const [loading, setLoading] = useState(true);
    const [refreshing, setRefreshing] = useState(false);

    const load = useCallback(async () => {
        try {
            const url = operatorFilter
                ? `/analytics/overview?filterCompanyId=${operatorFilter}`
                : '/analytics/overview';
            const response = await api.get(url);
            if (response.data?.success) setStats(response.data.data);
        } catch (error) {
            toastApiError(toast, error, 'Could not load analytics.');
        } finally {
            setLoading(false);
            setRefreshing(false);
        }
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [operatorFilter]);

    useEffect(() => { if (user) load(); }, [user, load]);

    useEffect(() => {
        if (!isSuperAdmin) return;
        api.get('/companies')
            .then((res) => { if (res.data?.success) setCompanies(res.data.data); })
            .catch(() => setCompanies([]));
    }, [isSuperAdmin]);

    if (loading) return <LoadingBlock label="Loading analytics" sublabel="Counting infrastructure and checking its state." />;
    if (!stats) return null;

    const { metrics, health, approvals, pricing } = stats;
    const liveTotal = health.liveTotal || 0;

    const allStatuses = Object.entries(health.byStatus || {});
    const statusRows = allStatuses
        .filter(([, count]) => count > 0)
        .sort((a, b) => b[1] - a[1]);
    // Listed explicitly rather than simply omitted: "no units are OUTOFORDER" is
    // a different statement from "we didn't look", and on a small network the
    // bars alone can't tell the two apart.
    const absentStatuses = allStatuses.filter(([, count]) => count === 0).map(([status]) => status);

    const percentOfLive = (count) => (liveTotal > 0 ? Math.round((count / liveTotal) * 100) : 0);

    return (
        <>
            <PageHeader
                title="Analytics"
                description="How much infrastructure exists, what state it is in, and how much of it has reached the public feed."
                icon={BarChart3}
                meta={<Badge tone="success" dot>Live</Badge>}
                actions={
                    <>
                        {isSuperAdmin && companies.length > 0 && (
                            <SelectField
                                className="w-56"
                                value={operatorFilter}
                                onChange={(v) => setOperatorFilter(v || '')}
                                options={companies.map((c) => ({ value: String(c.id), label: c.name }))}
                                placeholder="All operators"
                            />
                        )}
                        <Button variant="primary" icon={RefreshCw} loading={refreshing} onClick={() => { setRefreshing(true); load(); }}>
                            Refresh
                        </Button>
                    </>
                }
            />

            <div className="space-y-5">
                {/* Pricing is a compliance figure, so it shows for every role - a
                    Super Admin needs it as much as a host does. Five tiles on a
                    five-column grid rather than a ragged wrap off a four. */}
                <StatGrid columns={isSuperAdmin ? 5 : 4}>
                    {isSuperAdmin && (
                        <StatTile label="Operators" value={metrics.companies} icon={Building2} tone="brand" />
                    )}
                    <StatTile label="Sites" value={metrics.locations} icon={MapPin} tone="info" />
                    <StatTile label="Charge points" value={metrics.chargePoints} icon={Zap} tone="neutral" />
                    <StatTile label="Connectors" value={metrics.connectors} icon={Plug} tone="neutral" />
                    <StatTile
                        label="Connectors with a price"
                        value={`${pricing.priced}/${pricing.connectors}`}
                        icon={PoundSterling}
                        tone={pricing.unpriced === 0 ? 'success' : 'warning'}
                        hint="required by the PCPR 2023"
                    />
                </StatGrid>

                {pricing.unpriced > 0 && (
                    <Callout
                        tone="warning"
                        icon={PoundSterling}
                        title={`${pricing.unpriced} connector${pricing.unpriced === 1 ? '' : 's'} publish no price`}
                        action={
                            <Link prefetch={false} href="/connectors" className="btn btn-secondary btn-sm">
                                Attach tariffs
                            </Link>
                        }
                    >
                        The Public Charge Point Regulations 2023 treat pricing as reference data you have to publish.
                    </Callout>
                )}

                {/* items-start, or the status card stretches to match the taller
                    column beside it and leaves a panel of dead white space under
                    a single bar. */}
                <div className="grid items-start gap-5 lg:grid-cols-12">
                    <Card className="lg:col-span-7">
                        <CardHeader
                            title="What state the network is in"
                            subtitle={`${liveTotal} charge point${liveTotal === 1 ? '' : 's'} currently reaching the public feed.`}
                            icon={Activity}
                        />
                        <CardBody>
                            {statusRows.length === 0 ? (
                                <EmptyState
                                    icon={Activity}
                                    title="Nothing is live yet"
                                    description="Charge points appear here once their site is approved and published."
                                />
                            ) : (
                                <div className="space-y-3">
                                    {statusRows.map(([status, count]) => (
                                        <div key={status}>
                                            <div className="mb-1.5 flex items-center justify-between gap-2">
                                                <span className="flex items-center gap-2 text-sm text-ink-700">
                                                    <span
                                                        className="h-2.5 w-2.5 shrink-0 rounded-full"
                                                        style={{ background: STATUS_COLOURS[status] || '#94a1b2' }}
                                                    />
                                                    {ocpiLabel(status)}
                                                </span>
                                                <span className="text-sm tabular-nums text-ink-600">
                                                    {count}
                                                    <span className="ml-1.5 text-xs text-ink-400">{percentOfLive(count)}%</span>
                                                </span>
                                            </div>
                                            <div className="h-2 overflow-hidden rounded-full bg-ink-100">
                                                <div
                                                    className="h-full rounded-full transition-all duration-500"
                                                    style={{
                                                        width: `${percentOfLive(count)}%`,
                                                        background: STATUS_COLOURS[status] || '#94a1b2'
                                                    }}
                                                />
                                            </div>
                                        </div>
                                    ))}
                                </div>
                            )}

                            {statusRows.length > 0 && absentStatuses.length > 0 && (
                                <div className="mt-5 border-t border-ink-100 pt-4">
                                    <p className="mb-2 text-xs font-semibold text-ink-500">
                                        No units currently report
                                    </p>
                                    <div className="flex flex-wrap gap-1.5">
                                        {absentStatuses.map((status) => (
                                            <span
                                                key={status}
                                                className="inline-flex items-center gap-1.5 rounded-md border border-ink-200 bg-ink-50 px-2 py-1 text-[11px] text-ink-500"
                                            >
                                                <span
                                                    className="h-1.5 w-1.5 shrink-0 rounded-full opacity-40"
                                                    style={{ background: STATUS_COLOURS[status] || '#94a1b2' }}
                                                />
                                                {ocpiLabel(status)}
                                            </span>
                                        ))}
                                    </div>
                                </div>
                            )}

                            {health.notPublished > 0 && (
                                <Callout tone="neutral" icon={Clock} className="mt-5" title={`${health.notPublished} not on the feed`}>
                                    These are either awaiting approval or have publishing switched off, so they have no
                                    public state. They are counted separately rather than folded in above.
                                </Callout>
                            )}
                        </CardBody>
                    </Card>

                    <div className="space-y-5 lg:col-span-5">
                        <Panel title="Moderation" subtitle="How much has cleared approval." icon={ShieldCheck}>
                            <div className="space-y-4">
                                <ApprovalBar
                                    label="Sites"
                                    approved={approvals.locations.approved}
                                    total={approvals.locations.total}
                                    pending={approvals.locations.pending}
                                />
                                <ApprovalBar
                                    label="Charge points"
                                    approved={approvals.chargePoints.approved}
                                    total={approvals.chargePoints.total}
                                    pending={approvals.chargePoints.pending}
                                />
                            </div>

                            {(approvals.locations.pending > 0 || approvals.chargePoints.pending > 0) && isSuperAdmin && (
                                <Link prefetch={false} href="/super-admin/approvals" className="mt-4 inline-block link text-xs">
                                    Review the approvals queue
                                </Link>
                            )}
                        </Panel>

                        <Panel title="Reaching the public" subtitle="Approved is not the same as published." icon={CheckCircle2}>
                            <dl className="space-y-2.5 text-sm">
                                <Row label="Sites approved" value={approvals.locations.approved} />
                                <Row label="Sites published" value={approvals.locations.published} />
                                <Row
                                    label="Approved but not published"
                                    value={approvals.locations.approved - approvals.locations.published}
                                    muted
                                />
                            </dl>
                            <Link prefetch={false} href="/open-data/preview" className="mt-3 inline-block link text-xs">
                                See the feed
                            </Link>
                        </Panel>
                    </div>
                </div>
            </div>
        </>
    );
}

function ApprovalBar({ label, approved, total, pending }) {
    const pct = total > 0 ? Math.round((approved / total) * 100) : 0;

    return (
        <div>
            <div className="mb-1.5 flex items-center justify-between gap-2">
                <span className="text-sm text-ink-700">{label}</span>
                <span className="flex items-center gap-2">
                    <span className="text-sm tabular-nums text-ink-600">{approved} of {total}</span>
                    {pending > 0 && <Badge tone="warning">{pending} waiting</Badge>}
                </span>
            </div>
            <div className="h-2 overflow-hidden rounded-full bg-ink-100">
                <div
                    className="h-full rounded-full transition-all duration-500"
                    style={{ width: `${pct}%`, background: STATUS.good }}
                />
            </div>
        </div>
    );
}

function Row({ label, value, muted = false }) {
    return (
        <div className="flex items-center justify-between">
            <dt className={muted ? 'text-ink-500' : 'text-ink-700'}>{label}</dt>
            <dd className={`tabular-nums ${muted ? 'text-ink-500' : 'font-medium text-ink-900'}`}>{value}</dd>
        </div>
    );
}
