import { Flame, Mountain, Snowflake, Sparkles, Zap } from 'lucide-react';
import type { DamageType } from '../types';

const TONE_STYLES: Record<
  DamageType,
  {
    borderGlow: string;
    ringColor: string;
    textGradient: string;
    badgeBg: string;
    icon: typeof Flame;
  }
> = {
  fire: {
    borderGlow:
      'shadow-[inset_0_0_48px_rgba(249,115,22,0.92),inset_0_0_16px_rgba(253,224,71,0.95)] border-orange-400',
    ringColor: 'rgba(249,115,22,0.9)',
    textGradient: 'from-amber-200 via-orange-300 to-rose-400',
    badgeBg: 'bg-orange-500/30 border-orange-300/80',
    icon: Flame,
  },
  ice: {
    borderGlow:
      'shadow-[inset_0_0_48px_rgba(34,211,238,0.92),inset_0_0_16px_rgba(224,242,254,0.95)] border-cyan-300',
    ringColor: 'rgba(34,211,238,0.9)',
    textGradient: 'from-white via-cyan-200 to-sky-400',
    badgeBg: 'bg-cyan-500/30 border-cyan-300/80',
    icon: Snowflake,
  },
  electric: {
    borderGlow:
      'shadow-[inset_0_0_48px_rgba(250,204,21,0.95),inset_0_0_16px_rgba(255,255,255,0.95)] border-yellow-300',
    ringColor: 'rgba(250,204,21,0.92)',
    textGradient: 'from-white via-yellow-200 to-amber-400',
    badgeBg: 'bg-yellow-500/30 border-yellow-300/80',
    icon: Zap,
  },
  earth: {
    borderGlow:
      'shadow-[inset_0_0_48px_rgba(16,185,129,0.9),inset_0_0_16px_rgba(253,230,138,0.9)] border-emerald-300',
    ringColor: 'rgba(16,185,129,0.9)',
    textGradient: 'from-amber-200 via-emerald-300 to-teal-300',
    badgeBg: 'bg-emerald-500/30 border-emerald-300/80',
    icon: Mountain,
  },
  general: {
    borderGlow:
      'shadow-[inset_0_0_48px_rgba(168,85,247,0.92),inset_0_0_16px_rgba(243,232,255,0.95)] border-violet-300',
    ringColor: 'rgba(168,85,247,0.9)',
    textGradient: 'from-fuchsia-200 via-violet-200 to-indigo-300',
    badgeBg: 'bg-violet-500/30 border-violet-300/80',
    icon: Sparkles,
  },
  chaos: {
    borderGlow:
      'shadow-[inset_0_0_60px_rgba(236,72,153,0.95),inset_0_0_20px_rgba(168,85,247,0.95)] border-pink-300',
    ringColor: 'rgba(236,72,153,0.95)',
    textGradient: 'from-amber-200 via-pink-300 to-violet-300',
    badgeBg: 'bg-pink-500/30 border-pink-300/85',
    icon: Sparkles,
  },
};

export interface SpecialReleaseOverlayProps {
  title: string;
  tone?: DamageType;
  subtitle?: string;
  onRelease: () => void;
}

/**
 * Battle-screen-scoped glowing edge overlay shown during `await_release`.
 * Lights up ONLY the Battle Arena edges so the Slot Machine drums below stay 100% visible!
 * Tapping either this overlay OR the Slot Machine triggers the spell.
 */
export function SpecialReleaseOverlay({
  title,
  tone = 'general',
  subtitle,
  onRelease,
}: SpecialReleaseOverlayProps) {
  const style = TONE_STYLES[tone] ?? TONE_STYLES.general;
  const Icon = style.icon;

  return (
    <button
      type="button"
      onClick={onRelease}
      aria-label={`${title} ready. Tap battle screen or slot machine to release!`}
      className="absolute inset-0 z-30 flex flex-col items-center justify-center overflow-hidden bg-slate-950/38 p-4 text-center focus:outline-none"
    >
      {/* Glowing border strictly inside the battle arena edges */}
      <div
        aria-hidden="true"
        className={`pointer-events-none absolute inset-0 animate-pulse border-[5px] ${style.borderGlow}`}
      />
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-1.5 rounded-2xl border border-white/45 opacity-85"
        style={{ boxShadow: `0 0 22px ${style.ringColor}` }}
      />

      <div className="relative z-10 flex flex-col items-center gap-2">
        <div
          className={`flex h-12 w-12 animate-bounce items-center justify-center rounded-full border-2 shadow-xl ${style.badgeBg}`}
        >
          <Icon className="h-6 w-6 text-white drop-shadow-[0_0_8px_rgba(255,255,255,0.9)]" />
        </div>

        <h2
          className={`bg-gradient-to-r bg-clip-text text-xl font-black tracking-wide text-transparent uppercase drop-shadow-[0_3px_10px_rgba(0,0,0,0.95)] ${style.textGradient}`}
        >
          {title} READY
        </h2>

        {subtitle && (
          <p className="max-w-[260px] rounded-full border border-white/20 bg-slate-950/85 px-2.5 py-0.5 text-[10px] font-bold text-slate-100">
            {subtitle}
          </p>
        )}

        <p className="animate-pulse text-[11px] font-black tracking-widest text-white uppercase drop-shadow-[0_2px_8px_rgba(0,0,0,0.95)]">
          tap battle or slots to release !!!
        </p>
      </div>
    </button>
  );
}
