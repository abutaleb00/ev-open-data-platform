'use client';

import Link from 'next/link';
import { Zap, Mail, MapPin, Terminal, FileText, Globe } from 'lucide-react';

const COLUMNS = [
    {
        heading: 'Open data',
        icon: Terminal,
        iconClass: 'text-brand-400',
        links: [
            { label: 'Locations feed', href: '/open-data/docs' },
            { label: 'Tariffs feed', href: '/open-data/docs' },
            { label: 'Controlled vocabularies', href: '/open-data/docs' },
        ],
    },
    {
        heading: 'For operators',
        icon: FileText,
        iconClass: 'text-volt-400',
        links: [
            { label: 'Sign in', href: '/login' },
            { label: 'Create an account', href: '/register' },
            { label: 'How it works', href: '/#how-it-works' },
        ],
    },
];

export default function Footer() {
    return (
        <footer className="relative overflow-hidden border-t border-white/5 bg-ink-950 text-ink-400">
            <div aria-hidden="true" className="pointer-events-none absolute inset-0 bg-[radial-gradient(circle_at_90%_0%,rgba(245,165,36,0.07),transparent_50%)]" />

            <div className="relative mx-auto w-full max-w-7xl px-4 pb-10 pt-16 sm:px-6 lg:px-8 lg:pt-20">
                <div className="grid grid-cols-1 gap-10 border-b border-white/5 pb-12 lg:grid-cols-12 lg:gap-12">

                    {/* Brand */}
                    <div className="lg:col-span-5">
                        <Link prefetch={false} href="/" className="inline-flex items-center gap-2.5">
                            <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-brand-500 text-ink-950">
                                <Zap size={19} fill="currentColor" />
                            </span>
                            <span className="text-base font-bold tracking-tight text-white">EV Data Hub</span>
                        </Link>

                        <p className="mt-4 max-w-sm text-sm leading-relaxed text-ink-400">
                            A multi-tenant platform for EV charge point operators to manage their
                            infrastructure and publish an open, OCPI 2.2.1 compliant data feed for maps,
                            apps and roaming partners.
                        </p>

                        <div className="mt-5 inline-flex items-center gap-2 rounded-xl border border-white/10 bg-white/5 px-3 py-2">
                            <span className="relative flex h-2 w-2">
                                <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-volt-400 opacity-75" />
                                <span className="relative inline-flex h-2 w-2 rounded-full bg-volt-400" />
                            </span>
                            <span className="text-xs font-semibold text-ink-300">Public feed updates in real time</span>
                        </div>
                    </div>

                    {/* Link columns */}
                    <div className="grid grid-cols-2 gap-8 sm:grid-cols-3 lg:col-span-7">
                        {COLUMNS.map((column) => (
                            <div key={column.heading}>
                                <h3 className="flex items-center gap-1.5 text-sm font-bold text-white">
                                    <column.icon size={14} className={column.iconClass} />
                                    {column.heading}
                                </h3>
                                <ul className="mt-4 space-y-3">
                                    {column.links.map((link) => (
                                        <li key={link.label}>
                                            <Link
                                                prefetch={false}
                                                href={link.href}
                                                className="group inline-flex items-center gap-2 text-sm text-ink-400 transition-colors hover:text-white"
                                            >
                                                <span className="h-1 w-1 rounded-full bg-white/20 transition-colors group-hover:bg-brand-400" />
                                                {link.label}
                                            </Link>
                                        </li>
                                    ))}
                                </ul>
                            </div>
                        ))}

                        <div className="col-span-2 sm:col-span-1">
                            <h3 className="flex items-center gap-1.5 text-sm font-bold text-white">
                                <Globe size={14} className="text-ink-400" />
                                Contact
                            </h3>
                            <div className="mt-4 space-y-3 text-sm text-ink-400">
                                <p className="flex items-start gap-2">
                                    <MapPin size={14} className="mt-0.5 shrink-0 text-ink-600" />
                                    London, United Kingdom
                                </p>
                                <p className="flex items-center gap-2">
                                    <Mail size={14} className="shrink-0 text-ink-600" />
                                    <a href="mailto:ops@evopen.co.uk" className="transition-colors hover:text-white">
                                        ops@evopen.co.uk
                                    </a>
                                </p>
                            </div>
                        </div>
                    </div>
                </div>

                {/* Legal bar */}
                <div className="flex flex-col items-center justify-between gap-4 pt-8 text-sm text-ink-500 md:flex-row">
                    <p className="text-center md:text-left">
                        © {new Date().getFullYear()} EV Data Hub. All rights reserved.
                    </p>
                    <div className="flex flex-wrap items-center justify-center gap-x-5 gap-y-2">
                        <span className="cursor-pointer transition-colors hover:text-ink-300">Privacy</span>
                        <span className="cursor-pointer transition-colors hover:text-ink-300">OCPI terms</span>
                        <span className="rounded-lg border border-white/10 bg-white/5 px-2.5 py-1 font-mono text-[11px] font-semibold text-ink-400">
                            OCPI 2.2.1
                        </span>
                    </div>
                </div>
            </div>
        </footer>
    );
}
