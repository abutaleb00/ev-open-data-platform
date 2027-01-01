'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import Cookies from 'js-cookie';
import {
    BadgeCheck, Building2, Calendar, Camera, Check, Eye, EyeOff, Lock, Mail,
    MapPin, Phone, Save, Settings as SettingsIcon, Shield, ShieldAlert, Trash2,
    Upload, User, X
} from 'lucide-react';

import api from '@/lib/axios';
import { useAuthStore } from '@/store/authStore';
import { formatDate } from '@/lib/ocpi';
import {
    Badge, Button, Callout, Card, CardBody, CardHeader, Field, humanise,
    LoadingBlock, PageHeader, SplitLayout, Tabs, TextField, useToast, toastApiError
} from '@/components/ui';

// A pasted data: URI is a whole image, not a link. Dumping 40KB of base64 into
// a text input is unreadable and unedited, so those are shown as a chip instead.
const isEmbedded = (value) => typeof value === 'string' && value.startsWith('data:');

// Avatars are stored inline on the user row - there is no upload endpoint for
// them - so a picked file is downscaled before it becomes a data URI. Without
// this a 4MB phone photo would be base64'd straight into the database.
const AVATAR_PX = 256;

function fileToAvatarDataUrl(file) {
    return new Promise((resolve, reject) => {
        const reader = new FileReader();
        reader.onerror = () => reject(new Error('That file could not be read.'));
        reader.onload = () => {
            const img = new Image();
            img.onerror = () => reject(new Error('That file is not an image we can read.'));
            img.onload = () => {
                const side = Math.min(img.width, img.height);
                const canvas = document.createElement('canvas');
                canvas.width = AVATAR_PX;
                canvas.height = AVATAR_PX;
                const ctx = canvas.getContext('2d');
                // Centre-crop to a square first, so a portrait photo doesn't squash.
                ctx.drawImage(
                    img,
                    (img.width - side) / 2, (img.height - side) / 2, side, side,
                    0, 0, AVATAR_PX, AVATAR_PX
                );
                resolve(canvas.toDataURL('image/jpeg', 0.82));
            };
            img.src = reader.result;
        };
        reader.readAsDataURL(file);
    });
}

// Indexed by how many PASSWORD_RULES are satisfied, so the label and the bar
// always describe the same thing.
const STRENGTH_LABELS = ['Too short', 'Weak', 'Good', 'Strong'];

const PASSWORD_RULES = [
    { id: 'length', label: 'At least 8 characters', test: (v) => v.length >= 8 },
    { id: 'case', label: 'Mixes upper and lower case', test: (v) => /[a-z]/.test(v) && /[A-Z]/.test(v) },
    { id: 'number', label: 'Contains a number or symbol', test: (v) => /[\d\W_]/.test(v) },
];

export default function AccountSettingsPage() {
    const { login } = useAuthStore();
    const toast = useToast();
    const fileInput = useRef(null);

    const [tab, setTab] = useState('profile');
    const [loading, setLoading] = useState(true);
    const [savingProfile, setSavingProfile] = useState(false);
    const [changingPassword, setChangingPassword] = useState(false);

    const [profile, setProfile] = useState({ name: '', email: '', phoneNumber: '', avatarUrl: '', locationStr: '' });
    const [account, setAccount] = useState(null);
    const [company, setCompany] = useState(null);
    const [role, setRole] = useState('');

    const [passwords, setPasswords] = useState({ currentPassword: '', newPassword: '', confirmPassword: '' });
    const [visible, setVisible] = useState({ current: false, next: false, confirm: false });
    const [passwordError, setPasswordError] = useState('');

    const load = useCallback(async () => {
        try {
            const response = await api.get('/users/profile');
            if (response.data?.success) {
                const me = response.data.data;
                setProfile({
                    name: me.name || '',
                    email: me.email || '',
                    phoneNumber: me.phoneNumber || '',
                    avatarUrl: me.avatarUrl || '',
                    locationStr: me.locationStr || ''
                });
                setAccount({
                    status: me.status || 'ACTIVE',
                    isActivated: Boolean(me.isActivated),
                    createdAt: me.createdAt || null
                });
                setCompany(me.company || null);
                setRole(me.role || '');
            }
        } catch (error) {
            toastApiError(toast, error, 'Could not load your account.');
        } finally {
            setLoading(false);
        }
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, []);

    useEffect(() => { load(); }, [load]);

    const saveProfile = async (event) => {
        event.preventDefault();
        setSavingProfile(true);
        try {
            const response = await api.put('/users/profile', profile);
            if (response.data?.success) {
                // Keep the shell's header and avatar in step with what was saved.
                login(response.data.data, Cookies.get('token'));
                toast.success('Saved', 'Your profile is up to date.');
            }
        } catch (error) {
            toastApiError(toast, error, 'Could not save your profile.');
        } finally {
            setSavingProfile(false);
        }
    };

    const pickAvatar = async (event) => {
        const file = event.target.files?.[0];
        event.target.value = '';
        if (!file) return;

        if (!file.type.startsWith('image/')) {
            toast.warning('Not an image', 'Choose a JPEG, PNG or WebP file.');
            return;
        }

        try {
            const dataUrl = await fileToAvatarDataUrl(file);
            setProfile((p) => ({ ...p, avatarUrl: dataUrl }));
            toast.info('Photo ready', 'Save your changes to keep it.');
        } catch (error) {
            toast.error('Could not use that image', error.message);
        }
    };

    const changePassword = async (event) => {
        event.preventDefault();
        setPasswordError('');

        if (passwords.newPassword.length < 8) {
            setPasswordError('Use at least 8 characters.');
            return;
        }
        if (passwords.newPassword !== passwords.confirmPassword) {
            setPasswordError('The two new passwords do not match.');
            return;
        }

        setChangingPassword(true);
        try {
            const response = await api.put('/users/password', {
                currentPassword: passwords.currentPassword,
                newPassword: passwords.newPassword
            });
            if (response.data?.success) {
                setPasswords({ currentPassword: '', newPassword: '', confirmPassword: '' });
                toast.success('Password changed', 'Use the new one next time you sign in.');
            }
        } catch (error) {
            const message = error.response?.data?.message || 'Could not change your password.';
            setPasswordError(message);
        } finally {
            setChangingPassword(false);
        }
    };

    const initials = useMemo(() => (
        profile.name
            ? profile.name.split(' ').map((p) => p[0]).join('').toUpperCase().slice(0, 2)
            : (profile.email?.charAt(0).toUpperCase() || 'U')
    ), [profile.name, profile.email]);

    if (loading) return <LoadingBlock label="Loading your account" />;

    const passwordsMatch =
        passwords.confirmPassword.length > 0 && passwords.newPassword === passwords.confirmPassword;
    const metRules = PASSWORD_RULES.filter((rule) => rule.test(passwords.newPassword)).length;

    return (
        <>
            <PageHeader
                title="Account settings"
                description="Your details, how people reach you, and your password."
                icon={SettingsIcon}
                breadcrumbs={[{ label: 'Your profile' }, { label: 'Account settings' }]}
                meta={
                    <>
                        <Badge tone="neutral" icon={Shield}>{humanise(role)}</Badge>
                        {company?.name && <Badge tone="neutral" icon={Building2}>{company.name}</Badge>}
                    </>
                }
            />

            <SplitLayout
                aside={
                    <>
                        <Card>
                            <CardHeader title="Account" subtitle="Set by the platform, not by you." icon={BadgeCheck} />
                            <CardBody>
                                <dl className="space-y-3 text-sm">
                                    <SummaryRow icon={Shield} label="Role" value={humanise(role)} />
                                    {company?.name && (
                                        <SummaryRow icon={Building2} label="Operator" value={company.name} />
                                    )}
                                    <SummaryRow
                                        icon={Mail}
                                        label="Email verified"
                                        value={
                                            account?.isActivated
                                                ? <Badge tone="success" dot>Verified</Badge>
                                                : <Badge tone="warning" dot>Not verified</Badge>
                                        }
                                    />
                                    <SummaryRow
                                        icon={BadgeCheck}
                                        label="Status"
                                        value={
                                            account?.status === 'ACTIVE'
                                                ? <Badge tone="success" dot>Active</Badge>
                                                : <Badge tone="danger" dot>{humanise(account?.status || 'Unknown')}</Badge>
                                        }
                                    />
                                    {account?.createdAt && (
                                        <SummaryRow icon={Calendar} label="Member since" value={formatDate(account.createdAt)} />
                                    )}
                                </dl>
                            </CardBody>
                        </Card>

                        <Callout tone="neutral" icon={ShieldAlert} title="Need your email or role changed?">
                            Both are set by a platform administrator. Ask one rather than creating a second
                            account — an audit trail follows the account, not the person.
                        </Callout>
                    </>
                }
            >
                {/* Identity header: the one place the whole account is visible at a glance. */}
                <Card>
                    <CardBody className="flex flex-col items-center gap-5 text-center sm:flex-row sm:text-left">
                        <div className="relative shrink-0">
                            {profile.avatarUrl ? (
                                <img
                                    src={profile.avatarUrl}
                                    alt=""
                                    className="h-20 w-20 rounded-2xl border border-ink-200 object-cover"
                                />
                            ) : (
                                <span className="flex h-20 w-20 items-center justify-center rounded-2xl bg-ink-900 text-2xl font-bold text-white">
                                    {initials}
                                </span>
                            )}
                            <button
                                type="button"
                                onClick={() => fileInput.current?.click()}
                                className="absolute -bottom-1.5 -right-1.5 flex h-8 w-8 cursor-pointer items-center justify-center rounded-xl border border-ink-200 bg-white text-ink-600 shadow-sm transition-colors hover:border-brand-300 hover:text-brand-700"
                                aria-label="Change profile photo"
                                title="Change profile photo"
                            >
                                <Camera size={15} />
                            </button>
                        </div>

                        <div className="min-w-0 flex-1">
                            <h2 className="truncate text-xl font-bold tracking-tight text-ink-950">
                                {profile.name || 'No name set'}
                            </h2>
                            <p className="mt-0.5 truncate text-sm text-ink-500">{profile.email}</p>

                            <div className="mt-3 flex flex-wrap justify-center gap-1.5 sm:justify-start">
                                <Badge tone="neutral" icon={Shield}>{humanise(role)}</Badge>
                                {company?.name && <Badge tone="neutral" icon={Building2}>{company.name}</Badge>}
                                {profile.locationStr && <Badge tone="neutral" icon={MapPin}>{profile.locationStr}</Badge>}
                                {profile.phoneNumber && <Badge tone="neutral" icon={Phone}>{profile.phoneNumber}</Badge>}
                            </div>
                        </div>
                    </CardBody>
                </Card>

                <Card>
                    <div className="border-b border-ink-200 bg-ink-50/70 p-3">
                        <Tabs
                            value={tab}
                            onChange={setTab}
                            items={[
                                { value: 'profile', label: 'Your details', icon: User },
                                { value: 'password', label: 'Security', icon: Lock }
                            ]}
                            className="bg-white"
                        />
                    </div>

                    <CardBody>
                        {tab === 'profile' ? (
                            <form onSubmit={saveProfile} className="space-y-6">
                                <section className="space-y-4">
                                    <h3 className="section-title"><User size={14} /> Who you are</h3>
                                    <div className="grid gap-4 sm:grid-cols-2">
                                        <TextField
                                            label="Full name"
                                            required
                                            value={profile.name}
                                            onChange={(v) => setProfile({ ...profile, name: v })}
                                            placeholder="Jane Okonjo"
                                        />
                                        <TextField
                                            label="Email address"
                                            type="email"
                                            value={profile.email}
                                            locked
                                            lockReason="Your email is your sign-in — a platform administrator changes it."
                                            hint="This is what you sign in with."
                                        />
                                    </div>
                                </section>

                                <hr className="divider" />

                                <section className="space-y-4">
                                    <h3 className="section-title"><Phone size={14} /> How to reach you</h3>
                                    <div className="grid gap-4 sm:grid-cols-2">
                                        <TextField
                                            label="Phone number"
                                            type="tel"
                                            hint="Optional. Used if someone needs to reach you urgently."
                                            value={profile.phoneNumber}
                                            onChange={(v) => setProfile({ ...profile, phoneNumber: v })}
                                            placeholder="+44 7700 900000"
                                        />
                                        <TextField
                                            label="Where you're based"
                                            hint="Optional. Helps colleagues know your working hours."
                                            value={profile.locationStr}
                                            onChange={(v) => setProfile({ ...profile, locationStr: v })}
                                            placeholder="Manchester, UK"
                                        />
                                    </div>
                                </section>

                                <hr className="divider" />

                                <section className="space-y-4">
                                    <h3 className="section-title"><Camera size={14} /> Profile photo</h3>

                                    <input
                                        ref={fileInput}
                                        type="file"
                                        accept="image/*"
                                        className="hidden"
                                        onChange={pickAvatar}
                                    />

                                    <div className="flex flex-wrap items-center gap-3">
                                        <Button type="button" variant="secondary" icon={Upload} onClick={() => fileInput.current?.click()}>
                                            Choose a photo
                                        </Button>
                                        {profile.avatarUrl && (
                                            <Button
                                                type="button"
                                                variant="ghost"
                                                icon={Trash2}
                                                className="text-ink-500 hover:text-rose-600"
                                                onClick={() => setProfile({ ...profile, avatarUrl: '' })}
                                            >
                                                Remove
                                            </Button>
                                        )}
                                    </div>

                                    {isEmbedded(profile.avatarUrl) ? (
                                        <p className="text-xs text-ink-500">
                                            A photo is attached to your account. It is stored with your profile and
                                            resized to {AVATAR_PX}×{AVATAR_PX} — choose another to replace it.
                                        </p>
                                    ) : (
                                        <Field
                                            label="Or link to an image"
                                            hint="A public image URL. Leave blank to use your initials."
                                        >
                                            <input
                                                type="url"
                                                className="input"
                                                value={profile.avatarUrl}
                                                onChange={(e) => setProfile({ ...profile, avatarUrl: e.target.value })}
                                                placeholder="https://example.com/you.jpg"
                                            />
                                        </Field>
                                    )}
                                </section>

                                <div className="flex justify-end border-t border-ink-200 pt-5">
                                    <Button type="submit" variant="primary" icon={Save} loading={savingProfile}>
                                        Save changes
                                    </Button>
                                </div>
                            </form>
                        ) : (
                            <form onSubmit={changePassword} className="space-y-6">
                                <section className="space-y-4">
                                    <header>
                                        <h3 className="section-title"><Lock size={14} /> Change your password</h3>
                                        <p className="mt-1 text-sm leading-relaxed text-ink-500">
                                            Confirm the password you use today, then choose a new one. You stay
                                            signed in on this device.
                                        </p>
                                    </header>

                                    {/* Step one, on its own and full width: you cannot set a
                                        new password without proving the current one, so asking
                                        for it alongside the new pair invites filling them in
                                        the wrong order. */}
                                    <div className="rounded-xl border border-ink-200 bg-ink-50 p-4">
                                        <div className="max-w-md">
                                            <PasswordField
                                                label="Current password"
                                                placeholder="The password you use today"
                                                hint="We ask for this so nobody can change your password at an unlocked screen."
                                                value={passwords.currentPassword}
                                                onChange={(v) => setPasswords({ ...passwords, currentPassword: v })}
                                                visible={visible.current}
                                                onToggle={() => setVisible((s) => ({ ...s, current: !s.current }))}
                                                autoComplete="current-password"
                                                required
                                            />
                                        </div>
                                    </div>

                                    <div className="grid gap-4 rounded-xl border border-ink-200 p-4 sm:grid-cols-2">
                                        <PasswordField
                                            label="New password"
                                            placeholder="At least 8 characters"
                                            value={passwords.newPassword}
                                            onChange={(v) => setPasswords({ ...passwords, newPassword: v })}
                                            visible={visible.next}
                                            onToggle={() => setVisible((s) => ({ ...s, next: !s.next }))}
                                            autoComplete="new-password"
                                            required
                                        />
                                        <PasswordField
                                            label="Confirm new password"
                                            placeholder="Type it again"
                                            value={passwords.confirmPassword}
                                            onChange={(v) => setPasswords({ ...passwords, confirmPassword: v })}
                                            visible={visible.confirm}
                                            onToggle={() => setVisible((s) => ({ ...s, confirm: !s.confirm }))}
                                            autoComplete="new-password"
                                            error={
                                                passwords.confirmPassword && !passwordsMatch
                                                    ? 'These do not match.'
                                                    : undefined
                                            }
                                            hint={passwordsMatch ? 'Both entries match.' : undefined}
                                            required
                                        />

                                        {/* Strength reads off the same rules as the checklist
                                            below, so the bar and the ticks can never disagree.
                                            Inside the field group because it describes the new
                                            password specifically. */}
                                        {passwords.newPassword && (
                                            <div className="sm:col-span-2">
                                                <div className="flex items-center justify-between gap-3">
                                                    <div className="flex h-1.5 flex-1 gap-1" aria-hidden="true">
                                                        {PASSWORD_RULES.map((rule, i) => (
                                                            <span
                                                                key={rule.id}
                                                                className={[
                                                                    'h-full flex-1 rounded-full transition-colors',
                                                                    i < metRules
                                                                        ? metRules === PASSWORD_RULES.length ? 'bg-volt-500'
                                                                            : metRules === 2 ? 'bg-brand-400' : 'bg-orange-400'
                                                                        : 'bg-ink-200'
                                                                ].join(' ')}
                                                            />
                                                        ))}
                                                    </div>
                                                    <span className="shrink-0 text-xs font-semibold text-ink-600">
                                                        {STRENGTH_LABELS[metRules]}
                                                    </span>
                                                </div>
                                            </div>
                                        )}
                                    </div>

                                    {/* A live checklist beats a rejection after submit. The
                                        first rule is the only one the backend enforces; the
                                        other two are advice, and are labelled as such. */}
                                    <ul className="grid gap-2 rounded-xl border border-ink-200 bg-ink-50 p-4 sm:grid-cols-3">
                                        {PASSWORD_RULES.map((rule) => {
                                            const met = rule.test(passwords.newPassword);
                                            return (
                                                <li
                                                    key={rule.id}
                                                    className={`flex items-center gap-2 text-xs ${met ? 'text-volt-700' : 'text-ink-500'}`}
                                                >
                                                    <span
                                                        className={[
                                                            'flex h-4 w-4 shrink-0 items-center justify-center rounded-full',
                                                            met ? 'bg-volt-500 text-white' : 'bg-ink-200 text-ink-400'
                                                        ].join(' ')}
                                                    >
                                                        {met ? <Check size={10} strokeWidth={3.5} /> : <X size={10} strokeWidth={3} />}
                                                    </span>
                                                    {rule.label}
                                                </li>
                                            );
                                        })}
                                    </ul>

                                    {passwordError && <Callout tone="danger" icon={Lock}>{passwordError}</Callout>}
                                </section>

                                <div className="flex flex-wrap items-center justify-between gap-3 border-t border-ink-200 pt-5">
                                    <p className="text-xs text-ink-500">
                                        Changing your password does not sign you out of this session.
                                    </p>
                                    <Button type="submit" variant="primary" icon={Lock} loading={changingPassword}>
                                        Change password
                                    </Button>
                                </div>
                            </form>
                        )}
                    </CardBody>
                </Card>
            </SplitLayout>
        </>
    );
}

function SummaryRow({ icon: Icon, label, value }) {
    return (
        <div className="flex items-center justify-between gap-3">
            <dt className="flex items-center gap-2 text-ink-500">
                <Icon size={14} className="shrink-0 text-ink-400" />
                {label}
            </dt>
            <dd className="min-w-0 truncate text-right font-medium text-ink-900">{value}</dd>
        </div>
    );
}

function PasswordField({ label, value, onChange, visible, onToggle, hint, error, ...props }) {
    return (
        <Field label={label} hint={hint} error={error}>
            <div className="relative">
                <input
                    type={visible ? 'text' : 'password'}
                    className="input h-11 pr-10"
                    value={value}
                    onChange={(e) => onChange(e.target.value)}
                    {...props}
                />
                <button
                    type="button"
                    onClick={onToggle}
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 cursor-pointer rounded p-1 text-ink-400 transition-colors hover:text-ink-700"
                    aria-label={visible ? 'Hide password' : 'Show password'}
                >
                    {visible ? <EyeOff size={15} /> : <Eye size={15} />}
                </button>
            </div>
        </Field>
    );
}
