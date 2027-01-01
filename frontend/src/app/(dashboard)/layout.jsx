'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import { usePathname, useRouter } from 'next/navigation';
import Link from 'next/link';
import Cookies from 'js-cookie';
import {
    Activity, BarChart3, Building2, ChevronDown, ChevronLeft, ChevronRight,
    Globe, LayoutDashboard, Layers, LogOut, Menu, Settings, ShieldAlert,
    ShieldCheck, Zap, X
} from 'lucide-react';

import { useAuthStore } from '@/store/authStore';
import api from '@/lib/axios';
import BrandLoader from '@/components/BrandLoader';
import { ToastProvider } from '@/components/ui';

/* ==========================================================================
   Navigation

   Declared once, filtered by role. `roles` gates visibility only - the real
   authorisation is server-side on every fetch, because a static export has no
   middleware and a user can navigate straight to any URL.
   ========================================================================== */

const buildMenu = (dashboardHref) => [
    {
        label: 'Dashboard',
        icon: LayoutDashboard,
        href: dashboardHref,
        roles: ['SUPER_ADMIN', 'COMPANY_ADMIN', 'STAFF']
    },
    {
        label: 'Platform admin',
        icon: Building2,
        roles: ['SUPER_ADMIN'],
        submenu: [
            { label: 'Operators', href: '/super-admin/companies' },
            { label: 'Users', href: '/super-admin/users' },
            { label: 'Approvals', href: '/super-admin/approvals' },
            { label: 'System alerts', href: '/maintenance' }
        ]
    },
    {
        label: 'Infrastructure',
        icon: Zap,
        roles: ['SUPER_ADMIN', 'COMPANY_ADMIN', 'STAFF'],
        submenu: [
            { label: 'Sites', href: '/locations' },
            { label: 'Charge points', href: '/charge-points' },
            { label: 'Connectors', href: '/connectors' }
        ]
    },
    {
        label: 'Operations',
        icon: Activity,
        roles: ['SUPER_ADMIN', 'COMPANY_ADMIN', 'STAFF'],
        submenu: [{ label: 'Live sessions', href: '/sessions/live' }]
    },
    {
        label: 'Pricing',
        icon: Layers,
        roles: ['SUPER_ADMIN', 'COMPANY_ADMIN'],
        submenu: [
            { label: 'Tariffs', href: '/tariffs' },
            { label: 'Transactions', href: '/transactions' }
        ]
    },
    {
        label: 'Open data',
        icon: Globe,
        roles: ['SUPER_ADMIN', 'COMPANY_ADMIN'],
        submenu: [
            { label: 'Data quality', href: '/open-data/compliance' },
            { label: 'Feed preview', href: '/open-data/preview' },
            { label: 'API keys', href: '/open-data/keys' },
            { label: 'Traffic', href: '/open-data/traffic' },
            { label: 'Request logs', href: '/open-data/request-logs' }
        ]
    },
    {
        label: 'Analytics',
        icon: BarChart3,
        href: '/analytics',
        roles: ['SUPER_ADMIN', 'COMPANY_ADMIN']
    },
    {
        label: 'Audit log',
        icon: ShieldAlert,
        href: '/audit',
        roles: ['SUPER_ADMIN']
    },
    {
        label: 'Company settings',
        icon: Building2,
        href: '/company/settings',
        roles: ['COMPANY_ADMIN']
    },
    {
        label: 'Your profile',
        icon: Settings,
        href: '/settings',
        roles: ['SUPER_ADMIN', 'COMPANY_ADMIN', 'STAFF']
    }
];

// Slug -> browser tab title. The visible page title comes from each page's own
// <PageHeader>; this only drives document.title.
const ROUTE_TITLES = {
    dashboard: 'Dashboard',
    companies: 'Operators',
    users: 'Users',
    locations: 'Sites',
    enrich: 'Edit site',
    'charge-points': 'Charge points',
    connectors: 'Connectors',
    live: 'Live sessions',
    tariffs: 'Tariffs',
    transactions: 'Transactions',
    keys: 'API keys',
    preview: 'Feed preview',
    compliance: 'Data quality',
    traffic: 'Traffic',
    'request-logs': 'Request logs',
    settings: 'Settings',
    approvals: 'Approvals',
    maintenance: 'System alerts',
    audit: 'Audit log',
    analytics: 'Analytics'
};

const normalisePath = (path) => (path && path.length > 1 ? path.replace(/\/$/, '') : path || '/');

export default function DashboardLayout({ children }) {
    const router = useRouter();
    const pathname = usePathname();
    const { user, token, login, logout } = useAuthStore();

    const [isMounted, setIsMounted] = useState(false);
    const [isCollapsed, setIsCollapsed] = useState(false);
    const [isProfileOpen, setIsProfileOpen] = useState(false);
    const [isMobileOpen, setIsMobileOpen] = useState(false);
    const [openSubmenu, setOpenSubmenu] = useState(null);

    const profileRef = useRef(null);
    const dashboardHref = user?.role === 'SUPER_ADMIN' ? '/super-admin/dashboard' : '/company/dashboard';

    const menu = useMemo(
        () => buildMenu(dashboardHref).filter((item) => item.roles.includes(user?.role)),
        [dashboardHref, user?.role]
    );

    const isPathActive = (href) => {
        const target = normalisePath(href);
        const current = normalisePath(pathname);
        return current === target || current.startsWith(`${target}/`);
    };

    // Open the group containing the current route, and close the mobile drawer
    // whenever navigation happens.
    useEffect(() => {
        setIsMobileOpen(false);
        const active = menu.find((item) => item.submenu?.some((sub) => isPathActive(sub.href)));
        if (active) setOpenSubmenu(active.label);
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [pathname, menu]);

    useEffect(() => {
        setIsMounted(true);

        if (!token) {
            router.push('/login');
            return;
        }

        let active = true;
        api.get('/users/profile')
            .then((response) => {
                if (!active || !response.data?.success) return;
                login(response.data.data, Cookies.get('token') || token);
            })
            .catch((error) => {
                console.error('Failed to sync profile:', error);
            });

        return () => { active = false; };
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [token, router]);

    useEffect(() => {
        const onClickOutside = (event) => {
            if (profileRef.current && !profileRef.current.contains(event.target)) {
                setIsProfileOpen(false);
            }
        };
        document.addEventListener('mousedown', onClickOutside);
        return () => document.removeEventListener('mousedown', onClickOutside);
    }, []);

    useEffect(() => {
        const slug = pathname.split('/').filter(Boolean).pop() || 'dashboard';
        const title = ROUTE_TITLES[slug] || slug.replace(/-/g, ' ');
        document.title = `${title.charAt(0).toUpperCase()}${title.slice(1)} · EV Data Hub`;
    }, [pathname]);

    if (!isMounted || !token) {
        return (
            <BrandLoader
                fullscreen
                size="lg"
                label="Opening your workspace"
                sublabel="Checking your session and operator access."
            />
        );
    }

    const handleLogout = () => {
        logout();
        router.push('/login');
    };

    const initials = user?.name
        ? user.name.split(' ').map((part) => part[0]).join('').toUpperCase().slice(0, 2)
        : (user?.email?.charAt(0).toUpperCase() || 'U');

    const sidebarExpanded = !isCollapsed || isMobileOpen;

    return (
        <ToastProvider>
            <div className="workspace relative flex h-screen overflow-hidden bg-ink-50 font-sans text-ink-900">

                {isMobileOpen && (
                    <div
                        onClick={() => setIsMobileOpen(false)}
                        className="fixed inset-0 z-40 bg-ink-950/50 backdrop-blur-[2px] lg:hidden"
                    />
                )}

                {/* ---------------- Sidebar ---------------- */}
                <aside
                    className={[
                        'app-sidebar fixed inset-y-0 left-0 z-50 flex w-64 flex-col text-ink-300 transition-all duration-300 ease-in-out lg:static',
                        isMobileOpen ? 'translate-x-0' : '-translate-x-full lg:translate-x-0',
                        isCollapsed ? 'lg:w-[4.75rem]' : 'lg:w-64'
                    ].join(' ')}
                >
                    <button
                        onClick={() => setIsMobileOpen(false)}
                        className="absolute right-4 top-5 cursor-pointer rounded-lg bg-white/10 p-1.5 text-ink-300 hover:text-white lg:hidden"
                        aria-label="Close menu"
                    >
                        <X size={15} />
                    </button>

                    <button
                        onClick={() => setIsCollapsed((v) => !v)}
                        className="absolute -right-3 top-[1.4rem] z-50 hidden cursor-pointer rounded-full border border-ink-800 bg-ink-900 p-1.5 text-white shadow-lg transition-colors hover:bg-ink-800 lg:block"
                        aria-label={isCollapsed ? 'Expand sidebar' : 'Collapse sidebar'}
                    >
                        {isCollapsed ? <ChevronRight size={13} /> : <ChevronLeft size={13} />}
                    </button>

                    <Link
                        prefetch={false}
                        href={dashboardHref}
                        className="app-sidebar-brand flex h-16 shrink-0 items-center gap-3 px-4"
                    >
                        <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-brand-500 text-ink-950">
                            <Zap size={16} strokeWidth={2.5} fill="currentColor" />
                        </span>
                        {sidebarExpanded && (
                            <span className="flex min-w-0 flex-col">
                                <span className="truncate text-sm font-semibold tracking-tight text-white">EV Data Hub</span>
                                <span className="truncate text-[0.6875rem] text-ink-500">Open data platform</span>
                            </span>
                        )}
                    </Link>

                    <nav className="flex-1 space-y-1 overflow-y-auto px-2.5 py-4">
                        {menu.map((item) => {
                            const Icon = item.icon;
                            const isActiveLink = !item.submenu && item.href && isPathActive(item.href);
                            const isGroupActive = item.submenu?.some((sub) => isPathActive(sub.href));
                            const isExpanded = openSubmenu === item.label;

                            if (!item.submenu) {
                                return (
                                    <Link
                                        key={item.label}
                                        prefetch={false}
                                        href={item.href}
                                        title={!sidebarExpanded ? item.label : undefined}
                                        className={[
                                            'flex items-center rounded-xl px-3 py-2.5 transition-colors',
                                            isActiveLink
                                                ? 'bg-brand-500 font-semibold text-ink-950'
                                                : 'text-ink-400 hover:bg-white/5 hover:text-white',
                                            sidebarExpanded ? 'gap-3' : 'justify-center'
                                        ].join(' ')}
                                    >
                                        <Icon size={16} strokeWidth={2} />
                                        {sidebarExpanded && <span className="text-[0.8125rem] font-medium">{item.label}</span>}
                                    </Link>
                                );
                            }

                            return (
                                <div key={item.label}>
                                    <button
                                        onClick={() => {
                                            if (isCollapsed) setIsCollapsed(false);
                                            setOpenSubmenu(isExpanded ? null : item.label);
                                        }}
                                        title={!sidebarExpanded ? item.label : undefined}
                                        className={[
                                            'flex w-full cursor-pointer items-center justify-between rounded-xl px-3 py-2.5 text-left transition-colors',
                                            isGroupActive ? 'bg-white/10 text-white' : 'text-ink-400 hover:bg-white/5 hover:text-white'
                                        ].join(' ')}
                                    >
                                        <span className={`flex items-center ${sidebarExpanded ? 'gap-3' : 'w-full justify-center'}`}>
                                            <Icon size={16} strokeWidth={2} className={isGroupActive ? 'text-brand-500' : ''} />
                                            {sidebarExpanded && <span className="text-[0.8125rem] font-medium">{item.label}</span>}
                                        </span>
                                        {sidebarExpanded && (
                                            <ChevronDown
                                                size={14}
                                                className={`text-ink-500 transition-transform ${isExpanded ? 'rotate-180' : ''}`}
                                            />
                                        )}
                                    </button>

                                    {sidebarExpanded && (
                                        <div className={`grid transition-all duration-200 ${isExpanded ? 'grid-rows-[1fr] opacity-100' : 'grid-rows-[0fr] opacity-0'}`}>
                                            <div className="overflow-hidden">
                                                <div className="ml-5 mt-1 space-y-0.5 border-l border-white/10 py-1 pl-3 pr-1">
                                                    {item.submenu.map((sub) => {
                                                        const isSubActive = isPathActive(sub.href);
                                                        return (
                                                            <Link
                                                                key={sub.label}
                                                                prefetch={false}
                                                                href={sub.href}
                                                                className={[
                                                                    'flex items-center gap-2.5 rounded-lg px-3 py-2 text-[0.8125rem] transition-colors',
                                                                    isSubActive
                                                                        ? 'bg-brand-500 font-semibold text-ink-950'
                                                                        : 'text-ink-400 hover:bg-white/5 hover:text-ink-100'
                                                                ].join(' ')}
                                                            >
                                                                <span className={`h-1.5 w-1.5 shrink-0 rounded-full ${isSubActive ? 'bg-ink-950' : 'bg-ink-600'}`} />
                                                                {sub.label}
                                                            </Link>
                                                        );
                                                    })}
                                                </div>
                                            </div>
                                        </div>
                                    )}
                                </div>
                            );
                        })}
                    </nav>

                    {sidebarExpanded && (
                        <div className="app-sidebar-footer mx-2.5 mb-4 flex items-center gap-3 rounded-xl p-3">
                            <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-brand-500/15 text-brand-500">
                                <ShieldCheck size={15} />
                            </span>
                            <div className="min-w-0">
                                <p className="text-[0.6875rem] text-ink-500">Signed in as</p>
                                <p className="truncate text-xs font-medium text-white">
                                    {user?.role?.replaceAll('_', ' ').toLowerCase().replace(/^./, (c) => c.toUpperCase())}
                                </p>
                            </div>
                        </div>
                    )}
                </aside>

                {/* ---------------- Main column ---------------- */}
                <div className="flex min-w-0 flex-1 flex-col">
                    <header className="flex h-16 shrink-0 items-center justify-between gap-4 border-b border-ink-200 bg-white px-4 sm:px-6">
                        <div className="flex min-w-0 items-center gap-3">
                            <button
                                onClick={() => setIsMobileOpen(true)}
                                className="cursor-pointer rounded-lg p-2 text-ink-500 transition-colors hover:bg-ink-100 hover:text-ink-900 lg:hidden"
                                aria-label="Open menu"
                            >
                                <Menu size={18} />
                            </button>

                            {/* Brand stays visible in the header on mobile, where the
                                sidebar is off-canvas and would otherwise take the
                                product identity with it. */}
                            <Link prefetch={false} href={dashboardHref} className="flex items-center gap-2.5 lg:hidden">
                                <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-ink-950 text-brand-500">
                                    <Zap size={15} strokeWidth={2.5} fill="currentColor" />
                                </span>
                                <span className="text-sm font-semibold tracking-tight">EV Data Hub</span>
                            </Link>

                            <span className="hidden min-w-0 items-center gap-2 lg:flex">
                                <span className="truncate text-sm font-medium text-ink-800">
                                    {user?.company?.name || (user?.role === 'SUPER_ADMIN' ? 'All operators' : 'Your operator')}
                                </span>
                            </span>
                        </div>

                        <div className="relative shrink-0" ref={profileRef}>
                            <button
                                onClick={() => setIsProfileOpen((v) => !v)}
                                className="flex cursor-pointer items-center gap-2.5 rounded-full border border-transparent p-1 pr-2 transition-colors hover:border-ink-200 hover:bg-ink-50"
                            >
                                {user?.avatarUrl ? (
                                    <img
                                        src={user.avatarUrl}
                                        alt=""
                                        className="h-8 w-8 shrink-0 rounded-full border border-ink-200 object-cover"
                                    />
                                ) : (
                                    <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-ink-900 text-[0.6875rem] font-semibold tracking-wide text-white">
                                        {initials}
                                    </span>
                                )}
                                <span className="hidden flex-col items-start sm:flex">
                                    <span className="max-w-[10rem] truncate text-sm font-medium leading-tight text-ink-800">
                                        {user?.name || user?.email?.split('@')[0]}
                                    </span>
                                    <span className="text-[0.6875rem] leading-tight text-ink-400">
                                        {user?.role?.replaceAll('_', ' ').toLowerCase().replace(/^./, (c) => c.toUpperCase())}
                                    </span>
                                </span>
                                <ChevronDown size={13} className="hidden text-ink-400 sm:block" />
                            </button>

                            {isProfileOpen && (
                                <div className="animate-pop-in absolute right-0 z-50 mt-2 w-60 overflow-hidden rounded-xl border border-ink-200 bg-white shadow-[var(--shadow-pop)]">
                                    <div className="border-b border-ink-100 bg-ink-50 px-4 py-3">
                                        <p className="truncate text-sm font-semibold text-ink-900">{user?.name || 'Operator'}</p>
                                        <p className="mt-0.5 truncate text-xs text-ink-500">{user?.email}</p>
                                    </div>
                                    <Link
                                        prefetch={false}
                                        href="/settings"
                                        onClick={() => setIsProfileOpen(false)}
                                        className="flex items-center gap-2.5 px-4 py-2.5 text-sm text-ink-600 transition-colors hover:bg-ink-50 hover:text-ink-900"
                                    >
                                        <Settings size={14} className="text-ink-400" />
                                        Account settings
                                    </Link>
                                    <hr className="divider" />
                                    <button
                                        onClick={handleLogout}
                                        className="flex w-full cursor-pointer items-center gap-2.5 px-4 py-2.5 text-left text-sm font-medium text-rose-600 transition-colors hover:bg-rose-50"
                                    >
                                        <LogOut size={14} />
                                        Sign out
                                    </button>
                                </div>
                            )}
                        </div>
                    </header>

                    {/* Full width. Content decides its own max width where a
                        narrow measure genuinely reads better (forms); tables and
                        dashboards use the whole screen. */}
                    <main className="flex-1 overflow-y-auto px-4 py-5 sm:px-6 sm:py-6 lg:px-8">
                        {children}
                    </main>
                </div>
            </div>
        </ToastProvider>
    );
}
