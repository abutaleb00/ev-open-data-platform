'use client';

import { CheckCircle2, BarChart3, Users, Shield, Cpu, RefreshCw } from 'lucide-react';

const GUARANTEES = [
    {
        icon: CheckCircle2,
        title: 'Complete OCPI data model',
        body: 'Country code, party ID, location, EVSE and connector — all properly linked and typed, never flattened into one blob.',
    },
    {
        icon: CheckCircle2,
        title: 'Controlled vocabularies only',
        body: 'Statuses, capabilities, connector standards and parking types are validated against the published OCPI enums before anything is served.',
    },
    {
        icon: CheckCircle2,
        title: 'Transparent pricing',
        body: 'Tariffs publish full price components and payment methods, as the Public Charge Point Regulations 2023 require.',
    },
];

const CAPABILITIES = [
    {
        icon: BarChart3,
        title: 'Transparent tariffs',
        body: 'Full price component breakdowns published in the standard OCPI tariff format roaming partners already expect.',
        tone: 'brand',
    },
    {
        icon: Users,
        title: 'True multi-tenancy',
        body: 'Every operator’s data sits behind its own access keys — no risk of one network reading another’s records.',
        tone: 'volt',
    },
    {
        icon: Cpu,
        title: 'Built to scale',
        body: 'A query layer designed for growth — from your first location to a national charging network.',
        tone: 'brand',
    },
    {
        icon: RefreshCw,
        title: 'Instant updates',
        body: 'Change a location or tariff in your dashboard and the public feed reflects it immediately. No rebuild, no delay.',
        tone: 'volt',
    },
];

const TONES = {
    brand: { icon: 'bg-brand-500/10 text-brand-300 ring-brand-500/25', hover: 'hover:border-brand-500/40', title: 'group-hover:text-brand-300' },
    volt: { icon: 'bg-volt-400/10 text-volt-300 ring-volt-400/25', hover: 'hover:border-volt-400/40', title: 'group-hover:text-volt-300' },
};

export default function Compliance() {
    return (
        <section id="compliance" className="relative overflow-hidden bg-ink-950 py-16 text-white sm:py-20 lg:py-24">
            {/* Decorative brand glow + blueprint mesh */}
            <div aria-hidden="true" className="pointer-events-none absolute inset-0 bg-[radial-gradient(circle_at_80%_0%,rgba(245,165,36,0.16),transparent_55%),radial-gradient(circle_at_10%_100%,rgba(115,203,68,0.12),transparent_50%)]" />
            <div aria-hidden="true" className="pointer-events-none absolute inset-0 bg-[linear-gradient(rgba(255,255,255,0.02)_1px,transparent_1px),linear-gradient(90deg,rgba(255,255,255,0.02)_1px,transparent_1px)] bg-[size:44px_44px]" />

            <div className="relative mx-auto w-full max-w-7xl px-4 sm:px-6 lg:px-8">
                <div className="grid grid-cols-1 items-start gap-12 lg:grid-cols-12 lg:items-center lg:gap-12 xl:gap-16">

                    {/* Narrative */}
                    <div className="lg:col-span-5">
                        <span className="inline-flex items-center gap-2 rounded-full border border-white/10 bg-white/5 px-3 py-1.5 text-xs font-semibold text-brand-300 backdrop-blur-sm">
                            <Shield size={13} className="text-volt-400" />
                            Industry standard, built in
                        </span>

                        <h2 className="mt-5 text-pretty text-3xl font-bold leading-[1.15] tracking-tight text-white sm:text-4xl xl:text-[2.75rem]">
                            Speaks the same language as the industry
                        </h2>

                        <p className="mt-4 max-w-xl text-base leading-relaxed text-ink-300">
                            Built natively on the Open Charge Point Interface. Publish once and appear
                            consistently across maps, EV routing apps and roaming networks — with no
                            bespoke integration per partner.
                        </p>

                        <div className="mt-8 space-y-3">
                            {GUARANTEES.map((item) => (
                                <div
                                    key={item.title}
                                    className="flex items-start gap-3.5 rounded-2xl border border-white/10 bg-white/[0.04] p-4 transition-colors hover:border-white/20 hover:bg-white/[0.07]"
                                >
                                    <span className="mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-volt-400/10 text-volt-300 ring-1 ring-volt-400/25">
                                        <item.icon size={15} />
                                    </span>
                                    <div>
                                        <p className="text-sm font-bold text-white">{item.title}</p>
                                        <p className="mt-1 text-xs leading-relaxed text-ink-400">{item.body}</p>
                                    </div>
                                </div>
                            ))}
                        </div>

                        <div className="mt-8 flex flex-wrap gap-2">
                            {['OCPI 2.2.1', 'eMI3 EVSE IDs', 'PCPR 2023', 'ISO 3166-1 alpha-3'].map((tag) => (
                                <span
                                    key={tag}
                                    className="rounded-lg border border-white/10 bg-white/5 px-2.5 py-1.5 font-mono text-[11px] font-semibold text-ink-300"
                                >
                                    {tag}
                                </span>
                            ))}
                        </div>
                    </div>

                    {/* Capability grid */}
                    <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 sm:gap-5 lg:col-span-7">
                        {CAPABILITIES.map((item) => {
                            const t = TONES[item.tone];
                            return (
                                <div
                                    key={item.title}
                                    className={`group flex flex-col rounded-2xl border border-white/10 bg-white/[0.04] p-6 backdrop-blur-sm transition-all hover:-translate-y-0.5 sm:p-7 ${t.hover}`}
                                >
                                    <span className={`flex h-11 w-11 items-center justify-center rounded-xl ring-1 transition-transform group-hover:scale-105 ${t.icon}`}>
                                        <item.icon size={20} />
                                    </span>
                                    <h3 className={`mt-5 text-base font-bold tracking-tight text-white transition-colors ${t.title}`}>
                                        {item.title}
                                    </h3>
                                    <p className="mt-2 text-sm leading-relaxed text-ink-400">{item.body}</p>
                                </div>
                            );
                        })}
                    </div>

                </div>
            </div>
        </section>
    );
}
