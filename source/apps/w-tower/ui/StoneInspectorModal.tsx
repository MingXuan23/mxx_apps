import { X } from 'lucide-react';
import {
  FREE_MERGE_TIER_CAP,
  MAX_STUN_BUFFER_SEC,
  STONE_META,
  TIME_FREE_ACTION_DURATION,
  TIME_STUN_BUFFER_SEC,
} from '../engine/constants';
import { MAGIC_BOOKS } from '../engine/magicBooks';
import { getEffectiveStoneTier } from '../engine/stones';
import type { GameState, StoneInstance, StoneType } from '../engine/types';
import { StoneSprite } from './StoneSprite';

const STONE_SUMMARY: Record<StoneType, { base: string; weak?: string; branchA?: string; branchB?: string; cap?: string }> = {
  general: {
    base: '1-Time Stone (consumed on 1.5s absorb): Stacks ×3 +SPD / +DMG / +Crit (9–15s). Not used in Magic Books.',
  },
  fire: {
    base: 'AoE Fireball blast.',
    weak: 'Slime +35%',
    branchA: 'Pyro: Big Burn DoT + AoE',
    branchB: 'Meteor: Stun + Molten Pool',
    cap: 'Global Fire Storm + 50% Echo',
  },
  ice: {
    base: 'Frost damage + slow.',
    branchA: 'Glacier: Freeze + Shatter AoE',
    branchB: 'Permafrost: Wide Slow + Wall DEF',
    cap: '4s Global Freeze + 50% Echo',
  },
  void: {
    base: 'Boss / Highest-HP sniper bolt.',
    weak: 'Dragon +35%',
    branchA: 'Exec: Crit <35% HP',
    branchB: 'Rift: +35% DMG taken',
    cap: 'Pull + Boss Implosion + Echo',
  },
  time: {
    base: 'Speeds up 1.5s pointer rotation + next 3 attacks, slows foes & shaves 1.0–2.2s off active stun.',
    weak: 'Goblin +35%',
    branchA: 'Rewind: Heal recent Wall DMG',
    branchB: 'Haste: +25% longer rotation haste',
    cap: '3.8s Haste + 1.5s Time Stop',
  },
  earth: {
    base: 'Heals Wall now + queues Wall Knockback Ward.',
    weak: 'Skeleton / Goblin +35%',
    branchA: 'Fortress: Big Shield + Reflect',
    branchB: 'Quake: Heavy Knockback',
    cap: '+50% Wall HP + Reflect Shield',
  },
  electric: {
    base: 'Chain Lightning ×4.',
    weak: 'Slime +35%',
    branchA: 'Overload: +Jumps + Micro-stun',
    branchB: 'Tempest: Boss Volt Bolt',
    cap: '10-Jump Storm + 50% Echo',
  },
  soul: {
    base: 'Summons allies now + Marks Boss (+60% ally DMG).',
    weak: 'Skeleton +35%',
    branchA: 'Necro: Knights + Army Cap+',
    branchB: 'Wraith: Explodes on death',
    cap: 'Elite Vanguard + Soul Aura',
  },
};

interface StoneInspectorModalProps {
  stone: StoneInstance | null;
  state: GameState;
  longPressPausesWave: boolean;
  onTogglePauseSetting: () => void;
  onClose: () => void;
}

export function StoneInspectorModal({
  stone,
  state,
  longPressPausesWave,
  onTogglePauseSetting,
  onClose,
}: StoneInspectorModalProps) {
  if (!stone) return null;

  const meta = STONE_META[stone.type];
  const info = STONE_SUMMARY[stone.type];
  const eff = getEffectiveStoneTier(state, stone);
  const unlock = state.stoneUnlocks[stone.type];
  const stType = stone.type;
  const compatibleBooks =
    stType === 'general'
      ? []
      : MAGIC_BOOKS.filter(
          (b) => b.pattern?.includes(stType) || Boolean(b.variablePattern),
        ).slice(0, 4);

  return (
    <div
      role="dialog"
      aria-label="Stone details"
      className="absolute inset-0 z-50 flex max-h-full items-center overflow-y-auto overscroll-contain bg-slate-950/75 p-3 backdrop-blur-[2px]"
      onClick={onClose}
    >
      <div
        className="mx-auto my-auto w-full max-w-xs rounded-2xl border-2 bg-slate-900 p-3.5 shadow-2xl"
        style={{ borderColor: meta.color }}
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start justify-between gap-2">
          <div className="flex items-center gap-2.5">
            <StoneSprite
              type={stone.type}
              tier={stone.tier}
              isOverTier={eff.isOverTier}
              size={34}
            />
            <div>
              <h3 className="text-sm font-black text-white">
                {meta.name} Stone · Tier {stone.tier}
              </h3>
              <p className="text-[10px] font-bold text-amber-300">
                {stone.type === 'general'
                  ? 'Non-mergeable (drops in battle)'
                  : `Unlocked Cap: T${Math.max(FREE_MERGE_TIER_CAP, unlock.unlockedTier)}${unlock.branch ? ` · Branch ${unlock.branch}` : ''}`}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close stone details"
            className="rounded-lg p-1 text-slate-400 hover:bg-slate-800 hover:text-white"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {eff.isOverTier && (
          <div className="mt-2 rounded-lg border border-red-500/60 bg-red-950/60 px-2.5 py-1.5 text-[10px] font-bold text-red-200">
            Above unlocked cap! Casting uses Tier {eff.effectiveTier} effect until upgraded.
          </div>
        )}

        <p className="mt-2.5 text-[11px] leading-snug text-slate-200">{info.base}</p>

        {stone.type === 'time' && (
          <p className="mt-1 rounded bg-teal-950/60 px-2 py-1 font-mono text-[10px] text-teal-200">
            Rotation Haste: {TIME_FREE_ACTION_DURATION[eff.effectiveTier] ?? 2.0}s · ⇄ merge swap or ⏳🛡 +{TIME_STUN_BUFFER_SEC[eff.effectiveTier] ?? 1.5}s stun buffer (max {MAX_STUN_BUFFER_SEC}s)
          </p>
        )}

        {info.branchA && (
          <div className="mt-2 space-y-1 text-[10px] text-slate-300">
            <div className={unlock.branch === 'A' ? 'font-bold text-amber-300' : ''}>
              <strong>Branch A:</strong> {info.branchA}
            </div>
            <div className={unlock.branch === 'B' ? 'font-bold text-amber-300' : ''}>
              <strong>Branch B:</strong> {info.branchB}
            </div>
            <div className="text-amber-200/90">
              <strong>T7 Capstone:</strong> {info.cap}
            </div>
          </div>
        )}

        {compatibleBooks.length > 0 && (
          <div className="mt-2.5">
            <div className="text-[9px] font-black text-slate-400 uppercase">Magic Books</div>
            <div className="mt-1 flex flex-wrap gap-1">
              {compatibleBooks.map((b) => (
                <span
                  key={b.id}
                  style={{ borderColor: b.color }}
                  className="rounded border bg-slate-800 px-1.5 py-0.5 text-[9px] font-bold text-slate-100"
                >
                  {b.name}
                </span>
              ))}
            </div>
          </div>
        )}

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
