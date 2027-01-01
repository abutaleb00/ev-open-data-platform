'use client';

import { Suspense, useCallback, useEffect, useState } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import Link from 'next/link';
import {
    AlertTriangle, ArrowLeft, ExternalLink, MapPin, Plug, PoundSterling, Save, ShieldAlert, Zap
} from 'lucide-react';

import api from '@/lib/axios';
import { useAuthStore } from '@/store/authStore';
import { useVocabularies, ocpiLabel, ocpiOptions, formatPower } from '@/lib/ocpi';
import {
    Badge, Button, Callout, Card, CardBody, CardHeader, EmptyState, LoadingBlock,
    PageHeader, SelectField, SplitLayout, StatusBadge, TextField,
    useToast, toastApiError
} from '@/components/ui';

/**
 * Presets for the connector types actually installed in the UK. Picking one
 * fills in standard, format, power type, voltage and amperage together, because
 * those five are not independent — a Type 2 socket is not a 400 V DC device,
 * and entering them one by one is how inconsistent combinations happen.
 */
const PRESETS = [
    { key: 'TYPE_2_AC', label: 'Type 2 socket (AC, up to 22 kW)', values: { standard: 'IEC_62196_T2', format: 'SOCKET', powerType: 'AC_3_PHASE', voltage: '230', amperage: '32', maxPowerKw: '22' } },
    { key: 'TYPE_2_AC_SINGLE', label: 'Type 2 socket (AC single-phase, 7 kW)', values: { standard: 'IEC_62196_T2', format: 'SOCKET', powerType: 'AC_1_PHASE', voltage: '230', amperage: '32', maxPowerKw: '7.4' } },
    { key: 'CCS', label: 'CCS tethered (DC rapid, 50 kW)', values: { standard: 'IEC_62196_T2_COMBO', format: 'CABLE', powerType: 'DC', voltage: '400', amperage: '125', maxPowerKw: '50' } },
    { key: 'CCS_ULTRA', label: 'CCS tethered (DC ultra-rapid, 150 kW)', values: { standard: 'IEC_62196_T2_COMBO', format: 'CABLE', powerType: 'DC', voltage: '920', amperage: '200', maxPowerKw: '150' } },
    { key: 'CHADEMO', label: 'CHAdeMO tethered (DC, 50 kW)', values: { standard: 'CHADEMO', format: 'CABLE', powerType: 'DC', voltage: '400', amperage: '125', maxPowerKw: '50' } },
    { key: 'UK_3_PIN', label: 'UK 3-pin socket (slow, 3 kW)', values: { standard: 'DOMESTIC_G', format: 'SOCKET', powerType: 'AC_1_PHASE', voltage: '230', amperage: '13', maxPowerKw: '3' } }
];

const BLANK = {
    chargePointId: '',
    connectorUid: '',
    status: 'AVAILABLE',
    standard: 'IEC_62196_T2',
    format: 'SOCKET',
    powerType: 'AC_3_PHASE',
    voltage: '230',
    amperage: '32',
    maxPowerKw: '22',
    tariffId: '',
    termsAndConditions: ''
};

function ConnectorEdit() {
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
    const [chargePoints, setChargePoints] = useState([]);
    const [tariffs, setTariffs] = useState([]);
    const [context, setContext] = useState(null);
    const [form, setForm] = useState(BLANK);

    const set = (patch) => setForm((f) => ({ ...f, ...patch }));

    const load = useCallback(async () => {
        try {
            const [cpResult, tariffResult, connResult] = await Promise.allSettled([
                api.get('/charge-points'),
                api.get('/tariffs'),
                isEdit ? api.get(`/connectors/${id}`) : Promise.resolve(null)
            ]);

            if (cpResult.status === 'fulfilled' && cpResult.value.data?.success) setChargePoints(cpResult.value.data.data);
            if (tariffResult.status === 'fulfilled' && tariffResult.value.data?.success) setTariffs(tariffResult.value.data.data);

            if (!isEdit) {
                const cps = cpResult.status === 'fulfilled' ? cpResult.value.data?.data : [];
                const preselect = searchParams.get('chargePointId') || (cps?.length === 1 ? String(cps[0].id) : '');
                setForm({ ...BLANK, chargePointId: preselect });
                return;
            }

            if (connResult.status === 'rejected') {
                if (connResult.reason?.response?.status === 404) setNotFound(true);
                else toastApiError(toast, connResult.reason, 'Could not load this connector.');
                return;
            }

            const conn = connResult.value.data?.data;
            setContext(conn);
            setForm({
                chargePointId: conn.chargePointId ? String(conn.chargePointId) : '',
                connectorUid: conn.connectorUid || '',
                status: conn.status || 'AVAILABLE',
                standard: conn.standard,
                format: conn.format,
                powerType: conn.powerType,
                voltage: String(conn.maxVoltage ?? 230),
                amperage: String(conn.maxAmperage ?? 32),
                maxPowerKw: String(conn.storedMaxPowerKw ?? ''),
                tariffId: conn.tariffId ? String(conn.tariffId) : '',
                termsAndConditions: conn.termsAndConditions || ''
            });
        } finally {
            setLoading(false);
        }
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [id, isEdit]);

    useEffect(() => { load(); }, [load]);

    const applyPreset = (key) => {
        const preset = PRESETS.find((p) => p.key === key);
        if (preset) set(preset.values);
    };

    const save = async (event) => {
        event.preventDefault();
        setSaving(true);

        const payload = {
            chargePointId: form.chargePointId ? parseInt(form.chargePointId, 10) : undefined,
            connectorUid: form.connectorUid || null,
            status: form.status,
            standard: form.standard,
            format: form.format,
            powerType: form.powerType,
            voltage: parseInt(form.voltage, 10),
            amperage: parseInt(form.amperage, 10),
            maxPowerKw: parseFloat(form.maxPowerKw),
            tariffId: form.tariffId ? parseInt(form.tariffId, 10) : null,
            termsAndConditions: form.termsAndConditions || null
        };

        try {
            if (isEdit) {
                await api.put(`/connectors/${id}`, payload);
                toast.success('Saved', 'Your changes are live on the feed.');
                await load();
            } else {
                const created = await api.post('/connectors', payload);
                toast.success('Connector added');
                router.push(`/connectors/view?id=${created.data?.data?.id ?? ''}`);
            }
        } catch (error) {
            toastApiError(toast, error, 'Could not save that connector.');
        } finally {
            setSaving(false);
        }
    };

    if (loading) return <LoadingBlock label={isEdit ? 'Opening connector' : 'Preparing the form'} />;

    // Create mode is Super Admin only. The list page hides the button, but the
    // URL is still reachable by hand, so the gate lives here too. This is a
    // usability guard, not a security boundary - the backend is the authority.
    if (!isEdit && !isSuperAdmin) {
        return (
            <EmptyState
                icon={ShieldAlert}
                title="Only a platform administrator can add connectors"
                description="New connectors arrive through a partner sync, or a platform administrator registers them for you. You can still edit the ones you already have."
                action={
                    <Button variant="primary" icon={ArrowLeft} onClick={() => router.push('/connectors')}>
                        Back to connectors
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
                title="Connector not found"
                description={`No connector with the reference ${id}.`}
                action={
                    <Button variant="primary" icon={ArrowLeft} onClick={() => router.push('/connectors')}>
                        Back to connectors
                    </Button>
                }
                className="py-24"
            />
        );
    }

    // Live preview of what the numbers imply, before saving.
    const phases = form.powerType === 'AC_3_PHASE' ? 3 : form.powerType?.startsWith('AC_2') ? 2 : 1;
    const derivedKw = (Number(form.voltage) * Number(form.amperage) * phases) / 1000;
    const enteredKw = Number(form.maxPowerKw);
    const powerMismatch =
        Number.isFinite(derivedKw) && Number.isFinite(enteredKw) && enteredKw > 0 && derivedKw > 0 &&
        (enteredKw / derivedKw > 2 || enteredKw / derivedKw < 0.5);

    const linkedTariff = tariffs.find((t) => String(t.id) === String(form.tariffId));
    const selectedCp = chargePoints.find((cp) => String(cp.id) === String(form.chargePointId));

    return (
        <form onSubmit={save}>
            <PageHeader
                title={isEdit ? `${ocpiLabel(form.standard)}` : 'Add a connector'}
                description={isEdit
                    ? `On ${context?.chargePoint?.hardwareId || 'this charge point'} — changes appear on the public feed as soon as you save.`
                    : 'Start from a preset, then adjust if your hardware differs.'}
                icon={Plug}
                breadcrumbs={[{ label: 'Connectors', href: '/connectors' }, { label: isEdit ? 'Edit' : 'Add' }]}
                meta={isEdit && (
                    <>
                        <StatusBadge status={form.status} />
                        <code className="kbd-mono">{form.connectorUid || `#${id}`}</code>
                        {selectedCp && <Badge tone="neutral"><Zap size={12} />{selectedCp.hardwareId}</Badge>}
                    </>
                )}
                actions={
                    <>
                        <Button type="button" variant="ghost" icon={ArrowLeft} onClick={() => router.push('/connectors')}>
                            Back
                        </Button>
                        {isEdit && (
                            <Link prefetch={false} href={`/connectors/view?id=${id}`} className="btn btn-secondary">
                                View
                            </Link>
                        )}
                        <Button type="submit" variant="primary" icon={Save} loading={saving}>
                            {isEdit ? 'Save changes' : 'Add connector'}
                        </Button>
                    </>
                }
            />

            <SplitLayout
                aside={
                    <>
                        <Card>
                            <CardHeader title="How this publishes" subtitle="What a data consumer receives." icon={Plug} />
                            <CardBody>
                                <dl className="space-y-2.5 text-sm">
                                    <Line label="standard" value={<code className="kbd-mono">{form.standard}</code>} />
                                    <Line label="power_type" value={<code className="kbd-mono">{form.powerType}</code>} />
                                    <Line label="max_voltage" value={`${form.voltage} V`} />
                                    <Line label="max_amperage" value={`${form.amperage} A`} />
                                    <Line
                                        label="max_electric_power"
                                        value={powerMismatch
                                            ? <span className="text-orange-700">{formatPower(derivedKw * 1000)}</span>
                                            : formatPower(enteredKw * 1000)}
                                    />
                                    <Line
                                        label="tariff_ids"
                                        value={linkedTariff
                                            ? <code className="kbd-mono">{linkedTariff.tariffUid || `tariff_${linkedTariff.id}`}</code>
                                            : <span className="text-orange-700">none</span>}
                                    />
                                </dl>
                            </CardBody>
                        </Card>

                        {isEdit && context && !context.canDelete && (
                            <Callout tone="neutral" icon={AlertTriangle} title="Has charging history">
                                {context.sessionCount} recorded session{context.sessionCount === 1 ? '' : 's'}. You can
                                edit this connector, but it cannot be deleted.
                            </Callout>
                        )}

                        {isEdit && context?.locationId && (
                            <Card>
                                <CardHeader title="Where it sits" icon={MapPin} />
                                <CardBody className="space-y-1.5">
                                    <Link prefetch={false} href={`/charge-points/view?id=${context.chargePointId}`} className="block link text-xs">
                                        View the charge point
                                    </Link>
                                    <Link prefetch={false} href={`/locations/view?id=${context.locationId}`} className="block link text-xs">
                                        View the site
                                    </Link>
                                </CardBody>
                            </Card>
                        )}
                    </>
                }
            >
                {!isEdit && (
                    <Card>
                        <CardHeader title="Start from a preset" subtitle="Fills in the electrical details below. You can still change them." icon={Zap} />
                        <CardBody>
                            <SelectField
                                label="What kind of connector is this?"
                                value=""
                                onChange={applyPreset}
                                options={PRESETS.map((p) => ({ value: p.key, label: p.label }))}
                                placeholder="Choose a common type"
                            />
                        </CardBody>
                    </Card>
                )}

                <Card>
                    <CardHeader title="Placement" subtitle="Which unit this plug belongs to." icon={Zap} />
                    <CardBody>
                        <div className="grid gap-4 sm:grid-cols-2">
                            <SelectField
                                label="Charge point"
                                required
                                value={form.chargePointId}
                                onChange={(v) => set({ chargePointId: v })}
                                options={chargePoints.map((cp) => ({
                                    value: String(cp.id),
                                    label: `${cp.hardwareId} — ${cp.locationName}`
                                }))}
                                placeholder="Choose a charge point"
                                locked={isEdit}
                                lockReason="A connector can't be moved between charge points."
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
                                className="sm:col-span-2"
                                label="Internal reference"
                                placeholder="e.g. GBEV0667A"
                                hint="Your own ID for this plug. Optional."
                                value={form.connectorUid}
                                onChange={(v) => set({ connectorUid: v })}
                                inputClassName="font-mono"
                            />
                        </div>
                    </CardBody>
                </Card>

                <Card>
                    <CardHeader
                        title="Electrical specification"
                        subtitle="These five values are related — the feed cross-checks them against each other."
                        icon={Zap}
                    />
                    <CardBody className="space-y-5">
                        <div className="grid gap-4 sm:grid-cols-2">
                            <SelectField
                                label="Socket type"
                                required
                                value={form.standard}
                                onChange={(v) => set({ standard: v })}
                                options={ocpiOptions(vocab.connector_standards || [])}
                            />
                            <SelectField
                                label="Cable or socket"
                                required
                                hint="Tethered means the cable is attached to the unit."
                                value={form.format}
                                onChange={(v) => set({ format: v })}
                                options={ocpiOptions(vocab.connector_formats || [])}
                            />
                            <SelectField
                                label="Supply type"
                                required
                                value={form.powerType}
                                onChange={(v) => set({ powerType: v })}
                                options={ocpiOptions(vocab.power_types || [])}
                            />
                            <TextField
                                label="Maximum power"
                                placeholder="22"
                                required
                                type="number"
                                step="0.1"
                                hint="In kilowatts — 22, not 22000."
                                value={form.maxPowerKw}
                                onChange={(v) => set({ maxPowerKw: v })}
                            />
                            <TextField
                                label="Voltage"
                                placeholder="230"
                                required
                                type="number"
                                hint={form.powerType === 'AC_3_PHASE'
                                    ? 'Line to neutral — 230 V for a UK 400 V three-phase supply.'
                                    : 'Nominal supply voltage.'}
                                value={form.voltage}
                                onChange={(v) => set({ voltage: v })}
                            />
                            <TextField
                                label="Current"
                                placeholder="32"
                                required
                                type="number"
                                hint="Maximum amps per phase."
                                value={form.amperage}
                                onChange={(v) => set({ amperage: v })}
                            />
                        </div>

                        {powerMismatch && (
                            <Callout
                                tone="warning"
                                icon={AlertTriangle}
                                title="That power rating doesn't match the voltage and current"
                                action={
                                    <Button type="button" variant="secondary" size="sm" onClick={() => set({ maxPowerKw: derivedKw.toFixed(1) })}>
                                        Use {derivedKw.toFixed(1)} kW
                                    </Button>
                                }
                            >
                                {form.voltage} V × {form.amperage} A × {phases} phase{phases === 1 ? '' : 's'} is about{' '}
                                {derivedKw.toFixed(1)} kW. Saving as-is, the feed publishes the calculated figure instead.
                            </Callout>
                        )}
                    </CardBody>
                </Card>

                <Card>
                    <CardHeader
                        title="Pricing and terms"
                        subtitle="The PCPR 2023 treats pricing as reference data you have to publish."
                        icon={PoundSterling}
                    />
                    <CardBody>
                        <div className="grid gap-4 sm:grid-cols-2">
                            <SelectField
                                label="Tariff"
                                hint={tariffs.length === 0
                                    ? 'No tariffs set up yet. Without one, this connector publishes no price.'
                                    : 'What a driver pays at this connector.'}
                                value={form.tariffId}
                                onChange={(v) => set({ tariffId: v })}
                                options={tariffs.map((t) => ({
                                    value: String(t.id),
                                    label: `${t.name} — ${t.currency || 'GBP'} ${Number(t.pricePerKwh).toFixed(2)}/kWh`
                                }))}
                                placeholder={tariffs.length === 0 ? 'No tariffs available' : 'No tariff'}
                                disabled={tariffs.length === 0}
                            />
                            <TextField
                                label="Terms and conditions"
                                type="url"
                                hint="Must be a web address, or left blank — free text here is rejected by the feed."
                                placeholder="https://example.com/terms"
                                value={form.termsAndConditions}
                                onChange={(v) => set({ termsAndConditions: v })}
                                error={
                                    form.termsAndConditions && !/^https?:\/\//i.test(form.termsAndConditions)
                                        ? 'Enter a full https:// address, or clear the field.'
                                        : undefined
                                }
                            />
                        </div>

                        {tariffs.length === 0 && (
                            <Callout tone="warning" icon={PoundSterling} className="mt-4" title="No tariffs exist yet">
                                <Link prefetch={false} href="/tariffs" className="link">
                                    Create one <ExternalLink size={11} className="inline" />
                                </Link>{' '}
                                so your connectors can publish a price.
                            </Callout>
                        )}
                    </CardBody>
                </Card>

                <div className="flex justify-end gap-2">
                    <Button type="button" variant="secondary" onClick={() => router.push('/connectors')}>
                        Cancel
                    </Button>
                    <Button type="submit" variant="primary" icon={Save} loading={saving}>
                        {isEdit ? 'Save changes' : 'Add connector'}
                    </Button>
                </div>
            </SplitLayout>
        </form>
    );
}

function Line({ label, value }) {
    return (
        <div className="flex items-center justify-between gap-3">
            <dt className="font-mono text-xs text-ink-500">{label}</dt>
            <dd className="min-w-0 truncate text-right">{value}</dd>
        </div>
    );
}

export default function ConnectorEditPage() {
    return (
        <Suspense fallback={<LoadingBlock label="Loading" />}>
            <ConnectorEdit />
        </Suspense>
    );
}
