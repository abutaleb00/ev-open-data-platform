'use client';

import { useState } from 'react';
import Link from 'next/link';
import {
    ArrowRight, Building2, CheckCircle2, Eye, EyeOff, LogIn,
    ShieldCheck, User, Radio, Gauge
} from 'lucide-react';

import api from '@/lib/axios';
import { Button, Callout, Field, TextField } from '@/components/ui';
import AuthShell from '@/components/auth/AuthShell';

const HIGHLIGHTS = [
    {
        icon: Gauge,
        title: 'One dashboard for the whole network',
        body: 'Locations, EVSEs, connectors and tariffs — entered once, kept consistent, and published from the same source of truth.',
    },
    {
        icon: ShieldCheck,
        title: 'Compliance handled for you',
        body: 'Output is validated against the OCPI 2.2.1 vocabularies, and tariffs carry the pricing the Public Charge Point Regulations 2023 expect.',
    },
    {
        icon: Radio,
        title: 'Reviewed before it goes public',
        body: 'A platform administrator approves new companies and sites, so the open feed only ever shows verified infrastructure.',
    },
];

const STATS = [
    { value: 'Free', label: 'To register' },
    { value: 'Minutes', label: 'To your first site', tone: 'volt' },
    { value: 'Isolated', label: 'From every other tenant', tone: 'brand' },
];

export default function RegisterPage() {
    const [submitting, setSubmitting] = useState(false);
    const [error, setError] = useState('');
    const [done, setDone] = useState('');
    const [showPassword, setShowPassword] = useState(false);

    // Only the fields the backend actually stores. The previous version also
    // asked for a company phone number and a brand colour, neither of which
    // exists on the Company model - they were collected and thrown away.
    const [form, setForm] = useState({
        companyName: '',
        companyEmail: '',
        firstName: '',
        lastName: '',
        userEmail: '',
        password: ''
    });

    const set = (key, value) => setForm((f) => ({ ...f, [key]: value }));

    const register = async (event) => {
        event.preventDefault();
        setSubmitting(true);
        setError('');

        try {
            const response = await api.post('/auth/register', form);
            if (response.data?.success) {
                setDone(response.data.message || 'Your account has been created.');
                window.scrollTo({ top: 0, behavior: 'smooth' });
            }
        } catch (err) {
            setError(err.response?.data?.message || 'We could not create the account. Check the details and try again.');
        } finally {
            setSubmitting(false);
        }
    };

    return (
        <AuthShell
            badge="Operator signup"
            title="Put your charging network on the open data grid"
            subtitle="Set up your company and its first administrator. Once a platform administrator approves you, your charging data starts publishing."
            highlights={HIGHLIGHTS}
            stats={STATS}
            formWidth="max-w-2xl"
        >
            {done ? (
                <div className="space-y-5 text-center">
                    <span className="mx-auto flex h-16 w-16 items-center justify-center rounded-2xl bg-volt-50 text-volt-600 ring-1 ring-volt-200">
                        <CheckCircle2 size={30} />
                    </span>
                    <div className="space-y-2">
                        <h1 className="text-2xl font-bold tracking-tight text-ink-950">Check your email</h1>
                        <p className="mx-auto max-w-md text-sm leading-relaxed text-ink-500">
                            {done} Open the message we sent to{' '}
                            <span className="font-semibold text-ink-800">{form.userEmail}</span> and confirm your
                            address to finish signing up.
                        </p>
                    </div>
                    <Link prefetch={false} href="/login" className="btn btn-secondary">
                        <LogIn size={15} />
                        Go to sign in
                    </Link>
                </div>
            ) : (
                <div className="space-y-6">
                    <div>
                        <h1 className="text-3xl font-bold tracking-tight text-ink-950">Create your account</h1>
                        <p className="mt-2 text-sm text-ink-500">
                            Six fields. Everything here can be edited later from your dashboard.
                        </p>
                    </div>

                    {error && <Callout tone="danger">{error}</Callout>}

                    {/* Two columns from sm up so the whole form clears the fold on a
                        laptop - a signup that needs scrolling to find its own button
                        is where people drop out. */}
                    <form onSubmit={register} className="space-y-6">
                        <StepSection step={1} icon={Building2} title="Your company" hint="Published as the operator on your sites">
                            <div className="grid gap-4 sm:grid-cols-2">
                                <TextField
                                    inputClassName="h-11"
                                    label="Company name"
                                    required
                                    value={form.companyName}
                                    onChange={(v) => set('companyName', v)}
                                    placeholder="e.g. Adam Street Charging Ltd"
                                />
                                <TextField
                                    inputClassName="h-11"
                                    label="Company contact email"
                                    required
                                    type="email"
                                    value={form.companyEmail}
                                    onChange={(v) => set('companyEmail', v)}
                                    placeholder="ops@example.com"
                                />
                            </div>
                        </StepSection>

                        <StepSection step={2} icon={User} title="Your account" hint="The first administrator for this company">
                            <div className="grid gap-4 sm:grid-cols-2">
                                <TextField
                                    inputClassName="h-11"
                                    label="First name"
                                    required
                                    value={form.firstName}
                                    onChange={(v) => set('firstName', v)}
                                    placeholder="Sarah"
                                />
                                <TextField
                                    inputClassName="h-11"
                                    label="Last name"
                                    required
                                    value={form.lastName}
                                    onChange={(v) => set('lastName', v)}
                                    placeholder="Connor"
                                />
                                <TextField
                                    inputClassName="h-11"
                                    label="Your email"
                                    required
                                    type="email"
                                    hint="You will sign in with this."
                                    value={form.userEmail}
                                    onChange={(v) => set('userEmail', v)}
                                    placeholder="s.connor@example.com"
                                />
                                <Field label="Password" hint="At least 8 characters.">
                                    <div className="relative">
                                        <input
                                            type={showPassword ? 'text' : 'password'}
                                            required
                                            minLength={8}
                                            autoComplete="new-password"
                                            value={form.password}
                                            onChange={(e) => set('password', e.target.value)}
                                            className="input h-11 pr-10"
                                            placeholder="Choose a password"
                                        />
                                        <button
                                            type="button"
                                            onClick={() => setShowPassword((v) => !v)}
                                            className="absolute right-2.5 top-1/2 -translate-y-1/2 cursor-pointer rounded p-1 text-ink-400 transition-colors hover:text-ink-700"
                                            aria-label={showPassword ? 'Hide password' : 'Show password'}
                                        >
                                            {showPassword ? <EyeOff size={15} /> : <Eye size={15} />}
                                        </button>
                                    </div>
                                </Field>
                            </div>
                        </StepSection>

                        <div className="space-y-4 border-t border-ink-200 pt-5">
                            <p className="flex items-start gap-2 text-xs leading-relaxed text-ink-500">
                                <ShieldCheck size={15} className="mt-px shrink-0 text-volt-600" />
                                A platform administrator reviews new companies before they go live. You can add
                                sites straight away — they publish once you are approved.
                            </p>

                            <div className="flex flex-col-reverse items-center gap-3 sm:flex-row sm:justify-between">
                                <p className="text-sm text-ink-500">
                                    Already have an account?{' '}
                                    <Link prefetch={false} href="/login" className="font-semibold text-brand-700 underline-offset-4 hover:underline">
                                        Sign in
                                    </Link>
                                </p>

                                <Button
                                    type="submit"
                                    variant="primary"
                                    size="lg"
                                    iconRight={ArrowRight}
                                    loading={submitting}
                                    className="w-full sm:w-auto"
                                >
                                    Create account
                                </Button>
                            </div>
                        </div>
                    </form>
                </div>
            )}
        </AuthShell>
    );
}

/** A numbered block, so a long signup form reads as two short steps. */
function StepSection({ step, icon: Icon, title, hint, children }) {
    return (
        <section className="space-y-4">
            <header className="flex items-baseline gap-2.5 border-b border-ink-200 pb-2.5">
                <span className="text-sm font-bold tabular-nums text-brand-700">{step}.</span>
                <Icon size={14} className="self-center text-ink-400" />
                <span className="text-sm font-bold text-ink-900">{title}</span>
                <span className="hidden truncate text-xs text-ink-500 sm:inline">— {hint}</span>
            </header>
            {children}
        </section>
    );
}
