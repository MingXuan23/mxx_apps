import { useEffect, useState } from 'react';
import { Download, Grid2x2, Settings, WifiOff } from 'lucide-react';
import { Link, Outlet, useLocation } from 'react-router-dom';
import { usePwaInstall } from './usePwaInstall';

export function Layout() {
  const location = useLocation();
  const { canInstall, promptInstall } = usePwaInstall();
  const [isOffline, setIsOffline] = useState<boolean>(
    typeof navigator !== 'undefined' ? !navigator.onLine : false,
  );

  useEffect(() => {
    const onOnline = () => setIsOffline(false);
    const onOffline = () => setIsOffline(true);
    window.addEventListener('online', onOnline);
    window.addEventListener('offline', onOffline);
    return () => {
      window.removeEventListener('online', onOnline);
      window.removeEventListener('offline', onOffline);
    };
  }, []);

  const isHome = location.pathname === '/';
  const isSettings = location.pathname === '/settings';

  return (
    <div className="flex min-h-screen flex-col bg-slate-50 text-slate-900 transition-colors dark:bg-slate-950 dark:text-slate-100">
      <header className="sticky top-0 z-30 border-b border-slate-200/80 bg-white/85 backdrop-blur-md dark:border-slate-800/80 dark:bg-slate-950/85">
        <div className="mx-auto flex h-14 max-w-4xl items-center justify-between px-4">
          <Link to="/" className="flex items-center gap-2.5">
            <img
              src="/icons/icon.svg"
              alt="Mxx Apps"
              className="h-8 w-8 rounded-lg shadow-sm"
            />
            <div className="leading-tight">
              <span className="block text-base font-bold tracking-tight">Mxx Apps</span>
              <span className="block text-[11px] font-medium text-slate-500 dark:text-slate-400">
                Mini-App Hub
              </span>
            </div>
          </Link>

          <div className="flex items-center gap-2">
            {isOffline && (
              <span className="inline-flex items-center gap-1 rounded-full bg-amber-500/15 px-2.5 py-1 text-xs font-medium text-amber-700 dark:text-amber-300">
                <WifiOff className="h-3.5 w-3.5" />
                Offline
              </span>
            )}

            {canInstall && (
              <button
                type="button"
                onClick={() => void promptInstall()}
                className="inline-flex items-center gap-1.5 rounded-xl bg-indigo-600 px-3 py-1.5 text-xs font-semibold text-white shadow-sm transition hover:bg-indigo-500"
              >
                <Download className="h-3.5 w-3.5" />
                Install
              </button>
            )}

            <nav className="flex items-center gap-1">
              <Link
                to="/"
                aria-label="Apps"
                className={`inline-flex items-center gap-1.5 rounded-xl px-3 py-1.5 text-sm font-medium transition ${
                  isHome
                    ? 'bg-slate-900 text-white dark:bg-white dark:text-slate-900'
                    : 'text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800'
                }`}
              >
                <Grid2x2 className="h-4 w-4" />
                <span className="hidden sm:inline">Apps</span>
              </Link>
              <Link
                to="/settings"
                aria-label="Settings"
                className={`inline-flex items-center gap-1.5 rounded-xl px-3 py-1.5 text-sm font-medium transition ${
                  isSettings
                    ? 'bg-slate-900 text-white dark:bg-white dark:text-slate-900'
                    : 'text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800'
                }`}
              >
                <Settings className="h-4 w-4" />
                <span className="hidden sm:inline">Settings</span>
              </Link>
            </nav>
          </div>
        </div>
      </header>

      <main className="mx-auto w-full max-w-4xl flex-1 px-4 py-6">
        <Outlet />
      </main>
    </div>
  );
}
