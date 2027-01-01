'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import Link from 'next/link';
import {
    ArrowRight, Eye, EyeOff, Lock, Mail, ShieldAlert,
    Radio, ShieldCheck, Layers
} from 'lucide-react';

import api from '@/lib/axios';
import { useAuthStore } from '@/store/authStore';
import { Button, Callout, Field } from '@/components/ui';
import AuthShell from '@/components/auth/AuthShell';

const HIGHLIGHTS = [
    {
        icon: Radio,
        title: 'Publish once, appear everywhere',
        body: 'Your approved sites flow straight onto the public OCPI feed that maps, apps and roaming partners already read.',
    },
    {
        icon: ShieldCheck,
        title: 'Validated on the way out',
        body: 'Statuses, connector standards, EVSE IDs and power values are checked against the OCPI 2.2.1 vocabularies before anything is served.',
    },
    {
        icon: Layers,
        title: 'Your data stays yours',
        body: 'Every operator works in an isolated tenant. No other company can read or edit your records.',
    },
];

const STATS = [
    { value: 'Live', label: 'Public open data feed' },
    { value: 'OCPI 2.2.1', label: 'Conformant output', tone: 'volt' },
    { value: 'PCPR 2023', label: 'Pricing published', tone: 'brand' },
];

export default function LoginPage() {
    const router = useRouter();
    const login = useAuthStore((state) => state.login);

    const [email, setEmail] = useState('');
    const [password, setPassword] = useState('');
    const [showPassword, setShowPassword] = useState(false);
    const [error, setError] = useState('');
    const [loading, setLoading] = useState(false);

    const handleLogin = async (event) => {
        event.preventDefault();
        setError('');
        setLoading(true);

        try {
            const response = await api.post('/auth/login', { email, password });

            if (response.data?.success) {
                login(response.data.user, response.data.token);
                document.cookie = `token=${response.data.token}; path=/; max-age=86400; SameSite=Strict`;
                document.cookie = `userRole=${response.data.user.role}; path=/; max-age=86400; SameSite=Strict`;

                router.push(
                    response.data.user.role === 'SUPER_ADMIN'
                        ? '/super-admin/dashboard'
                        : '/company/dashboard'
                );
            }
        } catch (err) {
            setError(err.response?.data?.message || 'That email and password did not match an account.');
        } finally {
            setLoading(false);
        }
    };

    return (
        <AuthShell
            badge="Operator workspace"
            title="Run your whole charging network from one place"
            subtitle="Add sites and tariffs, watch live sessions, and publish a standards-compliant open data feed — without building a single bespoke integration."
            highlights={HIGHLIGHTS}
            stats={STATS}
        >
            <div className="space-y-7">
                <div>
                    <h1 className="text-3xl font-bold tracking-tight text-ink-950">Sign in</h1>
                    <p className="mt-2 text-sm text-ink-500">
                        Use the email and password for your operator account.
                    </p>
                </div>

                {error && <Callout tone="danger" icon={ShieldAlert}>{error}</Callout>}

                <form onSubmit={handleLogin} className="space-y-5">
                    <Field label="Email">
                        <div className="relative">
                            <Mail size={15} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-ink-400" />
                            <input
                                type="email"
                                required
                                autoFocus
                                autoComplete="username"
                                value={email}
                                onChange={(e) => setEmail(e.target.value)}
                                className="input h-12 pl-9"
                                placeholder="you@company.com"
                            />
                        </div>
                    </Field>

                    <Field label="Password">
                        <div className="relative">
                            <Lock size={15} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-ink-400" />
                            <input
                                type={showPassword ? 'text' : 'password'}
                                required
                                autoComplete="current-password"
                                value={password}
                                onChange={(e) => setPassword(e.target.value)}
                                className="input h-12 pl-9 pr-10"
                                placeholder="Your password"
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

                    <Button
                        type="submit"
                        variant="primary"
                        size="lg"
                        iconRight={ArrowRight}
                        loading={loading}
                        className="w-full"
                    >
                        Sign in
                    </Button>
                </form>

                <div className="space-y-3 border-t border-ink-200 pt-6">
                    <p className="text-sm text-ink-600">
                        New operator?{' '}
                        <Link
                            prefetch={false}
                            href="/register"
                            className="group inline-flex items-center gap-1 font-semibold text-brand-700 underline-offset-4 hover:underline"
                        >
                            Create an account
                            <ArrowRight size={14} className="transition-transform group-hover:translate-x-0.5" />
                        </Link>
                    </p>

                    {/* Self-service password reset isn't built yet - there is no reset
                        endpoint - so this says what actually works rather than linking
                        to a page that doesn't exist. */}
                    <p className="text-xs leading-relaxed text-ink-400">
                        Forgotten your password? Ask your platform administrator to reset it for you — they
                        can issue a new one from the user admin screen.
                    </p>
                </div>
            </div>
        </AuthShell>
    );
}
