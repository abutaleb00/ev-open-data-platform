'use client';

import { UserPlus, MapPinned, ShieldCheck, Share2 } from 'lucide-react';

const STEPS = [
    {
        icon: UserPlus,
        title: 'Create your operator account',
        description: 'Register in minutes and get your own isolated workspace — your data never mixes with any other operator on the platform.',
    },
    {
        icon: MapPinned,
        title: 'Add your infrastructure',
        description: 'Map your locations, EVSEs and connectors, then define your tariff plans through a guided admin dashboard.',
    },
    {
        icon: ShieldCheck,
        title: 'Get reviewed and approved',
        description: 'New listings enter a moderation queue, so the public feed only ever shows verified, accurate infrastructure data.',
    },
    {
        icon: Share2,
        title: 'Go live on the open feed',
        description: 'The moment you are approved your network appears on the public OCPI feed — ready for maps, apps and roaming partners.',
    },
];

export default function HowItWorks() {
    return (
        <section id="how-it-works" className="relative border-y border-ink-100 bg-ink-50 py-16 sm:py-20 lg:py-24">
            <div className="mx-auto w-full max-w-7xl px-4 sm:px-6 lg:px-8">
                <div className="mx-auto max-w-2xl text-center">
                    <span className="inline-flex items-center gap-2 rounded-full border border-ink-200 bg-white px-3 py-1.5 text-xs font-semibold text-ink-600">
                        From signup to live data
                    </span>
                    <h2 className="mt-4 text-3xl font-bold tracking-tight text-ink-950 sm:text-4xl">
                        How it works
                    </h2>
                    <p className="mt-3 text-base leading-relaxed text-ink-600">
                        Four steps stand between you and a fully published, standards-compliant charging network.
                    </p>
                </div>

                <ol className="relative mt-12 grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-4 lg:gap-6">
                    {/* Connecting rail, desktop only - decorative. Offset is p-6 (1.5rem)
                        plus half the 3.5rem icon, so it lands on the icon centres. */}
                    <div
                        aria-hidden="true"
                        className="pointer-events-none absolute inset-x-[12.5%] top-[3.25rem] hidden h-px bg-gradient-to-r from-brand-300 via-ink-200 to-volt-400 lg:block"
                    >
                        <span
                            className="absolute top-1/2 h-2.5 w-2.5 -translate-y-1/2 rounded-full border-2 border-brand-500 bg-white shadow-[0_0_10px_3px_rgba(245,165,36,0.4)]"
                            style={{ animation: 'travel-right 4s ease-in-out infinite' }}
                        />
                    </div>

                    {STEPS.map((step, idx) => (
                        <li
                            key={step.title}
                            className="relative flex flex-col rounded-2xl border border-ink-200 bg-white p-6 text-center shadow-sm transition-all hover:-translate-y-0.5 hover:border-brand-300 hover:shadow-md"
                        >
                            <span className="relative z-10 mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-ink-950 text-brand-400 shadow-sm">
                                <step.icon size={24} strokeWidth={2.1} />
                                <span className="absolute -right-2 -top-2 flex h-6 w-6 items-center justify-center rounded-full border-2 border-white bg-brand-500 text-[11px] font-bold text-ink-950">
                                    {idx + 1}
                                </span>
                            </span>

                            <h3 className="mt-5 text-base font-bold tracking-tight text-ink-950">{step.title}</h3>
                            <p className="mt-2 text-sm leading-relaxed text-ink-600">{step.description}</p>
                        </li>
                    ))}
                </ol>
            </div>
        </section>
    );
}
