import { useMemo, useState } from 'react';
import { Download, Printer } from 'lucide-react';
import { toast } from 'sonner';
import { QrCodeCanvas } from '../components/QrCodeCanvas';
import { useMakesta } from '../context/MakestaContext';
import { downloadQrSticker, type ExportImageFormat } from '../lib/cardExport';
import type { Participant } from '../types/makesta';

export function CetakQrPage() {
  const { user, isOperator, eventConfig, participants } = useMakesta();
  const [genderFilter, setGenderFilter] = useState<'semua' | 'L' | 'P'>('semua');
  const [selectedCodes, setSelectedCodes] = useState<Set<string>>(new Set());
  const [downloadingKey, setDownloadingKey] = useState<string | null>(null);

  async function handleDownloadSticker(p: Participant, format: ExportImageFormat) {
    const key = `${p.code}_${format}`;
    setDownloadingKey(key);
    try {
      await downloadQrSticker(p, eventConfig, format);
      toast.success(`Stiker QR ${p.code} berhasil diunduh (${format.toUpperCase()}).`);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Gagal mengunduh stiker QR.');
    } finally {
      setDownloadingKey(null);
    }
  }

  const visibleList = useMemo(
    () => participants.filter((p) => genderFilter === 'semua' || p.gender === genderFilter),
    [participants, genderFilter]
  );

  const itemsToPrint = useMemo(
    () =>
      selectedCodes.size > 0
        ? visibleList.filter((p) => selectedCodes.has(p.code))
        : visibleList,
    [visibleList, selectedCodes]
  );

  function toggleCode(code: string) {
    setSelectedCodes((prev) => {
      const next = new Set(prev);
      if (next.has(code)) next.delete(code);
      else next.add(code);
      return next;
    });
  }

  if (!user || !isOperator) {
    return (
      <div className="mx-auto max-w-md rounded-xl border border-line bg-surface p-6 text-center">
        <h1 className="text-lg font-bold text-ink">Akses Terbatas</h1>
        <p className="mt-2 text-sm text-ink-muted">
          Silakan masuk sebagai Admin atau Operator untuk mencetak QR code peserta.
        </p>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div className="no-print flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-bold tracking-tight text-ink">
            Cetak QR Code Peserta
          </h1>
          <p className="mt-1 text-xs text-ink-muted tabular-nums">
            {selectedCodes.size > 0
              ? `${itemsToPrint.length} QR dipilih`
              : `${visibleList.length} QR siap cetak (format stiker/grid A4)`}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <select
            value={genderFilter}
            onChange={(e) => {
              setGenderFilter(e.target.value as 'semua' | 'L' | 'P');
              setSelectedCodes(new Set());
            }}
            className="rounded-lg border border-line bg-surface px-3 py-2 text-xs text-ink focus:border-brand focus:outline-none"
            aria-label="Filter cetak QR"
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
            disabled={itemsToPrint.length === 0}
            onClick={() => window.print()}
            className="inline-flex items-center gap-1.5 rounded-lg bg-brand px-4 py-2 text-xs font-semibold text-white hover:bg-brand-deep disabled:opacity-50 whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Printer className="h-3.5 w-3.5" />
            Cetak QR ({itemsToPrint.length})
          </button>
        </div>
      </div>

      {visibleList.length === 0 ? (
        <div className="rounded-xl border border-dashed border-line bg-surface p-10 text-center">
          <h2 className="text-sm font-bold text-ink">Belum ada data untuk dicetak</h2>
          <p className="mt-1 text-xs text-ink-muted">
            Tambahkan peserta pada halaman Input Data terlebih dahulu.
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-4 print-qr-grid">
          {itemsToPrint.map((p) => {
            const checked = selectedCodes.has(p.code);
            return (
              <div
                key={p.code}
                onClick={() => toggleCode(p.code)}
                className={`rounded-xl border bg-surface p-4 text-center print-break-inside-avoid cursor-pointer transition-colors ${
                  checked ? 'border-brand ring-1 ring-brand' : 'border-line hover:border-brand/50'
                }`}
              >
                <p className="text-[10px] font-semibold tracking-wider text-brand uppercase truncate">
                  {p.gender === 'L' ? 'IPNU' : 'IPPNU'} · {eventConfig.eventTitle}
                </p>
                <div className="mt-2.5 flex justify-center">
                  <QrCodeCanvas value={p.code} size={124} />
                </div>
                <p className="mt-2 font-mono text-xs font-bold text-brand-deep tabular-nums">
                  {p.code}
                </p>
                <p className="mt-1 text-xs font-semibold text-ink truncate">{p.name}</p>
                <p className="text-[10px] text-ink-muted truncate">{p.origin || '—'}</p>
                <div className="no-print mt-3 flex items-center gap-1.5">
                  <button
                    type="button"
                    disabled={downloadingKey !== null}
                    onClick={(e) => {
                      e.stopPropagation();
                      void handleDownloadSticker(p, 'png');
                    }}
                    className="inline-flex flex-1 items-center justify-center gap-1 rounded-md border border-line bg-canvas px-2 py-1 text-[11px] font-semibold text-ink hover:bg-surface-muted disabled:opacity-50 cursor-pointer"
                  >
                    <Download className="h-3 w-3 text-brand" />
                    PNG
                  </button>
                  <button
                    type="button"
                    disabled={downloadingKey !== null}
                    onClick={(e) => {
                      e.stopPropagation();
                      void handleDownloadSticker(p, 'jpg');
                    }}
                    className="inline-flex flex-1 items-center justify-center gap-1 rounded-md border border-line bg-canvas px-2 py-1 text-[11px] font-semibold text-ink hover:bg-surface-muted disabled:opacity-50 cursor-pointer"
                  >
                    <Download className="h-3 w-3 text-leaf" />
                    JPG
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
