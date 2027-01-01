'use client';

import { Suspense, useCallback, useEffect, useState } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import Link from 'next/link';
import {
    AlertTriangle, ArrowLeft, Building2, CheckCircle2, ExternalLink, MapPin,
    PencilLine, Plug, PoundSterling, Receipt, RefreshCw, Zap
} from 'lucide-react';

import api from '@/lib/axios';
import { useAuthStore } from '@/store/authStore';
import { ocpiLabel, formatPower, formatDateTime, formatRelative } from '@/lib/ocpi';
import {
    Badge, Button, Callout, Card, CardBody, CardHeader, EmptyState, LoadingBlock,
    PageHeader, Panel, SplitLayout, StatGrid, StatTile, StatusBadge,
    useToast, toastApiError
} from '@/components/ui';

function ConnectorView() {
    const router = useRouter();
    const searchParams = useSearchParams();
    const toast = useToast();
    const { user } = useAuthStore();

    const id = (searchParams.get('id') || '').trim();
    const isSuperAdmin = user?.role === 'SUPER_ADMIN';

    const [loading, setLoading] = useState(true);
    const [notFound, setNotFound] = useState(false);
    const [conn, setConn] = useState(null);

    const load = useCallback(async () => {
        if (!id) { setLoading(false); setNotFound(true); return; }
        try {
            const response = await api.get(`/connectors/${id}`);
            setConn(response.data?.data || null);
        } catch (error) {
            if (error.response?.status === 404) setNotFound(true);
            else toastApiError(toast, error, 'Could not load this connector.');
        } finally {
            setLoading(false);
        }
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [id]);

    useEffect(() => { load(); }, [load]);

    if (loading) return <LoadingBlock label="Opening connector" />;

    if (notFound || !conn) {
        return (
            <EmptyState
                icon={AlertTriangle}
                title="Connector not found"
                description={id ? `No connector with the reference ${id}.` : 'No connector reference was supplied.'}
                action={
                    <Button variant="primary" icon={ArrowLeft} onClick={() => router.push('/connectors')}>
                        Back to connectors
                    </Button>
                }
                className="py-24"
            />
        );
    }

    const hasPrice = Boolean(conn.tariff) || conn.tariffIds.length > 0;

    // The published watt figure is derived from V x A x phases when the stored
    // kW contradicts it, so the two can legitimately differ — say so plainly.
    const storedWatts = Math.round((conn.storedMaxPowerKw || 0) * 1000);
    const powerCorrected = conn.maxElectricPower != null && storedWatts !== conn.maxElectricPower;

    return (
        <>
            <PageHeader
                title={`${ocpiLabel(conn.standard)}`}
                description={conn.chargePoint?.hardwareId
                    ? `On ${conn.chargePoint.hardwareId} at ${conn.locationName || 'an unknown site'}`
                    : undefined}
                icon={Plug}
                breadcrumbs={[{ label: 'Connectors', href: '/connectors' }, { label: 'View' }]}
                meta={
                    <>
                        <StatusBadge status={conn.status} />
                        <code className="kbd-mono">{conn.connectorUid || `#${conn.id}`}</code>
                        <Badge tone="neutral"><Building2 size={12} />{conn.companyName}</Badge>
                    </>
                }
                actions={
                    <>
                        <Button variant="ghost" icon={ArrowLeft} onClick={() => router.push('/connectors')}>
                            Back
                        </Button>
                        <Button variant="secondary" icon={RefreshCw} onClick={load}>
                            Reload
                        </Button>
                        {isSuperAdmin && (
                            <Link prefetch={false} href={`/connectors/edit?id=${conn.id}`} className="btn btn-primary">
                                <PencilLine size={15} />
                                Edit this connector
                            </Link>
                        )}
                    </>
                }
            />

            <SplitLayout
                aside={
                    <>
                        <Panel title="Where it sits" subtitle="The unit and site this belongs to." icon={MapPin}>
                            <dl className="space-y-2.5 text-sm">
                                <Line label="Charge point" value={
                                    <code className="kbd-mono">{conn.chargePoint?.hardwareId || '—'}</code>
                                } />
                                <Line label="Site" value={conn.locationName || '—'} />
                                <Line label="Operator" value={conn.companyName || '—'} />
                            </dl>
                            <div className="mt-3 flex flex-col gap-1.5">
                                {conn.chargePointId && (
                                    <Link prefetch={false} href={`/charge-points/view?id=${conn.chargePointId}`} className="link text-xs">
                                        View the charge point
                                    </Link>
                                )}
                                {conn.locationId && (
                                    <Link prefetch={false} href={`/locations/view?id=${conn.locationId}`} className="link text-xs">
                                        View the site
                                    </Link>
                                )}
                            </div>
                        </Panel>

                        {!hasPrice && (
                            <Callout tone="warning" icon={PoundSterling} title="No price published">
                                The Public Charge Point Regulations 2023 treat pricing as reference data you have to
                                publish. Attach a tariff from the edit screen.
                            </Callout>
                        )}

                        {!conn.canDelete && (
                            <Callout tone="neutral" icon={Receipt} title="Has charging history">
                                {conn.sessionCount} recorded session{conn.sessionCount === 1 ? '' : 's'}, so this
                                connector cannot be deleted — only edited.
                            </Callout>
                        )}
                    </>
                }
            >
                <StatGrid columns={3}>
                    <StatTile label="Power" value={formatPower(conn.maxElectricPower)} icon={Zap} tone="brand" />
                    <StatTile
                        label="Price"
                        value={conn.tariff ? `${conn.tariff.currency} ${Number(conn.tariff.pricePerKwh).toFixed(2)}` : '—'}
                        icon={PoundSterling}
                        tone={hasPrice ? 'success' : 'warning'}
                        hint={conn.tariff ? 'per kWh' : 'no tariff attached'}
                    />
                    <StatTile label="Sessions" value={conn.sessionCount} icon={Receipt} tone="neutral" />
                </StatGrid>

                <Card>
                    <CardHeader title="Electrical specification" subtitle="What this connector can deliver." icon={Zap} />
                    <CardBody>
                        <dl className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                            <Detail label="Socket type" value={ocpiLabel(conn.standard)} />
                            <Detail label="Cable or socket" value={ocpiLabel(conn.format)} />
                            <Detail label="Supply type" value={ocpiLabel(conn.powerType)} />
                            <Detail label="Maximum power" value={formatPower(conn.maxElectricPower)} />
                            <Detail label="Voltage" value={`${conn.maxVoltage} V`} />
                            <Detail label="Current" value={`${conn.maxAmperage} A`} />
                        </dl>

                        {powerCorrected && (
                            <Callout tone="warning" icon={AlertTriangle} className="mt-4" title="The feed publishes a corrected power figure">
                                Stored as <span className="font-medium">{conn.storedMaxPowerKw} kW</span>, but{' '}
                                {conn.maxVoltage} V × {conn.maxAmperage} A works out at{' '}
                                <span className="font-medium">{formatPower(conn.maxElectricPower)}</span>, which is what
                                the feed publishes. Correct the stored value so the two agree.
                            </Callout>
                        )}
                    </CardBody>
                </Card>

                <Card>
                    <CardHeader title="Pricing" subtitle="What a driver pays at this connector." icon={PoundSterling} />
                    <CardBody>
                        {conn.tariff ? (
                            <div className="rounded-xl border border-volt-200 bg-volt-50 p-4">
                                <div className="flex flex-wrap items-center justify-between gap-3">
                                    <div className="min-w-0">
                                        <p className="text-sm font-medium text-volt-900">{conn.tariff.name}</p>
                                        <code className="mt-0.5 block truncate font-mono text-xs text-volt-700">
                                            {conn.tariff.tariffUid || `tariff_${conn.tariff.id}`}
                                        </code>
                                    </div>
                                    <p className="text-xl font-semibold tabular-nums text-volt-900">
                                        {conn.tariff.currency} {Number(conn.tariff.pricePerKwh).toFixed(2)}
                                        <span className="ml-1 text-sm font-normal">/kWh</span>
                                    </p>
                                </div>
                                <Link prefetch={false} href="/tariffs" className="mt-3 inline-block link text-xs">
                                    Manage tariffs
                                </Link>
                            </div>
                        ) : conn.tariffIds?.length > 0 ? (
                            <div className="space-y-3">
                                <p className="text-sm leading-relaxed text-ink-600">
                                    A partner sync supplied {conn.tariffIds.length} tariff
                                    {conn.tariffIds.length === 1 ? '' : 's'} for this connector. These are the
                                    prices a driver pays, resolved from your tariff list.
                                </p>

                                {/* Previously this rendered the raw UIDs with no
                                    separator, so seven UUIDs ran together into one
                                    unreadable string and showed no price at all. */}
                                <ul className="divide-y divide-ink-100 overflow-hidden rounded-xl border border-ink-200">
                                    {(conn.referencedTariffs || []).map((t) => (
                                        <li key={t.id} className="flex flex-wrap items-center justify-between gap-2 bg-white px-3.5 py-2.5">
                                            <div className="min-w-0">
                                                <p className="truncate text-sm font-medium text-ink-900">{t.name}</p>
                                                <code className="mt-0.5 block truncate font-mono text-[11px] text-ink-500">
                                                    {t.tariffUid}
                                                </code>
                                            </div>
                                            <p className="shrink-0 text-sm font-semibold tabular-nums text-ink-900">
                                                {t.currency} {Number(t.pricePerKwh).toFixed(2)}
                                                <span className="ml-1 text-xs font-normal text-ink-500">/kWh</span>
                                            </p>
                                        </li>
                                    ))}
                                </ul>

                                {conn.unresolvedTariffIds?.length > 0 && (
                                    <Callout tone="warning" icon={AlertTriangle} title="Some IDs match no tariff you own">
                                        <span className="block">
                                            The feed publishes these, but nothing in your tariff list carries them, so
                                            no price can be shown. Sync the tariffs before the locations.
                                        </span>
                                        <span className="mt-1.5 flex flex-wrap gap-1.5">
                                            {conn.unresolvedTariffIds.map((id) => (
                                                <code key={id} className="kbd-mono">{id}</code>
                                            ))}
                                        </span>
                                    </Callout>
                                )}

                                <Link prefetch={false} href="/tariffs" className="inline-block link text-xs">
                                    Manage tariffs
                                </Link>
                            </div>
                        ) : (
                            <EmptyState
                                icon={PoundSterling}
                                title="No price published"
                                description="Attach a tariff so this connector publishes what a driver pays."
                                action={
                                    <Link prefetch={false} href={`/connectors/edit?id=${conn.id}`} className="btn btn-primary">
                                        Attach a tariff
                                    </Link>
                                }
                            />
                        )}

                        <hr className="divider my-5" />

                        <h3 className="section-title mb-2"><ExternalLink size={14} /> Terms and conditions</h3>
                        {conn.termsAndConditions ? (
                            <a href={conn.termsAndConditions} target="_blank" rel="noreferrer" className="link text-sm">
                                {conn.termsAndConditions}
                            </a>
                        ) : (
                            <p className="text-sm text-ink-400">
                                None published. This field must be a web address, or stay empty.
                            </p>
                        )}
                    </CardBody>
                </Card>

                <Card>
                    <CardHeader
                        title="Recent charging sessions"
                        subtitle="The last five sessions recorded on this connector."
                        icon={Receipt}
                        actions={<Badge tone="neutral">{conn.sessionCount} total</Badge>}
                    />
                    <CardBody>
                        {conn.recentSessions.length === 0 ? (
                            <EmptyState icon={Receipt} title="No sessions yet" description="Charging activity appears here once drivers start using this connector." />
                        ) : (
                            <ul className="space-y-2">
                                {conn.recentSessions.map((s) => (
                                    <li key={s.id} className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-ink-200 bg-ink-50/60 px-3.5 py-3">
                                        <div className="min-w-0">
                                            <p className="flex items-center gap-2 text-sm text-ink-900">
                                                <code className="kbd-mono">#{s.id}</code>
                                                {s.endTime
                                                    ? <Badge tone="neutral" icon={CheckCircle2}>Completed</Badge>
                                                    : <Badge tone="success" dot>In progress</Badge>}
                                            </p>
                                            <p className="mt-0.5 truncate text-xs text-ink-500">
                                                {formatDateTime(s.startTime)} · {formatRelative(s.startTime)}
                                            </p>
                                        </div>
                                        <p className="text-sm tabular-nums text-ink-700">
                                            {Number(s.kwhConsumed || 0).toFixed(2)} kWh
                                            <span className="ml-3 font-medium text-ink-900">£{Number(s.totalCost || 0).toFixed(2)}</span>
                                        </p>
                                    </li>
                                ))}
                            </ul>
                        )}
                    </CardBody>
                </Card>
            </SplitLayout>
        </>
    );
}

function Detail({ label, value, mono = false }) {
    return (
        <div className="min-w-0 rounded-lg border border-ink-200 bg-ink-50/60 px-3 py-2">
            <dt className="text-xs font-medium text-ink-500">{label}</dt>
            <dd className={`mt-0.5 truncate text-sm ${value ? 'text-ink-900' : 'text-ink-400'} ${mono ? 'font-mono' : ''}`}>
                {value || 'Not set'}
            </dd>
        </div>
    );
}

function Line({ label, value }) {
    return (
        <div className="flex items-center justify-between gap-3">
            <dt className="text-ink-500">{label}</dt>
            <dd className="min-w-0 truncate">{value}</dd>
        </div>
    );
}

export default function ConnectorViewPage() {
    return (
        <Suspense fallback={<LoadingBlock label="Opening connector" />}>
            <ConnectorView />
        </Suspense>
    );
}
