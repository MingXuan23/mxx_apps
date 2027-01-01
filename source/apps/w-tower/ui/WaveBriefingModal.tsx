import { useEffect, useState } from 'react';
import { HelpCircle, Play, Sparkles } from 'lucide-react';
import { FAMILY_WEAKNESS_STONES, STONE_META } from '../engine/constants';
import { BOSS_DEFS } from '../engine/enemies';
import type { BossId, ElementalStoneType, GameState } from '../engine/types';
import { BossSprite } from './BossSprite';
import { StoneSprite } from './StoneSprite';

interface WaveBriefingModalProps {
  state: GameState;
  onStartWave: (chosenStarter?: ElementalStoneType) => void;
  onInspectBoss: (bossId: BossId) => void;
  onOpenTutorial: () => void;
}

export function WaveBriefingModal({
  state,
  onStartWave,
  onInspectBoss,
  onOpenTutorial,
}: WaveBriefingModalProps) {
  const [selectedStarter, setSelectedStarter] = useState<ElementalStoneType | undefined>(
    state.starterChoices[0],
  );

  useEffect(() => {
    if (state.phase === 'wave-briefing' && state.starterChoices.length > 0) {
      setSelectedStarter(state.starterChoices[0]);
    }
  }, [state.phase, state.starterChoices]);

  if (state.phase !== 'wave-briefing') return null;

  const isWave1StarterPick =
    state.wave === 1 && !state.selectedStarterStone && state.starterChoices.length > 0;
  const totalSec = state.waveHalfDuration * 2;

  return (
    <div
      role="dialog"
      aria-label={`Wave ${state.wave} Briefing`}
      className="absolute inset-0 z-40 flex max-h-full items-center overflow-y-auto overscroll-contain bg-slate-950/88 p-3 backdrop-blur-sm"
    >
      <div className="mx-auto my-auto w-full max-w-xs rounded-2xl border border-amber-400/55 bg-slate-900 p-3.5 shadow-2xl">
        <div className="flex items-center justify-between gap-2">
          <span className="rounded-full bg-indigo-500/20 px-2 py-0.5 text-[9px] font-black tracking-wider text-indigo-200 uppercase">
            {state.isEndless ? 'Endless' : 'Campaign'}
          </span>
          <div className="flex items-center gap-1.5">
            <span className="font-mono text-[10px] font-bold text-slate-400">
              {totalSec}s
            </span>
            <button
              type="button"
              onClick={onOpenTutorial}
              aria-label="Open how to play tutorial"
              className="rounded-full border border-slate-700 bg-slate-800 p-0.5 text-slate-300 hover:text-amber-200"
            >
              <HelpCircle className="h-3.5 w-3.5" />
            </button>
          </div>
        </div>

        <h2 className="mt-1.5 text-lg font-black text-amber-300">
          Wave {state.wave}: <span className="uppercase text-white">{state.family}</span>
        </h2>
        <div className="mt-0.5 flex items-center gap-1.5 text-[10px] text-slate-300">
          <span>Weak:</span>
          {FAMILY_WEAKNESS_STONES[state.family].map((st) => (
            <span
              key={st}
              className="inline-flex items-center gap-0.5 rounded bg-slate-800 px-1 py-0.5 text-[9px] font-bold text-white"
            >
              <StoneSprite type={st} size={13} />
              {STONE_META[st].name}
            </span>
          ))}
          {state.family === 'dragon' && (
            <span className="rounded bg-slate-800 px-1 py-0.5 text-[9px] font-bold text-rose-200">
              🎯 1-Target
            </span>
          )}
          <span className="font-mono text-[9px] font-black text-rose-300">+35%</span>
        </div>

        {/* Known Wave Boss Preview (tap for Boss Info) */}
        {state.upcomingBossId && (
          <button
            type="button"
            onClick={() => onInspectBoss(state.upcomingBossId!)}
            className="mt-2.5 flex w-full items-center gap-2 rounded-xl border border-rose-500/40 bg-rose-950/35 px-2.5 py-1.5 text-left transition hover:bg-rose-950/55 active:scale-[0.98]"
          >
            <BossSprite bossId={state.upcomingBossId} size={32} />
            <div className="min-w-0 flex-1">
              <div className="text-[8px] font-black text-rose-300 uppercase">Boss</div>
              <div className="truncate text-xs font-black text-white">
                {BOSS_DEFS[state.upcomingBossId].name}
              </div>
            </div>
            <span className="shrink-0 rounded-full border border-rose-400/50 px-2 py-0.5 text-[9px] font-black text-rose-200">
              Info
            </span>
          </button>
        )}

        {/* Wave 1: Select 1 of 3 Starter Elemental Stones */}
        {isWave1StarterPick && (
          <div className="mt-3 rounded-xl border border-amber-400/35 bg-slate-950/70 p-2.5">
            <div className="text-[10px] font-black tracking-wide text-amber-300 uppercase">
              Pick Starter Stone
            </div>
            <div className="mt-2 grid grid-cols-3 gap-1.5">
              {state.starterChoices.map((st) => {
                const active = selectedStarter === st;
                return (
                  <button
                    key={st}
                    type="button"
                    onClick={() => setSelectedStarter(st)}
                    style={{
                      borderColor: active ? STONE_META[st].color : undefined,
                    }}
                    className={`flex flex-col items-center gap-1 rounded-xl border-2 p-2 text-center transition active:scale-95 ${
                      active
                        ? 'bg-slate-800 shadow-lg'
                        : 'border-slate-800 bg-slate-900/70 opacity-80 hover:opacity-100'
                    }`}
                  >
                    <StoneSprite type={st} tier={1} size={26} />
                    <span className="text-[10px] font-black text-white">
                      {STONE_META[st].name}
                    </span>
                    <span className="text-[8px] leading-tight text-slate-300">
                      {STONE_META[st].shortDesc}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>
        )}

        {/* Newly Unlocked Stone Notice (Waves 2+) */}
        {!isWave1StarterPick && state.newlyUnlockedStone && (
          <div className="mt-3 flex items-center gap-2.5 rounded-xl border border-emerald-400/40 bg-emerald-950/40 p-2">
            <StoneSprite type={state.newlyUnlockedStone} tier={1} size={26} />
            <div className="text-left">
              <div className="text-[9px] font-black text-emerald-300 uppercase">
                Unlocked
              </div>
              <div className="text-xs font-bold text-white">
                {STONE_META[state.newlyUnlockedStone].name}{' '}
                <span className="text-[10px] font-normal text-slate-300">
                  · {STONE_META[state.newlyUnlockedStone].shortDesc}
                </span>
              </div>
            </div>
          </div>
        )}

        {/* Active Challenges Shown Before Wave Starts */}
        <div className="mt-3 space-y-1.5">
          <div className="flex items-center gap-1 text-[10px] font-black text-amber-200 uppercase">
            <Sparkles className="h-3 w-3" />
            Challenge{state.challenges.length > 1 ? 's' : ''}
          </div>
          {state.challenges.map((ch) => (
            <div
              key={ch.id}
              className="flex items-center justify-between gap-2 rounded-lg border border-slate-700 bg-slate-800/75 px-2.5 py-1.5"
            >
              <span className="text-[10px] font-bold text-white">{ch.label}</span>
              <span className="shrink-0 rounded bg-slate-950/90 px-1.5 py-0.5 text-[8px] font-black text-amber-300 uppercase">
                {ch.tier}
              </span>
            </div>
          ))}
        </div>

        <button
          type="button"
          onClick={() => onStartWave(selectedStarter)}
          className="mt-3.5 inline-flex w-full items-center justify-center gap-2 rounded-xl bg-gradient-to-b from-amber-300 to-amber-500 py-2.5 text-sm font-black text-slate-950 shadow-lg shadow-amber-500/30 transition hover:brightness-110 active:scale-95"
        >
          <Play className="h-4 w-4 fill-current" />
          Start Wave {state.wave}
        </button>
      </div>
    </div>
  );
}
