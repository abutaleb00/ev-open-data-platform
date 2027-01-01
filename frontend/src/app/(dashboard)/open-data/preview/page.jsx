'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import {
    AlertTriangle, BookOpen, Braces, Check, CheckCircle2, Clock, Copy, ExternalLink,
    Globe, MapPin, PencilLine, Plug, PoundSterling, RefreshCw, ShieldCheck, Zap
} from 'lucide-react';

import api from '@/lib/axios';
import { useAuthStore } from '@/store/authStore';
import { ocpiLabel, formatPower } from '@/lib/ocpi';
import {
    Badge, Button, Callout, Card, CardBody, CodeBlock, ComplianceScore, EmptyState,
    LoadingBlock, PageHeader, Panel, Segmented, StatGrid, StatTile, Tabs,
    useToast, toastApiError
} from '@/components/ui';

const API_BASE = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:5000/api/v1';

/**
 * The same three samples the public docs show, but pre-filled with this
 * operator's real reference ID - so they can be handed to a consumer and run
 * without a find-and-replace first.
 */
const consumerSamples = (operatorRef) => {
    const ref = operatorRef || 'YOUR_REFERENCE_ID';
    return [
        {
            id: 'curl',
            label: 'curl',
            language: 'shell',
            code: `curl -s "${API_BASE}/open-data/public/location/${ref}?limit=50" \\
  -H "Accept: application/json"`,
        },
        {
            id: 'js',
            label: 'JavaScript',
            language: 'javascript',
            code: `const res = await fetch("${API_BASE}/open-data/public/location/${ref}?limit=50");
const body = await res.json();

if (body.status_code !== 1000) throw new Error(body.status_message);

console.log(body.data.length, "of", res.headers.get("X-Total-Count"), "sites");`,
        },
        {
            id: 'py',
            label: 'Python',
            language: 'python',
            code: `import requests

res = requests.get(
    "${API_BASE}/open-data/public/location/${ref}",
    params={"limit": 50},
    timeout=30,
)
res.raise_for_status()
print(res.json()["data"])`,
        },
    ];
};

/**
 * What a data consumer receives, rendered from the same serializer the public
 * feed uses - so this is the record, not an approximation of it.
 */
export default function FeedPreviewPage() {
    const { user } = useAuthStore();
    const toast = useToast();

    const [loading, setLoading] = useState(true);
    const [refreshing, setRefreshing] = useState(false);
    const [sites, setSites] = useState([]);
    const [tariffs, setTariffs] = useState([]);
    const [summary, setSummary] = useState(null);
    const [operatorRef, setOperatorRef] = useState(null);
    const [view, setView] = useState('sites');
    const [copied, setCopied] = useState(null);

    const load = useCallback(async () => {
        try {
            const [feedResult, tariffResult] = await Promise.allSettled([
                api.get('/open-data/preview/feed?limit=100'),
                api.get('/open-data/preview/tariffs?limit=100')
            ]);

            if (feedResult.status === 'fulfilled') {
                const body = feedResult.value.data;
                setSites(body?.data || []);
                setSummary(body?.summary || null);
                setOperatorRef(body?.meta?.operator_reference_id || null);
            } else {
                toastApiError(toast, feedResult.reason, 'Could not load the feed preview.');
            }

            if (tariffResult.status === 'fulfilled') {
                setTariffs(tariffResult.value.data?.data || []);
            }
        } finally {
            setLoading(false);
            setRefreshing(false);
        }
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, []);

    useEffect(() => { load(); }, [load]);

    const feedUrl = operatorRef ? `${API_BASE}/open-data/public/location/${operatorRef}` : null;
    const tariffUrl = operatorRef ? `${API_BASE}/open-data/public/tariff/${operatorRef}` : null;

    const copy = async (label, text) => {
        try {
            await navigator.clipboard.writeText(text);
            setCopied(label);
            setTimeout(() => setCopied((v) => (v === label ? null : v)), 1500);
        } catch (_) {
            toast.error('Could not copy', 'Your browser blocked clipboard access.');
        }
    };

    // Everything published, counted from the records themselves rather than a
    // separate query, so the numbers can't disagree with the list below them.
    const counts = useMemo(() => {
        const published = sites.filter((s) => s._portal?.would_publish);
        const evses = published.reduce((sum, s) => sum + (s.evses?.length || 0), 0);
        const connectors = published.reduce(
            (sum, s) => sum + (s.evses || []).reduce((n, e) => n + (e.connectors?.length || 0), 0),
            0
        );
        const priced = published.reduce(
            (sum, s) => sum + (s.evses || []).reduce(
                (n, e) => n + (e.connectors || []).filter((c) => c.tariff_ids?.length).length, 0
            ),
            0
        );
        return { sites: published.length, hidden: sites.length - published.length, evses, connectors, priced };
    }, [sites]);

    if (loading) return <LoadingBlock label="Building the feed" sublabel="Serialising your sites exactly as a consumer would receive them." />;

    return (
        <>
            <PageHeader
                title="Feed preview"
                description="Exactly what a data consumer receives from your open data endpoint, built by the same code that serves them."
                icon={Globe}
                breadcrumbs={[{ label: 'Open data' }, { label: 'Feed preview' }]}
                actions={
                    <>
                        <Link prefetch={false} href="/open-data/compliance" className="btn btn-secondary">
                            <ShieldCheck size={15} />
                            Data quality
                        </Link>
                        <Button variant="primary" icon={RefreshCw} loading={refreshing} onClick={() => { setRefreshing(true); load(); }}>
                            Refresh
                        </Button>
                    </>
                }
            />

            <div className="space-y-5">
                {feedUrl ? (
                    <Panel
                        title="Your public endpoints"
                        subtitle="Give these to anyone who needs your data. No API key is required to read them."
                        icon={ExternalLink}
                        actions={
                            <Link prefetch={false} href="/open-data/docs" className="btn btn-ghost btn-sm">
                                <BookOpen size={14} />
                                Consumer docs
                            </Link>
                        }
                    >
                        <div className="space-y-4">
                            <div className="space-y-2.5">
                                <EndpointRow label="Sites" url={feedUrl} copied={copied === 'sites'} onCopy={() => copy('sites', feedUrl)} />
                                <EndpointRow label="Tariffs" url={tariffUrl} copied={copied === 'tariffs'} onCopy={() => copy('tariffs', tariffUrl)} />
                            </div>

                            <CodeBlock tabs={consumerSamples(operatorRef)} maxHeight="16rem" />
                        </div>
                    </Panel>
                ) : user?.role === 'SUPER_ADMIN' ? (
                    <Callout tone="neutral" icon={Globe} title="Viewing every operator">
                        Feeds are published per operator, so there is no single URL at this level. Open an operator
                        from Platform admin to see theirs.
                    </Callout>
                ) : (
                    <Callout tone="warning" icon={AlertTriangle} title="No feed reference assigned">
                        Your company has no operator reference ID yet, so there is no public URL to publish.
                        A platform administrator needs to assign one.
                    </Callout>
                )}

                <StatGrid columns={4}>
                    <StatTile
                        label="Sites on the feed"
                        value={counts.sites}
                        icon={MapPin}
                        tone="brand"
                        hint={counts.hidden > 0 ? `${counts.hidden} not published` : 'all published'}
                    />
                    <StatTile label="Charge points" value={counts.evses} icon={Zap} tone="neutral" />
                    <StatTile
                        label="Connectors with a price"
                        value={`${counts.priced}/${counts.connectors}`}
                        icon={PoundSterling}
                        tone={counts.priced === counts.connectors ? 'success' : 'warning'}
                        hint="required by the PCPR 2023"
                    />
                    <StatTile
                        label="Average data quality"
                        value={summary ? `${summary.averageScore}/100` : '—'}
                        icon={ShieldCheck}
                        tone={!summary ? 'neutral' : summary.averageScore >= 80 ? 'success' : summary.averageScore >= 50 ? 'warning' : 'danger'}
                        hint={summary ? `${summary.blocked} not compliant` : undefined}
                    />
                </StatGrid>

                {summary?.blocked > 0 && (
                    <Callout
                        tone="warning"
                        icon={AlertTriangle}
                        title={`${summary.blocked} ${summary.blocked === 1 ? 'site is' : 'sites are'} publishing repaired or missing values`}
                        action={
                            <Link prefetch={false} href="/open-data/compliance" className="btn btn-secondary btn-sm">
                                Review
                            </Link>
                        }
                    >
                        The feed stays valid because invalid values are corrected or left out on the way out — but the
                        underlying records need fixing.
                    </Callout>
                )}

                <Card>
                    <div className="flex flex-wrap items-center justify-between gap-3 border-b border-ink-200 bg-ink-50/70 p-3">
                        <Tabs
                            value={view}
                            onChange={setView}
                            items={[
                                { value: 'sites', label: 'Sites', icon: MapPin, count: sites.length },
                                { value: 'tariffs', label: 'Tariffs', icon: PoundSterling, count: tariffs.length },
                                { value: 'json', label: 'Raw JSON', icon: Braces }
                            ]}
                            className="bg-white"
                        />
                        <p className="text-xs text-ink-500">
                            Rendered by the same serializer that answers the public endpoint.
                        </p>
                    </div>

                    <CardBody>
                        {view === 'sites' && (
                            sites.length === 0 ? (
                                <EmptyState icon={MapPin} title="No sites yet" description="Once a site exists, its feed record appears here." />
                            ) : (
                                <ul className="grid gap-3 lg:grid-cols-2">
                                    {sites.map((site) => <SiteCard key={site.id} site={site} />)}
                                </ul>
                            )
                        )}

                        {view === 'tariffs' && (
                            tariffs.length === 0 ? (
                                <EmptyState
                                    icon={PoundSterling}
                                    title="No tariffs set up"
                                    description="Without a tariff, every connector publishes with no price. The PCPR 2023 treats pricing as reference data you have to publish."
                                    action={<Link prefetch={false} href="/tariffs" className="btn btn-primary">Set up tariffs</Link>}
                                />
                            ) : (
                                <ul className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
                                    {tariffs.map((tariff) => <TariffCard key={tariff.id} tariff={tariff} />)}
                                </ul>
                            )
                        )}

                        {view === 'json' && <RawJson sites={sites} tariffs={tariffs} />}
                    </CardBody>
                </Card>
            </div>
        </>
    );
}

function EndpointRow({ label, url, copied, onCopy }) {
    return (
        <div className="flex flex-wrap items-center gap-2 rounded-xl border border-ink-200 bg-ink-50/60 px-3 py-2.5">
            <Badge tone="neutral">{label}</Badge>
            <code className="inline-flex min-w-0 flex-1 items-center gap-2 overflow-x-auto rounded-lg bg-ink-950 px-2.5 py-1.5 font-mono text-[11px] text-ink-300">
                <span className="shrink-0 font-bold text-volt-400">GET</span>
                <span className="whitespace-nowrap">{url}</span>
            </code>
            <Button
                type="button"
                variant="secondary"
                size="sm"
                icon={copied ? Check : Copy}
                onClick={onCopy}
            >
                {copied ? 'Copied' : 'Copy'}
            </Button>
            <a href={url} target="_blank" rel="noreferrer" className="btn btn-ghost btn-sm btn-icon" aria-label={`Open ${label} feed`}>
                <ExternalLink size={14} />
            </a>
        </div>
    );
}

function SiteCard({ site }) {
    const [showJson, setShowJson] = useState(false);

    const portal = site._portal || {};
    const report = portal.compliance;
    const evses = site.evses || [];
    const connectors = evses.flatMap((e) => e.connectors || []);
    const priced = connectors.filter((c) => c.tariff_ids?.length).length;

    // What hardware a consumer will actually see, collapsed to one line per
    // distinct standard + power rather than repeating every identical socket.
    const hardware = useMemo(() => {
        const seen = new Map();
        connectors.forEach((c) => {
            const key = `${c.standard}|${c.max_electric_power}`;
            const entry = seen.get(key) || { standard: c.standard, power: c.max_electric_power, count: 0 };
            entry.count += 1;
            seen.set(key, entry);
        });
        return [...seen.values()].sort((a, b) => b.power - a.power);
    }, [connectors]);

    // The portal-only annotations aren't in the public feed; showing them here
    // would misrepresent what a consumer receives.
    const publicRecord = useMemo(() => {
        const { _portal, ...rest } = site;
        return JSON.stringify(rest, null, 2);
    }, [site]);

    return (
        <li className="overflow-hidden rounded-xl border border-ink-200 bg-white">
            {/* Branded card header, matching the amber wash every other section
                header in the portal uses, so a site reads as its own object
                rather than as a run of text inside a list. */}
            <div className="flex items-start justify-between gap-3 border-b border-brand-200 bg-gradient-to-r from-brand-50 to-white px-4 py-3">
                <div className="flex min-w-0 items-start gap-3">
                    <span className="mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-brand-500 text-ink-950 shadow-sm">
                        <MapPin size={17} />
                    </span>
                    <span className="min-w-0">
                        <span className="block truncate text-sm font-bold text-ink-950">
                            {site.name || 'Untitled site'}
                        </span>
                        <span className="block truncate text-xs text-ink-500">
                            {site.address}{site.city ? `, ${site.city}` : ''}
                        </span>
                    </span>
                </div>
                {report && <ComplianceScore score={report.score} status={report.status} size={40} />}
            </div>

            <div className="p-4">
                <div className="flex flex-wrap items-center gap-1.5">
                    {portal.would_publish
                        ? <Badge tone="success" dot>On the feed</Badge>
                        : <Badge tone="neutral" dot>{portal.is_approved ? 'Not published' : 'Awaiting approval'}</Badge>}
                    <Badge tone="neutral"><Zap size={11} />{evses.length} {evses.length === 1 ? 'unit' : 'units'}</Badge>
                    <Badge tone={priced === connectors.length && connectors.length > 0 ? 'success' : 'warning'}>
                        <PoundSterling size={11} />{priced}/{connectors.length} priced
                    </Badge>
                    {site.opening_times
                        ? <Badge tone="neutral"><Clock size={11} />{site.opening_times.twentyfourseven ? 'Open 24/7' : 'Scheduled hours'}</Badge>
                        : <Badge tone="warning"><Clock size={11} />No hours</Badge>}
                </div>

                {hardware.length > 0 && (
                    <div className="mt-3 border-t border-ink-100 pt-3">
                        <p className="mb-1.5 text-[11px] font-semibold uppercase tracking-wider text-ink-400">
                            What a driver can plug in
                        </p>
                        <div className="flex flex-wrap gap-1.5">
                            {hardware.map((h) => (
                                <span
                                    key={`${h.standard}-${h.power}`}
                                    className="inline-flex items-center gap-1.5 rounded-lg border border-ink-200 bg-ink-50 px-2 py-1 text-[11px] text-ink-700"
                                >
                                    <Plug size={11} className="text-ink-400" />
                                    {ocpiLabel(h.standard)}
                                    <span className="font-semibold text-ink-900">{formatPower(h.power)}</span>
                                    {h.count > 1 && <span className="text-ink-400">×{h.count}</span>}
                                </span>
                            ))}
                        </div>
                    </div>
                )}

                <dl className="mt-3 grid grid-cols-2 gap-x-4 gap-y-1.5 border-t border-ink-100 pt-3 text-xs">
                    <FeedField label="Feed ID" value={site.id} mono />
                    <FeedField label="Party" value={`${site.country_code}*${site.party_id}`} mono />
                    <FeedField label="Coordinates" value={`${site.coordinates?.latitude}, ${site.coordinates?.longitude}`} mono />
                    <FeedField label="Parking" value={site.parking_type ? ocpiLabel(site.parking_type) : 'Not published'} />
                </dl>

                <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-ink-100 pt-3">
                    {report?.errorCount > 0 ? (
                        <Badge tone="danger"><AlertTriangle size={11} />{report.errorCount} must fix</Badge>
                    ) : report?.warningCount > 0 ? (
                        <Badge tone="warning">{report.warningCount} should fix</Badge>
                    ) : (
                        <Badge tone="success"><CheckCircle2 size={11} />Fully compliant</Badge>
                    )}

                    <div className="flex items-center gap-2">
                        <Button
                            type="button"
                            variant="ghost"
                            size="sm"
                            icon={Braces}
                            onClick={() => setShowJson((v) => !v)}
                        >
                            {showJson ? 'Hide JSON' : 'View JSON'}
                        </Button>
                        <Link
                            prefetch={false}
                            href={`/locations/enrich?id=${portal.internal_id}`}
                            className="btn btn-secondary btn-sm"
                        >
                            <PencilLine size={13} />
                            Edit
                        </Link>
                    </div>
                </div>
            </div>

            {showJson && (
                <div className="border-t border-ink-200 p-3">
                    <CodeBlock
                        code={publicRecord}
                        language="json"
                        caption="Exactly what this site publishes"
                        maxHeight="20rem"
                    />
                </div>
            )}
        </li>
    );
}

function FeedField({ label, value, mono = false }) {
    return (
        <div className="min-w-0">
            <dt className="text-ink-400">{label}</dt>
            <dd className={`truncate text-ink-700 ${mono ? 'font-mono' : ''}`}>{value || '—'}</dd>
        </div>
    );
}

// OCPI price component types, in the order a driver meets them, with the unit
// each one is charged in. Anything outside this map still renders - labelled by
// its raw type - rather than being silently dropped.
const COMPONENT_UNITS = {
    ENERGY: 'per kWh',
    TIME: 'per hour',
    PARKING_TIME: 'per hour parked',
    FLAT: 'per session',
};

function TariffCard({ tariff }) {
    const components = (tariff.elements || []).flatMap((el) => el.price_components || []);
    const headline = components.find((c) => c.type === 'ENERGY') || components[0];
    const rest = components.filter((c) => c !== headline);

    return (
        <li className="flex flex-col overflow-hidden rounded-xl border border-ink-200 bg-white">
            <div className="flex items-start justify-between gap-2 border-b border-brand-200 bg-gradient-to-r from-brand-50 to-white px-4 py-3">
                <div className="flex min-w-0 items-start gap-3">
                    <span className="mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-brand-500 text-ink-950 shadow-sm">
                        <PoundSterling size={16} />
                    </span>
                    <span className="min-w-0">
                        <span className="block truncate text-sm font-bold text-ink-950">
                            {tariff._portal?.name || 'Tariff'}
                        </span>
                        <code className="mt-0.5 block truncate font-mono text-[11px] text-ink-500">{tariff.id}</code>
                    </span>
                </div>
                <Badge tone="neutral">{tariff.currency}</Badge>
            </div>

            <div className="px-4 pb-4 pt-3">
                {headline ? (
                    <p className="text-2xl font-bold tabular-nums tracking-tight text-ink-900">
                        {Number(headline.price).toFixed(2)}
                        <span className="ml-1.5 text-sm font-normal text-ink-500">
                            {COMPONENT_UNITS[headline.type] || ocpiLabel(headline.type)}
                        </span>
                    </p>
                ) : (
                    <p className="text-sm text-ink-500">No price components published.</p>
                )}
            </div>

            {rest.length > 0 && (
                <dl className="space-y-1.5 border-t border-ink-100 px-4 py-3 text-xs">
                    {rest.map((c, i) => (
                        <div key={`${c.type}-${i}`} className="flex items-center justify-between gap-2">
                            <dt className="truncate text-ink-500">
                                {COMPONENT_UNITS[c.type] || ocpiLabel(c.type)}
                            </dt>
                            <dd className="shrink-0 tabular-nums font-medium text-ink-800">
                                {Number(c.price).toFixed(2)}
                            </dd>
                        </div>
                    ))}
                </dl>
            )}
        </li>
    );
}

function RawJson({ sites, tariffs }) {
    const [which, setWhich] = useState('sites');

    // Strip the portal-only annotations - they aren't in the public feed, and
    // showing them here would misrepresent what a consumer receives.
    const payload = which === 'sites'
        ? sites.map(({ _portal, ...rest }) => rest)
        : tariffs.map(({ _portal, ...rest }) => rest);

    return (
        <div className="space-y-3">
            <Segmented
                value={which}
                onChange={setWhich}
                options={[{ value: 'sites', label: 'Sites' }, { value: 'tariffs', label: 'Tariffs' }]}
            />
            <Callout tone="neutral" icon={CheckCircle2}>
                Wrapped in the OCPI 2.2.1 envelope — <code className="kbd-mono">data</code>,{' '}
                <code className="kbd-mono">status_code</code>, <code className="kbd-mono">status_message</code> and{' '}
                <code className="kbd-mono">timestamp</code> — when served from the public endpoint.
            </Callout>
            <CodeBlock
                code={JSON.stringify(payload, null, 2)}
                language="json"
                caption={`${payload.length} ${which === 'sites' ? 'site' : 'tariff'}${payload.length === 1 ? '' : 's'}`}
                maxHeight="32rem"
            />
        </div>
    );
}
