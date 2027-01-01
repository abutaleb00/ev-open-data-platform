'use client';

import { useEffect, useMemo, useState } from 'react';
import { Search, Loader2, AlertTriangle } from 'lucide-react';

const API_BASE_URL = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:5000/api/v1';

// Friendly names for the keys the endpoint returns. Anything not listed falls
// back to its own key with underscores turned into spaces, so a vocabulary
// added to the backend still renders without a frontend change.
const GROUP_LABELS = {
    evse_status: 'EVSE status',
    capabilities: 'EVSE capabilities',
    payment_capabilities: 'Payment capabilities (PCPR 2023)',
    parking_types: 'Parking types',
    facilities: 'Facilities',
    connector_standards: 'Connector standards',
    connector_formats: 'Connector formats',
    power_types: 'Power types',
    parking_restrictions: 'Parking restrictions',
    image_categories: 'Image categories',
    image_types: 'Image types',
    energy_source_categories: 'Energy source categories',
    environmental_impact_categories: 'Environmental impact categories',
};

const titleise = (key) => GROUP_LABELS[key] || key.replace(/_/g, ' ');

/**
 * The controlled vocabularies, loaded live from the same endpoint the portal's
 * enum pickers use. Printing them into this page by hand would guarantee they
 * drift from src/ocpi/enums.js the first time a value is added.
 */
export default function VocabularyBrowser() {
    const [groups, setGroups] = useState(null);
    const [version, setVersion] = useState(null);
    const [state, setState] = useState('loading');
    const [query, setQuery] = useState('');

    useEffect(() => {
        let cancelled = false;

        fetch(`${API_BASE_URL}/open-data/vocabularies`)
            .then((res) => (res.ok ? res.json() : Promise.reject(new Error(`HTTP ${res.status}`))))
            .then((body) => {
                if (cancelled) return;
                const data = body?.data ?? {};
                const { version: v, ...rest } = data;
                setVersion(v ?? null);
                setGroups(Object.entries(rest).filter(([, values]) => Array.isArray(values)));
                setState('done');
            })
            .catch(() => { if (!cancelled) setState('error'); });

        return () => { cancelled = true; };
    }, []);

    const filtered = useMemo(() => {
        if (!groups) return [];
        const needle = query.trim().toUpperCase();
        if (!needle) return groups;

        return groups
            .map(([key, values]) => [
                key,
                values.filter((v) => v.includes(needle) || titleise(key).toUpperCase().includes(needle)),
            ])
            .filter(([, values]) => values.length > 0);
    }, [groups, query]);

    const total = useMemo(
        () => (groups ?? []).reduce((sum, [, values]) => sum + values.length, 0),
        [groups]
    );

    if (state === 'loading') {
        return (
            <div className="flex items-center gap-2.5 rounded-2xl border border-ink-200 bg-white px-5 py-6 text-sm text-ink-500">
                <Loader2 size={16} className="animate-spin text-ink-400" />
                Loading the live vocabularies…
            </div>
        );
    }

    if (state === 'error') {
        return (
            <div className="flex items-start gap-2.5 rounded-2xl border border-ink-200 bg-white px-5 py-5">
                <AlertTriangle size={16} className="mt-0.5 shrink-0 text-brand-600" />
                <p className="text-sm leading-relaxed text-ink-600">
                    We couldn&rsquo;t reach the vocabularies endpoint from your browser. Call{' '}
                    <code className="kbd-mono">GET /open-data/vocabularies</code> directly — it needs no
                    authentication.
                </p>
            </div>
        );
    }

    return (
        <div className="space-y-4">
            <div className="flex flex-wrap items-center gap-3">
                <div className="relative min-w-0 flex-1">
                    <Search size={15} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-ink-400" />
                    <input
                        value={query}
                        onChange={(e) => setQuery(e.target.value)}
                        className="input h-11 pl-9"
                        placeholder="Filter values — e.g. IEC, AVAILABLE, CARD"
                        spellCheck={false}
                    />
                </div>
                <span className="shrink-0 rounded-full border border-ink-200 bg-white px-3 py-1.5 font-mono text-[11px] font-semibold text-ink-500">
                    {total} values · OCPI {version ?? '2.2.1'}
                </span>
            </div>

            {filtered.length === 0 ? (
                <p className="rounded-2xl border border-ink-200 bg-white px-5 py-6 text-sm text-ink-500">
                    Nothing matches “{query}”. These are the only legal values — anything else is rejected on
                    write and never appears in the feed.
                </p>
            ) : (
                <div className="grid gap-4 sm:grid-cols-2">
                    {filtered.map(([key, values]) => (
                        <div key={key} className="rounded-2xl border border-ink-200 bg-white p-4">
                            <h3 className="text-sm font-bold capitalize text-ink-900">{titleise(key)}</h3>
                            <code className="mt-0.5 block font-mono text-[11px] text-ink-400">{key}</code>
                            <div className="mt-3 flex flex-wrap gap-1.5">
                                {values.map((value) => (
                                    <span
                                        key={value}
                                        className="rounded-md border border-ink-200 bg-ink-50 px-2 py-1 font-mono text-[11px] text-ink-700"
                                    >
                                        {value}
                                    </span>
                                ))}
                            </div>
                        </div>
                    ))}
                </div>
            )}
        </div>
    );
}
