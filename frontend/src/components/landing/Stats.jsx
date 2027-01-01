'use client';

import { useEffect, useState } from 'react';
import { MapPin, Plug, Receipt, Building2, Radio } from 'lucide-react';

const API_BASE_URL = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:5000/api/v1';

// Aggregate counters for data that is already public through the host-scoped
// OCPI feeds. The old component called /open-data/feed and /open-data/tariffs,
// which no longer exist - there is deliberately no unscoped bulk feed.
const STATS_URL = `${API_BASE_URL}/open-data/public/stats`;

const TILES = [
    { key: 'locations', icon: MapPin, label: 'Published locations', hint: 'Approved and opted in to the public feed' },
    { key: 'connectors', icon: Plug, label: 'Live connectors', hint: 'Individual sockets with real-time status' },
    { key: 'tariffs', icon: Receipt, label: 'Tariff plans', hint: 'Full OCPI price component breakdowns' },
    { key: 'operators', icon: Building2, label: 'Active operators', hint: 'Each one fully isolated from the rest' },
];

export default function Stats() {
    const [counts, setCounts] = useState(null);
    const [state, setState] = useState('loading'); // loading | online | offline

    useEffect(() => {
        let cancelled = false;

        fetch(STATS_URL)
            .then((res) => (res.ok ? res.json() : Promise.reject(new Error(`HTTP ${res.status}`))))
            .then((body) => {
                if (cancelled) return;
                setCounts(body?.data ?? null);
                setState('online');
            })
            .catch(() => {
                if (!cancelled) setState('offline');
            });

        return () => { cancelled = true; };
    }, []);

    const value = (key) => {
        if (state !== 'online' || !counts) return state === 'offline' ? '—' : null;
        return Number(counts[key] ?? 0).toLocaleString();
    };

    return (
        <section id="stats" className="relative border-b border-ink-100 bg-ink-50 py-16 sm:py-20 lg:py-24">
            <div aria-hidden="true" className="pointer-events-none absolute inset-0 bg-[radial-gradient(circle_at_50%_0%,rgba(245,165,36,0.08),transparent_60%)]" />

            <div className="relative mx-auto w-full max-w-7xl px-4 sm:px-6 lg:px-8">
                <div className="mx-auto max-w-2xl text-center">
                    <span
                        className={[
                            'inline-flex items-center gap-2 rounded-full border px-3 py-1.5 text-xs font-semibold',
                            state === 'offline'
                                ? 'border-rose-200 bg-rose-50 text-rose-700'
                                : 'border-volt-200 bg-volt-50 text-volt-700',
                        ].join(' ')}
                    >
                        <Radio size={13} />
                        {state === 'offline' ? 'Feed unreachable right now' : 'Read live from the public feed'}
                    </span>

                    <h2 className="mt-4 text-3xl font-bold tracking-tight text-ink-950 sm:text-4xl">
                        Real numbers, fetched as you read this
                    </h2>
                    <p className="mt-3 text-base leading-relaxed text-ink-600">
                        Every figure below comes from the same public API your integration would call — not
                        from marketing copy.
                    </p>
                </div>

                <dl className="mt-12 grid grid-cols-1 gap-4 sm:grid-cols-2 sm:gap-5 lg:grid-cols-4">
                    {TILES.map((tile) => {
                        const display = value(tile.key);
                        return (
                            <div
                                key={tile.key}
                                className="group rounded-2xl border border-ink-200 bg-white p-5 shadow-sm transition-all hover:-translate-y-0.5 hover:border-brand-300 hover:shadow-md sm:p-6"
                            >
                                <span className="flex h-11 w-11 items-center justify-center rounded-xl bg-brand-50 text-brand-700 ring-1 ring-brand-200 transition-transform group-hover:scale-105">
                                    <tile.icon size={20} />
                                </span>

                                <dd className="mt-5 text-3xl font-bold tabular-nums tracking-tight text-ink-950 sm:text-4xl">
                                    {display === null ? (
                                        <span className="inline-block h-9 w-20 animate-pulse rounded-lg bg-ink-100 align-middle" />
                                    ) : (
                                        display
                                    )}
                                </dd>
                                <dt className="mt-2 text-sm font-semibold text-ink-800">{tile.label}</dt>
                                <p className="mt-1 text-xs leading-relaxed text-ink-500">{tile.hint}</p>
                            </div>
                        );
                    })}
                </dl>

                {state === 'online' && counts?.locations === 0 && (
                    <p className="mt-8 text-center text-sm font-semibold text-ink-500">
                        No locations published yet — be the first operator on the grid.
                    </p>
                )}

                {state === 'offline' && (
                    <p className="mt-8 text-center text-sm font-semibold text-ink-500">
                        We couldn&rsquo;t reach the public feed from your browser just now. The platform itself is unaffected.
                    </p>
                )}
            </div>
        </section>
    );
}
