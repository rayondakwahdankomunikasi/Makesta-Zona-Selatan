import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Html5Qrcode, Html5QrcodeSupportedFormats } from 'html5-qrcode';
import {
  AlertCircle,
  Camera,
  CameraOff,
  CheckCircle2,
  Keyboard,
  Search,
  Volume2,
  VolumeX,
  XCircle,
} from 'lucide-react';
import { toast } from 'sonner';
import { useMakesta, type ScanResult } from '../context/MakestaContext';
import { formatTimeShort, TOTAL_SESSIONS, type AttendanceMethod } from '../types/makesta';

interface KioskScanEntry {
  id: string;
  participantCode: string;
  participantName: string;
  method: AttendanceMethod;
  time: Date;
}

function playFeedbackTone(type: 'success' | 'warn' | 'error') {
  try {
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;
    const ctx = new AudioCtx();
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.connect(gain);
    gain.connect(ctx.destination);
    if (type === 'success') {
      osc.frequency.setValueAtTime(880, ctx.currentTime);
      osc.frequency.setValueAtTime(1180, ctx.currentTime + 0.08);
    } else if (type === 'warn') {
      osc.frequency.setValueAtTime(440, ctx.currentTime);
    } else {
      osc.frequency.setValueAtTime(220, ctx.currentTime);
    }
    gain.gain.setValueAtTime(0.08, ctx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.22);
    osc.start();
    osc.stop(ctx.currentTime + 0.24);
  } catch {
    // Ignore audio errors on restricted devices
  }
}

function speakFeedback(text: string, fallbackType: 'success' | 'warn' | 'error') {
  try {
    if (typeof window === 'undefined' || !('speechSynthesis' in window)) {
      playFeedbackTone(fallbackType);
      return;
    }
    const synth = window.speechSynthesis;
    synth.cancel();
    if (synth.paused) {
      synth.resume();
    }
    const utterance = new SpeechSynthesisUtterance(text);
    utterance.lang = 'id-ID';
    utterance.rate = 1.05;
    utterance.pitch = 1;
    utterance.volume = 1;
    const voices = synth.getVoices();
    const idVoice = voices.find((v) => v.lang.toLowerCase().startsWith('id'));
    if (idVoice) {
      utterance.voice = idVoice;
    }
    utterance.onerror = () => {
      playFeedbackTone(fallbackType);
    };
    synth.speak(utterance);
  } catch {
    playFeedbackTone(fallbackType);
  }
}

export function ScanQrPage() {
  const {
    isOperator,
    eventConfig,
    sessions,
    participants,
    participantAttendance,
    setActiveSession,
    recordAttendance,
  } = useMakesta();

  const [scannerActive, setScannerActive] = useState(false);
  const [scannerError, setScannerError] = useState('');
  const [soundEnabled, setSoundEnabled] = useState(true);
  const [manualInput, setManualInput] = useState('');
  const [lastResult, setLastResult] = useState<ScanResult | null>(null);
  const [isRecording, setIsRecording] = useState(false);
  const [kioskLogs, setKioskLogs] = useState<KioskScanEntry[]>([]);

  const scannerRef = useRef<Html5Qrcode | null>(null);
  const cooldownRef = useRef<Map<string, number>>(new Map());
  const processingRef = useRef(false);

  const activeSessionId = eventConfig.activeSessionId;

  const activeTargetLabel = useMemo(() => {
    const s = sessions.find((item) => item.id === activeSessionId);
    return s ? `Sesi ${s.id}: ${s.name}` : `Sesi ${activeSessionId}`;
  }, [sessions, activeSessionId]);

  useEffect(() => {
    if (typeof window === 'undefined' || !('speechSynthesis' in window)) return;
    const synth = window.speechSynthesis;
    const preloadVoices = () => {
      synth.getVoices();
    };
    preloadVoices();
    synth.addEventListener?.('voiceschanged', preloadVoices);
    return () => {
      synth.removeEventListener?.('voiceschanged', preloadVoices);
    };
  }, []);

  const processCode = useCallback(
    async (rawCode: string, method: AttendanceMethod) => {
      const trimmed = rawCode.trim();
      if (!trimmed || processingRef.current) return;

      const key = `${activeSessionId}:${trimmed.toUpperCase()}`;
      const now = Date.now();
      const lastScanTime = cooldownRef.current.get(key) || 0;
      if (method === 'qr' && now - lastScanTime < 2800) {
        return;
      }

      cooldownRef.current.set(key, now);
      processingRef.current = true;
      setIsRecording(true);
      try {
        const res = await recordAttendance(trimmed, activeSessionId, method);
        setLastResult(res);
        if (res.status === 'success' && res.participant && !isOperator) {
          setKioskLogs((prev) =>
            [
              {
                id: `${res.participant!.code}_${now}`,
                participantCode: res.participant!.code,
                participantName: res.participant!.name,
                method,
                time: new Date(),
              },
              ...prev,
            ].slice(0, 12)
          );
        }
        if (soundEnabled) {
          if (res.status === 'success') {
            speakFeedback('Berhasil', 'success');
          } else {
            speakFeedback('Sudah Absen', res.status === 'duplicate' ? 'warn' : 'error');
          }
        }
        if (res.status === 'success') toast.success(res.message);
        else if (res.status === 'duplicate') toast(res.message);
        else toast.error(res.message);
      } catch (err) {
        if (soundEnabled) {
          speakFeedback('Sudah Absen', 'error');
        }
        toast.error(err instanceof Error ? err.message : 'Gagal mencatat kehadiran.');
      } finally {
        processingRef.current = false;
        setIsRecording(false);
      }
    },
    [activeSessionId, recordAttendance, soundEnabled, isOperator]
  );

  useEffect(() => {
    if (!scannerActive) return;

    let stopped = false;
    const scanner = new Html5Qrcode('qr-reader', {
      verbose: false,
      formatsToSupport: [Html5QrcodeSupportedFormats.QR_CODE],
      useBarCodeDetectorIfSupported: true,
    });
    scannerRef.current = scanner;
    setScannerError('');

    scanner
      .start(
        { facingMode: 'environment' },
        {
          fps: 15,
          qrbox: (vw, vh) => {
            const side = Math.max(160, Math.round(Math.min(vw, vh) * 0.75));
            return { width: side, height: side };
          },
          disableFlip: false,
        },
        (decodedText) => {
          if (!stopped) void processCode(decodedText, 'qr');
        },
        () => {}
      )
      .catch((err: unknown) => {
        if (!stopped) {
          const msg = err instanceof Error ? err.message : String(err);
          setScannerError(
            msg.toLowerCase().includes('permission')
              ? 'Izin kamera ditolak. Aktifkan izin kamera pada browser atau gunakan input kode manual.'
              : 'Kamera tidak tersedia pada perangkat ini. Gunakan input kode manual di samping.'
          );
          setScannerActive(false);
        }
      });

    return () => {
      stopped = true;
      if (scannerRef.current) {
        const s = scannerRef.current;
        scannerRef.current = null;
        if (s.isScanning) {
          s.stop()
            .then(() => s.clear())
            .catch(() => {});
        }
      }
    };
  }, [scannerActive, processCode]);

  const quickSearchResults = useMemo(() => {
    if (!isOperator) return [];
    const q = manualInput.trim().toLowerCase();
    if (!q || q.length < 2) return [];
    return participants
      .filter(
        (p) =>
          p.name.toLowerCase().includes(q) ||
          p.code.toLowerCase().includes(q) ||
          p.origin.toLowerCase().includes(q)
      )
      .slice(0, 5);
  }, [isOperator, participants, manualInput]);

  const recentCheckIns = useMemo(() => {
    if (!isOperator) {
      return kioskLogs.map((entry) => ({
        id: entry.id,
        participantCode: entry.participantCode,
        method: entry.method,
        timestamp: entry.time,
        label: entry.participantName,
      }));
    }
    return participantAttendance
      .filter((a) => a.sessionId === activeSessionId)
      .sort((a, b) => {
        const ta =
          a.timestamp && typeof (a.timestamp as { toMillis?: () => number }).toMillis === 'function'
            ? (a.timestamp as { toMillis: () => number }).toMillis()
            : 0;
        const tb =
          b.timestamp && typeof (b.timestamp as { toMillis?: () => number }).toMillis === 'function'
            ? (b.timestamp as { toMillis: () => number }).toMillis()
            : 0;
        return tb - ta;
      })
      .slice(0, 12)
      .map((item) => {
        const person = participants.find((p) => p.code === item.participantCode);
        return {
          id: item.id,
          participantCode: item.participantCode,
          method: item.method,
          timestamp: item.timestamp,
          label: person?.name || item.participantCode,
        };
      });
  }, [isOperator, kioskLogs, participantAttendance, activeSessionId, participants]);

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-bold tracking-tight text-ink">
            Scan QR Absensi Peserta
          </h1>
          <p className="mt-1 text-sm text-ink-muted">
            Sesi aktif saat ini: <strong className="text-brand">{activeTargetLabel}</strong>
          </p>
        </div>

        <button
          type="button"
          onClick={() => setSoundEnabled((prev) => !prev)}
          className="inline-flex items-center gap-1.5 rounded-lg border border-line bg-surface px-3 py-2 text-xs font-medium text-ink hover:bg-surface-muted whitespace-nowrap shrink-0 cursor-pointer"
        >
          {soundEnabled ? (
            <Volume2 className="h-3.5 w-3.5 text-brand" />
          ) : (
            <VolumeX className="h-3.5 w-3.5 text-ink-muted" />
          )}
          {soundEnabled ? 'Suara Aktif' : 'Senyap'}
        </button>
      </div>

      {/* Session Selector Bar (editable by operator/admin, read-only status for public kiosk) */}
      <section className="rounded-xl border border-line bg-surface p-4">
        {isOperator ? (
          <>
            <p className="text-xs font-semibold text-ink-muted mb-2.5">
              Pilih sesi yang sedang menerima absensi QR (1–{TOTAL_SESSIONS}):
            </p>
            <div className="flex flex-wrap gap-1.5">
              {sessions.map((s) => {
                const active = s.id === activeSessionId;
                return (
                  <button
                    key={s.id}
                    type="button"
                    onClick={() => {
                      void setActiveSession(s.id).then(() =>
                        toast.success(`Target scan beralih ke Sesi ${s.id}: ${s.name}`)
                      );
                    }}
                    className={`rounded-lg px-3 py-1.5 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                      active
                        ? 'bg-brand text-white'
                        : 'bg-canvas border border-line text-ink hover:bg-surface-muted'
                    }`}
                  >
                    <span className="font-mono tabular-nums mr-1">{s.id}.</span>
                    {s.name}
                  </button>
                );
              })}
            </div>
          </>
        ) : (
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
            <span className="text-ink-muted">
              Arahkan kamera ke QR code pada Kartu Digital B1 peserta untuk mencatat kehadiran pada{' '}
              <strong className="text-brand">{activeTargetLabel}</strong>.
            </span>
            <span className="font-mono text-[11px] font-semibold text-brand tabular-nums">
              Sesi {activeSessionId}/{TOTAL_SESSIONS}
            </span>
          </div>
        )}
      </section>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-5">
        {/* Camera Scanner */}
        <section className="lg:col-span-3 rounded-xl border border-line bg-surface p-5 space-y-4">
          <div className="flex items-center justify-between gap-3">
            <h2 className="text-sm font-bold text-ink">Pemindai Kamera QR</h2>
            <button
              type="button"
              onClick={() => {
                if (!scannerActive && soundEnabled && 'speechSynthesis' in window) {
                  try {
                    const warmup = new SpeechSynthesisUtterance('');
                    warmup.volume = 0;
                    window.speechSynthesis.speak(warmup);
                  } catch {
                    // Ignore warmup errors
                  }
                }
                setScannerActive((prev) => !prev);
              }}
              className={`inline-flex items-center gap-1.5 rounded-lg px-4 py-2 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                scannerActive
                  ? 'border border-line bg-canvas text-ink hover:bg-surface-muted'
                  : 'bg-brand text-white hover:bg-brand-deep'
              }`}
            >
              {scannerActive ? (
                <>
                  <CameraOff className="h-3.5 w-3.5" />
                  Hentikan Kamera
                </>
              ) : (
                <>
                  <Camera className="h-3.5 w-3.5" />
                  Mulai Kamera
                </>
              )}
            </button>
          </div>

          <div className="relative overflow-hidden rounded-xl border border-line bg-canvas min-h-[280px] flex items-center justify-center">
            <div id="qr-reader" className={`w-full ${scannerActive ? 'block' : 'hidden'}`} />
            {!scannerActive && (
              <div className="p-8 text-center">
                <Camera className="mx-auto h-10 w-10 text-ink-muted/50" />
                <p className="mt-3 text-sm font-semibold text-ink">Kamera Belum Aktif</p>
                <p className="mt-1 max-w-xs mx-auto text-xs text-ink-muted leading-relaxed">
                  Tekan <strong>Mulai Kamera</strong> dan arahkan ke QR code pada Kartu Digital B1
                  peserta.
                </p>
                {scannerError && (
                  <p className="mt-3 rounded-lg bg-red-50 px-3 py-2 text-xs text-danger">
                    {scannerError}
                  </p>
                )}
              </div>
            )}
          </div>

          {lastResult && (
            <div
              className={`rounded-xl border p-4 flex items-start gap-3 ${
                lastResult.status === 'success'
                  ? 'border-leaf/40 bg-brand-soft text-brand-deep'
                  : lastResult.status === 'duplicate'
                    ? 'border-gold/50 bg-amber-50 text-amber-900'
                    : 'border-danger/30 bg-red-50 text-danger'
              }`}
            >
              {lastResult.status === 'success' ? (
                <CheckCircle2 className="h-5 w-5 shrink-0 mt-0.5 text-leaf" />
              ) : lastResult.status === 'duplicate' ? (
                <AlertCircle className="h-5 w-5 shrink-0 mt-0.5 text-amber-600" />
              ) : (
                <XCircle className="h-5 w-5 shrink-0 mt-0.5 text-danger" />
              )}
              <div className="min-w-0">
                <p className="text-sm font-bold">
                  {lastResult.status === 'success'
                    ? 'Absensi Berhasil'
                    : lastResult.status === 'duplicate'
                      ? 'Sudah Tercatat Hadir'
                      : 'Kode Tidak Ditemukan'}
                </p>
                <p className="mt-0.5 text-xs leading-relaxed">{lastResult.message}</p>
                {lastResult.participant && (
                  <p className="mt-1 font-mono text-[11px] opacity-80 tabular-nums">
                    {lastResult.participant.code} · {lastResult.participant.origin || '—'}
                  </p>
                )}
              </div>
            </div>
          )}
        </section>

        {/* Manual Input + Recent Logs */}
        <div className="lg:col-span-2 space-y-6">
          <section className="rounded-xl border border-line bg-surface p-5 space-y-3">
            <div className="flex items-center gap-2">
              <Keyboard className="h-4 w-4 text-brand" />
              <h2 className="text-sm font-bold text-ink">
                {isOperator ? 'Input Manual / Cari Cepat' : 'Input Kode Kartu Manual'}
              </h2>
            </div>

            <form
              onSubmit={(e) => {
                e.preventDefault();
                if (!manualInput.trim()) return;
                void processCode(manualInput, 'manual').then(() => setManualInput(''));
              }}
              className="flex gap-2"
            >
              <div className="relative flex-1">
                <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-ink-muted" />
                <input
                  type="text"
                  value={manualInput}
                  onChange={(e) => setManualInput(e.target.value)}
                  placeholder={
                    isOperator ? 'Ketik kode MKS-... atau nama' : 'Ketik kode MKS-XXXXXX'
                  }
                  className="w-full rounded-lg border border-line bg-canvas py-2 pl-8 pr-3 text-xs text-ink focus:border-brand focus:outline-none"
                />
              </div>
              <button
                type="submit"
                disabled={isRecording || !manualInput.trim()}
                className="rounded-lg bg-brand px-4 py-2 text-xs font-semibold text-white hover:bg-brand-deep disabled:opacity-50 whitespace-nowrap shrink-0 cursor-pointer"
              >
                Catat
              </button>
            </form>

            {quickSearchResults.length > 0 && (
              <div className="divide-y divide-line rounded-lg border border-line bg-canvas">
                {quickSearchResults.map((p) => (
                  <div
                    key={p.code}
                    className="flex items-center justify-between gap-2 px-3 py-2 text-xs"
                  >
                    <div className="min-w-0">
                      <p className="font-semibold text-ink truncate">{p.name}</p>
                      <p className="font-mono text-[11px] text-ink-muted tabular-nums">
                        {p.code} · {p.origin || '—'}
                      </p>
                    </div>
                    <button
                      type="button"
                      disabled={isRecording}
                      onClick={() => {
                        void processCode(p.code, 'manual').then(() => setManualInput(''));
                      }}
                      className="rounded-md bg-brand px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-brand-deep shrink-0 cursor-pointer"
                    >
                      Hadir
                    </button>
                  </div>
                ))}
              </div>
            )}
          </section>

          <section className="rounded-xl border border-line bg-surface p-5">
            <div className="flex items-center justify-between gap-2">
              <h2 className="text-sm font-bold text-ink">
                {isOperator ? 'Riwayat Scan Terbaru' : 'Riwayat Scan Perangkat Ini'}
              </h2>
              <span className="font-mono text-[11px] text-ink-muted tabular-nums">
                {recentCheckIns.length} ditampilkan
              </span>
            </div>

            {recentCheckIns.length === 0 ? (
              <p className="mt-4 text-xs text-ink-muted">
                {isOperator
                  ? `Belum ada catatan hadir pada ${activeTargetLabel}.`
                  : 'Scan QR kartu peserta atau masukkan kode MKS-XXXXXX untuk mencatat kehadiran.'}
              </p>
            ) : (
              <div className="mt-3 divide-y divide-line">
                {recentCheckIns.map((item) => (
                  <div
                    key={item.id}
                    className="flex items-center justify-between gap-3 py-2.5 text-xs"
                  >
                    <div className="min-w-0">
                      <p className="font-semibold text-ink truncate">{item.label}</p>
                      <p className="font-mono text-[11px] text-ink-muted tabular-nums">
                        {item.participantCode} · {item.method === 'qr' ? 'QR' : 'Manual'}
                      </p>
                    </div>
                    <span className="font-mono text-[11px] text-brand tabular-nums shrink-0">
                      {formatTimeShort(item.timestamp)}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </section>
        </div>
      </div>
    </div>
  );
}
