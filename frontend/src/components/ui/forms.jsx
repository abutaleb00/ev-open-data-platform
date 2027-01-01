'use client';

import { createContext, useContext, useId, useMemo, useState } from 'react';
import { Check, ChevronDown, Lock, Pencil, Search, X } from 'lucide-react';
import { humanise } from './primitives';

/* ==========================================================================
   Field wrapper
   ========================================================================== */

/**
 * On a form where only some controls are yours to change, a padlock on the
 * locked ones still leaves the reader counting what's left. Wrapping the form
 * in <FieldAffordances> marks the unlocked ones too, so "what can I actually
 * edit here?" is answered by scanning rather than by elimination.
 *
 * It is a context rather than a prop because otherwise every one of the ~40
 * controls on the enrich page would have to opt in by hand, and the one that
 * got missed would be the one that mattered.
 */
const FieldAffordanceContext = createContext(false);

export function FieldAffordances({ enabled = true, children }) {
    return (
        <FieldAffordanceContext.Provider value={enabled}>
            {children}
        </FieldAffordanceContext.Provider>
    );
}

/**
 * `locked` is for a control the current role can see but not change. It renders
 * visibly inert with a padlock and an explanation, rather than being silently
 * dropped on save - which is what the backend does with a host's payload for a
 * Super-Admin-only field.
 */
export function Field({ label, hint, error, required, locked, lockReason, htmlFor, className = '', children }) {
    const markEditable = useContext(FieldAffordanceContext);

    return (
        <div className={['field', className].filter(Boolean).join(' ')}>
            {label && (
                <label className="field-label" htmlFor={htmlFor}>
                    {label}
                    {required && <span className="text-rose-500">*</span>}
                    <FieldFlag locked={locked} lockReason={lockReason} markEditable={markEditable} />
                </label>
            )}
            {children}
            {error ? <p className="field-error">{error}</p> : hint ? <p className="field-hint">{hint}</p> : null}
        </div>
    );
}

/** The padlock / pencil chip beside a field label. Shared so the two controls
 *  that render their own label can't drift from the wrapper. */
function FieldFlag({ locked, lockReason, markEditable }) {
    if (locked) {
        return (
            <span className="badge badge-neutral" title={lockReason || 'Read-only for your role'}>
                <Lock size={10} strokeWidth={2.5} />
                Read-only
            </span>
        );
    }
    if (markEditable) {
        return (
            <span className="badge badge-success" title="You can change this">
                <Pencil size={10} strokeWidth={2.5} />
                Editable
            </span>
        );
    }
    return null;
}

/* ==========================================================================
   Text / number / textarea
   ========================================================================== */

export function TextField({
    label, hint, error, required, locked, lockReason,
    value, onChange, className = '', inputClassName = '', ...props
}) {
    const id = useId();
    return (
        <Field label={label} hint={hint} error={error} required={required} locked={locked} lockReason={lockReason} htmlFor={id} className={className}>
            <input
                id={id}
                className={['input', locked ? 'input-locked' : '', inputClassName].filter(Boolean).join(' ')}
                value={value ?? ''}
                onChange={locked ? undefined : (e) => onChange?.(e.target.value, e)}
                readOnly={locked}
                aria-invalid={Boolean(error) || undefined}
                {...props}
            />
        </Field>
    );
}

export function TextareaField({
    label, hint, error, required, locked, lockReason,
    value, onChange, rows = 3, className = '', ...props
}) {
    const id = useId();
    return (
        <Field label={label} hint={hint} error={error} required={required} locked={locked} lockReason={lockReason} htmlFor={id} className={className}>
            <textarea
                id={id}
                rows={rows}
                className={['textarea', locked ? 'input-locked' : ''].filter(Boolean).join(' ')}
                value={value ?? ''}
                onChange={locked ? undefined : (e) => onChange?.(e.target.value, e)}
                readOnly={locked}
                {...props}
            />
        </Field>
    );
}

/* ==========================================================================
   Select
   ========================================================================== */

/**
 * `options` accepts plain strings (rendered via humanise) or { value, label }.
 * A blank option is offered unless the field is required, because "not set" is
 * a real and often correct answer for an optional OCPI field - inventing a
 * value to fill the box is what produced parking_type: UNKNOWN.
 */
export function SelectField({
    label, hint, error, required, locked, lockReason,
    value, onChange, options = [], placeholder = 'Not set', className = '', ...props
}) {
    const id = useId();
    const normalised = useMemo(() => normaliseOptions(options), [options]);

    return (
        <Field label={label} hint={hint} error={error} required={required} locked={locked} lockReason={lockReason} htmlFor={id} className={className}>
            <select
                id={id}
                className={['select', locked ? 'input-locked' : ''].filter(Boolean).join(' ')}
                value={value ?? ''}
                onChange={locked ? undefined : (e) => onChange?.(e.target.value || null, e)}
                disabled={locked}
                {...props}
            >
                {!required && <option value="">{placeholder}</option>}
                {normalised.map((opt) => (
                    <option key={opt.value} value={opt.value}>{opt.label}</option>
                ))}
            </select>
        </Field>
    );
}

function normaliseOptions(options) {
    return (options || []).map((opt) =>
        typeof opt === 'string' || typeof opt === 'number'
            ? { value: String(opt), label: humanise(opt) }
            : { value: String(opt.value), label: opt.label ?? humanise(opt.value) }
    );
}

/* ==========================================================================
   Toggle
   ========================================================================== */

export function ToggleField({ label, hint, checked, onChange, locked, lockReason, className = '' }) {
    const id = useId();
    const isOn = Boolean(checked);
    const markEditable = useContext(FieldAffordanceContext);

    return (
        <div className={['flex items-start justify-between gap-4', className].filter(Boolean).join(' ')}>
            <div className="min-w-0">
                <label htmlFor={id} className="field-label cursor-pointer">
                    {label}
                    <FieldFlag locked={locked} lockReason={lockReason} markEditable={markEditable} />
                </label>
                {hint && <p className="field-hint mt-0.5">{hint}</p>}
            </div>
            {/* Track 44x24, knob 20px inset 2px on every side. The knob is
                anchored with left-0.5 so it measures from the track's edge, not
                from the button's static centre — that missing anchor is what
                made it sit wrong at both ends. Travel is therefore exactly
                44 − 20 − 2 − 2 = 20px, i.e. translate-x-5. No border, so the
                box model stays 44x24 and the arithmetic holds. */}
            <button
                id={id}
                type="button"
                role="switch"
                aria-checked={isOn}
                disabled={locked}
                onClick={() => !locked && onChange?.(!isOn)}
                className={[
                    'relative mt-0.5 block h-6 w-11 shrink-0 rounded-full transition-colors duration-200',
                    'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-500',
                    isOn ? 'bg-volt-500' : 'bg-ink-300',
                    locked ? 'cursor-not-allowed opacity-60' : 'cursor-pointer hover:brightness-95'
                ].join(' ')}
            >
                <span className="sr-only">{isOn ? 'On' : 'Off'}</span>
                <span
                    aria-hidden="true"
                    className={[
                        'pointer-events-none absolute left-0.5 top-0.5 h-5 w-5 rounded-full bg-white shadow-sm transition-transform duration-200 ease-out',
                        isOn ? 'translate-x-5' : 'translate-x-0'
                    ].join(' ')}
                />
            </button>
        </div>
    );
}

/* ==========================================================================
   Chip picker (multi-select over a controlled vocabulary)
   ========================================================================== */

/**
 * The replacement for free-text enum lists. A value that isn't in the
 * vocabulary can't be produced here at all, which is how "rrrr" got into
 * facilities and "PointCapability" into capabilities.
 *
 * Values already stored that are NOT in the vocabulary are surfaced separately
 * as removable "invalid" chips rather than silently disappearing, so a host can
 * see what is about to be dropped from their feed.
 */
export function ChipPicker({
    label, hint, error, locked, lockReason,
    value = [], onChange, options = [], labelFor = humanise,
    emptyText = 'None selected', searchable = true, className = ''
}) {
    const [query, setQuery] = useState('');
    const selected = Array.isArray(value) ? value : [];
    const vocabulary = useMemo(() => options.map(String), [options]);
    const vocabularySet = useMemo(() => new Set(vocabulary), [vocabulary]);

    const invalid = selected.filter((v) => !vocabularySet.has(String(v)));

    const visible = useMemo(() => {
        if (!query.trim()) return vocabulary;
        const q = query.trim().toLowerCase();
        return vocabulary.filter((v) => v.toLowerCase().includes(q) || labelFor(v).toLowerCase().includes(q));
    }, [vocabulary, query, labelFor]);

    const toggle = (item) => {
        if (locked) return;
        const next = selected.includes(item)
            ? selected.filter((v) => v !== item)
            : [...selected, item];
        onChange?.(next);
    };

    return (
        <Field label={label} hint={hint} error={error} locked={locked} lockReason={lockReason} className={className}>
            {invalid.length > 0 && (
                <div className="mb-1 flex flex-wrap items-center gap-1.5 rounded-lg border border-rose-200 bg-rose-50 px-2.5 py-2">
                    <span className="text-xs font-medium text-rose-700">Not valid OCPI values — these will be left out of your feed:</span>
                    {invalid.map((item) => (
                        <button
                            key={item}
                            type="button"
                            disabled={locked}
                            onClick={() => onChange?.(selected.filter((v) => v !== item))}
                            className="badge badge-danger cursor-pointer hover:bg-rose-200"
                        >
                            {String(item)}
                            <X size={11} strokeWidth={2.5} />
                        </button>
                    ))}
                </div>
            )}

            {searchable && vocabulary.length > 10 && (
                <div className="relative mb-1">
                    <Search size={14} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-ink-400" />
                    <input
                        type="text"
                        value={query}
                        onChange={(e) => setQuery(e.target.value)}
                        placeholder={`Search ${vocabulary.length} options`}
                        className="input pl-9"
                        disabled={locked}
                    />
                </div>
            )}

            <div className="flex flex-wrap gap-1.5 rounded-xl border border-ink-200 bg-ink-50/60 p-2.5">
                {visible.length === 0 && <p className="px-1 py-1 text-xs text-ink-500">No matches.</p>}
                {visible.map((item) => {
                    const isOn = selected.includes(item);
                    return (
                        <button
                            key={item}
                            type="button"
                            disabled={locked}
                            onClick={() => toggle(item)}
                            title={item}
                            className={[
                                'inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs font-medium transition-colors',
                                isOn
                                    ? 'border-brand-500 bg-brand-500 text-ink-950'
                                    : 'border-ink-200 bg-white text-ink-600 hover:border-ink-300 hover:text-ink-900',
                                locked ? 'cursor-not-allowed opacity-60' : 'cursor-pointer'
                            ].join(' ')}
                        >
                            {isOn && <Check size={11} strokeWidth={3} />}
                            {labelFor(item)}
                        </button>
                    );
                })}
            </div>

            <p className="field-hint">
                {selected.filter((v) => vocabularySet.has(String(v))).length > 0
                    ? `${selected.filter((v) => vocabularySet.has(String(v))).length} selected`
                    : emptyText}
            </p>
        </Field>
    );
}

/* ==========================================================================
   Search input
   ========================================================================== */

export function SearchInput({ value, onChange, placeholder = 'Search', className = '', onClear, ...props }) {
    return (
        <div className={['relative', className].filter(Boolean).join(' ')}>
            <Search size={15} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-ink-400" />
            <input
                type="search"
                value={value ?? ''}
                onChange={(e) => onChange?.(e.target.value)}
                placeholder={placeholder}
                className="input pl-9 pr-9"
                {...props}
            />
            {value && (
                <button
                    type="button"
                    onClick={() => (onClear ? onClear() : onChange?.(''))}
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 rounded p-0.5 text-ink-400 hover:text-ink-700"
                    aria-label="Clear search"
                >
                    <X size={14} />
                </button>
            )}
        </div>
    );
}

/* ==========================================================================
   Segmented control
   ========================================================================== */

export function Segmented({ value, onChange, options = [], className = '' }) {
    const normalised = normaliseOptions(options);
    return (
        <div className={['inline-flex rounded-lg border border-ink-200 bg-ink-100 p-0.5', className].filter(Boolean).join(' ')}>
            {normalised.map((opt) => (
                <button
                    key={opt.value}
                    type="button"
                    onClick={() => onChange?.(opt.value)}
                    className={[
                        'cursor-pointer rounded-md px-3 py-1.5 text-xs font-medium transition-colors',
                        String(value) === opt.value ? 'bg-white text-ink-900 shadow-sm' : 'text-ink-500 hover:text-ink-800'
                    ].join(' ')}
                >
                    {opt.label}
                </button>
            ))}
        </div>
    );
}

export { ChevronDown };
