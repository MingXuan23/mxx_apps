import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { soundEngine } from '../audio/soundEngine';
import { formatCompactNumber } from '../engine/format';
import { getEnemyDef } from '../registries/enemies';
import { getItemDef } from '../registries/items';
import { getSpellDef } from '../registries/spells';
import type {
  ActiveEnemyState,
  BattleAnimationEvent,
  BiomeId,
  ChaosOrbState,
  DamageType,
  GridItemInstance,
  ItemCategory,
  RunPhase,
  SpellTier,
} from '../types';
import type { EnemyScreenAnchor } from '../renderer/BattleScene3D';

export interface CuteBattleStageProps {
  biome: BiomeId;
  stage: number;
  phase: RunPhase;
  wizardShield: number;
  wizardHp: number;
  wizardMaxHp: number;
  /** Active grid items used to dynamically dress the Wizard! */
  wizardItems: GridItemInstance[];
  /** Floating Chaos Magic Ball accumulated above the Wizard (persists across stages!). */
  chaosOrb?: ChaosOrbState | null;
  enemies: ActiveEnemyState[];
  selectedTargetUid: string | null;
  onSelectTarget: (uid: string) => void;
  animationEvents: BattleAnimationEvent[];
  onAnimationComplete?: () => void;
  onRelicPulse?: (relicId: string) => void;
  speedMultiplier: 1 | 2;
  onAnchorsChange?: (anchors: EnemyScreenAnchor[]) => void;
  /** Fired right as each damage/heal/shield hit visually lands so HP bars stay in sync with animation! */
  onVisualEvent?: (ev: BattleAnimationEvent) => void;
  children?: React.ReactNode;
}

interface FloatingPopup {
  id: number;
  xPct: number;
  yPct: number;
  text: string;
  color: string;
  big?: boolean;
}

interface ActiveProjectile {
  id: number;
  fromX: number;
  fromY: number;
  toX: number;
  toY: number;
  element: DamageType;
  tier: SpellTier;
  isEnemy?: boolean;
  delayMs?: number;
}

interface ActiveSkyStrike {
  id: number;
  xPct: number;
  yPct: number;
  element: DamageType;
  offsetX: number;
  delayMs: number;
}

interface SummonAura {
  id: number;
  element: DamageType;
  tier: SpellTier;
  spellName: string;
}

interface CastCallout {
  spellName: string;
  tier: SpellTier;
  element: DamageType;
}

interface DeathBurst {
  id: number;
  xPct: number;
  yPct: number;
  rank: 'normal' | 'elite' | 'boss';
}

const ELEMENT_HEX: Record<DamageType, string> = {
  fire: '#f97316',
  ice: '#06b6d4',
  electric: '#eab308',
  earth: '#10b981',
  general: '#8b5cf6',
  chaos: '#ec4899',
};

const WIZARD_PALETTE: Record<ItemCategory | 'chaos', { robe: string; trim: string; orb: string }> = {
  fire: { robe: '#ea580c', trim: '#fde047', orb: '#fb923c' },
  ice: { robe: '#0284c7', trim: '#e0f2fe', orb: '#38bdf8' },
  electric: { robe: '#ca8a04', trim: '#fef08a', orb: '#fde047' },
  earth: { robe: '#059669', trim: '#fde68a', orb: '#34d399' },
  general: { robe: '#4f46e5', trim: '#fde047', orb: '#a855f7' },
  chaos: { robe: '#be185d', trim: '#fde047', orb: '#f472b6' },
};

const BIOME_THEME: Record<
  BiomeId,
  { skyTop: string; skyBot: string; hillFar: string; hillNear: string; floorTop: string; floorEdge: string; cloud: string }
> = {
  courtyard: {
    skyTop: '#7dd3fc',
    skyBot: '#fef3c7',
    hillFar: '#86efac',
    hillNear: '#4ade80',
    floorTop: '#f5e8cc',
    floorEdge: '#c8ad7f',
    cloud: '#ffffff',
  },
  frostspire: {
    skyTop: '#60a5fa',
    skyBot: '#e0f2fe',
    hillFar: '#bae6fd',
    hillNear: '#7dd3fc',
    floorTop: '#eef8ff',
    floorEdge: '#93c5fd',
    cloud: '#ffffff',
  },
  astral_sanctum: {
    skyTop: '#6d28d9',
    skyBot: '#ddd6fe',
    hillFar: '#8b5cf6',
    hillNear: '#7c3aed',
    floorTop: '#f3e8ff',
    floorEdge: '#a78bfa',
    cloud: '#fae8ff',
  },
};

function getEnemySlotPositions(count: number): { xPct: number; yPct: number }[] {
  if (count <= 1) return [{ xPct: 73, yPct: 68 }];
  if (count === 2) return [{ xPct: 62, yPct: 63 }, { xPct: 81, yPct: 73 }];
  return [
    { xPct: 57, yPct: 61 },
    { xPct: 73, yPct: 63 },
    { xPct: 85, yPct: 74 },
  ];
}

function posOffsetY(feetY: number): number {
  return feetY - 19;
}

/** Derives cute Wizard outfit, weapon tier, and shoulder armor from held active items. */
function deriveWizardLook(items: readonly GridItemInstance[]) {
  const counts: Record<ItemCategory, number> = { fire: 0, ice: 0, electric: 0, earth: 0, general: 0 };
  let hasChaos = false;
  let maxTier = 1;
  let totalDef = 0;

  for (const inst of items) {
    const def = getItemDef(inst.itemId);
    if (!def) continue;
    counts[def.category] += def.tier;
    if (def.tier > maxTier) maxTier = def.tier;
    if (def.passive.enablesChaos && def.tier >= 3) hasChaos = true;
    if (def.passive.defence) totalDef += def.passive.defence;
  }

  let dominant: ItemCategory | 'chaos' = 'general';
  if (hasChaos) {
    dominant = 'chaos';
  } else {
    let best = 0;
    for (const key of ['fire', 'ice', 'electric', 'earth', 'general'] as ItemCategory[]) {
      if (counts[key] > best) {
        best = counts[key];
        dominant = key;
      }
    }
  }

  return {
    dominant,
    palette: WIZARD_PALETTE[dominant],
    hasChaos,
    maxTier,
    hasArmor: totalDef >= 3,
  };
}

/** Distinct 2D cute cartoon enemy SVG reflecting its actual traits visually! */
function CuteEnemySprite({ enemy, size }: { enemy: ActiveEnemyState; size: number }) {
  const def = getEnemyDef(enemy.enemyId);
  const traits = new Set(def?.traits ?? []);
  const rank = def?.rank ?? 'normal';
  const bodyColor =
    def?.biome === 'frostspire'
      ? '#38bdf8'
      : def?.biome === 'astral_sanctum'
        ? '#8b5cf6'
        : traits.has('cinder_coat')
          ? '#f97316'
          : rank === 'boss'
            ? '#dc2626'
            : rank === 'elite'
              ? '#ea580c'
              : '#fb7185';
  const eyeColor = enemy.enraged ? '#fde047' : '#1e1b4b';

  return (
    <svg width={size} height={size} viewBox="0 0 92 92">
      <ellipse cx="46" cy="80" rx="26" ry="7" fill="rgba(15,23,42,0.22)" />
      {traits.has('thorns') && (
        <g fill="#fef08a" stroke="#1e1b4b" strokeWidth="2.5">
          <polygon points="18,40 6,30 22,28" />
          <polygon points="74,40 86,30 70,28" />
          <polygon points="24,24 20,10 34,20" />
          <polygon points="68,24 72,10 58,20" />
        </g>
      )}
      {rank === 'boss' && (
        <path
          d="M24 28 L31 11 L46 23 L61 11 L68 28 Z"
          fill="#fde047"
          stroke="#3b2f2f"
          strokeWidth="3"
        />
      )}
      {traits.has('quick_charge') && (
        <circle cx="46" cy="46" r="34" fill="none" stroke="#facc15" strokeWidth="3" strokeDasharray="7 5" />
      )}
      {traits.has('cinder_coat') && (
        <path
          d="M32 24 Q38 6 46 20 Q54 4 60 24 Z"
          fill="#fde047"
          stroke="#9a3412"
          strokeWidth="2.5"
        />
      )}
      {/* Boomer trait: lit burning fuse on top */}
      {traits.has('boomer') && (
        <g>
          <path d="M46 26 Q54 14 62 12" fill="none" stroke="#78350f" strokeWidth="4" strokeLinecap="round" />
          <circle cx="62" cy="12" r="6" fill="#f97316" />
          <circle cx="62" cy="12" r="3" fill="#fef08a" />
        </g>
      )}
      {/* Assassin trait: sleek twin daggers */}
      {traits.has('assassin') && (
        <g fill="#e2e8f0" stroke="#1e1b4b" strokeWidth="2">
          <polygon points="10,48 22,44 18,62" />
          <polygon points="82,48 70,44 74,62" />
        </g>
      )}
      {rank === 'boss' ? (
        <rect x="14" y="26" width="64" height="48" rx="18" fill={bodyColor} stroke="#3b2f2f" strokeWidth="3.5" />
      ) : traits.has('arcane_conductance') ? (
        <polygon points="46,16 74,48 64,74 28,74 18,48" fill={bodyColor} stroke="#3b2f2f" strokeWidth="3.5" />
      ) : (
        <rect x="18" y="26" width="56" height="48" rx="26" fill={bodyColor} stroke="#3b2f2f" strokeWidth="3.5" />
      )}
      {traits.has('summoner') && (
        <g>
          <line x1="76" y1="22" x2="72" y2="70" stroke="#78350f" strokeWidth="4" strokeLinecap="round" />
          <circle cx="76" cy="18" r="7" fill="#c084fc" stroke="#3b2f2f" strokeWidth="2.5" />
        </g>
      )}
      {traits.has('arcane_conductance') && (
        <g stroke="#fde047" strokeWidth="3" strokeLinecap="round">
          <polyline points="32,20 26,10 34,8" fill="none" />
          <polyline points="60,20 66,10 58,8" fill="none" />
        </g>
      )}
      <circle cx="35" cy="46" r="6" fill="#ffffff" stroke="#3b2f2f" strokeWidth="2.5" />
      <circle cx="57" cy="46" r="6" fill="#ffffff" stroke="#3b2f2f" strokeWidth="2.5" />
      <circle cx="34" cy="46" r="3" fill={eyeColor} />
      <circle cx="56" cy="46" r="3" fill={eyeColor} />
      <line x1="27" y1="36" x2="41" y2="40" stroke="#3b2f2f" strokeWidth="3" strokeLinecap="round" />
      <line x1="65" y1="36" x2="51" y2="40" stroke="#3b2f2f" strokeWidth="3" strokeLinecap="round" />
      {traits.has('siphon') ? (
        <circle cx="46" cy="60" r="6" fill="#3b0764" stroke="#f0abfc" strokeWidth="2.5" />
      ) : (
        <path d="M35 59 Q46 53 57 59" fill="none" stroke="#3b2f2f" strokeWidth="3" strokeLinecap="round" />
      )}
      {traits.has('bulwark') && (
        <g transform="translate(8, 38)">
          <path d="M0 0 L18 0 L18 22 L9 30 L0 22 Z" fill="#94a3b8" stroke="#3b2f2f" strokeWidth="2.8" />
          <line x1="9" y1="4" x2="9" y2="24" stroke="#e2e8f0" strokeWidth="2.5" />
        </g>
      )}
    </svg>
  );
}

/** Real magic artwork for each of the 6 elements (NO plain round circles!). */
function ProjectileArt({ element, tier, isEnemy }: { element: DamageType; tier: SpellTier; isEnemy?: boolean }) {
  const s = tier === 'ultra' ? 1.35 : tier === 'rare' ? 1.12 : 0.92;
  const flip = isEnemy ? 'scaleX(-1)' : 'none';

  switch (element) {
    case 'fire':
      return (
        <svg width={76 * s} height={44 * s} viewBox="0 0 76 44" style={{ transform: flip }}>
          <path d="M6 22 Q24 4 46 10 Q66 14 70 22 Q66 30 46 34 Q24 40 6 22 Z" fill="#ea580c" stroke="#7c2d12" strokeWidth="2" />
          <path d="M18 22 Q32 10 50 14 Q62 17 65 22 Q62 27 50 30 Q32 34 18 22 Z" fill="#f97316" />
          <path d="M34 22 Q44 15 58 22 Q44 29 34 22 Z" fill="#fef08a" />
          <circle cx="14" cy="12" r="2.5" fill="#fde047" />
          <circle cx="8" cy="30" r="2" fill="#fb923c" />
        </svg>
      );
    case 'ice':
      return (
        <svg width={78 * s} height={38 * s} viewBox="0 0 78 38" style={{ transform: flip }}>
          <polygon points="4,19 20,13 24,19 20,25" fill="#bae6fd" stroke="#0369a1" strokeWidth="1.5" />
          <polygon points="18,19 52,8 74,19 52,30" fill="#22d3ee" stroke="#0e7490" strokeWidth="2.5" />
          <polygon points="24,19 52,13 68,19 52,25" fill="#e0f2fe" opacity="0.9" />
          <line x1="22" y1="19" x2="72" y2="19" stroke="#ffffff" strokeWidth="2" />
          <polygon points="44,4 48,11 40,11" fill="#e0f2fe" />
          <polygon points="44,34 48,27 40,27" fill="#bae6fd" />
        </svg>
      );
    case 'electric':
      return (
        <svg width={88 * s} height={44 * s} viewBox="0 0 88 44" style={{ transform: flip }}>
          <polyline points="2,22 20,8 28,26 48,6 56,28 74,14 86,22" fill="none" stroke="#facc15" strokeWidth="7" strokeLinecap="round" strokeLinejoin="round" />
          <polyline points="2,22 20,8 28,26 48,6 56,28 74,14 86,22" fill="none" stroke="#ffffff" strokeWidth="2.8" strokeLinecap="round" strokeLinejoin="round" />
          <circle cx="82" cy="22" r="6" fill="#fef08a" opacity="0.85" />
        </svg>
      );
    case 'earth':
      return (
        <svg width={64 * s} height={54 * s} viewBox="0 0 64 54" style={{ transform: flip }}>
          <polygon points="18,10 38,6 54,18 50,38 30,46 10,36 8,20" fill="#92400e" stroke="#3b2f2f" strokeWidth="3" />
          <polygon points="18,10 38,6 44,22 22,26" fill="#10b981" opacity="0.9" />
          <polygon points="10,36 22,26 44,22 30,46" fill="#78350f" opacity="0.7" />
          <polygon points="2,14 8,10 10,18" fill="#d97706" />
          <polygon points="4,40 12,38 9,46" fill="#10b981" />
        </svg>
      );
    case 'chaos':
      return (
        <svg width={82 * s} height={52 * s} viewBox="0 0 82 52" style={{ transform: flip }}>
          <path d="M6 16 Q32 2 56 20 Q72 30 78 26" fill="none" stroke="#1e1b4b" strokeWidth="8" strokeLinecap="round" />
          <path d="M6 36 Q32 50 56 32 Q72 22 78 26" fill="none" stroke="#fde047" strokeWidth="7" strokeLinecap="round" />
          <path d="M10 26 Q38 14 76 26" fill="none" stroke="#ec4899" strokeWidth="4" strokeLinecap="round" />
          <polygon points="56,14 66,26 56,38 46,26" fill="#fef08a" stroke="#4c1d95" strokeWidth="2.5" />
          <circle cx="56" cy="26" r="5" fill="#09090b" />
        </svg>
      );
    default:
      /* general: glowing orb WITH streaking meteor tail */
      return (
        <svg width={86 * s} height={42 * s} viewBox="0 0 86 42" style={{ transform: flip }}>
          <path d="M4 21 L54 9 L54 33 Z" fill="rgba(167,139,250,0.42)" />
          <path d="M18 21 L56 14 L56 28 Z" fill="rgba(253,224,71,0.55)" />
          <circle cx="62" cy="21" r="12" fill="#8b5cf6" stroke="#3b2f2f" strokeWidth="2.5" />
          <circle cx="62" cy="21" r="6.5" fill="#e9d5ff" />
          <circle cx="65" cy="18" r="2.5" fill="#ffffff" />
          <circle cx="14" cy="14" r="2" fill="#fde047" />
          <circle cx="28" cy="29" r="2.2" fill="#c4b5fd" />
        </svg>
      );
  }
}

/** Secondary sky/eruption strike for Spell & Ultra barrages. */
function SkyStrikeArt({ element }: { element: DamageType }) {
  switch (element) {
    case 'electric':
      return (
        <svg width="52" height="128" viewBox="0 0 52 128">
          <polyline points="28,0 12,48 30,48 14,96 36,96 18,126 44,78 26,78 42,30 26,30" fill="#fde047" stroke="#ffffff" strokeWidth="2.5" />
        </svg>
      );
    case 'ice':
      return (
        <svg width="36" height="86" viewBox="0 0 36 86">
          <polygon points="18,4 30,48 18,84 6,48" fill="#22d3ee" stroke="#0e7490" strokeWidth="2.5" />
          <polygon points="18,12 24,48 18,74 12,48" fill="#e0f2fe" />
        </svg>
      );
    case 'fire':
      return (
        <svg width="46" height="80" viewBox="0 0 46 80">
          <path d="M23 4 Q42 36 36 62 Q23 78 10 62 Q4 36 23 4 Z" fill="#f97316" stroke="#7c2d12" strokeWidth="2.5" />
          <path d="M23 22 Q34 44 30 60 Q23 70 16 60 Q12 44 23 22 Z" fill="#fef08a" />
        </svg>
      );
    case 'earth':
      return (
        <svg width="54" height="72" viewBox="0 0 54 72">
          <polygon points="27,4 48,68 6,68" fill="#78350f" stroke="#3b2f2f" strokeWidth="3" />
          <polygon points="27,10 38,64 16,64" fill="#10b981" opacity="0.85" />
        </svg>
      );
    case 'chaos':
      return (
        <svg width="50" height="120" viewBox="0 0 50 120">
          <rect x="8" y="0" width="17" height="120" fill="#1e1b4b" opacity="0.88" />
          <rect x="25" y="0" width="17" height="120" fill="#fde047" opacity="0.88" />
          <line x1="25" y1="0" x2="25" y2="120" stroke="#ec4899" strokeWidth="4" />
        </svg>
      );
    default:
      return (
        <svg width="48" height="86" viewBox="0 0 48 86">
          <path d="M24 2 L36 58 L12 58 Z" fill="rgba(167,139,250,0.45)" />
          <circle cx="24" cy="60" r="14" fill="#8b5cf6" stroke="#3b2f2f" strokeWidth="2.5" />
          <circle cx="24" cy="60" r="7" fill="#fef08a" />
        </svg>
      );
  }
}

/** Summoned elemental aura & side rune beside the Wizard before releasing an attack. */
function WizardSummonAura({ aura }: { aura: SummonAura }) {
  const c = ELEMENT_HEX[aura.element];
  const isBig = aura.tier === 'ultra' || aura.tier === 'rare';
  return (
    <div
      className="pointer-events-none absolute z-20 -translate-x-1/2 -translate-y-1/2"
      style={{ left: '22%', top: '57%' }}
    >
      {/* Spinning magic field ring around wizard */}
      <svg
        width={isBig ? 148 : 104}
        height={isBig ? 148 : 104}
        viewBox="0 0 120 120"
        className="animate-[spin_1.6s_linear_infinite]"
      >
        <circle
          cx="60"
          cy="60"
          r="50"
          fill="none"
          stroke={aura.element === 'chaos' ? '#1e1b4b' : c}
          strokeWidth={isBig ? 5 : 3.5}
          strokeDasharray="14 8"
          opacity="0.9"
        />
        {aura.element === 'electric' && (
          <g stroke="#fef08a" strokeWidth="3">
            <polyline points="60,4 50,24 66,24 54,42" fill="none" />
            <polyline points="60,116 70,96 54,96 66,78" fill="none" />
          </g>
        )}
        {aura.element === 'chaos' && (
          <circle cx="60" cy="60" r="38" fill="none" stroke="#fde047" strokeWidth="4" strokeDasharray="10 10" />
        )}
      </svg>

      {/* Side-summoned miniature projectile hovering beside the Wizard's staff */}
      <div
        className="absolute animate-pulse"
        style={{
          left: isBig ? '88%' : '76%',
          top: aura.element === 'ice' ? '18%' : '26%',
        }}
      >
        <ProjectileArt element={aura.element} tier={aura.tier} />
      </div>
    </div>
  );
}

/**
 * High-quality 2D Cute Cartoon (2.5D) Battle Stage:
 * - Wizard walks/advances, summons magic at side, charges Spell/Ultra, calls name, then fires
 * - 6 real magic attack animations (Meteor General, Earth Boulders, Fireball, Ice Swords, Thunder + Sky Strikes, Light/Dark Chaos)
 * - Always stops queued attacks once all enemies are dead
 * - Wizard victory celebration + special Elite/Boss death & taunt animations
 */
export function CuteBattleStage({
  biome,
  stage,
  phase,
  wizardShield,
  wizardHp,
  wizardItems,
  chaosOrb,
  enemies,
  selectedTargetUid,
  onSelectTarget,
  animationEvents,
  onAnimationComplete,
  onRelicPulse,
  speedMultiplier,
  onAnchorsChange,
  onVisualEvent,
  children,
}: CuteBattleStageProps) {
  const theme = BIOME_THEME[biome];
  const wizLook = useMemo(() => deriveWizardLook(wizardItems), [wizardItems]);

  const [wizardAnim, setWizardAnim] = useState<'idle' | 'walk' | 'summon' | 'charge' | 'cast' | 'hurt' | 'win' | 'dead'>('idle');
  const [enemyAnims, setEnemyAnims] = useState<Record<string, 'hit' | 'lunge' | 'win' | 'dead'>>({});
  const [dyingGhostEnemies, setDyingGhostEnemies] = useState<ActiveEnemyState[]>([]);
  // Enemies waiting for the Wizard's attack animation to finish before playing their death animation
  const [awaitingDeathEnemies, setAwaitingDeathEnemies] = useState<ActiveEnemyState[]>([]);
  const [popups, setPopups] = useState<FloatingPopup[]>([]);
  const [projectiles, setProjectiles] = useState<ActiveProjectile[]>([]);
  const [skyStrikes, setSkyStrikes] = useState<ActiveSkyStrike[]>([]);
  const [summonAura, setSummonAura] = useState<SummonAura | null>(null);
  const [castCallout, setCastCallout] = useState<CastCallout | null>(null);
  const [turnBanner, setTurnBanner] = useState<{ text: string; bg: string } | null>(null);
  const [dustBurst, setDustBurst] = useState<{ color: string; id: number } | null>(null);
  const [deathBursts, setDeathBursts] = useState<DeathBurst[]>([]);
  const [screenFlash, setScreenFlash] = useState<string | null>(null);

  const popupIdRef = useRef(1);
  const lastEventsRef = useRef<BattleAnimationEvent[] | null>(null);
  const lastWaveKeyRef = useRef<string>('');
  const timersRef = useRef<number[]>([]);
  const onCompleteRef = useRef(onAnimationComplete);
  const onRelicRef = useRef(onRelicPulse);
  const onVisualEventRef = useRef(onVisualEvent);
  onCompleteRef.current = onAnimationComplete;
  onRelicRef.current = onRelicPulse;
  onVisualEventRef.current = onVisualEvent;

  const living = useMemo(() => enemies.filter((e) => e.hp > 0), [enemies]);

  // Combine living + awaiting-death + dying-ghost FIRST so positions NEVER stack two enemies on the same coordinate!
  const renderedEnemies = useMemo(
    () => [
      ...living,
      ...awaitingDeathEnemies.filter((a) => !living.some((l) => l.uid === a.uid)),
      ...dyingGhostEnemies.filter(
        (g) =>
          !living.some((l) => l.uid === g.uid) &&
          !awaitingDeathEnemies.some((a) => a.uid === g.uid),
      ),
    ],
    [living, awaitingDeathEnemies, dyingGhostEnemies],
  );

  const positions = useMemo(
    () => getEnemySlotPositions(Math.max(1, renderedEnemies.length)),
    [renderedEnemies.length],
  );

  const anchors = useMemo<EnemyScreenAnchor[]>(
    () =>
      renderedEnemies.map((enemy, idx) => {
        const p = positions[idx] ?? { xPct: 73, yPct: 68 };
        return {
          uid: enemy.uid,
          enemyId: enemy.enemyId,
          xPct: p.xPct,
          yPct: posOffsetY(p.yPct),
          feetYPct: p.yPct,
        };
      }),
    [renderedEnemies, positions],
  );

  useEffect(() => {
    onAnchorsChange?.(anchors);
  }, [anchors, onAnchorsChange]);

  // Wizard walking entrance whenever a new wave/stage arrives
  useEffect(() => {
    const waveKey = `${stage}:${living.map((e) => e.uid).join(',')}`;
    if (living.length > 0 && waveKey !== lastWaveKeyRef.current) {
      lastWaveKeyRef.current = waveKey;
      setWizardAnim('walk');
      const t = window.setTimeout(() => {
        setWizardAnim((prev) => (prev === 'walk' ? 'idle' : prev));
      }, 650);
      return () => window.clearTimeout(t);
    }
  }, [stage, living]);

  // Keep wizard state synced with HP / phase (WAIT for enemy attack animation to finish before showing 'dead'!)
  useEffect(() => {
    if (animationEvents.length > 0) {
      if (phase === 'await_release') setWizardAnim('charge');
      return;
    }
    if (wizardHp <= 0) setWizardAnim('dead');
    else if (phase === 'await_release') setWizardAnim('charge');
    else if (phase === 'victory_endless' || (living.length === 0 && enemies.length > 0)) {
      setWizardAnim('win');
    } else if (wizardAnim === 'dead' || wizardAnim === 'charge') {
      setWizardAnim('idle');
    }
  }, [wizardHp, phase, living.length, enemies.length, animationEvents.length, wizardAnim]);

  const addPopup = useCallback(
    (xPct: number, yPct: number, text: string, color: string, big = false) => {
      const id = popupIdRef.current++;
      setPopups((prev) => [...prev.slice(-8), { id, xPct, yPct, text, color, big }]);
      window.setTimeout(() => setPopups((prev) => prev.filter((p) => p.id !== id)), 950);
    },
    [],
  );

  const launchProjectile = useCallback(
    (fromX: number, fromY: number, toX: number, toY: number, element: DamageType, tier: SpellTier, isEnemy = false) => {
      const id = popupIdRef.current++;
      setProjectiles((prev) => [...prev, { id, fromX, fromY, toX, toY, element, tier, isEnemy }]);
      window.setTimeout(() => setProjectiles((prev) => prev.filter((p) => p.id !== id)), 560);
    },
    [],
  );

  const spawnSkyBarrage = useCallback((xPct: number, yPct: number, element: DamageType, count: number) => {
    for (let i = 0; i < count; i++) {
      const id = popupIdRef.current++;
      const offsetX = (i - (count - 1) / 2) * 26;
      const delayMs = i * 95;
      window.setTimeout(() => {
        setSkyStrikes((prev) => [...prev, { id, xPct, yPct, element, offsetX, delayMs }]);
        window.setTimeout(() => setSkyStrikes((prev) => prev.filter((s) => s.id !== id)), 420);
      }, delayMs);
    }
  }, []);

  useEffect(() => {
    return () => {
      for (const t of timersRef.current) window.clearTimeout(t);
      timersRef.current = [];
    };
  }, []);

  useEffect(() => {
    if (animationEvents.length === 0) {
      lastEventsRef.current = null;
      return;
    }
    if (lastEventsRef.current === animationEvents) return;
    lastEventsRef.current = animationEvents;

    for (const t of timersRef.current) window.clearTimeout(t);
    timersRef.current = [];

    const scale = speedMultiplier === 2 ? 0.55 : 1;
    let offsetMs = 0;
    let prevBeat: BattleAnimationEvent['beat'] | undefined;
    const enemyPosByUid = new Map(anchors.map((a) => [a.uid, { x: a.xPct, y: a.feetYPct }]));
    const defeatedInBatch = new Set<string>();
    const totalEnemyUids = new Set(enemies.map((e) => e.uid));
    const livingSet = new Set(enemies.filter((e) => e.hp > 0).map((e) => e.uid));

    // Keep defeated enemies visually alive until the wizard's attack animation finishes!
    const defeatedIdsInBatch = new Set(
      animationEvents.filter((e) => e.type === 'enemy_defeated').map((e) => e.enemyUid),
    );
    if (defeatedIdsInBatch.size > 0) {
      setAwaitingDeathEnemies(enemies.filter((e) => defeatedIdsInBatch.has(e.uid)));
    }

    // Track death events to play ONLY after attacking animations finish
    const deferredEnemyDeaths: Extract<BattleAnimationEvent, { type: 'enemy_defeated' }>[] = [];
    let lastWizardAttackEndMs = 0;
    let lastEnemyAttackEndMs = 0;

    for (const ev of animationEvents) {
      // Stop playback scheduling once every enemy in this battle is already defeated
      if (ev.type === 'enemy_defeated') {
        defeatedInBatch.add(ev.enemyUid);
        deferredEnemyDeaths.push(ev);
        continue;
      }
      if (
        ev.type === 'spell_cast' &&
        ev.targetUids.length > 0 &&
        ev.targetUids.every((u) => defeatedInBatch.has(u)) &&
        defeatedInBatch.size >= totalEnemyUids.size
      ) {
        break;
      }

      if (ev.beat === 'enemy_counter' && prevBeat !== 'enemy_counter') {
        if (livingSet.size === 0 && defeatedInBatch.size >= totalEnemyUids.size) break;
        offsetMs += Math.round(420 * scale);
      }
      if (ev.beat) prevBeat = ev.beat;

      if (ev.type === 'spell_cast') {
        const spell = getSpellDef(ev.spellId);
        const spellName = spell?.name ?? ev.element.toUpperCase();
        const isUltra = ev.tier === 'ultra' || Boolean(ev.isUltraShowstopper);
        const isRare = ev.tier === 'rare';
        const chargeMs = Math.round((isUltra ? 520 : isRare ? 340 : 180) * scale);
        const flyMs = Math.round((isUltra ? 440 : 320) * scale);
        const summonStart = offsetMs;
        const releaseAt = offsetMs + chargeMs;

        // Stage 1: Wizard summons element at side & charges
        timersRef.current.push(
          window.setTimeout(() => {
            if (ev.relicPulseId) onRelicRef.current?.(ev.relicPulseId);
          onVisualEventRef.current?.(ev);
            setWizardAnim(isUltra || isRare ? 'charge' : 'summon');
            setSummonAura({
              id: popupIdRef.current++,
              element: ev.element,
              tier: ev.tier,
              spellName,
            });
            setCastCallout({ spellName, tier: ev.tier, element: ev.element });
            soundEngine.playEffect(isUltra ? 'specialReady' : 'slotTick');
          }, summonStart),
        );

        // Stage 2: Call name & release real magic projectile + sky barrage on rare/ultra!
        timersRef.current.push(
          window.setTimeout(() => {
            soundEngine.playEffect(ev.element);
            setSummonAura(null);
            setWizardAnim('cast');
            if (isUltra) {
              setScreenFlash(ELEMENT_HEX[ev.element]);
              timersRef.current.push(window.setTimeout(() => setScreenFlash(null), 200));
            }
            for (const uid of ev.targetUids) {
              const pos = enemyPosByUid.get(uid) ?? { x: 73, y: 66 };
              launchProjectile(26, 56, pos.x, pos.y - 10, ev.element, ev.tier, false);
              if (isUltra || isRare) {
                const count = isUltra ? 3 : 2;
                spawnSkyBarrage(pos.x, pos.y - 12, ev.element, count);
              }
            }
            timersRef.current.push(
              window.setTimeout(() => setWizardAnim('idle'), Math.round(300 * scale)),
            );
            timersRef.current.push(
              window.setTimeout(() => setCastCallout(null), Math.round(900 * scale)),
            );
          }, releaseAt),
        );

        offsetMs += chargeMs + flyMs;
        lastWizardAttackEndMs = Math.max(lastWizardAttackEndMs, offsetMs);
        continue;
      }

      const delay = offsetMs;
      timersRef.current.push(
        window.setTimeout(() => {
          if (ev.relicPulseId) onRelicRef.current?.(ev.relicPulseId);
          onVisualEventRef.current?.(ev);

          switch (ev.type) {
            case 'damage': {
              const isChaos = ev.damageType === 'chaos' || ev.element === 'chaos';
              const fmt = formatCompactNumber(ev.amount);
              if (ev.target !== 'wizard') {
                const pos = enemyPosByUid.get(ev.target) ?? { x: 73, y: 66 };
                soundEngine.playEffect(isChaos ? 'chaos' : ev.isCrit ? 'crit' : 'hit');
                setEnemyAnims((p) => ({ ...p, [ev.target]: 'hit' }));
                timersRef.current.push(
                  window.setTimeout(() => {
                    setEnemyAnims((p) => {
                      const n = { ...p };
                      if (n[ev.target] === 'hit') delete n[ev.target];
                      return n;
                    });
                  }, 220),
                );
                addPopup(
                  pos.x,
                  pos.y - 16 - (ev.laneIndex ?? 0) * 5,
                  isChaos ? `CHAOS -${fmt}` : ev.isCrit ? `CRIT -${fmt}!` : `-${fmt}`,
                  isChaos ? '#f472b6' : ev.isCrit ? '#fde047' : '#ffffff',
                  Boolean(ev.isCrit || isChaos || ev.isUltraShowstopper),
                );
                if (ev.bypassedShield) addPopup(pos.x, pos.y - 24, 'DIRECT HP!', '#f472b6');
                if (isChaos) spawnSkyBarrage(pos.x, pos.y - 12, 'chaos', 2);
              } else {
                const blockedAll = ev.shieldAbsorbed > 0 && ev.hpLost === 0;
                if (blockedAll) {
                  soundEngine.playEffect('shield');
                  addPopup(22, 48, 'BLOCKED!', '#67e8f9');
                } else {
                  soundEngine.playEffect('hit');
                  setWizardAnim('hurt');
                  timersRef.current.push(
                    window.setTimeout(() => setWizardAnim('idle'), 260),
                  );
                  addPopup(22, 46, `-${fmt}`, '#fb7185', true);
                }
              }
              break;
            }
            case 'heal': {
              const pos =
                ev.target === 'wizard' ? { x: 22, y: 58 } : enemyPosByUid.get(ev.target) ?? { x: 73, y: 66 };
              addPopup(pos.x, pos.y - 15, `+${formatCompactNumber(ev.amount)} HP`, '#4ade80');
              break;
            }
            case 'shield': {
              const pos =
                ev.target === 'wizard' ? { x: 22, y: 58 } : enemyPosByUid.get(ev.target) ?? { x: 73, y: 66 };
              addPopup(pos.x, pos.y - 20, `+${formatCompactNumber(ev.amount)} SHD`, '#38bdf8');
              break;
            }
            case 'enemy_action': {
              if (ev.intent === 'attack' || ev.intent === 'small_spell' || ev.intent === 'ultra_execute') {
                soundEngine.playEffect('enemyLunge');
                const isUltraEnemy = ev.intent === 'ultra_execute';
                setEnemyAnims((p) => ({ ...p, [ev.enemyUid]: isUltraEnemy ? 'win' : 'lunge' }));
                timersRef.current.push(
                  window.setTimeout(() => {
                    setEnemyAnims((p) => {
                      const n = { ...p };
                      if (n[ev.enemyUid] === 'lunge' || n[ev.enemyUid] === 'win') delete n[ev.enemyUid];
                      return n;
                    });
                  }, 320),
                );
                const ePos = enemyPosByUid.get(ev.enemyUid) ?? { x: 73, y: 64 };
                launchProjectile(ePos.x - 4, ePos.y - 10, 24, 56, 'fire', isUltraEnemy ? 'ultra' : 'normal', true);
                if (ev.spellName) {
                  setTurnBanner({ text: ev.spellName, bg: 'bg-rose-600' });
                  timersRef.current.push(window.setTimeout(() => setTurnBanner(null), 1150));
                }
              }
              break;
            }
            case 'item_event': {
              if (ev.action === 'sacrifice' || ev.action === 'destroy') {
                const victim = getItemDef(ev.itemId);
                const absorber = ev.absorbedByItemId ? getItemDef(ev.absorbedByItemId) : null;
                const dustColor = ELEMENT_HEX[ev.dustElement ?? victim?.category ?? 'fire'];
                setDustBurst({ color: dustColor, id: popupIdRef.current++ });
                timersRef.current.push(window.setTimeout(() => setDustBurst(null), 700));
                setTurnBanner({
                  text: absorber
                    ? `${victim?.name ?? 'Item'} → DUST → ${absorber.name}!`
                    : `${victim?.name ?? 'Item'} → DUST!`,
                  bg: 'bg-amber-500',
                });
                timersRef.current.push(window.setTimeout(() => setTurnBanner(null), 1300));
              }
              break;
            }
            case 'banner': {
              setTurnBanner({
                text: ev.text,
                bg: ev.tone === 'chaos' ? 'bg-pink-600' : ev.tone === 'victory' ? 'bg-emerald-600' : 'bg-amber-500',
              });
              if (ev.tone === 'victory') setWizardAnim('win');
              timersRef.current.push(window.setTimeout(() => setTurnBanner(null), 1250));
              break;
            }
          }
        }, delay),
      );

      if (ev.type === 'enemy_action') {
        offsetMs += Math.round(360 * scale);
        lastEnemyAttackEndMs = Math.max(lastEnemyAttackEndMs, offsetMs);
      } else if (ev.type === 'damage') {
        offsetMs += Math.round(95 * scale);
        if (ev.target !== 'wizard') lastWizardAttackEndMs = Math.max(lastWizardAttackEndMs, offsetMs);
        else lastEnemyAttackEndMs = Math.max(lastEnemyAttackEndMs, offsetMs);
      }
    }

    // Play Enemy death animations ONLY AFTER the Wizard's attack animation finishes!
    const enemyDeathAt = Math.max(offsetMs, lastWizardAttackEndMs) + Math.round(120 * scale);
    let maxEndMs = enemyDeathAt;
    if (deferredEnemyDeaths.length > 0) {
      timersRef.current.push(
        window.setTimeout(() => {
          for (const ev of deferredEnemyDeaths) {
            const fallen = enemies.find((e) => e.uid === ev.enemyUid);
            const def = fallen ? getEnemyDef(fallen.enemyId) : null;
            const rank = def?.rank ?? 'normal';
            const pos = enemyPosByUid.get(ev.enemyUid) ?? { x: 73, y: 66 };
            setAwaitingDeathEnemies((prev) => prev.filter((g) => g.uid !== ev.enemyUid));
            if (fallen) {
              setDyingGhostEnemies((prev) => [...prev, fallen]);
              timersRef.current.push(
                window.setTimeout(
                  () => setDyingGhostEnemies((prev) => prev.filter((g) => g.uid !== ev.enemyUid)),
                  rank === 'boss' ? 1050 : rank === 'elite' ? 820 : 620,
                ),
              );
            }
            setEnemyAnims((p) => ({ ...p, [ev.enemyUid]: 'dead' }));
            setDeathBursts((prev) => [...prev, { id: popupIdRef.current++, xPct: pos.x, yPct: pos.y - 10, rank }]);
            timersRef.current.push(
              window.setTimeout(
                () => setDeathBursts((prev) => prev.slice(1)),
                rank === 'boss' ? 1050 : 720,
              ),
            );
            addPopup(
              pos.x,
              pos.y - 14,
              rank === 'boss' ? 'BOSS VANQUISHED!' : rank === 'elite' ? 'SHATTERED!' : 'POOF!',
              rank === 'boss' ? '#fde047' : '#ffffff',
              true,
            );
            if (rank === 'boss') {
              setScreenFlash('#fde047');
              timersRef.current.push(window.setTimeout(() => setScreenFlash(null), 260));
            }
          }
        }, enemyDeathAt),
      );
      const hasBoss = deferredEnemyDeaths.some(
        (ev) => getEnemyDef(enemies.find((e) => e.uid === ev.enemyUid)?.enemyId ?? '')?.rank === 'boss',
      );
      maxEndMs = enemyDeathAt + Math.round((hasBoss ? 980 : 680) * scale);
    }

    // Play Wizard death animation ONLY AFTER the Enemy's attack animation finishes!
    if (wizardHp <= 0) {
      const wizardDeathAt = Math.max(offsetMs, lastEnemyAttackEndMs) + Math.round(140 * scale);
      timersRef.current.push(
        window.setTimeout(() => setWizardAnim('dead'), wizardDeathAt),
      );
      maxEndMs = Math.max(maxEndMs, wizardDeathAt + Math.round(520 * scale));
    } else if (living.length === 0 && enemies.length > 0) {
      timersRef.current.push(
        window.setTimeout(() => setWizardAnim('win'), maxEndMs - Math.round(120 * scale)),
      );
    }

    timersRef.current.push(
      window.setTimeout(() => {
        setAwaitingDeathEnemies([]);
        onCompleteRef.current?.();
      }, Math.max(240, maxEndMs + Math.round(120 * scale))),
    );
  }, [animationEvents, anchors, enemies, living.length, speedMultiplier, wizardHp, addPopup, launchProjectile, spawnSkyBarrage]);

  const wizardAnimClass =
    wizardAnim === 'dead'
      ? 'rotate-[-72deg] scale-75 opacity-35 grayscale translate-y-6'
      : wizardAnim === 'walk'
        ? 'animate-[rwz-walk_0.34s_ease-in-out_2]'
        : wizardAnim === 'summon'
          ? 'animate-[rwz-charge_0.4s_ease-in-out_infinite]'
          : wizardAnim === 'charge'
            ? 'animate-[rwz-levitate_0.55s_ease-in-out_infinite]'
            : wizardAnim === 'cast'
              ? 'translate-x-5 scale-105'
              : wizardAnim === 'hurt'
                ? '-translate-x-4 -rotate-6 brightness-150'
                : wizardAnim === 'win'
                  ? 'animate-[rwz-win_0.55s_ease-in-out_infinite]'
                  : 'animate-[rwz-idle_2.6s_ease-in-out_infinite]';

  return (
    <div
      className="relative h-full w-full overflow-hidden select-none"
      data-biome={biome}
      data-stage={stage}
      style={{
        background: `linear-gradient(180deg, ${theme.skyTop} 0%, ${theme.skyBot} 64%, ${theme.floorEdge} 100%)`,
      }}
    >
      {/* Scoped keyframes: inner-only transforms so positioning wrapper never double-translates! */}
      <style>{`
        @keyframes rwz-idle { 0%,100% { transform: translateY(0); } 50% { transform: translateY(-5px); } }
        @keyframes rwz-walk { 0% { transform: translateX(-28px) rotate(-4deg); } 50% { transform: translateX(-12px) translateY(-8px) rotate(4deg); } 100% { transform: translateX(0) rotate(0); } }
        @keyframes rwz-win { 0%,100% { transform: translateY(0) scale(1.04); } 50% { transform: translateY(-16px) scale(1.1) rotate(3deg); } }
        @keyframes rwz-charge { 0%,100% { transform: translateY(-3px) scale(1.04); } 50% { transform: translateY(-8px) scale(1.08); } }
        @keyframes rwz-levitate { 0%,100% { transform: translateY(-10px) scale(1.06); } 50% { transform: translateY(-18px) scale(1.1); } }
        @keyframes rwz-enemy-win { 0%,100% { transform: scale(1.04); } 50% { transform: translateY(-10px) scale(1.14); } }
        @keyframes rwz-death-elite { 0% { transform: scale(1); opacity: 1; } 35% { transform: translateY(-8px) scale(1.16) rotate(-14deg); filter: brightness(2.2); } 100% { transform: scale(0) rotate(95deg); opacity: 0; } }
        @keyframes rwz-death-boss { 0% { transform: scale(1); opacity: 1; } 20% { transform: translateX(4px) rotate(-6deg); filter: brightness(2.5); } 40% { transform: translateX(-4px) rotate(6deg); filter: brightness(2.8); } 65% { transform: translateY(-12px) scale(1.2); opacity: 0.9; } 100% { transform: scale(0.1) rotate(24deg); opacity: 0; } }
        @keyframes rwz-proj-fly { 0% { left: var(--rwz-fx); top: var(--rwz-fy); transform: translate(-50%,-50%) scale(0.8); opacity: 0.95; } 85% { opacity: 1; } 100% { left: var(--rwz-tx); top: var(--rwz-ty); transform: translate(-50%,-50%) scale(1.12); opacity: 0; } }
        @keyframes rwz-sky-drop { 0% { transform: translate(-50%, -180%) scale(0.8); opacity: 0; } 25% { opacity: 1; } 80% { transform: translate(-50%, -50%) scale(1.08); opacity: 1; } 100% { transform: translate(-50%, -44%) scale(1.18); opacity: 0; } }
        @keyframes rwz-burst { 0% { transform: translate(-50%,-50%) scale(0.3); opacity: 1; } 100% { transform: translate(-50%,-50%) scale(2.4); opacity: 0; } }
      `}</style>

      {/* Screen flash on Ultra / Chaos / Boss death */}
      {screenFlash && (
        <div
          className="pointer-events-none absolute inset-0 z-20 opacity-35"
          style={{ backgroundColor: screenFlash }}
        />
      )}

      {/* 2.5D Cute Cartoon Background */}
      <svg
        viewBox="0 0 400 280"
        preserveAspectRatio="xMidYMax slice"
        className="pointer-events-none absolute inset-0 h-full w-full"
        aria-hidden="true"
      >
        <g fill={theme.cloud} opacity="0.9">
          <circle cx="58" cy="48" r="18" />
          <circle cx="80" cy="44" r="22" />
          <circle cx="102" cy="48" r="16" />
          <circle cx="298" cy="38" r="15" />
          <circle cx="320" cy="34" r="20" />
          <circle cx="342" cy="40" r="14" />
        </g>
        <path d="M0 165 Q95 110 205 155 T400 140 L400 280 L0 280 Z" fill={theme.hillFar} />
        <path d="M0 190 Q120 140 240 182 T400 168 L400 280 L0 280 Z" fill={theme.hillNear} />
        <polygon points="8,192 392,192 400,280 0,280" fill={theme.floorEdge} />
        <polygon points="16,184 384,184 398,258 2,258" fill={theme.floorTop} />
        <line x1="80" y1="184" x2="50" y2="258" stroke={theme.floorEdge} strokeWidth="2" opacity="0.45" />
        <line x1="160" y1="184" x2="150" y2="258" stroke={theme.floorEdge} strokeWidth="2" opacity="0.45" />
        <line x1="240" y1="184" x2="250" y2="258" stroke={theme.floorEdge} strokeWidth="2" opacity="0.45" />
        <line x1="320" y1="184" x2="350" y2="258" stroke={theme.floorEdge} strokeWidth="2" opacity="0.45" />
        <line x1="10" y1="215" x2="390" y2="215" stroke={theme.floorEdge} strokeWidth="2" opacity="0.4" />
      </svg>

      {/* Dust burst on Sacrifice Ultra */}
      {dustBurst && (
        <div
          key={dustBurst.id}
          className="pointer-events-none absolute top-[56%] left-[22%] z-30 h-28 w-28 -translate-x-1/2 -translate-y-1/2 animate-ping rounded-full opacity-80"
          style={{ backgroundColor: dustBurst.color }}
        />
      )}

      {/* Summoned elemental aura & side rune beside the Wizard */}
      {summonAura && <WizardSummonAura aura={summonAura} />}

      {/* Floating Elemental / Chaos Charging Orb above Wizard (persists across stages!) */}
      {chaosOrb && (() => {
        const orbColor = ELEMENT_HEX[chaosOrb.orbElement ?? 'chaos'];
        const orbLabel =
          (chaosOrb.orbElement ?? 'chaos') === 'chaos'
            ? formatCompactNumber(chaosOrb.accumulatedDmg)
            : `×${chaosOrb.charges ?? 1}`;
        return (
          <div
            aria-label="Charging Magic Ball"
            className="pointer-events-none absolute z-20 -translate-x-1/2 -translate-y-1/2"
            style={{ left: '22%', top: '34%' }}
          >
            <div className="relative flex h-14 w-14 items-center justify-center">
              <svg viewBox="0 0 80 80" className="absolute inset-0 h-full w-full animate-[spin_2.2s_linear_infinite]">
                <circle cx="40" cy="40" r="34" fill="none" stroke="#1e1b4b" strokeWidth="6" strokeDasharray="16 10" />
                <circle cx="40" cy="40" r="28" fill="none" stroke={orbColor} strokeWidth="4" strokeDasharray="12 12" />
              </svg>
              <div
                className={`flex h-10 w-10 items-center justify-center rounded-full border-2 border-white ${
                  chaosOrb.phase === 'releasing' ? 'animate-ping' : 'animate-pulse'
                }`}
                style={{ backgroundColor: orbColor, boxShadow: `0 0 22px ${orbColor}` }}
              />
              <span className="absolute font-mono text-[10px] font-black text-white drop-shadow-[0_1px_2px_rgba(0,0,0,0.95)]">
                {orbLabel}
              </span>
            </div>
            <div className="mt-0.5 text-center">
              <span className="rounded-full border border-[#3b2f2f] bg-[#1e1b4b] px-1.5 py-px text-[8px] font-black tracking-wide text-[#fde047] uppercase">
                {chaosOrb.phase === 'releasing'
                  ? `FIRE ${chaosOrb.roundsLeft}r`
                  : `${(chaosOrb.orbElement ?? 'chaos').toUpperCase()} ${chaosOrb.roundsLeft}r`}
              </span>
            </div>
          </div>
        );
      })()}

      {/* CUTE WIZARD (LEFT) — Outer div ONLY positions; inner div ONLY animates! */}
      <div
        aria-label="Cute Wizard"
        className="pointer-events-none absolute z-10 -translate-x-1/2 -translate-y-full"
        style={{ left: '22%', top: '76%' }}
      >
        <div className={`relative transition-transform duration-200 ${wizardAnimClass}`}>
          {wizardShield > 0 && wizardAnim !== 'dead' && (
            <div className="absolute -inset-2 rounded-full border-4 border-cyan-300/85 bg-cyan-300/15 shadow-[0_0_16px_rgba(34,211,238,0.65)]" />
          )}
          {wizardAnim === 'win' && (
            <div className="pointer-events-none absolute -top-5 left-1/2 -translate-x-1/2 text-lg animate-bounce">
              ✨🎉
            </div>
          )}

          <svg width="104" height="104" viewBox="0 0 104 104">
          <ellipse cx="52" cy="92" rx="22" ry="6" fill="rgba(15,23,42,0.24)" />
          <path d="M28 54 Q52 90 76 54 L68 86 L36 86 Z" fill={wizLook.palette.robe} stroke="#3b2f2f" strokeWidth="3" />
          <ellipse cx="52" cy="66" rx="19" ry="18" fill={wizLook.palette.robe} stroke="#3b2f2f" strokeWidth="3" />
          {wizLook.hasArmor && (
            <g fill="#cbd5e1" stroke="#3b2f2f" strokeWidth="2.5">
              <circle cx="33" cy="57" r="7" />
              <circle cx="71" cy="57" r="7" />
            </g>
          )}
          <path d="M39 61 Q52 70 65 61" fill="none" stroke={wizLook.palette.trim} strokeWidth="3.5" strokeLinecap="round" />
          <circle cx="52" cy="42" r="15" fill="#fde6d0" stroke="#3b2f2f" strokeWidth="3" />
          <circle cx="43" cy="45" r="2.8" fill="#fda4af" opacity="0.88" />
          <circle cx="61" cy="45" r="2.8" fill="#fda4af" opacity="0.88" />
          {wizardAnim === 'dead' ? (
            <g stroke="#3b2f2f" strokeWidth="2.5" strokeLinecap="round">
              <line x1="44" y1="38" x2="49" y2="43" />
              <line x1="49" y1="38" x2="44" y2="43" />
              <line x1="55" y1="38" x2="60" y2="43" />
              <line x1="60" y1="38" x2="55" y2="43" />
            </g>
          ) : (
            <g fill="#3b2f2f">
              <circle cx="46.5" cy="41" r="2.8" />
              <circle cx="57.5" cy="41" r="2.8" />
              <circle cx="47.3" cy="40" r="1" fill="#ffffff" />
              <circle cx="58.3" cy="40" r="1" fill="#ffffff" />
            </g>
          )}
          {wizLook.hasChaos ? (
            <g>
              <path d="M33 31 L39 11 L52 24 L65 11 L71 31 Z" fill="#fde047" stroke="#3b2f2f" strokeWidth="3" />
              <circle cx="52" cy="24" r="4" fill="#ec4899" stroke="#3b2f2f" strokeWidth="2" />
            </g>
          ) : (
            <g>
              <ellipse cx="52" cy="31" rx="26" ry="7" fill={wizLook.palette.robe} stroke="#3b2f2f" strokeWidth="3" />
              <path d="M33 30 Q50 -2 73 26 L68 31 Z" fill={wizLook.palette.robe} stroke="#3b2f2f" strokeWidth="3" />
              <circle cx="71" cy="22" r="4.5" fill={wizLook.palette.trim} stroke="#3b2f2f" strokeWidth="2" />
            </g>
          )}
          <g transform={wizardAnim === 'win' || wizardAnim === 'summon' || wizardAnim === 'charge' ? 'translate(80, 10) rotate(-14)' : 'translate(78, 18)'}>
            {wizLook.maxTier >= 5 ? (
              <g>
                <polygon points="0,0 7,28 -7,28" fill={wizLook.palette.orb} stroke="#3b2f2f" strokeWidth="2.5" />
                <rect x="-10" y="28" width="20" height="5" rx="2" fill="#fde047" stroke="#3b2f2f" strokeWidth="2" />
                <line x1="0" y1="33" x2="-2" y2="60" stroke="#78350f" strokeWidth="5" strokeLinecap="round" />
              </g>
            ) : (
              <g>
                <line x1="0" y1="14" x2="-4" y2="66" stroke="#92400e" strokeWidth="5" strokeLinecap="round" />
                <circle
                  cx="0"
                  cy="10"
                  r={wizLook.maxTier >= 3 ? 11 : 8}
                  fill={wizardAnim === 'charge' || wizardAnim === 'summon' ? '#fde047' : wizLook.palette.orb}
                  stroke="#3b2f2f"
                  strokeWidth="2.5"
                />
                {wizLook.maxTier >= 3 && (
                  <circle cx="0" cy="10" r="15" fill="none" stroke={wizLook.palette.trim} strokeWidth="2" strokeDasharray="4 4" />
                )}
                <circle cx="-3" cy="7" r="2.6" fill="#ffffff" opacity="0.9" />
              </g>
            )}
          </g>
        </svg>
        </div>
      </div>

      {/* DISTINCT CUTE ENEMIES (RIGHT) — Outer positions, inner animates! */}
      {renderedEnemies.map((enemy, idx) => {
        const def = getEnemyDef(enemy.enemyId);
        const rank = def?.rank ?? 'normal';
        const pos = positions[idx] ?? { xPct: 73, yPct: 68 };
        const anim = enemyAnims[enemy.uid];
        const isDying = anim === 'dead';
        const isSelected = enemy.uid === selectedTargetUid;
        const size = rank === 'boss' ? 112 : rank === 'elite' ? 92 : 76;

        const deathClass =
          rank === 'boss'
            ? 'animate-[rwz-death-boss_0.95s_ease-out_forwards]'
            : rank === 'elite'
              ? 'animate-[rwz-death-elite_0.75s_ease-out_forwards]'
              : 'rotate-[180deg] scale-0 opacity-0';

        return (
          <button
            key={enemy.uid}
            type="button"
            onClick={() => onSelectTarget(enemy.uid)}
            aria-label={`Target ${def?.name ?? enemy.enemyId}`}
            className="absolute z-10 -translate-x-1/2 -translate-y-full focus:outline-none"
            style={{ left: `${pos.xPct}%`, top: `${pos.yPct}%` }}
          >
            <div
              className={`relative transition-transform duration-200 ${
                isDying
                  ? deathClass
                  : anim === 'win'
                    ? 'animate-[rwz-enemy-win_0.45s_ease-in-out_infinite]'
                    : anim === 'hit'
                      ? 'translate-x-2 scale-90 brightness-200'
                      : anim === 'lunge'
                        ? '-translate-x-5 scale-105'
                        : 'hover:scale-105'
              }`}
            >
              {isSelected && !isDying && (
                <div className="absolute right-2 bottom-1 left-2 h-4 rounded-full border-4 border-amber-300 bg-amber-300/20 shadow-[0_0_12px_rgba(251,191,36,0.75)]" />
              )}
              <CuteEnemySprite enemy={enemy} size={size} />

              {/* Status VFX: Fire burning under feet */}
              {!isDying && (enemy.burnTurns > 0 || (enemy.superBurnTurns ?? 0) > 0) && (
                <div className="pointer-events-none absolute -bottom-1 left-1/2 -translate-x-1/2 flex items-end gap-0.5 animate-pulse">
                  <span className="text-sm leading-none drop-shadow">🔥</span>
                  {(enemy.superBurnTurns ?? 0) > 0 && (
                    <span className="text-lg leading-none drop-shadow">🔥</span>
                  )}
                  <span className="text-sm leading-none drop-shadow">🔥</span>
                </div>
              )}

              {/* Status VFX: Electric shock arcs around enemy */}
              {!isDying && (enemy.markedTurns > 0 || (enemy.conductanceTurns ?? 0) > 0) && (
                <svg
                  viewBox="0 0 80 80"
                  className="pointer-events-none absolute -inset-1 h-[calc(100%+8px)] w-[calc(100%+8px)] animate-pulse"
                  aria-hidden="true"
                >
                  <polyline points="8,24 18,32 10,42 20,50" fill="none" stroke="#fde047" strokeWidth="3" strokeLinecap="round" />
                  <polyline points="72,22 62,32 70,40 60,52" fill="none" stroke="#facc15" strokeWidth="3" strokeLinecap="round" />
                  <polyline points="34,6 40,14 48,6" fill="none" stroke="#ffffff" strokeWidth="2.5" strokeLinecap="round" />
                </svg>
              )}

              {/* Status VFX: Frozen in a translucent Ice Cube! */}
              {!isDying && enemy.frozenTurns > 0 && (
                <div
                  aria-label="Frozen in ice cube"
                  className="pointer-events-none absolute -inset-1 rounded-xl border-[3px] border-white/90 bg-cyan-300/45 shadow-[0_0_16px_rgba(34,211,238,0.85),inset_0_0_12px_rgba(255,255,255,0.75)]"
                >
                  <div className="absolute top-1.5 left-1.5 h-3 w-8 -rotate-12 rounded-full bg-white/65" />
                  <div className="absolute right-2 bottom-2 h-2 w-5 -rotate-12 rounded-full bg-white/45" />
                </div>
              )}
            </div>
          </button>
        );
      })}

      {/* Special Elite & Boss Death Shockwave Bursts */}
      {deathBursts.map((b) => (
        <div
          key={b.id}
          className="pointer-events-none absolute z-25 -translate-x-1/2 -translate-y-1/2 rounded-full border-4"
          style={{
            left: `${b.xPct}%`,
            top: `${b.yPct}%`,
            width: b.rank === 'boss' ? 90 : 62,
            height: b.rank === 'boss' ? 90 : 62,
            borderColor: b.rank === 'boss' ? '#fde047' : '#f97316',
            backgroundColor: b.rank === 'boss' ? 'rgba(253,224,71,0.35)' : 'rgba(249,115,22,0.28)',
            animation: 'rwz-burst 0.75s ease-out forwards',
          }}
        />
      ))}

      {/* Flying Real Magic Projectiles (Wizard -> Enemy or Enemy -> Wizard) */}
      {projectiles.map((proj) => (
        <div
          key={proj.id}
          className="pointer-events-none absolute z-25"
          style={
            {
              '--rwz-fx': `${proj.fromX}%`,
              '--rwz-fy': `${proj.fromY}%`,
              '--rwz-tx': `${proj.toX}%`,
              '--rwz-ty': `${proj.toY}%`,
              animation: `rwz-proj-fly ${proj.tier === 'ultra' ? '0.44s' : '0.32s'} cubic-bezier(0.22,0.61,0.36,1) forwards`,
            } as React.CSSProperties
          }
        >
          <ProjectileArt element={proj.element} tier={proj.tier} isEnemy={proj.isEnemy} />
        </div>
      ))}

      {/* Sky / Eruption Secondary Strikes (Thunderbolts, Ice Swords, Fireballs, Meteors, Stone Pillars, Chaos Rifts) */}
      {skyStrikes.map((s) => (
        <div
          key={s.id}
          className="pointer-events-none absolute z-25"
          style={{
            left: `calc(${s.xPct}% + ${s.offsetX}px)`,
            top: `${s.yPct}%`,
            animation: 'rwz-sky-drop 0.38s ease-in forwards',
          }}
        >
          <SkyStrikeArt element={s.element} />
        </div>
      ))}

      {/* Floating K/M/B Popups */}
      {popups.map((p) => (
        <div
          key={p.id}
          className={`pointer-events-none absolute z-30 -translate-x-1/2 -translate-y-1/2 font-black whitespace-nowrap ${
            p.big ? 'text-lg' : 'text-xs'
          }`}
          style={{
            left: `${p.xPct}%`,
            top: `${p.yPct}%`,
            color: p.color,
            textShadow: '0 2px 0 #0f172a, 0 -1px 0 #0f172a, 2px 0 0 #0f172a, -2px 0 0 #0f172a',
          }}
        >
          {p.text}
        </div>
      ))}

      {/* Clear NORMAL / RARE / ULTRA Spell Callout Banner (Wizard shouts spell name!) */}
      {castCallout && (
        <div className="pointer-events-none absolute inset-x-0 top-12 z-30 flex justify-center px-3">
          <div
            className={`rounded-xl border-2 border-[#3b2f2f] border-b-4 px-3.5 py-1 text-center font-black uppercase shadow-lg ${
              castCallout.tier === 'ultra'
                ? 'bg-amber-400 text-[#3b2f2f] text-sm'
                : castCallout.tier === 'rare'
                  ? 'bg-sky-400 text-[#0c4a6e] text-xs'
                  : 'bg-[#fdf6e3] text-[#3b2f2f] text-xs'
            }`}
          >
            {castCallout.tier === 'ultra' ? '★ ULTRA · ' : castCallout.tier === 'rare' ? '✦ RARE · ' : ''}
            {castCallout.spellName}!
          </div>
        </div>
      )}

      {/* Turn / Enemy Spell / Dust Banner */}
      {!castCallout && turnBanner && (
        <div className="pointer-events-none absolute inset-x-0 top-12 z-30 flex justify-center px-3">
          <span
            className={`rounded-xl border-2 border-[#3b2f2f] border-b-4 px-3 py-1 text-xs font-black tracking-wide text-white uppercase shadow-md ${turnBanner.bg}`}
          >
            {turnBanner.text}
          </span>
        </div>
      )}

      {children}
    </div>
  );
}
