import { X } from 'lucide-react';
import type { GameState } from '../engine/types';

interface ChallengeBannerProps {
  open: boolean;
  state: GameState;
  onClose: () => void;
  onClaim: (challengeId: string) => void;
}

export function ChallengeBanner({ open, state, onClose, onClaim }: ChallengeBannerProps) {
  if (!open) return null;

  return (
    <div
      role="dialog"
      aria-label="Wave Challenges"
      className="absolute inset-0 z-40 flex max-h-full items-center overflow-y-auto overscroll-contain bg-slate-950/80 p-3 backdrop-blur-sm"
    >
      <div className="mx-auto my-auto w-full max-w-xs rounded-2xl border border-amber-400/40 bg-slate-900 p-3.5 shadow-2xl">
        <div className="flex items-center justify-between">
          <h2 className="text-sm font-black text-amber-300">Wave {state.wave} Challenges</h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close challenges"
            className="rounded-lg p-1 text-slate-400 hover:bg-slate-800 hover:text-white"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="mt-3 flex flex-col gap-2">
          {state.challenges.length === 0 && (
            <p className="text-center text-xs text-slate-400">No active challenges.</p>
          )}
          {state.challenges.map((ch) => {
            const pct = Math.min(100, Math.round((ch.progress / Math.max(1, ch.target)) * 100));
            const rewardDesc =
              ch.tier === 'hard'
                ? 'T2–T4 Stone + Upgrade Pick'
                : ch.tier === 'medium'
                  ? 'Upgrade Modal Pick'
                  : 'Elemental Stone + 25% Wall Heal';
            return (
              <div
                key={ch.id}
                className={`rounded-xl border p-2.5 ${
                  ch.claimed
                    ? 'border-slate-800 bg-slate-950/50 opacity-60'
                    : ch.completed
                      ? 'border-amber-400 bg-amber-500/15'
                      : 'border-slate-700 bg-slate-800/60'
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="rounded bg-slate-950/80 px-1.5 py-0.5 text-[8px] font-black text-amber-300 uppercase">
                    {ch.tier}
                  </span>
                  <span className="font-mono text-[10px] text-slate-300">
                    {ch.progress}/{ch.target}
                  </span>
                </div>
                <p className="mt-1 text-xs font-bold text-white">{ch.label}</p>
                <p className="text-[9px] text-slate-400">Reward: {rewardDesc}</p>
                <div className="mt-1.5 h-1.5 w-full overflow-hidden rounded-full bg-slate-950">
                  <div
                    className={`h-full ${ch.completed ? 'bg-amber-400' : 'bg-indigo-500'}`}
                    style={{ width: `${pct}%` }}
                  />
                </div>
                {ch.completed && !ch.claimed && (
                  <button
                    type="button"
                    onClick={() => onClaim(ch.id)}
                    className="mt-2 w-full rounded-lg bg-amber-400 py-1.5 text-xs font-black text-slate-950 transition hover:bg-amber-300 active:scale-95"
                  >
                    Claim Reward
                  </button>
                )}
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}
