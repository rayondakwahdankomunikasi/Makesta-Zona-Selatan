import { useMemo, useState } from 'react';
import { Download, Printer } from 'lucide-react';
import { toast } from 'sonner';
import { DigitalCardB2 } from '../components/DigitalCardB2';
import { useMakesta } from '../context/MakestaContext';
import { downloadDigitalCard, type ExportImageFormat } from '../lib/cardExport';
import type { Participant } from '../types/makesta';

type PrintLayoutMode = 'portrait' | 'portrait-full' | 'landscape';

const LAYOUT_OPTIONS: Array<{
  id: PrintLayoutMode;
  label: string;
  perPage: number;
  pageSize: 'portrait' | 'landscape';
  desc: string;
}> = [
  {
    id: 'portrait',
    label: 'Potret (9/lbr)',
    perPage: 9,
    pageSize: 'portrait',
    desc: '3 kolom × 3 baris tegak (5,5 × 8,5 cm)',
  },
  {
    id: 'portrait-full',
    label: 'Potret Full (10/lbr)',
    perPage: 10,
    pageSize: 'portrait',
    desc: '2 kolom × 5 baris rotasi 90° penuh 1 lembar A4 Potret',
  },
  {
    id: 'landscape',
    label: 'Lanskap (10/lbr)',
    perPage: 10,
    pageSize: 'landscape',
    desc: '5 kolom × 2 baris penuh 1 lembar A4 Lanskap',
  },
];

function chunkArray<T>(items: T[], size: number): T[][] {
  const pages: T[][] = [];
  for (let i = 0; i < items.length; i += size) {
    pages.push(items.slice(i, i + size));
  }
  return pages;
}

export function CetakKartuPage() {
  const { user, isOperator, eventConfig, participants } = useMakesta();
  const [genderFilter, setGenderFilter] = useState<'semua' | 'L' | 'P'>('semua');
  const [selectedCodes, setSelectedCodes] = useState<Set<string>>(new Set());
  const [layoutMode, setLayoutMode] = useState<PrintLayoutMode>('portrait');
  const [downloadingKey, setDownloadingKey] = useState<string | null>(null);

  async function handleDownloadCard(p: Participant, format: ExportImageFormat) {
    const key = `${p.code}_${format}`;
    setDownloadingKey(key);
    try {
      await downloadDigitalCard(p, eventConfig, format);
      toast.success(`Kartu B1 ${p.code} berhasil diunduh (${format.toUpperCase()}).`);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Gagal mengunduh kartu.');
    } finally {
      setDownloadingKey(null);
    }
  }

  const activeLayout = useMemo(
    () => LAYOUT_OPTIONS.find((o) => o.id === layoutMode) ?? LAYOUT_OPTIONS[0],
    [layoutMode]
  );

  const visibleList = useMemo(
    () => participants.filter((p) => genderFilter === 'semua' || p.gender === genderFilter),
    [participants, genderFilter]
  );

  const cardsToPrint = useMemo(
    () =>
      selectedCodes.size > 0
        ? visibleList.filter((p) => selectedCodes.has(p.code))
        : visibleList,
    [visibleList, selectedCodes]
  );

  const sheetPages = useMemo<Participant[][]>(
    () => chunkArray(cardsToPrint, activeLayout.perPage),
    [cardsToPrint, activeLayout.perPage]
  );

  function toggleCode(code: string) {
    setSelectedCodes((prev) => {
      const next = new Set(prev);
      if (next.has(code)) next.delete(code);
      else next.add(code);
      return next;
    });
  }

  const sheetLayoutClass =
    layoutMode === 'landscape'
      ? 'a4-sheet-landscape'
      : layoutMode === 'portrait-full'
        ? 'a4-sheet-portrait-full'
        : 'a4-sheet-portrait';

  if (!user || !isOperator) {
    return (
      <div className="mx-auto max-w-md rounded-xl border border-line bg-surface p-6 text-center">
        <h1 className="text-lg font-bold text-ink">Akses Terbatas</h1>
        <p className="mt-2 text-sm text-ink-muted">
          Silakan masuk sebagai Admin atau Operator untuk mencetak kartu peserta digital B1.
        </p>
      </div>
    );
  }

  return (
    <div className="space-y-6 print:space-y-0">
      {/* Dynamic @page rule so browser print dialog matches chosen Portrait / Landscape layout */}
      <style>{`@media print { @page { size: A4 ${activeLayout.pageSize}; margin: 4mm; } }`}</style>

      <div className="no-print flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-bold tracking-tight text-ink">
            Cetak Kartu Digital B1
          </h1>
          <p className="mt-1 text-xs text-ink-muted tabular-nums">
            {cardsToPrint.length} kartu · {sheetPages.length} lembar A4 · {activeLayout.desc}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="flex flex-wrap gap-1 rounded-lg bg-surface-muted p-1">
            {LAYOUT_OPTIONS.map((opt) => (
              <button
                key={opt.id}
                type="button"
                onClick={() => setLayoutMode(opt.id)}
                className={`rounded-md px-3 py-1.5 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  layoutMode === opt.id
                    ? 'bg-surface text-brand shadow-xs'
                    : 'text-ink-muted hover:text-ink'
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>

          <select
            value={genderFilter}
            onChange={(e) => {
              setGenderFilter(e.target.value as 'semua' | 'L' | 'P');
              setSelectedCodes(new Set());
            }}
            className="rounded-lg border border-line bg-surface px-3 py-2 text-xs text-ink focus:border-brand focus:outline-none"
            aria-label="Filter cetak kartu"
          >
            <option value="semua">Semua Peserta</option>
            <option value="L">IPNU (L)</option>
            <option value="P">IPPNU (P)</option>
          </select>

          <button
            type="button"
            onClick={() =>
              selectedCodes.size === visibleList.length
                ? setSelectedCodes(new Set())
                : setSelectedCodes(new Set(visibleList.map((p) => p.code)))
            }
            className="rounded-lg border border-line bg-surface px-3 py-2 text-xs font-medium text-ink hover:bg-surface-muted whitespace-nowrap shrink-0 cursor-pointer"
          >
            {selectedCodes.size === visibleList.length && visibleList.length > 0
              ? 'Batal Pilih'
              : 'Pilih Semua'}
          </button>

          <button
            type="button"
            disabled={cardsToPrint.length === 0}
            onClick={() => window.print()}
            className="inline-flex items-center gap-1.5 rounded-lg bg-brand px-4 py-2 text-xs font-semibold text-white hover:bg-brand-deep disabled:opacity-50 whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Printer className="h-3.5 w-3.5" />
            Cetak ({cardsToPrint.length})
          </button>
        </div>
      </div>

      {visibleList.length === 0 ? (
        <div className="rounded-xl border border-dashed border-line bg-surface p-10 text-center">
          <h2 className="text-sm font-bold text-ink">Belum ada kartu untuk dicetak</h2>
          <p className="mt-1 text-xs text-ink-muted">
            Tambahkan data peserta terlebih dahulu pada menu Input Data.
          </p>
        </div>
      ) : (
        <>
          {/* Clean responsive ID card gallery on screen (no A4 paper preview frame) */}
          <div className="no-print grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-3">
            {cardsToPrint.map((p) => (
              <div key={p.code} className="space-y-2">
                <DigitalCardB2 participant={p} config={eventConfig} compact />
                <div className="flex items-center justify-center gap-2">
                  <button
                    type="button"
                    disabled={downloadingKey !== null}
                    onClick={() => void handleDownloadCard(p, 'png')}
                    className="inline-flex flex-1 items-center justify-center gap-1 rounded-lg border border-line bg-surface px-2.5 py-1.5 text-[11px] font-semibold text-ink hover:bg-surface-muted disabled:opacity-50 cursor-pointer"
                  >
                    <Download className="h-3 w-3 text-brand" />
                    PNG
                  </button>
                  <button
                    type="button"
                    disabled={downloadingKey !== null}
                    onClick={() => void handleDownloadCard(p, 'jpg')}
                    className="inline-flex flex-1 items-center justify-center gap-1 rounded-lg border border-line bg-surface px-2.5 py-1.5 text-[11px] font-semibold text-ink hover:bg-surface-muted disabled:opacity-50 cursor-pointer"
                  >
                    <Download className="h-3 w-3 text-leaf" />
                    JPG
                  </button>
                </div>
              </div>
            ))}
          </div>

          <section className="no-print rounded-xl border border-line bg-surface p-5">
            <h2 className="text-sm font-bold text-ink">Pilih Kartu Tertentu (Opsional)</h2>
            <p className="mt-0.5 text-xs text-ink-muted">
              Kosongkan pilihan untuk mencetak semua kartu yang sesuai filter. Saat dicetak, susunan
              otomatis penuh satu halaman A4 ({activeLayout.desc}).
            </p>
            <div className="mt-3 grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-3 max-h-64 overflow-y-auto">
              {visibleList.map((p) => {
                const checked = selectedCodes.has(p.code);
                return (
                  <label
                    key={p.code}
                    className={`flex items-center gap-2.5 rounded-lg border px-3 py-2 text-xs cursor-pointer transition-colors ${
                      checked
                        ? 'border-brand bg-brand-soft/60'
                        : 'border-line bg-canvas hover:bg-surface-muted/60'
                    }`}
                  >
                    <input
                      type="checkbox"
                      checked={checked}
                      onChange={() => toggleCode(p.code)}
                      className="h-3.5 w-3.5 accent-brand"
                    />
                    <span className="truncate font-medium text-ink">{p.name}</span>
                    <span className="ml-auto font-mono text-[10px] text-brand tabular-nums shrink-0">
                      {p.code}
                    </span>
                  </label>
                );
              })}
            </div>
          </section>

          {/* Off-screen on web, full A4 document sheets only when printing */}
          <div className="print-cards-hidden" aria-hidden="true">
            {sheetPages.map((pageCards, pageIndex) => (
              <div key={pageIndex} className="print-sheet">
                <div className={`a4-sheet ${sheetLayoutClass}`}>
                  {pageCards.map((p) => (
                    <div key={p.code} className="a4-card-slot">
                      <DigitalCardB2 participant={p} config={eventConfig} compact />
                    </div>
                  ))}
                </div>
              </div>
            ))}
          </div>
        </>
      )}
    </div>
  );
}
