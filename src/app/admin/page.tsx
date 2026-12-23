/**
 * Officer page (/admin): shelter pins, complaints, dialect words, and hiding bad help or aid posts.
 * The role check here only decides what to show. The database checks it again on every call.
 */
'use client';

import { useMemo, useState } from 'react';
import useSWR from 'swr';
import Link from 'next/link';
import { ArrowLeft, Check, EyeOff, X, MapPin, ShieldCheck, Wrench, History, Languages } from 'lucide-react';
import { useAuth } from '@/src/context/AuthContext';
import { decide, loadOfficerData, type OfficerRole, type Queue, type ReviewAction } from '@/src/lib/db/officer';
import { messageOf } from '@/src/lib/db/query';
import { createClient } from '@/src/lib/supabase/client';
import { haversineKm, formatReportRelative } from '@/src/lib/format';

const ROLE_LABEL: Record<OfficerRole, string> = {
    super_admin: 'Super Admin', bencana_officer: 'Pegawai Bencana', infra_officer: 'Pegawai Infra',
};
const ACTION_LABEL: Record<string, string> = {
    approve: 'Lulus', reject: 'Tolak', verify: 'Sudah disemak', resolve: 'Selesai', hide: 'Sembunyikan', show: 'Tunjuk semula',
    accept: 'Terima', release: 'Lepaskan', complete: 'Selesaikan',
};
const TABLE_LABEL: Record<string, string> = {
    shelter_corrections: 'lokasi PPS', reports: 'aduan', dialect_corrections: 'dialek',
    help_requests: 'permohonan bantuan', aid_posts: 'sumbangan',
};

const mapsUrl = (lat: number, lng: number) => `https://www.google.com/maps?q=${lat},${lng}`;

export default function AdminPage() {
    const { user, loading } = useAuth();
    const supabase = useMemo(() => createClient(), []);
    const [busyId, setBusyId] = useState<string | null>(null);

    // The role comes with the sign-in, so a new officer must sign out and in once
    const claimed = user?.app_metadata?.role as string | undefined;
    const role = claimed && claimed in ROLE_LABEL ? claimed as OfficerRole : null;
    const { data, error, mutate } = useSWR(user && role ? ['officer', user.id, role] : null, () => loadOfficerData(supabase, role!));

    const act = async (queue: Queue, id: string, action: ReviewAction) => {
        const needsReason = action === 'reject' || action === 'hide';
        const note = needsReason ? window.prompt('Sebab (pilihan):') : null;
        if (needsReason && note === null) return; // cancelled
        setBusyId(id);
        try {
            await decide(supabase, queue, id, action, note || null);
        } catch (e) {
            window.alert(`Tindakan tidak berjaya. ${messageOf(e)}`);
        }
        await mutate();
        setBusyId(null);
    };

    if (loading) return <Shell><p className="text-[var(--text-muted)]">Memuatkan…</p></Shell>;
    if (!user) return <Shell><Notice title="Sila log masuk" body="Log masuk dengan akaun pegawai di halaman utama, kemudian kembali ke /admin." /></Shell>;
    if (!role) return <Shell><Notice title="Akses ditolak" body="Akaun ini belum dilantik sebagai pegawai. Minta Super Admin melantik anda, kemudian log keluar dan masuk semula." /></Shell>;
    if (error) return <Shell role={role}><Notice title="Data tidak dapat dimuatkan" body={messageOf(error)} /></Shell>;
    if (!data) return <Shell role={role}><p className="text-[var(--text-muted)]">Memuatkan…</p></Shell>;

    return (
        <Shell role={role}>
            {data.pins && (
                <Section icon={<MapPin className="w-4 h-4" />} title="Semakan Lokasi PPS" count={data.pins.length}>
                    {data.pins.length === 0 && <Empty />}
                    {data.pins.map(p => {
                        const current = p.shelter;
                        const offsetM = current ? Math.round(haversineKm(current.lat, current.lng, p.lat, p.lng) * 1000) : null;
                        // Other citizens who pinned this shelter within 50 m of the same spot
                        const agreeing = data.pins!.filter(o => o.shelter_id === p.shelter_id
                            && haversineKm(o.lat, o.lng, p.lat, p.lng) <= 0.05).length;
                        return (
                            <Card key={p.id}>
                                <div className="flex flex-wrap items-start justify-between gap-2">
                                    <div>
                                        <h3 className="font-bold">{current?.name ?? 'PPS tidak dikenali'}</h3>
                                        <p className="text-xs text-[var(--text-muted)]">{current?.district} · {formatReportRelative(p.created_at)}</p>
                                    </div>
                                    {agreeing > 1 && <Pill tone="success">{agreeing} cadangan sepadan</Pill>}
                                </div>
                                <div className="grid sm:grid-cols-2 gap-2 text-sm">
                                    <div className="rounded-lg bg-[var(--bg-subtle)] p-2.5">
                                        <p className="text-[10px] uppercase tracking-wider text-[var(--text-muted)] font-bold">Lokasi semasa {current && !current.is_exact && '(anggaran)'}</p>
                                        {current
                                            ? <a className="text-[var(--accent)] underline" href={mapsUrl(current.lat, current.lng)} target="_blank" rel="noopener noreferrer">{current.lat.toFixed(5)}, {current.lng.toFixed(5)}</a>
                                            : <span className="text-[var(--text-muted)]">Tiada dalam set data</span>}
                                    </div>
                                    <div className="rounded-lg bg-[var(--bg-subtle)] p-2.5">
                                        <p className="text-[10px] uppercase tracking-wider text-[var(--text-muted)] font-bold">Cadangan warga {offsetM !== null && `· ${offsetM} m dari semasa`}</p>
                                        <a className="text-[var(--accent)] underline" href={mapsUrl(p.lat, p.lng)} target="_blank" rel="noopener noreferrer">{p.lat.toFixed(5)}, {p.lng.toFixed(5)}</a>
                                    </div>
                                </div>
                                {p.notes && <p className="text-sm text-[var(--text-secondary)]">“{p.notes}”</p>}
                                <Actions busy={busyId === p.id} buttons={[
                                    { label: 'Luluskan', tone: 'success', onClick: () => act('shelter_corrections', p.id, 'approve') },
                                    { label: 'Tolak', tone: 'danger', onClick: () => act('shelter_corrections', p.id, 'reject') },
                                ]} />
                            </Card>
                        );
                    })}
                </Section>
            )}

            {data.posts && (
                <Section icon={<EyeOff className="w-4 h-4" />} title="Bantuan Jiran & Sumbangan" count={data.posts.length}>
                    {data.posts.length === 0 && <Empty />}
                    {data.posts.map(p => (
                        <Card key={p.id}>
                            <p className="text-xs text-[var(--text-muted)]">{TABLE_LABEL[p.queue]} · {p.area} · {formatReportRelative(p.created_at)}</p>
                            <p className="text-sm break-words"><b>{p.name}</b>: {p.text}</p>
                            <Actions busy={busyId === p.id} buttons={[
                                { label: 'Sembunyikan', tone: 'danger', onClick: () => act(p.queue, p.id, 'hide') },
                            ]} />
                        </Card>
                    ))}
                </Section>
            )}

            {data.reports && (
                <Section icon={<Wrench className="w-4 h-4" />} title="Semakan Aduan" count={data.reports.length}>
                    {data.reports.length === 0 && <Empty />}
                    {data.reports.map(r => {
                        const ai = r.ai_analysis;
                        return (
                            <Card key={r.id}>
                                <div className="flex flex-wrap items-start justify-between gap-2">
                                    <div className="min-w-0">
                                        <h3 className="font-bold break-words">{r.title || ai?.damage || 'Aduan'}</h3>
                                        <p className="text-xs text-[var(--text-muted)]">
                                            {formatReportRelative(r.created_at)}
                                            {r.agency && ` · ${r.agency}`}
                                            {r.severity !== null && ` · Tahap ${r.severity}/5 (anggaran AI)`}
                                        </p>
                                    </div>
                                    <Pill tone={r.status === 'verified' ? 'success' : 'muted'}>{r.status === 'verified' ? 'Disemak' : 'Belum disemak'}</Pill>
                                </div>
                                <div className="flex gap-3">
                                    {r.photo && (
                                        // eslint-disable-next-line @next/next/no-img-element
                                        <img src={r.photo} alt="Gambar aduan" className="w-24 h-24 object-cover rounded-lg shrink-0 border border-[var(--border-default)]" />
                                    )}
                                    <div className="text-sm text-[var(--text-secondary)] space-y-1 min-w-0">
                                        {r.original_text && <p className="break-words">“{r.original_text}”</p>}
                                        {(r.user_correction || ai?.meaning) && <p className="break-words">{r.user_correction ? 'Pembetulan pelapor' : 'Maksud menurut AI'}: {r.user_correction || ai?.meaning}</p>}
                                        {ai?.photo_description && <p className="break-words">AI nampak: {ai.photo_description}</p>}
                                        <a className="text-[var(--accent)] underline" href={mapsUrl(r.lat, r.lng)} target="_blank" rel="noopener noreferrer">{r.lat.toFixed(5)}, {r.lng.toFixed(5)}</a>
                                    </div>
                                </div>
                                <Actions busy={busyId === r.id} buttons={r.status === 'pending'
                                    ? [
                                        { label: 'Tandakan Disemak', tone: 'success', onClick: () => act('reports', r.id, 'verify') },
                                        { label: 'Tolak', tone: 'danger', onClick: () => act('reports', r.id, 'reject') },
                                    ]
                                    : [
                                        { label: 'Tandakan Selesai', tone: 'success', onClick: () => act('reports', r.id, 'resolve') },
                                        { label: 'Tolak', tone: 'danger', onClick: () => act('reports', r.id, 'reject') },
                                    ]} />
                            </Card>
                        );
                    })}
                </Section>
            )}

            {data.words && (
                <Section icon={<Languages className="w-4 h-4" />} title="Pembetulan Dialek" count={data.words.length}>
                    {data.words.length === 0 && <Empty />}
                    {data.words.map(d => (
                        <Card key={d.id}>
                            <p className="text-xs text-[var(--text-muted)]">{d.region} · {formatReportRelative(d.created_at)}</p>
                            <p className="text-sm break-words"><b>“{d.dialect_text}”</b> → {d.meaning}</p>
                            <Actions busy={busyId === d.id} buttons={[
                                { label: 'Luluskan', tone: 'success', onClick: () => act('dialect_corrections', d.id, 'approve') },
                                { label: 'Tolak', tone: 'danger', onClick: () => act('dialect_corrections', d.id, 'reject') },
                            ]} />
                        </Card>
                    ))}
                </Section>
            )}

            <Section icon={<History className="w-4 h-4" />} title="Log Audit" count={data.audit.length}>
                {data.audit.length === 0 && <Empty />}
                <ul className="text-sm divide-y divide-[var(--border-subtle)]">
                    {data.audit.map((a, i) => (
                        <li key={a.id} className="py-2 flex flex-wrap justify-between gap-2">
                            <span>
                                <b>{ACTION_LABEL[a.action] ?? a.action} {TABLE_LABEL[a.target_table] ?? a.target_table}</b>
                                <span className="text-[var(--text-muted)] font-mono text-xs"> #{a.target_id.slice(0, 8)}</span>
                                {a.details?.note && <span className="text-[var(--text-secondary)]"> ({a.details.note})</span>}
                            </span>
                            <span className="flex items-center gap-3 text-xs text-[var(--text-muted)]">
                                {/* A hidden post leaves every list, so its log entry is the way back. Newest entry first. */}
                                {a.action === 'hide' && data.audit.findIndex(b => b.target_id === a.target_id) === i && (
                                    <button type="button" disabled={busyId === a.target_id} onClick={() => act(a.target_table as Queue, a.target_id, 'show')} className="underline text-[var(--accent)]">
                                        Tunjuk semula
                                    </button>
                                )}
                                {formatReportRelative(a.created_at)}
                            </span>
                        </li>
                    ))}
                </ul>
            </Section>
        </Shell>
    );
}

function Shell({ role, children }: { role?: OfficerRole; children: React.ReactNode }) {
    return (
        <div className="h-full overflow-y-auto bg-[var(--bg-base)] text-[var(--text-primary)]">
            <div className="max-w-4xl mx-auto px-4 py-6 space-y-6">
                <header className="flex flex-wrap items-center justify-between gap-3">
                    <div className="flex items-center gap-3">
                        <Link href="/" aria-label="Kembali ke utama" className="p-2 rounded-xl border border-[var(--border-default)] bg-[var(--bg-card)]">
                            <ArrowLeft className="w-4 h-4" />
                        </Link>
                        <div>
                            <h1 className="text-lg font-bold flex items-center gap-2"><ShieldCheck className="w-5 h-5 text-[var(--accent)]" /> Semakan Pegawai NADI</h1>
                            <p className="text-xs text-[var(--text-muted)]">Setiap tindakan direkodkan dalam log audit.</p>
                        </div>
                    </div>
                    {role && <Pill tone="accent">{ROLE_LABEL[role]}</Pill>}
                </header>
                {children}
            </div>
        </div>
    );
}

function Section({ icon, title, count, children }: { icon: React.ReactNode; title: string; count: number; children: React.ReactNode }) {
    return (
        <section className="space-y-3">
            <h2 className="font-bold flex items-center gap-2">{icon} {title} <span className="text-xs font-mono text-[var(--text-muted)]">({count})</span></h2>
            {children}
        </section>
    );
}

function Card({ children }: { children: React.ReactNode }) {
    return <div className="rounded-2xl border border-[var(--border-default)] bg-[var(--bg-card)] p-4 space-y-3 shadow-[var(--shadow-sm)]">{children}</div>;
}

const TONES = {
    success: 'bg-[var(--success-muted)] text-[var(--success)] border-[var(--success)]',
    danger: 'bg-[var(--danger-muted)] text-[var(--danger)] border-[var(--danger)]',
    accent: 'bg-[var(--accent-muted)] text-[var(--accent)] border-[var(--accent)]',
    muted: 'bg-[var(--bg-muted)] text-[var(--text-secondary)] border-[var(--border-default)]',
};

function Pill({ tone, children }: { tone: keyof typeof TONES; children: React.ReactNode }) {
    return <span className={`text-[10px] font-bold uppercase tracking-wider px-2.5 py-1 rounded-full border ${TONES[tone]}`}>{children}</span>;
}

function Actions({ busy, buttons }: { busy: boolean; buttons: { label: string; tone: 'success' | 'danger'; onClick: () => void }[] }) {
    return (
        <div className="flex flex-wrap gap-2">
            {buttons.map(b => (
                <button key={b.label} type="button" disabled={busy} onClick={b.onClick}
                    className={`inline-flex items-center gap-1.5 text-sm font-semibold px-3.5 py-2 rounded-xl border disabled:opacity-50 ${TONES[b.tone]}`}>
                    {b.tone === 'success' ? <Check className="w-4 h-4" /> : <X className="w-4 h-4" />} {b.label}
                </button>
            ))}
        </div>
    );
}

function Empty() {
    return <p className="text-sm text-[var(--text-muted)]">Tiada item untuk disemak.</p>;
}

function Notice({ title, body }: { title: string; body: string }) {
    return (
        <Card>
            <h2 className="font-bold">{title}</h2>
            <p className="text-sm text-[var(--text-secondary)]">{body}</p>
        </Card>
    );
}
