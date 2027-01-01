'use client';

import Link from 'next/link';
import { ChevronLeft, Zap } from 'lucide-react';

/**
 * The split-screen frame shared by /login and /register, so the two pages read
 * as one family rather than two separately-styled screens.
 *
 * Left: the form column - scrolls independently, stays centred, and is the
 * only thing that exists below the `lg` breakpoint.
 * Right: the brand panel - decorative plus a few honest proof points. Hidden
 * on small screens rather than stacked, because stacking it pushes the form
 * (the only reason anyone opens this page) below the fold.
 */
export default function AuthShell({
    badge,
    title,
    subtitle,
    highlights = [],
    stats = [],
    panelFooter = null,
    formWidth = 'max-w-md',
    children,
}) {
    return (
        <div className="flex min-h-dvh w-full bg-white">

            {/* Form column - deliberately the larger half. The brand panel is
                supporting material; the form is what people came for. */}
            <div className="relative flex w-full flex-col overflow-hidden bg-white lg:w-[56%] xl:w-[58%]">
                {/* The form sits straight on this background - no card - because a
                    panel inside a panel inside a split screen is three nested
                    boxes. Structure comes from the motif and the type instead. */}
                <div aria-hidden="true" className="pointer-events-none absolute inset-0 bg-[linear-gradient(140deg,rgba(245,165,36,0.14),rgba(255,255,255,0)_38%),linear-gradient(320deg,rgba(115,203,68,0.12),rgba(255,255,255,0)_40%)]" />
                <div aria-hidden="true" className="pointer-events-none absolute inset-0 [mask-image:radial-gradient(ellipse_75%_65%_at_50%_45%,#000,transparent)] bg-[linear-gradient(rgba(17,26,39,0.045)_1px,transparent_1px),linear-gradient(90deg,rgba(17,26,39,0.045)_1px,transparent_1px)] bg-[size:48px_48px]" />

                {/* Oversized brand bolt, anchored off-edge behind the form. Gives the
                    column a centre of gravity without drawing another container. */}
                <Zap
                    aria-hidden="true"
                    className="pointer-events-none absolute -right-24 top-1/2 h-[34rem] w-[34rem] -translate-y-1/2 text-brand-500/[0.07] lg:-right-32"
                    fill="currentColor"
                    strokeWidth={0.5}
                />
                <div aria-hidden="true" className="pointer-events-none absolute -left-40 top-1/2 h-[30rem] w-[30rem] -translate-y-1/2 rounded-full border border-brand-200/50" />
                <div aria-hidden="true" className="pointer-events-none absolute -left-52 top-1/2 h-[40rem] w-[40rem] -translate-y-1/2 rounded-full border border-volt-200/40" />

                <header className="relative z-10 flex shrink-0 items-center justify-between gap-4 px-5 py-6 sm:px-10">
                    <Link prefetch={false} href="/" className="group flex items-center gap-2.5">
                        <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-brand-500 text-ink-950 shadow-sm shadow-brand-500/30 transition-transform group-hover:scale-105">
                            <Zap size={18} fill="currentColor" />
                        </span>
                        <span className="flex flex-col leading-none">
                            <span className="text-base font-bold tracking-tight text-ink-900">EV Data Hub</span>
                            <span className="mt-0.5 text-[10px] font-semibold uppercase tracking-[0.14em] text-ink-400">
                                Open charging data
                            </span>
                        </span>
                    </Link>

                    <Link
                        prefetch={false}
                        href="/"
                        className="group inline-flex items-center gap-1.5 rounded-xl border border-ink-200 bg-white/70 px-3 py-2 text-sm font-semibold text-ink-600 backdrop-blur-sm transition-colors hover:border-ink-300 hover:text-ink-900"
                    >
                        <ChevronLeft size={15} strokeWidth={2.5} className="transition-transform group-hover:-translate-x-0.5" />
                        <span className="hidden sm:inline">Back to home</span>
                        <span className="sm:hidden">Home</span>
                    </Link>
                </header>

                <div className="relative z-10 flex flex-1 items-center justify-center px-4 py-8 sm:px-10 sm:py-10">
                    <div className={`w-full ${formWidth}`}>
                        {/* One surface, and one only. The nesting complaint was about
                            boxes INSIDE this card - those are gone, so the card can
                            do its job of holding the form together. */}
                        <div className="overflow-hidden rounded-2xl border border-ink-200 bg-white shadow-[0_20px_50px_-24px_rgba(17,26,39,0.3)] sm:rounded-3xl">
                            <div aria-hidden="true" className="h-1.5 bg-gradient-to-r from-brand-500 via-brand-400 to-volt-400" />
                            <div className="p-6 sm:p-8 lg:p-9">{children}</div>
                        </div>
                    </div>
                </div>

                <footer className="relative z-10 flex shrink-0 flex-wrap items-center justify-between gap-2 border-t border-ink-200/70 px-5 py-4 sm:px-10">
                    <p className="text-xs text-ink-400">
                        © {new Date().getFullYear()} EV Data Hub
                    </p>
                    <p className="inline-flex items-center gap-1.5 rounded-full border border-ink-200 bg-white/70 px-2.5 py-1 font-mono text-[11px] font-semibold text-ink-500 backdrop-blur-sm">
                        OCPI 2.2.1
                    </p>
                </footer>
            </div>

            {/* Brand panel */}
            <div className="relative hidden flex-col overflow-hidden bg-ink-950 px-10 py-12 text-white lg:flex lg:w-[44%] xl:w-[42%] xl:px-12">
                <div aria-hidden="true" className="pointer-events-none absolute inset-0 bg-[linear-gradient(rgba(255,255,255,0.025)_1px,transparent_1px),linear-gradient(90deg,rgba(255,255,255,0.025)_1px,transparent_1px)] bg-[size:44px_44px]" />
                <div aria-hidden="true" className="pointer-events-none absolute inset-0 bg-[radial-gradient(ellipse_70%_50%_at_90%_0%,rgba(245,165,36,0.18),transparent),radial-gradient(ellipse_60%_50%_at_0%_100%,rgba(115,203,68,0.14),transparent)]" />

                <Link prefetch={false} href="/" className="relative z-10 flex w-max items-center gap-2.5">
                    <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-brand-500 text-ink-950">
                        <Zap size={19} fill="currentColor" />
                    </span>
                    <span className="flex flex-col leading-none">
                        <span className="text-base font-bold tracking-tight">EV Data Hub</span>
                        <span className="mt-0.5 text-[10px] font-semibold uppercase tracking-[0.14em] text-ink-500">
                            Open charging data
                        </span>
                    </span>
                </Link>

                <div className="relative z-10 my-auto max-w-xl py-10">
                    {badge && (
                        <span className="inline-flex items-center gap-2 rounded-full border border-brand-500/25 bg-brand-500/10 px-3 py-1.5 text-xs font-semibold text-brand-300">
                            {badge}
                        </span>
                    )}

                    <h2 className="mt-5 text-pretty text-[2rem] font-bold leading-[1.12] tracking-tight xl:text-4xl">
                        {title}
                    </h2>

                    {subtitle && (
                        <p className="mt-4 text-sm leading-relaxed text-ink-300">{subtitle}</p>
                    )}

                    {highlights.length > 0 && (
                        <ul className="mt-8 space-y-3">
                            {highlights.map((item) => (
                                <li
                                    key={item.title}
                                    className="flex items-start gap-3.5 rounded-2xl border border-white/10 bg-white/[0.04] p-4 transition-colors hover:border-white/20 hover:bg-white/[0.07]"
                                >
                                    <span className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-volt-400/10 text-volt-300 ring-1 ring-volt-400/25">
                                        <item.icon size={15} />
                                    </span>
                                    <span>
                                        <span className="block text-sm font-bold text-white">{item.title}</span>
                                        <span className="mt-1 block text-xs leading-relaxed text-ink-400">{item.body}</span>
                                    </span>
                                </li>
                            ))}
                        </ul>
                    )}

                    {panelFooter}
                </div>

                {stats.length > 0 && (
                    <div className="relative z-10 grid grid-cols-3 gap-6 border-t border-white/10 pt-8">
                        {stats.map((stat) => (
                            <div key={stat.label}>
                                <p className={`text-xl font-bold tracking-tight ${stat.tone === 'volt' ? 'text-volt-400' : stat.tone === 'brand' ? 'text-brand-400' : 'text-white'}`}>
                                    {stat.value}
                                </p>
                                <p className="mt-1 text-xs text-ink-400">{stat.label}</p>
                            </div>
                        ))}
                    </div>
                )}
            </div>
        </div>
    );
}
