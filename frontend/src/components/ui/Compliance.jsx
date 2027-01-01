'use client';

import { AlertTriangle, CheckCircle2, ShieldCheck, XCircle } from 'lucide-react';
import { Badge, Card, CardBody, CardHeader, EmptyState } from './primitives';

/**
 * Renders the report from GET /open-data/compliance/:id.
 *
 * The backend repairs what it can and omits what it can't, so a feed is always
 * valid - which means the data-quality problem is invisible unless it is shown
 * here. Every issue carries a plain-language `message` (what is wrong) and
 * `fix` (what to do), and that is what the host reads.
 */

const STATUS_META = {
    ready: { tone: 'success', icon: CheckCircle2, label: 'Ready to publish', ring: 'text-volt-500' },
    attention: { tone: 'warning', icon: AlertTriangle, label: 'Needs attention', ring: 'text-orange-400' },
    blocked: { tone: 'danger', icon: XCircle, label: 'Not compliant', ring: 'text-rose-500' }
};

export function ComplianceScore({ score = 0, status = 'ready', size = 72, className = '' }) {
    const meta = STATUS_META[status] || STATUS_META.ready;
    const radius = 28;
    const circumference = 2 * Math.PI * radius;
    const dash = (Math.max(0, Math.min(100, score)) / 100) * circumference;

    // The label was a fixed text-base regardless of `size`, so a three-digit
    // score ("100") spilled out of the ring everywhere the component is
    // rendered small - the sites table at 30px especially. Fit it instead:
    // the usable width inside the stroke is (2r - strokeWidth)/64 of `size`,
    // and a tabular digit is ~0.6em wide. Capped so the large instance keeps
    // roughly the weight it had.
    const label = String(Math.round(score));
    const innerWidth = size * ((2 * radius - 6) / 64);
    const fontSize = Math.min(18, (innerWidth * 0.85) / (label.length * 0.6));

    return (
        <div className={`relative shrink-0 ${className}`} style={{ width: size, height: size }}>
            <svg viewBox="0 0 64 64" className="h-full w-full -rotate-90">
                <circle cx="32" cy="32" r={radius} fill="none" strokeWidth="6" className="stroke-ink-200" />
                <circle
                    cx="32"
                    cy="32"
                    r={radius}
                    fill="none"
                    strokeWidth="6"
                    strokeLinecap="round"
                    strokeDasharray={`${dash} ${circumference}`}
                    className={`stroke-current ${meta.ring}`}
                />
            </svg>
            <div className="absolute inset-0 flex items-center justify-center">
                <span
                    className="font-semibold leading-none tabular-nums text-ink-900"
                    style={{ fontSize: `${fontSize}px` }}
                >
                    {label}
                </span>
            </div>
        </div>
    );
}

export function ComplianceIssueList({ issues = [], onFocusField, className = '' }) {
    if (issues.length === 0) {
        return (
            <EmptyState
                icon={ShieldCheck}
                title="Nothing to fix"
                description="This site meets OCPI 2.2.1 and has the reference data the Public Charge Point Regulations 2023 expect."
                className={className}
            />
        );
    }

    const errors = issues.filter((i) => i.level === 'error');
    const warnings = issues.filter((i) => i.level !== 'error');

    return (
        <div className={['space-y-5', className].filter(Boolean).join(' ')}>
            {errors.length > 0 && (
                <IssueGroup
                    title="Must fix"
                    caption="These break OCPI 2.2.1. The feed is publishing a repaired value, or leaving the field out."
                    tone="danger"
                    issues={errors}
                    onFocusField={onFocusField}
                />
            )}
            {warnings.length > 0 && (
                <IssueGroup
                    title="Should fix"
                    caption="Valid OCPI, but incomplete for the Public Charge Point Regulations 2023 or unhelpful to drivers."
                    tone="warning"
                    issues={warnings}
                    onFocusField={onFocusField}
                />
            )}
        </div>
    );
}

function IssueGroup({ title, caption, tone, issues, onFocusField }) {
    const Icon = tone === 'danger' ? XCircle : AlertTriangle;
    const accent = tone === 'danger' ? 'text-rose-500' : 'text-orange-500';

    return (
        <section>
            <div className="mb-2 flex items-center gap-2">
                <Icon size={15} strokeWidth={2} className={accent} />
                <h3 className="text-sm font-semibold text-ink-800">{title}</h3>
                <Badge tone={tone}>{issues.length}</Badge>
            </div>
            <p className="mb-3 text-xs leading-relaxed text-ink-500">{caption}</p>

            <ul className="space-y-2">
                {issues.map((issue, index) => (
                    <li
                        key={`${issue.path}-${issue.field}-${index}`}
                        className="rounded-xl border border-ink-200 bg-white px-3.5 py-3"
                    >
                        <div className="flex flex-wrap items-center gap-2">
                            <code className="kbd-mono">{issue.field}</code>
                            {issue.path && issue.path !== 'location' && (
                                <span className="text-xs text-ink-400">{issue.path}</span>
                            )}
                            {onFocusField && (
                                <button
                                    type="button"
                                    onClick={() => onFocusField(issue)}
                                    className="ml-auto cursor-pointer text-xs font-medium text-brand-700 underline decoration-brand-200 underline-offset-2 hover:decoration-brand-500"
                                >
                                    Go to field
                                </button>
                            )}
                        </div>
                        <p className="mt-1.5 text-sm leading-relaxed text-ink-800">{issue.message}</p>
                        {issue.fix && (
                            <p className="mt-1 text-xs leading-relaxed text-ink-500">
                                <span className="font-medium text-ink-600">Fix: </span>
                                {issue.fix}
                            </p>
                        )}
                    </li>
                ))}
            </ul>
        </section>
    );
}

export function CompliancePanel({ report, onFocusField, actions, className = '' }) {
    if (!report) return null;

    const meta = STATUS_META[report.status] || STATUS_META.ready;
    const MetaIcon = meta.icon;

    return (
        <Card className={className}>
            <CardHeader
                title="OCPI 2.2.1 readiness"
                subtitle="What a data consumer would find wrong with this site right now."
                icon={ShieldCheck}
                actions={actions}
            />
            <CardBody className="space-y-5">
                <div className="flex items-center gap-4">
                    <ComplianceScore score={report.score} status={report.status} />
                    <div className="min-w-0 space-y-1.5">
                        <Badge tone={meta.tone} icon={MetaIcon}>{meta.label}</Badge>
                        <p className="text-xs leading-relaxed text-ink-500">
                            {report.errorCount > 0
                                ? `${report.errorCount} ${report.errorCount === 1 ? 'error' : 'errors'}`
                                : 'No errors'}
                            {report.warningCount > 0 && `, ${report.warningCount} ${report.warningCount === 1 ? 'warning' : 'warnings'}`}
                            .
                        </p>
                    </div>
                </div>

                <hr className="divider" />

                <ComplianceIssueList issues={report.issues} onFocusField={onFocusField} />
            </CardBody>
        </Card>
    );
}
