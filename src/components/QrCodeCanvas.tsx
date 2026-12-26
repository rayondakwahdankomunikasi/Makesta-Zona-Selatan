import { useEffect, useRef } from 'react';
import QRCode from 'qrcode';

interface QrCodeCanvasProps {
  value: string;
  size?: number;
  margin?: number;
  className?: string;
}

export function QrCodeCanvas({
  value,
  size = 240,
  margin = 2,
  className = '',
}: QrCodeCanvasProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    const el = canvasRef.current;
    if (!el || !value) return;
    QRCode.toCanvas(
      el,
      value,
      {
        width: size,
        margin,
        color: {
          dark: '#000000',
          light: '#ffffff',
        },
        errorCorrectionLevel: 'M',
      },
      (err) => {
        if (err) console.error('QR generation failed:', err);
      }
    );
  }, [value, size, margin]);

  return (
    <canvas
      ref={canvasRef}
      width={size}
      height={size}
      className={className}
      style={{ imageRendering: 'pixelated' }}
      aria-label={`Kode QR untuk ${value}`}
    />
  );
}
