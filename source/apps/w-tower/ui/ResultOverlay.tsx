import { Flame, RotateCcw, Trophy } from 'lucide-react';
import type { GameState } from '../engine/types';

interface ResultOverlayProps {
  state: GameState;
  onEnterEndless: () => void;
  onRestart: () => void;
}

export function ResultOverlay({ state, onEnterEndless, onRestart }: ResultOverlayProps) {
  if (state.phase !== 'victory' && state.phase !== 'gameover') return null;

  const isVictory = state.phase === 'victory';

  return (
    <div
      role="dialog"
      aria-label={isVictory ? 'Campaign Victory' : 'Game Over'}
      className="absolute inset-0 z-40 flex max-h-full items-center overflow-y-auto overscroll-contain bg-slate-950/90 p-4 backdrop-blur-sm"
    >
      <div className="mx-auto my-auto w-full max-w-xs rounded-2xl border border-amber-400/50 bg-slate-900 p-5 text-center shadow-2xl">
        {isVictory ? (
          <Trophy className="mx-auto h-10 w-10 text-amber-400" />
        ) : (
          <Flame className="mx-auto h-10 w-10 text-rose-500" />
        )}
        <h2 className="mt-2 text-xl font-black text-white">
          {isVictory ? 'Citadel Defended!' : 'Towers Fallen'}
        </h2>
        <p className="mt-1 text-xs text-slate-300">
          {isVictory
            ? 'Campaign Waves 1–3 cleared! Unlock Tower 3 and brave Endless Mode.'
            : `Reached Wave ${state.wave}${state.isEndless ? ' (Endless)' : ''}`}
        </p>

        <div className="mt-4 grid grid-cols-2 gap-2 text-left text-[10px]">
          <div className="rounded-lg bg-slate-800/80 p-2">
            <span className="text-slate-400">Score</span>
            <div className="font-mono text-sm font-black text-amber-300">{state.score}</div>
          </div>
          <div className="rounded-lg bg-slate-800/80 p-2">
            <span className="text-slate-400">Kills</span>
            <div className="font-mono text-sm font-black text-white">{state.stats.kills}</div>
          </div>
          <div className="rounded-lg bg-slate-800/80 p-2">
            <span className="text-slate-400">Merges</span>
            <div className="font-mono text-sm font-black text-indigo-200">{state.stats.merges}</div>
          </div>
          <div className="rounded-lg bg-slate-800/80 p-2">
            <span className="text-slate-400">Books Cast</span>
            <div className="font-mono text-sm font-black text-teal-200">{state.stats.booksCast}</div>
          </div>
        </div>

        {isVictory && (
          <button
            type="button"
            onClick={onEnterEndless}
            className="mt-4 w-full rounded-xl bg-gradient-to-b from-amber-300 to-amber-500 py-3 text-sm font-black text-slate-950 shadow-lg shadow-amber-500/30 transition active:scale-95"
          >
            Enter Endless Mode (Tower 3)
          </button>
        )}

        <button
          type="button"
          onClick={onRestart}
          className={`mt-2.5 inline-flex w-full items-center justify-center gap-2 rounded-xl py-2.5 text-xs font-black transition active:scale-95 ${
            isVictory
              ? 'border border-slate-700 bg-slate-800 text-slate-200'
              : 'bg-indigo-600 text-white hover:bg-indigo-500'
          }`}
        >
          <RotateCcw className="h-3.5 w-3.5" />
          New Run
        </button>
      </div>
    </div>
  );
}
