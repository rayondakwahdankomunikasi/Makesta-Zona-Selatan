import { useMemo, useState } from 'react';
import { Download, Printer, Search } from 'lucide-react';
import { toast } from 'sonner';
import { DigitalCardB2 } from '../components/DigitalCardB2';
import { useMakesta } from '../context/MakestaContext';
import { downloadDigitalCard, type ExportImageFormat } from '../lib/cardExport';
import type { Participant } from '../types/makesta';

export function KartuPage() {
  const {
    isOperator,
    eventConfig,
    participants,
    participantAttendance,
    lookupParticipantByCode,
  } = useMakesta();

  const [queryText, setQueryText] = useState('');
  const [genderFilter, setGenderFilter] = useState<'semua' | 'L' | 'P'>('semua');
  const [selectedCode, setSelectedCode] = useState<string>('');
  const [publicLookupResult, setPublicLookupResult] = useState<Participant | null>(null);
  const [lookupLoading, setLookupLoading] = useState(false);
  const [lookupSearched, setLookupSearched] = useState(false);
  const [downloading, setDownloading] = useState(false);

  const filteredList = useMemo(() => {
    const q = queryText.trim().toLowerCase();
    return participants.filter((p) => {
      if (genderFilter !== 'semua' && p.gender !== genderFilter) return false;
      if (!q) return true;
      return (
        p.name.toLowerCase().includes(q) ||
        p.code.toLowerCase().includes(q) ||
        p.origin.toLowerCase().includes(q)
      );
    });
  }, [participants, genderFilter, queryText]);

  const activeParticipant = useMemo(() => {
    if (!isOperator) return publicLookupResult;
    if (selectedCode) {
      return participants.find((p) => p.code === selectedCode) || filteredList[0] || null;
    }
    return filteredList[0] || null;
  }, [isOperator, publicLookupResult, selectedCode, participants, filteredList]);

  const attendedCount = useMemo(() => {
    if (!activeParticipant || !isOperator) return undefined;
    return participantAttendance.filter((a) => a.participantCode === activeParticipant.code).length;
  }, [activeParticipant, isOperator, participantAttendance]);

  async function handlePublicLookup(e: React.FormEvent) {
    e.preventDefault();
    if (!queryText.trim()) return;
    setLookupLoading(true);
    setLookupSearched(true);
    try {
      const found = await lookupParticipantByCode(queryText);
      setPublicLookupResult(found);
      if (!found) {
        toast.error('Kode kartu tidak ditemukan. Pastikan format seperti MKS-XXXXXX.');
      }
    } finally {
      setLookupLoading(false);
    }
  }

  async function handleDownload(format: ExportImageFormat) {
    if (!activeParticipant) return;
    setDownloading(true);
    try {
      await downloadDigitalCard(activeParticipant, eventConfig, format);
      toast.success(
        `Kartu B1 ${activeParticipant.code} berhasil diunduh (${format.toUpperCase()}).`
      );
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Gagal membuat gambar kartu.');
    } finally {
      setDownloading(false);
    }
  }

  if (!isOperator) {
    return (
      <div className="mx-auto max-w-xl space-y-6">
        <div className="text-center">
          <h1 className="font-display text-2xl font-bold tracking-tight text-ink">
            Kartu Peserta Digital B1
          </h1>
          <p className="mt-1.5 text-sm text-ink-muted">
            Ukuran B1 (5,5 × 8,5 cm). Masukkan kode unik peserta (contoh:{' '}
            <span className="font-mono">MKS-ZS01AA</span>) untuk menampilkan dan mengunduh kartu.
          </p>
        </div>

        <form onSubmit={handlePublicLookup} className="flex gap-2">
          <div className="relative flex-1">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-ink-muted" />
            <input
              type="text"
              value={queryText}
              onChange={(e) => setQueryText(e.target.value.toUpperCase())}
              placeholder="Contoh: MKS-ZS01AA"
              className="w-full rounded-lg border border-line bg-surface py-2.5 pl-9 pr-3 font-mono text-sm text-ink uppercase focus:border-brand focus:outline-none"
            />
          </div>
          <button
            type="submit"
            disabled={lookupLoading || !queryText.trim()}
            className="rounded-lg bg-brand px-5 py-2.5 text-sm font-semibold text-white hover:bg-brand-deep disabled:opacity-50 whitespace-nowrap shrink-0 cursor-pointer"
          >
            {lookupLoading ? 'Mencari...' : 'Cari Kartu'}
          </button>
        </form>

        {activeParticipant ? (
          <div className="space-y-4">
            <DigitalCardB2 participant={activeParticipant} config={eventConfig} />
            <div className="flex flex-wrap justify-center gap-2 no-print">
              <button
                type="button"
                disabled={downloading}
                onClick={() => void handleDownload('png')}
                className="inline-flex items-center gap-1.5 rounded-lg bg-brand px-4 py-2 text-xs font-semibold text-white hover:bg-brand-deep disabled:opacity-50 cursor-pointer"
              >
                <Download className="h-3.5 w-3.5" />
                Unduh PNG
              </button>
              <button
                type="button"
                disabled={downloading}
                onClick={() => void handleDownload('jpg')}
                className="inline-flex items-center gap-1.5 rounded-lg border border-brand/40 bg-brand-soft px-4 py-2 text-xs font-semibold text-brand-deep hover:bg-brand-soft/80 disabled:opacity-50 cursor-pointer"
              >
                <Download className="h-3.5 w-3.5" />
                Unduh JPG
              </button>
              <button
                type="button"
                onClick={() => window.print()}
                className="inline-flex items-center gap-1.5 rounded-lg border border-line bg-surface px-4 py-2 text-xs font-semibold text-ink hover:bg-surface-muted cursor-pointer"
              >
                <Printer className="h-3.5 w-3.5" />
                Cetak
              </button>
            </div>
          </div>
        ) : lookupSearched && !lookupLoading ? (
          <div className="rounded-xl border border-line bg-surface p-6 text-center text-sm text-ink-muted">
            Kartu dengan kode <strong className="font-mono text-ink">{queryText}</strong> tidak
            ditemukan.
          </div>
        ) : null}
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div className="no-print flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-bold tracking-tight text-ink">
            Kartu Peserta Digital B1
          </h1>
          <p className="mt-1 text-sm text-ink-muted">
            Ukuran B1 (5,5 × 8,5 cm). Pilih peserta untuk melihat, mengunduh PNG/JPG resolusi
            tinggi, atau mencetak.
          </p>
        </div>

        {activeParticipant && (
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              disabled={downloading}
              onClick={() => void handleDownload('png')}
              className="inline-flex items-center gap-1.5 rounded-lg bg-brand px-4 py-2 text-xs font-semibold text-white hover:bg-brand-deep disabled:opacity-50 whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Download className="h-3.5 w-3.5" />
              Unduh PNG
            </button>
            <button
              type="button"
              disabled={downloading}
              onClick={() => void handleDownload('jpg')}
              className="inline-flex items-center gap-1.5 rounded-lg border border-brand/40 bg-brand-soft px-4 py-2 text-xs font-semibold text-brand-deep hover:bg-brand-soft/80 disabled:opacity-50 whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Download className="h-3.5 w-3.5" />
              Unduh JPG
            </button>
            <button
              type="button"
              onClick={() => window.print()}
              className="inline-flex items-center gap-1.5 rounded-lg border border-line bg-surface px-4 py-2 text-xs font-semibold text-ink hover:bg-surface-muted whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Printer className="h-3.5 w-3.5" />
              Cetak Kartu
            </button>
          </div>
        )}
      </div>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        <section className="no-print lg:col-span-5 rounded-xl border border-line bg-surface p-4 flex flex-col max-h-[680px]">
          <div className="space-y-2.5 pb-3 border-b border-line">
            <div className="relative">
              <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-ink-muted" />
              <input
                type="search"
                value={queryText}
                onChange={(e) => setQueryText(e.target.value)}
                placeholder="Cari nama, kode, atau asal..."
                className="w-full rounded-lg border border-line bg-canvas py-2 pl-8 pr-3 text-xs text-ink focus:border-brand focus:outline-none"
              />
            </div>

            <div className="flex gap-1 rounded-lg bg-surface-muted p-1">
              {(
                [
                  { id: 'semua', label: 'Semua' },
                  { id: 'L', label: 'IPNU (L)' },
                  { id: 'P', label: 'IPPNU (P)' },
                ] as const
              ).map((k) => (
                <button
                  key={k.id}
                  type="button"
                  onClick={() => setGenderFilter(k.id)}
                  className={`flex-1 rounded-md py-1 text-xs font-semibold transition-colors cursor-pointer ${
                    genderFilter === k.id
                      ? 'bg-surface text-brand shadow-xs'
                      : 'text-ink-muted hover:text-ink'
                  }`}
                >
                  {k.label}
                </button>
              ))}
            </div>
          </div>

          <div className="mt-2 flex-1 overflow-y-auto divide-y divide-line/60">
            {filteredList.length === 0 ? (
              <p className="py-10 text-center text-xs text-ink-muted">
                Tidak ada data kartu peserta ditemukan.
              </p>
            ) : (
              filteredList.map((p) => {
                const selected = activeParticipant?.code === p.code;
                return (
                  <button
                    key={p.code}
                    type="button"
                    onClick={() => setSelectedCode(p.code)}
                    className={`w-full text-left px-3 py-2.5 transition-colors cursor-pointer ${
                      selected ? 'bg-brand-soft' : 'hover:bg-canvas'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-semibold text-ink truncate">{p.name}</span>
                      <span className="font-mono text-[11px] font-semibold text-brand tabular-nums shrink-0">
                        {p.code}
                      </span>
                    </div>
                    <p className="mt-0.5 text-[11px] text-ink-muted truncate">
                      {p.gender === 'L' ? 'IPNU' : 'IPPNU'} · {p.origin || '—'}
                    </p>
                  </button>
                );
              })
            )}
          </div>
        </section>

        <section className="lg:col-span-7 flex flex-col items-center justify-center rounded-xl border border-line bg-surface-muted/40 p-6 md:p-8 print:border-0 print:bg-white print:p-0">
          {activeParticipant ? (
            <DigitalCardB2
              participant={activeParticipant}
              config={eventConfig}
              attendedCount={attendedCount}
            />
          ) : (
            <p className="text-sm text-ink-muted">
              Belum ada peserta terdaftar untuk menampilkan kartu.
            </p>
          )}
        </section>
      </div>
    </div>
  );
}
