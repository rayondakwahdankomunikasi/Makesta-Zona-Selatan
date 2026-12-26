import { useMemo, useState } from 'react';
import { Printer } from 'lucide-react';
import { DigitalCardB2 } from '../components/DigitalCardB2';
import { useMakesta } from '../context/MakestaContext';

export function CetakKartuPage() {
  const { user, isOperator, eventConfig, participants } = useMakesta();
  const [genderFilter, setGenderFilter] = useState<'semua' | 'L' | 'P'>('semua');
  const [selectedCodes, setSelectedCodes] = useState<Set<string>>(new Set());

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
          Silakan masuk sebagai Admin atau Operator untuk mencetak kartu peserta digital B1.
        </p>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div className="no-print flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-bold tracking-tight text-ink">
            Cetak Kartu Digital B1
          </h1>
          <p className="mt-1 text-xs text-ink-muted tabular-nums">
            {selectedCodes.size > 0
              ? `${cardsToPrint.length} kartu B1 (5,5 × 8,5 cm) dipilih untuk cetak A4`
              : `${visibleList.length} kartu peserta ukuran B1 (5,5 × 8,5 cm) siap cetak — 3 kartu per baris di kertas A4`}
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
        <div className="grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-3 print-card-grid">
          {cardsToPrint.map((p) => (
            <div key={p.code} className="relative">
              <DigitalCardB2 participant={p} config={eventConfig} compact />
            </div>
          ))}
        </div>
      )}

      {visibleList.length > 0 && (
        <section className="no-print rounded-xl border border-line bg-surface p-5">
          <h2 className="text-sm font-bold text-ink">Pilih Kartu Tertentu (Opsional)</h2>
          <p className="mt-0.5 text-xs text-ink-muted">
            Kosongkan pilihan untuk mencetak semua kartu yang sesuai filter.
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
      )}
    </div>
  );
}
