import { useState } from 'react';
import { ArrowRight, HardDrive, Users, WifiOff } from 'lucide-react';
import { Link } from 'react-router-dom';
import { getAppsByCategory } from '@main/core/registry/registry';
import type { MiniAppCategory } from '@main/core/registry/types';
import { getUserProfile } from '@main/core/storage/preferences';

const CATEGORIES: Array<{ id: MiniAppCategory | 'all'; label: string }> = [
  { id: 'all', label: 'All' },
  { id: 'game', label: 'Games' },
  { id: 'service', label: 'Services' },
  { id: 'utility', label: 'Utilities' },
];

export function HomePage() {
  const [category, setCategory] = useState<MiniAppCategory | 'all'>('all');
  const apps = getAppsByCategory(category);
  const profile = getUserProfile();

  return (
    <div className="space-y-6">
      <section className="rounded-3xl bg-gradient-to-br from-indigo-600 via-indigo-500 to-cyan-500 p-6 text-white shadow-lg shadow-indigo-500/20">
        <p className="text-xs font-semibold uppercase tracking-wider text-indigo-100">
          Welcome back, {profile.displayName}
        </p>
        <h1 className="mt-1 text-2xl font-bold tracking-tight sm:text-3xl">
          Your Offline-First Mini-App Hub
        </h1>
        <p className="mt-2 max-w-xl text-sm text-indigo-50/90">
          Play games and use lightweight tools right from your device. Everything saves locally and
          works offline as an installable PWA.
        </p>
      </section>

      <section className="flex flex-wrap items-center gap-2">
        {CATEGORIES.map((cat) => (
          <button
            key={cat.id}
            type="button"
            onClick={() => setCategory(cat.id)}
            className={`rounded-full px-4 py-1.5 text-sm font-medium transition ${
              category === cat.id
                ? 'bg-slate-900 text-white shadow-sm dark:bg-white dark:text-slate-900'
                : 'bg-white text-slate-600 ring-1 ring-slate-200 hover:bg-slate-100 dark:bg-slate-900 dark:text-slate-300 dark:ring-slate-800 dark:hover:bg-slate-800'
            }`}
          >
            {cat.label}
          </button>
        ))}
      </section>

      {apps.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-slate-300 p-10 text-center text-sm text-slate-500 dark:border-slate-800 dark:text-slate-400">
          No mini-apps in this category yet.
        </div>
      ) : (
        <section className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {apps.map((app) => (
            <Link
              key={app.id}
              to={`/apps/${app.id}`}
              className="group flex flex-col justify-between rounded-2xl border border-slate-200/90 bg-white p-5 shadow-sm transition hover:-translate-y-0.5 hover:border-indigo-400/60 hover:shadow-md dark:border-slate-800 dark:bg-slate-900 dark:hover:border-indigo-500/60"
            >
              <div>
                <div className="flex items-start justify-between">
                  <div
                    className={`flex h-12 w-12 items-center justify-center rounded-2xl text-2xl shadow-sm ${app.accentColor}`}
                  >
                    {app.icon}
                  </div>
                  <span className="rounded-full bg-slate-100 px-2.5 py-0.5 text-[11px] font-semibold uppercase tracking-wide text-slate-600 dark:bg-slate-800 dark:text-slate-300">
                    v{app.version}
                  </span>
                </div>

                <h2 className="mt-4 text-lg font-bold tracking-tight text-slate-900 dark:text-white">
                  {app.name}
                </h2>
                <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
                  {app.description}
                </p>
              </div>

              <div className="mt-5 flex items-center justify-between border-t border-slate-100 pt-3 dark:border-slate-800">
                <div className="flex flex-wrap items-center gap-1.5 text-[11px] font-medium text-slate-500 dark:text-slate-400">
                  {app.capabilities.offline && (
                    <span className="inline-flex items-center gap-1 rounded-md bg-slate-100 px-2 py-0.5 dark:bg-slate-800">
                      <WifiOff className="h-3 w-3" />
                      Offline
                    </span>
                  )}
                  {app.capabilities.localStorage && (
                    <span className="inline-flex items-center gap-1 rounded-md bg-slate-100 px-2 py-0.5 dark:bg-slate-800">
                      <HardDrive className="h-3 w-3" />
                      Local Save
                    </span>
                  )}
                  {app.capabilities.multiplayer && (
                    <span className="inline-flex items-center gap-1 rounded-md bg-slate-100 px-2 py-0.5 dark:bg-slate-800">
                      <Users className="h-3 w-3" />
                      {app.capabilities.multiplayer.minPlayers}–
                      {app.capabilities.multiplayer.maxPlayers}P
                    </span>
                  )}
                </div>

                <ArrowRight className="h-4 w-4 text-slate-400 transition group-hover:translate-x-0.5 group-hover:text-indigo-500" />
              </div>
            </Link>
          ))}
        </section>
      )}
    </div>
  );
}
