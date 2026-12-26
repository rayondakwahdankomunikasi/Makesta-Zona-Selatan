import { useEffect, useMemo, useState } from 'react';
import {
  CheckCircle2,
  FileSpreadsheet,
  KeyRound,
  Pencil,
  RotateCcw,
  Search,
  ShieldCheck,
  Trash2,
  UserPlus,
  X,
} from 'lucide-react';
import { toast } from 'sonner';
import {
  formatAuthError,
  formatUserError,
  useMakesta,
  type NewParticipantInput,
} from '../context/MakestaContext';
import { TOTAL_SESSIONS, type Gender, type Participant, type Session } from '../types/makesta';

type InputTab = 'satuan' | 'excel' | 'sesi' | 'akses';

interface ParsedRow {
  lineNumber: number;
  name: string;
  gender: Gender;
  origin: string;
  valid: boolean;
  reason?: string;
}

function parseExcelPaste(raw: string): ParsedRow[] {
  const lines = raw
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter((l) => l.length > 0);

  return lines.map((line, index) => {
    const delimiter = line.includes('\t') ? '\t' : line.includes(';') ? ';' : ',';
    const cols = line.split(delimiter).map((c) => c.trim());

    const name = cols[0] || '';
    const rawGender = (cols[1] || 'L').toUpperCase();
    const gender: Gender =
      rawGender.startsWith('P') || rawGender === 'W' || rawGender.includes('IPPNU') ? 'P' : 'L';
    const origin = cols[2] || '';

    if (name.length < 2) {
      return {
        lineNumber: index + 1,
        name,
        gender,
        origin,
        valid: false,
        reason: 'Nama terlalu pendek',
      };
    }

    return {
      lineNumber: index + 1,
      name,
      gender,
      origin,
      valid: true,
    };
  });
}

export function InputDataPage() {
  const {
    user,
    usernameLabel,
    isAdmin,
    eventConfig,
    sessions,
    participants,
    committeeMembers,
    adminUsers,
    addParticipant,
    bulkImportParticipants,
    deleteParticipant,
    updateEventConfig,
    updateSession,
    resetDefaultSessions,
    setActiveSession,
    createAdminAccount,
    removeAdminAccount,
    changeMyPassword,
    saveCommitteeMember,
    removeCommitteeMember,
  } = useMakesta();

  const [tab, setTab] = useState<InputTab>('satuan');

  // Single participant entry
  const [name, setName] = useState('');
  const [gender, setGender] = useState<Gender>('L');
  const [origin, setOrigin] = useState('');
  const [customCode, setCustomCode] = useState('');
  const [savingSingle, setSavingSingle] = useState(false);
  const [lastAdded, setLastAdded] = useState<Participant | null>(null);
  const [participantSearch, setParticipantSearch] = useState('');

  // Excel bulk paste
  const [excelRaw, setExcelRaw] = useState('');
  const [importing, setImporting] = useState(false);

  // Event config form
  const [cfgTitle, setCfgTitle] = useState(eventConfig.eventTitle);
  const [cfgOrganizer, setCfgOrganizer] = useState(eventConfig.organizer);
  const [cfgDates, setCfgDates] = useState(eventConfig.eventDates || '');
  const [cfgLocation, setCfgLocation] = useState(eventConfig.location || '');
  const [savingConfig, setSavingConfig] = useState(false);

  useEffect(() => {
    setCfgTitle(eventConfig.eventTitle);
    setCfgOrganizer(eventConfig.organizer);
    setCfgDates(eventConfig.eventDates || '');
    setCfgLocation(eventConfig.location || '');
  }, [eventConfig.eventTitle, eventConfig.organizer, eventConfig.eventDates, eventConfig.location]);

  // Edit session modal
  const [editingSession, setEditingSession] = useState<Session | null>(null);
  const [editSessionName, setEditSessionName] = useState('');
  const [editSessionSchedule, setEditSessionSchedule] = useState('');

  // Change password state
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [changingPass, setChangingPass] = useState(false);

  // New admin account registration (Admin-only)
  const [newAdminUsername, setNewAdminUsername] = useState('');
  const [newAdminDisplayName, setNewAdminDisplayName] = useState('');
  const [newAdminPassword, setNewAdminPassword] = useState('');
  const [creatingAdmin, setCreatingAdmin] = useState(false);

  // Operator UID management
  const [commUid, setCommUid] = useState('');
  const [commName, setCommName] = useState('');
  const [savingComm, setSavingComm] = useState(false);

  const previewRows = useMemo(() => parseExcelPaste(excelRaw), [excelRaw]);
  const validPreviewCount = useMemo(() => previewRows.filter((r) => r.valid).length, [previewRows]);
  const filteredParticipants = useMemo(() => {
    const q = participantSearch.trim().toLowerCase();
    if (!q) return participants;
    return participants.filter(
      (p) =>
        p.name.toLowerCase().includes(q) ||
        p.code.toLowerCase().includes(q) ||
        p.origin.toLowerCase().includes(q)
    );
  }, [participants, participantSearch]);

  if (!user || !isAdmin) {
    return (
      <div className="mx-auto max-w-md rounded-xl border border-line bg-surface p-6 text-center">
        <h1 className="text-lg font-bold text-ink">Akses Khusus Admin</h1>
        <p className="mt-2 text-sm text-ink-muted">
          Halaman input peserta, impor Excel, dan pengaturan {TOTAL_SESSIONS} sesi hanya dapat
          diakses oleh Admin acara.
        </p>
      </div>
    );
  }

  async function handleAddSingle(e: React.FormEvent) {
    e.preventDefault();
    setSavingSingle(true);
    try {
      const created = await addParticipant({
        code: customCode.trim() || undefined,
        name,
        gender,
        origin,
      });
      setLastAdded(created);
      toast.success(`${created.name} berhasil ditambahkan (${created.code}).`);
      setName('');
      setOrigin('');
      setCustomCode('');
    } catch (err) {
      toast.error(formatUserError(err, 'Gagal menambahkan peserta.'));
    } finally {
      setSavingSingle(false);
    }
  }

  async function handleBulkImport() {
    const rows: NewParticipantInput[] = previewRows
      .filter((r) => r.valid)
      .map((r) => ({
        name: r.name,
        gender: r.gender,
        origin: r.origin,
      }));
    if (rows.length === 0) return;

    setImporting(true);
    try {
      const res = await bulkImportParticipants(rows);
      toast.success(
        `Impor selesai: ${res.added} peserta ditambahkan${
          res.skipped > 0 ? `, ${res.skipped} duplikat/dilewati` : ''
        }.`
      );
      setExcelRaw('');
    } catch (err) {
      toast.error(formatUserError(err, 'Gagal mengimpor data.'));
    } finally {
      setImporting(false);
    }
  }

  async function handleSaveConfig(e: React.FormEvent) {
    e.preventDefault();
    setSavingConfig(true);
    try {
      await updateEventConfig({
        eventTitle: cfgTitle,
        organizer: cfgOrganizer,
        eventDates: cfgDates,
        location: cfgLocation,
      });
      toast.success('Pengaturan acara berhasil disimpan.');
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Gagal menyimpan pengaturan.');
    } finally {
      setSavingConfig(false);
    }
  }

  async function handleSaveSessionModal(e: React.FormEvent) {
    e.preventDefault();
    if (!editingSession) return;
    try {
      await updateSession(editingSession.id, editSessionName, editSessionSchedule);
      toast.success(`Sesi ${editingSession.id} diperbarui.`);
      setEditingSession(null);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Gagal memperbarui sesi.');
    }
  }

  async function handleChangePassword(e: React.FormEvent) {
    e.preventDefault();
    if (newPassword !== confirmPassword) {
      toast.error('Konfirmasi password baru tidak cocok.');
      return;
    }
    setChangingPass(true);
    try {
      await changeMyPassword(currentPassword, newPassword);
      toast.success('Password Anda berhasil diperbarui.');
      setCurrentPassword('');
      setNewPassword('');
      setConfirmPassword('');
    } catch (err) {
      toast.error(formatAuthError(err));
    } finally {
      setChangingPass(false);
    }
  }

  async function handleCreateAdmin(e: React.FormEvent) {
    e.preventDefault();
    setCreatingAdmin(true);
    try {
      const created = await createAdminAccount(
        newAdminUsername,
        newAdminPassword,
        newAdminDisplayName
      );
      toast.success(`Akun Admin "${created.displayName}" berhasil didaftarkan.`);
      setNewAdminUsername('');
      setNewAdminDisplayName('');
      setNewAdminPassword('');
    } catch (err) {
      toast.error(formatAuthError(err));
    } finally {
      setCreatingAdmin(false);
    }
  }

  async function handleAddOperator(e: React.FormEvent) {
    e.preventDefault();
    setSavingComm(true);
    try {
      await saveCommitteeMember(commUid, commName, true);
      toast.success(`Akses operator untuk ${commName} aktif.`);
      setCommUid('');
      setCommName('');
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Gagal menyimpan akun operator.');
    } finally {
      setSavingComm(false);
    }
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-bold tracking-tight text-ink">
            Input Data & Pengaturan
          </h1>
          <p className="mt-1 text-sm text-ink-muted">
            Kelola data peserta ({participants.length} terdaftar), impor Excel, {TOTAL_SESSIONS}{' '}
            sesi, serta password akun Anda.
          </p>
        </div>
      </div>

      {/* Segmented Tab Bar */}
      <div className="flex flex-wrap gap-1 rounded-lg bg-surface-muted p-1 w-fit">
        {(
          [
            { id: 'satuan', label: 'Tambah Peserta', icon: UserPlus },
            { id: 'excel', label: 'Tempel dari Excel', icon: FileSpreadsheet },
            { id: 'sesi', label: 'Sesi & Acara', icon: Pencil },
            { id: 'akses', label: 'Akun & Admin', icon: ShieldCheck },
          ] as const
        ).map((item) => {
          const Icon = item.icon;
          const active = tab === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => setTab(item.id)}
              className={`inline-flex items-center gap-1.5 rounded-md px-3.5 py-1.5 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                active ? 'bg-surface text-brand shadow-xs' : 'text-ink-muted hover:text-ink'
              }`}
            >
              <Icon className="h-3.5 w-3.5" />
              {item.label}
            </button>
          );
        })}
      </div>

      {/* TAB 1: Single Participant + Live Registered List */}
      {tab === 'satuan' && (
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
          <section className="lg:col-span-5 rounded-xl border border-line bg-surface p-6 h-fit">
            <h2 className="text-base font-bold text-ink">Tambah Peserta Baru</h2>
            <p className="mt-1 text-xs text-ink-muted">
              Kode QR unik (MKS-XXXXXX) dibuat otomatis jika kolom kode dikosongkan.
            </p>

            {lastAdded && (
              <div className="mt-4 flex items-start gap-2.5 rounded-lg border border-leaf/40 bg-brand-soft px-3.5 py-2.5 text-xs text-brand-deep">
                <CheckCircle2 className="h-4 w-4 shrink-0 mt-0.5 text-leaf" />
                <div className="min-w-0">
                  <p className="font-bold">Berhasil terdaftar: {lastAdded.name}</p>
                  <p className="mt-0.5 font-mono text-[11px] tabular-nums">
                    {lastAdded.code} · {lastAdded.gender === 'L' ? 'IPNU' : 'IPPNU'} ·{' '}
                    {lastAdded.origin || '—'}
                  </p>
                </div>
              </div>
            )}

            <form onSubmit={handleAddSingle} className="mt-5 space-y-4">
              <div>
                <label className="text-xs font-semibold text-ink-muted">Nama Lengkap</label>
                <input
                  required
                  minLength={2}
                  maxLength={100}
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="Contoh: Ahmad Fauzan Hidayat"
                  className="mt-1 w-full rounded-lg border border-line bg-canvas px-3 py-2 text-sm text-ink focus:border-brand focus:outline-none"
                />
              </div>

              <div>
                <label className="text-xs font-semibold text-ink-muted">L/P (Organisasi)</label>
                <select
                  value={gender}
                  onChange={(e) => setGender(e.target.value === 'P' ? 'P' : 'L')}
                  className="mt-1 w-full rounded-lg border border-line bg-canvas px-3 py-2 text-sm text-ink focus:border-brand focus:outline-none"
                >
                  <option value="L">Laki-laki (IPNU)</option>
                  <option value="P">Perempuan (IPPNU)</option>
                </select>
              </div>

              <div>
                <label className="text-xs font-semibold text-ink-muted">
                  Asal PAC / PK / Ranting / Sekolah
                </label>
                <input
                  maxLength={100}
                  value={origin}
                  onChange={(e) => setOrigin(e.target.value)}
                  placeholder="Contoh: PAC IPNU Talaga"
                  className="mt-1 w-full rounded-lg border border-line bg-canvas px-3 py-2 text-sm text-ink focus:border-brand focus:outline-none"
                />
              </div>

              <div>
                <label className="text-xs font-semibold text-ink-muted">
                  Kode Kartu Kustom (opsional)
                </label>
                <input
                  maxLength={16}
                  value={customCode}
                  onChange={(e) => setCustomCode(e.target.value.toUpperCase())}
                  placeholder="Otomatis: MKS-XXXXXX"
                  className="mt-1 w-full rounded-lg border border-line bg-canvas px-3 py-2 font-mono text-sm text-ink uppercase focus:border-brand focus:outline-none"
                />
              </div>

              <div className="pt-2">
                <button
                  type="submit"
                  disabled={savingSingle}
                  className="inline-flex items-center gap-2 rounded-lg bg-brand px-5 py-2.5 text-sm font-semibold text-white hover:bg-brand-deep disabled:opacity-50 cursor-pointer"
                >
                  <UserPlus className="h-4 w-4" />
                  {savingSingle ? 'Menyimpan...' : 'Simpan Peserta'}
                </button>
              </div>
            </form>
          </section>

          <section className="lg:col-span-7 rounded-xl border border-line bg-surface p-6 flex flex-col max-h-[600px]">
            <div className="flex flex-wrap items-center justify-between gap-3 pb-4 border-b border-line">
              <div>
                <h2 className="text-base font-bold text-ink">
                  Peserta Terdaftar{' '}
                  <span className="font-mono text-sm font-medium text-brand tabular-nums">
                    ({participants.length})
                  </span>
                </h2>
                <p className="text-xs text-ink-muted">
                  Daftar peserta langsung diperbarui setiap kali disimpan.
                </p>
              </div>
              <div className="relative">
                <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-ink-muted" />
                <input
                  type="search"
                  value={participantSearch}
                  onChange={(e) => setParticipantSearch(e.target.value)}
                  placeholder="Cari nama/kode/asal..."
                  className="w-48 rounded-lg border border-line bg-canvas py-1.5 pl-8 pr-3 text-xs text-ink focus:border-brand focus:outline-none"
                />
              </div>
            </div>

            {filteredParticipants.length === 0 ? (
              <p className="py-12 text-center text-xs text-ink-muted">
                {participants.length === 0
                  ? 'Belum ada peserta terdaftar. Tambahkan melalui form di samping.'
                  : 'Tidak ada peserta yang cocok dengan pencarian.'}
              </p>
            ) : (
              <div className="mt-2 flex-1 overflow-y-auto divide-y divide-line/60">
                {filteredParticipants.map((p) => {
                  const isNewest = lastAdded?.code === p.code;
                  return (
                    <div
                      key={p.code}
                      className={`flex items-center justify-between gap-3 px-2 py-2.5 text-xs ${
                        isNewest ? 'bg-brand-soft/60 rounded-lg' : ''
                      }`}
                    >
                      <div className="min-w-0">
                        <p className="font-semibold text-ink truncate">
                          {p.name}
                          {isNewest && (
                            <span className="ml-2 text-[11px] font-medium text-brand">Baru</span>
                          )}
                        </p>
                        <p className="mt-0.5 text-[11px] text-ink-muted truncate">
                          <span className="font-mono font-semibold text-brand tabular-nums">
                            {p.code}
                          </span>{' '}
                          · {p.gender === 'L' ? 'IPNU' : 'IPPNU'} · {p.origin || '—'}
                        </p>
                      </div>
                      <button
                        type="button"
                        title={`Hapus ${p.name}`}
                        onClick={() => {
                          void deleteParticipant(p.code)
                            .then(() => {
                              if (lastAdded?.code === p.code) setLastAdded(null);
                              toast.success(`${p.name} dihapus.`);
                            })
                            .catch((err) =>
                              toast.error(formatUserError(err, 'Gagal menghapus peserta.'))
                            );
                        }}
                        className="rounded-md p-1.5 text-ink-muted hover:bg-red-50 hover:text-danger cursor-pointer shrink-0"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  );
                })}
              </div>
            )}
          </section>
        </div>
      )}

      {/* TAB 2: Bulk Excel Paste */}
      {tab === 'excel' && (
        <section className="rounded-xl border border-line bg-surface p-6 space-y-5">
          <div>
            <h2 className="text-base font-bold text-ink">Tempel Data Peserta dari Excel / Sheets</h2>
            <p className="mt-1 text-xs text-ink-muted">
              Salin kolom langsung dari Excel atau Google Sheets tanpa header. Format:{' '}
              <span className="font-mono text-ink">Nama [Tab] L/P [Tab] Asal</span>
            </p>
          </div>

          <textarea
            rows={7}
            value={excelRaw}
            onChange={(e) => setExcelRaw(e.target.value)}
            placeholder={
              'Ahmad Fauzan\tL\tPAC IPNU Talaga\nSiti Nurhaliza\tP\tPAC IPPNU Cikijing'
            }
            className="w-full rounded-lg border border-line bg-canvas p-3 font-mono text-xs text-ink focus:border-brand focus:outline-none"
          />

          {previewRows.length > 0 && (
            <div className="space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h3 className="text-sm font-bold text-ink">
                  Pratinjau Impor ({validPreviewCount} valid dari {previewRows.length} baris)
                </h3>
                <button
                  type="button"
                  disabled={importing || validPreviewCount === 0}
                  onClick={() => void handleBulkImport()}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-brand px-4 py-2 text-xs font-semibold text-white hover:bg-brand-deep disabled:opacity-50 cursor-pointer"
                >
                  <FileSpreadsheet className="h-3.5 w-3.5" />
                  {importing ? 'Mengimpor...' : `Impor ${validPreviewCount} Peserta`}
                </button>
              </div>

              <div className="overflow-x-auto rounded-lg border border-line">
                <table className="w-full text-left text-xs">
                  <thead className="bg-surface-muted/70 text-ink-muted">
                    <tr>
                      <th className="px-3 py-2 font-semibold">Baris</th>
                      <th className="px-3 py-2 font-semibold">Nama</th>
                      <th className="px-3 py-2 font-semibold">L/P</th>
                      <th className="px-3 py-2 font-semibold">Asal</th>
                      <th className="px-3 py-2 font-semibold">Status</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-line/60">
                    {previewRows.map((row) => (
                      <tr key={row.lineNumber}>
                        <td className="px-3 py-2 font-mono tabular-nums text-ink-muted">
                          {row.lineNumber}
                        </td>
                        <td className="px-3 py-2 font-medium text-ink">{row.name || '—'}</td>
                        <td className="px-3 py-2 text-ink">{row.gender}</td>
                        <td className="px-3 py-2 text-ink-muted">{row.origin || '—'}</td>
                        <td className="px-3 py-2">
                          <span
                            className={
                              row.valid ? 'text-leaf font-semibold' : 'text-danger font-semibold'
                            }
                          >
                            {row.valid ? 'Siap' : row.reason}
                          </span>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </section>
      )}

      {/* TAB 3: 9 Sessions & Event Config */}
      {tab === 'sesi' && (
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-5">
          <section className="lg:col-span-3 rounded-xl border border-line bg-surface p-6 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h2 className="text-base font-bold text-ink">
                  Daftar {TOTAL_SESSIONS} Sesi & Jadwal
                </h2>
                <p className="text-xs text-ink-muted">
                  Edit nama materi atau jadwal. Klik Aktifkan untuk menjadikan sesi tujuan scan QR.
                </p>
              </div>
              <button
                type="button"
                onClick={() => {
                  void resetDefaultSessions()
                    .then(() => toast.success(`${TOTAL_SESSIONS} sesi dikembalikan ke default.`))
                    .catch((err) =>
                      toast.error(err instanceof Error ? err.message : 'Gagal reset sesi.')
                    );
                }}
                className="inline-flex items-center gap-1.5 rounded-lg border border-line bg-canvas px-3 py-1.5 text-xs font-medium text-ink hover:bg-surface-muted whitespace-nowrap shrink-0 cursor-pointer"
              >
                <RotateCcw className="h-3.5 w-3.5" />
                Terapkan Default
              </button>
            </div>

            <div className="divide-y divide-line">
              {sessions.map((s) => {
                const isActive = s.id === eventConfig.activeSessionId;
                return (
                  <div
                    key={s.id}
                    className="flex flex-wrap items-center justify-between gap-3 py-3 text-xs"
                  >
                    <div className="min-w-0 flex-1">
                      <p className="font-semibold text-ink">
                        <span className="font-mono text-brand mr-2 tabular-nums">
                          {String(s.id).padStart(2, '0')}
                        </span>
                        {s.name}
                      </p>
                      <p className="mt-0.5 text-[11px] text-ink-muted pl-6">{s.schedule}</p>
                    </div>
                    <div className="flex items-center gap-2 shrink-0">
                      <button
                        type="button"
                        onClick={() => {
                          void setActiveSession(s.id).then(() =>
                            toast.success(`Sesi aktif diubah ke Sesi ${s.id}.`)
                          );
                        }}
                        className={`rounded-md px-2.5 py-1 font-semibold transition-colors cursor-pointer ${
                          isActive
                            ? 'bg-brand text-white'
                            : 'border border-line bg-canvas text-ink hover:bg-surface-muted'
                        }`}
                      >
                        {isActive ? 'Aktif' : 'Aktifkan'}
                      </button>
                      <button
                        type="button"
                        title={`Edit sesi ${s.id}`}
                        onClick={() => {
                          setEditingSession(s);
                          setEditSessionName(s.name);
                          setEditSessionSchedule(s.schedule);
                        }}
                        className="rounded-md border border-line bg-surface p-1.5 text-ink-muted hover:text-brand hover:bg-surface-muted cursor-pointer"
                      >
                        <Pencil className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          </section>

          <section className="lg:col-span-2 rounded-xl border border-line bg-surface p-6 space-y-5">
            <div>
              <h2 className="text-base font-bold text-ink">Pengaturan Acara</h2>
              <p className="text-xs text-ink-muted">
                Ditampilkan pada header dashboard dan Kartu Digital B1.
              </p>
            </div>

            <form onSubmit={handleSaveConfig} className="space-y-3.5">
              <div>
                <label className="text-xs font-semibold text-ink-muted">Judul Acara</label>
                <input
                  required
                  value={cfgTitle}
                  onChange={(e) => setCfgTitle(e.target.value)}
                  className="mt-1 w-full rounded-lg border border-line bg-canvas px-3 py-2 text-sm text-ink focus:border-brand focus:outline-none"
                />
              </div>
              <div>
                <label className="text-xs font-semibold text-ink-muted">Penyelenggara</label>
                <input
                  required
                  value={cfgOrganizer}
                  onChange={(e) => setCfgOrganizer(e.target.value)}
                  className="mt-1 w-full rounded-lg border border-line bg-canvas px-3 py-2 text-sm text-ink focus:border-brand focus:outline-none"
                />
              </div>
              <div>
                <label className="text-xs font-semibold text-ink-muted">Tanggal / Jadwal</label>
                <input
                  value={cfgDates}
                  onChange={(e) => setCfgDates(e.target.value)}
                  placeholder="Contoh: 26–27 Desember 2026"
                  className="mt-1 w-full rounded-lg border border-line bg-canvas px-3 py-2 text-sm text-ink focus:border-brand focus:outline-none"
                />
              </div>
              <div>
                <label className="text-xs font-semibold text-ink-muted">Lokasi</label>
                <input
                  value={cfgLocation}
                  onChange={(e) => setCfgLocation(e.target.value)}
                  placeholder="Contoh: Zona Selatan Majalengka"
                  className="mt-1 w-full rounded-lg border border-line bg-canvas px-3 py-2 text-sm text-ink focus:border-brand focus:outline-none"
                />
              </div>

              <button
                type="submit"
                disabled={savingConfig}
                className="w-full rounded-lg bg-brand px-4 py-2.5 text-sm font-semibold text-white hover:bg-brand-deep disabled:opacity-50 cursor-pointer"
              >
                {savingConfig ? 'Menyimpan...' : 'Simpan Pengaturan'}
              </button>
            </form>
          </section>
        </div>
      )}

      {/* TAB 4: Account Password, Admin Registration & Operator Access */}
      {tab === 'akses' && (
        <div className="space-y-6">
          <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
            <section className="rounded-xl border border-line bg-surface p-6 space-y-5">
              <div className="flex items-center gap-2">
                <ShieldCheck className="h-4 w-4 text-brand" />
                <div>
                  <h2 className="text-base font-bold text-ink">Daftarkan Admin Baru</h2>
                  <p className="text-xs text-ink-muted">
                    Hanya Admin yang sudah terdaftar yang dapat menambahkan akun Admin baru.
                  </p>
                </div>
              </div>

              <form onSubmit={handleCreateAdmin} className="space-y-3.5">
                <div>
                  <label className="text-xs font-semibold text-ink-muted">Username Admin Baru</label>
                  <input
                    required
                    minLength={3}
                    maxLength={40}
                    autoComplete="off"
                    value={newAdminUsername}
                    onChange={(e) => setNewAdminUsername(e.target.value)}
                    placeholder="Contoh: sekretaris1"
                    className="mt-1 w-full rounded-lg border border-line bg-canvas px-3 py-2 text-sm text-ink focus:border-brand focus:outline-none"
                  />
                  <p className="mt-1 text-[11px] text-ink-muted">
                    Huruf kecil, angka, titik, garis bawah, atau tanda hubung.
                  </p>
                </div>
                <div>
                  <label className="text-xs font-semibold text-ink-muted">
                    Nama Tampilan (opsional)
                  </label>
                  <input
                    maxLength={80}
                    value={newAdminDisplayName}
                    onChange={(e) => setNewAdminDisplayName(e.target.value)}
                    placeholder="Contoh: Sekretaris Zona"
                    className="mt-1 w-full rounded-lg border border-line bg-canvas px-3 py-2 text-sm text-ink focus:border-brand focus:outline-none"
                  />
                </div>
                <div>
                  <label className="text-xs font-semibold text-ink-muted">Password</label>
                  <input
                    required
                    minLength={6}
                    type="password"
                    autoComplete="new-password"
                    value={newAdminPassword}
                    onChange={(e) => setNewAdminPassword(e.target.value)}
                    placeholder="Minimal 6 karakter"
                    className="mt-1 w-full rounded-lg border border-line bg-canvas px-3 py-2 text-sm text-ink focus:border-brand focus:outline-none"
                  />
                </div>
                <button
                  type="submit"
                  disabled={creatingAdmin}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-brand px-4 py-2 text-xs font-semibold text-white hover:bg-brand-deep disabled:opacity-50 cursor-pointer"
                >
                  <UserPlus className="h-3.5 w-3.5" />
                  {creatingAdmin ? 'Mendaftarkan...' : 'Daftarkan Admin'}
                </button>
              </form>

              <div className="border-t border-line pt-4">
                <h3 className="text-xs font-bold text-ink mb-2">
                  Daftar Admin Terdaftar ({adminUsers.length})
                </h3>
                {adminUsers.length === 0 ? (
                  <p className="text-xs text-ink-muted py-2">
                    Belum ada akun admin tambahan di koleksi admin.
                  </p>
                ) : (
                  <div className="divide-y divide-line">
                    {adminUsers.map((adm) => {
                      const isSelf = adm.uid === user.uid;
                      return (
                        <div
                          key={adm.uid}
                          className="flex items-center justify-between gap-3 py-2.5 text-xs"
                        >
                          <div className="min-w-0">
                            <p className="font-semibold text-ink">
                              {adm.displayName}
                              {isSelf && (
                                <span className="ml-2 text-[11px] font-medium text-brand">
                                  (Anda)
                                </span>
                              )}
                            </p>
                            <p className="font-mono text-[11px] text-ink-muted truncate">
                              {adm.uid}
                            </p>
                          </div>
                          {!isSelf && (
                            <button
                              type="button"
                              title={`Hapus akses admin ${adm.displayName}`}
                              onClick={() => {
                                void removeAdminAccount(adm.uid)
                                  .then(() =>
                                    toast.success(`Akses admin ${adm.displayName} dihapus.`)
                                  )
                                  .catch((err) =>
                                    toast.error(
                                      err instanceof Error
                                        ? err.message
                                        : 'Gagal menghapus akses admin.'
                                    )
                                  );
                              }}
                              className="rounded-md p-1.5 text-ink-muted hover:bg-red-50 hover:text-danger cursor-pointer shrink-0"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </button>
                          )}
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            </section>

            <div className="space-y-6">
              <section className="rounded-xl border border-line bg-surface p-6 space-y-4">
                <div className="flex items-center gap-2">
                  <KeyRound className="h-4 w-4 text-brand" />
                  <div>
                    <h2 className="text-base font-bold text-ink">Ubah Password Saya</h2>
                    <p className="text-xs text-ink-muted">
                      Akun aktif: <strong className="text-ink">{usernameLabel}</strong>
                    </p>
                  </div>
                </div>

                <form onSubmit={handleChangePassword} className="space-y-3.5">
                  <div>
                    <label className="text-xs font-semibold text-ink-muted">
                      Password Saat Ini
                    </label>
                    <input
                      required
                      type="password"
                      autoComplete="current-password"
                      value={currentPassword}
                      onChange={(e) => setCurrentPassword(e.target.value)}
                      className="mt-1 w-full rounded-lg border border-line bg-canvas px-3 py-2 text-sm text-ink focus:border-brand focus:outline-none"
                    />
                  </div>
                  <div>
                    <label className="text-xs font-semibold text-ink-muted">Password Baru</label>
                    <input
                      required
                      minLength={6}
                      type="password"
                      autoComplete="new-password"
                      value={newPassword}
                      onChange={(e) => setNewPassword(e.target.value)}
                      placeholder="Minimal 6 karakter"
                      className="mt-1 w-full rounded-lg border border-line bg-canvas px-3 py-2 text-sm text-ink focus:border-brand focus:outline-none"
                    />
                  </div>
                  <div>
                    <label className="text-xs font-semibold text-ink-muted">
                      Konfirmasi Password Baru
                    </label>
                    <input
                      required
                      minLength={6}
                      type="password"
                      autoComplete="new-password"
                      value={confirmPassword}
                      onChange={(e) => setConfirmPassword(e.target.value)}
                      className="mt-1 w-full rounded-lg border border-line bg-canvas px-3 py-2 text-sm text-ink focus:border-brand focus:outline-none"
                    />
                  </div>
                  <button
                    type="submit"
                    disabled={changingPass}
                    className="rounded-lg bg-brand px-4 py-2 text-xs font-semibold text-white hover:bg-brand-deep disabled:opacity-50 cursor-pointer"
                  >
                    {changingPass ? 'Menyimpan...' : 'Perbarui Password'}
                  </button>
                </form>
              </section>

              <section className="rounded-xl border border-line bg-surface p-6 space-y-5">
                <div>
                  <h2 className="text-base font-bold text-ink">Akses Operator Scanner</h2>
                  <p className="mt-1 text-xs text-ink-muted">
                    Opsional: masukkan Firebase UID operator jika ingin memberi hak mengubah sesi
                    aktif atau melihat riwayat scan lengkap tanpa hak penuh admin.
                  </p>
                </div>

                <form onSubmit={handleAddOperator} className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  <input
                    required
                    value={commUid}
                    onChange={(e) => setCommUid(e.target.value)}
                    placeholder="Firebase UID operator"
                    className="rounded-lg border border-line bg-canvas px-3 py-2 font-mono text-xs text-ink focus:border-brand focus:outline-none"
                  />
                  <input
                    required
                    minLength={2}
                    value={commName}
                    onChange={(e) => setCommName(e.target.value)}
                    placeholder="Username / nama operator"
                    className="rounded-lg border border-line bg-canvas px-3 py-2 text-xs text-ink focus:border-brand focus:outline-none"
                  />
                  <button
                    type="submit"
                    disabled={savingComm}
                    className="sm:col-span-2 rounded-lg bg-brand px-4 py-2 text-xs font-semibold text-white hover:bg-brand-deep disabled:opacity-50 cursor-pointer"
                  >
                    {savingComm ? 'Menyimpan...' : 'Aktifkan Operator'}
                  </button>
                </form>

                <div className="divide-y divide-line border-t border-line pt-2">
                  {committeeMembers.length === 0 ? (
                    <p className="py-4 text-center text-xs text-ink-muted">
                      Belum ada operator scanner tambahan terdaftar.
                    </p>
                  ) : (
                    committeeMembers.map((m) => (
                      <div
                        key={m.uid}
                        className="flex items-center justify-between gap-3 py-3 text-xs"
                      >
                        <div className="min-w-0">
                          <p className="font-semibold text-ink">{m.displayName}</p>
                          <p className="font-mono text-[11px] text-ink-muted truncate">{m.uid}</p>
                        </div>
                        <div className="flex items-center gap-2 shrink-0">
                          <button
                            type="button"
                            onClick={() => {
                              void saveCommitteeMember(m.uid, m.displayName, !m.active).then(() =>
                                toast.success(
                                  `${m.displayName} ${!m.active ? 'diaktifkan' : 'dinonaktifkan'}.`
                                )
                              );
                            }}
                            className={`rounded-md px-2.5 py-1 font-semibold cursor-pointer ${
                              m.active
                                ? 'bg-brand-soft text-brand'
                                : 'bg-surface-muted text-ink-muted'
                            }`}
                          >
                            {m.active ? 'Aktif' : 'Nonaktif'}
                          </button>
                          <button
                            type="button"
                            title={`Hapus akses ${m.displayName}`}
                            onClick={() => {
                              void removeCommitteeMember(m.uid).then(() =>
                                toast.success(`Akses ${m.displayName} dihapus.`)
                              );
                            }}
                            className="rounded-md p-1.5 text-ink-muted hover:bg-red-50 hover:text-danger cursor-pointer"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      </div>
                    ))
                  )}
                </div>
              </section>
            </div>
          </div>
        </div>
      )}

      {/* Edit Session Modal */}
      {editingSession && (
        <div
          role="dialog"
          aria-modal="true"
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/45 p-4"
        >
          <form
            onSubmit={handleSaveSessionModal}
            className="w-full max-w-md rounded-xl border border-line bg-surface p-5 space-y-4"
          >
            <div className="flex items-center justify-between">
              <h3 className="text-base font-bold text-ink">Edit Sesi {editingSession.id}</h3>
              <button
                type="button"
                onClick={() => setEditingSession(null)}
                className="rounded p-1 text-ink-muted hover:bg-surface-muted cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="space-y-3">
              <div>
                <label className="text-xs font-medium text-ink-muted">Nama Materi / Sesi</label>
                <input
                  required
                  minLength={2}
                  maxLength={100}
                  value={editSessionName}
                  onChange={(e) => setEditSessionName(e.target.value)}
                  className="mt-1 w-full rounded-lg border border-line bg-canvas px-3 py-2 text-sm text-ink focus:border-brand focus:outline-none"
                />
              </div>
              <div>
                <label className="text-xs font-medium text-ink-muted">Jadwal (opsional)</label>
                <input
                  maxLength={60}
                  value={editSessionSchedule}
                  onChange={(e) => setEditSessionSchedule(e.target.value)}
                  placeholder="Contoh: Hari 1 · 10:30"
                  className="mt-1 w-full rounded-lg border border-line bg-canvas px-3 py-2 text-sm text-ink focus:border-brand focus:outline-none"
                />
              </div>
            </div>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setEditingSession(null)}
                className="rounded-lg border border-line px-4 py-2 text-xs font-medium text-ink hover:bg-surface-muted cursor-pointer"
              >
                Batal
              </button>
              <button
                type="submit"
                className="rounded-lg bg-brand px-4 py-2 text-xs font-semibold text-white hover:bg-brand-deep cursor-pointer"
              >
                Simpan
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
