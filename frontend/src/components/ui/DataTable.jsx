'use client';

import { useMemo, useState } from 'react';
import { ChevronLeft, ChevronRight, ChevronsLeft, ChevronsRight, Inbox } from 'lucide-react';
import { EmptyState, SkeletonRows } from './primitives';

const PAGE_SIZE_OPTIONS = [10, 25, 50, 100];
const DEFAULT_PAGE_SIZE = 25;

/**
 * One table for the whole portal.
 *
 * columns: [{ key, header, render?, width?, align?, className?, hideBelow? }]
 *   render(row, index) -> node. Falls back to row[key].
 *   hideBelow: 'sm' | 'md' | 'lg' - drops the column on narrow screens instead
 *   of forcing a horizontal scroll for data that isn't the point of the screen.
 *
 * Paging is built in rather than bolted on per page, because it was only ever
 * wired up on two screens out of thirteen and every other table rendered its
 * entire result set. Three modes:
 *
 *   (default)           client-side. The footer hides itself while the rows fit
 *                       on one page, so short tables look exactly as before.
 *   pagination={false}  off entirely - for the dashboard's 5-row summaries.
 *   pagination={{...}}  server-side. Pass page/totalPages/totalRecords/limit
 *                       plus onPageChange and (optionally) onLimitChange, and
 *                       the same footer drives your query instead.
 */
export function DataTable({
    columns = [],
    rows = [],
    rowKey = (row, index) => row.id ?? index,
    loading = false,
    empty,
    onRowClick,
    footer,
    pagination,
    pageSize = DEFAULT_PAGE_SIZE,
    pageSizeOptions = PAGE_SIZE_OPTIONS,
    className = ''
}) {
    const server = pagination && typeof pagination === 'object' ? pagination : null;
    const paginate = pagination !== false;

    const [page, setPage] = useState(1);
    const [size, setSize] = useState(pageSize);

    // A caller's pageSize that isn't one of the options would leave the select
    // showing a different number from the one actually in effect, so fold it in.
    const sizeOptions = useMemo(
        () => (pageSizeOptions.includes(pageSize)
            ? pageSizeOptions
            : [...pageSizeOptions, pageSize].sort((a, b) => a - b)),
        [pageSizeOptions, pageSize]
    );

    // A filter or a reload can leave the viewer stranded past the last page.
    // Clamped while rendering rather than corrected in an effect: an effect
    // would render one empty frame first, then re-render to fix itself.
    const clientTotalPages = Math.max(1, Math.ceil(rows.length / size));
    const currentPage = Math.min(page, clientTotalPages);

    const visibleRows = useMemo(() => {
        if (server || !paginate) return rows;
        const start = (currentPage - 1) * size;
        return rows.slice(start, start + size);
    }, [server, paginate, rows, currentPage, size]);

    const hideClass = { sm: 'hidden sm:table-cell', md: 'hidden md:table-cell', lg: 'hidden lg:table-cell' };
    const alignClass = { right: 'text-right', center: 'text-center' };

    if (loading) {
        return (
            <div className="p-4">
                <SkeletonRows rows={6} />
            </div>
        );
    }

    if (rows.length === 0) {
        return (
            empty || (
                <EmptyState
                    icon={Inbox}
                    title="Nothing here yet"
                    description="When there is data to show, it will appear in this table."
                />
            )
        );
    }

    const footerProps = server
        ? {
            page: server.page,
            totalPages: server.totalPages,
            totalRecords: server.totalRecords,
            limit: server.limit,
            onPageChange: server.onPageChange,
            onLimitChange: server.onLimitChange,
            pageSizeOptions: sizeOptions,
        }
        : {
            page: currentPage,
            totalPages: clientTotalPages,
            totalRecords: rows.length,
            limit: size,
            onPageChange: setPage,
            onLimitChange: (next) => { setSize(next); setPage(1); },
            pageSizeOptions: sizeOptions,
        };

    // The footer is always present when paging is on, so the row count and the
    // rows-per-page control are in the same place on every screen. The page
    // buttons inside it hide themselves when there is only one page.
    const showFooter = paginate && rows.length > 0;

    return (
        // The table carries its own border and radius, so it is inset from the
        // card edges. Without this it butts straight against the toolbar above
        // and doubles up on the divider line.
        <div className="p-4">
            <div className={['table-wrap', className].filter(Boolean).join(' ')}>
                <table className="table">
                    <thead>
                        <tr>
                            {columns.map((col) => (
                                <th
                                    key={col.key}
                                    style={col.width ? { width: col.width } : undefined}
                                    className={[
                                        col.hideBelow ? hideClass[col.hideBelow] : '',
                                        alignClass[col.align] || ''
                                    ].filter(Boolean).join(' ')}
                                >
                                    {col.header}
                                </th>
                            ))}
                        </tr>
                    </thead>
                    <tbody>
                        {visibleRows.map((row, index) => (
                            <tr
                                key={rowKey(row, index)}
                                onClick={onRowClick ? () => onRowClick(row, index) : undefined}
                                className={onRowClick ? 'cursor-pointer' : undefined}
                            >
                                {columns.map((col) => (
                                    <td
                                        key={col.key}
                                        className={[
                                            col.hideBelow ? hideClass[col.hideBelow] : '',
                                            alignClass[col.align] || '',
                                            col.className || ''
                                        ].filter(Boolean).join(' ')}
                                    >
                                        {col.render ? col.render(row, index) : row[col.key]}
                                    </td>
                                ))}
                            </tr>
                        ))}
                    </tbody>
                    {footer && <tfoot>{footer}</tfoot>}
                </table>
            </div>

            {showFooter && <TableFooter {...footerProps} />}
        </div>
    );
}

/**
 * Builds the page buttons with an ellipsis, so 40 pages don't produce 40
 * buttons: always the first and last, and a window around the current page.
 */
function pageItems(page, totalPages) {
    if (totalPages <= 7) return Array.from({ length: totalPages }, (_, i) => i + 1);

    const items = [1];
    const from = Math.max(2, page - 1);
    const to = Math.min(totalPages - 1, page + 1);

    if (from > 2) items.push('…');
    for (let p = from; p <= to; p += 1) items.push(p);
    if (to < totalPages - 1) items.push('…');

    items.push(totalPages);
    return items;
}

export function TableFooter({
    page = 1,
    totalPages = 1,
    totalRecords,
    limit = DEFAULT_PAGE_SIZE,
    onPageChange,
    onLimitChange,
    pageSizeOptions = PAGE_SIZE_OPTIONS,
    className = ''
}) {
    const from = totalRecords === 0 ? 0 : (page - 1) * limit + 1;
    const to = Math.min(page * limit, totalRecords ?? page * limit);
    const go = (p) => onPageChange?.(Math.min(Math.max(1, p), totalPages));

    // The select must never display a number other than the page size actually
    // in effect. A caller limit outside the option list (the audit log's 20,
    // say) left <select value={20}> with nothing to match, so the browser fell
    // back to rendering the first option - the footer claimed 10 rows a page
    // while the table held 20.
    const options = pageSizeOptions.includes(limit)
        ? pageSizeOptions
        : [...pageSizeOptions, limit].sort((a, b) => a - b);

    return (
        <div
            className={[
                'mt-3 flex flex-col items-center justify-between gap-3 rounded-xl border border-ink-200 bg-ink-50 px-3 py-2.5 lg:flex-row',
                className
            ].filter(Boolean).join(' ')}
        >
            <div className="flex items-center gap-2">
                <label htmlFor="rows-per-page" className="text-xs font-semibold text-ink-600">
                    Rows per page
                </label>
                <select
                    id="rows-per-page"
                    value={limit}
                    onChange={(e) => onLimitChange?.(Number(e.target.value))}
                    disabled={!onLimitChange}
                    className="h-8 cursor-pointer rounded-lg border border-ink-200 bg-white px-2 text-xs font-semibold text-ink-800 transition-colors hover:border-ink-300 disabled:cursor-not-allowed disabled:opacity-60"
                >
                    {options.map((option) => (
                        <option key={option} value={option}>{option}</option>
                    ))}
                </select>
            </div>

            <p className="order-last text-xs text-ink-500 lg:order-none">
                Showing <span className="font-semibold text-ink-800">{from}</span>
                {'–'}
                <span className="font-semibold text-ink-800">{to}</span>
                {totalRecords !== undefined && (
                    <> of <span className="font-semibold text-ink-800">{totalRecords}</span></>
                )}
            </p>

            {/* One page of results needs no page buttons - the count beside it
                already says everything there is to know. */}
            {totalPages <= 1 ? <span aria-hidden="true" className="hidden lg:block lg:w-40" /> : (
            <nav className="flex items-center gap-1" aria-label="Pagination">
                <PageButton onClick={() => go(1)} disabled={page <= 1} label="First page">
                    <ChevronsLeft size={14} />
                </PageButton>
                <PageButton onClick={() => go(page - 1)} disabled={page <= 1} label="Previous page">
                    <ChevronLeft size={14} />
                </PageButton>

                {pageItems(page, totalPages).map((item, index) =>
                    item === '…' ? (
                        <span key={`gap-${index}`} className="px-1 text-xs text-ink-400">…</span>
                    ) : (
                        <button
                            key={item}
                            type="button"
                            onClick={() => go(item)}
                            aria-current={item === page ? 'page' : undefined}
                            className={[
                                'h-8 min-w-8 cursor-pointer rounded-lg px-2 text-xs font-semibold tabular-nums transition-colors',
                                item === page
                                    ? 'bg-brand-500 text-ink-950 shadow-sm'
                                    : 'border border-ink-200 bg-white text-ink-600 hover:border-ink-300 hover:text-ink-900'
                            ].join(' ')}
                        >
                            {item}
                        </button>
                    )
                )}

                <PageButton onClick={() => go(page + 1)} disabled={page >= totalPages} label="Next page">
                    <ChevronRight size={14} />
                </PageButton>
                <PageButton onClick={() => go(totalPages)} disabled={page >= totalPages} label="Last page">
                    <ChevronsRight size={14} />
                </PageButton>
            </nav>
            )}
        </div>
    );
}

function PageButton({ onClick, disabled, label, children }) {
    return (
        <button
            type="button"
            onClick={onClick}
            disabled={disabled}
            aria-label={label}
            className="flex h-8 w-8 cursor-pointer items-center justify-center rounded-lg border border-ink-200 bg-white text-ink-600 transition-colors hover:border-ink-300 hover:text-ink-900 disabled:cursor-not-allowed disabled:opacity-40 disabled:hover:border-ink-200 disabled:hover:text-ink-600"
        >
            {children}
        </button>
    );
}

/**
 * Standalone pagination bar, kept for the two screens that page on the server
 * and render it outside the table. New code should pass `pagination` to
 * DataTable instead.
 */
export function Pagination({ page, totalPages, totalRecords, limit, onChange, className = '' }) {
    if (!totalPages || totalPages <= 1) return null;

    return (
        <TableFooter
            page={page}
            totalPages={totalPages}
            totalRecords={totalRecords}
            limit={limit}
            onPageChange={onChange}
            className={['mt-0 rounded-none border-0 border-t bg-transparent px-4 py-3', className].filter(Boolean).join(' ')}
        />
    );
}
