'use client';

import { useCallback, useEffect, useState } from 'react';
import { Database, Globe, RefreshCw, ShieldAlert, User } from 'lucide-react';

import api from '@/lib/axios';
import { useAuthStore } from '@/store/authStore';
import { formatDateTime, formatRelative } from '@/lib/ocpi';
import { humanise } from '@/components/ui';
import {
    Badge, Button, Card, DataTable, EmptyState, LoadingBlock, PageHeader,
    SearchInput, SelectField, Toolbar, useToast, toastApiError
} from '@/components/ui';

const ACTIONS = ['CREATE', 'UPDATE', 'DELETE', 'LOGIN'];

const ENTITIES = [
    'USER', 'USER_STATUS', 'USER_SECURITY', 'COMPANY', 'COMPANY_STATUS',
    'LOCATION', 'LOCATION_METADATA', 'LOCATION_MEDIA', 'CHARGE_POINT',
    'CONNECTOR', 'TARIFF', 'API_KEY', 'SYSTEM_CONFIG'
];

const ACTION_TONES = { CREATE: 'success', UPDATE: 'info', DELETE: 'danger', LOGIN: 'neutral' };

// Must be one of DataTable's rows-per-page options, so the control starts on a
// value the user can actually pick again after changing it.
const DEFAULT_PAGE_SIZE = 25;

export default function AuditLogPage() {
    const { user } = useAuthStore();
    const toast = useToast();

    const [logs, setLogs] = useState([]);
    const [loading, setLoading] = useState(true);
    const [refreshing, setRefreshing] = useState(false);
    const [page, setPage] = useState(1);
    const [pageSize, setPageSize] = useState(DEFAULT_PAGE_SIZE);
    const [meta, setMeta] = useState({ total_records: 0, total_pages: 1 });

    const [search, setSearch] = useState('');
    const [action, setAction] = useState('');
    const [entity, setEntity] = useState('');

    const fetchLogs = useCallback(async (targetPage = 1, limit = pageSize) => {
        try {
            const response = await api.get('/audit', {
                params: {
                    page: targetPage,
                    limit,
                    ...(search.trim() && { search: search.trim() }),
                    ...(action && { action }),
                    ...(entity && { entity })
                }
            });

            if (response.data?.success) {
                setLogs(response.data.data);
                setMeta(response.data.meta || { total_records: response.data.data.length, total_pages: 1 });
                setPage(targetPage);
            }
        } catch (error) {
            toastApiError(toast, error, 'Could not load the audit log.');
        } finally {
            setLoading(false);
            setRefreshing(false);
        }
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [search, action, entity, pageSize]);

    // Filter changes reset to page one; the search box debounces so typing
    // doesn't fire a request per keystroke.
    useEffect(() => {
        if (!user) return undefined;
        const timer = setTimeout(() => fetchLogs(1), 300);
        return () => clearTimeout(timer);
    }, [user, fetchLogs]);

    // Changing rows-per-page re-queries from page one, so the footer's figures
    // and the rows on screen always describe the same request.
    const changePageSize = (next) => {
        setPageSize(next);
        fetchLogs(1, next);
    };

    const columns = [
        {
            key: 'when',
            header: 'When',
            width: '12rem',
            render: (log) => (
                <div className="min-w-0">
                    <p className="truncate text-ink-900">{formatRelative(log.timestamp)}</p>
                    <p className="truncate text-xs text-ink-500">{formatDateTime(log.timestamp)}</p>
                </div>
            )
        },
        {
            key: 'action',
            header: 'Action',
            width: '7rem',
            render: (log) => <Badge tone={ACTION_TONES[log.action] || 'neutral'}>{humanise(log.action)}</Badge>
        },
        {
            key: 'entity',
            header: 'What',
            hideBelow: 'sm',
            render: (log) => (
                <span className="flex items-center gap-1.5 text-ink-700">
                    <Database size={12} className="shrink-0 text-ink-400" />
                    {humanise(log.entity)}
                    {log.entityId ? <code className="kbd-mono">#{log.entityId}</code> : null}
                </span>
            )
        },
        {
            key: 'details',
            header: 'Details',
            render: (log) => <span className="text-ink-700">{log.details}</span>
        },
        {
            key: 'who',
            header: 'Who',
            hideBelow: 'lg',
            render: (log) => (
                <div className="min-w-0">
                    <p className="flex items-center gap-1.5 truncate text-ink-700">
                        <User size={12} className="shrink-0 text-ink-400" />
                        {log.user?.name || log.user?.email || 'System'}
                    </p>
                    {log.ipAddress && (
                        <p className="flex items-center gap-1.5 truncate font-mono text-xs text-ink-400">
                            <Globe size={10} className="shrink-0" />
                            {log.ipAddress}
                        </p>
                    )}
                </div>
            )
        }
    ];

    return (
        <>
            <PageHeader
                title="Audit log"
                description="Who changed what, and when. Every write to the platform is recorded here."
                icon={ShieldAlert}
                breadcrumbs={[{ label: 'Audit log' }]}
                meta={!loading && <Badge tone="neutral">{meta.total_records} entries</Badge>}
                actions={
                    <Button variant="secondary" icon={RefreshCw} loading={refreshing} onClick={() => { setRefreshing(true); fetchLogs(page); }}>
                        Refresh
                    </Button>
                }
            />

            <Card>
                <Toolbar>
                    <SearchInput
                        value={search}
                        onChange={setSearch}
                        placeholder="Search details, user or IP"
                        className="w-full lg:max-w-sm"
                    />
                    <div className="flex flex-wrap gap-2">
                        <SelectField
                            className="w-44"
                            value={action}
                            onChange={(v) => setAction(v || '')}
                            options={ACTIONS.map((a) => ({ value: a, label: humanise(a) }))}
                            placeholder="Any action"
                        />
                        <SelectField
                            className="w-52"
                            value={entity}
                            onChange={(v) => setEntity(v || '')}
                            options={ENTITIES.map((e) => ({ value: e, label: humanise(e) }))}
                            placeholder="Anything"
                        />
                    </div>
                </Toolbar>

                {loading ? (
                    <LoadingBlock label="Loading the audit log" />
                ) : (
                    <>
                        <DataTable
                            columns={columns}
                            rows={logs}
                            /* Server-side paging: the rows on screen are already
                               one page, so DataTable drives the footer from these
                               figures rather than slicing again. */
                            pagination={{
                                page,
                                totalPages: meta.total_pages,
                                totalRecords: meta.total_records,
                                limit: pageSize,
                                onPageChange: (next) => fetchLogs(next),
                                onLimitChange: changePageSize
                            }}
                            empty={
                                <EmptyState
                                    icon={ShieldAlert}
                                    title={search || action || entity ? 'Nothing matches those filters' : 'No activity recorded yet'}
                                    description={
                                        search || action || entity
                                            ? 'Try widening the filters or clearing the search.'
                                            : 'Changes to sites, charge points, users and keys all appear here.'
                                    }
                                />
                            }
                        />
                    </>
                )}
            </Card>
        </>
    );
}
