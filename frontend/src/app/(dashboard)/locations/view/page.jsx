'use client';

import { Suspense, useCallback, useEffect, useState } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import Link from 'next/link';
import {
    AlertTriangle, ArrowLeft, Building2, CheckCircle2, Clock, Compass, Globe,
    Image as ImageIcon, Layers, Leaf, MapPin, PencilLine, Plug, PoundSterling,
    RefreshCw, Tag, Zap
} from 'lucide-react';

import api from '@/lib/axios';
import { ocpiLabel, formatPower, formatDateTime, formatRelative, WEEKDAYS } from '@/lib/ocpi';
import {
    Badge, Button, Callout, Card, CardBody, CardHeader, CompliancePanel, EmptyState,
    LoadingBlock, PageHeader, Panel, Segmented, SplitLayout, StatGrid, StatTile,
    StatusBadge, useToast, toastApiError
} from '@/components/ui';

function SiteView() {
    const router = useRouter();
    const searchParams = useSearchParams();
    const toast = useToast();

    const locationId = (searchParams.get('id') || '').replace('loc_', '').trim();

    const [loading, setLoading] = useState(true);
    const [notFound, setNotFound] = useState(false);
    const [site, setSite] = useState(null);
    const [evses, setEvses] = useState([]);
    const [tariffs, setTariffs] = useState([]);
    const [compliance, setCompliance] = useState(null);
    const [feedRecord, setFeedRecord] = useState(null);
    const [lightbox, setLightbox] = useState(null);

    const load = useCallback(async () => {
        if (!locationId) { setLoading(false); setNotFound(true); return; }

        try {
            const [editor, audit] = await Promise.allSettled([
                api.get(`/open-data/location/${locationId}/editor`),
                api.get(`/open-data/compliance/${locationId}`)
            ]);

            if (editor.status === 'rejected') {
                if (editor.reason?.response?.status === 404) setNotFound(true);
                else toastApiError(toast, editor.reason, 'Could not load this site.');
                return;
            }

            const data = editor.value.data?.data;
            setSite(data.location);
            setEvses(data.evses || []);
            setTariffs(data.tariffs || []);
            setCompliance(data.compliance || null);

            if (audit.status === 'fulfilled') {
                setFeedRecord(audit.value.data?.data?.preview || null);
            }
        } finally {
            setLoading(false);
        }
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [locationId]);

    useEffect(() => { load(); }, [load]);

    if (loading) return <LoadingBlock label="Opening site" sublabel="Loading details, charge points and data quality." />;

    if (notFound || !site) {
        return (
            <EmptyState
                icon={AlertTriangle}
                title="Site not found"
                description={locationId ? `No site with the reference ${locationId}.` : 'No site reference was supplied.'}
                action={
                    <Button variant="primary" icon={ArrowLeft} onClick={() => router.push('/locations')}>
                        Back to sites
                    </Button>
                }
                className="py-24"
            />
        );
    }

    const connectors = evses.flatMap((e) => e.connectors || []);
    const priced = connectors.filter((c) => c.tariffId || c.hasPartnerTariffIds).length;
    const onTheFeed = site.isApproved && site.publish;

    return (
        <>
            <PageHeader
                title={site.name || 'Untitled site'}
                description={[site.address, site.city, site.postcode].filter(Boolean).join(', ')}
                icon={MapPin}
                breadcrumbs={[{ label: 'Sites', href: '/locations' }, { label: 'View' }]}
                meta={
                    <>
                        <Badge tone={onTheFeed ? 'success' : 'neutral'} dot>
                            {site.isApproved
                                ? site.publish ? 'Live on the public feed' : 'Approved, not published'
                                : 'Awaiting approval'}
                        </Badge>
                        <Badge tone="neutral"><Building2 size={12} />{site.companyName}</Badge>
                        <code className="kbd-mono">{site.countryCode}*{site.partyId}</code>
                        <span className="text-xs text-ink-400">Updated {formatRelative(site.updatedAt)}</span>
                    </>
                }
                actions={
                    <>
                        <Button variant="ghost" icon={ArrowLeft} onClick={() => router.push('/locations')}>
                            Back
                        </Button>
                        <Button variant="secondary" icon={RefreshCw} onClick={load}>
                            Reload
                        </Button>
                        <Link prefetch={false} href={`/locations/enrich?id=${site.id}`} className="btn btn-primary">
                            <PencilLine size={15} />
                            Edit this site
                        </Link>
                    </>
                }
            />

            <SplitLayout
                aside={
                    <>
                        <CompliancePanel report={compliance} />
                        <Panel title="Where this appears" icon={Globe}>
                            <dl className="space-y-2.5 text-sm">
                                <Line label="Feed ID" value={<code className="kbd-mono">{site.locationUid || `loc_${site.id}`}</code>} />
                                <Line label="Operator reference" value={
                                    site.operatorReferenceId
                                        ? <code className="kbd-mono">{site.operatorReferenceId}</code>
                                        : <span className="text-ink-400">Not assigned</span>
                                } />
                            </dl>
                            <Link prefetch={false} href="/open-data/preview" className="mt-3 inline-block link text-xs">
                                See the whole feed
                            </Link>
                        </Panel>
                    </>
                }
            >
                <StatGrid columns={4}>
                    <StatTile label="Charge points" value={evses.length} icon={Zap} tone="brand" />
                    <StatTile label="Connectors" value={connectors.length} icon={Plug} tone="neutral" />
                    <StatTile
                        label="With a price"
                        value={`${priced}/${connectors.length}`}
                        icon={PoundSterling}
                        tone={connectors.length > 0 && priced === connectors.length ? 'success' : 'warning'}
                        hint="required by the PCPR 2023"
                    />
                    <StatTile label="Photos" value={site.images.length} icon={ImageIcon} tone="neutral" />
                </StatGrid>

                <Card>
                    <CardHeader title="Site details" subtitle="What the feed publishes about this place." icon={MapPin} />
                    <CardBody>
                        <dl className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                            <Detail label="Street address" value={site.address} />
                            <Detail label="Town or city" value={site.city} />
                            <Detail label="Postcode" value={site.postcode} mono />
                            <Detail label="County or region" value={site.state} />
                            <Detail label="Country" value={site.countryISO} mono />
                            <Detail label="Time zone" value={site.timeZone} />
                            <Detail
                                label="Coordinates"
                                value={site.latitude != null ? `${Number(site.latitude).toFixed(6)}, ${Number(site.longitude).toFixed(6)}` : null}
                                mono
                            />
                            <Detail label="Parking type" value={site.parkingType ? ocpiLabel(site.parkingType) : null} />
                            <Detail label="Charging when closed" value={site.chargingWhenClosed ? 'Yes' : 'No'} />
                        </dl>

                        <hr className="divider my-5" />

                        <h3 className="section-title mb-2"><Tag size={14} /> Facilities nearby</h3>
                        {site.facilities?.length > 0 ? (
                            <div className="flex flex-wrap gap-1.5">
                                {site.facilities.map((f) => <Badge key={f} tone="neutral">{ocpiLabel(f)}</Badge>)}
                            </div>
                        ) : (
                            <p className="text-sm text-ink-400">None recorded.</p>
                        )}

                        {site.directions && (
                            <>
                                <hr className="divider my-5" />
                                <h3 className="section-title mb-2"><Compass size={14} /> How to find the chargers</h3>
                                <p className="text-sm leading-relaxed text-ink-700">{site.directions}</p>
                            </>
                        )}
                    </CardBody>
                </Card>

                <Card>
                    <CardHeader title="Opening hours" subtitle="When a driver can use this site." icon={Clock} />
                    <CardBody>
                        <OpeningHours value={site.openingTimes} />
                    </CardBody>
                </Card>

                <Card>
                    <CardHeader
                        title="Photos"
                        subtitle="What drivers see when they look this site up."
                        icon={ImageIcon}
                        actions={<Badge tone="neutral">{site.images.length}</Badge>}
                    />
                    <CardBody>
                        {site.images.length === 0 ? (
                            <EmptyState icon={ImageIcon} title="No photos" description="Drivers use these to find the bays on arrival." />
                        ) : (
                            <ul className="grid gap-3 sm:grid-cols-3 xl:grid-cols-4">
                                {site.images.map((image) => (
                                    <li key={image.id} className="overflow-hidden rounded-xl border border-ink-200">
                                        <button
                                            type="button"
                                            onClick={() => setLightbox(image.url)}
                                            className="block aspect-[16/10] w-full cursor-zoom-in bg-ink-100"
                                        >
                                            <img src={image.url} alt="" className="h-full w-full object-cover" />
                                        </button>
                                        <div className="flex items-center justify-between gap-2 px-2.5 py-2">
                                            <span className="truncate text-xs text-ink-600">{ocpiLabel(image.category)}</span>
                                            {image.isSynced && <Badge tone="info">Synced</Badge>}
                                        </div>
                                    </li>
                                ))}
                            </ul>
                        )}
                    </CardBody>
                </Card>

                <Card>
                    <CardHeader
                        title="Charge points"
                        subtitle="Every unit at this site and what it can deliver."
                        icon={Zap}
                        actions={<Badge tone="neutral">{evses.length}</Badge>}
                    />
                    <CardBody>
                        {evses.length === 0 ? (
                            <EmptyState icon={Zap} title="No charge points" description="A site with no charge points publishes nothing useful." />
                        ) : (
                            <ul className="space-y-3">
                                {evses.map((evse) => (
                                    <EvseSummary key={evse.id} evse={evse} tariffs={tariffs} />
                                ))}
                            </ul>
                        )}
                    </CardBody>
                </Card>

                <Card>
                    <CardHeader title="Operator and energy" icon={Building2} />
                    <CardBody>
                        <dl className="grid gap-3 sm:grid-cols-2">
                            <Detail label="Operator" value={site.companyName} />
                            <Detail label="Suboperator" value={site.suboperator?.name} />
                            <Detail
                                label="Renewable supply"
                                value={site.energyMix?.is_green_energy ? '100% renewable' : 'Standard grid mix'}
                            />
                            <Detail label="Electricity supplier" value={site.energyMix?.supplier_name} />
                        </dl>
                    </CardBody>
                </Card>

                {feedRecord && <FeedRecord record={feedRecord} />}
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

/* ========================================================================== */

function OpeningHours({ value }) {
    if (!value) {
        return (
            <Callout tone="warning" icon={Clock} title="No opening hours recorded">
                OCPI treats an absent value as always open. If the site actually closes, set the hours so drivers
                aren&apos;t sent here when it is shut.
            </Callout>
        );
    }

    if (value.twentyfourseven) {
        return (
            <div className="flex items-center gap-2.5 rounded-xl border border-volt-200 bg-volt-50 px-4 py-3">
                <CheckCircle2 size={16} className="shrink-0 text-volt-600" />
                <span className="text-sm font-medium text-volt-800">Open 24 hours a day, every day</span>
            </div>
        );
    }

    const byDay = new Map(WEEKDAYS.map((d) => [d.value, []]));
    for (const row of value.regular_hours || []) {
        if (byDay.has(row.weekday)) byDay.get(row.weekday).push(`${row.period_begin}–${row.period_end}`);
    }

    return (
        <ul className="divide-y divide-ink-100 overflow-hidden rounded-xl border border-ink-200">
            {WEEKDAYS.map((day) => {
                const periods = byDay.get(day.value);
                return (
                    <li key={day.value} className="flex items-center justify-between px-4 py-2.5 text-sm">
                        <span className="text-ink-700">{day.label}</span>
                        {periods.length > 0
                            ? <span className="font-medium tabular-nums text-ink-900">{periods.join(', ')}</span>
                            : <span className="text-ink-400">Closed</span>}
                    </li>
                );
            })}
        </ul>
    );
}

function EvseSummary({ evse, tariffs }) {
    const idMismatch = evse.hardwareId && evse.publishedEvseId && evse.hardwareId !== evse.publishedEvseId;

    return (
        <li className="rounded-xl border border-ink-200 bg-white p-4">
            <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="flex min-w-0 items-center gap-3">
                    <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-brand-50 text-brand-700">
                        <Zap size={16} strokeWidth={2} />
                    </span>
                    <div className="min-w-0">
                        <p className="truncate font-mono text-sm font-medium text-ink-900">{evse.hardwareId}</p>
                        <p className="truncate text-xs text-ink-500">
                            {evse.connectors.length} connector{evse.connectors.length === 1 ? '' : 's'}
                            {evse.floorLevel && ` · Level ${evse.floorLevel}`}
                            {evse.physicalReference && ` · Bay ${evse.physicalReference}`}
                        </p>
                    </div>
                </div>
                <StatusBadge status={evse.status} />
            </div>

            {idMismatch && (
                <p className="mt-2.5 text-xs text-rose-700">
                    Published to the feed as <code className="kbd-mono">{evse.publishedEvseId}</code> — the stored ID
                    is not eMI3 format.
                </p>
            )}

            {evse.capabilities?.length > 0 && (
                <div className="mt-3 flex flex-wrap gap-1.5">
                    {evse.capabilities.map((c) => <Badge key={c} tone="neutral">{ocpiLabel(c)}</Badge>)}
                </div>
            )}

            <ul className="mt-3 space-y-2 border-t border-ink-100 pt-3">
                {evse.connectors.map((conn) => {
                    // resolvedTariffId covers partner-synced connectors, which
                    // reference their tariff by UID and have no relational link.
                    const tariff = tariffs.find((t) => t.id === (conn.resolvedTariffId ?? conn.tariffId));
                    return (
                        <li key={conn.id} className="flex flex-wrap items-center justify-between gap-2 text-sm">
                            <span className="flex items-center gap-2 text-ink-700">
                                <Plug size={13} className="shrink-0 text-ink-400" />
                                {ocpiLabel(conn.standard)}
                                <span className="text-xs text-ink-400">
                                    {ocpiLabel(conn.powerType)} · {conn.maxVoltage} V · {conn.maxAmperage} A
                                </span>
                            </span>
                            <span className="flex items-center gap-2">
                                <Badge tone="neutral">{formatPower(conn.maxElectricPower)}</Badge>
                                {tariff
                                    ? <Badge tone="success"><PoundSterling size={11} />{Number(tariff.pricePerKwh).toFixed(2)}/kWh</Badge>
                                    : conn.hasPartnerTariffIds
                                        ? <Badge tone="info">Priced from feed</Badge>
                                        : <Badge tone="warning">No price</Badge>}
                            </span>
                        </li>
                    );
                })}
            </ul>
        </li>
    );
}

function FeedRecord({ record }) {
    const [view, setView] = useState('summary');

    return (
        <Card>
            <CardHeader
                title="What the feed publishes"
                subtitle="The exact OCPI 2.2.1 record a data consumer receives for this site."
                icon={Globe}
                actions={
                    <Segmented
                        value={view}
                        onChange={setView}
                        options={[{ value: 'summary', label: 'Summary' }, { value: 'json', label: 'JSON' }]}
                    />
                }
            />
            <CardBody>
                {view === 'summary' ? (
                    <dl className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                        <Detail label="id" value={record.id} mono />
                        <Detail label="party_id" value={`${record.country_code}*${record.party_id}`} mono />
                        <Detail label="country" value={record.country} mono />
                        <Detail
                            label="coordinates"
                            value={record.coordinates ? `${record.coordinates.latitude}, ${record.coordinates.longitude}` : null}
                            mono
                        />
                        <Detail label="parking_type" value={record.parking_type} mono />
                        <Detail label="last_updated" value={record.last_updated} mono />
                        <Detail label="evses" value={`${record.evses?.length || 0} published`} />
                        <Detail
                            label="opening_times"
                            value={record.opening_times ? (record.opening_times.twentyfourseven ? '24/7' : 'Scheduled') : 'Omitted'}
                        />
                        <Detail label="facilities" value={record.facilities?.length ? record.facilities.join(', ') : null} />
                    </dl>
                ) : (
                    <pre className="max-h-[32rem] overflow-auto rounded-xl bg-ink-950 p-4 font-mono text-xs leading-relaxed text-ink-200">
                        {JSON.stringify(record, null, 2)}
                    </pre>
                )}
            </CardBody>
        </Card>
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

export default function SiteViewPage() {
    return (
        <Suspense fallback={<LoadingBlock label="Opening site" />}>
            <SiteView />
        </Suspense>
    );
}
