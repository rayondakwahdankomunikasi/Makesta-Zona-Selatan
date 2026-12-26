import { useMemo, useState } from 'react';
import * as XLSX from 'xlsx';
import {
  CheckCircle2,
  Copy,
  CreditCard,
  Download,
  LogIn,
  QrCode,
  Search,
  Trash2,
  UserPlus,
  Users,
} from 'lucide-react';
import { toast } from 'sonner';
import { BrandMark } from '../components/BrandMark';
import { useMakesta } from '../context/MakestaContext';
import { TOTAL_SESSIONS } from '../types/makesta';

interface DashboardPageProps {
  onNavigate: (path: string) => void;
  onOpenLogin: () => void;
}

export function DashboardPage({ onNavigate, onOpenLogin }: DashboardPageProps) {
  const {
    authReady,
    user,
    usernameLabel,
    isAdmin,
    isOperator,
    roleLoading,
    dataLoading,
    eventConfig,
    sessions,
    participants,
    participantAttendance,
    configExists,
    initializeEventDefaults,
    setActiveSession,
    recordAttendance,
    deleteAttendance,
    deleteParticipant,
  } = useMakesta();

  const [searchQuery, setSearchQuery] = useState('');
  const [genderFilter, setGenderFilter] = useState<'semua' | 'L' | 'P'>('semua');
  const [confirmDelete, setConfirmDelete] = useState<
    | { type: 'participant'; code: string; label: string }
    | { type: 'attendance'; id: string; label: string }
    | null
  >(null);
  const [busyAction, setBusyAction] = useState(false);

  const ipnuCount = useMemo(
    () => participants.filter((p) => p.gender === 'L').length,
    [participants]
  );
  const ippnuCount = useMemo(
    () => participants.filter((p) => p.gender === 'P').length,
    [participants]
  );

  const activeSession = useMemo(
    () => sessions.find((s) => s.id === eventConfig.activeSessionId) || sessions[0],
    [sessions, eventConfig.activeSessionId]
  );

  const attMap = useMemo(() => {
    const map = new Map<string, string>();
    for (const a of participantAttendance) {
      map.set(`${a.participantCode}:${a.sessionId}`, a.id);
    }
    return map;
  }, [participantAttendance]);

  // Public-safe total participant count & per-session attendance counts
  const displayTotalParticipants = isOperator
    ? participants.length
    : eventConfig.totalParticipants ?? 0;

  const sessionStats = useMemo(() => {
    return sessions.map((s) => {
      if (isOperator) {
        const recs = participantAttendance.filter((a) => a.sessionId === s.id);
        let ipnu = 0;
        let ippnu = 0;
        for (const r of recs) {
          const p = participants.find((item) => item.code === r.participantCode);
          if (p?.gender === 'P') ippnu += 1;
          else if (p?.gender === 'L') ipnu += 1;
        }
        const pct = participants.length > 0 ? Math.round((recs.length / participants.length) * 100) : 0;
        return { ...s, count: recs.length, ipnu, ippnu, pct };
      }
      const count = s.presentCount ?? 0;
      const ipnu = s.ipnuCount ?? 0;
      const ippnu = s.ippnuCount ?? 0;
      const pct = displayTotalParticipants > 0 ? Math.round((count / displayTotalParticipants) * 100) : 0;
      return { ...s, count, ipnu, ippnu, pct };
    });
  }, [sessions, isOperator, participantAttendance, participants, displayTotalParticipants]);

  const activeSessionStat = useMemo(
    () => sessionStats.find((s) => s.id === eventConfig.activeSessionId) || sessionStats[0],
    [sessionStats, eventConfig.activeSessionId]
  );

  const filteredRows = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return participants.filter((p) => {
      if (genderFilter !== 'semua' && p.gender !== genderFilter) return false;
      if (!q) return true;
      return (
        p.name.toLowerCase().includes(q) ||
        p.code.toLowerCase().includes(q) ||
        p.origin.toLowerCase().includes(q)
      );
    });
  }, [participants, genderFilter, searchQuery]);

  function handleExportExcel() {
    if (participants.length === 0) return;
    const rows = participants.map((p) => {
      const row: Record<string, string | number> = {
        Kode: p.code,
        Nama: p.name,
        'L/P': p.gender,
        Organisasi: p.gender === 'L' ? 'IPNU' : 'IPPNU',
        Asal: p.origin,
      };
      let total = 0;
      for (let s = 1; s <= TOTAL_SESSIONS; s++) {
        const present = attMap.has(`${p.code}:${s}`);
        row[`Sesi ${s}`] = present ? 'Hadir' : '-';
        if (present) total += 1;
      }
      row['Total Hadir'] = total;
      row['Persentase'] = `${Math.round((total / TOTAL_SESSIONS) * 100)}%`;
      return row;
    });

    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(rows), 'Peserta');
    XLSX.writeFile(wb, 'rekap-makesta-zona-selatan-majalengka.xlsx');
    toast.success('Rekap kehadiran peserta berhasil diunduh (.xlsx).');
  }

  async function handleConfirmDelete() {
    if (!confirmDelete) return;
    setBusyAction(true);
    try {
      if (confirmDelete.type === 'participant') {
        await deleteParticipant(confirmDelete.code);
        toast.success(`Data ${confirmDelete.label} dihapus.`);
      } else {
        await deleteAttendance(confirmDelete.id);
        toast.success(`Absensi ${confirmDelete.label} dibatalkan.`);
      }
      setConfirmDelete(null);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Gagal menghapus data.');
    } finally {
      setBusyAction(false);
    }
  }

  async function handleToggleAttendanceCell(
    code: string,
    name: string,
    sessionId: number,
    existingId?: string
  ) {
    if (!isOperator) return;
    if (existingId) {
      setConfirmDelete({
        type: 'attendance',
        id: existingId,
        label: `${name} (Sesi ${sessionId})`,
      });
      return;
    }
    try {
      const res = await recordAttendance(code, sessionId, 'manual');
      if (res.status === 'success') {
        toast.success(res.message);
      } else {
        toast.error(res.message);
      }
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Gagal mencatat kehadiran.');
    }
  }

  async function handleCopyUid() {
    if (!user) return;
    try {
      await navigator.clipboard.writeText(user.uid);
      toast.success('UID berhasil disalin.');
    } catch {
      toast.error('Tidak dapat menyalin UID.');
    }
  }

  const totalCheckInSum = useMemo(
    () => sessionStats.reduce((acc, s) => acc + s.count, 0),
    [sessionStats]
  );

  return (
    <div className="space-y-8">
      {/* Pink-Blue Hero Banner (matching ID card collaboration palette) */}
      <section className="relative overflow-hidden rounded-xl hero-pink-blue px-6 py-8 md:px-10 md:py-10 text-white">
        <svg
          className="pointer-events-none absolute right-0 top-0 h-full w-1/2 opacity-[0.12]"
          aria-hidden="true"
        >
          <defs>
            <pattern id="hero-lattice" width="48" height="48" patternUnits="userSpaceOnUse">
              <path d="M24 0 L48 24 L24 48 L0 24 Z" fill="none" stroke="white" strokeWidth="1.2" />
              <circle cx="24" cy="24" r="3" fill="#ffffff" />
            </pattern>
          </defs>
          <rect width="100%" height="100%" fill="url(#hero-lattice)" />
        </svg>

        <div className="relative z-10 flex flex-col gap-6 lg:flex-row lg:items-end lg:justify-between">
          <div className="max-w-2xl">
            <div className="flex items-center gap-4">
              <BrandMark className="h-24 w-24 sm:h-28 sm:w-28 md:h-32 md:w-32" inverted />
              <div>
                <p className="text-xs font-medium tracking-wider text-white/90">
                  {eventConfig.organizer}
                </p>
                <h1 className="mt-1 font-display text-2xl font-extrabold tracking-tight text-white sm:text-3xl md:text-4xl [text-wrap:balance]">
                  {eventConfig.eventTitle}
                </h1>
              </div>
            </div>
            <p className="mt-3 text-sm leading-relaxed text-white/90 md:text-base">
              Masa Kesetiaan Anggota Zona Selatan Kabupaten Majalengka (Malausma, Bantarujeg,
              Lemahsugih, Talaga, Cikijing, Cingambul) dengan Tema &ldquo;Melangkah dari Selatan:
              meneguhkan identitas pelajar NU melalui penguatan nalar kritis dan kesadaran
              emansipatoris&rdquo;
            </p>
            <p className="mt-3 text-xs text-white/85">
              {(eventConfig.eventDates || '2 Hari Pelaksanaan')
                .replace(/^sabtu\s*[–-]\s*ahad\s*·?\s*/i, '')
                .trim() || '2 Hari Pelaksanaan'}
              <span className="mx-2" aria-hidden="true">·</span>
              {eventConfig.location || 'Zona Selatan Majalengka'}
              <span className="mx-2" aria-hidden="true">·</span>
              Sesi Aktif: Sesi {eventConfig.activeSessionId} ({activeSession?.name})
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2.5 shrink-0">
            <button
              type="button"
              onClick={() => onNavigate('/scan')}
              className="inline-flex items-center gap-2 rounded-lg bg-white px-5 py-2.5 text-sm font-bold text-[#6c3da8] hover:bg-white/95 transition-all whitespace-nowrap shrink-0 cursor-pointer shadow-sm"
            >
              <QrCode className="h-4 w-4" />
              Scan QR Kartu Peserta
            </button>
            <button
              type="button"
              onClick={() => onNavigate('/kartu')}
              className="inline-flex items-center gap-2 rounded-lg border border-white/60 bg-white/15 px-4 py-2.5 text-sm font-semibold text-white hover:bg-white/25 transition-all whitespace-nowrap shrink-0 cursor-pointer backdrop-blur-xs"
            >
              <CreditCard className="h-4 w-4" />
              Cari Kartu
            </button>
          </div>
        </div>
      </section>

      {/* Pending Access Banner (signed in, not yet approved operator/admin) */}
      {authReady && !roleLoading && user && !isOperator && (
        <section className="rounded-xl border border-line bg-surface p-5 flex flex-wrap items-center justify-between gap-4">
          <div className="space-y-1">
            <p className="text-sm font-bold text-ink">Akun {usernameLabel} Menunggu Aktivasi</p>
            <p className="text-xs text-ink-muted">
              Berikan UID berikut kepada Admin agar dapat memindai QR dan mengelola data:
              <code className="ml-2 rounded border border-line bg-canvas px-2 py-0.5 font-mono text-[11px] text-ink">
                {user.uid}
              </code>
            </p>
          </div>
          <button
            type="button"
            onClick={handleCopyUid}
            className="inline-flex items-center gap-1.5 rounded-lg border border-line bg-canvas px-3 py-2 text-xs font-medium text-ink hover:bg-surface-muted cursor-pointer whitespace-nowrap shrink-0"
          >
            <Copy className="h-3.5 w-3.5" />
            Salin UID
          </button>
        </section>
      )}

      {/* Admin First-Time Setup Prompt */}
      {authReady && !roleLoading && isAdmin && !configExists && !dataLoading && (
        <section className="rounded-xl border border-line bg-surface p-5 flex flex-wrap items-center justify-between gap-4">
          <div>
            <h2 className="text-sm font-bold text-ink">Inisialisasi Pengaturan Acara</h2>
            <p className="mt-1 text-xs text-ink-muted">
              Simpan judul <strong>Makesta ZONA Selatan Majalengka</strong> dan {TOTAL_SESSIONS}{' '}
              sesi default ke database.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              disabled={busyAction}
              onClick={async () => {
                setBusyAction(true);
                try {
                  await initializeEventDefaults();
                  toast.success(`Pengaturan acara & ${TOTAL_SESSIONS} sesi default diaktifkan.`);
                } catch (err) {
                  toast.error(err instanceof Error ? err.message : 'Gagal inisialisasi.');
                } finally {
                  setBusyAction(false);
                }
              }}
              className="rounded-lg border border-line bg-canvas px-4 py-2 text-xs font-semibold text-ink hover:bg-surface-muted transition-colors whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-50"
            >
              Aktifkan 9 Sesi Default
            </button>
          </div>
        </section>
      )}

      {/* Public & Admin KPI Summary Strip */}
      <section className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <div className="rounded-xl border border-line bg-surface p-5">
          <p className="text-xs font-medium text-ink-muted">Total Peserta</p>
          <p className="mt-2 font-display text-3xl font-bold text-ink tabular-nums">
            {displayTotalParticipants}
          </p>
          <p className="mt-1 text-xs text-ink-muted tabular-nums">
            {isOperator
              ? `IPNU ${ipnuCount} · IPPNU ${ippnuCount}`
              : `${TOTAL_SESSIONS} sesi materi`}
          </p>
        </div>

        <div className="rounded-xl border border-line bg-surface p-5">
          <p className="text-xs font-medium text-ink-muted">Sesi Aktif</p>
          <p className="mt-2 font-display text-3xl font-bold text-ink tabular-nums">
            {eventConfig.activeSessionId}
            <span className="ml-1 text-base font-semibold text-ink-muted">/ {TOTAL_SESSIONS}</span>
          </p>
          <p className="mt-1 text-xs text-ink-muted truncate">{activeSession?.name || '—'}</p>
        </div>

        <div className="rounded-xl border border-line bg-surface p-5">
          <p className="text-xs font-medium text-ink-muted">
            Hadir Sesi {eventConfig.activeSessionId}
          </p>
          <p className="mt-2 font-display text-3xl font-bold text-brand tabular-nums">
            {activeSessionStat?.count ?? 0}
            <span className="ml-1.5 text-base font-semibold text-ink-muted">
              / {displayTotalParticipants}
            </span>
          </p>
          <p className="mt-1 text-xs text-ink-muted tabular-nums">
            IPNU {activeSessionStat?.ipnu ?? 0} · IPPNU {activeSessionStat?.ippnu ?? 0}
          </p>
        </div>

        <div className="rounded-xl border border-line bg-surface p-5">
          <p className="text-xs font-medium text-ink-muted">Persentase Kehadiran Sesi Aktif</p>
          <p className="mt-2 font-display text-3xl font-bold text-ink tabular-nums">
            {activeSessionStat?.pct ?? 0}%
          </p>
          <div className="mt-2.5 h-2 w-full overflow-hidden rounded-full bg-surface-muted">
            <div
              className="h-full rounded-full bg-gradient-to-r from-[#de6eb8] via-[#a577da] to-[#4c82e8] transition-all duration-300"
              style={{ width: `${activeSessionStat?.pct ?? 0}%` }}
            />
          </div>
        </div>
      </section>

      {/* Rekapitulasi Absensi dari Setiap Materi (Sesi 1-9) — Visible to EVERYONE */}
      <section className="rounded-xl border border-line bg-surface p-6">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-base font-bold text-ink">
              Rekapitulasi Absensi per Materi (Sesi 1–{TOTAL_SESSIONS})
            </h2>
            <p className="text-xs text-ink-muted">
              {isOperator
                ? 'Ringkasan kehadiran real-time. Klik baris sesi untuk menjadikannya sesi aktif scan QR.'
                : 'Ringkasan jumlah kehadiran peserta pada setiap materi Makesta secara real-time.'}
            </p>
          </div>
          <span className="font-mono text-xs text-ink-muted tabular-nums">
            {totalCheckInSum} total kehadiran
          </span>
        </div>

        <div className="mt-5 grid grid-cols-1 gap-3 md:grid-cols-2 lg:grid-cols-3">
          {sessionStats.map((s) => {
            const isCurrent = s.id === eventConfig.activeSessionId;
            const WrapperTag = isOperator ? 'button' : 'div';
            return (
              <WrapperTag
                key={s.id}
                {...(isOperator
                  ? {
                      type: 'button' as const,
                      onClick: () => {
                        void setActiveSession(s.id).then(() =>
                          toast.success(`Sesi aktif diubah ke Sesi ${s.id}: ${s.name}`)
                        );
                      },
                    }
                  : {})}
                className={`rounded-lg border p-4 text-left transition-colors ${
                  isCurrent
                    ? 'border-brand bg-brand-soft/60'
                    : 'border-line bg-canvas/70'
                } ${isOperator ? 'cursor-pointer hover:border-brand/60' : ''}`}
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <p className="font-mono text-[11px] font-semibold text-brand tabular-nums">
                      Sesi {String(s.id).padStart(2, '0')}
                      {isCurrent ? ' · Aktif' : ''}
                    </p>
                    <h3 className="mt-0.5 text-sm font-bold text-ink leading-snug line-clamp-2">
                      {s.name}
                    </h3>
                    <p className="mt-0.5 text-[11px] text-ink-muted">{s.schedule}</p>
                  </div>
                  <span className="font-display text-lg font-bold text-brand-deep tabular-nums shrink-0">
                    {s.pct}%
                  </span>
                </div>

                <div className="mt-3 h-1.5 w-full overflow-hidden rounded-full bg-surface-muted">
                  <div
                    className={`h-full rounded-full transition-all duration-300 ${
                      isCurrent
                        ? 'bg-gradient-to-r from-[#de6eb8] via-[#a577da] to-[#4c82e8]'
                        : 'bg-leaf'
                    }`}
                    style={{ width: `${s.pct}%` }}
                  />
                </div>

                <div className="mt-2.5 flex items-center justify-between text-[11px] text-ink-muted tabular-nums">
                  <span>
                    Hadir <strong className="text-ink">{s.count}</strong> /{' '}
                    {displayTotalParticipants}
                  </span>
                  <span>
                    IPNU {s.ipnu} · IPPNU {s.ippnu}
                  </span>
                </div>
              </WrapperTag>
            );
          })}
        </div>
      </section>

      {/* Public Admin Login Button */}
      {!isAdmin && !user && (
        <section className="flex justify-center">
          <button
            type="button"
            onClick={onOpenLogin}
            className="inline-flex items-center gap-2 rounded-lg bg-gradient-to-r from-[#c85ca8] to-[#4c82e8] px-6 py-2.5 text-sm font-semibold text-white shadow-sm transition-opacity hover:opacity-95 whitespace-nowrap cursor-pointer"
          >
            <LogIn className="h-4 w-4" />
            Masuk Admin
          </button>
        </section>
      )}

      {/* Full Admin / Operator Features: Matrix Table & Shortcuts */}
      {authReady && !roleLoading && isOperator && (
        <>
          {isAdmin && (
            <section className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-line bg-surface px-5 py-4">
              <p className="text-xs font-semibold text-ink">Pintasan Pengelolaan Admin</p>
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => onNavigate('/input')}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-brand px-3.5 py-2 text-xs font-semibold text-white hover:bg-brand-deep whitespace-nowrap cursor-pointer"
                >
                  <UserPlus className="h-3.5 w-3.5" />
                  Input / Impor Excel
                </button>
                <button
                  type="button"
                  onClick={() => onNavigate('/cetak-kartu')}
                  className="rounded-lg border border-line bg-canvas px-3.5 py-2 text-xs font-medium text-ink hover:bg-surface-muted whitespace-nowrap cursor-pointer"
                >
                  Cetak Kartu B1
                </button>
                <button
                  type="button"
                  onClick={() => onNavigate('/cetak-qr')}
                  className="rounded-lg border border-line bg-canvas px-3.5 py-2 text-xs font-medium text-ink hover:bg-surface-muted whitespace-nowrap cursor-pointer"
                >
                  Cetak QR Code
                </button>
              </div>
            </section>
          )}

          {/* Attendance Matrix Table */}
          <section className="rounded-xl border border-line bg-surface p-6">
            <div className="flex flex-col gap-4 md:flex-row md:items-center md:justify-between">
              <div>
                <h2 className="text-base font-bold text-ink">
                  Matriks Kehadiran Peserta{' '}
                  <span className="font-mono text-sm font-medium text-ink-muted tabular-nums">
                    ({filteredRows.length})
                  </span>
                </h2>
                <p className="text-xs text-ink-muted">
                  Klik kotak angka sesi (1–{TOTAL_SESSIONS}) untuk mencatat hadir manual atau
                  membatalkan kehadiran.
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <div className="relative">
                  <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-ink-muted" />
                  <input
                    type="search"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    placeholder="Cari nama/kode/asal..."
                    className="w-48 rounded-lg border border-line bg-canvas py-1.5 pl-8 pr-3 text-xs text-ink focus:border-brand focus:outline-none"
                  />
                </div>

                <select
                  value={genderFilter}
                  onChange={(e) => setGenderFilter(e.target.value as 'semua' | 'L' | 'P')}
                  className="rounded-lg border border-line bg-canvas px-2.5 py-1.5 text-xs text-ink focus:border-brand focus:outline-none"
                  aria-label="Filter jenis kelamin"
                >
                  <option value="semua">Semua (L/P)</option>
                  <option value="L">Laki-laki (IPNU)</option>
                  <option value="P">Perempuan (IPPNU)</option>
                </select>

                <button
                  type="button"
                  onClick={handleExportExcel}
                  disabled={participants.length === 0}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-line bg-surface px-3 py-1.5 text-xs font-semibold text-ink hover:bg-surface-muted transition-colors disabled:opacity-50 whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <Download className="h-3.5 w-3.5 text-brand" />
                  Ekspor Rekap
                </button>
              </div>
            </div>

            {dataLoading ? (
              <div className="mt-5 space-y-2.5">
                {[1, 2, 3, 4, 5].map((i) => (
                  <div key={i} className="h-11 rounded-lg bg-surface-muted animate-pulse" />
                ))}
              </div>
            ) : filteredRows.length === 0 ? (
              <div className="mt-8 flex flex-col items-center justify-center rounded-xl border border-dashed border-line bg-canvas/50 px-6 py-12 text-center">
                <Users className="h-9 w-9 text-ink-muted/60" />
                <h3 className="mt-3 text-sm font-bold text-ink">
                  {participants.length === 0
                    ? 'Belum ada data peserta'
                    : 'Tidak ada peserta yang cocok dengan filter'}
                </h3>
                <p className="mt-1 max-w-sm text-xs text-ink-muted">
                  {participants.length === 0
                    ? 'Tambahkan peserta secara manual atau tempel dari Excel untuk mulai.'
                    : 'Coba ubah kata kunci pencarian atau filter L/P.'}
                </p>
                {participants.length === 0 && isAdmin && (
                  <div className="mt-4 flex flex-wrap items-center justify-center gap-2">
                    <button
                      type="button"
                      onClick={() => onNavigate('/input')}
                      className="inline-flex items-center gap-1.5 rounded-lg bg-brand px-4 py-2 text-xs font-semibold text-white hover:bg-brand-deep cursor-pointer"
                    >
                      <UserPlus className="h-3.5 w-3.5" />
                      Tambah Peserta
                    </button>
                  </div>
                )}
              </div>
            ) : (
              <div className="mt-5 overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead>
                    <tr className="border-b border-line text-ink-muted">
                      <th className="py-2.5 pr-3 font-semibold whitespace-nowrap">Kode</th>
                      <th className="py-2.5 pr-3 font-semibold">Nama & Asal</th>
                      <th className="py-2.5 pr-3 font-semibold whitespace-nowrap">L/P</th>
                      <th className="py-2.5 pr-3 font-semibold whitespace-nowrap">
                        Sesi (1–{TOTAL_SESSIONS})
                      </th>
                      <th className="py-2.5 pr-3 text-right font-semibold whitespace-nowrap">
                        Total
                      </th>
                      {isAdmin && (
                        <th className="py-2.5 text-right font-semibold whitespace-nowrap">Aksi</th>
                      )}
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-line/60">
                    {filteredRows.map((p) => {
                      let presentCount = 0;
                      const slotItems = Array.from({ length: TOTAL_SESSIONS }, (_, idx) => {
                        const sessionId = idx + 1;
                        const recId = attMap.get(`${p.code}:${sessionId}`);
                        if (recId) presentCount += 1;
                        return { sessionId, recId };
                      });

                      return (
                        <tr key={p.code} className="hover:bg-canvas/80 transition-colors">
                          <td className="py-2.5 pr-3 font-mono font-semibold text-brand whitespace-nowrap tabular-nums">
                            {p.code}
                          </td>
                          <td className="py-2.5 pr-3">
                            <p className="font-semibold text-ink">{p.name}</p>
                            <p className="text-[11px] text-ink-muted">{p.origin || '—'}</p>
                          </td>
                          <td className="py-2.5 pr-3 whitespace-nowrap text-ink">
                            {p.gender === 'L' ? 'L (IPNU)' : 'P (IPPNU)'}
                          </td>
                          <td className="py-2.5 pr-3">
                            <div className="flex items-center gap-1">
                              {slotItems.map(({ sessionId, recId }) => (
                                <button
                                  key={sessionId}
                                  type="button"
                                  title={
                                    recId
                                      ? `Hadir (Sesi ${sessionId}) — klik untuk batal`
                                      : `Belum hadir — klik untuk catat hadir`
                                  }
                                  onClick={() =>
                                    void handleToggleAttendanceCell(
                                      p.code,
                                      p.name,
                                      sessionId,
                                      recId
                                    )
                                  }
                                  className={`h-6 w-6 rounded-[4px] font-mono text-[10px] font-semibold tabular-nums transition-colors cursor-pointer ${
                                    recId
                                      ? 'bg-leaf text-white hover:bg-danger'
                                      : 'bg-surface-muted text-ink-muted hover:bg-brand-soft hover:text-brand'
                                  }`}
                                >
                                  {sessionId}
                                </button>
                              ))}
                            </div>
                          </td>
                          <td className="py-2.5 pr-3 text-right font-mono font-semibold text-ink tabular-nums whitespace-nowrap">
                            {presentCount}/{TOTAL_SESSIONS}
                          </td>
                          {isAdmin && (
                            <td className="py-2.5 text-right whitespace-nowrap">
                              <button
                                type="button"
                                title={`Hapus ${p.name}`}
                                onClick={() =>
                                  setConfirmDelete({
                                    type: 'participant',
                                    code: p.code,
                                    label: p.name,
                                  })
                                }
                                className="rounded-md p-1.5 text-ink-muted hover:bg-red-50 hover:text-danger transition-colors cursor-pointer"
                              >
                                <Trash2 className="h-3.5 w-3.5" />
                              </button>
                            </td>
                          )}
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </section>

          <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-ink-muted">
            <span className="inline-flex items-center gap-1.5">
              <CheckCircle2 className="h-3.5 w-3.5 text-leaf" />
              Data dan rekap per materi disinkronkan real-time melalui Firebase Firestore.
            </span>
            <span className="tabular-nums">
              {participants.length} peserta · {participantAttendance.length} catatan hadir
            </span>
          </div>
        </>
      )}

      {/* Confirm Delete Modal */}
      {confirmDelete && (
        <div
          role="dialog"
          aria-modal="true"
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/45 p-4"
        >
          <div className="w-full max-w-sm rounded-xl border border-line bg-surface p-5 space-y-4">
            <h3 className="text-base font-bold text-ink">Konfirmasi Hapus</h3>
            <p className="text-sm text-ink-muted leading-relaxed">
              Hapus {confirmDelete.type === 'participant' ? 'peserta' : 'absensi'}{' '}
              <strong className="text-ink">{confirmDelete.label}</strong>? Tindakan ini tidak bisa
              dibatalkan.
            </p>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setConfirmDelete(null)}
                className="rounded-lg border border-line px-4 py-2 text-xs font-medium text-ink hover:bg-surface-muted cursor-pointer"
              >
                Batal
              </button>
              <button
                type="button"
                disabled={busyAction}
                onClick={() => void handleConfirmDelete()}
                className="rounded-lg bg-danger px-4 py-2 text-xs font-semibold text-white hover:opacity-90 disabled:opacity-50 cursor-pointer"
              >
                Hapus
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
