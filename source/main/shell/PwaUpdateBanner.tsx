import { RefreshCw, X } from 'lucide-react';
import { useRegisterSW } from 'virtual:pwa-register/react';

export function PwaUpdateBanner() {
  const {
    needRefresh: [needRefresh, setNeedRefresh],
    updateServiceWorker,
  } = useRegisterSW();

  if (!needRefresh) return null;

  return (
    <div
      role="status"
      className="fixed bottom-4 left-4 right-4 z-50 mx-auto flex max-w-md items-center justify-between gap-3 rounded-2xl border border-indigo-500/30 bg-slate-900 px-4 py-3 text-sm text-white shadow-xl dark:bg-slate-800"
    >
      <div className="flex items-center gap-2.5">
        <RefreshCw className="h-4 w-4 shrink-0 text-indigo-400" />
        <span>New version of Mxx Apps is ready.</span>
      </div>
      <div className="flex items-center gap-1.5">
        <button
          type="button"
          onClick={() => void updateServiceWorker(true)}
          className="rounded-lg bg-indigo-500 px-3 py-1.5 text-xs font-semibold text-white transition hover:bg-indigo-400"
        >
          Refresh
        </button>
        <button
          type="button"
          aria-label="Dismiss update notification"
          onClick={() => setNeedRefresh(false)}
          className="rounded-lg p-1 text-slate-400 transition hover:bg-slate-800 hover:text-white"
        >
          <X className="h-4 w-4" />
        </button>
      </div>
    </div>
  );
}
