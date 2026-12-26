import QRCode from 'qrcode';
import { CARD_TEMPLATE_IPNU, CARD_TEMPLATE_IPPNU } from '../components/DigitalCardB2';
import type { EventConfig, Participant } from '../types/makesta';

function wrapText(
  ctx: CanvasRenderingContext2D,
  text: string,
  maxWidth: number,
  maxLines = 2
): string[] {
  const words = text.trim().split(/\s+/);
  const lines: string[] = [];
  let current = '';
  for (const word of words) {
    const test = current ? `${current} ${word}` : word;
    if (ctx.measureText(test).width > maxWidth && current) {
      lines.push(current);
      current = word;
      if (lines.length === maxLines - 1) break;
    } else {
      current = test;
    }
  }
  if (current) {
    const usedCount = lines.join(' ').split(/\s+/).filter(Boolean).length;
    const remaining = words.slice(usedCount).join(' ');
    let last = remaining || current;
    while (ctx.measureText(last).width > maxWidth && last.length > 4) {
      last = `${last.slice(0, -2)}…`;
    }
    lines.push(last);
  }
  return lines.slice(0, maxLines);
}

function loadImage(src: string): Promise<HTMLImageElement | null> {
  return new Promise((resolve) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => resolve(img);
    img.onerror = () => resolve(null);
    img.src = src;
  });
}

function drawRoundedRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number
) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.lineTo(x + w - r, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + r);
  ctx.lineTo(x + w, y + h - r);
  ctx.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
  ctx.lineTo(x + r, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - r);
  ctx.lineTo(x, y + r);
  ctx.quadraticCurveTo(x, y, x + r, y);
  ctx.closePath();
}

function drawTopRoundedRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number
) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.lineTo(x + w - r, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + r);
  ctx.lineTo(x + w, y + h);
  ctx.lineTo(x, y + h);
  ctx.lineTo(x, y + r);
  ctx.quadraticCurveTo(x, y, x + r, y);
  ctx.closePath();
}

export type ExportImageFormat = 'png' | 'jpg';

function triggerDownload(canvas: HTMLCanvasElement, filename: string, format: ExportImageFormat) {
  const mime = format === 'jpg' ? 'image/jpeg' : 'image/png';
  const dataUrl = format === 'jpg' ? canvas.toDataURL(mime, 0.95) : canvas.toDataURL(mime);
  const link = document.createElement('a');
  link.download = `${filename}.${format}`;
  link.href = dataUrl;
  link.click();
}

/**
 * Ekspor ID Card peserta ukuran B1 (insert 5,5 x 8,5 cm / 55 x 85 mm) ke PNG / JPG resolusi tinggi
 * (1100 x 1700 px ≈ 508 DPI saat dicetak 5,5 x 8,5 cm).
 */
export async function downloadDigitalCard(
  participant: Participant,
  config: EventConfig,
  format: ExportImageFormat = 'png'
): Promise<void> {
  const W = 1100;
  const H = 1700; // Exact 5.5 : 8.5 (B1 insert 55 x 85 mm) ratio
  const canvas = document.createElement('canvas');
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext('2d');
  if (!ctx) return;

  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, W, H);

  const templateSrc = participant.gender === 'P' ? CARD_TEMPLATE_IPPNU : CARD_TEMPLATE_IPNU;
  const bgImg = await loadImage(templateSrc);

  if (bgImg && bgImg.naturalWidth > 0 && bgImg.naturalHeight > 0) {
    const targetRatio = W / H;
    const imgRatio = bgImg.naturalWidth / bgImg.naturalHeight;
    let sx = 0;
    let sy = 0;
    let sw = bgImg.naturalWidth;
    let sh = bgImg.naturalHeight;

    if (imgRatio > targetRatio) {
      sw = bgImg.naturalHeight * targetRatio;
      sx = (bgImg.naturalWidth - sw) / 2;
    } else if (imgRatio < targetRatio) {
      sh = bgImg.naturalWidth / targetRatio;
      sy = (bgImg.naturalHeight - sh) / 2;
    }
    ctx.drawImage(bgImg, sx, sy, sw, sh, 0, 0, W, H);
  } else {
    const fallbackGrad = ctx.createLinearGradient(0, 0, W, H);
    fallbackGrad.addColorStop(0, '#f384c8');
    fallbackGrad.addColorStop(1, '#79a4f7');
    ctx.fillStyle = fallbackGrad;
    ctx.fillRect(0, 0, W, H);
  }

  // Solid lavender overlay band covering baked-in placeholder area (y: 81.65% -> 96.75%)
  const bandY = Math.round(H * 0.8165);
  const bandH = Math.round(H * 0.151);
  const bandGrad = ctx.createLinearGradient(0, bandY, W, bandY);
  bandGrad.addColorStop(0, '#9fb0ec');
  bandGrad.addColorStop(0.5, '#b1a6e3');
  bandGrad.addColorStop(1, '#c3a0d9');

  ctx.save();
  drawTopRoundedRect(ctx, 0, bandY, W, bandH, 26);
  ctx.fillStyle = bandGrad;
  ctx.fill();
  ctx.restore();

  // Left identity text (Name, Origin/PAC, Code)
  const textX = Math.round(W * 0.09);
  const maxTextW = Math.round(W * 0.56);
  ctx.fillStyle = '#ffffff';
  ctx.textAlign = 'left';
  ctx.textBaseline = 'top';

  const upperName = participant.name.trim().toUpperCase();
  const nameFontSize = upperName.length > 22 ? 38 : upperName.length > 16 ? 42 : 46;
  ctx.font = `800 ${nameFontSize}px "Sora", "Plus Jakarta Sans", sans-serif`;
  const nameLines = wrapText(ctx, upperName, maxTextW, 2);

  let textY = bandY + Math.round(bandH * 0.11);
  for (const line of nameLines) {
    ctx.fillText(line, textX, textY);
    textY += Math.round(nameFontSize * 1.08);
  }

  const originText = (participant.origin || config.location || 'ZONA SELATAN')
    .trim()
    .toUpperCase();
  ctx.font = '700 30px "Plus Jakarta Sans", sans-serif';
  let displayOrigin = originText;
  while (ctx.measureText(displayOrigin).width > maxTextW && displayOrigin.length > 4) {
    displayOrigin = `${displayOrigin.slice(0, -2)}…`;
  }
  ctx.fillText(displayOrigin, textX, textY + 6);

  ctx.font = '700 36px "JetBrains Mono", monospace';
  ctx.fillText(participant.code, textX, bandY + bandH - 58);

  // Right QR Box pinned to exact template frame coordinates (248 x 242 in 1100 x 1700)
  // QR itself fills ~82% centered inside the box so it sits completely intact with crisp white border
  const qrBoxX = Math.round(W * 0.6965);
  const qrBoxY = Math.round(H * 0.8212);
  const qrBoxW = Math.round(W * 0.2251);
  const qrBoxH = Math.round(H * 0.1424);

  ctx.save();
  drawRoundedRect(ctx, qrBoxX, qrBoxY, qrBoxW, qrBoxH, 20);
  ctx.fillStyle = '#ffffff';
  ctx.fill();
  ctx.lineWidth = 5;
  ctx.strokeStyle = '#c072cf';
  ctx.stroke();
  ctx.restore();

  const innerSize = Math.round(Math.min(qrBoxW, qrBoxH) * 0.82);
  const qrCanvas = document.createElement('canvas');
  await QRCode.toCanvas(qrCanvas, participant.code, {
    width: innerSize,
    margin: 1,
    color: { dark: '#000000', light: '#ffffff' },
    errorCorrectionLevel: 'M',
  });
  ctx.save();
  ctx.imageSmoothingEnabled = false;
  ctx.drawImage(
    qrCanvas,
    qrBoxX + Math.round((qrBoxW - innerSize) / 2),
    qrBoxY + Math.round((qrBoxH - innerSize) / 2),
    innerSize,
    innerSize
  );
  ctx.restore();

  triggerDownload(canvas, `kartu-b1-${participant.code}`, format);
}

export async function downloadDigitalCardPng(
  participant: Participant,
  config: EventConfig,
  _attendedCount?: number
): Promise<void> {
  return downloadDigitalCard(participant, config, 'png');
}

/**
 * Ekspor Stiker QR Code peserta ke PNG / JPG resolusi tinggi (900 x 1120 px).
 */
export async function downloadQrSticker(
  participant: Participant,
  config: EventConfig,
  format: ExportImageFormat = 'png'
): Promise<void> {
  const W = 900;
  const H = 1120;
  const canvas = document.createElement('canvas');
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext('2d');
  if (!ctx) return;

  // Solid white background (required for crisp JPG & scanner readability)
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, W, H);

  // Subtle card frame
  const pad = 28;
  const cardX = pad;
  const cardY = pad;
  const cardW = W - pad * 2;
  const cardH = H - pad * 2;

  ctx.save();
  drawRoundedRect(ctx, cardX, cardY, cardW, cardH, 32);
  ctx.fillStyle = '#ffffff';
  ctx.fill();
  ctx.lineWidth = 4;
  ctx.strokeStyle = '#e2d8f0';
  ctx.stroke();
  ctx.clip();

  // Top pink-to-blue gradient accent bar
  const topGrad = ctx.createLinearGradient(cardX, cardY, cardX + cardW, cardY);
  topGrad.addColorStop(0, '#de6eb8');
  topGrad.addColorStop(0.5, '#a577da');
  topGrad.addColorStop(1, '#4c82e8');
  ctx.fillStyle = topGrad;
  ctx.fillRect(cardX, cardY, cardW, 20);
  ctx.restore();

  // Header label
  const orgLabel = participant.gender === 'P' ? 'IPPNU' : 'IPNU';
  const titleText = `${orgLabel} · ${(config.eventTitle || 'MAKESTA ZONA SELATAN').toUpperCase()}`;
  ctx.fillStyle = '#7a49c4';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'top';
  ctx.font = '700 24px "Plus Jakarta Sans", sans-serif';
  let displayTitle = titleText;
  while (ctx.measureText(displayTitle).width > cardW - 72 && displayTitle.length > 8) {
    displayTitle = `${displayTitle.slice(0, -2)}…`;
  }
  ctx.fillText(displayTitle, W / 2, cardY + 56);

  // Crisp QR code with generous quiet zone for fast scanning
  const qrBoxSize = 590;
  const qrBoxX = Math.round((W - qrBoxSize) / 2);
  const qrBoxY = cardY + 118;

  ctx.save();
  drawRoundedRect(ctx, qrBoxX, qrBoxY, qrBoxSize, qrBoxSize, 24);
  ctx.fillStyle = '#ffffff';
  ctx.fill();
  ctx.lineWidth = 3;
  ctx.strokeStyle = '#f0e9f8';
  ctx.stroke();
  ctx.restore();

  const qrSize = 540;
  const qrCanvas = document.createElement('canvas');
  await QRCode.toCanvas(qrCanvas, participant.code, {
    width: qrSize,
    margin: 2,
    color: { dark: '#000000', light: '#ffffff' },
    errorCorrectionLevel: 'M',
  });
  ctx.save();
  ctx.imageSmoothingEnabled = false;
  ctx.drawImage(
    qrCanvas,
    qrBoxX + Math.round((qrBoxSize - qrSize) / 2),
    qrBoxY + Math.round((qrBoxSize - qrSize) / 2),
    qrSize,
    qrSize
  );
  ctx.restore();

  // Unique code
  ctx.fillStyle = '#532c96';
  ctx.font = '800 50px "JetBrains Mono", monospace';
  ctx.fillText(participant.code, W / 2, qrBoxY + qrBoxSize + 36);

  // Participant name (up to 2 lines)
  const nameMaxW = cardW - 88;
  ctx.fillStyle = '#221b3b';
  const cleanName = participant.name.trim();
  const nameFontSize = cleanName.length > 26 ? 34 : 40;
  ctx.font = `700 ${nameFontSize}px "Sora", "Plus Jakarta Sans", sans-serif`;
  const lines = wrapText(ctx, cleanName, nameMaxW, 2);
  let y = qrBoxY + qrBoxSize + 114;
  for (const line of lines) {
    ctx.fillText(line, W / 2, y);
    y += Math.round(nameFontSize * 1.18);
  }

  // Origin / PAC
  const originText = (participant.origin || config.location || '—').trim();
  ctx.fillStyle = '#5d547a';
  ctx.font = '600 28px "Plus Jakarta Sans", sans-serif';
  let displayOrigin = originText;
  while (ctx.measureText(displayOrigin).width > nameMaxW && displayOrigin.length > 4) {
    displayOrigin = `${displayOrigin.slice(0, -2)}…`;
  }
  ctx.fillText(displayOrigin, W / 2, y + 10);

  triggerDownload(canvas, `stiker-qr-${participant.code}`, format);
}
