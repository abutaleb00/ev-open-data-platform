'use client';

import { useState } from 'react';
import { Play, Loader2, AlertTriangle } from 'lucide-react';

import { CodeBlock } from '@/components/ui';

const API_BASE_URL = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:5000/api/v1';

// Only the headers a browser is actually allowed to read back. The backend
// lists these in its CORS `exposedHeaders`; anything else reads as null and
// would show an empty row for no reason.
const READABLE_HEADERS = ['X-Total-Count', 'X-Limit', 'Link', 'Retry-After'];

/**
 * A real request against the live public feed, run from the reader's browser.
 * Documentation you can execute beats documentation you have to believe.
 */
export default function TryIt({ resource = 'location' }) {
    const [reference, setReference] = useState('');
    const [limit, setLimit] = useState('2');
    const [state, setState] = useState('idle'); // idle | loading | done | error
    const [result, setResult] = useState(null);

    const path = `/open-data/public/${resource}/${reference.trim() || '{your-reference-id}'}?limit=${limit}`;

    const run = async (event) => {
        event.preventDefault();
        if (!reference.trim()) return;

        setState('loading');
        setResult(null);

        const started = performance.now();

        try {
            const response = await fetch(`${API_BASE_URL}${path}`);
            const elapsed = Math.round(performance.now() - started);
            const body = await response.json().catch(() => null);

            const headers = READABLE_HEADERS
                .map((name) => [name, response.headers.get(name)])
                .filter(([, value]) => value !== null);

            setResult({
                status: response.status,
                ok: response.ok,
                elapsed,
                headers,
                body: JSON.stringify(body, null, 2),
            });
            setState('done');
        } catch (err) {
            setResult({ message: err.message });
            setState('error');
        }
    };

    return (
        <div className="overflow-hidden rounded-2xl border border-ink-200 bg-white">
            <div className="border-b border-ink-200 bg-ink-50 px-4 py-3 sm:px-5">
                <h3 className="text-sm font-bold text-ink-900">Run it now</h3>
                <p className="mt-0.5 text-xs text-ink-500">
                    Sends the request from your browser to the live feed. Nothing is stored.
                </p>
            </div>

            <form onSubmit={run} className="space-y-4 p-4 sm:p-5">
                <div className="grid gap-3 sm:grid-cols-[1fr_7rem_auto] sm:items-end">
                    <label className="block">
                        <span className="mb-1.5 block text-xs font-semibold text-ink-700">Operator reference ID</span>
                        <input
                            value={reference}
                            onChange={(e) => setReference(e.target.value)}
                            className="input h-11 font-mono text-sm"
                            placeholder="ECOCHARGE01"
                            spellCheck={false}
                            autoComplete="off"
                        />
                    </label>

                    <label className="block">
                        <span className="mb-1.5 block text-xs font-semibold text-ink-700">Limit</span>
                        <input
                            type="number"
                            min={1}
                            max={100}
                            value={limit}
                            onChange={(e) => setLimit(e.target.value)}
                            className="input h-11 font-mono text-sm"
                            placeholder="2"
                        />
                    </label>

                    <button
                        type="submit"
                        disabled={!reference.trim() || state === 'loading'}
                        className="btn btn-primary h-11 w-full justify-center sm:w-auto"
                    >
                        {state === 'loading' ? <Loader2 size={15} className="animate-spin" /> : <Play size={15} />}
                        {state === 'loading' ? 'Sending' : 'Send request'}
                    </button>
                </div>

                <code className="block overflow-x-auto whitespace-nowrap rounded-lg bg-ink-950 px-3 py-2 font-mono text-[11px] text-ink-300">
                    <span className="font-bold text-volt-400">GET</span> {API_BASE_URL}
                    <span className="text-brand-300">{path}</span>
                </code>
            </form>

            {state === 'error' && (
                <div className="flex items-start gap-2.5 border-t border-ink-200 bg-rose-50 px-4 py-3 sm:px-5">
                    <AlertTriangle size={15} className="mt-0.5 shrink-0 text-rose-600" />
                    <p className="text-xs leading-relaxed text-rose-700">
                        The request never completed: {result?.message}. This is usually CORS — the feed only
                        accepts browser requests from origins on its allow-list. It works from curl regardless.
                    </p>
                </div>
            )}

            {state === 'done' && result && (
                <div className="space-y-3 border-t border-ink-200 p-4 sm:p-5">
                    <div className="flex flex-wrap items-center gap-2">
                        <span
                            className={[
                                'inline-flex items-center rounded-full px-2.5 py-1 font-mono text-xs font-bold ring-1',
                                result.ok
                                    ? 'bg-volt-50 text-volt-700 ring-volt-200'
                                    : 'bg-rose-50 text-rose-700 ring-rose-200',
                            ].join(' ')}
                        >
                            {result.status}
                        </span>
                        <span className="text-xs font-semibold text-ink-500">{result.elapsed} ms</span>

                        {result.headers.map(([name, value]) => (
                            <span
                                key={name}
                                className="inline-flex max-w-full items-center gap-1.5 truncate rounded-full border border-ink-200 bg-ink-50 px-2.5 py-1 font-mono text-[11px] text-ink-600"
                            >
                                <span className="font-bold text-ink-800">{name}</span>
                                <span className="truncate">{value}</span>
                            </span>
                        ))}
                    </div>

                    <CodeBlock code={result.body} language="json" caption="Response" maxHeight="22rem" />
                </div>
            )}
        </div>
    );
}
