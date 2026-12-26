import { useState } from 'react';
import { Eye, EyeOff, KeyRound, LogIn, X } from 'lucide-react';
import { toast } from 'sonner';
import { formatAuthError, useMakesta } from '../context/MakestaContext';

interface AuthFormProps {
  onSuccess?: () => void;
  compact?: boolean;
}

export function AuthForm({ onSuccess, compact = false }: AuthFormProps) {
  const { signInWithUsername } = useMakesta();
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setErrorMsg('');
    setSubmitting(true);
    try {
      await signInWithUsername(username, password);
      toast.success(`Selamat datang, ${username.trim().toLowerCase()}.`);
      onSuccess?.();
    } catch (err) {
      setErrorMsg(formatAuthError(err));
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <form onSubmit={handleSubmit} className={compact ? 'space-y-3.5' : 'space-y-4'}>
      <div>
        <label className="text-xs font-semibold text-ink-muted">Username</label>
        <input
          required
          minLength={3}
          maxLength={40}
          autoComplete="username"
          value={username}
          onChange={(e) => setUsername(e.target.value)}
          placeholder="admin"
          className="mt-1 w-full rounded-lg border border-line bg-canvas px-3 py-2 text-sm text-ink focus:border-brand focus:outline-none"
        />
      </div>

      <div>
        <label className="text-xs font-semibold text-ink-muted">Password</label>
        <div className="relative mt-1">
          <input
            required
            minLength={6}
            type={showPassword ? 'text' : 'password'}
            autoComplete="current-password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            placeholder="Masukkan password"
            className="w-full rounded-lg border border-line bg-canvas py-2 pl-3 pr-10 text-sm text-ink focus:border-brand focus:outline-none"
          />
          <button
            type="button"
            onClick={() => setShowPassword((prev) => !prev)}
            aria-label={showPassword ? 'Sembunyikan password' : 'Lihat password'}
            className="absolute right-2.5 top-1/2 -translate-y-1/2 text-ink-muted hover:text-ink cursor-pointer"
          >
            {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
          </button>
        </div>
      </div>

      {errorMsg && (
        <div className="rounded-lg border border-danger/30 bg-red-50 px-3 py-2.5 text-xs text-danger leading-relaxed">
          {errorMsg}
        </div>
      )}

      <button
        type="submit"
        disabled={submitting}
        className="w-full inline-flex items-center justify-center gap-2 rounded-lg bg-brand px-4 py-2.5 text-sm font-semibold text-white hover:bg-brand-deep disabled:opacity-50 transition-colors cursor-pointer"
      >
        <LogIn className="h-4 w-4" />
        {submitting ? 'Memeriksa...' : 'Masuk'}
      </button>

      <p className="text-[11px] text-ink-muted text-center leading-relaxed">
        Akun admin baru hanya dapat didaftarkan oleh admin yang sudah terdaftar.
      </p>
    </form>
  );
}

export function LoginModal({ open, onClose }: { open: boolean; onClose: () => void }) {
  if (!open) return null;

  return (
    <div
      role="dialog"
      aria-modal="true"
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/45 p-4"
    >
      <div className="w-full max-w-sm rounded-xl border border-line bg-surface p-6 space-y-4">
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-brand-soft text-brand">
              <KeyRound className="h-4 w-4" />
            </div>
            <div>
              <h2 className="text-base font-bold text-ink">Masuk Admin</h2>
              <p className="text-[11px] text-ink-muted">Gunakan username dan password Anda</p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Tutup dialog login"
            className="rounded-md p-1 text-ink-muted hover:bg-surface-muted cursor-pointer"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <AuthForm onSuccess={onClose} compact />
      </div>
    </div>
  );
}
