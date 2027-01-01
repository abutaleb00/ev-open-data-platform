'use client';

import { useMemo } from 'react';
import { Clock, Plus, Trash2 } from 'lucide-react';
import { Button } from './primitives';
import { ToggleField } from './forms';
import { WEEKDAYS } from '@/lib/ocpi';

/**
 * Editor for OCPI `opening_times`.
 *
 * The defect this exists to prevent: `twentyfourseven: false` with an empty
 * `regular_hours`, which tells a consumer the site is open at no time at all.
 * Here the only two reachable states are "open 24/7" and "has at least one
 * real period", and `null` (no opening times recorded) is an explicit third
 * choice rather than something you fall into by accident.
 *
 * value: null | { twentyfourseven: boolean, regular_hours?: [...] }
 */
export function OpeningHoursEditor({ value, onChange, locked = false }) {
    const mode = useMemo(() => {
        if (!value) return 'unset';
        return value.twentyfourseven ? 'always' : 'scheduled';
    }, [value]);

    const hours = Array.isArray(value?.regular_hours) ? value.regular_hours : [];

    const setMode = (next) => {
        if (locked) return;
        if (next === 'unset') return onChange(null);
        if (next === 'always') return onChange({ twentyfourseven: true });
        onChange({
            twentyfourseven: false,
            regular_hours: hours.length > 0
                ? hours
                // Sensible starting point: Monday to Friday, 08:00-18:00.
                : [1, 2, 3, 4, 5].map((weekday) => ({
                    weekday,
                    period_begin: '08:00',
                    period_end: '18:00'
                }))
        });
    };

    const updateRow = (index, patch) => {
        const next = hours.map((row, i) => (i === index ? { ...row, ...patch } : row));
        onChange({ twentyfourseven: false, regular_hours: next });
    };

    const addRow = () => {
        onChange({
            twentyfourseven: false,
            regular_hours: [...hours, { weekday: 1, period_begin: '09:00', period_end: '17:00' }]
        });
    };

    const removeRow = (index) => {
        const next = hours.filter((_, i) => i !== index);
        onChange(next.length > 0 ? { twentyfourseven: false, regular_hours: next } : { twentyfourseven: true });
    };

    const incomplete = hours.filter((row) => !row.period_begin || !row.period_end).length;

    return (
        <div className="space-y-4">
            <div className="grid gap-2 sm:grid-cols-3">
                {[
                    { key: 'always', title: 'Open 24/7', caption: 'Accessible at any hour' },
                    { key: 'scheduled', title: 'Set hours', caption: 'Opens and closes each day' },
                    { key: 'unset', title: 'Not recorded', caption: 'Consumers assume 24/7' }
                ].map((option) => (
                    <button
                        key={option.key}
                        type="button"
                        disabled={locked}
                        onClick={() => setMode(option.key)}
                        className={[
                            'rounded-xl border px-3.5 py-3 text-left transition-colors',
                            mode === option.key
                                ? 'border-brand-500 bg-brand-50 ring-1 ring-brand-500'
                                : 'border-ink-200 bg-white hover:border-ink-300',
                            locked ? 'cursor-not-allowed opacity-60' : 'cursor-pointer'
                        ].join(' ')}
                    >
                        <span className="block text-sm font-medium text-ink-900">{option.title}</span>
                        <span className="mt-0.5 block text-xs text-ink-500">{option.caption}</span>
                    </button>
                ))}
            </div>

            {mode === 'scheduled' && (
                <div className="space-y-2 rounded-xl border border-ink-200 bg-ink-50/60 p-3">
                    {hours.map((row, index) => (
                        <div key={index} className="flex flex-wrap items-center gap-2">
                            <select
                                className="select w-full sm:w-44"
                                value={row.weekday}
                                disabled={locked}
                                onChange={(e) => updateRow(index, { weekday: Number(e.target.value) })}
                            >
                                {WEEKDAYS.map((day) => (
                                    <option key={day.value} value={day.value}>{day.label}</option>
                                ))}
                            </select>

                            <input
                                type="time"
                                className="input w-auto flex-1 min-w-[7rem]"
                                value={row.period_begin || ''}
                                disabled={locked}
                                onChange={(e) => updateRow(index, { period_begin: e.target.value })}
                                aria-label="Opens at"
                            />
                            <span className="text-xs text-ink-400">to</span>
                            <input
                                type="time"
                                className="input w-auto flex-1 min-w-[7rem]"
                                value={row.period_end || ''}
                                disabled={locked}
                                onChange={(e) => updateRow(index, { period_end: e.target.value })}
                                aria-label="Closes at"
                            />

                            {!locked && (
                                <button
                                    type="button"
                                    onClick={() => removeRow(index)}
                                    className="btn btn-ghost btn-sm btn-icon text-ink-400 hover:text-rose-600"
                                    aria-label="Remove this period"
                                >
                                    <Trash2 size={14} />
                                </button>
                            )}
                        </div>
                    ))}

                    {!locked && (
                        <Button type="button" variant="secondary" size="sm" icon={Plus} onClick={addRow}>
                            Add a period
                        </Button>
                    )}

                    {incomplete > 0 && (
                        <p className="field-error">
                            {incomplete} {incomplete === 1 ? 'period is' : 'periods are'} missing an opening or closing time and will be left out.
                        </p>
                    )}

                    <p className="field-hint flex items-center gap-1.5">
                        <Clock size={12} />
                        Add one row per opening period. A day that splits for lunch gets two rows.
                    </p>
                </div>
            )}

            {mode === 'unset' && (
                <p className="field-hint">
                    Nothing is published for opening hours. OCPI treats that as always open — if the site
                    actually closes, choose <span className="font-medium text-ink-700">Set hours</span> instead.
                </p>
            )}
        </div>
    );
}

export { ToggleField };
