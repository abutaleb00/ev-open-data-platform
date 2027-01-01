'use client';

import Link from 'next/link';
import { Database, Terminal, ShieldCheck, ArrowUpRight } from 'lucide-react';

const AUDIENCES = [
    {
        icon: Database,
        eyebrow: 'Operators',
        title: 'For charge point operators',
        body: 'Add locations, EVSEs and connectors in minutes, set your tariffs, and watch status update live. Once approved, your network appears on the public feed — no separate publishing step.',
        bullets: ['Guided location and EVSE forms', 'Tariffs with full price components', 'Photos and site directions'],
        href: '/register',
        cta: 'Set up your network',
        accent: 'brand',
    },
    {
        icon: Terminal,
        eyebrow: 'Developers',
        title: 'For developers and partners',
        body: 'Pull a conformant OCPI 2.2.1 JSON feed straight into your map, app or routing engine. Generate a scoped API key from the dashboard and you are reading live data the same day.',
        bullets: ['Standard OCPI objects and enums', 'Scoped, revocable API keys', 'Paginated, cacheable responses'],
        href: '/open-data/docs',
        cta: 'Explore the API',
        accent: 'volt',
    },
    {
        icon: ShieldCheck,
        eyebrow: 'Administrators',
        title: 'For platform administrators',
        body: 'Every operator is fully isolated from every other. Review listings before they go public, track every change in an audit log, and manage access from a single console.',
        bullets: ['Moderation queue for new sites', 'Immutable audit trail', 'Per-tenant access control'],
        href: '/login',
        cta: 'See the admin tools',
        accent: 'ink',
    },
];

const ACCENTS = {
    brand: {
        icon: 'bg-brand-50 text-brand-700 ring-brand-200',
        eyebrow: 'text-brand-700',
        hover: 'hover:border-brand-300',
        dot: 'bg-brand-500',
        link: 'group-hover:text-brand-700',
    },
    volt: {
        icon: 'bg-volt-50 text-volt-700 ring-volt-200',
        eyebrow: 'text-volt-700',
        hover: 'hover:border-volt-300',
        dot: 'bg-volt-500',
        link: 'group-hover:text-volt-700',
    },
    ink: {
        icon: 'bg-ink-100 text-ink-700 ring-ink-200',
        eyebrow: 'text-ink-600',
        hover: 'hover:border-ink-400',
        dot: 'bg-ink-500',
        link: 'group-hover:text-ink-900',
    },
};

export default function Features() {
    return (
        <section id="features" className="relative bg-white py-16 sm:py-20 lg:py-24">
            <div className="mx-auto w-full max-w-7xl px-4 sm:px-6 lg:px-8">
                <div className="mx-auto max-w-2xl text-center">
                    <span className="inline-flex items-center gap-2 rounded-full border border-ink-200 bg-ink-50 px-3 py-1.5 text-xs font-semibold text-ink-600">
                        Built for every role
                    </span>
                    <h2 className="mt-4 text-3xl font-bold tracking-tight text-ink-950 sm:text-4xl">
                        One platform, three ways to use it
                    </h2>
                    <p className="mt-3 text-base leading-relaxed text-ink-600">
                        Whether you run the hardware, build on top of the data, or oversee the whole
                        network — everything lives in one place.
                    </p>
                </div>

                <div className="mt-12 grid grid-cols-1 gap-5 md:grid-cols-2 lg:grid-cols-3 lg:gap-6">
                    {AUDIENCES.map((item) => {
                        const a = ACCENTS[item.accent];
                        return (
                            <Link
                                prefetch={false}
                                key={item.title}
                                href={item.href}
                                className={`group flex flex-col rounded-2xl border border-ink-200 bg-white p-6 shadow-sm transition-all hover:-translate-y-0.5 hover:shadow-lg sm:p-7 ${a.hover}`}
                            >
                                <span className={`flex h-12 w-12 items-center justify-center rounded-2xl ring-1 transition-transform group-hover:scale-105 ${a.icon}`}>
                                    <item.icon size={22} strokeWidth={2.1} />
                                </span>

                                <span className={`mt-5 text-[11px] font-bold uppercase tracking-[0.12em] ${a.eyebrow}`}>
                                    {item.eyebrow}
                                </span>
                                <h3 className="mt-2 text-xl font-bold tracking-tight text-ink-950">{item.title}</h3>
                                <p className="mt-3 text-[15px] leading-relaxed text-ink-600">{item.body}</p>

                                <ul className="mt-5 space-y-2 pb-2">
                                    {item.bullets.map((bullet) => (
                                        <li key={bullet} className="flex items-center gap-2.5 text-sm text-ink-700">
                                            <span className={`h-1.5 w-1.5 shrink-0 rounded-full ${a.dot}`} />
                                            {bullet}
                                        </li>
                                    ))}
                                </ul>

                                {/* mt-auto pins the CTA row to the card floor, so all three
                                    cards line up however long their copy runs. */}
                                <span className={`mt-auto flex items-center justify-between border-t border-ink-100 pt-5 text-sm font-bold text-ink-900 transition-colors ${a.link}`}>
                                    {item.cta}
                                    <ArrowUpRight size={16} strokeWidth={2.5} className="transition-transform group-hover:translate-x-0.5 group-hover:-translate-y-0.5" />
                                </span>
                            </Link>
                        );
                    })}
                </div>
            </div>
        </section>
    );
}
