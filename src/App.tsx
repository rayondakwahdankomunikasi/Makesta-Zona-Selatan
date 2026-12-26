import { useEffect, useState } from 'react';
import { LogIn, LogOut, Menu, X } from 'lucide-react';
import { Toaster, toast } from 'sonner';
import { BrandMark } from './components/BrandMark';
import { ErrorBoundary } from './components/ErrorBoundary';
import { LoginModal } from './components/LoginModal';
import { MakestaProvider, useMakesta } from './context/MakestaContext';
import { CetakKartuPage } from './pages/CetakKartuPage';
import { CetakQrPage } from './pages/CetakQrPage';
import { DashboardPage } from './pages/DashboardPage';
import { InputDataPage } from './pages/InputDataPage';
import { KartuPage } from './pages/KartuPage';
import { ScanQrPage } from './pages/ScanQrPage';

const PUBLIC_NAV_ITEMS = [
  { path: '/', label: 'Dashboard' },
  { path: '/scan', label: 'Scan QR' },
  { path: '/kartu', label: 'Cari Kartu' },
];

const ADMIN_NAV_ITEMS = [
  { path: '/', label: 'Dashboard' },
  { path: '/scan', label: 'Scan QR' },
  { path: '/kartu', label: 'Cari Kartu' },
  { path: '/cetak-kartu', label: 'Cetak Kartu' },
  { path: '/input', label: 'Input Data' },
];

function getInitialPath(): string {
  const hash = window.location.hash.replace(/^#/, '');
  if (hash && hash.startsWith('/')) return hash;
  return '/';
}

function AppShell() {
  const { user, isAdmin, isOperator, eventConfig, signOutUser } = useMakesta();
  const [route, setRoute] = useState<string>(getInitialPath);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [loginOpen, setLoginOpen] = useState(false);

  const navItems = isAdmin ? ADMIN_NAV_ITEMS : isOperator ? PUBLIC_NAV_ITEMS : PUBLIC_NAV_ITEMS;

  useEffect(() => {
    const onHashChange = () => setRoute(getInitialPath());
    window.addEventListener('hashchange', onHashChange);
    return () => window.removeEventListener('hashchange', onHashChange);
  }, []);

  function navigate(nextPath: string) {
    window.location.hash = nextPath;
    setRoute(nextPath);
    setMobileMenuOpen(false);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  async function handleAuthButton() {
    if (user) {
      await signOutUser();
      toast.success('Anda telah keluar.');
      navigate('/');
      return;
    }
    setLoginOpen(true);
    setMobileMenuOpen(false);
  }

  const isPrintSection = route === '/cetak-kartu' || route === '/cetak-qr';

  return (
    <div className="min-h-screen flex flex-col text-ink">
      {/* Top Bar Contract: Zone 1 Brand — Zone 2 Concise Nav Links — Zone 3 1 Primary Action */}
      <header className="no-print sticky top-0 z-40 border-b border-line bg-surface/90 backdrop-blur-md">
        <div className="h-1 w-full bg-gradient-to-r from-[#de6eb8] via-[#a577da] to-[#4c82e8]" />
        <div className="mx-auto flex h-16 max-w-6xl items-center justify-between gap-8 px-4 sm:px-6">
          <button
            type="button"
            onClick={() => navigate('/')}
            className="inline-flex items-center gap-2.5 text-left whitespace-nowrap shrink-0 cursor-pointer max-w-[260px] sm:max-w-[360px]"
            title={eventConfig.eventTitle}
          >
            <BrandMark className="h-9 w-9" />
            <span className="font-display text-base sm:text-lg font-extrabold tracking-tight text-brand-deep truncate">
              {eventConfig.eventTitle}
            </span>
          </button>

          <nav className="hidden md:flex items-center gap-6 text-sm font-medium text-ink-muted">
            {navItems.map((item) => {
              const active =
                item.path === route || (item.path === '/cetak-kartu' && route === '/cetak-qr');
              return (
                <button
                  key={item.path}
                  type="button"
                  onClick={() => navigate(item.path)}
                  className={`py-1 transition-colors whitespace-nowrap shrink-0 cursor-pointer border-b-2 ${
                    active
                      ? 'border-brand text-brand font-semibold'
                      : 'border-transparent hover:text-ink hover:border-line'
                  }`}
                >
                  {item.label}
                </button>
              );
            })}
          </nav>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => void handleAuthButton()}
              className={`hidden sm:inline-flex items-center gap-1.5 rounded-lg px-4 py-2 text-xs font-semibold transition-all whitespace-nowrap shrink-0 cursor-pointer ${
                user
                  ? 'border border-line bg-canvas text-ink hover:bg-surface-muted'
                  : 'bg-gradient-to-r from-[#c85ca8] to-[#4c82e8] text-white hover:opacity-95 shadow-xs'
              }`}
            >
              {user ? (
                <>
                  <LogOut className="h-3.5 w-3.5" />
                  Keluar
                </>
              ) : (
                <>
                  <LogIn className="h-3.5 w-3.5" />
                  Masuk Admin
                </>
              )}
            </button>

            <button
              type="button"
              aria-label="Menu navigasi"
              onClick={() => setMobileMenuOpen((prev) => !prev)}
              className="md:hidden rounded-lg border border-line bg-surface p-2 text-ink hover:bg-surface-muted cursor-pointer"
            >
              {mobileMenuOpen ? <X className="h-4 w-4" /> : <Menu className="h-4 w-4" />}
            </button>
          </div>
        </div>

        {mobileMenuOpen && (
          <div className="md:hidden border-t border-line bg-surface px-4 py-3 space-y-1">
            {navItems.map((item) => {
              const active =
                item.path === route || (item.path === '/cetak-kartu' && route === '/cetak-qr');
              return (
                <button
                  key={item.path}
                  type="button"
                  onClick={() => navigate(item.path)}
                  className={`block w-full rounded-lg px-3 py-2 text-left text-sm font-medium cursor-pointer ${
                    active ? 'bg-brand-soft text-brand font-semibold' : 'text-ink hover:bg-canvas'
                  }`}
                >
                  {item.label}
                </button>
              );
            })}
            {isAdmin && (
              <button
                type="button"
                onClick={() => navigate('/cetak-qr')}
                className={`block w-full rounded-lg px-3 py-2 text-left text-sm font-medium cursor-pointer ${
                  route === '/cetak-qr'
                    ? 'bg-brand-soft text-brand font-semibold'
                    : 'text-ink hover:bg-canvas'
                }`}
              >
                Cetak QR Code
              </button>
            )}
            <div className="pt-2 border-t border-line">
              <button
                type="button"
                onClick={() => void handleAuthButton()}
                className="w-full inline-flex items-center justify-center gap-2 rounded-lg bg-brand px-4 py-2 text-sm font-semibold text-white cursor-pointer"
              >
                {user ? 'Keluar' : 'Masuk Admin'}
              </button>
            </div>
          </div>
        )}
      </header>

      <main className="mx-auto w-full max-w-6xl flex-1 px-4 py-6 sm:px-6 sm:py-8 print:max-w-none print:p-0">
        {isPrintSection && isAdmin && (
          <div className="no-print mb-5 flex gap-1 rounded-lg bg-surface-muted p-1 w-fit">
            <button
              type="button"
              onClick={() => navigate('/cetak-kartu')}
              className={`rounded-md px-3.5 py-1.5 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                route === '/cetak-kartu'
                  ? 'bg-surface text-brand shadow-xs'
                  : 'text-ink-muted hover:text-ink'
              }`}
            >
              Kartu Digital B1
            </button>
            <button
              type="button"
              onClick={() => navigate('/cetak-qr')}
              className={`rounded-md px-3.5 py-1.5 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                route === '/cetak-qr'
                  ? 'bg-surface text-brand shadow-xs'
                  : 'text-ink-muted hover:text-ink'
              }`}
            >
              Stiker QR Code
            </button>
          </div>
        )}

        {route === '/scan' ? (
          <ScanQrPage />
        ) : route === '/kartu' ? (
          <KartuPage />
        ) : route === '/cetak-kartu' ? (
          <CetakKartuPage />
        ) : route === '/cetak-qr' ? (
          <CetakQrPage />
        ) : route === '/input' ? (
          <InputDataPage />
        ) : (
          <DashboardPage onNavigate={navigate} onOpenLogin={() => setLoginOpen(true)} />
        )}
      </main>

      <footer className="no-print border-t border-line bg-surface">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-3 px-4 py-5 text-xs text-ink-muted sm:px-6">
          <span className="inline-flex items-center gap-2">
            <BrandMark className="h-6 w-6" />
            <span>
              {eventConfig.eventTitle} · {eventConfig.organizer}
            </span>
          </span>
          <div className="flex items-center gap-4">
            <button
              type="button"
              onClick={() => navigate('/scan')}
              className="hover:text-ink cursor-pointer"
            >
              Scan QR
            </button>
            <button
              type="button"
              onClick={() => navigate('/kartu')}
              className="hover:text-ink cursor-pointer"
            >
              Cari Kartu
            </button>
          </div>
        </div>
      </footer>

      <LoginModal open={loginOpen} onClose={() => setLoginOpen(false)} />
    </div>
  );
}

export default function App() {
  return (
    <ErrorBoundary>
      <MakestaProvider>
        <AppShell />
        <Toaster position="top-right" richColors />
      </MakestaProvider>
    </ErrorBoundary>
  );
}
