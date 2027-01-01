import type {
  EdgeDirection,
  GridCoord0,
  GridCoord1,
  ItemRarity,
  RWizardCompendium,
  RWizardPreferences,
  RWizardRecords,
  SpellElement,
} from '../types';

export const R_WIZARD_APP_ID = 'r-wizard';
export const R_WIZARD_SCHEMA_VERSION = 2 as const;

export const GRID_SIZE = 5;
export const STANDBY_SIZE = 10;
export const INITIAL_UNLOCKED_TILES = 9;
export const MAX_UNLOCKED_TILES = 25;

/** Base Wizard starting stats (rebalanced stronger base). */
export const WIZARD_BASE_HP = 120;
export const WIZARD_BASE_POWER = 12;
export const WIZARD_BASE_DEFENCE = 2;
export const WIZARD_BASE_LUCK = 8;
export const WIZARD_BASE_MANA_LIMIT = 12;
export const MAX_WIZARD_LUCK = 100;
export const WIZARD_BASE_CRIT_CHANCE = 10;
export const WIZARD_BASE_CRIT_DMG = 150;
export const WIZARD_BASE_REELS = 3;
export const WIZARD_MAX_REELS = 5;
export const MAX_CRIT_CHANCE = 100;

/** Additive Mana cost per item tier (T1=1, T2=2, T3=4, T4=8, T5=16). Never multiplicative. */
export const ITEM_MANA_COST_BY_TIER: Readonly<Record<ItemRarity, number>> = {
  1: 1,
  2: 2,
  3: 4,
  4: 8,
  5: 16,
};

/** Escalating cost for base stat upgrades in Shop & Arcane Shrine (never constant 25). */
export function getStatUpgradeCost(usedCount: number): number {
  const n = Math.max(0, Math.floor(usedCount));
  return 25 + n * 20 + n * n * 5;
}

/** Default number roll bounds before item min/max overrides. */
export const DEFAULT_ROLL_MIN = 0;
export const DEFAULT_ROLL_MAX = 3;
export const ABSOLUTE_MAX_ROLL = 9;

/** Same-element default multipliers (when no item overrides them). */
export const SAME_ELEMENT_DEFAULT_MULT: Readonly<Record<2 | 3 | 4 | 5, number>> = {
  2: 1.5,
  3: 2.0,
  4: 3.0,
  5: 5.0,
};

/** Slot machine weighting constants (General always keeps floor; elemental items scale higher). */
export const GENERAL_BASE_WEIGHT = 28;
export const ELEMENT_WEIGHT_PER_ITEM = 20;
export const GENERAL_EXTRA_WEIGHT_PER_ITEM = 6;

/** Status constants. */
export const BURN_DURATION_TURNS = 2;
export const BURN_MAX_STACKS = 10;
export const BURN_MAX_HP_PCT_PER_STACK = 5;
export const CHILL_MAX_DELAY_PER_CYCLE = 3;
export const MARKED_DURATION_TURNS = 2;
export const MARKED_DMG_MULT = 1.35;
export const REFLECT_PCT = 30;

/** Overload Bar progression (escalating threshold curve + Mana Limit reward). */
export const OVERLOAD_GAIN_HIT = 14;
export const OVERLOAD_GAIN_MINION_KILL = 25;
export const OVERLOAD_GAIN_NORMAL_KILL = 35;
export const OVERLOAD_GAIN_ELITE_KILL = 60;
export const OVERLOAD_GAIN_BOSS_KILL = 90;
export const OVERLOAD_MANA_LIMIT_GAIN = 4;
export const OVERLOAD_HEAL_PCT = 0.2;

/**
 * Escalating Overload threshold:
 * Easier first 10 overloads (0..9 -> 60, 80, 102, 128, 156, 188, 222, 260, 300, 344)
 * Steeper scaling after overload 10 (10+) where higher-tier rewards unlock.
 */
export function getOverloadThreshold(overloadCount: number): number {
  const c = Math.max(0, Math.floor(overloadCount));
  if (c <= 9) {
    return Math.round(60 + c * 18 + c * c * 1.5);
  }
  const over = c - 9;
  return Math.round(344 + over * 85 + over * over * 20);
}

/**
 * Per-stage cap on base stat upgrades (scales up after each stage: S1=2, S2=4, S3=6, ...).
 */
export function getStageStatUpgradeCap(stage: number): number {
  return Math.max(2, Math.floor(stage) * 2);
}

/**
 * T1–T5 item probability table driven by Wizard Luck (0..100).
 * Starts low (WIZARD_BASE_LUCK = 5) so early game heavily favors T1–T2 items.
 */
export function getLuckTierOdds(luck: number): Record<ItemRarity, number> {
  const L = Math.max(0, Math.min(MAX_WIZARD_LUCK, Math.floor(luck)));
  if (L < 20) return { 1: 72, 2: 24, 3: 4, 4: 0, 5: 0 };
  if (L < 40) return { 1: 50, 2: 34, 3: 14, 4: 2, 5: 0 };
  if (L < 60) return { 1: 30, 2: 34, 3: 24, 4: 10, 5: 2 };
  if (L < 80) return { 1: 14, 2: 26, 3: 32, 4: 20, 5: 8 };
  return { 1: 5, 2: 15, 3: 30, 4: 30, 5: 20 };
}

/**
 * Combined Overload/Luck rarity odds (kept for backwards compatibility with callers).
 * Higher Overload counts yield better rarity odds.
 */
export function getOverloadTierOdds(overloadCount: number): Record<ItemRarity, number> {
  const c = Math.max(0, Math.floor(overloadCount));
  return getLuckTierOdds(WIZARD_BASE_LUCK + c * 18);
}

/** Item Selection, Shop & Special Room economy constants. */
export const DEFAULT_DRAFT_CHOICES = 3;
export const MAX_DRAFT_CHOICES = 5;
export const SHOP_ITEM_COUNT = 4;
export const SHOP_REROLL_BASE_COST = 15;
export const SHOP_REROLL_STEP_COST = 5;
export const FORGE_REPLACEMENT_CHOICES = 5;
export const MAX_SPECIAL_ROOM_STAT_UPGRADES = 2;
export const SPECIAL_ROOM_STAT_COST = 25;
export const SPECIAL_ROOM_FORGE_COST = 20;

/** Endless theme order: 4 elements, general, plus super-difficult Chaos (Endless Mode ONLY!). */
export const ENDLESS_THEME_ORDER = [
  'courtyard',
  'frostspire',
  'astral_sanctum',
  'chaos',
] as const;
export const BOSS_CLEAR_HEAL_PCT = 20;

export const SALVAGE_VALUE_BY_TIER: Record<ItemRarity, number> = {
  1: 6,
  2: 14,
  3: 26,
  4: 45,
  5: 80,
};

export const REFORGE_COST_BY_TIER: Record<ItemRarity, number> = {
  1: 15,
  2: 28,
  3: 48,
  4: 75,
  5: 110,
};

export const ITEM_BUY_COST_BY_TIER: Record<ItemRarity, number> = {
  1: 15,
  2: 28,
  3: 48,
  4: 75,
  5: 115,
};

export const RARITY_LABELS: Record<ItemRarity, string> = {
  1: 'Common',
  2: 'Uncommon',
  3: 'Rare',
  4: 'Epic',
  5: 'Legendary',
};

export const ALL_SPELL_ELEMENTS: readonly SpellElement[] = [
  'general',
  'fire',
  'ice',
  'electric',
  'earth',
];

export const ELEMENTAL_CATEGORIES: readonly Exclude<SpellElement, 'general'>[] = [
  'fire',
  'ice',
  'electric',
  'earth',
];

/** Directional edge offsets matching top/right/bottom/left. */
export const EDGE_DIRECTION_OFFSETS: Record<EdgeDirection, readonly [dr: number, dc: number]> = {
  top: [-1, 0],
  right: [0, 1],
  bottom: [1, 0],
  left: [0, -1],
};

export const OPPOSITE_EDGE: Record<EdgeDirection, EdgeDirection> = {
  top: 'bottom',
  right: 'left',
  bottom: 'top',
  left: 'right',
};

/** Initial 3×3 active center: [2,2] through [4,4] (9 tiles, 1-indexed). */
export const INITIAL_ACTIVE_COORDS_1: readonly GridCoord1[] = [
  [2, 2],
  [2, 3],
  [2, 4],
  [3, 2],
  [3, 3],
  [3, 4],
  [4, 2],
  [4, 3],
  [4, 4],
];

/** Deterministic 16-tile clockwise perimeter unlock order (#10 through #25). */
export const GRID_UNLOCK_SEQUENCE_1: readonly GridCoord1[] = [
  [1, 2],
  [1, 3],
  [1, 4],
  [1, 5],
  [2, 5],
  [3, 5],
  [4, 5],
  [5, 5],
  [5, 4],
  [5, 3],
  [5, 2],
  [5, 1],
  [4, 1],
  [3, 1],
  [2, 1],
  [1, 1],
];

export const toZeroIndexed = ([r, c]: GridCoord1): GridCoord0 => [
  (r - 1) as 0 | 1 | 2 | 3 | 4,
  (c - 1) as 0 | 1 | 2 | 3 | 4,
];

export const toOneIndexed = ([r, c]: GridCoord0): GridCoord1 => [
  (r + 1) as 1 | 2 | 3 | 4 | 5,
  (c + 1) as 1 | 2 | 3 | 4 | 5,
];

export const INITIAL_ACTIVE_COORDS_0: readonly GridCoord0[] =
  INITIAL_ACTIVE_COORDS_1.map(toZeroIndexed);

export const GRID_UNLOCK_SEQUENCE_0: readonly GridCoord0[] =
  GRID_UNLOCK_SEQUENCE_1.map(toZeroIndexed);

/** Storage keys under ScopedAppStorage('r-wizard'). */
export const STORAGE_KEYS = {
  activeRun: 'activeRun',
  records: 'records',
  compendium: 'compendium',
  preferences: 'preferences',
} as const;

export const DEFAULT_RECORDS: RWizardRecords = {
  totalRuns: 0,
  totalWins: 0,
  bestStage: 0,
  bestPush: 0,
  bestTurnsToWin: null,
  highestSingleHit: 0,
  mostStonesHeld: 0,
};

export const DEFAULT_COMPENDIUM: RWizardCompendium = {
  discoveredItemIds: [],
  discoveredSpellIds: [],
  defeatedEnemyIds: [],
};

export const DEFAULT_PREFERENCES: RWizardPreferences = {
  speedMultiplier: 1,
  muted: false,
  showProbabilities: true,
  autoSpin: false,
};

/** 4 orthogonal neighbor offsets (Up, Down, Left, Right). */
export const ORTHOGONAL_OFFSETS: readonly (readonly [dr: number, dc: number])[] = [
  [-1, 0],
  [1, 0],
  [0, -1],
  [0, 1],
];
