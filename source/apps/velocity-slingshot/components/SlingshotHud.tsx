import { Pause, Settings, Volume2, VolumeX } from 'lucide-react';
import { msToKmh } from '../engine/physics';
import { SCENE_BY_ID, SPECIAL_ACTION_TIER_CALLOUTS } from '../registries';
import type { ActiveRunState, SpeedRingTier } from '../types';

interface SlingshotHudProps {
  snapshot: ActiveRunState;
  totalDistanceM: number | null;
  soundEnabled: boolean;
  onToggleSound: () => void;
  onOpenPause: () => void;
  onOpenSettings: () => void;
}

/**
 * Top glance HUD showing live Speedometer, Slope Gradient, Distance,
 * grip/control warnings, active power-up timers, and urgent 2.5s Stall Save banner.
 */
export function SlingshotHud({
  snapshot,
  totalDistanceM,
  soundEnabled,
  onToggleSound,
  onOpenPause,
  onOpenSettings,
}: SlingshotHudProps) {
  const speedKmh = Math.round(msToKmh(snapshot.speed));
  const maxGaugeKmh =
    snapshot.speedRingTier >= 3
      ? 360
      : snapshot.speedRingTier === 2
        ? 320
        : snapshot.speedRingTier === 1
          ? 220
          : 140;
  const speedPct = Math.min(100, Math.round((speedKmh / maxGaugeKmh) * 100));
  const slopeDeg = Math.round(snapshot.slopeDeg);
  const scene = SCENE_BY_ID[snapshot.sceneId];
  const isDiveBoost = snapshot.phase === 'running' && snapshot.slopeDeg < -1.5 && snapshot.pitchVisual > 0.25;

  const speedTone =
    snapshot.phase === 'stalling' || speedKmh < 12
      ? 'from-rose-500 to-amber-500'
      : snapshot.speedRingTier > 0
        ? 'from-amber-400 via-yellow-300 to-white'
        : snapshot.superFlashTimer > 0
        ? 'from-amber-200 via-yellow-300 to-white'
        : snapshot.rocketTimer > 0
          ? snapshot.superRocket
            ? 'from-sky-300 via-cyan-200 to-white'
            : 'from-orange-400 to-yellow-300'
          : snapshot.titanTimer > 0
            ? 'from-rose-500 to-amber-400'
            : snapshot.gliderTimer > 0
              ? 'from-emerald-400 to-cyan-300'
              : isDiveBoost
                ? 'from-cyan-300 via-sky-300 to-amber-300'
                : snapshot.tornadoTimer > 0
                  ? 'from-purple-500 to-fuchsia-300'
                  : snapshot.cryoTimer > 0
                    ? 'from-sky-400 to-cyan-200'
                    : 'from-emerald-400 to-cyan-300';

  const slopeColor =
    slopeDeg <= -18
      ? 'bg-orange-500/25 text-orange-200 border-orange-400/50'
      : slopeDeg <= -4
        ? 'bg-emerald-500/25 text-emerald-200 border-emerald-400/50'
        : slopeDeg >= 5
          ? 'bg-rose-500/25 text-rose-200 border-rose-400/50'
          : 'bg-slate-800/70 text-slate-200 border-white/15';

  const distKm = (snapshot.z / 1000).toFixed(2);
  const targetKm = totalDistanceM ? (totalDistanceM / 1000).toFixed(1) : null;

  const specialTier =
    snapshot.phase === 'stunt-slowmo' ? snapshot.activeSpecialActionTier : 0;

  return (
    <>
      <div className="pointer-events-none absolute inset-x-0 top-0 z-20 p-2.5 pl-12 select-none sm:pl-16">
      {/* Main top glance bar */}
      <div className="flex items-start justify-between gap-2">
        {/* Speedometer + Momentum Bar */}
        <div className="min-w-0 flex-1 rounded-2xl border border-white/15 bg-slate-950/70 px-2.5 py-1.5 backdrop-blur-md">
          <div className="flex items-baseline justify-between gap-2">
            <div className="flex items-baseline gap-1">
              <span className="font-mono text-xl font-black leading-none text-white">
                {speedKmh}
              </span>
              <span className="text-[9px] font-bold tracking-wider text-slate-300">KM/H</span>
            </div>

            <span
              className={`rounded-full border px-1.5 py-0.5 font-mono text-[10px] font-bold leading-none ${slopeColor}`}
            >
              {slopeDeg < -1 ? `↘ ${slopeDeg}°` : slopeDeg > 1 ? `↗ +${slopeDeg}°` : '→ 0°'}
            </span>
          </div>

          <div className="mt-1 h-1.5 w-full overflow-hidden rounded-full bg-white/15">
            <div
              className={`h-full rounded-full bg-gradient-to-r transition-all duration-75 ${speedTone}`}
              style={{ width: `${speedPct}%` }}
            />
          </div>
        </div>

        {/* Distance & Scene pill */}
        <div className="rounded-2xl border border-white/15 bg-slate-950/70 px-2.5 py-1.5 text-right backdrop-blur-md">
          <p className="font-mono text-sm font-black leading-tight text-white">
            {distKm}
            {targetKm ? <span className="text-[10px] text-slate-300">/{targetKm}</span> : ''}{' '}
            <span className="text-[9px] font-bold text-slate-300">km</span>
          </p>
          <p className="max-w-[92px] truncate text-[9px] font-semibold text-cyan-200/90">
            {scene.name}
          </p>
        </div>

        {/* Action buttons (Pause, Sound, Settings) */}
        <div className="pointer-events-auto flex flex-col gap-1">
          <div className="flex gap-1">
            <button
              type="button"
              onClick={onToggleSound}
              aria-label={soundEnabled ? 'Mute sound' : 'Unmute sound'}
              className="flex h-7 w-7 items-center justify-center rounded-xl border border-white/15 bg-slate-950/70 text-white backdrop-blur-md transition hover:bg-slate-800"
            >
              {soundEnabled ? (
                <Volume2 className="h-3.5 w-3.5 text-cyan-300" />
              ) : (
                <VolumeX className="h-3.5 w-3.5 text-slate-400" />
              )}
            </button>
            <button
              type="button"
              onClick={onOpenPause}
              aria-label="Pause game"
              className="flex h-7 w-7 items-center justify-center rounded-xl border border-white/15 bg-slate-950/70 text-white backdrop-blur-md transition hover:bg-slate-800"
            >
              <Pause className="h-3.5 w-3.5" />
            </button>
          </div>
          <button
            type="button"
            onClick={onOpenSettings}
            aria-label="Open gameplay settings"
            className="flex h-7 w-full items-center justify-center rounded-xl border border-white/15 bg-slate-950/70 text-white backdrop-blur-md transition hover:bg-slate-800"
          >
            <Settings className="h-3.5 w-3.5" />
          </button>
        </div>
      </div>

      {/* Active power-up & road grip status pills */}
      <div className="mt-1.5 flex flex-wrap items-center gap-1">
        {snapshot.speedRingTier > 0 && (
          <>
            <span className="animate-pulse rounded-full bg-gradient-to-r from-amber-400 via-yellow-300 to-amber-200 px-2 py-0.5 text-[10px] font-black text-slate-950 shadow ring-1 ring-yellow-100">
              🟡 LOCK {snapshot.speedRingTier * 100}+ KM/H • {snapshot.speedRingTimer.toFixed(1)}s
            </span>
            <span className="rounded-full bg-slate-950/75 px-2 py-0.5 text-[9px] font-black text-yellow-200 ring-1 ring-yellow-300/40">
              ⬆ DASH • ⚙️ EXITS
            </span>
          </>
        )}
        {snapshot.runSpecialStars > 0 && (
          <span className="rounded-full bg-amber-400/95 px-2 py-0.5 text-[10px] font-black text-slate-950 shadow ring-1 ring-yellow-100">
            ★ {snapshot.runSpecialStars}
          </span>
        )}
        {snapshot.controlState === 'low-friction' && (
          <span className="rounded-full bg-sky-300/90 px-2 py-0.5 text-[10px] font-black text-slate-950 shadow">
            🧊 LOW FRICTION
          </span>
        )}
        {snapshot.controlState === 'slip-slight' && (
          <span className="animate-pulse rounded-full bg-amber-400/90 px-2 py-0.5 text-[10px] font-black text-slate-950 shadow">
            ⚠ SLIGHT SLIP
          </span>
        )}
        {snapshot.controlState === 'slip-serious' && (
          <span className="animate-pulse rounded-full bg-rose-500/95 px-2 py-0.5 text-[10px] font-black text-white shadow">
            🛑 SERIOUS SKID
          </span>
        )}
        {isDiveBoost && (
          <span className="animate-pulse rounded-full bg-gradient-to-r from-cyan-400 to-amber-300 px-2 py-0.5 text-[10px] font-black text-slate-950 shadow">
            ⚡ DIVE BOOST
          </span>
        )}
        {snapshot.rocketTimer > 0 && (
          <span
            className={`rounded-full px-2 py-0.5 text-[10px] font-black shadow ${
              snapshot.superRocket
                ? 'animate-pulse bg-gradient-to-r from-amber-300 to-sky-300 text-slate-950 ring-1 ring-white'
                : 'bg-orange-500/85 text-white'
            }`}
          >
            {snapshot.superRocket ? '★ SUPER 🚀' : '🚀'} {snapshot.rocketTimer.toFixed(1)}s
          </span>
        )}
        {snapshot.hasShield && (
          <span
            className={`rounded-full px-2 py-0.5 text-[10px] font-black shadow ${
              snapshot.superShield
                ? 'animate-pulse bg-gradient-to-r from-amber-300 to-yellow-200 text-slate-950 ring-1 ring-white'
                : 'bg-cyan-500/85 text-slate-950'
            }`}
          >
            {snapshot.superShield ? `★ 🛡️ ×${snapshot.shieldHits}` : '🛡️'}{' '}
            {snapshot.shieldTimer.toFixed(0)}s
          </span>
        )}
        {snapshot.tornadoTimer > 0 && (
          <span
            className={`animate-pulse rounded-full px-2 py-0.5 text-[10px] font-black shadow ${
              snapshot.superTornado
                ? 'bg-gradient-to-r from-rose-500 to-amber-300 text-slate-950 ring-1 ring-white'
                : 'bg-purple-500/90 text-white'
            }`}
          >
            {snapshot.superTornado ? '★ CAT-5 🌪️' : '🌪️ IMMUNE'} {snapshot.tornadoTimer.toFixed(1)}s
          </span>
        )}
        {snapshot.cryoTimer > 0 && (
          <span
            className={`rounded-full px-2 py-0.5 text-[10px] font-black shadow ${
              snapshot.superCryo
                ? 'animate-pulse bg-gradient-to-r from-white to-sky-300 text-slate-950 ring-1 ring-cyan-200'
                : 'bg-sky-400/90 text-slate-950'
            }`}
          >
            {snapshot.superCryo ? '★ ABS-ZERO ❄️' : '❄️ 0-DRAG'} {snapshot.cryoTimer.toFixed(1)}s
          </span>
        )}
        {snapshot.gliderTimer > 0 && (
          <span
            className={`rounded-full px-2 py-0.5 text-[10px] font-black shadow ${
              snapshot.superGlider
                ? 'animate-pulse bg-gradient-to-r from-amber-300 to-emerald-300 text-slate-950 ring-1 ring-white'
                : 'bg-emerald-400/90 text-slate-950'
            }`}
          >
            {snapshot.superGlider ? '★ JET 🪂' : '🪂 GLIDE'} {snapshot.gliderTimer.toFixed(1)}s
          </span>
        )}
        {snapshot.titanTimer > 0 && (
          <span
            className={`rounded-full px-2 py-0.5 text-[10px] font-black shadow ${
              snapshot.superTitan
                ? 'animate-pulse bg-gradient-to-r from-amber-300 to-rose-400 text-slate-950 ring-1 ring-white'
                : 'bg-rose-500/90 text-white'
            }`}
          >
            {snapshot.superTitan ? '★ 2.75× ⚙️' : '⚙️ TITAN'} {snapshot.titanTimer.toFixed(1)}s
          </span>
        )}
        {snapshot.nearMissCombo > 1 && (
          <span className="rounded-full bg-amber-400/90 px-2 py-0.5 text-[10px] font-black text-slate-950 shadow">
            COMBO ×{snapshot.nearMissCombo}
          </span>
        )}
      </div>

      {/* Urgent 2.5s Stall Save warning */}
      {snapshot.phase === 'stalling' && (
        <div className="mt-2 flex justify-center">
          <div className="animate-pulse rounded-2xl border-2 border-rose-300 bg-rose-600/90 px-4 py-1.5 text-center shadow-lg">
            <p className="text-xs font-black tracking-wider text-white">
              STALLING! {snapshot.stallTimer.toFixed(1)}s
            </p>
            <p className="text-[10px] font-semibold text-rose-100">
              Tap 🚀 / ⚡ / 🌪️ / 🪂 / ⚙️ to save!
            </p>
          </div>
        </div>
      )}

      {/* Event toast badge */}
      {snapshot.lastToast && snapshot.phase !== 'stalling' && specialTier === 0 && (
        <div className="mt-2 flex justify-center">
          <span
            className={`rounded-full border px-3 py-1 text-[11px] font-black tracking-wide shadow-lg backdrop-blur-sm ${
              snapshot.lastToast.tone === 'emerald'
                ? 'border-emerald-300/70 bg-emerald-600/85 text-white'
                : snapshot.lastToast.tone === 'gold'
                  ? 'border-amber-200/80 bg-amber-500/90 text-slate-950'
                  : snapshot.lastToast.tone === 'rose'
                    ? 'border-rose-300/80 bg-rose-600/90 text-white'
                    : 'border-cyan-200/80 bg-cyan-500/90 text-slate-950'
            }`}
          >
            {snapshot.lastToast.text}
          </span>
        </div>
      )}

      {/* Standard slow-motion stunt badge */}
      {snapshot.phase === 'stunt-slowmo' && specialTier === 0 && (
        <div className="mt-2 flex justify-center">
          <span className="rounded-full border border-emerald-200 bg-emerald-500/90 px-3 py-1 text-[11px] font-black tracking-wider text-slate-950 shadow-lg">
            ✦ SLOW-MO STUNT ✦
          </span>
        </div>
      )}
    </div>

      {/* Full-width true top-centre Special Action celebration callout */}
      {specialTier > 0 && (
        <div className="pointer-events-none absolute inset-x-0 top-20 z-30 flex flex-col items-center px-4 text-center select-none">
          <p
            className={`animate-bounce bg-gradient-to-b from-white via-yellow-200 to-amber-400 bg-clip-text font-black tracking-wider text-transparent drop-shadow-[0_0_18px_rgba(250,204,21,0.95)] ${
              specialTier >= 3
                ? 'text-4xl'
                : specialTier === 2
                  ? 'text-3xl'
                  : 'text-2xl'
            }`}
          >
            {SPECIAL_ACTION_TIER_CALLOUTS[specialTier as SpeedRingTier]}
          </p>
          {snapshot.activeSpecialActionLabel && (
            <span className="mt-1 rounded-full border border-yellow-200 bg-gradient-to-r from-amber-400 via-yellow-300 to-amber-200 px-3.5 py-1 text-[11px] font-black tracking-wider text-slate-950 shadow-[0_0_20px_rgba(250,204,21,0.75)]">
              ★ {snapshot.activeSpecialActionLabel} ★
            </span>
          )}
        </div>
      )}
    </>
  );
}
