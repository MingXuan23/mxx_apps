import { X } from 'lucide-react';
import { FAMILY_WEAKNESS_STONES } from '../engine/constants';
import { BOSS_DEFS, getWaveScale } from '../engine/enemies';
import type { BossId, ElementalStoneType, GameState } from '../engine/types';
import { BossSprite } from './BossSprite';
import { StoneSprite } from './StoneSprite';

interface BossInfoModalProps {
  bossId: BossId | null;
  state: GameState;
  longPressPausesWave: boolean;
  onTogglePauseSetting: () => void;
  onClose: () => void;
}

export function BossInfoModal({
  bossId,
  state,
  longPressPausesWave,
  onTogglePauseSetting,
  onClose,
}: BossInfoModalProps) {
  if (!bossId) return null;
  const def = BOSS_DEFS[bossId];
  const liveBoss = state.bosses.find((b) => b.bossId === bossId);
  const scale = getWaveScale(state.wave, state.isEndless);
  const maxHp = liveBoss ? liveBoss.maxHp : Math.round(def.baseHp * scale);
  const hp = liveBoss ? Math.max(0, Math.round(liveBoss.hp)) : maxHp;

  return (
    <div
      role="dialog"
      aria-label="Boss info"
      className="absolute inset-0 z-50 flex max-h-full items-center overflow-y-auto overscroll-contain bg-slate-950/82 p-3 backdrop-blur-sm"
      onClick={onClose}
    >
      <div
        className="mx-auto my-auto w-full max-w-xs rounded-2xl border-2 border-rose-500/60 bg-slate-900 p-3.5 shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start justify-between gap-2">
          <div className="flex items-center gap-2.5">
            <div className="rounded-xl border border-slate-700 bg-slate-950 p-1">
              <BossSprite bossId={bossId} size={52} />
            </div>
            <div>
              <span className="rounded bg-rose-500/20 px-1.5 py-0.5 text-[8px] font-black text-rose-300 uppercase">
                {def.family} boss
              </span>
              <h3 className="mt-1 text-base font-black text-white">{def.name}</h3>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close boss info"
            className="rounded-lg p-1 text-slate-400 hover:bg-slate-800 hover:text-white"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="mt-3 grid grid-cols-3 gap-1.5 text-center text-[10px]">
          <div className="rounded-lg border border-slate-800 bg-slate-800/60 p-1.5">
            <div className="text-[8px] font-bold text-slate-400 uppercase">HP</div>
            <div className="font-mono font-black text-rose-300">
              {liveBoss ? `${hp}/${maxHp}` : maxHp}
            </div>
          </div>
          <div className="rounded-lg border border-slate-800 bg-slate-800/60 p-1.5">
            <div className="text-[8px] font-bold text-slate-400 uppercase">Armor</div>
            <div className="font-mono font-black text-slate-100">{def.armor}</div>
          </div>
          <div className="rounded-lg border border-slate-800 bg-slate-800/60 p-1.5">
            <div className="text-[8px] font-bold text-slate-400 uppercase">Cooldown</div>
            <div className="font-mono font-black text-amber-300">{def.cooldown}s</div>
          </div>
        </div>

        <div className="mt-2.5 rounded-xl border border-slate-800 bg-slate-950/75 p-2.5">
          <div className="flex items-center justify-between text-[9px] font-black text-amber-300 uppercase">
            <span>Boss Magic Hex</span>
            <span className="text-rose-300">3× ➜ ⚡ ULTRA</span>
          </div>
          <div className="mt-1.5 flex items-center gap-1.5">
            {def.hexStones
              .filter((s): s is ElementalStoneType => s !== null)
              .map((st, idx) => (
                <span
                  key={`${st}-${idx}`}
                  className="flex h-7 w-7 items-center justify-center rounded-lg border border-rose-500/40 bg-slate-900"
                >
                  <StoneSprite type={st} size={20} />
                </span>
              ))}
            <span className="ml-auto rounded bg-emerald-500/20 px-1.5 py-0.5 font-mono text-[8px] font-black text-emerald-300">
              Drops Stone!
            </span>
          </div>
        </div>

        <div className="mt-2 flex items-center gap-1.5 rounded-xl border border-rose-500/40 bg-rose-950/40 px-2.5 py-1.5 text-[10px]">
          <span className="font-bold text-rose-300">Weak +35%:</span>
          {FAMILY_WEAKNESS_STONES[def.family].map((st) => (
            <StoneSprite key={st} type={st} size={16} />
          ))}
          {def.family === 'dragon' && <span className="text-xs">🎯</span>}
        </div>

        <div className="mt-3 flex items-center justify-between border-t border-slate-800 pt-2">
          <span className="text-[10px] text-slate-400">Pause wave on Info / Stats</span>
          <button
            type="button"
            onClick={onTogglePauseSetting}
            className={`rounded-full px-2.5 py-0.5 text-[10px] font-black transition ${
              longPressPausesWave
                ? 'bg-amber-400 text-slate-950'
                : 'bg-slate-800 text-slate-400'
            }`}
          >
            {longPressPausesWave ? 'PAUSE ON' : 'LIVE PLAY'}
          </button>
        </div>
      </div>
    </div>
  );
}
