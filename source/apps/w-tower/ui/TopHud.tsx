import { BookOpen, HelpCircle, Pause, Play, Shield, Volume2, VolumeX } from 'lucide-react';
import { FAMILY_WEAKNESS_STONES } from '../engine/constants';
import type { GameState } from '../engine/types';
import { StoneSprite } from './StoneSprite';

interface TopHudProps {
  state: GameState;
  sfxEnabled: boolean;
  onToggleMute: () => void;
  onTogglePause: () => void;
  onToggleSpeed: () => void;
  onOpenCodex: () => void;
  onOpenStats: () => void;
  onOpenTutorial: () => void;
}

export function TopHud({
  state,
  sfxEnabled,
  onToggleMute,
  onTogglePause,
  onToggleSpeed,
  onOpenCodex,
  onOpenStats,
  onOpenTutorial,
}: TopHudProps) {
  const pct = Math.round(state.waveProgress * 100);
  const elitePct = Math.round(state.eliteThreshold * 100);
  const weakStones = FAMILY_WEAKNESS_STONES[state.family];

  return (
    <header className="relative z-20 flex h-11 w-full shrink-0 items-center gap-1 border-b border-amber-500/25 bg-slate-950/90 px-2 pl-14 backdrop-blur-sm lg:pl-2.5">
      {/* Wave + Family + Progress */}
      <div className="flex min-w-0 flex-1 flex-col gap-0.5">
        <div className="flex items-center justify-between gap-1 text-[10px] leading-none font-bold">
          <span className="truncate text-amber-300">
            W{state.wave} {state.isEndless ? 'END' : ''} ·{' '}
            <span className="uppercase text-slate-200">{state.family}</span>
          </span>
          {state.waveStage === 'elite-prep' && state.prepCountdown !== null ? (
            <span className="shrink-0 rounded bg-amber-500/85 px-1 py-0.5 font-mono text-[9px] text-slate-950">
              ELITE {Math.max(0, Math.ceil(state.prepCountdown))}s
            </span>
          ) : state.waveStage === 'phase1-clear-gate' ? (
            <span className="shrink-0 rounded bg-sky-500/80 px-1 py-0.5 font-mono text-[9px] text-white">
              CLEAR!
            </span>
          ) : state.waveStage === 'boss-prep' && state.prepCountdown !== null ? (
            <span className="shrink-0 rounded bg-rose-500/90 px-1 py-0.5 font-mono text-[9px] text-white">
              BOSS {Math.max(0, Math.ceil(state.prepCountdown))}s
            </span>
          ) : state.endlessBossTimer !== null ? (
            <span className="shrink-0 rounded bg-red-600/80 px-1 py-0.5 font-mono text-[9px] text-white">
              BOSS {Math.max(0, Math.ceil(state.endlessBossTimer))}s
            </span>
          ) : state.waveBossSpawned ? (
            <span className="shrink-0 text-[9px] text-rose-400">BOSS</span>
          ) : (
            <span className="shrink-0 font-mono text-[9px] text-slate-400">{pct}%</span>
          )}
        </div>
        <div className="relative h-1.5 w-full overflow-hidden rounded-full bg-slate-800">
          <div
            className="h-full bg-gradient-to-r from-indigo-500 via-purple-500 to-amber-400 transition-all duration-150"
            style={{ width: `${pct}%` }}
          />
          <span
            className="absolute top-0 bottom-0 w-0.5 bg-yellow-300/80"
            style={{ left: `${elitePct}%` }}
            title={`Elites at ${elitePct}%`}
          />
        </div>
        <div className="flex items-center gap-1 text-[8px] leading-none text-slate-400">
          <span>Weak:</span>
          {weakStones.map((st) => (
            <StoneSprite key={st} type={st} size={11} />
          ))}
          {state.family === 'dragon' && <span className="text-[9px]" title="Single-target bonus">🎯</span>}
          <span className="font-mono text-[8px] font-bold text-rose-300">+35%</span>
        </div>
      </div>

      {/* 1x / 2x Office Speed Toggle */}
      <button
        type="button"
        onClick={onToggleSpeed}
        aria-label="Toggle game speed"
        className={`inline-flex h-7 min-w-7 shrink-0 items-center justify-center rounded-lg border px-1 font-mono text-[10px] font-black transition active:scale-95 ${
          state.gameSpeed === 2
            ? 'border-amber-300 bg-amber-400 text-slate-950'
            : 'border-slate-700 bg-slate-900 text-slate-300 hover:border-amber-400/50'
        }`}
      >
        {state.gameSpeed}×
      </button>

      {/* Tutorial Help */}
      <button
        type="button"
        onClick={onOpenTutorial}
        aria-label="Open how to play tutorial"
        title="How to Play"
        className="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-lg border border-slate-700 bg-slate-900 text-slate-300 transition hover:border-amber-400/50 active:scale-95"
      >
        <HelpCircle className="h-3.5 w-3.5" />
      </button>

      {/* Wizard, Tower & Wall Stats */}
      <button
        type="button"
        onClick={onOpenStats}
        aria-label="Open wizard, tower, and wall stats"
        title="Stats"
        className="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-lg border border-amber-400/50 bg-amber-500/15 text-amber-200 transition hover:bg-amber-500/25 active:scale-95"
      >
        <Shield className="h-3.5 w-3.5" />
      </button>

      {/* Codex */}
      <button
        type="button"
        onClick={onOpenCodex}
        aria-label="Open Arcane Codex"
        className="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-lg border border-slate-700 bg-slate-900 text-slate-300 transition hover:border-amber-400/50 active:scale-95"
      >
        <BookOpen className="h-3.5 w-3.5" />
      </button>

      {/* Mute */}
      <button
        type="button"
        onClick={onToggleMute}
        aria-label={sfxEnabled ? 'Mute audio' : 'Unmute audio'}
        className="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-lg border border-slate-700 bg-slate-900 text-slate-300 transition hover:border-amber-400/50 active:scale-95"
      >
        {sfxEnabled ? <Volume2 className="h-3.5 w-3.5" /> : <VolumeX className="h-3.5 w-3.5 text-slate-500" />}
      </button>

      {/* Pause */}
      <button
        type="button"
        onClick={onTogglePause}
        aria-label={state.phase === 'paused' ? 'Resume game' : 'Pause game'}
        className="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-lg border border-slate-700 bg-slate-900 text-slate-300 transition hover:border-amber-400/50 active:scale-95"
      >
        {state.phase === 'paused' ? <Play className="h-3.5 w-3.5" /> : <Pause className="h-3.5 w-3.5" />}
      </button>
    </header>
  );
}
