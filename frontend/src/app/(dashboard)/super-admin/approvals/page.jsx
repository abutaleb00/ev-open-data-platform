'use client';

import { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import {
    Building2, CheckCircle2, Clock, MapPin, MessageSquare, PencilLine,
    RefreshCw, ShieldAlert, XCircle, Zap
} from 'lucide-react';

import api from '@/lib/axios';
import { formatDate, ocpiLabel } from '@/lib/ocpi';
import {
    Badge, Button, Callout, Card, EmptyState, LoadingBlock, Modal, PageHeader,
    Tabs, TextareaField, useToast, toastApiError
} from '@/components/ui';

export default function ApprovalsPage() {
    const toast = useToast();

    const [tab, setTab] = useState('locations');
    const [locations, setLocations] = useState([]);
    const [chargePoints, setChargePoints] = useState([]);
    const [loading, setLoading] = useState(true);
    const [refreshing, setRefreshing] = useState(false);
    const [processingKey, setProcessingKey] = useState(null);

    const [rejecting, setRejecting] = useState(null);   // { kind, id, title }
    const [rejectNote, setRejectNote] = useState('');
    const [submittingReject, setSubmittingReject] = useState(false);

    const fetchQueue = useCallback(async () => {
        try {
            const response = await api.get('/admin/moderation/submissions');
            if (response.data?.success) {
                setLocations(response.data.data.locations || []);
                setChargePoints(response.data.data.chargePoints || []);
            }
        } catch (error) {
            toastApiError(toast, error, 'Could not load the approvals queue.');
        } finally {
            setLoading(false);
            setRefreshing(false);
        }
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, []);

    useEffect(() => { fetchQueue(); }, [fetchQueue]);

    const moderate = async (kind, id, approved, note) => {
        setProcessingKey(`${kind}-${id}`);
        try {
            const endpoint = kind === 'location'
                ? `/admin/moderation/locations/${id}/moderate`
                : `/admin/moderation/charge-points/${id}/moderate`;

            const response = await api.patch(endpoint, { approved, note });
            if (response.data?.success) {
                toast.success(approved ? 'Approved' : 'Rejected', approved
                    ? 'It is now eligible for the public feed.'
                    : 'The operator can see your note and resubmit.');
                await fetchQueue();
            }
        } catch (error) {
            toastApiError(toast, error, 'That action could not be completed.');
        } finally {
            setProcessingKey(null);
        }
    };

    const confirmReject = async (event) => {
        event.preventDefault();
        if (!rejectNote.trim()) return;
        setSubmittingReject(true);
        await moderate(rejecting.kind, rejecting.id, false, rejectNote.trim());
        setSubmittingReject(false);
        setRejecting(null);
        setRejectNote('');
    };

    const pendingLocations = locations.filter((l) => !l.isApproved).length;
    const pendingChargePoints = chargePoints.filter((c) => !c.isApproved).length;

    return (
        <>
            <PageHeader
                title="Approvals"
                description="New sites and charge points waiting to go onto the public feed."
                icon={ShieldAlert}
                breadcrumbs={[{ label: 'Platform admin' }, { label: 'Approvals' }]}
                meta={
                    !loading && (
                        pendingLocations + pendingChargePoints === 0
                            ? <Badge tone="success" icon={CheckCircle2}>Queue is clear</Badge>
                            : <Badge tone="warning" icon={Clock}>{pendingLocations + pendingChargePoints} waiting</Badge>
                    )
                }
                actions={
                    <Button variant="secondary" icon={RefreshCw} loading={refreshing} onClick={() => { setRefreshing(true); fetchQueue(); }}>
                        Refresh
                    </Button>
                }
            />

            <Card>
                <Tabs
                    value={tab}
                    onChange={setTab}
                    items={[
                        { value: 'locations', label: 'Sites', icon: MapPin, count: locations.length },
                        { value: 'chargePoints', label: 'Charge points', icon: Zap, count: chargePoints.length }
                    ]}
                    className="px-2"
                />

                <div className="card-pad">
                    {loading ? (
                        <LoadingBlock label="Loading the queue" />
                    ) : tab === 'locations' ? (
                        locations.length === 0 ? (
                            <EmptyState
                                icon={CheckCircle2}
                                title="No sites waiting"
                                description="Everything submitted has been reviewed."
                            />
                        ) : (
                            <ul className="space-y-3">
                                {locations.map((loc) => (
                                    <SubmissionCard
                                        key={loc.id}
                                        title={loc.name}
                                        subtitle={[loc.address, loc.postcode].filter(Boolean).join(', ')}
                                        operator={loc.company?.name}
                                        approved={loc.isApproved}
                                        note={loc.rejectionNote}
                                        meta={[
                                            `Submitted ${formatDate(loc.createdAt)}`,
                                            `${loc._count?.chargePoints || 0} charge point${loc._count?.chargePoints === 1 ? '' : 's'}`
                                        ]}
                                        editHref={`/locations/enrich?id=${loc.id}`}
                                        busy={processingKey === `location-${loc.id}`}
                                        onApprove={() => moderate('location', loc.id, true, null)}
                                        onReject={() => { setRejectNote(''); setRejecting({ kind: 'location', id: loc.id, title: loc.name }); }}
                                    />
                                ))}
                            </ul>
                        )
                    ) : (
                        chargePoints.length === 0 ? (
                            <EmptyState
                                icon={CheckCircle2}
                                title="No charge points waiting"
                                description="Everything submitted has been reviewed."
                            />
                        ) : (
                            <ul className="space-y-3">
                                {chargePoints.map((cp) => (
                                    <SubmissionCard
                                        key={cp.id}
                                        title={cp.hardwareId}
                                        mono
                                        subtitle={`At ${cp.location?.name || 'an unlinked site'}`}
                                        operator={cp.location?.company?.name}
                                        approved={cp.isApproved}
                                        note={cp.rejectionNote}
                                        meta={[
                                            cp.connectors?.length
                                                ? cp.connectors.map((c) => `${ocpiLabel(c.standard || c.type)} ${c.maxPowerKw} kW`).join(', ')
                                                : 'No connectors configured'
                                        ]}
                                        busy={processingKey === `cp-${cp.id}`}
                                        onApprove={() => moderate('cp', cp.id, true, null)}
                                        onReject={() => { setRejectNote(''); setRejecting({ kind: 'cp', id: cp.id, title: cp.hardwareId }); }}
                                    />
                                ))}
                            </ul>
                        )
                    )}
                </div>
            </Card>

            <Modal
                open={Boolean(rejecting)}
                onClose={() => setRejecting(null)}
                size="md"
                title={rejecting?.title ? `Reject "${rejecting.title}"?` : 'Reject submission'}
                description="The operator sees your note, so be specific about what they need to change."
                icon={ShieldAlert}
                footer={
                    <>
                        <Button variant="secondary" onClick={() => setRejecting(null)} disabled={submittingReject}>
                            Cancel
                        </Button>
                        <Button
                            variant="danger"
                            onClick={confirmReject}
                            loading={submittingReject}
                            disabled={!rejectNote.trim()}
                        >
                            Reject and notify
                        </Button>
                    </>
                }
            >
                <form onSubmit={confirmReject} className="space-y-4">
                    <Callout tone="neutral" icon={MessageSquare}>
                        This keeps the record in the portal but out of the public feed until it is resubmitted
                        and approved.
                    </Callout>
                    <TextareaField
                        label="Why are you rejecting it?"
                        required
                        rows={4}
                        placeholder="e.g. The map pin is about 400 m from the postcode — please correct the coordinates."
                        value={rejectNote}
                        onChange={setRejectNote}
                    />
                </form>
            </Modal>
        </>
    );
}

function SubmissionCard({ title, subtitle, operator, approved, note, meta = [], editHref, busy, onApprove, onReject, mono = false }) {
    return (
        <li className="rounded-xl border border-ink-200 bg-white p-4 transition-colors hover:border-ink-300">
            <div className="flex flex-col gap-4 md:flex-row md:items-start md:justify-between">
                <div className="min-w-0 space-y-2">
                    <div className="flex flex-wrap items-center gap-2">
                        {operator && <Badge tone="neutral"><Building2 size={11} />{operator}</Badge>}
                        {approved
                            ? <Badge tone="success" icon={CheckCircle2}>On the feed</Badge>
                            : <Badge tone="warning" icon={Clock}>Waiting for approval</Badge>}
                    </div>

                    <div className="min-w-0">
                        <p className={`truncate text-base font-medium text-ink-900 ${mono ? 'font-mono' : ''}`}>{title}</p>
                        {subtitle && <p className="truncate text-sm text-ink-500">{subtitle}</p>}
                    </div>

                    {meta.length > 0 && (
                        <p className="text-xs text-ink-400">{meta.filter(Boolean).join('  ·  ')}</p>
                    )}

                    {note && !approved && (
                        <Callout tone="danger" icon={MessageSquare} title="Previously rejected" className="mt-2">
                            {note}
                        </Callout>
                    )}
                </div>

                <div className="flex shrink-0 items-center gap-2 self-end md:self-center">
                    {editHref && (
                        <Link prefetch={false} href={editHref} className="btn btn-ghost btn-sm">
                            <PencilLine size={13} />
                            Review
                        </Link>
                    )}
                    <Button variant="dangerGhost" size="sm" icon={XCircle} onClick={onReject} disabled={busy}>
                        {approved ? 'Remove from feed' : 'Reject'}
                    </Button>
                    {!approved && (
                        <Button variant="primary" size="sm" icon={CheckCircle2} loading={busy} onClick={onApprove}>
                            Approve
                        </Button>
                    )}
                </div>
            </div>
        </li>
    );
}
