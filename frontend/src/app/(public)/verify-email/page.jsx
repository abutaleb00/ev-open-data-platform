'use client';

import { Suspense, useEffect, useState } from 'react';
import { useSearchParams } from 'next/navigation';
import Link from 'next/link';
import { AlertCircle, ArrowRight, CheckCircle2, Zap } from 'lucide-react';

import api from '@/lib/axios';
import BrandLoader from '@/components/BrandLoader';
import { Button, Card, CardBody } from '@/components/ui';

function VerifyEmailContent() {
    const searchParams = useSearchParams();
    const token = searchParams.get('token');

    const [status, setStatus] = useState('verifying');
    const [message, setMessage] = useState('');

    useEffect(() => {
        if (!token) {
            setStatus('error');
            setMessage('This link is missing its verification code. Use the link from your email exactly as it was sent.');
            return;
        }

        api.get(`/auth/verify-email?token=${token}`)
            .then((response) => {
                if (response.data?.success) {
                    setStatus('success');
                    setMessage('Your account is active. A platform administrator still needs to approve your company before you can publish data.');
                }
            })
            .catch((error) => {
                setStatus('error');
                setMessage(error.response?.data?.message || 'That link has expired or has already been used.');
            });
    }, [token]);

    const heading = {
        verifying: 'Checking your link',
        success: 'Your account is active',
        error: 'We could not verify that link'
    }[status];

    return (
        <Card className="w-full max-w-md">
            <CardBody className="space-y-5 text-center">
                <div className="flex justify-center">
                    {status === 'verifying' && <BrandLoader size="md" />}
                    {status === 'success' && (
                        <span className="flex h-14 w-14 items-center justify-center rounded-full bg-volt-50 text-volt-600">
                            <CheckCircle2 size={28} />
                        </span>
                    )}
                    {status === 'error' && (
                        <span className="flex h-14 w-14 items-center justify-center rounded-full bg-rose-50 text-rose-600">
                            <AlertCircle size={28} />
                        </span>
                    )}
                </div>

                <div className="space-y-1.5">
                    <h1 className="text-xl font-semibold tracking-tight text-ink-900">{heading}</h1>
                    <p className="text-sm leading-relaxed text-ink-500">
                        {message || 'One moment while we confirm your verification link.'}
                    </p>
                </div>

                {status !== 'verifying' && (
                    <div className="space-y-2">
                        <Link prefetch={false} href="/login" className="btn btn-primary w-full">
                            Go to sign in
                            <ArrowRight size={15} />
                        </Link>
                        {status === 'error' && (
                            <p className="text-xs text-ink-500">
                                Still stuck? Ask your platform administrator to send a fresh invitation.
                            </p>
                        )}
                    </div>
                )}
            </CardBody>
        </Card>
    );
}

export default function VerifyEmailPage() {
    return (
        <div className="flex min-h-screen w-full flex-col items-center justify-center gap-6 bg-ink-50 p-4">
            <Link prefetch={false} href="/" className="flex items-center gap-2.5">
                <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-ink-950 text-brand-500">
                    <Zap size={15} strokeWidth={2.5} fill="currentColor" />
                </span>
                <span className="text-sm font-semibold text-ink-900">EV Data Hub</span>
            </Link>

            <Suspense
                fallback={
                    <Card className="w-full max-w-md">
                        <CardBody className="flex justify-center py-10">
                            <BrandLoader size="md" label="Loading" />
                        </CardBody>
                    </Card>
                }
            >
                <VerifyEmailContent />
            </Suspense>
        </div>
    );
}
