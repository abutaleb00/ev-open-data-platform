'use client';

import { useCallback, useEffect, useState } from 'react';
import { Activity, BatteryCharging, Clock, MapPin, PoundSterling, RefreshCw, Zap } from 'lucide-react';

import api from '@/lib/axios';
import { useAuthStore } from '@/store/authStore';
import { ocpiLabel } from '@/lib/ocpi';
import {
    Badge, Button, Card, CardBody, EmptyState, LoadingBlock, PageHeader,
    StatGrid, StatTile, useToast, toastApiError
} from '@/components/ui';

const elapsed = (startTime) => {
    const ms = Date.now() - new Date(startTime).getTime();
    if (!Number.isFinite(ms) || ms < 0) return '—';
    const hours = Math.floor(ms / 3600000);
    const minutes = Math.floor((ms % 3600000) / 60000);
    return hours > 0 ? `${hours}h ${minutes}m` : `${minutes}m`;
};

export default function LiveSessionsPage() {
    const { user } = useAuthStore();
    const toast = useToast();

    const [sessions, setSessions] = useState([]);
    const [loading, setLoading] = useState(true);
    const [refreshing, setRefreshing] = useState(false);
    // Re-renders the elapsed counters on a tick of their own, so they stay
    // accurate between the 30s data refreshes instead of freezing.
    const [, setTick] = useState(0);

    const fetchSessions = useCallback(async () => {
        try {
            const response = await api.get('/sessions/live');
            if (response.data?.success) setSessions(response.data.data);
        } catch (error) {
            toastApiError(toast, error, 'Could not load live sessions.');
        } finally {
            setLoading(false);
            setRefreshing(false);
        }
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, []);

    useEffect(() => {
        if (!user) return undefined;
        fetchSessions();
        const dataTimer = setInterval(() => fetchSessions(), 30000);
        const clockTimer = setInterval(() => setTick((t) => t + 1), 60000);
        return () => { clearInterval(dataTimer); clearInterval(clockTimer); };
    }, [user, fetchSessions]);

    const totalKwh = sessions.reduce((sum, s) => sum + (Number(s.kwhConsumed) || 0), 0);

    return (
        <>
            <PageHeader
                title="Live sessions"
                description="Charging happening on your network right now."
                icon={Activity}
                breadcrumbs={[{ label: 'Operations' }, { label: 'Live sessions' }]}
                meta={<Badge tone="success" dot>Live · refreshes every 30s</Badge>}
                actions={
                    <Button variant="primary" icon={RefreshCw} loading={refreshing} onClick={() => { setRefreshing(true); fetchSessions(); }}>
                        Refresh
                    </Button>
                }
            />

            {loading && sessions.length === 0 ? (
                <LoadingBlock label="Looking for active sessions" />
            ) : sessions.length === 0 ? (
                <Card>
                    <EmptyState
                        icon={BatteryCharging}
                        title="Nothing is charging"
                        description="When a driver plugs in and starts a charge, their session appears here within 30 seconds."
                        className="py-20"
                    />
                </Card>
            ) : (
                <div className="space-y-5">
                    <StatGrid columns={2}>
                        <StatTile label="Sessions in progress" value={sessions.length} icon={Activity} tone="info" />
                        <StatTile
                            label="Energy delivered so far"
                            value={`${totalKwh.toFixed(1)} kWh`}
                            icon={Zap}
                            tone="brand"
                            hint="across all live sessions"
                        />
                    </StatGrid>

                    <ul className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
                        {sessions.map((session) => (
                            <li key={session.id}>
                                <Card className="h-full">
                                    <div className="flex items-center justify-between gap-2 rounded-t-[var(--radius-card)] bg-ink-950 px-4 py-3">
                                        <span className="flex items-center gap-2 text-sm font-medium text-white">
                                            <Zap size={15} className="text-brand-500" fill="currentColor" />
                                            Session #{session.id}
                                        </span>
                                        <Badge tone="success" dot>Charging</Badge>
                                    </div>

                                    <CardBody className="space-y-4">
                                        <div className="min-w-0">
                                            <p className="truncate text-sm font-medium text-ink-900">
                                                {session.connector?.chargePoint?.location?.name || 'Unknown site'}
                                            </p>
                                            <p className="mt-0.5 flex items-center gap-1.5 truncate text-xs text-ink-500">
                                                <MapPin size={11} className="shrink-0" />
                                                <span className="font-mono">{session.connector?.chargePoint?.hardwareId}</span>
                                                {session.connector?.standard && ` · ${ocpiLabel(session.connector.standard)}`}
                                            </p>
                                        </div>

                                        <div className="grid grid-cols-2 gap-2.5">
                                            <Metric
                                                icon={Clock}
                                                label="Elapsed"
                                                value={elapsed(session.startTime)}
                                            />
                                            <Metric
                                                icon={Zap}
                                                label="Energy"
                                                value={`${Number(session.kwhConsumed || 0).toFixed(2)} kWh`}
                                                tone="brand"
                                            />
                                        </div>

                                        <div className="flex items-center gap-1.5 border-t border-ink-100 pt-3 text-xs">
                                            <PoundSterling size={13} className="shrink-0 text-ink-400" />
                                            {session.connector?.tariff ? (
                                                <span className="truncate text-ink-600">
                                                    <span className="font-medium text-ink-800">{session.connector.tariff.name}</span>
                                                    {' · '}
                                                    {session.connector.tariff.currency} {Number(session.connector.tariff.pricePerKwh).toFixed(2)}/kWh
                                                </span>
                                            ) : (
                                                <span className="text-orange-700">No tariff — this session is free</span>
                                            )}
                                        </div>
                                    </CardBody>
                                </Card>
                            </li>
                        ))}
                    </ul>
                </div>
            )}
        </>
    );
}

function Metric({ icon: Icon, label, value, tone = 'neutral' }) {
    const tones = {
        neutral: 'border-ink-200 bg-ink-50 text-ink-900',
        brand: 'border-brand-200 bg-brand-50 text-brand-800'
    };

    return (
        <div className={`rounded-xl border px-3 py-2.5 ${tones[tone]}`}>
            <p className="flex items-center gap-1.5 text-xs opacity-70">
                <Icon size={11} />
                {label}
            </p>
            <p className="mt-0.5 text-base font-semibold tabular-nums">{value}</p>
        </div>
    );
}
