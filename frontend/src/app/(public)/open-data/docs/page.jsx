'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import {
    ArrowRight, BookOpen, KeyRound, Mail, MapPin, PoundSterling, Terminal,
    Clock, AlertCircle, Layers, ShieldCheck, ExternalLink
} from 'lucide-react';

import Header from '@/components/landing/Header';
import Footer from '@/components/landing/Footer';
import { CodeBlock } from '@/components/ui';
import TryIt from '@/components/docs/TryIt';
import VocabularyBrowser from '@/components/docs/VocabularyBrowser';

const API_BASE_URL = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:5000/api/v1';

const SECTIONS = [
    { id: 'start', label: 'Quick start' },
    { id: 'endpoints', label: 'Endpoints' },
    { id: 'try', label: 'Try a request' },
    { id: 'envelope', label: 'Response envelope' },
    { id: 'paging', label: 'Paging' },
    { id: 'errors', label: 'Errors & limits' },
    { id: 'polling', label: 'Staying in sync' },
    { id: 'vocabularies', label: 'Vocabularies' },
];

const ENDPOINTS = [
    {
        id: 'locations',
        icon: MapPin,
        title: 'Locations',
        path: '/open-data/public/location/{reference-id}',
        returns: 'OCPI 2.2.1 Location objects, each with its EVSEs and connectors nested inside.',
        scope: 'Approved sites that are also opted in to publication (publish: true), for one active operator.',
    },
    {
        id: 'tariffs',
        icon: PoundSterling,
        title: 'Tariffs',
        path: '/open-data/public/tariff/{reference-id}',
        returns: 'OCPI 2.2.1 Tariff objects with their full price component breakdowns.',
        scope: 'The ids here are exactly what connector.tariff_ids in the Locations feed references.',
    },
    {
        id: 'vocab',
        icon: BookOpen,
        title: 'Vocabularies',
        path: '/open-data/vocabularies',
        returns: 'Every controlled value the feeds can emit, grouped by field.',
        scope: 'Not operator-scoped — this is the published spec, not tenant data. Validate against it before you ingest.',
    },
];

const QUERY_PARAMS = [
    { name: 'page', type: 'integer', default: '1', note: 'Which page to return. 1-based.' },
    { name: 'limit', type: 'integer', default: '50', note: 'Records per page. Values above 100 are clamped to 100.' },
];

const RESPONSE_HEADERS = [
    { name: 'X-Total-Count', note: 'Total records matching the request, across all pages.' },
    { name: 'X-Limit', note: 'The page size actually applied, after clamping.' },
    { name: 'Link', note: 'Carries rel="next" while further pages remain; absent on the last page.' },
    { name: 'Retry-After', note: 'Seconds to wait. Only sent with a 429.' },
];

const STATUS_CODES = [
    { http: '200', ocpi: '1000', meaning: 'Success. Your records are under data.', tone: 'good' },
    { http: '404', ocpi: '2003', meaning: 'Unknown or inactive reference ID. Never a bulk dump.', tone: 'warn' },
    { http: '429', ocpi: '—', meaning: 'Rate limited. Honour the Retry-After header.', tone: 'warn' },
    { http: '503', ocpi: '—', meaning: 'The feed is in maintenance. Retry later.', tone: 'warn' },
];

const EXAMPLE_RESPONSE = `{
  "data": [
    {
      "country_code": "GB",
      "party_id": "ADA",
      "id": "89dbcfe0-88d1-4841-8cab-b8e43aad3a69",
      "publish": true,
      "name": "Adam Street Car Park",
      "address": "1 Adam Street",
      "city": "London",
      "postal_code": "WC2N 6AA",
      "country": "GBR",
      "coordinates": { "latitude": "51.509865", "longitude": "-0.118092" },
      "parking_type": "UNDERGROUND_GARAGE",
      "evses": [
        {
          "uid": "cd091bd0-ba47-463c-bc53-8e57000167e2",
          "evse_id": "GB*ADA*E12345",
          "status": "AVAILABLE",
          "capabilities": ["CONTACTLESS_CARD_SUPPORT", "REMOTE_START_STOP_CAPABLE"],
          "connectors": [
            {
              "id": "GBEV0667A",
              "standard": "IEC_62196_T2",
              "format": "SOCKET",
              "power_type": "AC_3_PHASE",
              "max_voltage": 230,
              "max_amperage": 32,
              "max_electric_power": 22080,
              "tariff_ids": ["8EDFC2CF-0000-4E4E-9E3F-2247C1FE0001"],
              "last_updated": "2027-01-01T09:30:00Z"
            }
          ],
          "last_updated": "2027-01-01T09:30:00Z"
        }
      ],
      "operator": { "name": "Adam Street Charging Ltd" },
      "time_zone": "Europe/London",
      "opening_times": { "twentyfourseven": true },
      "last_updated": "2027-01-01T09:30:00Z"
    }
  ],
  "status_code": 1000,
  "status_message": "Success",
  "timestamp": "2027-01-01T09:31:22Z"
}`;

const SAMPLES = [
    {
        id: 'curl',
        label: 'curl',
        language: 'shell',
        code: `curl -s "${API_BASE_URL}/open-data/public/location/YOUR_REFERENCE_ID?limit=50" \\
  -H "Accept: application/json"`,
    },
    {
        id: 'js',
        label: 'JavaScript',
        language: 'javascript',
        code: `const base = "${API_BASE_URL}";
const res = await fetch(\`\${base}/open-data/public/location/YOUR_REFERENCE_ID?limit=50\`);

if (!res.ok) throw new Error(\`Feed returned \${res.status}\`);

const body = await res.json();
if (body.status_code !== 1000) throw new Error(body.status_message);

const total = res.headers.get("X-Total-Count");
console.log(\`\${body.data.length} of \${total} sites\`);`,
    },
    {
        id: 'py',
        label: 'Python',
        language: 'python',
        code: `import requests

BASE = "${API_BASE_URL}"
res = requests.get(
    f"{BASE}/open-data/public/location/YOUR_REFERENCE_ID",
    params={"limit": 50},
    timeout=30,
)
res.raise_for_status()

body = res.json()
assert body["status_code"] == 1000, body["status_message"]

print(len(body["data"]), "of", res.headers.get("X-Total-Count"), "sites")`,
    },
];

export default function OpenDataDocsPage() {
    const [activeSection, setActiveSection] = useState('start');

    // Scroll-spy for the sidebar. Same rootMargin as the landing nav, so the
    // highlight changes at the same point on the screen in both places.
    useEffect(() => {
        const nodes = SECTIONS.map((s) => document.getElementById(s.id)).filter(Boolean);
        if (nodes.length === 0) return;

        const observer = new IntersectionObserver(
            (entries) => {
                entries.forEach((entry) => {
                    if (entry.isIntersecting) setActiveSection(entry.target.id);
                });
            },
            { rootMargin: '-25% 0px -65% 0px', threshold: 0 }
        );

        nodes.forEach((node) => observer.observe(node));
        return () => observer.disconnect();
    }, []);

    return (
        <div className="flex min-h-screen flex-col bg-white font-sans text-ink-900 antialiased">
            <Header />

            {/* Title band */}
            <div className="relative overflow-hidden border-b border-ink-200 bg-ink-50">
                <div aria-hidden="true" className="pointer-events-none absolute inset-0 bg-[radial-gradient(ellipse_70%_60%_at_85%_-10%,rgba(245,165,36,0.16),transparent),radial-gradient(ellipse_50%_50%_at_0%_110%,rgba(115,203,68,0.12),transparent)]" />
                <div aria-hidden="true" className="pointer-events-none absolute inset-0 [mask-image:radial-gradient(ellipse_70%_70%_at_50%_0%,#000,transparent)] bg-[linear-gradient(rgba(17,26,39,0.04)_1px,transparent_1px),linear-gradient(90deg,rgba(17,26,39,0.04)_1px,transparent_1px)] bg-[size:48px_48px]" />

                <div className="relative mx-auto w-full max-w-7xl px-4 py-12 sm:px-6 lg:px-8 lg:py-16">
                    <span className="inline-flex items-center gap-1.5 rounded-full border border-ink-200 bg-white px-3 py-1.5 text-xs font-semibold text-ink-600 shadow-sm">
                        <Terminal size={13} className="text-brand-600" />
                        Open data API · OCPI 2.2.1
                    </span>

                    <h1 className="mt-5 max-w-3xl text-[2.25rem] font-bold leading-[1.08] tracking-tight text-ink-950 sm:text-5xl">
                        Pull live charging data in one request
                    </h1>

                    <p className="mt-4 max-w-2xl text-base leading-relaxed text-ink-600 sm:text-lg">
                        No account, no API key, no SDK. Every request is scoped to a single operator: pass their
                        reference ID and you get that operator&rsquo;s approved, published records as conformant
                        OCPI — there is deliberately no endpoint that returns every operator at once.
                    </p>

                    <div className="mt-7 max-w-2xl">
                        <CodeBlock
                            code={`${API_BASE_URL}/open-data/public/location/{reference-id}`}
                            language="shell"
                            caption="Base endpoint"
                        />
                    </div>

                    <div className="mt-6 flex flex-wrap gap-x-6 gap-y-2">
                        {[
                            { icon: ShieldCheck, label: 'No authentication to read' },
                            { icon: Layers, label: 'Validated against the OCPI enums' },
                            { icon: Clock, label: 'Updates the moment an operator edits' },
                        ].map((item) => (
                            <span key={item.label} className="inline-flex items-center gap-1.5 text-xs font-semibold text-ink-500 sm:text-sm">
                                <item.icon size={15} className="text-volt-500" />
                                {item.label}
                            </span>
                        ))}
                    </div>
                </div>
            </div>

            <main className="mx-auto w-full max-w-7xl flex-1 px-4 py-10 sm:px-6 lg:px-8 lg:py-14">
                <div className="lg:grid lg:grid-cols-[13rem_minmax(0,1fr)] lg:gap-12">

                    {/* Sidebar */}
                    <aside className="hidden lg:block">
                        <nav className="sticky top-24">
                            <p className="mb-3 text-[11px] font-bold uppercase tracking-[0.14em] text-ink-400">
                                On this page
                            </p>
                            <ul className="space-y-0.5 border-l border-ink-200">
                                {SECTIONS.map((section) => {
                                    const active = activeSection === section.id;
                                    return (
                                        <li key={section.id}>
                                            <a
                                                href={`#${section.id}`}
                                                aria-current={active ? 'true' : undefined}
                                                className={[
                                                    '-ml-px block border-l-2 py-1.5 pl-4 text-sm transition-colors',
                                                    active
                                                        ? 'border-brand-500 font-bold text-ink-900'
                                                        : 'border-transparent font-medium text-ink-500 hover:border-ink-300 hover:text-ink-800',
                                                ].join(' ')}
                                            >
                                                {section.label}
                                            </a>
                                        </li>
                                    );
                                })}
                            </ul>
                        </nav>
                    </aside>

                    <div className="min-w-0 space-y-14">

                        {/* Quick start */}
                        <Section id="start" title="Quick start" lead="Three steps, no credentials.">
                            <ol className="grid gap-4 sm:grid-cols-3">
                                {[
                                    { n: 1, t: 'Get a reference ID', d: 'Ask the operator, or read yours from Company settings once you are signed in.' },
                                    { n: 2, t: 'Call the feed', d: 'One GET. The reference ID goes in the path, paging goes in the query string.' },
                                    { n: 3, t: 'Read the envelope', d: 'Check status_code is 1000, then walk data. Page with the Link header.' },
                                ].map((step) => (
                                    <li key={step.n} className="rounded-2xl border border-ink-200 bg-white p-5">
                                        <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-brand-50 text-sm font-bold text-brand-700 ring-1 ring-brand-200">
                                            {step.n}
                                        </span>
                                        <h3 className="mt-4 text-sm font-bold text-ink-900">{step.t}</h3>
                                        <p className="mt-1.5 text-sm leading-relaxed text-ink-600">{step.d}</p>
                                    </li>
                                ))}
                            </ol>

                            <CodeBlock tabs={SAMPLES} maxHeight="20rem" />
                        </Section>

                        {/* Endpoints */}
                        <Section id="endpoints" title="Endpoints" lead="Three public routes. All GET, all unauthenticated.">
                            <div className="space-y-4">
                                {ENDPOINTS.map((endpoint) => (
                                    <article key={endpoint.id} className="overflow-hidden rounded-2xl border border-ink-200 bg-white">
                                        <div className="flex flex-wrap items-center gap-3 border-b border-ink-200 bg-ink-50 px-4 py-3 sm:px-5">
                                            <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-white text-brand-700 ring-1 ring-brand-200">
                                                <endpoint.icon size={15} />
                                            </span>
                                            <h3 className="text-sm font-bold text-ink-900">{endpoint.title}</h3>
                                            <code className="ml-auto inline-flex min-w-0 items-center gap-2 overflow-x-auto rounded-lg bg-ink-950 px-2.5 py-1.5 font-mono text-[11px] text-ink-300">
                                                <span className="shrink-0 font-bold text-volt-400">GET</span>
                                                <span className="whitespace-nowrap">{endpoint.path}</span>
                                            </code>
                                        </div>
                                        <div className="space-y-2 px-4 py-4 sm:px-5">
                                            <p className="text-sm leading-relaxed text-ink-700">{endpoint.returns}</p>
                                            <p className="text-xs leading-relaxed text-ink-500">{endpoint.scope}</p>
                                        </div>
                                    </article>
                                ))}
                            </div>

                            <DataTable
                                caption="Query parameters — both feeds"
                                head={['Parameter', 'Type', 'Default', 'Notes']}
                                rows={QUERY_PARAMS.map((p) => [
                                    <code key="n" className="kbd-mono">{p.name}</code>,
                                    p.type,
                                    <code key="d" className="kbd-mono">{p.default}</code>,
                                    p.note,
                                ])}
                            />
                        </Section>

                        {/* Try it */}
                        <Section
                            id="try"
                            title="Try a request"
                            lead="Fire a real call at the live feed and read what comes back, headers included."
                        >
                            <TryIt resource="location" />
                        </Section>

                        {/* Envelope */}
                        <Section
                            id="envelope"
                            title="Response envelope"
                            lead="The standard OCPI wrapper. Your payload is never at the top level."
                        >
                            <DataTable
                                head={['Field', 'Meaning']}
                                rows={[
                                    [<code key="a" className="kbd-mono">data</code>, 'The array of Location or Tariff objects.'],
                                    [<code key="b" className="kbd-mono">status_code</code>, 'OCPI status. 1000 is success — check this, not just the HTTP code.'],
                                    [<code key="c" className="kbd-mono">status_message</code>, 'Human-readable companion to status_code.'],
                                    [<code key="d" className="kbd-mono">timestamp</code>, 'When the server built the response, in UTC.'],
                                    [<code key="e" className="kbd-mono">meta</code>, 'Non-standard extension with paging totals. Safe to ignore; the headers carry the same facts.'],
                                ]}
                            />

                            <CodeBlock code={EXAMPLE_RESPONSE} language="json" caption="GET /open-data/public/location/…" maxHeight="30rem" />
                        </Section>

                        {/* Paging */}
                        <Section id="paging" title="Paging" lead="Query parameters go in, OCPI pagination headers come back.">
                            <DataTable
                                caption="Response headers"
                                head={['Header', 'Meaning']}
                                rows={RESPONSE_HEADERS.map((h) => [
                                    <code key="h" className="kbd-mono">{h.name}</code>,
                                    h.note,
                                ])}
                            />
                            {/* Kept on single source lines on purpose: a text node that
                                starts on a new line after an inline element hydrates
                                with a different leading space than it renders with. */}
                            <Note icon={AlertCircle}>
                                <span>Page by following </span>
                                <code className="kbd-mono">Link: rel=&quot;next&quot;</code>
                                <span> rather than incrementing </span>
                                <code className="kbd-mono">page</code>
                                <span> yourself — it already carries the clamped limit, so the two cannot disagree.</span>
                            </Note>
                        </Section>

                        {/* Errors */}
                        <Section id="errors" title="Errors and limits" lead="What failure looks like, and what to do about it.">
                            <DataTable
                                head={['HTTP', 'status_code', 'Meaning']}
                                rows={STATUS_CODES.map((s) => [
                                    <span
                                        key="h"
                                        className={[
                                            'inline-flex rounded-md px-2 py-0.5 font-mono text-xs font-bold ring-1',
                                            s.tone === 'good'
                                                ? 'bg-volt-50 text-volt-700 ring-volt-200'
                                                : 'bg-brand-50 text-brand-800 ring-brand-200',
                                        ].join(' ')}
                                    >
                                        {s.http}
                                    </span>,
                                    <code key="o" className="kbd-mono">{s.ocpi}</code>,
                                    s.meaning,
                                ])}
                            />
                            <Note icon={ShieldCheck}>
                                <span>Rate limits are applied per client IP and are configurable per deployment. A </span>
                                <code className="kbd-mono">429</code>
                                <span> always carries </span>
                                <code className="kbd-mono">Retry-After</code>
                                <span> — back off for exactly that long rather than retrying immediately.</span>
                            </Note>
                        </Section>

                        {/* Polling */}
                        <Section id="polling" title="Staying in sync" lead="Poll on timestamps, not on a schedule you guessed.">
                            <div className="grid gap-4 sm:grid-cols-2">
                                <InfoCard
                                    icon={Clock}
                                    title="Timestamps roll up"
                                    body="A change to any connector moves its EVSE's last_updated and its site's too. The top-level value alone tells you whether anything beneath it moved, so you never have to diff the tree to find out."
                                />
                                <InfoCard
                                    icon={Layers}
                                    title="Tariffs are referenced, not inlined"
                                    body="A connector carries tariff_ids. Resolve them against the Tariffs feed for the same operator — the ids line up by construction, because both feeds are built by the same serializer."
                                />
                            </div>
                        </Section>

                        {/* Vocabularies */}
                        <Section
                            id="vocabularies"
                            title="Controlled vocabularies"
                            lead="Loaded live from the API, so this list can never drift from what the feed actually emits."
                        >
                            <VocabularyBrowser />
                        </Section>

                        {/* CTA */}
                        <section className="flex flex-col items-start justify-between gap-5 overflow-hidden rounded-2xl bg-ink-950 p-6 sm:flex-row sm:items-center sm:p-8">
                            <div className="flex items-start gap-3.5">
                                <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border border-white/10 bg-white/5 text-volt-400">
                                    <KeyRound size={19} />
                                </span>
                                <div>
                                    <h2 className="text-base font-bold text-white">No reference ID yet?</h2>
                                    <p className="mt-1 max-w-md text-sm leading-relaxed text-ink-400">
                                        One is issued when an operator account is set up. Existing operators find theirs
                                        in Company settings, or on the feed preview screen.
                                    </p>
                                </div>
                            </div>

                            <div className="flex w-full shrink-0 flex-col gap-3 sm:w-auto sm:flex-row sm:items-center">
                                <a
                                    href="mailto:ops@evopen.co.uk"
                                    className="inline-flex items-center gap-2 text-sm font-semibold text-ink-300 transition-colors hover:text-white"
                                >
                                    <Mail size={15} />
                                    ops@evopen.co.uk
                                </a>
                                <Link prefetch={false} href="/register" className="btn btn-primary justify-center">
                                    Create an account
                                    <ArrowRight size={15} />
                                </Link>
                            </div>
                        </section>

                        <p className="flex items-center gap-1.5 text-xs text-ink-400">
                            <ExternalLink size={13} />
                            Field-level definitions follow the published OCPI 2.2.1 specification exactly; this page
                            documents only what is specific to this platform.
                        </p>
                    </div>
                </div>
            </main>

            <Footer />
        </div>
    );
}

function Section({ id, title, lead, children }) {
    return (
        <section id={id} className="scroll-mt-24 space-y-5">
            <header>
                <h2 className="text-2xl font-bold tracking-tight text-ink-950 sm:text-[1.75rem]">{title}</h2>
                {lead && <p className="mt-2 max-w-2xl text-sm leading-relaxed text-ink-600 sm:text-base">{lead}</p>}
            </header>
            {children}
        </section>
    );
}

function DataTable({ caption, head, rows }) {
    return (
        <div className="overflow-hidden rounded-2xl border border-ink-200 bg-white">
            {caption && (
                <p className="border-b border-ink-200 bg-ink-50 px-4 py-2.5 text-xs font-bold text-ink-700 sm:px-5">
                    {caption}
                </p>
            )}
            {/* The table scrolls inside its own box so a narrow phone never makes
                the whole page scroll sideways. */}
            <div className="overflow-x-auto">
                <table className="w-full min-w-[34rem] border-collapse text-left">
                    <thead>
                        <tr>
                            {head.map((cell) => (
                                <th
                                    key={cell}
                                    className="border-b border-ink-200 px-4 py-2.5 text-xs font-bold uppercase tracking-wider text-ink-500 sm:px-5"
                                >
                                    {cell}
                                </th>
                            ))}
                        </tr>
                    </thead>
                    <tbody>
                        {rows.map((row, rowIndex) => (
                            <tr key={rowIndex} className="border-b border-ink-100 last:border-0">
                                {row.map((cell, cellIndex) => (
                                    <td
                                        key={cellIndex}
                                        className={[
                                            'px-4 py-3 align-top text-sm sm:px-5',
                                            cellIndex === 0 ? 'whitespace-nowrap text-ink-900' : 'text-ink-600',
                                        ].join(' ')}
                                    >
                                        {cell}
                                    </td>
                                ))}
                            </tr>
                        ))}
                    </tbody>
                </table>
            </div>
        </div>
    );
}

function Note({ icon: Icon, children }) {
    return (
        <div className="flex items-start gap-3 rounded-2xl border border-brand-200 bg-brand-50 px-4 py-3.5 sm:px-5">
            <Icon size={16} className="mt-0.5 shrink-0 text-brand-700" />
            <p className="text-sm leading-relaxed text-ink-700">{children}</p>
        </div>
    );
}

function InfoCard({ icon: Icon, title, body }) {
    return (
        <div className="rounded-2xl border border-ink-200 bg-white p-5">
            <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-brand-50 text-brand-700 ring-1 ring-brand-200">
                <Icon size={18} />
            </span>
            <h3 className="mt-4 text-sm font-bold text-ink-900">{title}</h3>
            <p className="mt-1.5 text-sm leading-relaxed text-ink-600">{body}</p>
        </div>
    );
}
