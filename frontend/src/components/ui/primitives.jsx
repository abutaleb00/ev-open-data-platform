'use client';

import { forwardRef } from 'react';
import BrandLoader from '@/components/BrandLoader';

/* ==========================================================================
   Buttons
   ========================================================================== */

const BUTTON_VARIANTS = {
    primary: 'btn-primary',
    secondary: 'btn-secondary',
    dark: 'btn-dark',
    ghost: 'btn-ghost',
    danger: 'btn-danger',
    dangerGhost: 'btn-danger-ghost'
};

const BUTTON_SIZES = { sm: 'btn-sm', md: '', lg: 'btn-lg' };

/**
 * `loading` shows the brand mark in place of the leading icon and disables the
 * button, so a caller never has to hand-roll the in-flight state (which was
 * done differently on almost every screen before).
 */
export const Button = forwardRef(function Button(
    {
        variant = 'secondary',
        size = 'md',
        icon: Icon,
        iconRight: IconRight,
        loading = false,
        disabled = false,
        className = '',
        children,
        ...props
    },
    ref
) {
    const iconOnly = !children;

    return (
        <button
            ref={ref}
            disabled={disabled || loading}
            className={[
                'btn',
                BUTTON_VARIANTS[variant] || BUTTON_VARIANTS.secondary,
                BUTTON_SIZES[size] ?? '',
                iconOnly ? 'btn-icon' : '',
                className
            ].filter(Boolean).join(' ')}
            {...props}
        >
            {loading ? (
                <BrandLoader size="xs" tone={variant === 'primary' ? 'light' : 'brand'} />
            ) : (
                Icon && <Icon size={size === 'sm' ? 14 : 16} strokeWidth={2} />
            )}
            {children}
            {!loading && IconRight && <IconRight size={size === 'sm' ? 14 : 16} strokeWidth={2} />}
        </button>
    );
});

/* ==========================================================================
   Badges
   ========================================================================== */

const BADGE_TONES = {
    neutral: 'badge-neutral',
    brand: 'badge-brand',
    success: 'badge-success',
    warning: 'badge-warning',
    danger: 'badge-danger',
    info: 'badge-info'
};

export function Badge({ tone = 'neutral', dot = false, icon: Icon, className = '', children }) {
    return (
        <span className={['badge', BADGE_TONES[tone] || BADGE_TONES.neutral, className].filter(Boolean).join(' ')}>
            {dot && <span className="badge-dot" />}
            {Icon && <Icon size={12} strokeWidth={2.5} />}
            {children}
        </span>
    );
}

/**
 * Maps the statuses this platform actually stores onto badge tones, so a
 * status pill reads the same on every screen. Unknown values fall back to
 * neutral rather than throwing.
 */
const STATUS_TONES = {
    AVAILABLE: 'success',
    CHARGING: 'info',
    RESERVED: 'info',
    PLANNED: 'info',
    BLOCKED: 'warning',
    INOPERATIVE: 'warning',
    OUTOFORDER: 'danger',
    REMOVED: 'neutral',
    UNKNOWN: 'neutral',
    ACTIVE: 'success',
    PENDING: 'warning',
    SUSPENDED: 'danger',
    APPROVED: 'success',
    REJECTED: 'danger'
};

export function StatusBadge({ status, className = '' }) {
    const value = String(status || 'UNKNOWN').toUpperCase();
    return (
        <Badge tone={STATUS_TONES[value] || 'neutral'} dot className={className}>
            {humanise(value)}
        </Badge>
    );
}

/** SCREAMING_SNAKE_CASE -> "Screaming snake case". */
export function humanise(value) {
    if (!value) return '';
    const text = String(value).replace(/[_\-]+/g, ' ').trim().toLowerCase();
    return text.charAt(0).toUpperCase() + text.slice(1);
}

/* ==========================================================================
   Cards
   ========================================================================== */

export function Card({ className = '', children, ...props }) {
    return (
        <div className={['card', className].filter(Boolean).join(' ')} {...props}>
            {children}
        </div>
    );
}

export function CardHeader({ title, subtitle, icon: Icon, actions, className = '' }) {
    return (
        <div className={['card-header', className].filter(Boolean).join(' ')}>
            <div className="flex items-start gap-3 min-w-0">
                {Icon && (
                    <span className="mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-gradient-to-br from-brand-400 to-brand-600 text-ink-950 shadow-[0_1px_4px_rgb(245_165_36_/_0.4)]">
                        <Icon size={16} strokeWidth={2.2} />
                    </span>
                )}
                <div className="min-w-0">
                    <h2 className="card-title">{title}</h2>
                    {subtitle && <p className="card-subtitle">{subtitle}</p>}
                </div>
            </div>
            {actions && <div className="flex shrink-0 items-center gap-2">{actions}</div>}
        </div>
    );
}

export function CardBody({ className = '', children }) {
    return <div className={['card-pad', className].filter(Boolean).join(' ')}>{children}</div>;
}

/** Header + body in one, for the common "titled panel" case. */
export function Panel({ title, subtitle, icon, actions, bodyClassName = '', className = '', children }) {
    return (
        <Card className={className}>
            {(title || actions) && <CardHeader title={title} subtitle={subtitle} icon={icon} actions={actions} />}
            <CardBody className={bodyClassName}>{children}</CardBody>
        </Card>
    );
}

/* ==========================================================================
   Loading / empty states
   ========================================================================== */

export function Spinner({ size = 'sm', label, className = '' }) {
    return <BrandLoader size={size} label={label} className={className} />;
}

export function LoadingBlock({ label = 'Loading', sublabel, className = '' }) {
    return (
        <div className={['flex flex-col items-center justify-center gap-3 py-14', className].filter(Boolean).join(' ')}>
            <BrandLoader size="md" />
            <p className="text-sm font-medium text-ink-600">{label}</p>
            {sublabel && <p className="text-xs text-ink-400 max-w-sm text-center">{sublabel}</p>}
        </div>
    );
}

export function SkeletonRows({ rows = 5, className = '' }) {
    return (
        <div className={['space-y-2.5', className].filter(Boolean).join(' ')}>
            {Array.from({ length: rows }).map((_, i) => (
                <div key={i} className="skeleton h-11 w-full" />
            ))}
        </div>
    );
}

export function EmptyState({ icon: Icon, title, description, action, className = '' }) {
    return (
        <div className={['flex flex-col items-center justify-center gap-3 px-6 py-14 text-center', className].filter(Boolean).join(' ')}>
            {Icon && (
                <span className="flex h-12 w-12 items-center justify-center rounded-xl bg-ink-100 text-ink-400">
                    <Icon size={22} strokeWidth={1.75} />
                </span>
            )}
            <div className="space-y-1">
                <p className="text-sm font-semibold text-ink-800">{title}</p>
                {description && <p className="mx-auto max-w-sm text-sm text-ink-500">{description}</p>}
            </div>
            {action && <div className="pt-1">{action}</div>}
        </div>
    );
}

/* ==========================================================================
   Inline feedback
   ========================================================================== */

const CALLOUT_TONES = {
    info: 'border-blue-200 bg-blue-50 text-blue-900',
    success: 'border-volt-200 bg-volt-50 text-volt-800',
    warning: 'border-orange-200 bg-orange-50 text-orange-900',
    danger: 'border-rose-200 bg-rose-50 text-rose-900',
    neutral: 'border-ink-200 bg-ink-50 text-ink-700'
};

export function Callout({ tone = 'info', icon: Icon, title, children, action, className = '' }) {
    return (
        <div
            className={[
                'flex items-start gap-3 rounded-xl border px-4 py-3 text-sm',
                CALLOUT_TONES[tone] || CALLOUT_TONES.info,
                className
            ].filter(Boolean).join(' ')}
        >
            {Icon && <Icon size={16} strokeWidth={2} className="mt-0.5 shrink-0 opacity-80" />}
            {/* break-words on both: callouts routinely carry identifiers with no
                spaces (EVSE IDs, URLs, keys), and min-w-0 alone lets the box
                shrink without letting the token inside it wrap. */}
            <div className="min-w-0 flex-1 space-y-0.5">
                {title && <p className="break-words font-semibold">{title}</p>}
                {children && <div className="break-words leading-relaxed opacity-90">{children}</div>}
            </div>
            {action && <div className="shrink-0">{action}</div>}
        </div>
    );
}
