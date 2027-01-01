import { HelpCircle, Play, RotateCcw } from 'lucide-react';
import type { WTowerProfile } from '../engine/types';

interface TitleOverlayProps {
  profile: WTowerProfile;
  hasResumeRun: boolean;
  onStart: () => void;
  onResume: () => void;
  onOpenTutorial: () => void;
}

export function TitleOverlay({
  profile,
  hasResumeRun,
  onStart,
  onResume,
  onOpenTutorial,
}: TitleOverlayProps) {
  return (
    <div className="absolute inset-0 z-30 flex max-h-full flex-col items-center overflow-y-auto overscroll-contain bg-gradient-to-b from-slate-950/75 via-indigo-950/80 to-slate-950/95 p-5 text-center backdrop-blur-[2px]">
      <div className="my-auto flex w-full max-w-xs flex-col items-center">
        <span className="rounded-full border border-amber-400/40 bg-amber-500/15 px-3 py-1 text-[10px] font-black tracking-widest text-amber-300 uppercase">
          Arcane Citadel
        </span>
        <h1 className="mt-2.5 text-4xl font-black tracking-tight text-white drop-shadow-[0_3px_0_#78350f]">
          W <span className="text-amber-400">TOWER</span>
        </h1>

        <div className="mt-5 grid w-full grid-cols-2 gap-2 text-center">
          <div className="rounded-xl border border-slate-700/80 bg-slate-900/75 p-2">
            <div className="text-[9px] font-bold text-slate-400 uppercase">Best Wave</div>
            <div className="font-mono text-lg font-black text-amber-300">
              {profile.bestEndlessWave}
            </div>
          </div>
          <div className="rounded-xl border border-slate-700/80 bg-slate-900/75 p-2">
            <div className="text-[9px] font-bold text-slate-400 uppercase">High Score</div>
            <div className="font-mono text-lg font-black text-indigo-200">
              {profile.highestScore}
            </div>
          </div>
        </div>

        <button
          type="button"
          onClick={onStart}
          className="mt-5 inline-flex w-full items-center justify-center gap-2 rounded-2xl bg-gradient-to-b from-amber-300 to-amber-500 py-3.5 text-sm font-black text-slate-950 shadow-lg shadow-amber-500/30 transition hover:brightness-110 active:scale-95"
        >
          <Play className="h-4 w-4 fill-current" />
          Start Defense
        </button>

        {hasResumeRun && (
          <button
            type="button"
            onClick={onResume}
            className="mt-2.5 inline-flex w-full items-center justify-center gap-2 rounded-xl border border-teal-400/60 bg-teal-900/40 py-2.5 text-xs font-black text-teal-100 transition hover:bg-teal-900/65 active:scale-95"
          >
            <RotateCcw className="h-3.5 w-3.5" />
            Resume Saved Run
          </button>
        )}

        <button
          type="button"
          onClick={onOpenTutorial}
          className="mt-2.5 inline-flex w-full items-center justify-center gap-1.5 rounded-xl border border-amber-400/40 bg-slate-900/80 py-2 text-xs font-black text-amber-200 transition hover:bg-slate-800 active:scale-95"
        >
          <HelpCircle className="h-3.5 w-3.5" />
          How to Play
        </button>

        <div className="mt-4 flex flex-wrap items-center justify-center gap-1.5 text-[10px] font-bold text-slate-300">
          <span className="rounded-full border border-slate-700 bg-slate-900/80 px-2.5 py-1">1.5s Auto-Absorb</span>
          <span className="rounded-full border border-slate-700 bg-slate-900/80 px-2.5 py-1">2×Center: Merge</span>
          <span className="rounded-full border border-slate-700 bg-slate-900/80 px-2.5 py-1">📖 3 Ultra Books</span>
        </div>
      </div>
    </div>
  );
}
