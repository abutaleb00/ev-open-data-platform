'use client';

import { useCallback, useEffect, useState } from 'react';
import {
    AlertTriangle, Gauge, Globe, Key, LayoutDashboard, PoundSterling, Radio,
    Save, ShieldAlert
} from 'lucide-react';

import api from '@/lib/axios';
import {
    Badge, Button, Callout, Card, CardBody, CardHeader, ConfirmDialog, LoadingBlock,
    PageHeader, SplitLayout, TextField, TextareaField, ToggleField, useToast, toastApiError
} from '@/components/ui';

/**
 * Each switch takes one thing offline. They are described by what a user would
 * actually experience, because "locationsBlocked" tells an administrator
 * nothing about who stops being able to do what.
 */
const SERVICES = [
    {
        key: 'locationsFeed',
        label: 'Public site feed',
        icon: Globe,
        onHint: 'Anyone reading your sites feed gets a maintenance response instead of data.',
        offHint: 'Serving site data normally.'
    },
    {
        key: 'tariffsFeed',
        label: 'Public tariff feed',
        icon: PoundSterling,
        onHint: 'Anyone reading your tariff feed gets a maintenance response instead of prices.',
        offHint: 'Serving tariff data normally.'
    },
    {
        key: 'operatorPortal',
        label: 'Operator portal',
        icon: LayoutDashboard,
        onHint: 'Operators can sign in but cannot change anything.',
        offHint: 'Operators can sign in and make changes.'
    },
    {
        key: 'developerKeys',
        label: 'API key management',
        icon: Key,
        onHint: 'Nobody can create or revoke partner API keys.',
        offHint: 'Key management is available.'
    }
];

export default function SystemAlertsPage() {
    const toast = useToast();

    const [loading, setLoading] = useState(true);
    const [savingAlerts, setSavingAlerts] = useState(false);
    const [savingLimits, setSavingLimits] = useState(false);
    const [confirming, setConfirming] = useState(null);

    const [globalAlert, setGlobalAlert] = useState(false);
    const [alertMessage, setAlertMessage] = useState('');
    const [services, setServices] = useState({
        locationsFeed: false,
        tariffsFeed: false,
        operatorPortal: false,
        developerKeys: false
    });

    const [rateLimitingEnabled, setRateLimitingEnabled] = useState(true);
    const [maxRequests, setMaxRequests] = useState(100);
    const [windowSeconds, setWindowSeconds] = useState(300);

    const load = useCallback(async () => {
        try {
            const [maintenance, rateLimit] = await Promise.allSettled([
                api.get('/admin/moderation/maintenance'),
                api.get('/admin/config/rate-limit')
            ]);

            if (maintenance.status === 'fulfilled' && maintenance.value.data?.success) {
                const config = maintenance.value.data.data || {};
                setGlobalAlert(Boolean(config.globalAlert));
                setAlertMessage(config.alertMessage || '');
                setServices({
                    locationsFeed: Boolean(config.locationsBlocked),
                    tariffsFeed: Boolean(config.tariffsBlocked),
                    operatorPortal: Boolean(config.portalBlocked),
                    developerKeys: Boolean(config.keysBlocked)
                });
            }

            if (rateLimit.status === 'fulfilled' && rateLimit.value.data?.success) {
                const config = rateLimit.value.data.data || {};
                setRateLimitingEnabled(config.rateLimitingEnabled ?? true);
                setMaxRequests(config.feedRateLimitMax ?? 100);
                setWindowSeconds(config.feedRateLimitWindow ?? 300);
            }
        } catch (error) {
            toastApiError(toast, error, 'Could not read the system configuration.');
        } finally {
            setLoading(false);
        }
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, []);

    useEffect(() => { load(); }, [load]);

    const saveAlerts = async () => {
        setConfirming(null);
        setSavingAlerts(true);
        try {
            await api.post('/admin/moderation/maintenance', {
                globalAlert,
                alertMessage,
                affectedServices: services
            });
            toast.success('Saved', 'The notice and any service switches take effect immediately.');
            await load();
        } catch (error) {
            toastApiError(toast, error, 'Could not save the maintenance settings.');
        } finally {
            setSavingAlerts(false);
        }
    };

    const saveLimits = async () => {
        setConfirming(null);
        setSavingLimits(true);
        try {
            await api.put('/admin/config/rate-limit', {
                feedRateLimitMax: parseInt(maxRequests, 10),
                feedRateLimitWindow: parseInt(windowSeconds, 10),
                rateLimitingEnabled
            });
            toast.success('Saved', 'The new limit is being enforced from the next request.');
            await load();
        } catch (error) {
            toastApiError(toast, error, 'Could not save the rate limit.');
        } finally {
            setSavingLimits(false);
        }
    };

    if (loading) return <LoadingBlock label="Reading system configuration" />;

    const blockedCount = Object.values(services).filter(Boolean).length;
    const perMinute = windowSeconds > 0 ? Math.round((maxRequests / windowSeconds) * 60) : 0;

    return (
        <>
            <PageHeader
                title="System alerts"
                description="Put the platform into maintenance, and control how hard partners may hit the public feed."
                icon={ShieldAlert}
                breadcrumbs={[{ label: 'Platform admin' }, { label: 'System alerts' }]}
                meta={
                    blockedCount > 0
                        ? <Badge tone="danger" dot>{blockedCount} service{blockedCount === 1 ? '' : 's'} offline</Badge>
                        : <Badge tone="success" dot>Everything is running</Badge>
                }
            />

            <SplitLayout
                aside={
                    <Card>
                        <CardHeader title="Feed rate limit" subtitle="How often one caller may read your public feed." icon={Gauge} />
                        <CardBody className="space-y-5">
                            <ToggleField
                                label="Rate limiting on"
                                hint={rateLimitingEnabled
                                    ? 'Callers exceeding the limit get a 429 and a retry hint.'
                                    : 'Off — one caller can read the feed as fast as they like.'}
                                checked={rateLimitingEnabled}
                                onChange={setRateLimitingEnabled}
                            />

                            <hr className="divider" />

                            <TextField
                                label="Requests allowed"
                                placeholder="100"
                                type="number"
                                min="1"
                                value={maxRequests}
                                onChange={setMaxRequests}
                                disabled={!rateLimitingEnabled}
                            />
                            <TextField
                                label="Per how many seconds"
                                placeholder="300"
                                type="number"
                                min="1"
                                value={windowSeconds}
                                onChange={setWindowSeconds}
                                disabled={!rateLimitingEnabled}
                            />

                            {rateLimitingEnabled && (
                                <Callout tone="neutral" icon={Gauge}>
                                    That works out at roughly{' '}
                                    <span className="font-medium">{perMinute.toLocaleString('en-GB')}</span> requests per
                                    minute per caller. The count is kept per server process, so with multiple
                                    instances the effective limit is higher.
                                </Callout>
                            )}

                            <Button
                                variant="primary"
                                icon={Save}
                                loading={savingLimits}
                                onClick={() => setConfirming('limits')}
                                className="w-full"
                            >
                                Save rate limit
                            </Button>
                        </CardBody>
                    </Card>
                }
            >
                <Card>
                    <CardHeader
                        title="Maintenance notice"
                        subtitle="A banner everyone signed in to the portal will see."
                        icon={Radio}
                    />
                    <CardBody className="space-y-5">
                        <ToggleField
                            label="Show a notice to everyone"
                            hint={globalAlert
                                ? 'The message below appears across the portal.'
                                : 'No notice is being shown.'}
                            checked={globalAlert}
                            onChange={setGlobalAlert}
                        />

                        <TextareaField
                            label="What should it say?"
                            hint="Say what is happening and roughly when it will be over. Plain language."
                            rows={3}
                            value={alertMessage}
                            onChange={setAlertMessage}
                            placeholder="We're upgrading the database between 22:00 and 23:00 tonight. The public feed stays available."
                            disabled={!globalAlert}
                        />

                        {globalAlert && alertMessage.trim() && (
                            <Callout tone="warning" icon={AlertTriangle} title="This is what people will see">
                                {alertMessage}
                            </Callout>
                        )}
                    </CardBody>
                </Card>

                <Card>
                    <CardHeader
                        title="Take services offline"
                        subtitle="Each switch stops one part of the platform while you work on it."
                        icon={ShieldAlert}
                        actions={blockedCount > 0 && <Badge tone="danger">{blockedCount} offline</Badge>}
                    />
                    <CardBody className="space-y-1">
                        {SERVICES.map((service, index) => (
                            <div key={service.key}>
                                {index > 0 && <hr className="divider my-3" />}
                                <ToggleField
                                    label={
                                        <span className="flex items-center gap-2">
                                            <service.icon size={14} className="text-ink-400" />
                                            {service.label}
                                        </span>
                                    }
                                    hint={services[service.key] ? service.onHint : service.offHint}
                                    checked={services[service.key]}
                                    onChange={(value) => setServices((s) => ({ ...s, [service.key]: value }))}
                                />
                            </div>
                        ))}
                    </CardBody>
                </Card>

                <div className="flex justify-end">
                    <Button
                        variant="primary"
                        icon={Save}
                        loading={savingAlerts}
                        onClick={() => setConfirming('alerts')}
                    >
                        Save maintenance settings
                    </Button>
                </div>
            </SplitLayout>

            <ConfirmDialog
                open={confirming === 'alerts'}
                onClose={() => setConfirming(null)}
                onConfirm={saveAlerts}
                loading={savingAlerts}
                tone={blockedCount > 0 ? 'danger' : 'primary'}
                title={blockedCount > 0 ? 'Take these services offline?' : 'Apply these settings?'}
                confirmLabel="Apply now"
                message={
                    blockedCount > 0 ? (
                        <>
                            <p>
                                {blockedCount} service{blockedCount === 1 ? '' : 's'} will stop responding immediately:
                            </p>
                            <ul className="mt-2 list-inside list-disc text-ink-700">
                                {SERVICES.filter((s) => services[s.key]).map((s) => (
                                    <li key={s.key}>{s.label}</li>
                                ))}
                            </ul>
                            <p className="mt-2">Anyone relying on them will see errors until you switch them back on.</p>
                        </>
                    ) : (
                        <p>The notice settings will be applied across the portal straight away.</p>
                    )
                }
            />

            <ConfirmDialog
                open={confirming === 'limits'}
                onClose={() => setConfirming(null)}
                onConfirm={saveLimits}
                loading={savingLimits}
                tone="primary"
                title="Change the rate limit?"
                confirmLabel="Apply now"
                message={
                    rateLimitingEnabled ? (
                        <p>
                            Callers will be limited to{' '}
                            <span className="font-medium text-ink-900">{maxRequests}</span> requests every{' '}
                            <span className="font-medium text-ink-900">{windowSeconds}</span> seconds, starting with
                            the next request.
                        </p>
                    ) : (
                        <p>
                            Rate limiting will be <span className="font-medium text-rose-700">switched off</span>. One
                            caller will be able to read your feed as fast as they can make requests.
                        </p>
                    )
                }
            />
        </>
    );
}
