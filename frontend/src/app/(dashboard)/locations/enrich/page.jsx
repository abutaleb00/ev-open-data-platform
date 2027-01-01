'use client';

import { Suspense, useCallback, useEffect, useState } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import {
    AlertTriangle, ArrowLeft, Building2, Clock, Compass, Globe, Image as ImageIcon,
    Layers, Leaf, Lock, MapPin, Pencil, PencilLine, Plus, RefreshCw, Save,
    ShieldCheck, Tag, Trash2, Zap
} from 'lucide-react';

import api from '@/lib/axios';
import { useAuthStore } from '@/store/authStore';
import { useVocabularies, ocpiLabel, ocpiOptions, formatPower, formatRelative } from '@/lib/ocpi';
import {
    Badge, Button, Callout, Card, CardBody, ChipPicker, CompliancePanel,
    ConfirmDialog, EmptyState, Field, FieldAffordances, ImageManager, LoadingBlock,
    OpeningHoursEditor, PageHeader, SelectField, SplitLayout, StatusBadge, Tabs,
    TextField, TextareaField, ToggleField, useToast, toastApiError
} from '@/components/ui';

/* ==========================================================================
   Tabs, and which compliance field belongs to which
   ========================================================================== */

const TABS = [
    { value: 'site', label: 'Site details', icon: PencilLine },
    { value: 'access', label: 'Access & hours', icon: Clock },
    { value: 'photos', label: 'Photos', icon: ImageIcon },
    { value: 'units', label: 'Charge points', icon: Layers },
    { value: 'operator', label: 'Operator & energy', icon: Building2 }
];

// Lets "Go to field" in the compliance panel actually take you there.
const FIELD_TO_TAB = {
    name: 'site', address: 'site', city: 'site', postal_code: 'site',
    party_id: 'site', country: 'site', country_code: 'site', coordinates: 'site',
    parking_type: 'site', facilities: 'site', related_locations: 'site',
    opening_times: 'access', publish: 'access',
    images: 'photos',
    evses: 'units', status: 'units', evse_id: 'units', capabilities: 'units',
    connectors: 'units', parking_restrictions: 'units', floor_level: 'units',
    max_voltage: 'units', max_electric_power: 'units', tariff_ids: 'units',
    terms_and_conditions: 'units', standard: 'units', format: 'units', power_type: 'units',
    last_updated: 'units',
    operator: 'operator', energy_mix: 'operator'
};

const TIME_ZONES = ['Europe/London', 'Europe/Dublin', 'Europe/Paris', 'Europe/Amsterdam', 'UTC'];

/* ==========================================================================
   Page
   ========================================================================== */

function SiteEditor() {
    const router = useRouter();
    const searchParams = useSearchParams();
    const toast = useToast();
    const { user } = useAuthStore();
    const { vocab } = useVocabularies();

    const locationId = (searchParams.get('id') || '').replace('loc_', '').trim();

    const [loading, setLoading] = useState(true);
    const [saving, setSaving] = useState(false);
    const [uploading, setUploading] = useState(false);
    const [notFound, setNotFound] = useState(false);
    const [activeTab, setActiveTab] = useState('site');
    const [companies, setCompanies] = useState([]);
    const [pendingImageDelete, setPendingImageDelete] = useState(null);

    const [permissions, setPermissions] = useState({ canEditCoreDetails: false });
    const [compliance, setCompliance] = useState(null);
    const [tariffs, setTariffs] = useState([]);
    const [site, setSite] = useState(null);
    const [evses, setEvses] = useState([]);

    const canEditCore = permissions.canEditCoreDetails;

    /* ---------------------------------------------------------------- load */

    const load = useCallback(async () => {
        if (!locationId) {
            setLoading(false);
            setNotFound(true);
            return;
        }

        try {
            const response = await api.get(`/open-data/location/${locationId}/editor`);
            const data = response.data?.data;
            if (!data) throw new Error('Empty response');

            setPermissions(data.permissions || {});
            setCompliance(data.compliance || null);
            setTariffs(data.tariffs || []);
            setSite(data.location);
            setEvses(data.evses || []);
        } catch (error) {
            if (error.response?.status === 404) setNotFound(true);
            else toastApiError(toast, error, 'Could not load this site.');
        } finally {
            setLoading(false);
        }
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [locationId]);

    useEffect(() => { load(); }, [load]);

    useEffect(() => {
        if (user?.role !== 'SUPER_ADMIN') return;
        api.get('/companies')
            .then((res) => { if (res.data?.success) setCompanies(res.data.data); })
            .catch(() => setCompanies([]));
    }, [user?.role]);

    /* -------------------------------------------------------------- helpers */

    const patchSite = (patch) => setSite((current) => ({ ...current, ...patch }));

    const patchEvse = (index, patch) =>
        setEvses((current) => current.map((evse, i) => (i === index ? { ...evse, ...patch } : evse)));

    const patchConnector = (evseIndex, connectorIndex, patch) =>
        setEvses((current) =>
            current.map((evse, i) =>
                i !== evseIndex
                    ? evse
                    : {
                        ...evse,
                        connectors: evse.connectors.map((conn, j) =>
                            j === connectorIndex ? { ...conn, ...patch } : conn
                        )
                    }
            )
        );

    const focusField = (issue) => {
        const tab = FIELD_TO_TAB[issue.field];
        if (tab) setActiveTab(tab);
    };

    /* --------------------------------------------------------------- photos */

    const uploadPhotos = async (files) => {
        setUploading(true);
        try {
            const body = new FormData();
            files.slice(0, 5).forEach((file) => body.append('images', file));
            body.append('category', 'LOCATION');

            const response = await api.post(`/locations/${locationId}/media`, body, {
                headers: { 'Content-Type': 'multipart/form-data' }
            });

            // The endpoint returns the complete media list, so the form state
            // can't fall behind what is actually stored - if it did, the next
            // save would delete the photos that had just been uploaded.
            patchSite({
                images: (response.data?.data || []).map((m) => ({
                    ...m,
                    isSynced: m.category === 'SYNC_IMPORTED'
                }))
            });
            toast.success(response.data?.message || 'Photos uploaded.');
        } catch (error) {
            toastApiError(toast, error, 'Photo upload failed.');
        } finally {
            setUploading(false);
        }
    };

    const confirmImageDelete = async () => {
        const image = pendingImageDelete;
        if (!image) return;
        try {
            await api.delete(`/locations/media/${image.id}`);
            patchSite({ images: site.images.filter((i) => i.id !== image.id) });
            toast.success('Photo removed.');
        } catch (error) {
            toastApiError(toast, error, 'Could not remove that photo.');
        } finally {
            setPendingImageDelete(null);
        }
    };

    /* ----------------------------------------------------------------- save */

    const buildPayload = () => {
        const asDisplayText = (text) =>
            text && text.trim() ? [{ language: 'en', text: text.trim() }] : null;

        const payload = {
            // Host-editable content
            facilities: site.facilities,
            directions: asDisplayText(site.directions),
            openingTimes: site.openingTimes,
            relatedLocations: site.relatedLocations
                .filter((r) => String(r.latitude || '').trim() && String(r.longitude || '').trim())
                .map((r) => ({
                    latitude: String(r.latitude).trim(),
                    longitude: String(r.longitude).trim(),
                    ...(r.name && { name: { language: 'en', text: typeof r.name === 'string' ? r.name : r.name?.text } })
                })),
            energyMix: {
                is_green_energy: Boolean(site.energyMix?.is_green_energy),
                supplier_name: site.energyMix?.supplier_name || null,
                energy_product_name: site.energyMix?.energy_product_name || null
            },
            // Only the host's own rows. Synced rows are preserved server-side and
            // must not be resubmitted, or the next sync would lose track of them.
            images: site.images
                .filter((image) => !image.isSynced && image.url && image.url.trim())
                .map((image) => ({
                    url: image.url.trim(),
                    category: image.category || 'LOCATION',
                    type: image.type || 'jpeg'
                })),

            evses: evses.map((evse) => ({
                id: evse.id,
                evse_id: evse.hardwareId,
                status: evse.status,
                capabilities: evse.capabilities,
                floor_level: evse.floorLevel,
                physical_reference: evse.physicalReference,
                parking_restrictions: evse.parkingRestrictions,
                directions: asDisplayText(evse.directions),
                images: evse.images,
                ...(canEditCore && { latitude: evse.latitude, longitude: evse.longitude }),
                connectors: evse.connectors.map((conn) => ({
                    id: conn.id,
                    tariffId: conn.tariffId,
                    terms_and_conditions: conn.termsAndConditions || null
                }))
            }))
        };

        if (canEditCore) {
            Object.assign(payload, {
                name: site.name,
                address: site.address,
                city: site.city,
                postcode: site.postcode,
                state: site.state,
                countryCode: site.countryCode,
                partyId: site.partyId,
                countryISO: site.countryISO,
                timeZone: site.timeZone,
                parkingType: site.parkingType || null,
                latitude: site.latitude,
                longitude: site.longitude,
                publish: site.publish,
                isApproved: site.isApproved,
                chargingWhenClosed: site.chargingWhenClosed,
                companyId: site.companyId,
                publishAllowedTo: site.publishAllowedTo,
                suboperatorName: site.suboperator?.name || null,
                suboperatorWebsite: site.suboperator?.website || null,
                suboperatorLogoUrl: site.suboperator?.logoUrl || null
            });
        }

        return payload;
    };

    const handleSave = async (event) => {
        event.preventDefault();
        setSaving(true);
        try {
            await api.patch(`/open-data/location/${locationId}/metadata`, buildPayload());
            toast.success('Saved', 'Your changes are live on the feed.');
            // Re-read so the compliance panel reflects what was actually stored,
            // including anything the backend normalised on the way in.
            await load();
        } catch (error) {
            toastApiError(toast, error, 'Could not save your changes.');
        } finally {
            setSaving(false);
        }
    };

    /* ---------------------------------------------------------------- render */

    if (loading) return <LoadingBlock label="Opening site" sublabel="Loading details, charge points and data quality." />;

    if (notFound || !site) {
        return (
            <EmptyState
                icon={AlertTriangle}
                title="Site not found"
                description={locationId ? `No site with the reference ${locationId}.` : 'No site reference was supplied.'}
                action={
                    <Button variant="primary" icon={ArrowLeft} onClick={() => router.push('/locations')}>
                        Back to sites
                    </Button>
                }
            />
        );
    }

    const evseCount = evses.length;
    const connectorCount = evses.reduce((sum, evse) => sum + evse.connectors.length, 0);
    const pricedConnectors = evses.reduce(
        (sum, evse) => sum + evse.connectors.filter((c) => c.tariffId || c.hasPartnerTariffIds).length,
        0
    );

    return (
        <form onSubmit={handleSave}>
            <PageHeader
                title={site.name || 'Untitled site'}
                description={[site.address, site.city, site.postcode].filter(Boolean).join(', ')}
                icon={MapPin}
                breadcrumbs={[{ label: 'Sites', href: '/locations' }, { label: 'Edit' }]}
                meta={
                    <>
                        <Badge tone={site.publish && site.isApproved ? 'success' : 'neutral'} dot>
                            {site.isApproved
                                ? site.publish ? 'Live on the public feed' : 'Approved, not published'
                                : 'Awaiting approval'}
                        </Badge>
                        <Badge tone="neutral"><Building2 size={12} /> {site.companyName}</Badge>
                        {site.partyId && <code className="kbd-mono">{site.countryCode}*{site.partyId}</code>}
                        <span className="text-xs text-ink-400">Updated {formatRelative(site.updatedAt)}</span>
                    </>
                }
                actions={
                    <>
                        <Button type="button" variant="ghost" icon={ArrowLeft} onClick={() => router.push('/locations')}>
                            Back
                        </Button>
                        <Button type="button" variant="secondary" icon={RefreshCw} onClick={load} disabled={saving}>
                            Reload
                        </Button>
                        <Button type="submit" variant="primary" icon={Save} loading={saving}>
                            Save changes
                        </Button>
                    </>
                }
            />

            <SplitLayout
                aside={
                    <CompliancePanel
                        report={compliance}
                        onFocusField={focusField}
                        actions={
                            <Button
                                type="button"
                                variant="ghost"
                                size="sm"
                                icon={RefreshCw}
                                onClick={load}
                                aria-label="Re-check"
                            />
                        }
                    />
                }
            >
                <Card>
                    <div className="flex flex-wrap items-center justify-between gap-3 border-b border-ink-200 bg-ink-50/70 p-3">
                        <Tabs
                            value={activeTab}
                            onChange={setActiveTab}
                            items={TABS.map((tab) =>
                                tab.value === 'units' ? { ...tab, count: evseCount } :
                                    tab.value === 'photos' ? { ...tab, count: site.images.length } : tab
                            )}
                            className="bg-white"
                        />

                        {/* A legend for the chips <FieldAffordances> puts on every
                            label below. Only worth showing when the form is
                            actually mixed - a Super Admin edits everything. */}
                        {!canEditCore && (
                            <div className="flex flex-wrap items-center gap-2 text-xs text-ink-500">
                                <span className="badge badge-success">
                                    <Pencil size={10} strokeWidth={2.5} />
                                    Editable
                                </span>
                                <span>yours to change ·</span>
                                <span className="badge badge-neutral">
                                    <Lock size={10} strokeWidth={2.5} />
                                    Read-only
                                </span>
                                <span>set by an administrator</span>
                            </div>
                        )}
                    </div>

                    {/* Marks every unlocked control with an "Editable" chip. Only
                        for hosts: on a Super Admin's form everything is editable,
                        so the chip would be noise on all 40 fields. */}
                    <FieldAffordances enabled={!canEditCore}>
                    <CardBody className="space-y-6">
                        {activeTab === 'site' && (
                            <SiteDetailsTab
                                site={site}
                                patchSite={patchSite}
                                canEditCore={canEditCore}
                                vocab={vocab}
                                companies={companies}
                                isSuperAdmin={user?.role === 'SUPER_ADMIN'}
                            />
                        )}

                        {activeTab === 'access' && (
                            <AccessTab site={site} patchSite={patchSite} canEditCore={canEditCore} />
                        )}

                        {activeTab === 'photos' && (
                            <ImageManager
                                images={site.images}
                                categories={vocab.image_categories || []}
                                uploading={uploading}
                                onUpload={uploadPhotos}
                                onDelete={(image) => setPendingImageDelete(image)}
                                onChange={(images) => patchSite({ images })}
                            />
                        )}

                        {activeTab === 'units' && (
                            <UnitsTab
                                evses={evses}
                                tariffs={tariffs}
                                vocab={vocab}
                                canEditCore={canEditCore}
                                patchEvse={patchEvse}
                                patchConnector={patchConnector}
                                summary={{ evseCount, connectorCount, pricedConnectors }}
                            />
                        )}

                        {activeTab === 'operator' && (
                            <OperatorTab site={site} patchSite={patchSite} canEditCore={canEditCore} />
                        )}
                    </CardBody>
                    </FieldAffordances>
                </Card>
            </SplitLayout>

            <ConfirmDialog
                open={Boolean(pendingImageDelete)}
                onClose={() => setPendingImageDelete(null)}
                onConfirm={confirmImageDelete}
                title="Remove this photo?"
                message="The file is deleted from the server and disappears from the public feed. This cannot be undone."
                confirmLabel="Remove photo"
            />
        </form>
    );
}

/* ==========================================================================
   Tab: site details
   ========================================================================== */

function SiteDetailsTab({ site, patchSite, canEditCore, vocab, companies, isSuperAdmin }) {
    const lockReason = 'Only a Super Admin can change a site’s registration details.';

    return (
        <div className="space-y-6">
            {!canEditCore && (
                <Callout tone="neutral" icon={ShieldCheck} title="Some fields are read-only">
                    You can edit everything that describes the site — facilities, directions, opening hours,
                    photos and charge point details. Its registered name, address and coordinates are set by
                    the platform administrator.
                </Callout>
            )}

            <section className="space-y-4">
                <h3 className="section-title"><PencilLine size={14} /> Name and address</h3>
                <div className="grid gap-4 sm:grid-cols-2">
                    <TextField
                        className="sm:col-span-2"
                        label="Site name"
                        placeholder="e.g. Humber Quays Car Park"
                        hint="What a driver would recognise on arrival."
                        value={site.name}
                        onChange={(v) => patchSite({ name: v })}
                        locked={!canEditCore}
                        lockReason={lockReason}
                    />
                    <TextField
                        className="sm:col-span-2"
                        label="Street address"
                        placeholder="e.g. Wellington Street West"
                        value={site.address}
                        onChange={(v) => patchSite({ address: v })}
                        locked={!canEditCore}
                        lockReason={lockReason}
                    />
                    <TextField
                        label="Town or city"
                        placeholder="e.g. Hull"
                        value={site.city}
                        onChange={(v) => patchSite({ city: v })}
                        locked={!canEditCore}
                        lockReason={lockReason}
                    />
                    <TextField
                        label="Postcode"
                        placeholder="e.g. HU1 2BQ"
                        value={site.postcode}
                        onChange={(v) => patchSite({ postcode: v })}
                        locked={!canEditCore}
                        lockReason={lockReason}
                        inputClassName="font-mono uppercase"
                    />
                    <TextField
                        label="County or region"
                        hint="Optional."
                        placeholder="e.g. East Riding of Yorkshire"
                        value={site.state}
                        onChange={(v) => patchSite({ state: v })}
                        locked={!canEditCore}
                        lockReason={lockReason}
                    />
                    <SelectField
                        label="Time zone"
                        value={site.timeZone}
                        onChange={(v) => patchSite({ timeZone: v })}
                        options={TIME_ZONES.map((tz) => ({ value: tz, label: tz }))}
                        required
                        locked={!canEditCore}
                        lockReason={lockReason}
                    />
                </div>
            </section>

            <hr className="divider" />

            <section className="space-y-4">
                <h3 className="section-title"><Globe size={14} /> OCPI identity</h3>
                <div className="grid gap-4 sm:grid-cols-3">
                    <TextField
                        label="Party ID"
                        placeholder="e.g. ADA"
                        hint="Exactly 3 characters. Your operator code."
                        value={site.partyId}
                        onChange={(v) => patchSite({ partyId: v.toUpperCase().slice(0, 3) })}
                        maxLength={3}
                        inputClassName="font-mono uppercase"
                        locked={!canEditCore}
                        lockReason={lockReason}
                        error={site.partyId && site.partyId.length !== 3 ? 'Must be exactly 3 characters.' : undefined}
                    />
                    <TextField
                        label="Country code"
                        placeholder="GB"
                        hint="2 letters — GB for the UK."
                        value={site.countryCode}
                        onChange={(v) => patchSite({ countryCode: v.toUpperCase().slice(0, 2) })}
                        maxLength={2}
                        inputClassName="font-mono uppercase"
                        locked={!canEditCore}
                        lockReason={lockReason}
                    />
                    <TextField
                        label="Country"
                        placeholder="GBR"
                        hint="3 letters — GBR for the UK."
                        value={site.countryISO}
                        onChange={(v) => patchSite({ countryISO: v.toUpperCase().slice(0, 3) })}
                        maxLength={3}
                        inputClassName="font-mono uppercase"
                        locked={!canEditCore}
                        lockReason={lockReason}
                        error={site.countryISO && site.countryISO.length !== 3 ? 'Must be a 3-letter ISO code.' : undefined}
                    />
                </div>
            </section>

            <hr className="divider" />

            <section className="space-y-4">
                <h3 className="section-title"><MapPin size={14} /> Map position</h3>
                <div className="grid gap-4 sm:grid-cols-2">
                    <TextField
                        label="Latitude"
                        placeholder="53.738360"
                        type="number"
                        step="0.000001"
                        hint="At least 5 decimal places. Whole degrees are ~111 km out."
                        value={site.latitude ?? ''}
                        onChange={(v) => patchSite({ latitude: v })}
                        inputClassName="font-mono"
                        locked={!canEditCore}
                        lockReason={lockReason}
                    />
                    <TextField
                        label="Longitude"
                        placeholder="-0.338320"
                        type="number"
                        step="0.000001"
                        value={site.longitude ?? ''}
                        onChange={(v) => patchSite({ longitude: v })}
                        inputClassName="font-mono"
                        locked={!canEditCore}
                        lockReason={lockReason}
                    />
                </div>

                <SelectField
                    label="Parking type"
                    hint="Leave blank if none of these describe the site — an invented value is worse than none."
                    value={site.parkingType}
                    onChange={(v) => patchSite({ parkingType: v })}
                    options={ocpiOptions(vocab.parking_types || [])}
                    locked={!canEditCore}
                    lockReason={lockReason}
                    placeholder="Not set"
                />
            </section>

            <hr className="divider" />

            <section className="space-y-4">
                <h3 className="section-title"><Tag size={14} /> What&apos;s nearby</h3>
                <ChipPicker
                    label="Facilities"
                    hint="Only these are recognised by data consumers. Anything else is left out of the feed."
                    value={site.facilities}
                    onChange={(facilities) => patchSite({ facilities })}
                    options={vocab.facilities || []}
                    labelFor={ocpiLabel}
                    emptyText="None selected — optional, but useful to drivers choosing where to stop."
                />

                <TextareaField
                    label="How to find the chargers"
                    placeholder="e.g. Enter via Mill Lane. The bays are on level -1, beside the lifts."
                    hint="Written for a driver who has just arrived. e.g. “Enter via Mill Lane, bays are on level -1 by the lifts.”"
                    value={site.directions}
                    onChange={(v) => patchSite({ directions: v })}
                    rows={3}
                />
            </section>

            <hr className="divider" />

            <RelatedLocations site={site} patchSite={patchSite} />

            {isSuperAdmin && (
                <>
                    <hr className="divider" />
                    <section className="space-y-4">
                        <h3 className="section-title"><ShieldCheck size={14} /> Operator and moderation</h3>
                        <SelectField
                            label="Operator"
                            hint="Moving a site reassigns every charge point under it."
                            value={site.companyId ? String(site.companyId) : ''}
                            onChange={(v) => patchSite({ companyId: v ? Number(v) : null })}
                            options={companies.map((c) => ({ value: String(c.id), label: c.name }))}
                            required
                        />
                        <ToggleField
                            label="Approved for the public feed"
                            hint={site.isApproved
                                ? 'Visible to open data consumers, subject to the publish switch.'
                                : 'Held in the moderation queue and hidden from the feed.'}
                            checked={site.isApproved}
                            onChange={(v) => patchSite({ isApproved: v })}
                        />
                    </section>
                </>
            )}
        </div>
    );
}

function RelatedLocations({ site, patchSite }) {
    const rows = site.relatedLocations || [];

    const update = (index, patch) =>
        patchSite({ relatedLocations: rows.map((row, i) => (i === index ? { ...row, ...patch } : row)) });

    return (
        <section className="space-y-3">
            <h3 className="section-title"><Compass size={14} /> Related locations</h3>
            <p className="field-hint">
                Nearby entrances or overflow bays that belong to this site. Each needs real coordinates —
                an entry without them is dropped from the feed.
            </p>

            {rows.map((row, index) => (
                <div key={index} className="flex flex-wrap items-end gap-2">
                    <TextField
                        className="min-w-[8rem] flex-1"
                        label={index === 0 ? 'Latitude' : undefined}
                        value={row.latitude ?? ''}
                        onChange={(v) => update(index, { latitude: v })}
                        inputClassName="font-mono text-xs"
                        placeholder="51.50986"
                    />
                    <TextField
                        className="min-w-[8rem] flex-1"
                        label={index === 0 ? 'Longitude' : undefined}
                        value={row.longitude ?? ''}
                        onChange={(v) => update(index, { longitude: v })}
                        inputClassName="font-mono text-xs"
                        placeholder="-0.11809"
                    />
                    <TextField
                        className="min-w-[10rem] flex-[2]"
                        label={index === 0 ? 'Label' : undefined}
                        value={typeof row.name === 'string' ? row.name : row.name?.text || ''}
                        onChange={(v) => update(index, { name: v })}
                        placeholder="Overflow bays"
                    />
                    <Button
                        type="button"
                        variant="ghost"
                        icon={Trash2}
                        className="text-ink-400 hover:text-rose-600"
                        onClick={() => patchSite({ relatedLocations: rows.filter((_, i) => i !== index) })}
                        aria-label="Remove"
                    />
                </div>
            ))}

            <Button
                type="button"
                variant="secondary"
                size="sm"
                icon={Plus}
                onClick={() => patchSite({ relatedLocations: [...rows, { latitude: '', longitude: '', name: '' }] })}
            >
                Add a related location
            </Button>
        </section>
    );
}

/* ==========================================================================
   Tab: access & hours
   ========================================================================== */

function AccessTab({ site, patchSite, canEditCore }) {
    const lockReason = 'Only a Super Admin can change publication settings.';

    return (
        <div className="space-y-6">
            <section className="space-y-3">
                <h3 className="section-title"><Clock size={14} /> When is the site open?</h3>
                <p className="field-hint">
                    This is what tells a driver whether they can charge at 2am. Leaving it unanswered is the
                    single most common gap in UK open data submissions.
                </p>
                <OpeningHoursEditor
                    value={site.openingTimes}
                    onChange={(openingTimes) => patchSite({ openingTimes })}
                />
            </section>

            <hr className="divider" />

            <section className="space-y-4">
                <h3 className="section-title"><Globe size={14} /> Publication</h3>

                <ToggleField
                    label="Publish to the open data feed"
                    hint={site.publish
                        ? 'Anyone reading your feed can see this site.'
                        : 'Hidden from the public feed. It stays in the portal.'}
                    checked={site.publish}
                    onChange={(v) => patchSite({ publish: v })}
                    locked={!canEditCore}
                    lockReason={lockReason}
                />

                <hr className="divider" />

                <ToggleField
                    label="Charging available when the site is closed"
                    hint={site.chargingWhenClosed
                        ? 'Bays stay powered outside opening hours.'
                        : 'Charging is only available during opening hours.'}
                    checked={site.chargingWhenClosed}
                    onChange={(v) => patchSite({ chargingWhenClosed: v })}
                    locked={!canEditCore}
                    lockReason={lockReason}
                />
            </section>

            {canEditCore && (
                <>
                    <hr className="divider" />
                    <PublishAllowlist site={site} patchSite={patchSite} />
                </>
            )}
        </div>
    );
}

function PublishAllowlist({ site, patchSite }) {
    const rows = site.publishAllowedTo || [];
    const TOKEN_TYPES = ['RFID', 'AD_HOC_USER', 'APP_USER', 'OTHER'];

    const update = (index, patch) =>
        patchSite({ publishAllowedTo: rows.map((row, i) => (i === index ? { ...row, ...patch } : row)) });

    return (
        <section className="space-y-3">
            <h3 className="section-title"><ShieldCheck size={14} /> Restrict to specific users</h3>
            <p className="field-hint">
                Leave empty for a normally public site. Adding tokens here limits the site to those drivers only.
            </p>

            {rows.map((row, index) => (
                <div key={index} className="flex flex-wrap items-end gap-2">
                    <TextField
                        className="min-w-[10rem] flex-1"
                        label={index === 0 ? 'Token ID' : undefined}
                        placeholder="e.g. 04A1B2C3D4E5F6"
                        value={row.uid || ''}
                        onChange={(v) => update(index, { uid: v })}
                        inputClassName="font-mono text-xs"
                    />
                    <SelectField
                        className="w-full sm:w-44"
                        label={index === 0 ? 'Type' : undefined}
                        value={row.type || 'RFID'}
                        onChange={(v) => update(index, { type: v })}
                        options={TOKEN_TYPES}
                        required
                    />
                    <Button
                        type="button"
                        variant="ghost"
                        icon={Trash2}
                        className="text-ink-400 hover:text-rose-600"
                        onClick={() => patchSite({ publishAllowedTo: rows.filter((_, i) => i !== index) })}
                        aria-label="Remove"
                    />
                </div>
            ))}

            <Button
                type="button"
                variant="secondary"
                size="sm"
                icon={Plus}
                onClick={() => patchSite({ publishAllowedTo: [...rows, { uid: '', type: 'RFID' }] })}
            >
                Add a token
            </Button>
        </section>
    );
}

/* ==========================================================================
   Tab: charge points
   ========================================================================== */

function UnitsTab({ evses, tariffs, vocab, canEditCore, patchEvse, patchConnector, summary }) {
    const [openIndex, setOpenIndex] = useState(evses.length === 1 ? 0 : null);

    if (evses.length === 0) {
        return (
            <EmptyState
                icon={Zap}
                title="No charge points at this site"
                description="A site with no charge points publishes nothing useful. Add them from the Charge points screen."
            />
        );
    }

    const unpriced = summary.connectorCount - summary.pricedConnectors;

    return (
        <div className="space-y-4">
            {unpriced > 0 && (
                <Callout tone="warning" icon={AlertTriangle} title="Some connectors have no price">
                    {unpriced} of {summary.connectorCount} connectors publish no tariff. The Public Charge Point
                    Regulations 2023 treat pricing as reference data you have to publish — attach a tariff to each
                    connector below.
                </Callout>
            )}

            <div className="space-y-3">
                {evses.map((evse, index) => (
                    <EvseCard
                        key={evse.id}
                        evse={evse}
                        index={index}
                        open={openIndex === index}
                        onToggle={() => setOpenIndex(openIndex === index ? null : index)}
                        tariffs={tariffs}
                        vocab={vocab}
                        canEditCore={canEditCore}
                        patchEvse={patchEvse}
                        patchConnector={patchConnector}
                    />
                ))}
            </div>
        </div>
    );
}

function EvseCard({ evse, index, open, onToggle, tariffs, vocab, canEditCore, patchEvse, patchConnector }) {
    const idMismatch = evse.hardwareId && evse.publishedEvseId && evse.hardwareId !== evse.publishedEvseId;
    const paymentCapabilities = vocab.payment_capabilities || [];
    const declaresPayment = evse.capabilities.some((c) => paymentCapabilities.includes(c));

    return (
        <Card className="overflow-hidden">
            <button
                type="button"
                onClick={onToggle}
                className="flex w-full cursor-pointer items-center justify-between gap-3 px-4 py-3.5 text-left transition-colors hover:bg-ink-50"
            >
                <div className="flex min-w-0 items-center gap-3">
                    <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-brand-50 text-brand-700">
                        <Zap size={16} strokeWidth={2} />
                    </span>
                    <div className="min-w-0">
                        <p className="truncate font-mono text-sm font-medium text-ink-900">{evse.hardwareId}</p>
                        <p className="truncate text-xs text-ink-500">
                            {evse.connectors.length} connector{evse.connectors.length === 1 ? '' : 's'}
                            {evse.floorLevel && ` · ${evse.floorLevel}`}
                            {evse.images.length > 0 && ` · ${evse.images.length} photo${evse.images.length === 1 ? '' : 's'}`}
                        </p>
                    </div>
                </div>

                <div className="flex shrink-0 items-center gap-2">
                    {idMismatch && (
                        <Badge tone="danger" icon={AlertTriangle}>Invalid ID</Badge>
                    )}
                    {!declaresPayment && (
                        <Badge tone="warning" icon={AlertTriangle}>No payment method</Badge>
                    )}
                    <StatusBadge status={evse.status} />
                </div>
            </button>

            {open && (
                <div className="space-y-5 border-t border-ink-200 p-4">
                    {idMismatch && (
                        <Callout tone="danger" icon={AlertTriangle} title="This EVSE ID isn't in the required format">
                            <p>
                                OCPI needs an eMI3 identifier — letters, digits and <code>*</code> separators only,
                                no spaces or underscores. Your feed currently publishes a rewritten version:
                            </p>
                            <p className="mt-1.5 font-mono text-xs">
                                <span className="line-through opacity-60">{evse.hardwareId}</span>
                                {' → '}
                                <span className="font-semibold">{evse.publishedEvseId}</span>
                            </p>
                            <p className="mt-1.5">
                                Rename the unit on the Charge points screen so the portal and the feed agree.
                            </p>
                        </Callout>
                    )}

                    <div className="grid gap-4 sm:grid-cols-2">
                        <SelectField
                            label="Status"
                            hint="What a driver would find right now."
                            value={evse.status}
                            onChange={(v) => patchEvse(index, { status: v })}
                            options={ocpiOptions(vocab.evse_status || [])}
                            required
                        />
                        <TextField
                            label="Floor or level"
                            placeholder="e.g. -1"
                            hint="Short code, 4 characters. e.g. -1, G, L2."
                            value={evse.floorLevel}
                            onChange={(v) => patchEvse(index, { floorLevel: v.slice(0, 4) })}
                            maxLength={4}
                        />
                        <TextField
                            label="Bay number"
                            placeholder="e.g. 14"
                            hint="The number painted on the bay, if there is one."
                            value={evse.physicalReference}
                            onChange={(v) => patchEvse(index, { physicalReference: v.slice(0, 16) })}
                            maxLength={16}
                        />
                        <TextField
                            label="Directions to this bay"
                            value={evse.directions}
                            onChange={(v) => patchEvse(index, { directions: v })}
                            placeholder="Next to the lift on level -1"
                        />
                    </div>

                    <ChipPicker
                        label="How can a driver use and pay at this unit?"
                        hint={declaresPayment
                            ? undefined
                            : 'No payment method is declared. The PCPR 2023 expects this as reference data.'}
                        error={declaresPayment ? undefined : undefined}
                        value={evse.capabilities}
                        onChange={(capabilities) => patchEvse(index, { capabilities })}
                        options={vocab.capabilities || []}
                        labelFor={ocpiLabel}
                        emptyText="Nothing selected"
                    />

                    <ChipPicker
                        label="Parking restrictions"
                        hint="Who is allowed to park in these bays."
                        value={evse.parkingRestrictions}
                        onChange={(parkingRestrictions) => patchEvse(index, { parkingRestrictions })}
                        options={vocab.parking_restrictions || []}
                        labelFor={ocpiLabel}
                        emptyText="No restrictions"
                    />

                    {canEditCore && (
                        <div className="grid gap-4 sm:grid-cols-2">
                            <TextField
                                label="Latitude override"
                                placeholder="53.738360"
                                hint="Only if this unit sits away from the site pin."
                                type="number"
                                step="0.000001"
                                value={evse.latitude ?? ''}
                                onChange={(v) => patchEvse(index, { latitude: v })}
                                inputClassName="font-mono"
                            />
                            <TextField
                                label="Longitude override"
                                placeholder="-0.338320"
                                type="number"
                                step="0.000001"
                                value={evse.longitude ?? ''}
                                onChange={(v) => patchEvse(index, { longitude: v })}
                                inputClassName="font-mono"
                            />
                        </div>
                    )}

                    <Field label="Photos of this unit" hint="Helps a driver confirm they are at the right bay.">
                        <ImageManager
                            images={evse.images}
                            categories={vocab.image_categories || []}
                            onChange={(images) => patchEvse(index, { images })}
                            emptyText="No photos of this charge point."
                        />
                    </Field>

                    <div>
                        <h4 className="section-title mb-2"><Layers size={14} /> Connectors and pricing</h4>
                        <div className="space-y-2">
                            {evse.connectors.map((conn, connIndex) => (
                                <ConnectorRow
                                    key={conn.id}
                                    connector={conn}
                                    tariffs={tariffs}
                                    onChange={(patch) => patchConnector(index, connIndex, patch)}
                                />
                            ))}
                        </div>
                    </div>
                </div>
            )}
        </Card>
    );
}

function ConnectorRow({ connector, tariffs, onChange }) {
    const linked = tariffs.find((t) => t.id === connector.tariffId);

    return (
        <div className="rounded-xl border border-ink-200 bg-ink-50/50 p-3.5">
            <div className="mb-3 flex flex-wrap items-center gap-2">
                <code className="kbd-mono">{connector.connectorUid || `#${connector.id}`}</code>
                <Badge tone="neutral">{ocpiLabel(connector.standard)}</Badge>
                <Badge tone="neutral">{ocpiLabel(connector.powerType)}</Badge>
                <Badge tone="neutral">{formatPower(connector.maxElectricPower)}</Badge>
                <span className="text-xs text-ink-400">
                    {connector.maxVoltage} V · {connector.maxAmperage} A
                </span>
            </div>

            <div className="grid gap-3 sm:grid-cols-2">
                <SelectField
                    label="Tariff"
                    hint={connector.hasPartnerTariffIds && !connector.tariffId
                        ? 'A price is already coming from your data feed. Choosing one here overrides it.'
                        : linked
                            ? `Publishing as ${linked.publicId}`
                            : 'No price is published for this connector.'}
                    value={connector.tariffId ? String(connector.tariffId) : ''}
                    onChange={(v) => onChange({ tariffId: v ? Number(v) : null })}
                    options={tariffs.map((t) => ({
                        value: String(t.id),
                        label: `${t.name} — ${t.currency} ${Number(t.pricePerKwh).toFixed(2)}/kWh`
                    }))}
                    placeholder={tariffs.length === 0 ? 'No tariffs set up yet' : 'No tariff'}
                    disabled={tariffs.length === 0}
                />

                <TextField
                    label="Terms and conditions"
                    hint="Must be a web address, or left blank."
                    type="url"
                    placeholder="https://example.com/terms"
                    value={connector.termsAndConditions}
                    onChange={(v) => onChange({ termsAndConditions: v })}
                    error={
                        connector.termsAndConditions && !/^https?:\/\//i.test(connector.termsAndConditions)
                            ? 'Enter a full https:// address, or clear the field.'
                            : undefined
                    }
                />
            </div>
        </div>
    );
}

/* ==========================================================================
   Tab: operator & energy
   ========================================================================== */

function OperatorTab({ site, patchSite, canEditCore }) {
    const lockReason = 'Only a Super Admin can change suboperator details.';
    const energy = site.energyMix || {};

    const patchEnergy = (patch) => patchSite({ energyMix: { ...energy, ...patch } });

    return (
        <div className="space-y-6">
            <Callout tone="neutral" icon={Building2} title="Operator name">
                The feed publishes <span className="font-medium">{site.companyName}</span> as the operator. It comes
                from your company profile, so changing it there changes it everywhere.
            </Callout>

            <section className="space-y-4">
                <h3 className="section-title"><Layers size={14} /> Suboperator</h3>
                <p className="field-hint">A third party running this site on your behalf, if there is one.</p>
                <div className="grid gap-4 sm:grid-cols-2">
                    <TextField
                        label="Name"
                        placeholder="e.g. Hull City Council"
                        value={site.suboperator?.name || ''}
                        onChange={(v) => patchSite({ suboperator: { ...site.suboperator, name: v } })}
                        locked={!canEditCore}
                        lockReason={lockReason}
                    />
                    <TextField
                        label="Website"
                        type="url"
                        placeholder="https://"
                        value={site.suboperator?.website || ''}
                        onChange={(v) => patchSite({ suboperator: { ...site.suboperator, website: v } })}
                        locked={!canEditCore}
                        lockReason={lockReason}
                    />
                    <TextField
                        className="sm:col-span-2"
                        label="Logo address"
                        type="url"
                        placeholder="https://"
                        value={site.suboperator?.logoUrl || ''}
                        onChange={(v) => patchSite({ suboperator: { ...site.suboperator, logoUrl: v } })}
                        locked={!canEditCore}
                        lockReason={lockReason}
                    />
                </div>
            </section>

            <hr className="divider" />

            <section className="space-y-4">
                <h3 className="section-title"><Leaf size={14} /> Energy supply</h3>
                <ToggleField
                    label="Supplied with 100% renewable electricity"
                    hint={energy.is_green_energy
                        ? 'Published as a certified renewable supply.'
                        : 'Published as a standard grid mix.'}
                    checked={Boolean(energy.is_green_energy)}
                    onChange={(v) => patchEnergy({ is_green_energy: v })}
                />
                <div className="grid gap-4 sm:grid-cols-2">
                    <TextField
                        label="Electricity supplier"
                        placeholder="e.g. Octopus Energy"
                        value={energy.supplier_name || ''}
                        onChange={(v) => patchEnergy({ supplier_name: v })}
                    />
                    <TextField
                        label="Tariff or product name"
                        placeholder="e.g. Business Green 100%"
                        value={energy.energy_product_name || ''}
                        onChange={(v) => patchEnergy({ energy_product_name: v })}
                    />
                </div>
            </section>
        </div>
    );
}

/* ========================================================================== */

export default function EnrichLocationPage() {
    return (
        <Suspense fallback={<LoadingBlock label="Opening site" />}>
            <SiteEditor />
        </Suspense>
    );
}
