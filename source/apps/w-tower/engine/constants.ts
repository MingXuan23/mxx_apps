import type { ElementalStoneType, EnemyFamily, RelicId, StoneType, TowerSide } from './types';

/** Logical pixel resolution (strict 9:16 portrait grid; rendered at 2x HD pixel density!). */
export const LOGICAL_WIDTH = 270;
export const LOGICAL_HEIGHT = 480;
export const CANVAS_SCALE = 2;

/** Vertical band boundaries inside the logical 270x480 playfield. */
export const BAND_TOP_HUD_END = 36;
export const BAND_RIFT_START = 36;
export const BAND_RIFT_END = 76;
export const BAND_BATTLE_START = 76;
export const BAND_BATTLE_END = 260;
export const BAND_WALL_Y = 266;
export const BAND_WALL_HEIGHT = 20;
export const BAND_TOWERS_Y = 296;
export const BAND_DEFENSE_END = 316;

export const TOWER_SIDES: TowerSide[] = ['left', 'center', 'right'];

export const TOWER_POSITIONS: Record<TowerSide, { x: number; y: number }> = {
  left: { x: 52, y: 298 },
  center: { x: 135, y: 298 },
  right: { x: 218, y: 298 },
};

export const ELEMENTAL_STONES: Exclude<StoneType, 'general'>[] = [
  'fire',
  'ice',
  'void',
  'time',
  'earth',
  'electric',
  'soul',
];

export const ALL_STONES: StoneType[] = ['general', ...ELEMENTAL_STONES];

export const ENEMY_FAMILIES: EnemyFamily[] = ['slime', 'skeleton', 'goblin', 'dragon'];

/** Exact enemy family weaknesses (+35% bonus damage). */
export const FAMILY_WEAKNESS_LABEL: Record<EnemyFamily, string> = {
  slime: 'Electric / Fire',
  skeleton: 'Soul / Earth',
  goblin: 'Time / Earth',
  dragon: 'Void / Single-Target',
};

/** Visual weakness stone icons rendered in HUD & Briefing cards. */
export const FAMILY_WEAKNESS_STONES: Record<EnemyFamily, ElementalStoneType[]> = {
  slime: ['electric', 'fire'],
  skeleton: ['soul', 'earth'],
  goblin: ['time', 'earth'],
  dragon: ['void'],
};

/** 8 high-dopamine roguelike passive relics for build variety & replayability. */
export const RELIC_DEFS: Record<
  RelicId,
  { id: RelicId; name: string; icon: string; badge: string; shortDesc: string; color: string }
> = {
  'ember-crown': {
    id: 'ember-crown',
    name: 'Ember Crown',
    icon: '👑',
    badge: 'FIRE',
    shortDesc: '+25% Fire · Burn spreads on kill',
    color: '#f97316',
  },
  'frost-prism': {
    id: 'frost-prism',
    name: 'Frost Prism',
    icon: '💎',
    badge: 'ICE',
    shortDesc: '+30% DMG vs slowed/frozen',
    color: '#38bdf8',
  },
  'chrono-gear': {
    id: 'chrono-gear',
    name: 'Chrono Gear',
    icon: '⚙',
    badge: 'TIME',
    shortDesc: 'Every 4th absorb: +1 Haste & -0.8s Stun',
    color: '#2dd4bf',
  },
  'soul-lantern': {
    id: 'soul-lantern',
    name: 'Soul Lantern',
    icon: '🏮',
    badge: 'SOUL',
    shortDesc: 'Every 5 kills: +1 Wraith',
    color: '#a855f7',
  },
  'twin-core': {
    id: 'twin-core',
    name: 'Twin Core',
    icon: '✦',
    badge: 'ECHO',
    shortDesc: '25% spell double-cast (50% DMG)',
    color: '#facc15',
  },
  'alchemy-magnet': {
    id: 'alchemy-magnet',
    name: 'Alchemy Magnet',
    icon: '🧲',
    badge: 'LOOT',
    shortDesc: '30% drops spawn +1 Tier',
    color: '#34d399',
  },
  'thorn-bastion': {
    id: 'thorn-bastion',
    name: 'Thorn Bastion',
    icon: '🛡',
    badge: 'WALL',
    shortDesc: 'Wall heals 6/s + reflects melee',
    color: '#84cc16',
  },
  'execution-sigil': {
    id: 'execution-sigil',
    name: 'Execution Sigil',
    icon: '☠',
    badge: 'EXEC',
    shortDesc: 'Executes foes ≤12% HP (Boss ≤8%)',
    color: '#ef4444',
  },
};

export const WEAKNESS_MULTIPLIER = 1.35;

/** Core gameplay timing constants (v2.0 persistent ring & stackable 4.5s stun). */
export const DOUBLE_TAP_WINDOW_MS = 260;
export const HEX_ROTATE_INTERVAL_SEC = 1.5;
export const HEX_ABSORB_ANIM_SEC = 0.42;
export const MERGE_COOLDOWN_SEC = 1.0;
export const SWAP_PENALTY_PER_SPACE_SEC = 1.5;
export const MAX_SINGLE_SWAP_STUN_SEC = 4.5;
export const QUEUE_SWAP_STUN_SEC = 4.5;
export const CROSS_TOWER_SWAP_STUN_SEC = 4.5;
export const STUN_RING_REVOLUTION_SEC = 1.5;
/** T1–T3 merges are free for every unlocked stone (no upgrade needed). T4+ still needs unlocks. */
export const FREE_MERGE_TIER_CAP = 3;
/** Time Stone stun buffer: absorbs incoming stun before it lands. Max per tower. */
export const MAX_STUN_BUFFER_SEC = 6.0;
export const TIME_STUN_BUFFER_SEC: Record<number, number> = {
  1: 1.5,
  2: 2.0,
  3: 2.5,
  4: 3.0,
  5: 3.5,
  6: 4.0,
  7: 4.5,
};
/** Chance Time Stone does a free merge-enabling swap (when one exists) instead of granting buffer. */
export const TIME_MERGE_SWAP_CHANCE = 0.5;
export const OVERFLOW_DECAY_SEC = 3.0;
export const AUTO_STONE_PENDING_DECAY_SEC = 9.0;
export const STONE_QUEUE_MAX_SLOTS = 6;
export const MAX_EQUIPPED_BOOKS = 3;
export const MAX_BOOK_CHARGES = 3;
export const BOOK_CASTS_TO_UPGRADE = 3;
export const MAX_BOOK_LEVEL = 5;
export const BOSS_ENTRANCE_SEC = 1.5;
export const BOSS_TELEGRAPH_SEC = 1.5;
export const ENDLESS_BOSS_TIMER_SEC = 60.0;
export const CAPSTONE_WINDOW_SEC = 12.0;
export const CAST_ANTICIPATION_SEC = 0.15;
export const TOAST_DURATION_SEC = 4.5;
export const TOAST_DISSOLVE_SEC = 4.5;
export const MAX_VISIBLE_TOASTS = 4;
export const MAX_STONE_TIER = 7;

/** Brisk office-session wave pacing & countdown constants. */
export const WAVE_CAMPAIGN_HALF_SEC = 20.0;
export const ELITE_PREP_COUNTDOWN_SEC = 8.0;
export const BOSS_PREP_COUNTDOWN_SEC = 8.0;

/** Progressive Endless half-duration: 22s -> 28s -> 34s -> 40s -> 45s cap (snappy, never exhausting!). */
export function getEndlessHalfDuration(wave: number): number {
  const step = Math.max(0, wave - 4);
  return Math.min(45, 22 + step * 6);
}

/** First stone starts at 10 o'clock (Slot 5) and fills counter-clockwise so tap 1 drops into 12 o'clock. */
export const HEX_INSERT_ORDER: number[] = [5, 4, 3, 2, 1, 0];

/** Fast PvZ sunlight-style ground drop & flight animation constants. */
export const GROUND_DROP_AUTO_COLLECT_SEC = 0.85;
export const FLYING_STONE_DURATION_SEC = 0.48;
export const LONG_PRESS_MS = 420;
export const HEX_FUSE_ANIM_SEC = 0.38;

/** Sub-linear tier multiplier for persistent non-consumed elemental stones (T1..T7). */
export const TIER_POWER_MULT: Record<number, number> = {
  1: 1.0,
  2: 1.35,
  3: 1.7,
  4: 2.15,
  5: 2.6,
  6: 3.1,
  7: 3.75,
};

/** Time stone rotation haste duration & active stun shave (balanced for permanent 9s cycle). */
export const TIME_ROTATION_HASTE_DURATION: Record<number, number> = {
  1: 2.0,
  2: 2.3,
  3: 2.6,
  4: 2.8,
  5: 3.0,
  6: 3.2,
  7: 3.8,
};

export const TIME_STUN_SHAVE_SEC: Record<number, number> = {
  1: 1.0,
  2: 1.2,
  3: 1.4,
  4: 1.5,
  5: 1.6,
  6: 1.8,
  7: 2.2,
};

/** Legacy compatibility map exported for inspector reference. */
export const TIME_FREE_ACTION_DURATION = TIME_ROTATION_HASTE_DURATION;

/** Boss Magic Hex Array timing constants. */
export const BOSS_HEX_ROTATE_INTERVAL_SEC = 2.2;
export const BOSS_HEX_ULTRA_CHARGES = 3;

/** Further reduced drop chances: Elemental stones come strictly from Bosses (100%) & rare Elite drops! */
export const NORMAL_GENERAL_DROP_CHANCE = 0.07;
export const ELITE_ELEMENTAL_DROP_CHANCE = 0.22;
export const STONE_CARRIER_SPAWN_CHANCE = 0;

/** Stone display metadata (hue-shifted retro palette + colorblind-safe symbol + concise 2-4 word summary). */
export const STONE_META: Record<
  StoneType,
  {
    name: string;
    shortDesc: string;
    color: string;
    dark: string;
    light: string;
    symbol: string;
    mergeable: boolean;
  }
> = {
  general: {
    name: 'General',
    shortDesc: '1-Time Buff',
    color: '#9ca3af',
    dark: '#374151',
    light: '#e5e7eb',
    symbol: '★',
    mergeable: false,
  },
  fire: {
    name: 'Fire',
    shortDesc: 'AoE Blast',
    color: '#f97316',
    dark: '#7c2d12',
    light: '#fed7aa',
    symbol: '🔥',
    mergeable: true,
  },
  ice: {
    name: 'Ice',
    shortDesc: 'Freeze + Slow',
    color: '#38bdf8',
    dark: '#0c4a6e',
    light: '#e0f2fe',
    symbol: '❄',
    mergeable: true,
  },
  void: {
    name: 'Void',
    shortDesc: 'Boss Sniper',
    color: '#b91c1c',
    dark: '#450a0a',
    light: '#fca5a5',
    symbol: '◉',
    mergeable: true,
  },
  time: {
    name: 'Time',
    shortDesc: 'Haste + Stun Shield',
    color: '#2dd4bf',
    dark: '#134e4a',
    light: '#fef08a',
    symbol: '⌛',
    mergeable: true,
  },
  earth: {
    name: 'Earth',
    shortDesc: 'Heal + Push',
    color: '#65a30d',
    dark: '#365314',
    light: '#d9f99d',
    symbol: '⛨',
    mergeable: true,
  },
  electric: {
    name: 'Electric',
    shortDesc: 'Chain ×4',
    color: '#facc15',
    dark: '#713f12',
    light: '#fef9c3',
    symbol: '⚡',
    mergeable: true,
  },
  soul: {
    name: 'Soul',
    shortDesc: 'Ally Army',
    color: '#a855f7',
    dark: '#3b0764',
    light: '#e9d5ff',
    symbol: '☠',
    mergeable: true,
  },
};

export const BASE_WALL_MAX_HP = 650;
export const BASE_TOWER_MAX_HP = 320;
export const BASE_TOWER_ATTACK_INTERVAL = 0.72;
export const BASE_TOWER_DAMAGE = 34;

/** Queued next-attack spell system constants. */
export const MAX_QUEUED_SPELL_ATTACKS = 5;
export const WALL_KNOCKBACK_ZONE_Y = BAND_WALL_Y - 26;
export const WALL_KNOCKBACK_COOLDOWN_SEC = 3.0;
export const SOUL_MARK_DURATION_SEC = 8.0;
export const SOUL_MARK_ALLY_BONUS = 1.6;
export const TIME_HASTED_ATTACKS_COUNT = 5;
