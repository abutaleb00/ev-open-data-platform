'use client';

import { Suspense, useCallback, useEffect, useState } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import Link from 'next/link';
import {
    AlertTriangle, ArrowLeft, Building2, CheckCircle2, Clock, Compass, Image as ImageIcon,
    MapPin, PencilLine, Plug, PoundSterling, RefreshCw, Zap
} from 'lucide-react';

import api from '@/lib/axios';
import { useAuthStore } from '@/store/authStore';
import { ocpiLabel, formatPower, formatDateTime, formatRelative } from '@/lib/ocpi';
import {
    Badge, Button, Callout, Card, CardBody, CardHeader, EmptyState, LoadingBlock,
    PageHeader, Panel, SplitLayout, StatGrid, StatTile, StatusBadge,
    useToast, toastApiError
} from '@/components/ui';

function ChargePointView() {
    const router = useRouter();
    const searchParams = useSearchParams();
    const toast = useToast();
    const { user } = useAuthStore();

    const id = (searchParams.get('id') || '').trim();
    const isSuperAdmin = user?.role === 'SUPER_ADMIN';

    const [loading, setLoading] = useState(true);
    const [notFound, setNotFound] = useState(false);
    const [cp, setCp] = useState(null);
    const [lightbox, setLightbox] = useState(null);

    const load = useCallback(async () => {
        if (!id) { setLoading(false); setNotFound(true); return; }
        try {
            const response = await api.get(`/charge-points/${id}`);
            setCp(response.data?.data || null);
        } catch (error) {
            if (error.response?.status === 404) setNotFound(true);
            else toastApiError(toast, error, 'Could not load this charge point.');
        } finally {
            setLoading(false);
        }
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [id]);

    useEffect(() => { load(); }, [load]);

    if (loading) return <LoadingBlock label="Opening charge point" />;

    if (notFound || !cp) {
        return (
            <EmptyState
                icon={AlertTriangle}
                title="Charge point not found"
                description={id ? `No charge point with the reference ${id}.` : 'No charge point reference was supplied.'}
                action={
                    <Button variant="primary" icon={ArrowLeft} onClick={() => router.push('/charge-points')}>
                        Back to charge points
                    </Button>
                }
                className="py-24"
            />
        );
    }

    const idMismatch = cp.hardwareId && cp.publishedEvseId && cp.hardwareId !== cp.publishedEvseId;
    const PAYMENT = ['CONTACTLESS_CARD_SUPPORT', 'CREDIT_CARD_PAYABLE', 'DEBIT_CARD_PAYABLE', 'CHIP_CARD_SUPPORT', 'PED_TERMINAL', 'RFID_READER'];
    const declaresPayment = cp.capabilities.some((c) => PAYMENT.includes(c));
    const priced = cp.connectors.filter((c) => c.tariff || c.tariffIds.length > 0).length;
    const photos = [...(cp.images || []), ...(cp.media || [])];
    const coordsMissing = cp.evseLatitude == null || cp.evseLongitude == null;

    return (
        <>
            <PageHeader
                title={cp.hardwareId}
                description={cp.location?.name ? `At ${cp.location.name}, ${cp.location.city || ''}`.trim() : undefined}
                icon={Zap}
                breadcrumbs={[{ label: 'Charge points', href: '/charge-points' }, { label: 'View' }]}
                meta={
                    <>
                        <StatusBadge status={cp.status} />
                        {cp.isApproved
                            ? <Badge tone="success" icon={CheckCircle2}>Approved</Badge>
                            : <Badge tone="warning" icon={Clock}>Awaiting approval</Badge>}
                        <Badge tone="neutral"><Building2 size={12} />{cp.companyName}</Badge>
                        <span className="text-xs text-ink-400">Updated {formatRelative(cp.updatedAt)}</span>
                    </>
                }
                actions={
                    <>
                        <Button variant="ghost" icon={ArrowLeft} onClick={() => router.push('/charge-points')}>
                            Back
                        </Button>
                        <Button variant="secondary" icon={RefreshCw} onClick={load}>
                            Reload
                        </Button>
                        {/* Both roles edit; the editor locks the Super-Admin-only
                            fields and labels each one with the reason. */}
                        <Link prefetch={false} href={`/charge-points/edit?id=${cp.id}`} className="btn btn-primary">
                            <PencilLine size={15} />
                            Edit this unit
                        </Link>
                    </>
                }
            />

            <SplitLayout
                aside={
                    <>
                        <Panel title="Published as" subtitle="What a data consumer receives." icon={Plug}>
                            <dl className="space-y-2.5 text-sm">
                                <Line label="evse_id" value={<code className="kbd-mono">{cp.publishedEvseId || '—'}</code>} />
                                <Line label="uid" value={<code className="kbd-mono">{cp.evseUid || cp.hardwareId}</code>} />
                                <Line label="status" value={<StatusBadge status={cp.status} />} />
                            </dl>
                            {cp.location?.id && (
                                <Link prefetch={false} href={`/locations/view?id=${cp.location.id}`} className="mt-3 inline-block link text-xs">
                                    View the site this belongs to
                                </Link>
                            )}
                        </Panel>

                        {(idMismatch || !declaresPayment) && (
                            <Panel title="Needs attention" icon={AlertTriangle}>
                                <div className="space-y-2.5">
                                    {idMismatch && (
                                        <Callout tone="danger" icon={AlertTriangle} title="EVSE ID is not eMI3 format">
                                            <p className="font-mono text-xs">
                                                <span className="line-through opacity-60">{cp.hardwareId}</span>
                                                {' → '}
                                                <span className="font-semibold">{cp.publishedEvseId}</span>
                                            </p>
                                            <p className="mt-1">Rename it so the portal and the feed agree.</p>
                                        </Callout>
                                    )}
                                    {!declaresPayment && (
                                        <Callout tone="warning" icon={PoundSterling} title="No payment method declared">
                                            The PCPR 2023 treats payment method as reference data. Add the capabilities
                                            this unit supports.
                                        </Callout>
                                    )}
                                </div>
                            </Panel>
                        )}
                    </>
                }
            >
                <StatGrid columns={3}>
                    <StatTile label="Connectors" value={cp.connectors.length} icon={Plug} tone="brand" />
                    <StatTile
                        label="With a price"
                        value={`${priced}/${cp.connectors.length}`}
                        icon={PoundSterling}
                        tone={cp.connectors.length > 0 && priced === cp.connectors.length ? 'success' : 'warning'}
                    />
                    <StatTile label="Photos" value={photos.length} icon={ImageIcon} tone="neutral" />
                </StatGrid>

                <Card>
                    <CardHeader title="Unit details" subtitle="Where this charge point is and how it is identified." icon={Zap} />
                    <CardBody>
                        <dl className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                            <Detail label="EVSE ID" value={cp.hardwareId} mono />
                            <Detail label="Internal reference" value={cp.evseUid} mono />
                            <Detail label="Site" value={cp.location?.name} />
                            <Detail label="Operator" value={cp.companyName} />
                            <Detail label="Floor or level" value={cp.floorLevel} />
                            <Detail label="Bay number" value={cp.physicalReference} />
                            <Detail
                                label="Coordinates"
                                value={!coordsMissing
                                    ? `${Number(cp.evseLatitude).toFixed(6)}, ${Number(cp.evseLongitude).toFixed(6)}`
                                    : 'Inherits the site pin'}
                                mono={!coordsMissing}
                            />
                            <Detail label="Added" value={formatDateTime(cp.createdAt)} />
                            <Detail label="Last change" value={formatDateTime(cp.updatedAt)} />
                        </dl>

                        <hr className="divider my-5" />

                        <h3 className="section-title mb-2"><CheckCircle2 size={14} /> How a driver uses and pays here</h3>
                        {cp.capabilities.length > 0 ? (
                            <div className="flex flex-wrap gap-1.5">
                                {cp.capabilities.map((c) => (
                                    <Badge key={c} tone={PAYMENT.includes(c) ? 'success' : 'neutral'}>{ocpiLabel(c)}</Badge>
                                ))}
                            </div>
                        ) : (
                            <p className="text-sm text-ink-400">Nothing declared.</p>
                        )}

                        <hr className="divider my-5" />

                        <h3 className="section-title mb-2"><MapPin size={14} /> Parking restrictions</h3>
                        {cp.parkingRestrictions.length > 0 ? (
                            <div className="flex flex-wrap gap-1.5">
                                {cp.parkingRestrictions.map((r) => <Badge key={r} tone="neutral">{ocpiLabel(r)}</Badge>)}
                            </div>
                        ) : (
                            <p className="text-sm text-ink-400">None — anyone may park here.</p>
                        )}

                        {cp.directions && (
                            <>
                                <hr className="divider my-5" />
                                <h3 className="section-title mb-2"><Compass size={14} /> Directions to this bay</h3>
                                <p className="text-sm leading-relaxed text-ink-700">
                                    {Array.isArray(cp.directions) ? cp.directions[0]?.text : cp.directions}
                                </p>
                            </>
                        )}
                    </CardBody>
                </Card>

                <Card>
                    <CardHeader
                        title="Connectors"
                        subtitle="The plugs on this unit and what each costs."
                        icon={Plug}
                        actions={<Badge tone="neutral">{cp.connectors.length}</Badge>}
                    />
                    <CardBody>
                        {cp.connectors.length === 0 ? (
                            <EmptyState
                                icon={Plug}
                                title="No connectors"
                                description="An EVSE with no connectors publishes nothing useful."
                                action={<Link prefetch={false} href="/connectors" className="btn btn-primary">Add a connector</Link>}
                            />
                        ) : (
                            <ul className="space-y-3">
                                {cp.connectors.map((conn) => (
                                    <li key={conn.id} className="rounded-xl border border-ink-200 bg-ink-50/50 p-4">
                                        <div className="flex flex-wrap items-center justify-between gap-2">
                                            <span className="flex items-center gap-2">
                                                <code className="kbd-mono">{conn.connectorUid || `#${conn.id}`}</code>
                                                <span className="text-sm font-medium text-ink-900">{ocpiLabel(conn.standard)}</span>
                                            </span>
                                            <StatusBadge status={conn.status} />
                                        </div>

                                        <dl className="mt-3 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
                                            <Detail label="Power" value={formatPower(conn.maxElectricPower)} />
                                            <Detail label="Supply" value={ocpiLabel(conn.powerType)} />
                                            <Detail label="Voltage / current" value={`${conn.maxVoltage} V · ${conn.maxAmperage} A`} />
                                            <Detail label="Cable or socket" value={ocpiLabel(conn.format)} />
                                        </dl>

                                        <div className="mt-3 flex flex-wrap items-center gap-2 border-t border-ink-200 pt-3">
                                            {conn.tariff ? (
                                                <Badge tone="success">
                                                    <PoundSterling size={11} />
                                                    {conn.tariff.name} — {conn.tariff.currency} {Number(conn.tariff.pricePerKwh).toFixed(2)}/kWh
                                                </Badge>
                                            ) : conn.tariffIds.length > 0 ? (
                                                <Badge tone="info">Priced from your data feed</Badge>
                                            ) : (
                                                <Badge tone="warning" icon={AlertTriangle}>No price published</Badge>
                                            )}
                                            {conn.termsAndConditions && (
                                                <a href={conn.termsAndConditions} target="_blank" rel="noreferrer" className="link text-xs">
                                                    Terms and conditions
                                                </a>
                                            )}
                                        </div>
                                    </li>
                                ))}
                            </ul>
                        )}
                    </CardBody>
                </Card>

                <Card>
                    <CardHeader
                        title="Photos"
                        subtitle="Helps a driver confirm they are at the right bay."
                        icon={ImageIcon}
                        actions={<Badge tone="neutral">{photos.length}</Badge>}
                    />
                    <CardBody>
                        {photos.length === 0 ? (
                            <EmptyState icon={ImageIcon} title="No photos" description="Add one from the edit screen." />
                        ) : (
                            <ul className="grid gap-3 sm:grid-cols-3 xl:grid-cols-4">
                                {photos.map((image, i) => (
                                    <li key={image.id ?? `${image.url}-${i}`} className="overflow-hidden rounded-xl border border-ink-200">
                                        <button
                                            type="button"
                                            onClick={() => setLightbox(image.url)}
                                            className="block aspect-[16/10] w-full cursor-zoom-in bg-ink-100"
                                        >
                                            <img src={image.url} alt="" className="h-full w-full object-cover" />
                                        </button>
                                    </li>
                                ))}
                            </ul>
                        )}
                    </CardBody>
                </Card>
            </SplitLayout>

            {lightbox && (
                <div
                    className="fixed inset-0 z-[150] flex items-center justify-center bg-ink-950/80 p-6 backdrop-blur-sm"
                    onClick={() => setLightbox(null)}
                >
                    <img src={lightbox} alt="" className="max-h-[85vh] w-auto rounded-xl object-contain shadow-2xl" />
                </div>
            )}
        </>
    );
}

function Detail({ label, value, mono = false }) {
    return (
        <div className="min-w-0 rounded-lg border border-ink-200 bg-white px-3 py-2">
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

export default function ChargePointViewPage() {
    return (
        <Suspense fallback={<LoadingBlock label="Opening charge point" />}>
            <ChargePointView />
        </Suspense>
    );
}
