'use client';

import { Suspense, useCallback, useEffect, useState } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import Link from 'next/link';
import {
    AlertTriangle, ArrowLeft, Building2, Compass, MapPin, Plug, PoundSterling,
    Save, ShieldAlert, ShieldCheck, Zap
} from 'lucide-react';

import api from '@/lib/axios';
import { useAuthStore } from '@/store/authStore';
import { useVocabularies, ocpiLabel, ocpiOptions, formatPower } from '@/lib/ocpi';
import {
    Badge, Button, Callout, Card, CardBody, CardHeader, ChipPicker, EmptyState,
    FieldAffordances, LoadingBlock, PageHeader, SelectField, SplitLayout, StatusBadge, TextField,
    ToggleField, useToast, toastApiError
} from '@/components/ui';

const BLANK = {
    hardwareId: '',
    evseUid: '',
    locationId: '',
    status: 'AVAILABLE',
    isApproved: false,
    floorLevel: '',
    physicalReference: '',
    parkingRestrictions: [],
    capabilities: ['REMOTE_START_STOP_CAPABLE'],
    evseLatitude: '',
    evseLongitude: ''
};

function ChargePointEdit() {
    const router = useRouter();
    const searchParams = useSearchParams();
    const toast = useToast();
    const { user } = useAuthStore();
    const { vocab } = useVocabularies();

    const id = (searchParams.get('id') || '').trim();
    const isEdit = Boolean(id);
    const isSuperAdmin = user?.role === 'SUPER_ADMIN';

    const [loading, setLoading] = useState(true);
    const [saving, setSaving] = useState(false);
    const [notFound, setNotFound] = useState(false);
    const [locations, setLocations] = useState([]);
    const [connectors, setConnectors] = useState([]);
    const [idSuggestion, setIdSuggestion] = useState(null);
    const [form, setForm] = useState(BLANK);
    // Whether the record ARRIVED without coordinates. Derived from the loaded
    // record, not from `form`, so a non-super-admin typing the first digit
    // doesn't lock the field under their own cursor.
    const [coordsWereEmpty, setCoordsWereEmpty] = useState(true);

    const set = (patch) => setForm((f) => ({ ...f, ...patch }));

    // What a host may change here mirrors what PATCH
    // /open-data/location/:id/metadata already accepts from them, so the same
    // unit answers the same way whether it is opened from this screen or from
    // the site editor:
    //
    //   host-editable - status, floor level, bay number, capabilities,
    //                   parking restrictions
    //   Super Admin   - EVSE ID, site, internal reference, approval
    //   coordinates   - host may set them only while they are still missing;
    //                   moving an existing pin stays a Super Admin decision
    //
    // `readOnly` therefore names the Super-Admin-only group, not the whole form.
    const readOnly = !isSuperAdmin;
    const coordsLocked = readOnly && !coordsWereEmpty;
    const LOCK_REASON = 'Only a platform administrator can change this.';

    const load = useCallback(async () => {
        try {
            const [locResult, cpResult] = await Promise.allSettled([
                api.get('/locations'),
                isEdit ? api.get(`/charge-points/${id}`) : Promise.resolve(null)
            ]);

            if (locResult.status === 'fulfilled' && locResult.value.data?.success) {
                setLocations(locResult.value.data.data);
            }

            if (!isEdit) {
                const only = locResult.status === 'fulfilled' ? locResult.value.data?.data : [];
                setForm({ ...BLANK, locationId: only?.length === 1 ? String(only[0].id) : '' });
                return;
            }

            if (cpResult.status === 'rejected') {
                if (cpResult.reason?.response?.status === 404) setNotFound(true);
                else toastApiError(toast, cpResult.reason, 'Could not load this charge point.');
                return;
            }

            const cp = cpResult.value.data?.data;
            setConnectors(cp.connectors || []);
            setCoordsWereEmpty(
                (cp.evseLatitude ?? '') === '' || (cp.evseLongitude ?? '') === ''
            );
            setForm({
                hardwareId: cp.hardwareId || '',
                evseUid: cp.evseUid || '',
                locationId: cp.locationId ? String(cp.locationId) : '',
                status: cp.status || 'UNKNOWN',
                isApproved: Boolean(cp.isApproved),
                floorLevel: cp.floorLevel || '',
                physicalReference: cp.physicalReference || '',
                parkingRestrictions: cp.parkingRestrictions || [],
                capabilities: cp.capabilities || [],
                evseLatitude: cp.evseLatitude ?? '',
                evseLongitude: cp.evseLongitude ?? '',
                publishedEvseId: cp.publishedEvseId
            });
        } finally {
            setLoading(false);
        }
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [id, isEdit]);

    useEffect(() => { load(); }, [load]);

    const save = async (event) => {
        event.preventDefault();
        setSaving(true);
        setIdSuggestion(null);

        const payload = {
            hardwareId: form.hardwareId,
            evseUid: form.evseUid || null,
            locationId: form.locationId,
            status: form.status,
            floorLevel: form.floorLevel || null,
            physicalReference: form.physicalReference || null,
            parkingRestrictions: form.parkingRestrictions,
            capabilities: form.capabilities,
            evseLatitude: form.evseLatitude === '' ? undefined : form.evseLatitude,
            evseLongitude: form.evseLongitude === '' ? undefined : form.evseLongitude,
            ...(isSuperAdmin && isEdit && { isApproved: form.isApproved })
        };

        try {
            if (isEdit) {
                await api.put(`/charge-points/${id}`, payload);
                toast.success('Saved', 'Your changes are live on the feed.');
                await load();
            } else {
                const created = await api.post('/charge-points', payload);
                toast.success('Charge point added');
                router.push(`/charge-points/view?id=${created.data?.data?.id ?? ''}`);
            }
        } catch (error) {
            const suggestion = error.response?.data?.details?.suggestion;
            if (suggestion) setIdSuggestion(suggestion);
            toastApiError(toast, error, 'Could not save that charge point.');
        } finally {
            setSaving(false);
        }
    };

    if (loading) return <LoadingBlock label={isEdit ? 'Opening charge point' : 'Preparing the form'} />;

    // Create mode is Super Admin only. The list page hides the button, but the
    // URL is still reachable by hand, so the gate lives here too. This is a
    // usability guard, not a security boundary - the backend is the authority.
    if (!isEdit && !isSuperAdmin) {
        return (
            <EmptyState
                icon={ShieldAlert}
                title="Only a platform administrator can add charge points"
                description="New units arrive through a partner sync, or a platform administrator registers them for you. You can still open the ones you already have and set their on-site details."
                action={
                    <Button variant="primary" icon={ArrowLeft} onClick={() => router.push('/charge-points')}>
                        Back to charge points
                    </Button>
                }
                className="py-24"
            />
        );
    }

    if (notFound) {
        return (
            <EmptyState
                icon={AlertTriangle}
                title="Charge point not found"
                description={`No charge point with the reference ${id}.`}
                action={
                    <Button variant="primary" icon={ArrowLeft} onClick={() => router.push('/charge-points')}>
                        Back to charge points
                    </Button>
                }
                className="py-24"
            />
        );
    }

    const paymentCapabilities = vocab.payment_capabilities || [];
    const declaresPayment = form.capabilities.some((c) => paymentCapabilities.includes(c));
    const liveMismatch = form.publishedEvseId && form.hardwareId === form.publishedEvseId ? null : form.publishedEvseId;
    const site = locations.find((l) => String(l.id) === String(form.locationId));

    return (
        <form onSubmit={save}>
            <PageHeader
                title={isEdit ? form.hardwareId || 'Edit charge point' : 'Add a charge point'}
                description={!isEdit
                    ? 'Register a charging unit at one of your sites.'
                    : 'Changes appear on the public feed as soon as you save.'}
                icon={Zap}
                breadcrumbs={[
                    { label: 'Charge points', href: '/charge-points' },
                    { label: isEdit ? 'Edit' : 'Add' }
                ]}
                meta={isEdit && (
                    <>
                        <StatusBadge status={form.status} />
                        {site && <Badge tone="neutral"><MapPin size={12} />{site.name}</Badge>}
                    </>
                )}
                actions={
                    <>
                        <Button type="button" variant="ghost" icon={ArrowLeft} onClick={() => router.push('/charge-points')}>
                            Back
                        </Button>
                        {isEdit && (
                            <Link prefetch={false} href={`/charge-points/view?id=${id}`} className="btn btn-secondary">
                                View
                            </Link>
                        )}
                        <Button type="submit" variant="primary" icon={Save} loading={saving}>
                            {isEdit ? 'Save changes' : 'Add charge point'}
                        </Button>
                    </>
                }
            />

            <FieldAffordances enabled={readOnly}>
            <SplitLayout
                aside={
                    <>
                        <Card>
                            <CardHeader title="How this publishes" subtitle="What a data consumer will see." icon={Plug} />
                            <CardBody className="space-y-3">
                                <div className="min-w-0">
                                    <p className="text-xs font-medium text-ink-500">evse_id</p>
                                    <code className="mt-1 block break-all rounded-lg bg-ink-50 px-2.5 py-1.5 font-mono text-xs leading-relaxed text-ink-900">
                                        {liveMismatch || form.hardwareId || '—'}
                                    </code>
                                </div>
                                {liveMismatch && (
                                    /* Both IDs are long unbroken tokens, so they go on their
                                       own lines rather than inline in a sentence - inline
                                       they overrun the callout and collide with the text. */
                                    <Callout tone="danger" icon={AlertTriangle} title="Stored ID differs from what's published">
                                        <p className="text-xs">You have stored:</p>
                                        <code className="mt-1 block break-all rounded bg-white/70 px-2 py-1 font-mono text-[11px] leading-relaxed">
                                            {form.hardwareId}
                                        </code>
                                        <p className="mt-2 text-xs">The feed rewrites it to:</p>
                                        <code className="mt-1 block break-all rounded bg-white/70 px-2 py-1 font-mono text-[11px] leading-relaxed">
                                            {liveMismatch}
                                        </code>
                                        <p className="mt-2 text-xs">
                                            The stored value isn&apos;t eMI3 format. Rename it so the two agree.
                                        </p>
                                    </Callout>
                                )}
                                {!declaresPayment && (
                                    <Callout tone="warning" icon={PoundSterling} title="No payment method yet">
                                        The PCPR 2023 expects payment method as reference data.
                                    </Callout>
                                )}
                            </CardBody>
                        </Card>

                        {isEdit && connectors.length > 0 && (
                            <Card>
                                <CardHeader title="Connectors" subtitle="Edited from the Connectors screen." icon={Plug} />
                                <CardBody>
                                    <ul className="space-y-2">
                                        {connectors.map((conn) => (
                                            <li key={conn.id} className="flex items-center justify-between gap-2 text-sm">
                                                <span className="truncate text-ink-700">{ocpiLabel(conn.standard)}</span>
                                                <Badge tone="neutral">{formatPower(conn.maxElectricPower)}</Badge>
                                            </li>
                                        ))}
                                    </ul>
                                    <Link prefetch={false} href="/connectors" className="mt-3 inline-block link text-xs">
                                        Manage connectors
                                    </Link>
                                </CardBody>
                            </Card>
                        )}
                    </>
                }
            >
                {readOnly && (
                    <Callout
                        tone="neutral"
                        icon={ShieldAlert}
                        title="A few fields are set by an administrator"
                        className="mb-5"
                    >
                        {coordsWereEmpty
                            ? 'You can change how this unit presents itself — status, location on site, capabilities and parking. Its EVSE ID, which site it belongs to and its approval are set by a platform administrator. This unit has no coordinates yet, so you can supply those too.'
                            : 'You can change how this unit presents itself — status, location on site, capabilities and parking. Its EVSE ID, which site it belongs to, its coordinates and its approval are set by a platform administrator.'}
                    </Callout>
                )}

                <Card>
                    <CardHeader title="Identity" subtitle="How this unit is named and where it lives." icon={Zap} />
                    <CardBody className="space-y-5">
                        <TextField
                            label="EVSE ID"
                            required
                            locked={readOnly}
                            lockReason={LOCK_REASON}
                            hint="The eMI3 identifier published to data consumers. Letters, digits and * only — e.g. GB*ABC*E12345."
                            value={form.hardwareId}
                            onChange={(v) => set({ hardwareId: v })}
                            inputClassName="font-mono"
                            placeholder="GB*ABC*E12345"
                            error={idSuggestion ? 'That ID is not in the required format.' : undefined}
                        />

                        {idSuggestion && !readOnly && (
                            <Callout
                                tone="warning"
                                icon={AlertTriangle}
                                title="Suggested ID"
                                action={
                                    <Button type="button" variant="secondary" size="sm" onClick={() => set({ hardwareId: idSuggestion })}>
                                        Use this
                                    </Button>
                                }
                            >
                                <code className="font-mono text-xs">{idSuggestion}</code>
                            </Callout>
                        )}

                        <div className="grid gap-4 sm:grid-cols-2">
                            <SelectField
                                label="Site"
                                required
                                locked={readOnly}
                                lockReason={LOCK_REASON}
                                hint="Which of your sites this unit stands at."
                                value={form.locationId}
                                onChange={(v) => set({ locationId: v })}
                                options={locations.map((loc) => ({
                                    value: String(loc.id),
                                    label: `${loc.name}${loc.postcode ? ` (${loc.postcode})` : ''}`
                                }))}
                                placeholder="Choose a site"
                            />
                            <SelectField
                                label="Status"
                                required
                                hint="What a driver would find right now."
                                value={form.status}
                                onChange={(v) => set({ status: v })}
                                options={ocpiOptions(vocab.evse_status || [])}
                            />
                            <TextField
                                label="Internal reference"
                                locked={readOnly}
                                lockReason={LOCK_REASON}
                                placeholder="e.g. CP-HULL-004"
                                hint="Your own ID for this unit. Optional."
                                value={form.evseUid}
                                onChange={(v) => set({ evseUid: v })}
                                inputClassName="font-mono"
                            />
                        </div>
                    </CardBody>
                </Card>

                <Card>
                    <CardHeader title="Finding it on site" subtitle="What helps a driver walk straight to the bay." icon={Compass} />
                    <CardBody>
                        <div className="grid gap-4 sm:grid-cols-2">
                            <TextField
                                label="Floor or level"
                                placeholder="e.g. -1"
                                hint="Short code, 4 characters. e.g. -1, G, L2."
                                value={form.floorLevel}
                                onChange={(v) => set({ floorLevel: v.slice(0, 4) })}
                                maxLength={4}
                            />
                            <TextField
                                label="Bay number"
                                placeholder="e.g. 14"
                                hint="The number painted on the bay. Optional."
                                value={form.physicalReference}
                                onChange={(v) => set({ physicalReference: v.slice(0, 16) })}
                                maxLength={16}
                            />
                            <TextField
                                label="Latitude override"
                                locked={coordsLocked}
                                lockReason={LOCK_REASON}
                                placeholder="53.738360"
                                hint="Only if this unit sits away from the site pin."
                                type="number"
                                step="0.000001"
                                value={form.evseLatitude}
                                onChange={(v) => set({ evseLatitude: v })}
                                inputClassName="font-mono"
                            />
                            <TextField
                                label="Longitude override"
                                locked={coordsLocked}
                                lockReason={LOCK_REASON}
                                placeholder="-0.338320"
                                type="number"
                                step="0.000001"
                                value={form.evseLongitude}
                                onChange={(v) => set({ evseLongitude: v })}
                                inputClassName="font-mono"
                            />
                        </div>
                    </CardBody>
                </Card>

                <Card>
                    <CardHeader
                        title="Capabilities and access"
                        subtitle="Pick from the OCPI list — anything else is left out of the feed."
                        icon={ShieldCheck}
                    />
                    <CardBody className="space-y-5">
                        <ChipPicker
                            label="How can a driver use and pay at this unit?"
                            hint={declaresPayment
                                ? undefined
                                : 'No payment method selected yet — the PCPR 2023 expects this as reference data.'}
                            value={form.capabilities}
                            onChange={(capabilities) => set({ capabilities })}
                            options={vocab.capabilities || []}
                            labelFor={ocpiLabel}
                        />

                        <ChipPicker
                            label="Parking restrictions"
                            hint="Who may park in these bays. Leave empty if anyone can."
                            value={form.parkingRestrictions}
                            onChange={(parkingRestrictions) => set({ parkingRestrictions })}
                            options={vocab.parking_restrictions || []}
                            labelFor={ocpiLabel}
                            emptyText="No restrictions"
                        />
                    </CardBody>
                </Card>

                {isEdit && isSuperAdmin && (
                    <Card>
                        <CardHeader title="Moderation" subtitle="Super Admin only." icon={Building2} />
                        <CardBody>
                            <ToggleField
                                label="Approved for the public feed"
                                hint={form.isApproved
                                    ? 'This unit appears in the feed under its site.'
                                    : 'Held in the moderation queue and left out of the feed.'}
                                checked={form.isApproved}
                                onChange={(v) => set({ isApproved: v })}
                            />
                        </CardBody>
                    </Card>
                )}

                <div className="flex justify-end gap-2">
                    <Button type="button" variant="secondary" onClick={() => router.push('/charge-points')}>
                        Cancel
                    </Button>
                    <Button type="submit" variant="primary" icon={Save} loading={saving}>
                        {isEdit ? 'Save changes' : 'Add charge point'}
                    </Button>
                </div>
            </SplitLayout>
            </FieldAffordances>
        </form>
    );
}

export default function ChargePointEditPage() {
    return (
        <Suspense fallback={<LoadingBlock label="Loading" />}>
            <ChargePointEdit />
        </Suspense>
    );
}
