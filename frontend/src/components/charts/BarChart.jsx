'use client';

import { useMemo, useState } from 'react';
import { CHROME } from '@/lib/chartPalette';

/**
 * Single-series column chart.
 *
 * Deliberate choices, per the data-viz method:
 *   - one measure at a time, one axis. Two measures of different scale get two
 *     charts or a toggle - never a second y-scale on the same plot.
 *   - thin marks with 4px rounded tops anchored to the baseline, and a 2px gap
 *     between adjacent bars so they read as separate values.
 *   - recessive grid and axis; values live in ink tokens, never in the series
 *     colour, so identity is carried by the mark alone.
 *   - a hover tooltip by default, because an HTML chart is interactive. Only
 *     the highest and lowest bars are labelled directly - a number on every bar
 *     is noise.
 *
 * data: [{ label, value, secondary? }]
 */
export function BarChart({
    data = [],
    color = '#1d4ed8',
    formatValue = (v) => String(v),
    formatSecondary = null,
    height = 224,
    emptyMessage = 'No data for this period yet.'
}) {
    const [hovered, setHovered] = useState(null);

    const { max, ticks, extremes } = useMemo(() => {
        if (data.length === 0) return { max: 0, ticks: [], extremes: new Set() };

        const values = data.map((d) => Number(d.value) || 0);
        const rawMax = Math.max(...values);
        // Round the ceiling up to something a person would read off an axis.
        const magnitude = rawMax > 0 ? Math.pow(10, Math.floor(Math.log10(rawMax))) : 1;
        const niceMax = Math.max(magnitude, Math.ceil(rawMax / magnitude) * magnitude);

        const highest = values.indexOf(Math.max(...values));
        const lowest = values.indexOf(Math.min(...values));

        return {
            max: niceMax,
            ticks: [0, 0.5, 1].map((fraction) => niceMax * fraction),
            extremes: new Set(rawMax > 0 ? [highest, lowest] : [])
        };
    }, [data]);

    if (data.length === 0) {
        return (
            <div
                className="flex items-center justify-center text-sm text-ink-400"
                style={{ height }}
            >
                {emptyMessage}
            </div>
        );
    }

    return (
        <figure className="m-0">
            <div className="relative" style={{ height }}>
                {/* Recessive gridlines, drawn behind the marks. */}
                <div className="absolute inset-0 flex flex-col justify-between" aria-hidden="true">
                    {[...ticks].reverse().map((tick, index) => (
                        <div key={index} className="flex items-center gap-2">
                            <span className="w-12 shrink-0 text-right text-[0.6875rem] tabular-nums" style={{ color: CHROME.label }}>
                                {formatValue(tick)}
                            </span>
                            <span className="h-px flex-1" style={{ background: CHROME.grid }} />
                        </div>
                    ))}
                </div>

                {/* Marks. 2px gap between adjacent bars via the inner inset. */}
                <div className="absolute inset-0 flex items-end pl-14">
                    {data.map((point, index) => {
                        const value = Number(point.value) || 0;
                        const pct = max > 0 ? (value / max) * 100 : 0;
                        const isHovered = hovered === index;

                        return (
                            <div
                                key={`${point.label}-${index}`}
                                className="relative flex h-full flex-1 cursor-default flex-col justify-end px-[1px]"
                                onMouseEnter={() => setHovered(index)}
                                onMouseLeave={() => setHovered(null)}
                                onFocus={() => setHovered(index)}
                                onBlur={() => setHovered(null)}
                                tabIndex={0}
                            >
                                {/* Direct label on the highest and lowest bars only. */}
                                {extremes.has(index) && !isHovered && (
                                    <span
                                        className="mb-1 block text-center text-[0.6875rem] font-medium tabular-nums"
                                        style={{ color: CHROME.label }}
                                    >
                                        {formatValue(value)}
                                    </span>
                                )}

                                <div
                                    className="w-full transition-[height,opacity] duration-300"
                                    style={{
                                        height: `${Math.max(pct, value > 0 ? 2 : 0.5)}%`,
                                        background: color,
                                        borderRadius: '4px 4px 0 0',
                                        opacity: hovered === null || isHovered ? 1 : 0.45
                                    }}
                                />

                                {isHovered && (
                                    <div className="pointer-events-none absolute bottom-full left-1/2 z-20 mb-2 -translate-x-1/2 whitespace-nowrap rounded-lg border border-ink-800 bg-ink-950 px-2.5 py-1.5 text-center shadow-lg">
                                        <span className="block text-xs font-medium tabular-nums text-white">
                                            {formatValue(value)}
                                        </span>
                                        {formatSecondary && point.secondary !== undefined && (
                                            <span className="mt-0.5 block text-[0.625rem] text-ink-400">
                                                {formatSecondary(point.secondary)}
                                            </span>
                                        )}
                                        <span className="mt-0.5 block text-[0.625rem] text-ink-400">{point.label}</span>
                                    </div>
                                )}
                            </div>
                        );
                    })}
                </div>

                <div className="absolute inset-x-0 bottom-0 ml-14 h-px" style={{ background: CHROME.axis }} />
            </div>

            <div className="mt-2 flex pl-14">
                {data.map((point, index) => (
                    <span
                        key={`${point.label}-label-${index}`}
                        className="flex-1 truncate px-[1px] text-center text-[0.6875rem]"
                        style={{ color: CHROME.label }}
                    >
                        {point.label}
                    </span>
                ))}
            </div>
        </figure>
    );
}

/**
 * The accessible fallback for any chart: the same numbers as a table. Rendered
 * behind a disclosure so it doesn't compete with the plot, but always present.
 */
export function ChartDataTable({ data = [], valueHeader = 'Value', labelHeader = 'Period', formatValue = (v) => String(v) }) {
    if (data.length === 0) return null;

    return (
        <details className="mt-3">
            <summary className="cursor-pointer text-xs text-ink-500 hover:text-ink-800">
                View as a table
            </summary>
            <div className="table-wrap mt-2 border border-ink-200">
                <table className="table">
                    <thead>
                        <tr>
                            <th>{labelHeader}</th>
                            <th className="text-right">{valueHeader}</th>
                        </tr>
                    </thead>
                    <tbody>
                        {data.map((point, index) => (
                            <tr key={`${point.label}-row-${index}`}>
                                <td>{point.label}</td>
                                <td className="text-right tabular-nums">{formatValue(point.value)}</td>
                            </tr>
                        ))}
                    </tbody>
                </table>
            </div>
        </details>
    );
}
