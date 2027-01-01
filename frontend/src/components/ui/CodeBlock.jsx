'use client';

import { useEffect, useState } from 'react';
import { Check, Copy } from 'lucide-react';

import { highlight } from '@/lib/codeHighlight';

/**
 * A dark code panel with an optional caption bar and a copy button.
 *
 * `tabs` turns it into a multi-language sample: pass
 * [{ id, label, language, code }] and the component handles the switching.
 * Single samples pass `code` + `language` instead.
 */
export default function CodeBlock({
    code,
    language = 'json',
    caption,
    tabs,
    maxHeight = '26rem',
    className = '',
}) {
    const [activeTab, setActiveTab] = useState(tabs?.[0]?.id ?? null);
    const [copied, setCopied] = useState(false);

    const current = tabs ? (tabs.find((t) => t.id === activeTab) ?? tabs[0]) : null;
    const shownCode = current ? current.code : code;
    const shownLanguage = current ? (current.language ?? 'shell') : language;

    // Reset the "Copied" tick after a moment. Cleared on unmount so a fast
    // navigation doesn't leave a timer pointing at a dead component.
    useEffect(() => {
        if (!copied) return;
        const timer = setTimeout(() => setCopied(false), 1800);
        return () => clearTimeout(timer);
    }, [copied]);

    const copy = async () => {
        try {
            await navigator.clipboard.writeText(shownCode);
            setCopied(true);
        } catch {
            // Clipboard is blocked in some browsers over plain http. Silent -
            // the code is selectable, so there is nothing to recover from.
        }
    };

    return (
        <div className={`overflow-hidden rounded-xl border border-ink-800 bg-ink-950 ${className}`}>
            {(caption || tabs) && (
                <div className="flex items-center justify-between gap-3 border-b border-white/10 bg-white/[0.03] px-3 py-2">
                    {tabs ? (
                        <div className="flex min-w-0 gap-1 overflow-x-auto">
                            {tabs.map((tab) => (
                                <button
                                    key={tab.id}
                                    type="button"
                                    onClick={() => setActiveTab(tab.id)}
                                    className={[
                                        'shrink-0 cursor-pointer rounded-lg px-2.5 py-1 text-xs font-semibold transition-colors',
                                        tab.id === (current?.id)
                                            ? 'bg-white/10 text-white'
                                            : 'text-ink-400 hover:bg-white/5 hover:text-ink-200',
                                    ].join(' ')}
                                >
                                    {tab.label}
                                </button>
                            ))}
                        </div>
                    ) : (
                        <span className="truncate font-mono text-[11px] font-semibold uppercase tracking-wider text-ink-400">
                            {caption}
                        </span>
                    )}

                    <CopyButton copied={copied} onCopy={copy} />
                </div>
            )}

            <div className="relative">
                {!caption && !tabs && (
                    <div className="absolute right-2 top-2 z-10">
                        <CopyButton copied={copied} onCopy={copy} />
                    </div>
                )}

                <pre
                    className="overflow-auto p-4 font-mono text-[11px] leading-relaxed text-ink-300 sm:text-xs"
                    style={{ maxHeight }}
                >
{highlight(shownCode, shownLanguage)}
                </pre>
            </div>
        </div>
    );
}

function CopyButton({ copied, onCopy }) {
    return (
        <button
            type="button"
            onClick={onCopy}
            className="inline-flex shrink-0 cursor-pointer items-center gap-1.5 rounded-lg border border-white/10 bg-white/5 px-2 py-1 text-[11px] font-semibold text-ink-300 transition-colors hover:bg-white/10 hover:text-white"
            aria-label={copied ? 'Copied' : 'Copy to clipboard'}
        >
            {copied ? <Check size={12} className="text-volt-400" /> : <Copy size={12} />}
            {copied ? 'Copied' : 'Copy'}
        </button>
    );
}
