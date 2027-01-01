import { Crown, Gift, Sparkles } from 'lucide-react';
import type { BossId, GameState } from '../engine/types';

interface InlineChallengeTrackerProps {
  state: GameState;
  onClaim: (challengeId: string) => void;
  onInspectBoss: (bossId: BossId) => void;
}

export function InlineChallengeTracker({
  state,
  onClaim,
  onInspectBoss,
}: InlineChallengeTrackerProps) {
  if (state.phase !== 'playing') return null;

  const active = state.challenges.filter((c) => !c.claimed);
  const showBossBtn = state.waveStage === 'boss-active' && state.upcomingBossId !== null;
  if (active.length === 0 && !showBossBtn) return null;

  return (
    <div
      aria-label="Active Challenges"
      className="pointer-events-auto absolute top-1.5 right-1.5 z-20 flex max-w-[148px] flex-col items-end gap-1"
    >
      {active.map((ch) => {
        const pct = Math.min(100, Math.round((ch.progress / Math.max(1, ch.target)) * 100));
        if (ch.completed) {
          return (
            <button
              key={ch.id}
              type="button"
              onClick={() => onClaim(ch.id)}
              className="flex w-full animate-pulse items-center justify-between gap-1 rounded-lg border border-amber-300 bg-amber-400 px-2 py-1 text-left text-[9px] font-black text-slate-950 shadow-lg shadow-amber-500/40 transition active:scale-95"
            >
              <span className="inline-flex items-center gap-1 truncate">
                <Gift className="h-3 w-3 shrink-0" />
                CLAIM!
              </span>
              <span className="shrink-0 font-mono text-[8px] uppercase">{ch.tier === 'campaign' ? 'WIN' : ch.tier}</span>
            </button>
          );
        }

        return (
          <div
            key={ch.id}
            className="relative w-full overflow-hidden rounded-lg border border-amber-400/35 bg-slate-950/82 px-1.5 py-1 shadow backdrop-blur-sm"
          >
            <div className="flex items-center justify-between gap-1.5 text-[9px] leading-none font-bold">
              <span className="inline-flex items-center gap-1 truncate text-amber-100">
                <Sparkles className="h-2.5 w-2.5 shrink-0 text-amber-300" />
                <span className="truncate">{ch.label}</span>
              </span>
              <span className="shrink-0 font-mono text-[8px] font-black text-amber-300">
                {Math.floor(ch.progress)}/{ch.target}
              </span>
            </div>
            <div className="mt-1 h-1 w-full overflow-hidden rounded-full bg-slate-800">
              <div
                className="h-full bg-gradient-to-r from-amber-500 to-emerald-400 transition-all duration-150"
                style={{ width: `${pct}%` }}
              />
            </div>
          </div>
        );
      })}

      {showBossBtn && state.upcomingBossId && (
        <button
          type="button"
          onClick={() => onInspectBoss(state.bosses[0]?.bossId ?? state.upcomingBossId!)}
          className="inline-flex items-center gap-1 rounded-full border border-rose-400/70 bg-slate-950/88 px-2 py-0.5 text-[9px] font-black text-rose-200 shadow active:scale-95"
        >
          <Crown className="h-2.5 w-2.5 text-rose-300" />
          Boss Info
        </button>
      )}
    </div>
  );
}
