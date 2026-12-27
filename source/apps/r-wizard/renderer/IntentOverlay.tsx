import {
  Crosshair,
  Flame,
  Hourglass,
  Skull,
  Snowflake,
  Sparkles,
  Sword,
  Users,
  Wind,
} from 'lucide-react';
import { formatCompactNumber } from '../engine/format';
import { getEnemyDef } from '../registries/enemies';
import { getItemDef } from '../registries/items';
import type { ActiveEnemyState } from '../types';
import type { EnemyScreenAnchor } from './BattleScene3D';

export interface IntentOverlayProps {
  enemies: ActiveEnemyState[];
  anchors: EnemyScreenAnchor[];
  selectedTargetUid: string | null;
  onSelectTarget: (uid: string) => void;
  showEnemyNames?: boolean;
}

/**
 * Retina-sharp HTML/Tailwind overlay projected over BattleScene3D.
 * Shows each living enemy's Intent Telegraph badge, HP/Shield bars,
 * status pills (Burn, Chill, Freeze, Marked, Enraged), and target ring.
 */
export function IntentOverlay({
  enemies,
  anchors,
  selectedTargetUid,
  onSelectTarget,
  showEnemyNames = true,
}: IntentOverlayProps) {
  const anchorByUid = new Map(anchors.map((a) => [a.uid, a]));
  const living = enemies.filter((e) => e.hp > 0);

  return (
    <div
      className="pointer-events-none absolute inset-0 z-10 overflow-hidden select-none"
      aria-label="Enemy intent and status overlay"
    >
      {living.map((enemy) => {
        const anchor = anchorByUid.get(enemy.uid);
        if (!anchor) return null;
        const def = getEnemyDef(enemy.enemyId);
        const name = def?.name ?? enemy.enemyId;
        const rank = def?.rank ?? 'normal';
        const isSelected = enemy.uid === selectedTargetUid;
        const isFrozen = enemy.frozenTurns > 0;
        const isUltraReady =
          !isFrozen &&
          (enemy.intent === 'ultra_execute' ||
            (enemy.intent === 'charging_ultra' && enemy.chargeRemaining <= 0));
        const isCharging = !isFrozen && enemy.intent === 'charging_ultra' && enemy.chargeRemaining > 0;

        const totalPool = Math.max(1, enemy.maxHp, enemy.hp + enemy.shield);
        const hpSegPct = Math.max(0, Math.min(100, (enemy.hp / totalPool) * 100));
        const shieldSegPct = Math.max(0, Math.min(100 - hpSegPct, (enemy.shield / totalPool) * 100));
        const hpRatio = enemy.hp / Math.max(1, enemy.maxHp);
        const hpBarColor =
          hpRatio > 0.55 ? 'bg-emerald-400' : hpRatio > 0.28 ? 'bg-amber-400' : 'bg-rose-500';

        // Clamp horizontal anchor slightly so edge badges never clip outside 440px column
        const clampedX = Math.max(17, Math.min(83, anchor.xPct));
        const clampedY = Math.max(20, Math.min(72, anchor.yPct));

        // Compute effective display attack dmg including ally buff & enrage
        const dmgDisplay = Math.round(
          enemy.dmg *
            (enemy.enraged ? 1.25 : 1) *
            (enemy.allyDmgBuffTurns && enemy.allyDmgBuffTurns > 0
              ? 1 + (enemy.allyDmgBuffPct ?? 0) / 100
              : 1),
        );
        const ultraDisplay =
          rank === 'boss' || rank === 'elite'
            ? `${Math.round(dmgDisplay * 5)}+${rank === 'boss' ? 25 : 15}%`
            : Math.round(enemy.ultraDmg * (enemy.enraged ? 1.25 : 1));

        return (
          <div key={enemy.uid}>
            {/* Floating badge + HP/Shield + Status stack */}
            <button
              type="button"
              onClick={() => onSelectTarget(enemy.uid)}
              aria-label={`Target ${name}${isSelected ? ' (selected)' : ''}`}
              aria-pressed={isSelected}
              className={`pointer-events-auto absolute flex -translate-x-1/2 -translate-y-full flex-col items-center gap-0.5 rounded-lg px-1.5 py-1 transition-transform duration-100 active:scale-95 ${
                isSelected
                  ? 'z-20 bg-slate-950/75 ring-1 ring-amber-300/90 shadow-[0_0_12px_rgba(251,191,36,0.3)]'
                  : 'z-10 bg-slate-950/60 ring-1 ring-white/10 hover:ring-white/30'
              }`}
              style={{
                left: `${clampedX}%`,
                top: `${clampedY}%`,
                minWidth: rank === 'boss' ? 106 : 82,
              }}
            >
              {/* Intent Telegraph Badge */}
              <div className="flex items-center justify-center gap-1">
                {isFrozen ? (
                  <span className="inline-flex items-center gap-0.5 rounded-full bg-cyan-500/90 px-1.5 py-0.5 text-[10px] font-bold tracking-wide text-slate-950 shadow">
                    <Snowflake className="h-3 w-3" />
                    FRZ
                  </span>
                ) : def?.traits.includes('boomer') ? (
                  <span className="inline-flex animate-pulse items-center gap-0.5 rounded-full border border-amber-300 bg-rose-600 px-2 py-0.5 text-[11px] font-black text-white shadow-[0_0_12px_rgba(225,29,72,0.85)]">
                    💣 {enemy.boomCountdown ?? def.boomCountdown ?? 3}
                  </span>
                ) : isUltraReady ? (
                  <span className="inline-flex animate-pulse items-center gap-1 rounded-full border-2 border-amber-200 bg-rose-600 px-2.5 py-0.5 text-[11px] font-black text-white shadow-[0_0_14px_rgba(225,29,72,0.95)]">
                    <Skull className="h-3.5 w-3.5" />
                    ULTRA {ultraDisplay}!
                  </span>
                ) : isCharging ? (
                  <span className="inline-flex animate-pulse items-center gap-1 rounded-full border-2 border-rose-600 bg-amber-400 px-2.5 py-0.5 text-[11px] font-black text-slate-950 shadow-[0_0_10px_rgba(251,191,36,0.9)]">
                    <Hourglass className="h-3 w-3" />
                    <span>{enemy.chargeRemaining}r</span>
                    <span className="text-rose-800">→ {ultraDisplay}</span>
                  </span>
                ) : enemy.intent === 'small_spell' ? (
                  <span className="inline-flex items-center gap-0.5 rounded-full bg-violet-500/90 px-1.5 py-0.5 text-[10px] font-bold text-white shadow">
                    <Sparkles className="h-2.5 w-2.5" />
                    {dmgDisplay}
                  </span>
                ) : enemy.intent === 'buff' ? (
                  <span className="inline-flex items-center gap-0.5 rounded-full bg-indigo-500/90 px-1.5 py-0.5 text-[10px] font-bold text-white shadow">
                    <Sparkles className="h-2.5 w-2.5" />
                    BUFF
                  </span>
                ) : enemy.intent === 'summon' ? (
                  <span className="inline-flex items-center gap-0.5 rounded-full bg-fuchsia-500/90 px-1.5 py-0.5 text-[10px] font-bold text-white shadow">
                    <Users className="h-2.5 w-2.5" />
                    SUMN
                  </span>
                ) : (
                  <span className="inline-flex items-center gap-0.5 rounded-full bg-slate-800/95 px-1.5 py-0.5 text-[10px] font-bold text-rose-200 ring-1 ring-rose-400/40 shadow">
                    <Sword className="h-2.5 w-2.5 text-rose-400" />
                    {dmgDisplay}
                  </span>
                )}
              </div>

              {/* Optional Name + Rank pip */}
              {showEnemyNames && (
                <div className="flex max-w-[116px] items-center gap-1 truncate text-[9px] font-semibold tracking-tight text-slate-200">
                  {rank === 'boss' && (
                    <span className="h-1.5 w-1.5 shrink-0 rounded-full bg-amber-400" />
                  )}
                  {rank === 'elite' && (
                    <span className="h-1.5 w-1.5 shrink-0 rounded-full bg-violet-400" />
                  )}
                  <span className="truncate">{name}</span>
                </div>
              )}

              {/* Shared HP + Shield Bar with K/M/B formatting */}
              <div className="flex w-full items-center gap-1">
                <div className="relative flex h-3 flex-1 overflow-hidden rounded-full bg-slate-900 ring-1 ring-white/15">
                  <div
                    className={`h-full transition-all duration-200 ${hpBarColor}`}
                    style={{ width: `${hpSegPct}%` }}
                  />
                  {enemy.shield > 0 && (
                    <div
                      className="h-full bg-cyan-400/90 transition-all duration-200"
                      style={{ width: `${shieldSegPct}%` }}
                    />
                  )}
                  <span className="absolute inset-0 flex items-center justify-center gap-1 text-[8px] leading-none font-black text-white drop-shadow-[0_1px_1px_rgba(0,0,0,0.95)]">
                    <span>{formatCompactNumber(enemy.hp)}</span>
                    {enemy.shield > 0 && (
                      <span className="text-cyan-200">+{formatCompactNumber(enemy.shield)}</span>
                    )}
                  </span>
                </div>
              </div>

              {/* Equipped Magic Items on Elites & Bosses */}
              {enemy.equippedItemIds && enemy.equippedItemIds.length > 0 && (
                <div className="flex items-center justify-center gap-0.5 pt-0.5">
                  {enemy.equippedItemIds.map((eqId) => {
                    const eq = getItemDef(eqId);
                    if (!eq) return null;
                    const ico =
                      eq.category === 'fire'
                        ? '🔥'
                        : eq.category === 'ice'
                          ? '❄️'
                          : eq.category === 'electric'
                            ? '⚡'
                            : eq.category === 'earth'
                              ? '🪨'
                              : '✦';
                    return (
                      <span
                        key={eqId}
                        title={`Enemy equipped: ${eq.name}`}
                        className="rounded border border-amber-300/60 bg-slate-900/90 px-1 text-[8px] leading-tight"
                      >
                        {ico}
                      </span>
                    );
                  })}
                </div>
              )}

              {/* Status Pills */}
              {(enemy.burnTurns > 0 ||
                (enemy.superBurnTurns ?? 0) > 0 ||
                enemy.chillDelayApplied > 0 ||
                enemy.frozenTurns > 0 ||
                enemy.markedTurns > 0 ||
                enemy.enraged) && (
                <div className="flex flex-wrap items-center justify-center gap-0.5 pt-0.5">
                  {(enemy.superBurnTurns ?? 0) > 0 && (
                    <span className="inline-flex animate-pulse items-center gap-0.5 rounded bg-rose-600/80 px-1 py-px text-[8px] font-black text-amber-100 ring-1 ring-amber-300/80">
                      <Flame className="h-2 w-2 text-amber-200" />
                      ×3 ({enemy.superBurnTurns})
                    </span>
                  )}
                  {enemy.burnTurns > 0 && (
                    <span className="inline-flex items-center gap-0.5 rounded bg-orange-500/25 px-1 py-px text-[8px] font-bold text-orange-200 ring-1 ring-orange-400/50">
                      <Flame className="h-2 w-2 text-orange-400" />
                      {enemy.burnStacks}
                    </span>
                  )}
                  {enemy.chillDelayApplied > 0 && (
                    <span className="inline-flex items-center gap-0.5 rounded bg-sky-500/25 px-1 py-px text-[8px] font-bold text-sky-200 ring-1 ring-sky-400/50">
                      <Wind className="h-2 w-2 text-sky-300" />+{enemy.chillDelayApplied}
                    </span>
                  )}
                  {enemy.frozenTurns > 0 && (
                    <span className="inline-flex items-center gap-0.5 rounded bg-cyan-500/30 px-1 py-px text-[8px] font-bold text-cyan-100 ring-1 ring-cyan-300/60">
                      <Snowflake className="h-2 w-2 text-cyan-200" />
                      {enemy.frozenTurns}
                    </span>
                  )}
                  {enemy.markedTurns > 0 && (
                    <span className="inline-flex items-center gap-0.5 rounded bg-yellow-500/25 px-1 py-px text-[8px] font-bold text-yellow-200 ring-1 ring-yellow-400/50">
                      <Crosshair className="h-2 w-2 text-yellow-300" />
                      MKD
                    </span>
                  )}
                  {enemy.enraged && (
                    <span className="inline-flex items-center gap-0.5 rounded bg-rose-600/35 px-1 py-px text-[8px] font-bold text-rose-200 ring-1 ring-rose-400/60">
                      ENG
                    </span>
                  )}
                </div>
              )}
            </button>
          </div>
        );
      })}
    </div>
  );
}
