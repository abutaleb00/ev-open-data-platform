'use client';

import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import { AlertTriangle, CheckCircle2, Info, X, XCircle } from 'lucide-react';

/**
 * Replaces the per-page `alert()` calls and the various bespoke inline banners.
 * One mechanism, so feedback appears in the same place with the same timing
 * whatever the user just did.
 */

const ToastContext = createContext(null);

const TONES = {
    success: { icon: CheckCircle2, className: 'border-volt-200 bg-white text-ink-800', accent: 'text-volt-600' },
    error: { icon: XCircle, className: 'border-rose-200 bg-white text-ink-800', accent: 'text-rose-600' },
    warning: { icon: AlertTriangle, className: 'border-orange-200 bg-white text-ink-800', accent: 'text-orange-600' },
    info: { icon: Info, className: 'border-ink-200 bg-white text-ink-800', accent: 'text-blue-600' }
};

let nextId = 0;

export function ToastProvider({ children }) {
    const [toasts, setToasts] = useState([]);

    const dismiss = useCallback((id) => {
        setToasts((current) => current.filter((t) => t.id !== id));
    }, []);

    const push = useCallback((toast) => {
        const id = ++nextId;
        const entry = {
            id,
            tone: toast.tone || 'info',
            title: toast.title,
            message: toast.message,
            duration: toast.duration ?? (toast.tone === 'error' ? 7000 : 4500)
        };
        setToasts((current) => [...current, entry]);
        return id;
    }, []);

    const api = useMemo(
        () => ({
            push,
            dismiss,
            success: (title, message) => push({ tone: 'success', title, message }),
            error: (title, message) => push({ tone: 'error', title, message }),
            warning: (title, message) => push({ tone: 'warning', title, message }),
            info: (title, message) => push({ tone: 'info', title, message })
        }),
        [push, dismiss]
    );

    return (
        <ToastContext.Provider value={api}>
            {children}
            <ToastViewport toasts={toasts} onDismiss={dismiss} />
        </ToastContext.Provider>
    );
}

function ToastViewport({ toasts, onDismiss }) {
    const [mounted, setMounted] = useState(false);
    useEffect(() => setMounted(true), []);

    if (!mounted || typeof document === 'undefined') return null;

    return createPortal(
        <div className="pointer-events-none fixed bottom-4 right-4 z-[200] flex w-[min(24rem,calc(100vw-2rem))] flex-col gap-2">
            {toasts.map((toast) => (
                <ToastItem key={toast.id} toast={toast} onDismiss={onDismiss} />
            ))}
        </div>,
        document.body
    );
}

function ToastItem({ toast, onDismiss }) {
    const tone = TONES[toast.tone] || TONES.info;
    const Icon = tone.icon;

    useEffect(() => {
        if (!toast.duration) return undefined;
        const timer = setTimeout(() => onDismiss(toast.id), toast.duration);
        return () => clearTimeout(timer);
    }, [toast.id, toast.duration, onDismiss]);

    return (
        <div
            role="status"
            className={`animate-pop-in pointer-events-auto flex items-start gap-3 rounded-xl border px-4 py-3 shadow-[var(--shadow-pop)] ${tone.className}`}
        >
            <Icon size={17} strokeWidth={2} className={`mt-0.5 shrink-0 ${tone.accent}`} />
            <div className="min-w-0 flex-1">
                {toast.title && <p className="text-sm font-semibold leading-snug">{toast.title}</p>}
                {toast.message && <p className="mt-0.5 text-sm leading-relaxed text-ink-600">{toast.message}</p>}
            </div>
            <button
                type="button"
                onClick={() => onDismiss(toast.id)}
                className="-mr-1 -mt-0.5 cursor-pointer rounded p-1 text-ink-400 transition-colors hover:text-ink-700"
                aria-label="Dismiss"
            >
                <X size={14} />
            </button>
        </div>
    );
}

export function useToast() {
    const context = useContext(ToastContext);
    if (!context) {
        throw new Error('useToast must be used inside a <ToastProvider>. The dashboard layout provides one.');
    }
    return context;
}

/**
 * Turns an Axios failure into a toast without leaking a stack trace or an
 * unhelpful "Request failed with status code 500" into the UI.
 */
export function toastApiError(toast, error, fallback = 'Something went wrong.') {
    const message = error?.response?.data?.message || error?.message || fallback;
    toast.error(fallback, message === fallback ? undefined : message);
}
