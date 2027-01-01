'use client';

import { useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import {
    AlertTriangle, Building2, Calendar, Check, Copy, ExternalLink, Globe,
    MapPin, Save, ShieldCheck, Users, Zap
} from 'lucide-react';

import api from '@/lib/axios';
import { useAuthStore } from '@/store/authStore';
import { formatDate } from '@/lib/ocpi';
import {
    Badge, Button, Callout, Card, CardBody, CardHeader, LoadingBlock, PageHeader,
    SplitLayout, StatGrid, StatTile, TextField, useToast, toastApiError
} from '@/components/ui';

const API_BASE = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:5000/api/v1';

const STATUS_TONE = { ACTIVE: 'success', PENDING: 'warning', SUSPENDED: 'danger' };
const STATUS_LABEL = { ACTIVE: 'Active', PENDING: 'Awaiting approval', SUSPENDED: 'Suspended' };

export default function CompanySettingsPage() {
    const { user } = useAuthStore();
    const toast = useToast();

    const [loading, setLoading] = useState(true);
    const [saving, setSaving] = useState(false);
    const [company, setCompany] = useState(null);
    const [form, setForm] = useState({ name: '', contactEmail: '' });
    const [copied, setCopied] = useState(null);

    // PUT /companies/profile is restricted to COMPANY_ADMIN and SUPER_ADMIN, so
    // STAFF see the same record read-only rather than a form that 403s on save.
    const canEdit = user?.role === 'COMPANY_ADMIN' || user?.role === 'SUPER_ADMIN';

    useEffect(() => {
        if (!user?.companyId) {
            setLoading(false);
            return;
        }

        api.get('/companies')
            .then((response) => {
                if (!response.data?.success) return;
                const mine = response.data.data.find((c) => c.id === user.companyId);
                if (mine) {
                    setCompany(mine);
                    setForm({ name: mine.name || '', contactEmail: mine.contactEmail || '' });
                }
            })
            .catch((error) => toastApiError(toast, error, 'Could not load your company profile.'))
            .finally(() => setLoading(false));
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [user?.companyId]);

    const save = async (event) => {
        event.preventDefault();
        if (!canEdit) return;

        setSaving(true);
        try {
            const response = await api.put('/companies/profile', form);
            if (response.data?.success) {
                toast.success('Saved', 'Your company details are updated everywhere, including the public feed.');
                setCompany((c) => ({ ...c, ...form }));
            }
        } catch (error) {
            toastApiError(toast, error, 'Could not save your company profile.');
        } finally {
            setSaving(false);
        }
    };

    const copy = async (key, text) => {
        if (!text) return;
        try {
            await navigator.clipboard.writeText(text);
            setCopied(key);
            setTimeout(() => setCopied((v) => (v === key ? null : v)), 1500);
        } catch (_) {
            toast.error('Could not copy', 'Your browser blocked clipboard access.');
        }
    };

    const reference = company?.operatorReferenceId || null;
    const feeds = useMemo(() => (reference ? [
        { key: 'sites', label: 'Sites', url: `${API_BASE}/open-data/public/location/${reference}` },
        { key: 'tariffs', label: 'Tariffs', url: `${API_BASE}/open-data/public/tariff/${reference}` },
    ] : []), [reference]);

    const initials = useMemo(() => (
        (company?.name || '?').split(' ').map((p) => p[0]).join('').toUpperCase().slice(0, 2)
    ), [company?.name]);

    if (loading) return <LoadingBlock label="Loading your company" />;

    if (!company) {
        return (
            <Callout tone="warning" icon={AlertTriangle} title="No company linked to your account">
                Your user isn&apos;t attached to an operator yet, so there is nothing to configure here.
                A platform administrator can link it.
            </Callout>
        );
    }

    // getAllCompanies returns `name` already overridden by operatorData.name when a
    // sync payload supplied one, so the field below may be showing the published
    // operator name rather than the registered company name.
    const nameFromPayload = Boolean(company.operator?.name);

    return (
        <>
            <PageHeader
                title="Company settings"
                description="Your company's name and contact details. The name is what the public feed publishes as the operator."
                icon={Building2}
                breadcrumbs={[{ label: 'Company' }, { label: 'Settings' }]}
                meta={
                    <Badge tone={STATUS_TONE[company.status] || 'neutral'} dot>
                        {STATUS_LABEL[company.status] || company.status}
                    </Badge>
                }
                actions={canEdit && (
                    <Button variant="primary" icon={Save} loading={saving} onClick={save}>
                        Save changes
                    </Button>
                )}
            />

            <SplitLayout
                aside={
                    <>
                        <Card>
                            <CardHeader
                                title="Your public feed"
                                subtitle="Give these to anyone who needs your data."
                                icon={Globe}
                            />
                            <CardBody className="space-y-3">
                                {reference ? (
                                    <>
                                        <div>
                                            <p className="mb-1.5 text-xs font-semibold text-ink-700">Operator reference ID</p>
                                            <button
                                                type="button"
                                                onClick={() => copy('ref', reference)}
                                                className="flex w-full cursor-pointer items-center gap-2 rounded-lg border border-ink-200 bg-ink-50 px-3 py-2.5 text-left transition-colors hover:border-ink-300"
                                            >
                                                <code className="min-w-0 flex-1 truncate font-mono text-xs text-ink-800">
                                                    {reference}
                                                </code>
                                                {copied === 'ref'
                                                    ? <Check size={14} className="shrink-0 text-volt-600" />
                                                    : <Copy size={14} className="shrink-0 text-ink-400" />}
                                            </button>
                                        </div>

                                        {feeds.map((feed) => (
                                            <div key={feed.key}>
                                                <p className="mb-1.5 text-xs font-semibold text-ink-700">{feed.label} feed</p>
                                                <button
                                                    type="button"
                                                    onClick={() => copy(feed.key, feed.url)}
                                                    className="flex w-full cursor-pointer items-center gap-2 rounded-lg bg-ink-950 px-3 py-2 text-left transition-opacity hover:opacity-90"
                                                    title={feed.url}
                                                >
                                                    <span className="shrink-0 font-mono text-[10px] font-bold text-volt-400">GET</span>
                                                    <code className="min-w-0 flex-1 truncate font-mono text-[11px] text-ink-300">
                                                        {feed.url}
                                                    </code>
                                                    {copied === feed.key
                                                        ? <Check size={13} className="shrink-0 text-volt-400" />
                                                        : <Copy size={13} className="shrink-0 text-ink-500" />}
                                                </button>
                                            </div>
                                        ))}

                                        <div className="flex flex-wrap gap-3 pt-1">
                                            <Link prefetch={false} href="/open-data/preview" className="link text-xs">
                                                See your public feed
                                            </Link>
                                            <Link prefetch={false} href="/open-data/docs" className="link text-xs">
                                                Consumer docs
                                            </Link>
                                        </div>
                                    </>
                                ) : (
                                    <Callout tone="warning" icon={Globe} title="No reference assigned">
                                        A platform administrator has to assign one before your data can be published.
                                    </Callout>
                                )}
                            </CardBody>
                        </Card>

                        <Card>
                            <CardHeader title="Registration" subtitle="Set by the platform, not by you." icon={ShieldCheck} />
                            <CardBody>
                                <dl className="space-y-3 text-sm">
                                    <SummaryRow
                                        icon={ShieldCheck}
                                        label="Status"
                                        value={
                                            <Badge tone={STATUS_TONE[company.status] || 'neutral'} dot>
                                                {STATUS_LABEL[company.status] || company.status}
                                            </Badge>
                                        }
                                    />
                                    {company.createdAt && (
                                        <SummaryRow icon={Calendar} label="Registered" value={formatDate(company.createdAt)} />
                                    )}
                                    {company.updatedAt && (
                                        <SummaryRow icon={Calendar} label="Last changed" value={formatDate(company.updatedAt)} />
                                    )}
                                </dl>
                            </CardBody>
                        </Card>

                        <Callout tone="neutral" icon={ShieldCheck} title="Who can see this">
                            Only people in your company, and platform administrators. Your data stays isolated from
                            every other operator.
                        </Callout>
                    </>
                }
            >
                {/* Identity header: the whole operator at a glance. */}
                <Card>
                    <CardBody className="flex flex-col items-center gap-5 text-center sm:flex-row sm:text-left">
                        {company.logo ? (
                            <img
                                src={company.logo}
                                alt=""
                                className="h-20 w-20 shrink-0 rounded-2xl border border-ink-200 bg-white object-contain p-2"
                            />
                        ) : (
                            <span className="flex h-20 w-20 shrink-0 items-center justify-center rounded-2xl bg-ink-900 text-2xl font-bold text-white">
                                {initials}
                            </span>
                        )}

                        <div className="min-w-0 flex-1">
                            <h2 className="truncate text-xl font-bold tracking-tight text-ink-950">{company.name}</h2>
                            <p className="mt-0.5 truncate text-sm text-ink-500">{company.contactEmail}</p>

                            <div className="mt-3 flex flex-wrap justify-center gap-1.5 sm:justify-start">
                                <Badge tone={STATUS_TONE[company.status] || 'neutral'} dot>
                                    {STATUS_LABEL[company.status] || company.status}
                                </Badge>
                                {reference && (
                                    <Badge tone="neutral"><Globe size={11} />{reference}</Badge>
                                )}
                                {company.website && (
                                    <a
                                        href={company.website}
                                        target="_blank"
                                        rel="noreferrer"
                                        className="badge badge-neutral transition-colors hover:text-ink-900"
                                    >
                                        <ExternalLink size={11} />
                                        Website
                                    </a>
                                )}
                            </div>
                        </div>
                    </CardBody>
                </Card>

                <StatGrid columns={3}>
                    <StatTile label="Sites" value={company._count?.locations ?? 0} icon={MapPin} tone="brand" />
                    <StatTile label="Charge points" value={company._count?.chargePoints ?? 0} icon={Zap} tone="neutral" />
                    <StatTile label="Team members" value={company._count?.users ?? 0} icon={Users} tone="neutral" />
                </StatGrid>

                {company.status === 'PENDING' && (
                    <Callout tone="warning" icon={AlertTriangle} title="Your company is still awaiting approval">
                        You can add sites and tariffs now. Nothing reaches the public feed until a platform
                        administrator activates the account.
                    </Callout>
                )}

                <Card>
                    <CardHeader
                        title="Company details"
                        subtitle="The name here is published as the operator on every one of your sites."
                        icon={Building2}
                    />
                    <CardBody>
                        <form onSubmit={save} className="space-y-5">
                            <div className="grid gap-4 sm:grid-cols-2">
                                <TextField
                                    label="Registered company name"
                                    required
                                    locked={!canEdit}
                                    lockReason="Only a company administrator can change this."
                                    hint="Your operating company's legal name — this is what data consumers see."
                                    value={form.name}
                                    onChange={(v) => setForm({ ...form, name: v })}
                                    placeholder="e.g. Adam Street Charging Ltd"
                                />

                                <TextField
                                    label="Contact email"
                                    required
                                    type="email"
                                    locked={!canEdit}
                                    lockReason="Only a company administrator can change this."
                                    hint="Where platform notices and data enquiries go."
                                    value={form.contactEmail}
                                    onChange={(v) => setForm({ ...form, contactEmail: v })}
                                    placeholder="ops@example.com"
                                />
                            </div>

                            {nameFromPayload && (
                                <Callout tone="warning" icon={AlertTriangle} title="This name came from a partner sync">
                                    A sync payload supplied an operator name, and that is what is shown above and
                                    published on your feed. Saving will set your registered company name to match it.
                                </Callout>
                            )}

                            {canEdit && (
                                <div className="flex justify-end border-t border-ink-200 pt-5">
                                    <Button type="submit" variant="primary" icon={Save} loading={saving}>
                                        Save changes
                                    </Button>
                                </div>
                            )}
                        </form>
                    </CardBody>
                </Card>
            </SplitLayout>
        </>
    );
}

function SummaryRow({ icon: Icon, label, value }) {
    return (
        <div className="flex items-center justify-between gap-3">
            <dt className="flex items-center gap-2 text-ink-500">
                <Icon size={14} className="shrink-0 text-ink-400" />
                {label}
            </dt>
            <dd className="min-w-0 truncate text-right font-medium text-ink-900">{value}</dd>
        </div>
    );
}
