'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import {
    AlertTriangle, CheckCircle2, ExternalLink, PencilLine, RefreshCw,
    ShieldCheck, TrendingUp, XCircle
} from 'lucide-react';

import api from '@/lib/axios';
import {
    Badge, Button, Card, CardBody, CardHeader, ComplianceScore, DataTable,
    EmptyState, LoadingBlock, PageHeader, Panel, SearchInput, Segmented,
    StatGrid, StatTile, Toolbar, useToast, toastApiError
} from '@/components/ui';

/**
 * Data quality across every site the signed-in user can see.
 *
 * The public feed is always valid OCPI, because the serializer repairs or omits
 * whatever it has to. That means a host has no way of noticing their data is
 * thin or wrong unless something shows them - this screen is that something,
 * and it ranks the work by how many sites each problem affects.
 */

const FILTERS = [
    { value: 'all', label: 'All sites' },
    { value: 'blocked', label: 'Not compliant' },
    { value: 'attention', label: 'Needs attention' },
    { value: 'ready', label: 'Ready' }
];

export default function DataQualityPage() {
    const toast = useToast();

    const [loading, setLoading] = useState(true);
    const [refreshing, setRefreshing] = useState(false);
    const [report, setReport] = useState(null);
    const [filter, setFilter] = useState('all');
    const [search, setSearch] = useState('');

    const load = useCallback(async () => {
        try {
            const response = await api.get('/open-data/compliance');
            setReport(response.data?.data || null);
        } catch (error) {
            toastApiError(toast, error, 'Could not load data quality.');
        } finally {
            setLoading(false);
            setRefreshing(false);
        }
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, []);

    useEffect(() => { load(); }, [load]);

    const rows = useMemo(() => {
        const locations = report?.locations || [];
        const query = search.trim().toLowerCase();

        return locations.filter((location) => {
            if (filter !== 'all' && location.status !== filter) return false;
            if (!query) return true;
            return [location.name, location.city, location.postcode, location.company_name]
                .filter(Boolean)
                .some((value) => String(value).toLowerCase().includes(query));
        });
    }, [report, filter, search]);

    if (loading) return <LoadingBlock label="Checking your sites" sublabel="Auditing every record against OCPI 2.2.1." />;

    const summary = report?.summary || { total: 0, ready: 0, attention: 0, blocked: 0, averageScore: 100 };
    const topIssues = report?.top_issues || [];

    const columns = [
        {
            key: 'score',
            header: 'Score',
            width: '5.5rem',
            render: (row) => (
                <div className="flex items-center gap-2">
                    <ComplianceScore score={row.score} status={row.status} size={36} />
                </div>
            )
        },
        {
            key: 'name',
            header: 'Site',
            render: (row) => (
                <div className="min-w-0">
                    <p className="table-cell-strong truncate">{row.name || 'Untitled site'}</p>
                    <p className="truncate text-xs text-ink-500">
                        {[row.city, row.postcode].filter(Boolean).join(', ') || '—'}
                    </p>
                </div>
            )
        },
        {
            key: 'company_name',
            header: 'Operator',
            hideBelow: 'lg',
            render: (row) => <span className="text-ink-600">{row.company_name || '—'}</span>
        },
        {
            key: 'status',
            header: 'Status',
            render: (row) => <StatusPill status={row.status} />
        },
        {
            key: 'problems',
            header: 'Problems',
            hideBelow: 'sm',
            render: (row) => (
                <div className="flex flex-wrap gap-1.5">
                    {row.errorCount > 0 && <Badge tone="danger" icon={XCircle}>{row.errorCount} to fix</Badge>}
                    {row.warningCount > 0 && <Badge tone="warning" icon={AlertTriangle}>{row.warningCount} to review</Badge>}
                    {row.errorCount === 0 && row.warningCount === 0 && (
                        <Badge tone="success" icon={CheckCircle2}>Clean</Badge>
                    )}
                </div>
            )
        },
        {
            key: 'publish',
            header: 'On the feed',
            hideBelow: 'lg',
            render: (row) =>
                row.is_approved && row.publish
                    ? <Badge tone="success" dot>Published</Badge>
                    : <Badge tone="neutral" dot>{row.is_approved ? 'Not published' : 'Awaiting approval'}</Badge>
        },
        {
            key: 'action',
            header: '',
            align: 'right',
            width: '6rem',
            render: (row) => (
                <Link prefetch={false} href={`/locations/enrich?id=${row.id}`} className="btn btn-secondary btn-sm">
                    <PencilLine size={13} />
                    Fix
                </Link>
            )
        }
    ];

    return (
        <>
            <PageHeader
                title="Data quality"
                description="How your sites measure up against OCPI 2.2.1 and the Public Charge Point Regulations 2023, and exactly what to fix first."
                icon={ShieldCheck}
                breadcrumbs={[{ label: 'Open data' }, { label: 'Data quality' }]}
                actions={
                    <>
                        <a
                            href="https://www.gov.uk/government/publications/the-public-charge-point-regulations-2023-guidance/public-charge-point-regulations-2023-guidance"
                            target="_blank"
                            rel="noreferrer"
                            className="btn btn-secondary"
                        >
                            <ExternalLink size={15} />
                            PCPR 2023 guidance
                        </a>
                        <Button variant="primary" icon={RefreshCw} loading={refreshing} onClick={() => { setRefreshing(true); load(); }}>
                            Re-check
                        </Button>
                    </>
                }
            />

            <div className="space-y-5">
                <StatGrid columns={4}>
                    <StatTile
                        label="Average score"
                        value={`${summary.averageScore}/100`}
                        icon={TrendingUp}
                        tone={summary.averageScore >= 80 ? 'success' : summary.averageScore >= 50 ? 'warning' : 'danger'}
                        hint={`across ${summary.total} site${summary.total === 1 ? '' : 's'}`}
                    />
                    <StatTile
                        label="Ready to publish"
                        value={summary.ready}
                        icon={CheckCircle2}
                        tone="success"
                        hint="no errors or warnings"
                    />
                    <StatTile
                        label="Needs attention"
                        value={summary.attention}
                        icon={AlertTriangle}
                        tone="warning"
                        hint="valid, but incomplete"
                    />
                    <StatTile
                        label="Not compliant"
                        value={summary.blocked}
                        icon={XCircle}
                        tone="danger"
                        hint="publishing repaired or missing values"
                    />
                </StatGrid>

                {topIssues.length > 0 && (
                    <Panel
                        title="Fix these first"
                        subtitle="Ranked by how many of your sites each problem affects."
                        icon={TrendingUp}
                        bodyClassName="!p-0"
                    >
                        <ul className="divide-y divide-ink-100">
                            {topIssues.map((issue) => (
                                <li key={`${issue.level}-${issue.field}`} className="flex flex-wrap items-center gap-3 px-5 py-3">
                                    <Badge tone={issue.level === 'error' ? 'danger' : 'warning'}>
                                        {issue.locations} {issue.locations === 1 ? 'site' : 'sites'}
                                    </Badge>
                                    <code className="kbd-mono">{issue.field}</code>
                                    <span className="min-w-0 flex-1 text-sm text-ink-600">{issue.fix}</span>
                                </li>
                            ))}
                        </ul>
                    </Panel>
                )}

                <Card>
                    <Toolbar>
                        <SearchInput
                            value={search}
                            onChange={setSearch}
                            placeholder="Search by name, town, postcode or operator"
                            className="w-full lg:max-w-sm"
                        />
                        <Segmented
                            value={filter}
                            onChange={setFilter}
                            options={FILTERS.map((f) => ({
                                ...f,
                                label: f.value === 'all'
                                    ? `${f.label} (${summary.total})`
                                    : `${f.label} (${summary[f.value] ?? 0})`
                            }))}
                        />
                    </Toolbar>

                    <DataTable
                        columns={columns}
                        rows={rows}
                        empty={
                            <EmptyState
                                icon={summary.total === 0 ? ShieldCheck : CheckCircle2}
                                title={summary.total === 0 ? 'No sites yet' : 'Nothing matches that filter'}
                                description={
                                    summary.total === 0
                                        ? 'Once you add or sync a site, its data quality appears here.'
                                        : 'Try a different filter or clear the search.'
                                }
                            />
                        }
                    />
                </Card>
            </div>
        </>
    );
}

function StatusPill({ status }) {
    if (status === 'ready') return <Badge tone="success" icon={CheckCircle2}>Ready</Badge>;
    if (status === 'attention') return <Badge tone="warning" icon={AlertTriangle}>Attention</Badge>;
    return <Badge tone="danger" icon={XCircle}>Not compliant</Badge>;
}
