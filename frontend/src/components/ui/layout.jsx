'use client';

import Link from 'next/link';
import { ChevronRight } from 'lucide-react';

/* ==========================================================================
   Page header

   Every screen opens with one of these. It is what makes the portal feel like
   one product: the same title position, the same place for actions, the same
   breadcrumb behaviour, on all of them.
   ========================================================================== */

/**
 * Every screen opens with one of these, rendered as its own branded surface so
 * the page announces itself instead of the title floating on the page
 * background. The brand gradient strip along the top edge is the thing that
 * ties a screen back to the product without tinting the whole band.
 */
export function PageHeader({ title, description, icon: Icon, breadcrumbs = [], actions, meta, className = '' }) {
    return (
        <header
            className={[
                'relative mb-5 overflow-hidden rounded-[var(--radius-card)] border border-ink-200 bg-white shadow-[var(--shadow-card)]',
                className
            ].filter(Boolean).join(' ')}
        >
            <span
                aria-hidden="true"
                className="absolute inset-x-0 top-0 h-1 bg-gradient-to-r from-brand-500 via-brand-400 to-volt-400"
            />

            <div className="px-5 pb-4 pt-4 sm:px-6">
                {breadcrumbs.length > 0 && (
                    <nav aria-label="Breadcrumb" className="mb-2 flex flex-wrap items-center gap-1 text-xs text-ink-500">
                        {breadcrumbs.map((crumb, index) => (
                            <span key={`${crumb.label}-${index}`} className="flex items-center gap-1">
                                {index > 0 && <ChevronRight size={12} className="text-ink-300" />}
                                {crumb.href ? (
                                    <Link
                                        prefetch={false}
                                        href={crumb.href}
                                        className="font-medium transition-colors hover:text-brand-700"
                                    >
                                        {crumb.label}
                                    </Link>
                                ) : (
                                    <span className="text-ink-700">{crumb.label}</span>
                                )}
                            </span>
                        ))}
                    </nav>
                )}

                <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
                    <div className="flex min-w-0 items-center gap-3.5">
                        {Icon && (
                            <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br from-brand-400 to-brand-600 text-ink-950 shadow-[0_2px_8px_rgb(245_165_36_/_0.35)]">
                                <Icon size={19} strokeWidth={2.1} />
                            </span>
                        )}
                        <div className="min-w-0">
                            <h1 className="text-[1.375rem] font-semibold leading-tight tracking-tight text-ink-900 sm:text-2xl">
                                {title}
                            </h1>
                            {description && (
                                <p className="mt-1 max-w-3xl text-sm leading-snug text-ink-500">{description}</p>
                            )}
                            {meta && <div className="mt-2 flex flex-wrap items-center gap-2">{meta}</div>}
                        </div>
                    </div>

                    {actions && (
                        <div className="flex shrink-0 flex-wrap items-center gap-2 lg:justify-end">{actions}</div>
                    )}
                </div>
            </div>
        </header>
    );
}

/* ==========================================================================
   Stat tiles
   ========================================================================== */

const TREND_TONES = {
    up: 'text-volt-600',
    down: 'text-rose-600',
    flat: 'text-ink-500'
};

/**
 * Each tone gets a matching accent bar, icon tile and corner wash, so a tile
 * reads as good/bad at a glance before the number is even parsed. The wash is
 * kept very light — the figure is the thing, not the decoration.
 */
const TILE_TONES = {
    neutral: { bar: 'bg-ink-300', icon: 'bg-ink-100 text-ink-600', wash: 'bg-ink-200/40' },
    brand: { bar: 'bg-brand-500', icon: 'bg-gradient-to-br from-brand-400 to-brand-600 text-ink-950', wash: 'bg-brand-300/35' },
    success: { bar: 'bg-volt-500', icon: 'bg-volt-100 text-volt-700', wash: 'bg-volt-300/30' },
    warning: { bar: 'bg-orange-400', icon: 'bg-orange-100 text-orange-700', wash: 'bg-orange-300/30' },
    danger: { bar: 'bg-rose-500', icon: 'bg-rose-100 text-rose-700', wash: 'bg-rose-300/30' },
    info: { bar: 'bg-blue-500', icon: 'bg-blue-100 text-blue-700', wash: 'bg-blue-300/30' }
};

export function StatTile({ label, value, hint, icon: Icon, tone = 'neutral', trend, trendLabel, className = '' }) {
    const t = TILE_TONES[tone] || TILE_TONES.neutral;

    return (
        <div
            className={[
                'card relative overflow-hidden pl-5 pr-5 py-4 transition-shadow hover:shadow-[var(--shadow-raised)]',
                className
            ].filter(Boolean).join(' ')}
        >
            <span aria-hidden="true" className={`absolute inset-y-0 left-0 w-1 ${t.bar}`} />
            <span aria-hidden="true" className={`pointer-events-none absolute -right-8 -top-8 h-24 w-24 rounded-full blur-2xl ${t.wash}`} />

            <div className="relative flex items-start justify-between gap-3">
                <p className="text-sm font-medium text-ink-500">{label}</p>
                {Icon && (
                    <span className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-lg ${t.icon}`}>
                        <Icon size={16} strokeWidth={2.2} />
                    </span>
                )}
            </div>

            <p className="relative mt-2.5 text-[1.75rem] font-semibold leading-none tracking-tight tabular-nums text-ink-900">
                {value}
            </p>

            {(hint || trendLabel) && (
                <p className="relative mt-2 flex items-center gap-1.5 text-xs text-ink-500">
                    {trendLabel && <span className={TREND_TONES[trend] || TREND_TONES.flat}>{trendLabel}</span>}
                    {hint}
                </p>
            )}
        </div>
    );
}

export function StatGrid({ columns = 4, className = '', children }) {
    const cols = {
        2: 'sm:grid-cols-2',
        3: 'sm:grid-cols-2 lg:grid-cols-3',
        4: 'sm:grid-cols-2 lg:grid-cols-4',
        5: 'sm:grid-cols-2 lg:grid-cols-5'
    }[columns] || 'sm:grid-cols-2 lg:grid-cols-4';

    return <div className={['grid grid-cols-1 gap-4', cols, className].filter(Boolean).join(' ')}>{children}</div>;
}

/* ==========================================================================
   Toolbar - the filter/search strip above a table
   ========================================================================== */

export function Toolbar({ className = '', children }) {
    return (
        <div className={['flex flex-col gap-3 border-b border-ink-200 p-4 lg:flex-row lg:items-center lg:justify-between', className].filter(Boolean).join(' ')}>
            {children}
        </div>
    );
}

/* ==========================================================================
   Tabs
   ========================================================================== */

/**
 * A segmented control rather than a hairline underline: on a long form the
 * underline was easy to miss entirely, and which section you were on was the
 * one thing the page most needed to say. The active tab wears the same brand
 * fill as the active sidebar item, so "you are here" reads the same everywhere.
 */
export function Tabs({ value, onChange, items = [], className = '' }) {
    return (
        <div
            role="tablist"
            className={[
                // Wrap rather than scroll: a clipped final tab reads as "that's
                // all of them", and a horizontal scrollbar inside an already
                // scrolling page is easy to miss entirely.
                'flex flex-wrap gap-1 rounded-xl border border-ink-200 bg-ink-50 p-1',
                className
            ].filter(Boolean).join(' ')}
        >
            {items.map((item) => {
                const isActive = item.value === value;
                const Icon = item.icon;
                return (
                    <button
                        key={item.value}
                        type="button"
                        role="tab"
                        aria-selected={isActive}
                        onClick={() => onChange?.(item.value)}
                        className={[
                            'flex shrink-0 cursor-pointer items-center gap-2 whitespace-nowrap rounded-lg px-3.5 py-2 text-sm font-semibold transition-all',
                            isActive
                                ? 'bg-brand-500 text-ink-950 shadow-sm'
                                : 'text-ink-600 hover:bg-white hover:text-ink-900'
                        ].join(' ')}
                    >
                        {Icon && <Icon size={15} strokeWidth={2.2} />}
                        {item.label}
                        {item.count !== undefined && item.count !== null && (
                            <span
                                className={[
                                    'rounded-md px-1.5 py-0.5 text-[11px] font-bold tabular-nums',
                                    isActive ? 'bg-ink-950/15 text-ink-950' : 'bg-ink-200 text-ink-600'
                                ].join(' ')}
                            >
                                {item.count}
                            </span>
                        )}
                    </button>
                );
            })}
        </div>
    );
}

/* ==========================================================================
   Page content grid helpers
   ========================================================================== */

/** Two-column work area: main content plus a sticky side rail. */
export function SplitLayout({ children, aside, asideWidth = 'lg:w-[22rem]', className = '' }) {
    return (
        <div className={['flex flex-col gap-5 lg:flex-row lg:items-start', className].filter(Boolean).join(' ')}>
            <div className="min-w-0 flex-1 space-y-5">{children}</div>
            {aside && (
                <aside className={`w-full shrink-0 space-y-4 lg:sticky lg:top-4 ${asideWidth}`}>{aside}</aside>
            )}
        </div>
    );
}
