'use client';

import Link from 'next/link';
import { highlightJson } from '@/lib/codeHighlight';
import { ArrowRight, BookOpen, ShieldCheck, Layers, RefreshCw, Check, Activity } from 'lucide-react';

const TRUST_BADGES = [
    { icon: ShieldCheck, label: 'OCPI 2.2.1 conformant' },
    { icon: Layers, label: 'Multi-tenant by design' },
    { icon: RefreshCw, label: 'Publishes in real time' },
];

const PROOF_POINTS = [
    'Locations, EVSEs, connectors and tariffs in one place',
    'Moderation queue before anything goes public',
    'No bespoke integration per roaming partner',
    'Photos, directions and opening hours per site',
];

const CONSUMERS = ['Map providers', 'Routing apps', 'Roaming hubs', 'Fleet platforms', 'Local authorities'];

// The real OCPI 2.2.1 envelope, exactly as the feed returns it - data,
// status_code, status_message, timestamp. Kept as a template string so the
// JSON reads as JSON rather than as dozens of escaped JSX entities.
const SAMPLE_RESPONSE = `{
  "data": [
    {
      "country_code": "GB",
      "party_id": "ADA",
      "id": "89dbcfe0-88d1-4841-8cab-b8e43aad3a69",
      "name": "Adam Street Car Park",
      "coordinates": {
        "latitude": "51.509865",
        "longitude": "-0.118092"
      },
      "parking_type": "UNDERGROUND_GARAGE",
      "evses": [
        {
          "evse_id": "GB*ADA*E12345",
          "status": "AVAILABLE",
          "connectors": [
            {
              "standard": "IEC_62196_T2",
              "power_type": "AC_3_PHASE",
              "max_voltage": 230,
              "max_electric_power": 22080,
              "tariff_ids": ["8EDFC2CF-0000-4E4E-9E3F-2247C1FE0001"]
            }
          ],
          "last_updated": "2027-01-01T09:30:00Z"
        }
      ],
      "last_updated": "2027-01-01T09:30:00Z"
    }
  ],
  "status_code": 1000,
  "status_message": "Success",
  "timestamp": "2027-01-01T09:31:22Z"
}`;

export default function Hero() {
    return (
        <section
            id="hero"
            className="relative overflow-hidden border-b border-ink-100 bg-white pt-12 pb-14 sm:pt-16 sm:pb-18 lg:pt-20 lg:pb-20"
        >
            {/* Decorative: brand wash + faint blueprint grid */}
            <div aria-hidden="true" className="pointer-events-none absolute inset-0 bg-[radial-gradient(ellipse_80%_60%_at_80%_-10%,rgba(245,165,36,0.16),transparent),radial-gradient(ellipse_60%_50%_at_0%_100%,rgba(115,203,68,0.10),transparent)]" />
            <div aria-hidden="true" className="pointer-events-none absolute inset-0 [mask-image:radial-gradient(ellipse_70%_60%_at_50%_0%,#000,transparent)] bg-[linear-gradient(rgba(17,26,39,0.035)_1px,transparent_1px),linear-gradient(90deg,rgba(17,26,39,0.035)_1px,transparent_1px)] bg-[size:48px_48px]" />

            <div className="relative mx-auto w-full max-w-7xl px-4 sm:px-6 lg:px-8">
                <div className="grid grid-cols-1 items-center gap-12 lg:grid-cols-12 lg:gap-10 xl:gap-14">

                    {/* Copy */}
                    <div className="lg:col-span-6">
                        <span className="inline-flex items-center gap-2 rounded-full border border-ink-200 bg-white/80 px-3 py-1.5 text-xs font-semibold text-ink-600 shadow-sm backdrop-blur-sm">
                            <span className="relative flex h-2 w-2">
                                <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-volt-400 opacity-75" />
                                <span className="relative inline-flex h-2 w-2 rounded-full bg-volt-400" />
                            </span>
                            Open to every UK charge point operator
                        </span>

                        {/* Two deliberate lines - the phrase break is part of the design,
                            so it is a block rather than left to the browser to wrap. */}
                        {/* brand-700 rather than the lighter brand-500: #f5a524 on white is
                            ~2:1, which fails AA even at display sizes. brand-700 is 4.9:1. */}
                        <h1 className="mt-6 text-[2.25rem] font-bold leading-[1.06] tracking-[-0.02em] text-ink-950 sm:text-5xl xl:text-[3.25rem]">
                            <span className="block">One platform for your</span>
                            <span className="mt-1 block text-brand-700">open EV charging data</span>
                        </h1>

                        <p className="mt-5 max-w-xl text-base leading-relaxed text-ink-600 sm:text-lg">
                            Manage your charging locations, connectors and tariffs in one dashboard — then
                            publish an OCPI 2.2.1 feed that maps, apps and roaming partners plug straight into.
                        </p>

                        <ul className="mt-7 grid grid-cols-1 gap-x-6 gap-y-2.5 sm:grid-cols-2">
                            {PROOF_POINTS.map((point) => (
                                <li key={point} className="flex items-start gap-2.5 text-sm leading-snug text-ink-700">
                                    <span className="mt-px flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-volt-100 text-volt-700 ring-1 ring-volt-200">
                                        <Check size={11} strokeWidth={3.5} />
                                    </span>
                                    {point}
                                </li>
                            ))}
                        </ul>

                        <div className="mt-8 flex flex-col gap-3 sm:flex-row sm:flex-wrap">
                            <Link
                                prefetch={false}
                                href="/register"
                                className="group inline-flex items-center justify-center gap-2 rounded-xl bg-brand-500 px-6 py-3.5 text-sm font-bold text-ink-950 shadow-[0_8px_24px_-10px_rgba(245,165,36,0.9)] transition-all hover:bg-brand-400 hover:shadow-[0_12px_28px_-10px_rgba(245,165,36,1)] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-600"
                            >
                                Create your operator account
                                <ArrowRight size={16} className="transition-transform group-hover:translate-x-0.5" />
                            </Link>

                            <Link
                                prefetch={false}
                                href="/open-data/docs"
                                className="inline-flex items-center justify-center gap-2 rounded-xl border border-ink-200 bg-white px-6 py-3.5 text-sm font-semibold text-ink-700 shadow-sm transition-all hover:border-ink-300 hover:bg-ink-50"
                            >
                                <BookOpen size={16} className="text-ink-400" />
                                Read the API docs
                            </Link>
                        </div>

                        <div className="mt-8 flex flex-wrap gap-x-6 gap-y-2 border-t border-ink-100 pt-6">
                            {TRUST_BADGES.map((badge) => (
                                <span key={badge.label} className="inline-flex items-center gap-1.5 text-xs font-semibold text-ink-500 sm:text-sm">
                                    <badge.icon size={15} className="text-volt-500" />
                                    {badge.label}
                                </span>
                            ))}
                        </div>
                    </div>

                    {/* Live response panel */}
                    <div className="lg:col-span-6">
                        <div className="relative">
                            <div aria-hidden="true" className="absolute -inset-4 rounded-[2.5rem] bg-gradient-to-tr from-brand-200/50 via-white to-volt-200/40 blur-2xl" />

                            <figure className="relative overflow-hidden rounded-2xl border border-ink-200/80 bg-white shadow-[0_24px_60px_-24px_rgba(17,26,39,0.35)] sm:rounded-3xl">
                                {/* Window chrome */}
                                <figcaption className="flex items-center justify-between gap-3 border-b border-ink-100 bg-ink-50 px-4 py-3 sm:px-5">
                                    <span className="flex items-center gap-1.5" aria-hidden="true">
                                        <span className="h-2.5 w-2.5 rounded-full bg-rose-300" />
                                        <span className="h-2.5 w-2.5 rounded-full bg-brand-400" />
                                        <span className="h-2.5 w-2.5 rounded-full bg-volt-400" />
                                    </span>
                                    <span className="inline-flex items-center gap-1.5 rounded-md bg-white px-2 py-1 text-[10px] font-bold uppercase tracking-wider text-ink-500 ring-1 ring-ink-200">
                                        <Activity size={11} className="text-volt-500" />
                                        Live response
                                    </span>
                                </figcaption>

                                {/* Request line */}
                                <div className="border-b border-ink-100 bg-white px-4 py-3 sm:px-5">
                                    <code className="flex items-center gap-2 overflow-x-auto whitespace-nowrap font-mono text-[11px] text-ink-700 sm:text-xs">
                                        <span className="shrink-0 rounded bg-volt-50 px-1.5 py-0.5 font-bold text-volt-700 ring-1 ring-volt-200">GET</span>
                                        <span>
                                            /open-data/public/location/
                                            <span className="text-brand-700">{'{your-reference-id}'}</span>
                                        </span>
                                    </code>
                                </div>

                                {/* Body */}
                                <div className="relative bg-ink-950">
                                    <pre className="max-h-[19rem] overflow-auto p-4 font-mono text-[11px] leading-relaxed text-ink-300 sm:p-5 sm:text-xs">
{highlightJson(SAMPLE_RESPONSE)}
                                    </pre>
                                    {/* Fade hinting that the payload continues below the fold */}
                                    <div aria-hidden="true" className="pointer-events-none absolute inset-x-0 bottom-0 h-12 bg-gradient-to-t from-ink-950 to-transparent" />
                                </div>

                                {/* Footer keeps its right side only - the overlapping chip
                                    below claims the left, so nothing collides. */}
                                <div className="flex items-center justify-end border-t border-ink-100 bg-white px-4 py-4 text-xs font-semibold sm:px-5">
                                    <span className="inline-flex items-center gap-1.5 rounded-full bg-volt-50 px-2.5 py-1 font-mono text-volt-700 ring-1 ring-volt-200">
                                        <ShieldCheck size={12} />
                                        200 OK
                                    </span>
                                </div>
                            </figure>

                            {/* Overlapping proof chip - hidden on small screens where it
                                would run past the panel edge. */}
                            <div className="absolute -bottom-6 -left-3 hidden items-center gap-3 rounded-2xl border border-ink-200 bg-white px-4 py-3 shadow-lg sm:flex lg:-left-6">
                                <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-brand-50 text-brand-700 ring-1 ring-brand-200">
                                    <RefreshCw size={16} />
                                </span>
                                <span className="leading-tight">
                                    <span className="block text-xs font-bold text-ink-900">Timestamps roll up automatically</span>
                                    <span className="block text-[11px] text-ink-500">Change a connector and the site updates too</span>
                                </span>
                            </div>
                        </div>
                    </div>

                </div>

                {/* Who consumes the feed */}
                <div className="mt-12 border-t border-ink-100 pt-8 sm:mt-16">
                    <p className="text-center text-[11px] font-bold uppercase tracking-[0.16em] text-ink-400">
                        Built for the systems that read charging data
                    </p>
                    <ul className="mt-5 flex flex-wrap items-center justify-center gap-x-8 gap-y-3 sm:gap-x-12">
                        {CONSUMERS.map((consumer) => (
                            <li key={consumer} className="text-sm font-semibold text-ink-400 sm:text-base">
                                {consumer}
                            </li>
                        ))}
                    </ul>
                </div>
            </div>
        </section>
    );
}
