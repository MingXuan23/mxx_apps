import type { GameMode } from '../types';

interface VerticalJourneyBarProps {
  mode: GameMode;
  currentZ: number;
  totalDistanceM: number | null;
  stuntTokens: Array<{ id: string; z: number }>;
  checkpointZs?: number[];
  completedStuntIds: string[];
}

/**
 * Slim left-edge Linear Vertical Journey Progress Bar.
 * - Level Mode: Static 0 m -> 5000 m track showing exact fixed locations of stunt tokens & checkpoints.
 * - Endless Mode: Rolling scrolling horizon window (-100 m behind to +600 m ahead).
 * Color coding:
 * - Gold/Amber = Explorable / uncollected stunt token
 * - Emerald/Cyan = Completed stunt token
 * - Cyan bar tick = Guaranteed power-up checkpoint gate
 */
export function VerticalJourneyBar({
  mode,
  currentZ,
  totalDistanceM,
  stuntTokens,
  checkpointZs = [],
  completedStuntIds,
}: VerticalJourneyBarProps) {
  const completedSet = new Set(completedStuntIds);

  const isLevel = mode === 'level' && totalDistanceM !== null && totalDistanceM > 0;
  const windowMin = isLevel ? 0 : currentZ - 100;
  const windowMax = isLevel ? totalDistanceM : currentZ + 600;
  const span = Math.max(1, windowMax - windowMin);

  const toPercentBottom = (z: number) => Math.max(0, Math.min(100, ((z - windowMin) / span) * 100));
  const riderPct = toPercentBottom(currentZ);

  const visibleTokens = stuntTokens.filter((t) => t.z >= windowMin - 15 && t.z <= windowMax + 15);
  const visibleCheckpoints = checkpointZs.filter((z) => z >= windowMin && z <= windowMax);

  return (
    <div
      aria-label={isLevel ? 'Level journey progress bar' : 'Endless scrolling journey bar'}
      className="pointer-events-none relative flex h-full w-6 flex-col items-center justify-between py-2 select-none"
    >
      {/* Top endpoint icon */}
      <span className="text-[11px] leading-none drop-shadow">
        {isLevel ? '🏁' : '∞'}
      </span>

      {/* Track rail */}
      <div className="relative my-1.5 w-2 flex-1 rounded-full bg-slate-950/65 ring-1 ring-white/25 backdrop-blur-sm">
        {/* Progress fill */}
        <div
          className={`absolute right-0 bottom-0 left-0 rounded-full transition-all duration-100 ${
            isLevel
              ? 'bg-gradient-to-t from-cyan-400 via-emerald-400 to-amber-300'
              : 'bg-gradient-to-t from-cyan-400/90 to-cyan-300/40'
          }`}
          style={{ height: `${riderPct}%` }}
        />

        {/* Guaranteed Checkpoint tick markers */}
        {visibleCheckpoints.map((cpZ) => (
          <span
            key={`cp-${cpZ}`}
            style={{ bottom: `${toPercentBottom(cpZ)}%` }}
            title="Guaranteed Power-Up Checkpoint"
            className="absolute left-1/2 h-0.5 w-4 -translate-x-1/2 translate-y-1/2 rounded-full bg-cyan-300 shadow-[0_0_6px_rgba(34,211,238,0.95)]"
          />
        ))}

        {/* Puzzle Stunt Token nodes */}
        {visibleTokens.map((token) => {
          const pct = toPercentBottom(token.z);
          const done = completedSet.has(token.id);
          return (
            <span
              key={token.id}
              style={{ bottom: `${pct}%` }}
              title={done ? 'Completed Stunt' : 'Explorable Stunt'}
              className={`absolute left-1/2 h-3 w-3 -translate-x-1/2 translate-y-1/2 rotate-45 rounded-[2px] border transition-transform ${
                done
                  ? 'border-emerald-100 bg-emerald-400 shadow-[0_0_8px_rgba(52,211,153,0.9)]'
                  : 'animate-pulse border-amber-100 bg-amber-400 shadow-[0_0_8px_rgba(251,191,36,0.95)]'
              }`}
            />
          );
        })}

        {/* Rider marker */}
        <span
          style={{ bottom: `${riderPct}%` }}
          className="absolute left-1/2 h-3.5 w-3.5 -translate-x-1/2 translate-y-1/2 rounded-full border-2 border-white bg-rose-500 shadow-[0_0_10px_rgba(244,63,94,0.9)]"
        />
      </div>

      {/* Bottom mode indicator */}
      <span className="text-[8px] font-bold tracking-tight text-white/80">
        {isLevel ? '0k' : `${(currentZ / 1000).toFixed(1)}`}
      </span>
    </div>
  );
}
