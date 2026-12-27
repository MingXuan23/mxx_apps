import { BookOpen, Gem, RotateCcw, Volume2, VolumeX, Zap } from 'lucide-react';
import { BIOME_NAMES, getBiomeForStage } from '../registries';

export interface HudBarProps {
  stage: number;
  push: 1 | 2 | 3 | 4 | 5;
  turn: number;
  stones: number;
  speedMultiplier: 1 | 2;
  muted: boolean;
  onToggleSpeed: () => void;
  onToggleMute: () => void;
  onOpenCompendium: () => void;
  onOpenRunMenu: () => void;
  resumedBadge?: string | null;
}

export function HudBar({
  stage,
  push,
  turn,
  stones,
  speedMultiplier,
  muted,
  onToggleSpeed,
  onToggleMute,
  onOpenCompendium,
  onOpenRunMenu,
  resumedBadge,
}: HudBarProps) {
  const biome = getBiomeForStage(stage);
  const isEndless = stage >= 4;

  return (
    <header
      aria-label="Run status HUD"
      className="pointer-events-none absolute top-0 right-0 left-0 z-30 flex items-center justify-between gap-1.5 bg-gradient-to-b from-slate-950/90 via-slate-950/55 to-transparent px-2.5 pt-2.5 pb-4 pl-14"
    >
      {/* Left: Stage / Push / Stones */}
      <div className="pointer-events-auto flex min-w-0 items-center gap-1.5">
        <div
          className="flex shrink-0 items-center gap-1 rounded-full border border-violet-400/35 bg-slate-950/85 px-2.5 py-1 text-[11px] font-black tracking-wide text-violet-200 shadow-sm backdrop-blur-md"
          title={`${BIOME_NAMES[biome]} · Turn ${turn}`}
        >
          <span>{isEndless ? `E${stage - 3}` : `S${stage}`}·P{push}</span>
          <span className="text-[9px] font-semibold text-slate-400">T{turn}</span>
        </div>

        <div
          className="flex shrink-0 items-center gap-1 rounded-full border border-amber-400/35 bg-slate-950/85 px-2 py-1 text-[11px] font-black text-amber-300 shadow-sm backdrop-blur-md"
          aria-label={`Magic Stones: ${stones}`}
        >
          <Gem className="h-3 w-3 text-cyan-300" />
          <span className="font-mono tabular-nums">{stones}</span>
        </div>

        {resumedBadge && (
          <span className="hidden rounded-full border border-emerald-400/30 bg-emerald-500/15 px-1.5 py-0.5 text-[9px] font-bold text-emerald-200 sm:inline-flex">
            {resumedBadge}
          </span>
        )}
      </div>

      {/* Right: Utility Toggles */}
      <div className="pointer-events-auto flex shrink-0 items-center gap-1">
        <button
          type="button"
          onClick={onToggleSpeed}
          aria-label={speedMultiplier === 2 ? 'Speed 2x enabled' : 'Speed 1x enabled'}
          aria-pressed={speedMultiplier === 2}
          title={speedMultiplier === 2 ? 'Animation speed: 2×' : 'Animation speed: 1×'}
          className={`flex h-7 items-center gap-0.5 rounded-full border px-2 text-[10px] font-black transition active:scale-95 ${
            speedMultiplier === 2
              ? 'border-amber-400/60 bg-amber-500/20 text-amber-200'
              : 'border-white/15 bg-slate-950/80 text-slate-200 hover:bg-slate-800/90'
          }`}
        >
          <Zap className="h-3 w-3" />
          {speedMultiplier}×
        </button>

        <button
          type="button"
          onClick={onToggleMute}
          aria-label={muted ? 'Unmute audio' : 'Mute audio'}
          aria-pressed={muted}
          title={muted ? 'Audio muted' : 'Audio on'}
          className={`flex h-7 w-7 items-center justify-center rounded-full border transition active:scale-95 ${
            muted
              ? 'border-rose-400/45 bg-rose-500/15 text-rose-200'
              : 'border-white/15 bg-slate-950/80 text-slate-200 hover:bg-slate-800/90'
          }`}
        >
          {muted ? <VolumeX className="h-3.5 w-3.5" /> : <Volume2 className="h-3.5 w-3.5" />}
        </button>

        <button
          type="button"
          onClick={onOpenCompendium}
          aria-label="Open compendium"
          title="Compendium & Records"
          className="flex h-7 w-7 items-center justify-center rounded-full border border-white/15 bg-slate-950/80 text-violet-200 transition hover:bg-slate-800/90 active:scale-95"
        >
          <BookOpen className="h-3.5 w-3.5" />
        </button>

        <button
          type="button"
          onClick={onOpenRunMenu}
          aria-label="New run or abandon menu"
          title="Run options"
          className="flex h-7 w-7 items-center justify-center rounded-full border border-white/15 bg-slate-950/80 text-slate-300 transition hover:bg-slate-800/90 active:scale-95"
        >
          <RotateCcw className="h-3.5 w-3.5" />
        </button>
      </div>
    </header>
  );
}
