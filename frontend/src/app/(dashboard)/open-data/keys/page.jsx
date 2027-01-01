'use client';

import { useCallback, useEffect, useState } from 'react';
import {
    Building2, Check, Copy, Eye, EyeOff, Key, Plus, RefreshCw, ShieldAlert,
    ShieldCheck, Trash2, Terminal, BookOpen
} from 'lucide-react';

import api from '@/lib/axios';
import { useAuthStore } from '@/store/authStore';
import { formatDate } from '@/lib/ocpi';
import {
    Badge, Button, Callout, Card, CardBody, CardHeader, CodeBlock, ConfirmDialog,
    EmptyState, LoadingBlock, Modal, PageHeader, Panel, SelectField, SplitLayout,
    StatGrid, StatTile, TextField, ToggleField, useToast, toastApiError
} from '@/components/ui';

const API_BASE_URL = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:5000/api/v1';

/**
 * Ready-to-paste authentication samples. Given a real key the samples carry it
 * inline so they can be copied and run; otherwise they show the placeholder.
 */
const authSamples = (key) => {
    const token = key || 'YOUR_API_KEY';
    return [
        {
            id: 'curl',
            label: 'curl',
            language: 'shell',
            code: `curl -X POST "${API_BASE_URL}/open-data/ingest" \\
  -H "x-api-key: ${token}" \\
  -H "Content-Type: application/json" \\
  -d '{ "locations": [] }'`,
        },
        {
            id: 'js',
            label: 'JavaScript',
            language: 'javascript',
            code: `const res = await fetch("${API_BASE_URL}/open-data/ingest", {
  method: "POST",
  headers: {
    "x-api-key": "${token}",
    "Content-Type": "application/json",
  },
  body: JSON.stringify({ locations: [] }),
});

if (res.status === 401) throw new Error("Key rejected - revoked or mistyped");
const body = await res.json();`,
        },
        {
            id: 'py',
            label: 'Python',
            language: 'python',
            code: `import requests

res = requests.post(
    "${API_BASE_URL}/open-data/ingest",
    headers={"x-api-key": "${token}"},
    json={"locations": []},
    timeout=30,
)
res.raise_for_status()
print(res.json())`,
        },
    ];
};

export default function ApiKeysPage() {
    const { user } = useAuthStore();
    const toast = useToast();
    const isSuperAdmin = user?.role === 'SUPER_ADMIN';

    const [keys, setKeys] = useState([]);
    const [companies, setCompanies] = useState([]);
    const [loading, setLoading] = useState(true);
    const [creating, setCreating] = useState(false);
    const [togglingId, setTogglingId] = useState(null);
    const [revealed, setRevealed] = useState({});
    const [copiedId, setCopiedId] = useState(null);
    const [newKey, setNewKey] = useState(null);
    const [pendingRevoke, setPendingRevoke] = useState(null);
    const [revoking, setRevoking] = useState(false);

    const [form, setForm] = useState({ name: '', companyId: '', isMaster: false });

    const fetchKeys = useCallback(async () => {
        try {
            const response = await api.get('/open-data/keys');
            if (response.data?.success) setKeys(response.data.data || []);
        } catch (error) {
            toastApiError(toast, error, 'Could not load your API keys.');
        } finally {
            setLoading(false);
        }
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, []);

    useEffect(() => {
        if (!user) return;
        fetchKeys();
        if (isSuperAdmin) {
            api.get('/companies')
                .then((res) => { if (res.data?.success) setCompanies(res.data.data); })
                .catch(() => setCompanies([]));
        }
    }, [user, isSuperAdmin, fetchKeys]);

    const createKey = async (event) => {
        event.preventDefault();
        if (!form.name.trim()) return;
        if (isSuperAdmin && !form.companyId) {
            toast.warning('Pick an operator', 'A key has to belong to a company.');
            return;
        }

        setCreating(true);
        try {
            const response = await api.post('/open-data/keys', {
                name: form.name.trim(),
                companyId: isSuperAdmin ? form.companyId : undefined,
                isMaster: isSuperAdmin ? form.isMaster : undefined
            });

            if (response.data?.success) {
                setNewKey(response.data.data);
                setForm({ name: '', companyId: '', isMaster: false });
                fetchKeys();
            }
        } catch (error) {
            toastApiError(toast, error, 'Could not create that key.');
        } finally {
            setCreating(false);
        }
    };

    const toggleMaster = async (key) => {
        setTogglingId(key.id);
        try {
            await api.patch(`/open-data/keys/${key.id}`, { isMaster: !key.isMaster });
            toast.success(key.isMaster ? 'Master access revoked' : 'Master access granted', `"${key.name}"`);
            fetchKeys();
        } catch (error) {
            toastApiError(toast, error, 'Could not change that key.');
        } finally {
            setTogglingId(null);
        }
    };

    const confirmRevoke = async () => {
        setRevoking(true);
        try {
            await api.delete(`/open-data/keys/${pendingRevoke.id}`);
            toast.success('Key revoked', `"${pendingRevoke.name}" stops working immediately.`);
            setPendingRevoke(null);
            fetchKeys();
        } catch (error) {
            toastApiError(toast, error, 'Could not revoke that key.');
        } finally {
            setRevoking(false);
        }
    };

    const copyKey = async (key) => {
        if (!key.key) return;
        try {
            await navigator.clipboard.writeText(key.key);
            setCopiedId(key.id);
            setTimeout(() => setCopiedId((v) => (v === key.id ? null : v)), 1800);
        } catch (_) {
            toast.error('Could not copy', 'Your browser blocked clipboard access.');
        }
    };

    if (loading) return <LoadingBlock label="Loading API keys" />;

    const active = keys.filter((k) => k.isActive);
    const revoked = keys.filter((k) => !k.isActive);

    return (
        <>
            <PageHeader
                title="API keys"
                description={isSuperAdmin
                    ? 'Keys partners use to read operator data, or to push updates back in.'
                    : 'Keys your partners use to read your charging data, or to push updates back in.'}
                icon={Key}
                breadcrumbs={[{ label: 'Open data' }, { label: 'API keys' }]}
                actions={
                    <Button variant="secondary" icon={RefreshCw} onClick={fetchKeys}>
                        Refresh
                    </Button>
                }
            />

            <div className="mb-5 space-y-5">
                <StatGrid columns={4}>
                    <StatTile label="Active keys" value={active.length} icon={ShieldCheck} tone="success" hint="currently authenticate" />
                    <StatTile label="Revoked" value={revoked.length} icon={Trash2} tone="neutral" hint="kept for the record" />
                    <StatTile
                        label="Aggregator keys"
                        value={active.filter((k) => k.isMaster).length}
                        icon={ShieldAlert}
                        tone={active.some((k) => k.isMaster) ? 'warning' : 'neutral'}
                        hint="can write for any operator"
                    />
                    <StatTile
                        label="Recoverable"
                        value={`${active.filter((k) => k.key).length}/${active.length}`}
                        icon={Key}
                        tone="neutral"
                        hint="value can be shown again"
                    />
                </StatGrid>

                <Panel
                    title="How a partner authenticates"
                    subtitle="Send the key as an x-api-key header. It is never passed in the URL or the body."
                    icon={Terminal}
                    actions={
                        <a
                            href="/open-data/docs"
                            className="btn btn-ghost btn-sm"
                        >
                            <BookOpen size={14} />
                            Read the docs
                        </a>
                    }
                >
                    <CodeBlock tabs={authSamples(null)} maxHeight="18rem" />
                </Panel>
            </div>

            <SplitLayout
                aside={
                    <Card>
                        <CardHeader
                            title="Create a key"
                            subtitle="Name it after whoever will use it, so you know what to revoke later."
                            icon={Plus}
                        />
                        <CardBody>
                            <form onSubmit={createKey} className="space-y-4">
                                <TextField
                                    label="What is this key for?"
                                    placeholder="e.g. Zapmap production feed"
                                    value={form.name}
                                    onChange={(v) => setForm({ ...form, name: v })}
                                    required
                                />

                                {isSuperAdmin && (
                                    <SelectField
                                        label="Operator"
                                        hint="The company this key can act for."
                                        value={form.companyId}
                                        onChange={(v) => setForm({ ...form, companyId: v })}
                                        options={companies.map((c) => ({ value: String(c.id), label: c.name }))}
                                        placeholder="Choose an operator"
                                    />
                                )}

                                {isSuperAdmin && (
                                    <>
                                        <hr className="divider" />
                                        <ToggleField
                                            label="Aggregator key"
                                            hint="Lets this key read and overwrite data for any operator, and create operators that don't exist yet."
                                            checked={form.isMaster}
                                            onChange={(v) => setForm({ ...form, isMaster: v })}
                                        />
                                        {form.isMaster && (
                                            <Callout tone="warning" icon={ShieldAlert} title="Only for a trusted integrator">
                                                Anyone holding this key can create and fully overwrite any operator&apos;s
                                                sites, charge points and connectors.
                                            </Callout>
                                        )}
                                    </>
                                )}

                                <Button type="submit" variant="primary" icon={Key} loading={creating} className="w-full">
                                    Create key
                                </Button>
                            </form>
                        </CardBody>
                    </Card>
                }
            >
                <Card>
                    <CardHeader
                        title="Active keys"
                        subtitle={`${active.length} key${active.length === 1 ? '' : 's'} currently working.`}
                        icon={ShieldCheck}
                    />
                    {active.length === 0 ? (
                        <EmptyState
                            icon={Key}
                            title="No active keys"
                            description="Create one to let a partner read your data or push updates in."
                        />
                    ) : (
                        <ul className="divide-y divide-ink-100">
                            {active.map((key) => (
                                <KeyRow
                                    key={key.id}
                                    apiKey={key}
                                    isSuperAdmin={isSuperAdmin}
                                    revealed={Boolean(revealed[key.id])}
                                    copied={copiedId === key.id}
                                    toggling={togglingId === key.id}
                                    onReveal={() => setRevealed((r) => ({ ...r, [key.id]: !r[key.id] }))}
                                    onCopy={() => copyKey(key)}
                                    onToggleMaster={() => toggleMaster(key)}
                                    onRevoke={() => setPendingRevoke(key)}
                                />
                            ))}
                        </ul>
                    )}
                </Card>

                {revoked.length > 0 && (
                    <Card>
                        <CardHeader
                            title="Revoked keys"
                            subtitle="Kept for your records. These no longer authenticate."
                            icon={Trash2}
                        />
                        <ul className="divide-y divide-ink-100">
                            {revoked.map((key) => (
                                <li key={key.id} className="flex flex-wrap items-center gap-2 px-5 py-3 opacity-70">
                                    <span className="text-sm text-ink-700">{key.name}</span>
                                    {isSuperAdmin && key.company?.name && (
                                        <Badge tone="neutral"><Building2 size={11} />{key.company.name}</Badge>
                                    )}
                                    <Badge tone="danger">Revoked</Badge>
                                    <span className="ml-auto text-xs text-ink-400">Created {formatDate(key.createdAt)}</span>
                                </li>
                            ))}
                        </ul>
                    </Card>
                )}
            </SplitLayout>

            <Modal
                open={Boolean(newKey)}
                onClose={() => setNewKey(null)}
                size="md"
                title="Your new API key"
                description="Copy it now, or come back for it any time — it stays recoverable from this screen."
                icon={Key}
                footer={<Button variant="primary" onClick={() => setNewKey(null)}>Done</Button>}
            >
                <div className="space-y-4">
                    <div className="flex items-center gap-2 rounded-xl border border-ink-200 bg-ink-50 p-3">
                        <code className="min-w-0 flex-1 break-all font-mono text-xs text-ink-900">{newKey?.key}</code>
                        <Button
                            type="button"
                            variant="dark"
                            size="sm"
                            icon={copiedId === 'new' ? Check : Copy}
                            onClick={async () => {
                                await navigator.clipboard.writeText(newKey.key);
                                setCopiedId('new');
                                setTimeout(() => setCopiedId(null), 1800);
                            }}
                        >
                            {copiedId === 'new' ? 'Copied' : 'Copy'}
                        </Button>
                    </div>

                    <Callout tone="neutral" icon={ShieldCheck} title="How to use it">
                        Send it as an <code className="kbd-mono">x-api-key</code> header on requests to the partner
                        endpoints. Treat it like a password.
                    </Callout>

                    {/* The samples carry this key inline so they can be copied and run
                        as-is. Only rendered inside the modal, which is already the one
                        place the raw value is on screen. */}
                    {newKey?.key && <CodeBlock tabs={authSamples(newKey.key)} maxHeight="16rem" />}

                    {newKey?.isMaster && (
                        <Callout tone="warning" icon={ShieldAlert} title="This is an aggregator key">
                            It can create and overwrite data for any operator on the platform.
                        </Callout>
                    )}
                </div>
            </Modal>

            <ConfirmDialog
                open={Boolean(pendingRevoke)}
                onClose={() => setPendingRevoke(null)}
                onConfirm={confirmRevoke}
                loading={revoking}
                title="Revoke this key?"
                confirmLabel="Revoke key"
                message={
                    <>
                        <p>
                            <span className="font-medium text-ink-900">{pendingRevoke?.name}</span> stops working
                            immediately. Anything using it to read or push data will start failing.
                        </p>
                        <p className="mt-2">You can create a replacement afterwards.</p>
                    </>
                }
            />
        </>
    );
}

function KeyRow({ apiKey, isSuperAdmin, revealed, copied, toggling, onReveal, onCopy, onToggleMaster, onRevoke }) {
    const recoverable = Boolean(apiKey.key);

    return (
        <li className="flex flex-col gap-3 px-5 py-4 transition-colors hover:bg-ink-50/60 lg:flex-row lg:items-center lg:justify-between">
            <div className="min-w-0 flex-1 space-y-2">
                <div className="flex flex-wrap items-center gap-2">
                    <span className="text-sm font-medium text-ink-900">{apiKey.name}</span>
                    {isSuperAdmin && apiKey.company?.name && (
                        <Badge tone="neutral"><Building2 size={11} />{apiKey.company.name}</Badge>
                    )}
                    {apiKey.isMaster && <Badge tone="info" icon={ShieldCheck}>Aggregator</Badge>}
                    <span className="text-xs text-ink-400">Created {formatDate(apiKey.createdAt)}</span>
                </div>

                {recoverable ? (
                    <div className="flex w-fit max-w-full items-center gap-1.5 rounded-lg border border-ink-200 bg-ink-50 px-2.5 py-1.5">
                        <code className="truncate font-mono text-xs text-ink-700">
                            {revealed ? apiKey.key : `${apiKey.key.slice(0, 8)}${'•'.repeat(28)}`}
                        </code>
                        <button
                            type="button"
                            onClick={onReveal}
                            className="shrink-0 cursor-pointer rounded p-1 text-ink-400 hover:text-ink-800"
                            aria-label={revealed ? 'Hide key' : 'Reveal key'}
                        >
                            {revealed ? <EyeOff size={13} /> : <Eye size={13} />}
                        </button>
                        <button
                            type="button"
                            onClick={onCopy}
                            className="shrink-0 cursor-pointer rounded p-1 text-ink-400 hover:text-ink-800"
                            aria-label="Copy key"
                        >
                            {copied ? <Check size={13} className="text-volt-600" /> : <Copy size={13} />}
                        </button>
                    </div>
                ) : (
                    <p className="text-xs text-orange-700">
                        This key predates recoverable storage, so its value can&apos;t be shown again.
                        Revoke it and create a replacement if you need to hand it to someone.
                    </p>
                )}
            </div>

            <div className="flex shrink-0 items-center gap-2">
                {isSuperAdmin && (
                    <Button
                        type="button"
                        variant={apiKey.isMaster ? 'secondary' : 'secondary'}
                        size="sm"
                        loading={toggling}
                        onClick={onToggleMaster}
                    >
                        {apiKey.isMaster ? 'Remove aggregator' : 'Make aggregator'}
                    </Button>
                )}
                <Button type="button" variant="dangerGhost" size="sm" icon={Trash2} onClick={onRevoke}>
                    Revoke
                </Button>
            </div>
        </li>
    );
}
