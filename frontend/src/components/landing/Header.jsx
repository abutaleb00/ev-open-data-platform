'use client';

import { useState, useRef, useEffect } from 'react';
import Link from 'next/link';
import { useRouter, usePathname } from 'next/navigation';
import { useAuthStore } from '@/store/authStore';
import { Zap, LogOut, LayoutDashboard, ChevronDown, Settings, Menu, X, ArrowRight } from 'lucide-react';

const NAV_LINKS = [
    { label: 'Features', href: '/#features', section: 'features' },
    { label: 'How it works', href: '/#how-it-works', section: 'how-it-works' },
    { label: 'Live data', href: '/#stats', section: 'stats' },
    { label: 'OCPI standard', href: '/#compliance', section: 'compliance' },
];

export default function Header() {
    const router = useRouter();
    const pathname = usePathname();
    const { user, token, logout } = useAuthStore();

    const [isProfileOpen, setIsProfileOpen] = useState(false);
    const [isMobileMenuOpen, setIsMobileMenuOpen] = useState(false);
    const [activeSection, setActiveSection] = useState('hero');
    const [isScrolled, setIsScrolled] = useState(false);

    const dropdownRef = useRef(null);

    // Close the mobile drawer whenever the route changes underneath it.
    useEffect(() => {
        setIsMobileMenuOpen(false);
    }, [pathname]);

    // The drawer is a fixed overlay; letting the page scroll behind it is the
    // classic mobile-nav bug where the user loses their place on close.
    useEffect(() => {
        if (!isMobileMenuOpen) return;
        const previous = document.body.style.overflow;
        document.body.style.overflow = 'hidden';
        return () => { document.body.style.overflow = previous; };
    }, [isMobileMenuOpen]);

    // Shrink + solidify the bar once the hero has scrolled under it.
    useEffect(() => {
        const onScroll = () => setIsScrolled(window.scrollY > 8);
        onScroll();
        window.addEventListener('scroll', onScroll, { passive: true });
        return () => window.removeEventListener('scroll', onScroll);
    }, []);

    // Scroll-spy: highlight whichever same-page section is currently in view.
    // Only relevant on the home page, where these sections actually exist.
    useEffect(() => {
        if (pathname !== '/') return;

        const sections = ['hero', 'stats', 'features', 'how-it-works', 'compliance']
            .map((id) => document.getElementById(id))
            .filter(Boolean);

        if (sections.length === 0) return;

        const observer = new IntersectionObserver(
            (entries) => {
                entries.forEach((entry) => {
                    if (entry.isIntersecting) setActiveSection(entry.target.id);
                });
            },
            { rootMargin: '-40% 0px -55% 0px', threshold: 0 }
        );

        sections.forEach((section) => observer.observe(section));
        return () => observer.disconnect();
    }, [pathname]);

    useEffect(() => {
        function handleClickOutside(event) {
            if (dropdownRef.current && !dropdownRef.current.contains(event.target)) {
                setIsProfileOpen(false);
            }
        }
        document.addEventListener('mousedown', handleClickOutside);
        return () => document.removeEventListener('mousedown', handleClickOutside);
    }, []);

    const handleLogout = () => {
        logout();
        setIsProfileOpen(false);
        setIsMobileMenuOpen(false);
        router.push('/');
    };

    const dashboardHref = user?.role === 'SUPER_ADMIN' ? '/super-admin/dashboard' : '/company/dashboard';

    const getUserInitials = () => {
        if (user?.name) {
            return user.name.split(' ').map((n) => n[0]).join('').toUpperCase().slice(0, 2);
        }
        return user?.email ? user.email.charAt(0).toUpperCase() : 'U';
    };

    const isLinkActive = (link) => pathname === '/' && activeSection === link.section;

    return (
        <header
            className={[
                'sticky top-0 z-50 transition-all duration-200',
                isScrolled
                    ? 'bg-white/90 backdrop-blur-md border-b border-ink-200 shadow-[0_1px_16px_-8px_rgb(17_26_39/0.25)]'
                    : 'bg-white/70 backdrop-blur-md border-b border-transparent',
            ].join(' ')}
        >
            <div className="mx-auto w-full max-w-7xl px-4 sm:px-6 lg:px-8">
                <div className={`flex items-center justify-between transition-all duration-200 ${isScrolled ? 'h-16' : 'h-18'}`}>

                    {/* Brand */}
                    <Link prefetch={false} href="/" className="group z-50 flex shrink-0 items-center gap-2.5">
                        <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-brand-500 text-ink-950 shadow-sm shadow-brand-500/30 transition-transform group-hover:scale-105">
                            <Zap size={19} fill="currentColor" />
                        </span>
                        <span className="flex flex-col leading-none">
                            <span className="text-base font-bold tracking-tight text-ink-900">EV Data Hub</span>
                            <span className="mt-0.5 hidden text-[10px] font-semibold uppercase tracking-[0.14em] text-ink-400 sm:block">
                                Open charging data
                            </span>
                        </span>
                    </Link>

                    {/* Desktop nav */}
                    <nav className="hidden items-center gap-1 lg:flex">
                        {NAV_LINKS.map((link) => {
                            const active = isLinkActive(link);
                            return (
                                <Link
                                    prefetch={false}
                                    key={link.label}
                                    href={link.href}
                                    aria-current={active ? 'true' : undefined}
                                    className={[
                                        'relative rounded-lg px-3 py-2 text-sm font-semibold transition-colors',
                                        active ? 'text-ink-900' : 'text-ink-500 hover:bg-ink-50 hover:text-ink-900',
                                    ].join(' ')}
                                >
                                    {link.label}
                                    <span
                                        className={[
                                            'absolute inset-x-3 -bottom-0.5 h-0.5 rounded-full bg-brand-500 transition-opacity',
                                            active ? 'opacity-100' : 'opacity-0',
                                        ].join(' ')}
                                    />
                                </Link>
                            );
                        })}
                    </nav>

                    {/* Actions */}
                    <div className="flex items-center gap-2 sm:gap-3">
                        {token && user ? (
                            <div className="relative z-50" ref={dropdownRef}>
                                <button
                                    onClick={() => setIsProfileOpen(!isProfileOpen)}
                                    aria-expanded={isProfileOpen}
                                    aria-haspopup="menu"
                                    className="flex cursor-pointer items-center gap-2 rounded-full border border-ink-200 bg-white p-1 pr-1.5 transition-colors hover:bg-ink-50 sm:pr-3"
                                >
                                    {user?.avatarUrl ? (
                                        <span className="h-8 w-8 shrink-0 overflow-hidden rounded-full border border-ink-200">
                                            <img src={user.avatarUrl} alt="" className="h-full w-full object-cover" />
                                        </span>
                                    ) : (
                                        <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-ink-900 text-[11px] font-bold tracking-wide text-white">
                                            {getUserInitials()}
                                        </span>
                                    )}
                                    <span className="hidden max-w-[110px] truncate text-sm font-semibold text-ink-800 sm:block">
                                        {user?.name || user?.email?.split('@')[0]}
                                    </span>
                                    <ChevronDown size={14} className={`hidden text-ink-400 transition-transform sm:block ${isProfileOpen ? 'rotate-180' : ''}`} />
                                </button>

                                {isProfileOpen && (
                                    <div className="absolute right-0 mt-2 w-60 origin-top-right overflow-hidden rounded-2xl border border-ink-200 bg-white py-1.5 shadow-xl">
                                        <div className="mb-1 border-b border-ink-100 bg-ink-50 px-4 py-3">
                                            <p className="truncate text-sm font-bold text-ink-900">{user?.name || 'Workspace user'}</p>
                                            <p className="mt-0.5 truncate text-xs text-ink-500">{user?.email}</p>
                                        </div>

                                        <Link prefetch={false} href={dashboardHref} onClick={() => setIsProfileOpen(false)} className="flex items-center gap-2.5 px-4 py-2.5 text-sm font-semibold text-ink-600 transition-colors hover:bg-ink-50 hover:text-ink-900">
                                            <LayoutDashboard size={15} className="text-ink-400" />
                                            Go to workspace
                                        </Link>

                                        <Link prefetch={false} href="/settings" onClick={() => setIsProfileOpen(false)} className="flex items-center gap-2.5 px-4 py-2.5 text-sm font-semibold text-ink-600 transition-colors hover:bg-ink-50 hover:text-ink-900">
                                            <Settings size={15} className="text-ink-400" />
                                            Account settings
                                        </Link>

                                        <div className="my-1 h-px bg-ink-100" />

                                        <button
                                            onClick={handleLogout}
                                            className="flex w-full cursor-pointer items-center gap-2.5 px-4 py-2.5 text-sm font-semibold text-rose-600 transition-colors hover:bg-rose-50"
                                        >
                                            <LogOut size={15} />
                                            Sign out
                                        </button>
                                    </div>
                                )}
                            </div>
                        ) : (
                            <div className="hidden items-center gap-2 sm:flex">
                                <Link
                                    prefetch={false}
                                    href="/login"
                                    className="rounded-xl px-3.5 py-2.5 text-sm font-semibold text-ink-700 transition-colors hover:bg-ink-50 hover:text-ink-900"
                                >
                                    Sign in
                                </Link>
                                <Link
                                    prefetch={false}
                                    href="/register"
                                    className="inline-flex items-center gap-1.5 whitespace-nowrap rounded-xl bg-ink-900 px-4 py-2.5 text-sm font-semibold text-white shadow-sm transition-colors hover:bg-ink-800"
                                >
                                    Get started
                                    <ArrowRight size={15} />
                                </Link>
                            </div>
                        )}

                        <button
                            onClick={() => setIsMobileMenuOpen(!isMobileMenuOpen)}
                            className="z-50 cursor-pointer rounded-xl border border-ink-200 p-2 text-ink-600 transition-colors hover:bg-ink-50 hover:text-ink-900 lg:hidden"
                            aria-label={isMobileMenuOpen ? 'Close menu' : 'Open menu'}
                            aria-expanded={isMobileMenuOpen}
                        >
                            {isMobileMenuOpen ? <X size={20} /> : <Menu size={20} />}
                        </button>
                    </div>
                </div>
            </div>

            {/* Mobile drawer */}
            {isMobileMenuOpen && (
                <>
                    <div
                        className="fixed inset-0 top-16 z-30 bg-ink-950/20 lg:hidden"
                        onClick={() => setIsMobileMenuOpen(false)}
                        aria-hidden="true"
                    />
                    <div className="fixed inset-x-0 top-16 z-40 max-h-[calc(100dvh-4rem)] overflow-y-auto border-b border-ink-200 bg-white shadow-xl lg:hidden">
                        <nav className="flex flex-col gap-1 px-4 py-4 sm:px-6">
                            {NAV_LINKS.map((link) => {
                                const active = isLinkActive(link);
                                return (
                                    <Link
                                        prefetch={false}
                                        key={link.label}
                                        href={link.href}
                                        onClick={() => setIsMobileMenuOpen(false)}
                                        className={[
                                            'rounded-xl px-3 py-3 text-sm font-semibold transition-colors',
                                            active ? 'bg-brand-50 text-ink-900 ring-1 ring-brand-200' : 'text-ink-600 hover:bg-ink-50',
                                        ].join(' ')}
                                    >
                                        {link.label}
                                    </Link>
                                );
                            })}

                            {!token && (
                                <div className="mt-3 flex flex-col gap-2 border-t border-ink-100 pt-4">
                                    <Link
                                        prefetch={false}
                                        href="/register"
                                        onClick={() => setIsMobileMenuOpen(false)}
                                        className="inline-flex w-full items-center justify-center gap-1.5 rounded-xl bg-brand-500 px-4 py-3 text-sm font-bold text-ink-950 transition-colors hover:bg-brand-400"
                                    >
                                        Create an account
                                        <ArrowRight size={15} />
                                    </Link>
                                    <Link
                                        prefetch={false}
                                        href="/login"
                                        onClick={() => setIsMobileMenuOpen(false)}
                                        className="w-full rounded-xl border border-ink-200 px-4 py-3 text-center text-sm font-semibold text-ink-700 transition-colors hover:bg-ink-50"
                                    >
                                        Sign in
                                    </Link>
                                </div>
                            )}
                        </nav>
                    </div>
                </>
            )}
        </header>
    );
}
