import { useEffect, useRef, useState, type ChangeEvent } from 'react';
import { Download, Monitor, Moon, Sun, Trash2, Upload } from 'lucide-react';
import { getAllApps } from '@main/core/registry/registry';
import { exportAllData, importAllData } from '@main/core/storage/backup';
import {
  getThemePreference,
  getUserProfile,
  setThemePreference,
  setUserProfile,
  type ThemeMode,
} from '@main/core/storage/preferences';
import {
  clearAllAppData,
  createScopedStorage,
  getStorageStats,
} from '@main/core/storage/storageSdk';

export function SettingsPage() {
  const [theme, setTheme] = useState<ThemeMode>(() => getThemePreference());
  const [displayName, setDisplayName] = useState<string>(() => getUserProfile().displayName);
  const [stats, setStats] = useState<Record<string, number>>({});
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const apps = getAllApps();

  const refreshStats = async () => {
    const counts = await getStorageStats();
    setStats(counts);
  };

  useEffect(() => {
    void refreshStats();
  }, []);

  const handleThemeChange = (next: ThemeMode) => {
    setTheme(next);
    setThemePreference(next);
  };

  const handleSaveProfile = () => {
    setUserProfile({ displayName });
    setStatusMessage('Profile saved locally.');
  };

  const handleClearApp = async (appId: string, appName: string) => {
    await createScopedStorage(appId).clear();
    await refreshStats();
    setStatusMessage(`Cleared local data for ${appName}.`);
  };

  const handleClearAll = async () => {
    await clearAllAppData();
    await refreshStats();
    setStatusMessage('Cleared local data for all mini-apps.');
  };

  const handleExport = async () => {
    const data = await exportAllData();
    const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `mxx-apps-backup-${new Date().toISOString().slice(0, 10)}.json`;
    link.click();
    URL.revokeObjectURL(url);
    setStatusMessage('Backup exported as JSON.');
  };

  const handleImportFile = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const text = await file.text();
      const { restoredRecords } = await importAllData(text);
      setTheme(getThemePreference());
      setDisplayName(getUserProfile().displayName);
      await refreshStats();
      setStatusMessage(`Backup restored (${restoredRecords} app records).`);
    } catch (err) {
      setStatusMessage(err instanceof Error ? err.message : 'Failed to import backup.');
    } finally {
      e.target.value = '';
    }
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold tracking-tight">Settings & Local Storage</h1>
        <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
          All preferences and mini-app saves are stored locally on your device.
        </p>
      </div>

      {statusMessage && (
        <div
          role="status"
          className="rounded-xl border border-indigo-500/30 bg-indigo-50 px-4 py-3 text-sm font-medium text-indigo-800 dark:bg-indigo-950/40 dark:text-indigo-200"
        >
          {statusMessage}
        </div>
      )}

      {/* Appearance */}
      <section className="rounded-2xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
        <h2 className="text-base font-semibold">Appearance</h2>
        <div className="mt-3 grid grid-cols-3 gap-2">
          {(
            [
              { id: 'light', label: 'Light', Icon: Sun },
              { id: 'dark', label: 'Dark', Icon: Moon },
              { id: 'system', label: 'System', Icon: Monitor },
            ] as const
          ).map(({ id, label, Icon }) => (
            <button
              key={id}
              type="button"
              onClick={() => handleThemeChange(id)}
              className={`flex items-center justify-center gap-1.5 rounded-xl px-2 py-2.5 text-xs font-medium transition sm:gap-2 sm:px-3 sm:text-sm ${
                theme === id
                  ? 'bg-indigo-600 text-white shadow-sm'
                  : 'bg-slate-100 text-slate-700 hover:bg-slate-200 dark:bg-slate-800 dark:text-slate-300 dark:hover:bg-slate-700'
              }`}
            >
              <Icon className="h-4 w-4 shrink-0" />
              {label}
            </button>
          ))}
        </div>
      </section>

      {/* Local Profile */}
      <section className="rounded-2xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
        <h2 className="text-base font-semibold">Device Profile</h2>
        <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
          Used locally and as your default display name in future P2P multiplayer rooms.
        </p>
        <div className="mt-3 flex gap-2">
          <input
            type="text"
            value={displayName}
            onChange={(e) => setDisplayName(e.target.value)}
            maxLength={24}
            placeholder="Your nickname"
            className="min-w-0 flex-1 rounded-xl border border-slate-300 bg-transparent px-3.5 py-2 text-sm outline-none focus:border-indigo-500 dark:border-slate-700"
          />
          <button
            type="button"
            onClick={handleSaveProfile}
            className="shrink-0 rounded-xl bg-slate-900 px-4 py-2 text-sm font-semibold text-white transition hover:bg-slate-800 dark:bg-white dark:text-slate-900 dark:hover:bg-slate-200"
          >
            Save
          </button>
        </div>
      </section>

      {/* Portable Backup */}
      <section className="rounded-2xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
        <h2 className="text-base font-semibold">Portable JSON Backup</h2>
        <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
          Export your settings and mini-app saves to move them to another device without a cloud
          account.
        </p>
        <div className="mt-4 flex flex-wrap gap-2.5">
          <button
            type="button"
            onClick={() => void handleExport()}
            className="inline-flex items-center gap-2 rounded-xl bg-indigo-600 px-4 py-2 text-sm font-semibold text-white transition hover:bg-indigo-500"
          >
            <Download className="h-4 w-4" />
            Export Backup
          </button>
          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            className="inline-flex items-center gap-2 rounded-xl border border-slate-300 px-4 py-2 text-sm font-semibold transition hover:bg-slate-100 dark:border-slate-700 dark:hover:bg-slate-800"
          >
            <Upload className="h-4 w-4" />
            Import Backup
          </button>
          <input
            ref={fileInputRef}
            type="file"
            accept="application/json,.json"
            onChange={(e) => void handleImportFile(e)}
            className="hidden"
          />
        </div>
      </section>

      {/* Per-App Local Data */}
      <section className="rounded-2xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
        <div className="flex items-center justify-between gap-2">
          <div>
            <h2 className="text-base font-semibold">Mini-App Storage (IndexedDB)</h2>
            <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
              Each mini-app stores data in its own isolated namespace.
            </p>
          </div>
          <button
            type="button"
            onClick={() => void handleClearAll()}
            className="shrink-0 text-xs font-semibold text-rose-600 hover:underline dark:text-rose-400"
          >
            Clear All
          </button>
        </div>

        <ul className="mt-4 divide-y divide-slate-100 dark:divide-slate-800">
          {apps.map((app) => {
            const count = stats[app.id] ?? 0;
            return (
              <li key={app.id} className="flex items-center justify-between py-3">
                <div className="flex items-center gap-3">
                  <span className="text-xl">{app.icon}</span>
                  <div>
                    <p className="text-sm font-semibold">{app.name}</p>
                    <p className="text-xs text-slate-500 dark:text-slate-400">
                      {count} saved {count === 1 ? 'record' : 'records'}
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  disabled={count === 0}
                  onClick={() => void handleClearApp(app.id, app.name)}
                  className="inline-flex items-center gap-1 rounded-lg px-2.5 py-1.5 text-xs font-medium text-rose-600 transition hover:bg-rose-50 disabled:opacity-40 dark:text-rose-400 dark:hover:bg-rose-950/40"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                  Clear
                </button>
              </li>
            );
          })}
        </ul>
      </section>
    </div>
  );
}
