import { Component, Suspense, lazy, useMemo, type ReactNode } from 'react';
import { ArrowLeft } from 'lucide-react';
import { Link, useParams } from 'react-router-dom';
import { getAppById } from '@main/core/registry/registry';
import { createScopedStorage } from '@main/core/storage/storageSdk';

interface ErrorBoundaryState {
  hasError: boolean;
}

class MiniAppErrorBoundary extends Component<{ children: ReactNode }, ErrorBoundaryState> {
  state: ErrorBoundaryState = { hasError: false };

  static getDerivedStateFromError(): ErrorBoundaryState {
    return { hasError: true };
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="rounded-2xl border border-rose-500/30 bg-rose-50 p-6 text-center dark:bg-rose-950/30">
          <p className="font-semibold text-rose-700 dark:text-rose-300">
            Something went wrong while running this mini-app.
          </p>
          <Link
            to="/"
            className="mt-4 inline-flex items-center gap-2 rounded-xl bg-slate-900 px-4 py-2 text-sm font-semibold text-white dark:bg-white dark:text-slate-900"
          >
            Back to Launcher
          </Link>
        </div>
      );
    }
    return this.props.children;
  }
}

export function AppHostPage() {
  const { appId } = useParams<{ appId: string }>();
  const manifest = appId ? getAppById(appId) : undefined;

  const LazyApp = useMemo(
    () => (manifest ? lazy(manifest.loader) : null),
    [manifest],
  );

  const scopedStorage = useMemo(
    () => (manifest ? createScopedStorage(manifest.id) : null),
    [manifest],
  );

  if (!manifest || !LazyApp || !scopedStorage) {
    return (
      <div className="rounded-2xl border border-slate-200 bg-white p-8 text-center dark:border-slate-800 dark:bg-slate-900">
        <h1 className="text-xl font-bold">Mini-app not found</h1>
        <p className="mt-2 text-sm text-slate-500 dark:text-slate-400">
          The app you requested does not exist in this build of Mxx Apps.
        </p>
        <Link
          to="/"
          className="mt-5 inline-flex items-center gap-2 rounded-xl bg-indigo-600 px-4 py-2 text-sm font-semibold text-white hover:bg-indigo-500"
        >
          <ArrowLeft className="h-4 w-4" />
          Back to Apps
        </Link>
      </div>
    );
  }

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <Link
          to="/"
          className="inline-flex items-center gap-1.5 rounded-xl px-2.5 py-1.5 text-sm font-medium text-slate-600 transition hover:bg-slate-200/70 hover:text-slate-900 dark:text-slate-300 dark:hover:bg-slate-800 dark:hover:text-white"
        >
          <ArrowLeft className="h-4 w-4" />
          All Apps
        </Link>
        <div className="flex items-center gap-2 text-sm font-semibold">
          <span>{manifest.icon}</span>
          <span>{manifest.name}</span>
        </div>
      </div>

      <MiniAppErrorBoundary>
        <Suspense
          fallback={
            <div className="flex h-64 items-center justify-center rounded-2xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900">
              <span className="text-sm font-medium text-slate-500">Loading {manifest.name}…</span>
            </div>
          }
        >
          <LazyApp appId={manifest.id} storage={scopedStorage} />
        </Suspense>
      </MiniAppErrorBoundary>
    </div>
  );
}
