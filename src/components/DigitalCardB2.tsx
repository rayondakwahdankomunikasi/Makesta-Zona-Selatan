import { QrCodeCanvas } from './QrCodeCanvas';
import type { EventConfig, Participant } from '../types/makesta';

export const CARD_TEMPLATE_IPNU =
  '/assets/aistudio/1_20261227_023644_0000_feafd5ff.png';
export const CARD_TEMPLATE_IPPNU =
  '/assets/aistudio/2_20261227_023644_0001_edd7fa39.png';

interface DigitalCardProps {
  participant: Participant;
  config?: EventConfig;
  attendedCount?: number;
  compact?: boolean;
}

/**
 * Kartu Peserta ID Card ukuran B1 (insert 5,5 x 8,5 cm / 55 x 85 mm, potret).
 * Menggunakan template resmi IPNU (L) & IPPNU (P) dengan overlay dinamis
 * nama, asal PAC/sekolah, kode kartu, dan QR code utuh di dalam kotak yang tersedia.
 */
export function DigitalCardB2({
  participant,
  config,
  compact = false,
}: DigitalCardProps) {
  const templateSrc = participant.gender === 'P' ? CARD_TEMPLATE_IPPNU : CARD_TEMPLATE_IPNU;
  const originText = participant.origin || config?.location || 'Zona Selatan';

  return (
    <article
      className={`relative overflow-hidden bg-white select-none print-break-inside-avoid print-card-b1 aspect-[55/85] ${
        compact
          ? 'w-full rounded-md border border-line/70 shadow-xs'
          : 'w-full max-w-[330px] mx-auto rounded-lg border border-line shadow-sm'
      }`}
    >
      {/* Template artwork (2399 x 3765 — potret B1) */}
      <img
        src={templateSrc}
        alt={`ID Card ${participant.gender === 'P' ? 'IPPNU' : 'IPNU'} - ${participant.name}`}
        className="block h-full w-full object-cover"
      />

      {/* Solid lavender overlay band matching exact template coordinates (y: 81.65% -> 96.75%) */}
      <div
        className="absolute inset-x-0 flex items-center"
        style={{
          top: '81.65%',
          height: '15.1%',
          borderTopLeftRadius: '10px',
          borderTopRightRadius: '10px',
          background: 'linear-gradient(90deg, #9fb0ec 0%, #b1a6e3 50%, #c3a0d9 100%)',
        }}
      >
        {/* Left Identity Block: Name, Origin/PAC, Code */}
        <div
          className="flex h-full flex-col justify-between text-left text-white"
          style={{
            width: '66%',
            paddingLeft: '9%',
            paddingRight: '3%',
            paddingTop: compact ? '4%' : '5%',
            paddingBottom: compact ? '3.5%' : '4.5%',
          }}
        >
          <div className="min-w-0">
            <h4
              className={`font-display font-extrabold uppercase tracking-tight text-white leading-[1.08] break-words line-clamp-2 ${
                compact ? 'text-[9px] sm:text-[10px]' : 'text-[13.5px]'
              }`}
              title={participant.name}
            >
              {participant.name}
            </h4>
            <p
              className={`mt-0.5 font-bold uppercase tracking-wide text-white/95 leading-tight truncate ${
                compact ? 'text-[7.5px] sm:text-[8.5px]' : 'text-[10.5px]'
              }`}
              title={originText}
            >
              {originText}
            </p>
          </div>

          <p
            className={`font-mono font-extrabold tracking-wider text-white tabular-nums truncate ${
              compact ? 'text-[8px] sm:text-[9px]' : 'text-[12px]'
            }`}
          >
            {participant.code}
          </p>
        </div>
      </div>

      {/* Right QR Code Frame pinned to exact template box coordinates.
          Inner QR occupies ~80% of the white box so the entire QR sits cleanly inside
          with clear white breathing room (quiet zone) around all 4 sides. */}
      <div
        className="absolute flex items-center justify-center bg-white overflow-hidden"
        style={{
          left: '69.65%',
          top: '82.12%',
          width: '22.51%',
          height: '14.24%',
          borderRadius: compact ? '6px' : '10px',
          border: compact ? '1px solid #c072cf' : '2px solid #c072cf',
          padding: compact ? '4px' : '7px',
        }}
      >
        <div className="flex h-full w-full items-center justify-center">
          <QrCodeCanvas
            value={participant.code}
            size={360}
            margin={1}
            className="block max-h-full max-w-full h-full w-full object-contain"
          />
        </div>
      </div>
    </article>
  );
}

export const DigitalCardB1 = DigitalCardB2;
