import { Shield, X } from 'lucide-react';
import {
  BASE_TOWER_ATTACK_INTERVAL,
  BASE_TOWER_DAMAGE,
  STONE_META,
  TOWER_SIDES,
} from '../engine/constants';
import { getActiveAutoGenInterval } from '../engine/stoneQueue';
import type { GameState } from '../engine/types';

interface StatsModalProps {
  open: boolean;
  state: GameState;
  longPressPausesWave: boolean;
  onTogglePauseSetting: () => void;
  onClose: () => void;
}

export function StatsModal({
  open,
  state,
  longPressPausesWave,
  onTogglePauseSetting,
  onClose,
}: StatsModalProps) {
  if (!open) return null;

  const unlockedTowers = TOWER_SIDES.map((s) => state.towers[s]).filter((t) => t.unlocked);
  const wallPct = Math.round((state.wall.hp / Math.max(1, state.wall.maxHp)) * 100);
  const autoInterval = getActiveAutoGenInterval(state);

  return (
    <div
      role="dialog"
      aria-label="Wizard, tower, and wall stats"
      className="absolute inset-0 z-50 flex max-h-full items-center overflow-y-auto overscroll-contain bg-slate-950/80 p-3 backdrop-blur-sm"
      onClick={onClose}
    >
      <div
        className="mx-auto my-auto flex max-h-[88dvh] w-full max-w-xs flex-col overflow-hidden rounded-2xl border border-amber-400/50 bg-slate-900 shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex shrink-0 items-center justify-between border-b border-slate-800 px-3.5 py-2.5">
          <h2 className="text-sm font-black text-amber-300">Battle Stats</h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close stats"
            className="rounded-lg p-1 text-slate-400 hover:bg-slate-800 hover:text-white"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="flex-1 space-y-2.5 overflow-y-auto overscroll-contain p-3">
          {/* Stone Wall */}
          <div className="rounded-xl border border-slate-800 bg-slate-800/50 p-2.5">
            <div className="flex items-center justify-between text-xs font-black text-white">
              <span className="inline-flex items-center gap-1">
                <Shield className="h-3.5 w-3.5 text-emerald-400" />
                Stone Wall
              </span>
              <span className="font-mono text-emerald-300">
                {Math.round(state.wall.hp)} / {Math.round(state.wall.maxHp)} ({wallPct}%)
              </span>
            </div>
            <div className="mt-1.5 h-1.5 w-full overflow-hidden rounded-full bg-slate-950">
              <div
                className="h-full bg-emerald-400"
                style={{ width: `${Math.max(0, Math.min(100, wallPct))}%` }}
              />
            </div>
            <div className="mt-1.5 flex flex-wrap gap-x-3 gap-y-0.5 text-[10px] text-slate-300">
              <span>
                Shield:{' '}
                <strong className="text-sky-300">
                  {Math.round(state.wall.shield)}
                  {state.wall.shieldRemaining > 0 ? ` (${state.wall.shieldRemaining.toFixed(0)}s)` : ''}
                </strong>
              </span>
              <span>
                Def: <strong className="text-white">+{Math.round(state.wall.defenseBonus * 100)}%</strong>
              </span>
              <span>
                Reflect: <strong className="text-lime-300">{Math.round(state.wall.reflectRatio * 100)}%</strong>
              </span>
              {state.wall.knockbackCharges > 0 && (
                <span>
                  Wards: <strong className="text-amber-300">×{state.wall.knockbackCharges}</strong>
                </span>
              )}
            </div>
          </div>

          {/* Global Wizard Bonuses */}
          <div className="rounded-xl border border-slate-800 bg-slate-800/50 p-2.5">
            <div className="text-[10px] font-black tracking-wide text-amber-300 uppercase">
              Global Wizard Bonuses
            </div>
            <div className="mt-1.5 grid grid-cols-2 gap-x-2 gap-y-1 text-[10px] text-slate-300">
              <span>Power: <strong className="text-white">+{state.permBuffs.bonusPower}</strong></span>
              <span>Fire Rate: <strong className="text-white">+{Math.round(state.permBuffs.fireRateBonus * 100)}%</strong></span>
              <span>Fire Pwr: <strong className="text-orange-300">+{state.permBuffs.firePower}</strong></span>
              <span>Soul Pwr: <strong className="text-purple-300">+{state.permBuffs.soulPower}</strong></span>
              <span>Boss Dmg: <strong className="text-rose-300">+{state.permBuffs.bossDamage}</strong></span>
              <span>Armor Shred: <strong className="text-red-300">+{state.permBuffs.armorShred}</strong></span>
              <span>Merge CD: <strong className="text-amber-200">-{Math.round(state.permBuffs.mergeCooldownReduction * 100)}%</strong></span>
              <span>Summon Cap: <strong className="text-purple-200">{6 + state.permBuffs.summonCapBonus}</strong></span>
            </div>
            {autoInterval !== null && (
              <div className="mt-1.5 text-[10px] font-bold text-teal-300">
                Auto-Gen Active: 1 orb / {autoInterval}s
              </div>
            )}
          </div>

          {/* Unlocked Wizard Towers & Active Buffs */}
          <div className="space-y-2">
            {unlockedTowers.map((t) => {
              const label = t.side === 'center' ? 'Center Wizard' : t.side === 'left' ? 'Left Wizard' : 'Right Wizard';
              const effDmg = Math.round(
                (BASE_TOWER_DAMAGE + t.upgrades.bonusPower + state.permBuffs.bonusPower) *
                  (t.tempBuff?.damageMult ?? 1),
              );
              const effRate = (
                (1 +
                  state.permBuffs.fireRateBonus +
                  t.upgrades.fireRateBonus +
                  (t.tempBuff ? t.tempBuff.fireRateMult - 1 : 0) +
                  (t.rotationHasteRemaining > 0 ? 0.25 : 0)) /
                BASE_TOWER_ATTACK_INTERVAL
              ).toFixed(2);

              return (
                <div
                  key={t.side}
                  className="rounded-xl border border-slate-800 bg-slate-800/50 p-2.5"
                >
                  <div className="flex items-center justify-between text-xs font-black text-white">
                    <span>
                      {label} <span className="text-amber-300">Lv{t.upgrades.level}</span>{' '}
                      <span className="text-[10px] text-sky-300">(◎×{t.hex.pointerCount})</span>
                    </span>
                    <span className="font-mono text-indigo-200">
                      {Math.round(t.hp)}/{Math.round(t.maxHp)} HP
                    </span>
                  </div>
                  <div className="mt-1 flex gap-3 text-[10px] text-slate-300">
                    <span>DMG <strong className="text-white">{effDmg}</strong></span>
                    <span>SPD <strong className="text-white">{effRate}/s</strong></span>
                    <span>Q <strong className="text-amber-300">{t.queuedSpellAttacks.length}/5</strong></span>
                    {t.shield > 0 && (
                      <span>SHD <strong className="text-sky-300">{Math.round(t.shield)}</strong></span>
                    )}
                  </div>
                  {t.hastedAttacksRemaining > 0 && (
                    <div className="mt-1 text-[9px] font-bold text-teal-300">
                      Time Haste: Next {t.hastedAttacksRemaining} attacks (2.2×)
                    </div>
                  )}

                  {/* Active Buffs */}
                  <div className="mt-1.5 flex flex-col gap-1">
                    {t.tempBuff ? (
                      <div
                        className={`rounded-lg border px-2 py-1 text-[10px] ${
                          t.tempBuff.remaining <= 3.0
                            ? 'animate-pulse border-red-400 bg-red-950/60'
                            : 'border-amber-400/50 bg-slate-900/90'
                        }`}
                      >
                        <div className="flex items-center justify-between font-bold text-slate-100">
                          <span>
                            General T{t.tempBuff.tier} · Stack {t.tempBuff.stacks}/3
                          </span>
                          <span
                            className={`font-mono ${
                              t.tempBuff.remaining <= 3.0 ? 'text-red-300' : 'text-amber-300'
                            }`}
                          >
                            {t.tempBuff.remaining.toFixed(1)}s
                          </span>
                        </div>
                        <div className="text-[9px] font-bold text-amber-200">
                          Effect:{' '}
                          {t.tempBuff.attackEffect === 'split-shot'
                            ? `Split-Shot (${1 + t.tempBuff.stacks} bolts)`
                            : t.tempBuff.attackEffect === 'pierce-lance'
                              ? 'Pierce Lance'
                              : 'Nova Burst (AoE)'}
                        </div>
                        <div className="text-[9px] text-slate-300">
                          +{Math.round((t.tempBuff.damageMult - 1) * 100)}% Dmg · +
                          {Math.round((t.tempBuff.fireRateMult - 1) * 100)}% Rate · +
                          {Math.round(t.tempBuff.critChance * 100)}% Crit
                        </div>
                      </div>
                    ) : (
                      <div className="text-[9px] text-slate-500">No General buff active</div>
                    )}

                    {t.rotationHasteRemaining > 0 && (
                      <div className="rounded-lg border border-teal-400/50 bg-teal-950/60 px-2 py-1 text-[10px] font-bold text-teal-200">
                        Time Rotation Haste: {t.rotationHasteRemaining.toFixed(1)}s (+45% speed)
                      </div>
                    )}
                    {t.capstoneWindow && (
                      <div className="rounded-lg border border-amber-400/50 bg-amber-950/50 px-2 py-1 text-[10px] font-bold text-amber-200">
                        {STONE_META[t.capstoneWindow.type].name} T7 Window: {t.capstoneWindow.remaining.toFixed(1)}s
                      </div>
                    )}
                    {t.stunRemaining > 0 && (
                      <div className="rounded-lg border border-red-400/50 bg-red-950/50 px-2 py-1 text-[10px] font-bold text-red-200">
                        Stunned: {t.stunRemaining.toFixed(1)}s
                      </div>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </div>

        {/* Shared Pause Wave Setting */}
        <div className="flex shrink-0 items-center justify-between border-t border-slate-800 bg-slate-950/60 px-3.5 py-2.5">
          <span className="text-[10px] font-bold text-slate-300">Pause wave on Info / Stats</span>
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
