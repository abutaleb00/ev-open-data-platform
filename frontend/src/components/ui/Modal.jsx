'use client';

import { useEffect, useRef } from 'react';
import { createPortal } from 'react-dom';
import { AlertTriangle, X } from 'lucide-react';
import { Button } from './primitives';

const SIZES = {
    sm: 'max-w-md',
    md: 'max-w-xl',
    lg: 'max-w-3xl',
    xl: 'max-w-5xl',
    full: 'max-w-[min(72rem,95vw)]'
};

/**
 * Portalled so a modal is never clipped by an ancestor's overflow - the old
 * inline dialogs were, which is why some of them scrolled oddly inside tables.
 * Escape closes, the backdrop closes, and body scroll is locked while open.
 */
export function Modal({
    open,
    onClose,
    title,
    description,
    icon: Icon,
    size = 'md',
    footer,
    closeOnBackdrop = true,
    children
}) {
    const panelRef = useRef(null);

    // Callers pass onClose as an inline arrow, so its identity changes on every
    // parent render. Holding it in a ref keeps the effect below dependent on
    // `open` alone. With onClose in the dependency array the effect re-ran on
    // each keystroke and panelRef.focus() pulled the caret out of whatever
    // field was being typed into - one character, then focus lost, in every
    // modal on the platform.
    const onCloseRef = useRef(onClose);
    useEffect(() => { onCloseRef.current = onClose; });

    useEffect(() => {
        if (!open) return undefined;

        const onKeyDown = (event) => {
            if (event.key === 'Escape') onCloseRef.current?.();
        };

        const previousOverflow = document.body.style.overflow;
        document.body.style.overflow = 'hidden';
        document.addEventListener('keydown', onKeyDown);

        // Move focus into the dialog so keyboard users aren't left behind it.
        // Only as it opens - never again while it is open.
        panelRef.current?.focus();

        return () => {
            document.body.style.overflow = previousOverflow;
            document.removeEventListener('keydown', onKeyDown);
        };
    }, [open]);

    if (!open || typeof document === 'undefined') return null;

    return createPortal(
        <div className="fixed inset-0 z-[100] flex items-end justify-center p-0 sm:items-center sm:p-6">
            <div
                className="absolute inset-0 bg-ink-950/50 backdrop-blur-[2px]"
                onClick={closeOnBackdrop ? onClose : undefined}
            />

            <div
                ref={panelRef}
                tabIndex={-1}
                role="dialog"
                aria-modal="true"
                aria-label={typeof title === 'string' ? title : undefined}
                className={`animate-pop-in relative flex max-h-[92vh] w-full flex-col overflow-hidden rounded-t-2xl bg-white shadow-[var(--shadow-pop)] outline-none sm:rounded-2xl ${SIZES[size] || SIZES.md}`}
            >
                {(title || description) && (
                    <div className="flex items-start justify-between gap-4 border-b border-ink-200 px-5 py-4">
                        <div className="flex min-w-0 items-start gap-3">
                            {Icon && (
                                <span className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-brand-50 text-brand-700">
                                    <Icon size={16} strokeWidth={2} />
                                </span>
                            )}
                            <div className="min-w-0">
                                <h2 className="text-[0.9375rem] font-semibold text-ink-900">{title}</h2>
                                {description && <p className="mt-0.5 text-sm text-ink-500">{description}</p>}
                            </div>
                        </div>
                        <button
                            type="button"
                            onClick={onClose}
                            className="-mr-1 -mt-1 cursor-pointer rounded-lg p-1.5 text-ink-400 transition-colors hover:bg-ink-100 hover:text-ink-700"
                            aria-label="Close"
                        >
                            <X size={16} />
                        </button>
                    </div>
                )}

                <div className="min-h-0 flex-1 overflow-y-auto px-5 py-4">{children}</div>

                {footer && (
                    <div className="flex items-center justify-end gap-2 border-t border-ink-200 bg-ink-50 px-5 py-3.5">
                        {footer}
                    </div>
                )}
            </div>
        </div>,
        document.body
    );
}

/**
 * Confirmation for a destructive or irreversible action. Deliberately names the
 * subject in the body so "Delete" is never ambiguous about what it deletes.
 */
export function ConfirmDialog({
    open,
    onClose,
    onConfirm,
    title = 'Are you sure?',
    message,
    confirmLabel = 'Confirm',
    cancelLabel = 'Cancel',
    tone = 'danger',
    loading = false
}) {
    return (
        <Modal
            open={open}
            onClose={onClose}
            size="sm"
            title={title}
            icon={tone === 'danger' ? AlertTriangle : undefined}
            footer={
                <>
                    <Button variant="secondary" onClick={onClose} disabled={loading}>
                        {cancelLabel}
                    </Button>
                    <Button variant={tone === 'danger' ? 'danger' : 'primary'} onClick={onConfirm} loading={loading}>
                        {confirmLabel}
                    </Button>
                </>
            }
        >
            <div className="text-sm leading-relaxed text-ink-600">{message}</div>
        </Modal>
    );
}
