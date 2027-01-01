'use client';

import Link from 'next/link';
import { ArrowRight, BookOpen } from 'lucide-react';

export default function CTA() {
    return (
        <section className="relative overflow-hidden bg-white py-16 sm:py-20 lg:py-24">
            <div className="mx-auto w-full max-w-7xl px-4 sm:px-6 lg:px-8">
                <div className="relative overflow-hidden rounded-3xl bg-brand-500 px-6 py-14 text-center shadow-lg sm:px-12 sm:py-16 lg:px-16">
                    {/* Decorative texture */}
                    <div aria-hidden="true" className="pointer-events-none absolute inset-0 bg-[radial-gradient(circle_at_85%_15%,rgba(255,255,255,0.35),transparent_45%),radial-gradient(circle_at_5%_90%,rgba(115,203,68,0.28),transparent_45%)]" />
                    <div aria-hidden="true" className="pointer-events-none absolute inset-0 bg-[linear-gradient(rgba(17,26,39,0.04)_1px,transparent_1px),linear-gradient(90deg,rgba(17,26,39,0.04)_1px,transparent_1px)] bg-[size:32px_32px]" />

                    <div className="relative mx-auto max-w-2xl">
                        <h2 className="text-pretty text-3xl font-bold leading-tight tracking-tight text-ink-950 sm:text-4xl lg:text-[2.75rem]">
                            Ready to put your network on the open data grid?
                        </h2>
                        <p className="mx-auto mt-4 max-w-xl text-base leading-relaxed text-ink-800">
                            Create an operator account, add your first location, and watch it flow through
                            to a live, standards-compliant API — usually within minutes.
                        </p>

                        <div className="mt-8 flex flex-col justify-center gap-3 sm:flex-row">
                            <Link
                                prefetch={false}
                                href="/register"
                                className="inline-flex items-center justify-center gap-2 rounded-xl bg-ink-950 px-7 py-3.5 text-sm font-bold text-white shadow-sm transition-colors hover:bg-ink-800 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink-900"
                            >
                                Create your account
                                <ArrowRight size={16} />
                            </Link>
                            <Link
                                prefetch={false}
                                href="/open-data/docs"
                                className="inline-flex items-center justify-center gap-2 rounded-xl border border-ink-950/15 bg-white/80 px-7 py-3.5 text-sm font-bold text-ink-900 backdrop-blur-sm transition-colors hover:bg-white"
                            >
                                <BookOpen size={16} />
                                Read the docs first
                            </Link>
                        </div>

                        <p className="mt-6 text-xs font-semibold text-ink-800/80">
                            Free to register · No card required · Your data stays isolated from every other operator
                        </p>
                    </div>
                </div>
            </div>
        </section>
    );
}
