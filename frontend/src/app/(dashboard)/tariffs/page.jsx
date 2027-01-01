'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import {
    Building2, Check, CheckCircle2, Clock, Copy, Eye, Layers, MapPin, PencilLine,
    Plug, Plus, PoundSterling, Trash2
} from 'lucide-react';

import api from '@/lib/axios';
import { useAuthStore } from '@/store/authStore';
import { ocpiLabel, formatPower } from '@/lib/ocpi';
import {
    Badge, Button, Callout, Card, ConfirmDialog, DataTable, EmptyState, LoadingBlock,
    Modal, PageHeader, SearchInput, SelectField, StatGrid, StatTile, StatusBadge,
    TextField, ToggleField, Toolbar, useToast, toastApiError
} from '@/components/ui';

/* ==========================================================================
   OCPI tariff element <-> editable row
   ========================================================================== */

const DAYS = ['MONDAY', 'TUESDAY', 'WEDNESDAY', 'THURSDAY', 'FRIDAY', 'SATURDAY', 'SUNDAY'];
const TARIFF_TYPES = ['REGULAR', 'AD_HOC_PAYMENT', 'PROFILE_GREEN', 'PROFILE_FAST', 'PROFILE_CHEAP'];

let rowSeq = 0;
const nextKey = () => `row_${++rowSeq}`;

const blankRow = (price = '') => ({
    key: nextKey(), dayOfWeek: '', startTime: '', endTime: '', startDate: '', endDate: '', price, vat: '', stepSize: 1
});

const elementToRow = (element) => {
    const components = Array.isArray(element?.price_components) ? element.price_components : [];
    const energy = components.find((c) => c.type === 'ENERGY') || components[0] || {};
    const restrictions = element?.restrictions || {};

    return {
        key: nextKey(),
        dayOfWeek: restrictions.day_of_week || '',
        startTime: restrictions.start_time || '',
        endTime: restrictions.end_time || '',
        startDate: restrictions.start_date || '',
        endDate: restrictions.end_date || '',
        price: energy.price ?? '',
        vat: energy.vat ?? '',
        stepSize: energy.step_size ?? 1
    };
};

const rowToElement = (row) => {
    const priceComponent = {
        type: 'ENERGY',
        price: parseFloat(row.price) || 0,
        step_size: row.stepSize ? parseInt(row.stepSize, 10) : 1
    };
    if (row.vat !== '' && row.vat !== null && row.vat !== undefined) {
        priceComponent.vat = parseFloat(row.vat);
    }

    const element = { price_components: [priceComponent] };
    const restricted = row.dayOfWeek || row.startTime || row.endTime || row.startDate || row.endDate;

    if (restricted) {
        element.restrictions = {
            start_time: row.startTime || null,
            end_time: row.endTime || null,
            start_date: row.startDate || null,
            end_date: row.endDate || null,
            day_of_week: row.dayOfWeek || null,
            reservation: null
        };
    }

    return element;
};

const emptyForm = (companyId = '') => ({
    name: '',
    pricePerKwh: '',
    currency: 'GBP',
    companyId,
    type: '',
    countryCode: '',
    partyId: '',
    tariffAltUrl: '',
    minPrice: '',
    maxPrice: '',
    rows: [blankRow()]
});

/* ==========================================================================
   Page
   ========================================================================== */

export default function TariffsPage() {
    const { user } = useAuthStore();
    const toast = useToast();
    const isSuperAdmin = user?.role === 'SUPER_ADMIN';

    const [tariffs, setTariffs] = useState([]);
    const [pricedConnectors, setPricedConnectors] = useState(null);
    const [companies, setCompanies] = useState([]);
    const [loading, setLoading] = useState(true);
    const [search, setSearch] = useState('');

    const [editing, setEditing] = useState(null);
    const [viewing, setViewing] = useState(null);
    const [viewDetail, setViewDetail] = useState(null);
    const [viewLoading, setViewLoading] = useState(false);
    const [pendingDelete, setPendingDelete] = useState(null);
    const [submitting, setSubmitting] = useState(false);
    const [deleting, setDeleting] = useState(false);
    const [advanced, setAdvanced] = useState(false);

    const fetchData = useCallback(async () => {
        setLoading(true);
        try {
            const [tariffResult, companyResult] = await Promise.allSettled([
                api.get('/tariffs'),
                api.get('/companies')
            ]);

            if (tariffResult.status === 'fulfilled' && tariffResult.value.data?.success) {
                setTariffs(tariffResult.value.data.data);
                // Distinct priced connectors - can't be derived by summing the
                // per-tariff counts, since one connector may reference several.
                setPricedConnectors(tariffResult.value.data.summary?.pricedConnectors ?? null);
            }
            if (companyResult.status === 'fulfilled' && companyResult.value.data?.success) {
                setCompanies(companyResult.value.data.data);
            }
        } catch (error) {
            toastApiError(toast, error, 'Could not load tariffs.');
        } finally {
            setLoading(false);
        }
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, []);

    useEffect(() => { fetchData(); }, [fetchData]);

    const rows = useMemo(() => {
        const query = search.trim().toLowerCase();
        if (!query) return tariffs;
        return tariffs.filter((t) =>
            [t.name, t.companyName, t.tariffUid, t.type]
                .filter(Boolean)
                .some((value) => String(value).toLowerCase().includes(query))
        );
    }, [tariffs, search]);

    const openEditor = (mode, tariff = null) => {
        // Single gate for every caller, so a new entry point can't open the
        // editor for a host by forgetting the check at its own call site.
        if (!isSuperAdmin) return;

        if (mode === 'edit' && tariff) {
            setEditing({
                mode,
                id: tariff.id,
                data: {
                    name: tariff.name || '',
                    pricePerKwh: tariff.pricePerKwh ?? '',
                    currency: tariff.currency || 'GBP',
                    companyId: tariff.companyId ? String(tariff.companyId) : '',
                    type: tariff.type || '',
                    countryCode: tariff.countryCode || '',
                    partyId: tariff.partyId || '',
                    tariffAltUrl: tariff.tariffAltUrl || '',
                    minPrice: tariff.minPrice ?? '',
                    maxPrice: tariff.maxPrice ?? '',
                    rows: tariff.elements?.length ? tariff.elements.map(elementToRow) : [blankRow(tariff.pricePerKwh)]
                }
            });
            setAdvanced(Boolean(tariff.hasFullOcpiData));
        } else {
            setEditing({
                mode: 'create',
                data: emptyForm(isSuperAdmin ? '' : (user?.companyId ? String(user.companyId) : ''))
            });
            setAdvanced(false);
        }
    };

    const openViewer = (tariff) => {
        setViewing(tariff);
        setViewDetail(null);
        setViewLoading(true);
        api.get(`/tariffs/${tariff.id}`)
            .then((res) => { if (res.data?.success) setViewDetail(res.data.data); })
            .catch(() => setViewDetail({ ...tariff, connectors: [] }))
            .finally(() => setViewLoading(false));
    };

    const save = async (event) => {
        event.preventDefault();
        setSubmitting(true);

        const { mode, id, data } = editing;
        const payload = {
            name: data.name,
            pricePerKwh: data.pricePerKwh,
            currency: data.currency,
            ...(mode === 'create' && { companyId: data.companyId })
        };

        if (advanced) {
            if (data.type) payload.type = data.type;
            if (data.countryCode) payload.country_code = data.countryCode;
            if (data.partyId) payload.party_id = data.partyId;
            if (data.tariffAltUrl) payload.tariff_alt_url = data.tariffAltUrl;
            if (data.minPrice !== '') payload.min_price = parseFloat(data.minPrice);
            if (data.maxPrice !== '') payload.max_price = parseFloat(data.maxPrice);
            payload.elements = data.rows.filter((r) => r.price !== '').map(rowToElement);
        }

        try {
            if (mode === 'create') await api.post('/tariffs', payload);
            else await api.put(`/tariffs/${id}`, payload);

            toast.success(mode === 'create' ? 'Tariff created' : 'Tariff updated');
            setEditing(null);
            fetchData();
        } catch (error) {
            toastApiError(toast, error, 'Could not save that tariff.');
        } finally {
            setSubmitting(false);
        }
    };

    const confirmDelete = async () => {
        setDeleting(true);
        try {
            await api.delete(`/tariffs/${pendingDelete.id}`);
            toast.success('Tariff deleted');
            setPendingDelete(null);
            fetchData();
        } catch (error) {
            toastApiError(toast, error, 'Could not delete that tariff.');
        } finally {
            setDeleting(false);
        }
    };

    const columns = [
        {
            key: 'name',
            header: 'Tariff',
            render: (t) => (
                <div className="min-w-0">
                    <p className="table-cell-strong truncate">{t.name}</p>
                    <p className="truncate font-mono text-xs text-ink-400">{t.tariffUid || `tariff_${t.id}`}</p>
                </div>
            )
        },
        {
            key: 'company',
            header: 'Operator',
            hideBelow: 'lg',
            render: (t) => (
                <span className="flex items-center gap-1.5 truncate text-ink-600">
                    <Building2 size={13} className="shrink-0 text-ink-400" />
                    {t.companyName || '—'}
                </span>
            )
        },
        {
            key: 'price',
            header: 'Rate',
            render: (t) => (
                <span className="text-sm font-medium tabular-nums text-ink-900">
                    {t.currency || 'GBP'} {Number(t.pricePerKwh).toFixed(2)}
                    <span className="ml-1 text-xs font-normal text-ink-500">/kWh</span>
                </span>
            )
        },
        {
            key: 'type',
            header: 'Type',
            hideBelow: 'md',
            render: (t) => (t.type ? <Badge tone="neutral">{ocpiLabel(t.type)}</Badge> : <span className="text-xs text-ink-400">Standard</span>)
        },
        {
            key: 'elements',
            header: 'Price rules',
            align: 'center',
            hideBelow: 'md',
            width: '7rem',
            render: (t) => (
                <Badge tone={t.elements?.length > 1 ? 'brand' : 'neutral'}>
                    <Clock size={11} />
                    {t.elements?.length || 1}
                </Badge>
            )
        },
        {
            key: 'connectors',
            header: 'Connectors',
            align: 'center',
            hideBelow: 'sm',
            width: '7rem',
            render: (t) => {
                const count = t.connectorsCount ?? t.connectors?.length ?? 0;
                return count > 0
                    ? <Badge tone="success"><Plug size={11} />{count}</Badge>
                    : <Badge tone="warning">Unused</Badge>;
            }
        },
        {
            key: 'actions',
            header: '',
            align: 'right',
            width: '8rem',
            render: (t) => (
                <div className="flex items-center justify-end gap-1">
                    <Button variant="ghost" size="sm" icon={Eye} onClick={() => openViewer(t)} aria-label="View" />
                    {/* Creating, editing and deleting a tariff are all Super Admin
                        only. A host reads the price their connectors publish and
                        attaches an existing tariff from the connector screen. */}
                    {isSuperAdmin && (
                        <Button variant="ghost" size="sm" icon={PencilLine} onClick={() => openEditor('edit', t)} aria-label="Edit" />
                    )}
                    {isSuperAdmin && (
                        <Button
                            variant="ghost"
                            size="sm"
                            icon={Trash2}
                            className="text-ink-400 hover:text-rose-600"
                            onClick={() => setPendingDelete(t)}
                            aria-label="Delete"
                        />
                    )}
                </div>
            )
        }
    ];

    const unusedCount = tariffs.filter((t) => (t.connectorsCount ?? t.connectors?.length ?? 0) === 0).length;

    // Counted from the loaded rows so the tiles can't disagree with the table.
    // Price range is the figure that matters on this screen - an operator wants
    // to know the spread they are publishing, not an average nobody pays.
    const summary = useMemo(() => {
        const prices = tariffs
            .map((t) => Number(t.pricePerKwh))
            .filter((p) => Number.isFinite(p) && p > 0);

        const attached = tariffs.length - unusedCount;
        const connectors = tariffs.reduce(
            (sum, t) => sum + (t.connectorsCount ?? t.connectors?.length ?? 0),
            0
        );
        const timed = tariffs.filter((t) => (t.elements?.length ?? 0) > 1).length;
        const currencies = [...new Set(tariffs.map((t) => t.currency || 'GBP'))];

        return {
            total: tariffs.length,
            attached,
            connectors,
            timed,
            currency: currencies.length === 1 ? currencies[0] : null,
            currencyCount: currencies.length,
            min: prices.length ? Math.min(...prices) : null,
            max: prices.length ? Math.max(...prices) : null
        };
    }, [tariffs, unusedCount]);

    return (
        <>
            <PageHeader
                title="Tariffs"
                description="What drivers pay at your connectors, and when each price applies."
                icon={PoundSterling}
                breadcrumbs={[{ label: 'Pricing' }, { label: 'Tariffs' }]}
                meta={!loading && <Badge tone="neutral">{tariffs.length} tariffs</Badge>}
                actions={
                    // Creating is Super Admin only, matching charge points and
                    // connectors. Hidden rather than disabled for everyone else.
                    isSuperAdmin ? (
                        <Button variant="primary" icon={Plus} onClick={() => openEditor('create')}>
                            Create a tariff
                        </Button>
                    ) : null
                }
            />

            <div className="space-y-5">
                {!loading && tariffs.length > 0 && (
                    <StatGrid columns={4}>
                        <StatTile
                            label="Price per kWh"
                            value={
                                summary.min === null ? '—'
                                    : summary.min === summary.max
                                        ? summary.min.toFixed(2)
                                        : `${summary.min.toFixed(2)}–${summary.max.toFixed(2)}`
                            }
                            icon={PoundSterling}
                            tone="brand"
                            hint={summary.currency
                                ? `${summary.currency}${summary.min === summary.max ? '' : ' · cheapest to dearest'}`
                                : `${summary.currencyCount} currencies`}
                        />
                        <StatTile
                            label="Reaching the feed"
                            value={`${summary.attached}/${summary.total}`}
                            icon={CheckCircle2}
                            tone={unusedCount === 0 ? 'success' : 'warning'}
                            hint={unusedCount > 0
                                ? `${unusedCount} attached to nothing`
                                : 'all attached to a connector'}
                        />
                        <StatTile
                            label="Connectors priced"
                            value={pricedConnectors ?? summary.connectors}
                            icon={Plug}
                            tone="neutral"
                            hint="required by the PCPR 2023"
                        />
                        <StatTile
                            label="Time-based rates"
                            value={summary.timed}
                            icon={Clock}
                            tone="neutral"
                            hint={summary.timed > 0
                                ? 'price varies by day or hour'
                                : 'every rate applies at all times'}
                        />
                    </StatGrid>
                )}

                {tariffs.length === 0 && !loading && (
                    <Callout tone="warning" icon={PoundSterling} title="No tariffs yet">
                        Without a tariff, every connector publishes with no price. The Public Charge Point
                        Regulations 2023 treat pricing as reference data you have to publish.
                    </Callout>
                )}

                {unusedCount > 0 && tariffs.length > 0 && (
                    <Callout tone="neutral" icon={Plug} title={`${unusedCount} tariff${unusedCount === 1 ? ' is' : 's are'} not attached to anything`}>
                        A tariff only reaches the feed once a connector is linked to it. Attach them from the
                        Connectors screen or a site&apos;s editor.
                    </Callout>
                )}

                <Card>
                    <Toolbar>
                        <SearchInput
                            value={search}
                            onChange={setSearch}
                            placeholder="Search by name, operator or reference"
                            className="w-full lg:max-w-sm"
                        />
                    </Toolbar>

                    {loading ? (
                        <LoadingBlock label="Loading tariffs" />
                    ) : (
                        <DataTable
                            columns={columns}
                            rows={rows}
                            empty={
                                <EmptyState
                                    icon={PoundSterling}
                                    title={search ? 'Nothing matches that' : 'No tariffs yet'}
                                    description={
                                        search
                                            ? 'Try a different search.'
                                            : isSuperAdmin
                                                ? 'Create one so your connectors publish a price.'
                                                : 'A platform administrator sets tariffs up for you. Once one exists you can attach it to your connectors.'
                                    }
                                    action={isSuperAdmin && !search && (
                                        <Button variant="primary" icon={Plus} onClick={() => openEditor('create')}>
                                            Create a tariff
                                        </Button>
                                    )}
                                />
                            }
                        />
                    )}
                </Card>
            </div>

            <TariffEditor
                state={editing}
                advanced={advanced}
                setAdvanced={setAdvanced}
                onChange={(patch) => setEditing((e) => ({ ...e, data: { ...e.data, ...patch } }))}
                onClose={() => setEditing(null)}
                onSubmit={save}
                submitting={submitting}
                companies={companies}
                isSuperAdmin={isSuperAdmin}
            />

            <TariffViewer
                tariff={viewing}
                detail={viewDetail}
                loading={viewLoading}
                onClose={() => { setViewing(null); setViewDetail(null); }}
                toast={toast}
            />

            <ConfirmDialog
                open={Boolean(pendingDelete)}
                onClose={() => setPendingDelete(null)}
                onConfirm={confirmDelete}
                loading={deleting}
                title="Delete this tariff?"
                confirmLabel="Delete tariff"
                message={
                    <>
                        <p>
                            <span className="font-medium text-ink-900">{pendingDelete?.name}</span> will be deleted.
                        </p>
                        <p className="mt-2">
                            Any connector linked to it stops publishing a price, which leaves those connectors
                            non-compliant until you attach another tariff.
                        </p>
                    </>
                }
            />
        </>
    );
}

/* ==========================================================================
   Editor
   ========================================================================== */

function TariffEditor({ state, advanced, setAdvanced, onChange, onClose, onSubmit, submitting, companies, isSuperAdmin }) {
    if (!state) return null;

    const { mode, data } = state;
    const isEdit = mode === 'edit';

    const updateRow = (key, patch) =>
        onChange({ rows: data.rows.map((row) => (row.key === key ? { ...row, ...patch } : row)) });

    const addRow = () => onChange({ rows: [...data.rows, blankRow(data.pricePerKwh)] });

    const removeRow = (key) =>
        onChange({ rows: data.rows.length > 1 ? data.rows.filter((row) => row.key !== key) : data.rows });

    return (
        <Modal
            open
            onClose={onClose}
            size="lg"
            title={isEdit ? 'Edit tariff' : 'Create a tariff'}
            description="The headline rate is what most drivers see. Add time-of-day rules only if your prices actually vary."
            icon={PoundSterling}
            footer={
                <>
                    <Button variant="secondary" onClick={onClose} disabled={submitting}>Cancel</Button>
                    <Button variant="primary" onClick={onSubmit} loading={submitting}>
                        {isEdit ? 'Save changes' : 'Create tariff'}
                    </Button>
                </>
            }
        >
            <form onSubmit={onSubmit} className="space-y-5">
                <div className="grid gap-4 sm:grid-cols-2">
                    <TextField
                        className="sm:col-span-2"
                        label="Tariff name"
                        placeholder="e.g. Standard rapid"
                        required
                        hint="What you'd call this internally. e.g. “Standard rapid”."
                        value={data.name}
                        onChange={(v) => onChange({ name: v })}
                    />

                    {!isEdit && isSuperAdmin && (
                        <SelectField
                            className="sm:col-span-2"
                            label="Operator"
                            required
                            value={data.companyId}
                            onChange={(v) => onChange({ companyId: v })}
                            options={companies.map((c) => ({ value: String(c.id), label: c.name }))}
                            placeholder="Choose an operator"
                        />
                    )}

                    <TextField
                        label="Price per kWh"
                        placeholder="0.49"
                        required
                        type="number"
                        step="0.01"
                        min="0"
                        hint="The headline rate drivers pay."
                        value={data.pricePerKwh}
                        onChange={(v) => onChange({ pricePerKwh: v })}
                    />
                    <SelectField
                        label="Currency"
                        required
                        value={data.currency}
                        onChange={(v) => onChange({ currency: v })}
                        options={[
                            { value: 'GBP', label: 'GBP — pound sterling' },
                            { value: 'EUR', label: 'EUR — euro' },
                            { value: 'USD', label: 'USD — US dollar' }
                        ]}
                    />
                </div>

                <hr className="divider" />

                <ToggleField
                    label="Prices vary by time of day or date"
                    hint="Turn this on for peak/off-peak pricing, weekend rates or promotional periods."
                    checked={advanced}
                    onChange={setAdvanced}
                />

                {advanced && (
                    <div className="space-y-4 rounded-xl border border-ink-200 bg-ink-50/60 p-4">
                        <div>
                            <p className="section-title mb-1"><Clock size={14} /> Price rules</p>
                            <p className="field-hint">
                                Each row is one price and when it applies. A row with no restrictions is the fallback
                                rate. Leave a field blank to mean &ldquo;any&rdquo;.
                            </p>
                        </div>

                        <div className="space-y-3">
                            {data.rows.map((row, index) => (
                                <div key={row.key} className="rounded-xl border border-ink-200 bg-white p-3.5">
                                    <div className="mb-3 flex items-center justify-between">
                                        <Badge tone="neutral">Rule {index + 1}</Badge>
                                        {data.rows.length > 1 && (
                                            <Button
                                                type="button"
                                                variant="ghost"
                                                size="sm"
                                                icon={Trash2}
                                                className="text-ink-400 hover:text-rose-600"
                                                onClick={() => removeRow(row.key)}
                                                aria-label="Remove rule"
                                            />
                                        )}
                                    </div>

                                    <div className="grid gap-3 sm:grid-cols-3">
                                        <TextField
                                            label="Price per kWh"
                                            placeholder="0.49"
                                            type="number"
                                            step="0.01"
                                            value={row.price}
                                            onChange={(v) => updateRow(row.key, { price: v })}
                                        />
                                        <TextField
                                            label="VAT %"
                                            placeholder="20"
                                            type="number"
                                            step="0.1"
                                            hint="Optional."
                                            value={row.vat}
                                            onChange={(v) => updateRow(row.key, { vat: v })}
                                        />
                                        <SelectField
                                            label="Day"
                                            value={row.dayOfWeek}
                                            onChange={(v) => updateRow(row.key, { dayOfWeek: v || '' })}
                                            options={DAYS.map((d) => ({ value: d, label: ocpiLabel(d) }))}
                                            placeholder="Any day"
                                        />
                                        <TextField
                                            label="From"
                                            type="time"
                                            value={row.startTime}
                                            onChange={(v) => updateRow(row.key, { startTime: v })}
                                        />
                                        <TextField
                                            label="Until"
                                            type="time"
                                            value={row.endTime}
                                            onChange={(v) => updateRow(row.key, { endTime: v })}
                                        />
                                        <TextField
                                            label="Billing step (Wh)"
                                            placeholder="1"
                                            type="number"
                                            hint="Usually 1."
                                            value={row.stepSize}
                                            onChange={(v) => updateRow(row.key, { stepSize: v })}
                                        />
                                    </div>
                                </div>
                            ))}
                        </div>

                        <Button type="button" variant="secondary" size="sm" icon={Plus} onClick={addRow}>
                            Add a price rule
                        </Button>

                        <hr className="divider" />

                        <div className="grid gap-3 sm:grid-cols-2">
                            <SelectField
                                label="Tariff type"
                                hint="How this tariff is offered. Optional."
                                value={data.type}
                                onChange={(v) => onChange({ type: v || '' })}
                                options={TARIFF_TYPES.map((t) => ({ value: t, label: ocpiLabel(t) }))}
                            />
                            <TextField
                                label="Terms page"
                                type="url"
                                hint="Where the full pricing terms are published. Optional."
                                placeholder="https://example.com/pricing"
                                value={data.tariffAltUrl}
                                onChange={(v) => onChange({ tariffAltUrl: v })}
                            />
                            <TextField
                                label="Minimum charge"
                                placeholder="1.00"
                                type="number"
                                step="0.01"
                                hint="Optional."
                                value={data.minPrice}
                                onChange={(v) => onChange({ minPrice: v })}
                            />
                            <TextField
                                label="Maximum charge"
                                placeholder="45.00"
                                type="number"
                                step="0.01"
                                hint="Optional."
                                value={data.maxPrice}
                                onChange={(v) => onChange({ maxPrice: v })}
                            />
                        </div>
                    </div>
                )}
            </form>
        </Modal>
    );
}

/* ==========================================================================
   Viewer
   ========================================================================== */

function TariffViewer({ tariff, detail, loading, onClose, toast }) {
    const [copied, setCopied] = useState(false);

    if (!tariff) return null;

    const record = detail || tariff;
    const publicId = record.tariffUid || `tariff_${record.id}`;

    const copyId = async () => {
        try {
            await navigator.clipboard.writeText(publicId);
            setCopied(true);
            setTimeout(() => setCopied(false), 1500);
        } catch (_) {
            toast.error('Could not copy', 'Your browser blocked clipboard access.');
        }
    };

    return (
        <Modal
            open
            onClose={onClose}
            size="lg"
            title={record.name}
            description={`${record.currency || 'GBP'} ${Number(record.pricePerKwh).toFixed(2)} per kWh`}
            icon={PoundSterling}
            footer={<Button variant="secondary" onClick={onClose}>Close</Button>}
        >
            {loading ? (
                <LoadingBlock label="Loading tariff" />
            ) : (
                <div className="space-y-5">
                    {/* Headline price, branded: this is the one number a driver
                        pays and the one a consumer reads off the feed. */}
                    <div className="overflow-hidden rounded-2xl border border-brand-200 bg-gradient-to-br from-brand-50 to-white p-5">
                        <p className="text-[11px] font-bold uppercase tracking-[0.12em] text-brand-700">
                            What a driver pays
                        </p>
                        <p className="mt-1.5 text-4xl font-bold tabular-nums tracking-tight text-ink-950">
                            {Number(record.pricePerKwh).toFixed(2)}
                            <span className="ml-2 text-base font-semibold text-ink-500">
                                {record.currency || 'GBP'} per kWh
                            </span>
                        </p>

                        <div className="mt-4 flex flex-wrap items-center gap-2">
                            <Badge tone="neutral"><Building2 size={11} />{record.companyName || '—'}</Badge>
                            {record.type && <Badge tone="brand">{ocpiLabel(record.type)}</Badge>}
                            <button
                                type="button"
                                onClick={copyId}
                                className="inline-flex cursor-pointer items-center gap-1.5 rounded-md border border-ink-200 bg-white px-2 py-1 transition-colors hover:border-brand-300"
                                title="Copy the ID data consumers see"
                            >
                                <code className="font-mono text-xs text-ink-600">{publicId}</code>
                                {copied ? <Check size={11} className="text-volt-600" /> : <Copy size={11} className="text-ink-400" />}
                            </button>
                        </div>

                        <p className="mt-3 text-xs leading-relaxed text-ink-500">
                            This is the id a connector&rsquo;s <code className="kbd-mono">tariff_ids</code> points at
                            on the public feed.
                        </p>
                    </div>

                    <div>
                        <p className="section-title mb-2"><Clock size={14} /> Price rules</p>
                        {record.elements?.length > 0 ? (
                            <ul className="space-y-2">
                                {record.elements.map((element, index) => {
                                    const row = elementToRow(element);
                                    const restricted = row.dayOfWeek || row.startTime || row.endTime;
                                    return (
                                        <li key={index} className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-ink-200 bg-ink-50/60 px-3.5 py-3">
                                            <div className="min-w-0">
                                                <p className="text-sm font-medium tabular-nums text-ink-900">
                                                    {record.currency || 'GBP'} {Number(row.price).toFixed(2)}
                                                    <span className="ml-1 text-xs font-normal text-ink-500">/kWh</span>
                                                    {row.vat !== '' && <span className="ml-2 text-xs text-ink-500">+{row.vat}% VAT</span>}
                                                </p>
                                                <p className="mt-0.5 text-xs text-ink-500">
                                                    {restricted
                                                        ? [
                                                            row.dayOfWeek ? ocpiLabel(row.dayOfWeek) : 'Any day',
                                                            row.startTime && row.endTime ? `${row.startTime}–${row.endTime}` : null
                                                        ].filter(Boolean).join(' · ')
                                                        : 'Applies at all times'}
                                                </p>
                                            </div>
                                            {!restricted && <Badge tone="neutral">Fallback</Badge>}
                                        </li>
                                    );
                                })}
                            </ul>
                        ) : (
                            <p className="rounded-xl border border-ink-200 bg-ink-50/60 px-3.5 py-3 text-sm text-ink-600">
                                A single flat rate of {record.currency || 'GBP'} {Number(record.pricePerKwh).toFixed(2)} per kWh,
                                applying at all times.
                            </p>
                        )}
                    </div>

                    <div>
                        <p className="section-title mb-2">
                            <Plug size={14} />
                            Connectors using this tariff ({record.connectors?.length || 0})
                        </p>
                        {record.connectors?.length > 0 ? (
                            <ul className="space-y-2">
                                {record.connectors.map((conn) => (
                                    <li key={conn.id} className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-ink-200 bg-white px-3.5 py-2.5">
                                        <div className="min-w-0">
                                            <p className="truncate text-sm font-medium text-ink-900">
                                                {ocpiLabel(conn.standard)}
                                            </p>
                                            <p className="mt-0.5 flex flex-wrap items-center gap-x-2 text-xs text-ink-500">
                                                {conn.locationName && (
                                                    <span className="inline-flex items-center gap-1">
                                                        <MapPin size={10} />{conn.locationName}
                                                    </span>
                                                )}
                                                <span className="truncate font-mono">
                                                    {conn.hardwareId || conn.chargePoint?.hardwareId || '—'}
                                                </span>
                                            </p>
                                        </div>
                                        <div className="flex shrink-0 items-center gap-1.5">
                                            {conn.status && <StatusBadge status={conn.status} />}
                                            {/* Only render a power figure when one was actually
                                                returned - this used to fall back to 0 and print
                                                "0 kW" for every connector. */}
                                            {conn.maxPowerKw > 0 && (
                                                <Badge tone="neutral">{formatPower(conn.maxPowerKw * 1000)}</Badge>
                                            )}
                                        </div>
                                    </li>
                                ))}
                            </ul>
                        ) : (
                            <EmptyState
                                icon={Layers}
                                title="Not attached to anything"
                                description="This tariff never reaches the feed until a connector links to it."
                            />
                        )}
                    </div>
                </div>
            )}
        </Modal>
    );
}
