import {
  BOOK_CASTS_TO_UPGRADE,
  ELEMENTAL_STONES,
  MAX_BOOK_CHARGES,
  MAX_BOOK_LEVEL,
  MAX_EQUIPPED_BOOKS,
  TOWER_SIDES,
} from './constants';
import { markChallengeProgress } from './challenges';
import { showToast, syncAllMergeHighlights } from './hexArray';
import { promoteQueueToTowers } from './stoneQueue';
import type {
  ElementalStoneType,
  EquippedMagicBook,
  GameState,
  StoneInstance,
  TowerSide,
} from './types';

export interface MagicBookDef {
  id: string;
  name: string;
  length: 2 | 3 | 4 | 5;
  /** Number of distinct elemental stone types (<=2 for len < 4, <=3 for len >= 4). */
  distinctTypes: number;
  /** Pure-elemental multiset recipe (ZERO general stones!). */
  pattern?: ElementalStoneType[];
  variablePattern?: 'A-A-B-B-C';
  /** Required elemental stone types that must ALL be unlocked before this book can unlock. */
  requiredStones: ElementalStoneType[];
  /** Base cooldown at Lv1 (scales up at Lv2..Lv5 for stronger % Ultra Spell). */
  baseCooldown: number;
  /** Unique highlight hex color for this Magic Book. */
  color: string;
  colorName: string;
  summary: string;
}

/**
 * Pure-Elemental 18-Book Roster (lengths 2, 3, 4, and 5; ZERO General stones!).
 * - Lengths 2 & 3: max 2 distinct elemental types.
 * - Lengths 4 & 5: max 3 distinct elemental types (locked until ≥1 2/3-stone book is collected!).
 */
export const MAGIC_BOOKS: MagicBookDef[] = [
  // ── 2-Stone Books (Base CD 8s) ────────────────────────────────────────────
  {
    id: 'ember-echo',
    name: 'Ember Echo',
    length: 2,
    distinctTypes: 1,
    pattern: ['fire', 'fire'],
    requiredStones: ['fire'],
    baseCooldown: 8,
    color: '#FB923C',
    colorName: 'Blazing Amber',
    summary: 'Inferno Nova AoE + Global Burn',
  },
  {
    id: 'thermal-shock',
    name: 'Thermal Shock',
    length: 2,
    distinctTypes: 2,
    pattern: ['fire', 'ice'],
    requiredStones: ['fire', 'ice'],
    baseCooldown: 8,
    color: '#FF6B35',
    colorName: 'Ember Coral',
    summary: 'Steam Blast + Freeze + Shield',
  },
  {
    id: 'plasma-surge',
    name: 'Plasma Surge',
    length: 2,
    distinctTypes: 2,
    pattern: ['fire', 'electric'],
    requiredStones: ['fire', 'electric'],
    baseCooldown: 8,
    color: '#FFD166',
    colorName: 'Solar Amber',
    summary: 'Volt Barrage + Tower SPD Buff',
  },
  {
    id: 'rift-frost',
    name: 'Rift Frost',
    length: 2,
    distinctTypes: 2,
    pattern: ['ice', 'void'],
    requiredStones: ['ice', 'void'],
    baseCooldown: 8,
    color: '#7C3AED',
    colorName: 'Abyssal Violet',
    summary: 'Freeze Shatter + Boss Vuln',
  },
  {
    id: 'chrono-bastion',
    name: 'Chrono Bastion',
    length: 2,
    distinctTypes: 2,
    pattern: ['time', 'earth'],
    requiredStones: ['time', 'earth'],
    baseCooldown: 8,
    color: '#2EC4B6',
    colorName: 'Jade Chronos',
    summary: 'Wall Heal + Clear Tower Stun',
  },
  {
    id: 'phantom-voltage',
    name: 'Phantom Voltage',
    length: 2,
    distinctTypes: 2,
    pattern: ['soul', 'electric'],
    requiredStones: ['soul', 'electric'],
    baseCooldown: 8,
    color: '#C77DFF',
    colorName: 'Neon Orchid',
    summary: 'Volt Wraith Squad + Stun Arc',
  },
  {
    id: 'abyssal-erosion',
    name: 'Abyssal Erosion',
    length: 2,
    distinctTypes: 2,
    pattern: ['void', 'earth'],
    requiredStones: ['void', 'earth'],
    baseCooldown: 8,
    color: '#E63946',
    colorName: 'Crimson Magma',
    summary: 'Quake Push + Heavy Shred',
  },

  // ── 3-Stone Books (Base CD 11s) ───────────────────────────────────────────
  {
    id: 'cinder-frostbite',
    name: 'Cinder Frostbite',
    length: 3,
    distinctTypes: 2,
    pattern: ['fire', 'fire', 'ice'],
    requiredStones: ['fire', 'ice'],
    baseCooldown: 11,
    color: '#FF8C42',
    colorName: 'Flame-Gold',
    summary: 'Twin Meteors + Frost Nova',
  },
  {
    id: 'static-glacier',
    name: 'Static Glacier',
    length: 3,
    distinctTypes: 2,
    pattern: ['ice', 'ice', 'electric'],
    requiredStones: ['ice', 'electric'],
    baseCooldown: 11,
    color: '#38BDF8',
    colorName: 'Cryo Sky',
    summary: 'Deep Freeze + 8-Jump Storm',
  },
  {
    id: 'temporal-bulwark',
    name: 'Temporal Bulwark',
    length: 3,
    distinctTypes: 2,
    pattern: ['earth', 'earth', 'time'],
    requiredStones: ['earth', 'time'],
    baseCooldown: 11,
    color: '#10B981',
    colorName: 'Emerald Aegis',
    summary: 'Aegis Shield + Time Slow + Gen',
  },
  {
    id: 'soul-reaping',
    name: 'Soul Reaping',
    length: 3,
    distinctTypes: 2,
    pattern: ['soul', 'soul', 'void'],
    requiredStones: ['soul', 'void'],
    baseCooldown: 11,
    color: '#A855F7',
    colorName: 'Royal Amethyst',
    summary: 'Boss Execute + Armored Knights',
  },

  // ── 4-Stone Books (Base CD 14s — requires ≥1 2/3-stone book first!) ───────
  {
    id: 'pyroclasm-tome',
    name: 'Pyroclasm Tome',
    length: 4,
    distinctTypes: 2,
    pattern: ['fire', 'fire', 'fire', 'ice'],
    requiredStones: ['fire', 'ice'],
    baseCooldown: 14,
    color: '#FF4D00',
    colorName: 'Volcanic Orange',
    summary: 'Volcanic Cataclysm + Shatter',
  },
  {
    id: 'clockwork-storm',
    name: 'Clockwork Storm',
    length: 4,
    distinctTypes: 3,
    pattern: ['time', 'time', 'electric', 'ice'],
    requiredStones: ['time', 'electric', 'ice'],
    baseCooldown: 14,
    color: '#FACC15',
    colorName: 'Clockwork Gold',
    summary: 'Time Stop 2.5s + Thunder Surge',
  },
  {
    id: 'grim-harvest',
    name: 'Grim Harvest',
    length: 4,
    distinctTypes: 3,
    pattern: ['soul', 'soul', 'void', 'earth'],
    requiredStones: ['soul', 'void', 'earth'],
    baseCooldown: 14,
    color: '#9333EA',
    colorName: 'Deep Necro Purple',
    summary: 'Reaper Vanguard + Lane Crush',
  },
  {
    id: 'elemental-crucible',
    name: 'Elemental Crucible',
    length: 4,
    distinctTypes: 3,
    pattern: ['fire', 'ice', 'electric', 'fire'],
    requiredStones: ['fire', 'ice', 'electric'],
    baseCooldown: 14,
    color: '#06B6D4',
    colorName: 'Prismatic Cyan',
    summary: 'Tri-Element Screen Shockwave',
  },

  // ── 5-Stone Books (Base CD 17s — requires ≥1 2/3-stone book first!) ───────
  {
    id: 'tri-force-anchor',
    name: 'Tri-Force Anchor',
    length: 5,
    distinctTypes: 3,
    variablePattern: 'A-A-B-B-C',
    requiredStones: [],
    baseCooldown: 17,
    color: '#F43F5E',
    colorName: 'Rose Astral',
    summary: 'A-A-B-B-C · Astral Apocalypse',
  },
  {
    id: 'citadel-grimoire',
    name: 'Citadel Grimoire',
    length: 5,
    distinctTypes: 3,
    pattern: ['earth', 'earth', 'time', 'time', 'ice'],
    requiredStones: ['earth', 'time', 'ice'],
    baseCooldown: 17,
    color: '#14B8A6',
    colorName: 'Radiant Teal',
    summary: 'Full Citadel Fortress + Rewind',
  },
  {
    id: 'eclipse-sovereign',
    name: 'Eclipse Sovereign',
    length: 5,
    distinctTypes: 3,
    pattern: ['void', 'void', 'soul', 'soul', 'fire'],
    requiredStones: ['void', 'soul', 'fire'],
    baseCooldown: 17,
    color: '#E11D48',
    colorName: 'Eclipse Ruby',
    summary: 'Eclipse Singularity + Legion',
  },
];

export const MAGIC_BOOK_MAP: Record<string, MagicBookDef> = Object.fromEntries(
  MAGIC_BOOKS.map((b) => [b.id, b]),
);

export function getBookById(id: string): MagicBookDef | undefined {
  return MAGIC_BOOK_MAP[id];
}

/** Higher-level Magic Books have longer cooldown (+22% per level above Lv1). */
export function getBookCooldown(book: MagicBookDef, level: number): number {
  const lv = Math.max(1, Math.min(MAX_BOOK_LEVEL, level));
  return Number((book.baseCooldown * (1 + (lv - 1) * 0.22)).toFixed(1));
}

/** Higher-level Magic Books scale value & effect by +45% per level (Lv1=100% -> Lv5=280%). */
export function getBookLevelMultiplier(level: number): number {
  const lv = Math.max(1, Math.min(MAX_BOOK_LEVEL, level));
  return Number((1 + (lv - 1) * 0.45).toFixed(2));
}

export function createEquippedBook(bookId: string): EquippedMagicBook {
  const def = MAGIC_BOOK_MAP[bookId];
  const cd = def ? getBookCooldown(def, 1) : 10;
  return {
    bookId,
    level: 1,
    storedCharges: 0,
    castsAtCurrentLevel: 0,
    totalCasts: 0,
    cooldown: 0,
    maxCooldown: cd,
    autoCollect: false,
    burstRemaining: 0,
    burstTimer: 0,
  };
}

/**
 * Unlock Gate:
 * 1. Cannot already be equipped in one of the 3 active slots.
 * 2. 4-stone and 5-stone books require collecting at least 1 2-stone or 3-stone book first!
 * 3. All required elemental stone types must be unlocked.
 */
export function isBookUnlockable(book: MagicBookDef, state: GameState): boolean {
  if (state.equippedBooks.some((eb) => eb?.bookId === book.id)) return false;

  if (book.length >= 4) {
    const ownedIds = new Set<string>([
      ...state.unlockedBooks,
      ...state.equippedBooks.filter((b): b is EquippedMagicBook => b !== null).map((b) => b.bookId),
    ]);
    const collectedBasicBooks = [...ownedIds].filter((id) => {
      const b = MAGIC_BOOK_MAP[id];
      return b !== undefined && (b.length === 2 || b.length === 3);
    }).length;
    if (collectedBasicBooks < 1) return false;
  }

  if (book.variablePattern === 'A-A-B-B-C') {
    const unlockedElementalCount = ELEMENTAL_STONES.filter(
      (st) => state.stoneUnlocks[st].unlocked,
    ).length;
    return unlockedElementalCount >= 3;
  }
  return book.requiredStones.every((req) => state.stoneUnlocks[req].unlocked);
}

/**
 * Equips a Magic Book into the 3-slot book bar:
 * - If an empty slot exists (0..2), equips immediately at Lv1.
 * - If all 3 slots are full and replaceSlotIndex is omitted, sets pendingBookReplaceId
 *   and returns 'needs-replace' so the UI triggers the 2-step confirmation flow.
 * - If replaceSlotIndex is provided (after 2nd confirm), replaces that slot at Lv1 (progress lost!).
 */
export function equipMagicBook(
  state: GameState,
  bookId: string,
  replaceSlotIndex?: number,
): 'equipped' | 'needs-replace' {
  if (!MAGIC_BOOK_MAP[bookId]) return 'equipped';

  const emptyIdx = state.equippedBooks.findIndex((b) => b === null);
  if (emptyIdx !== -1 && replaceSlotIndex === undefined) {
    state.equippedBooks[emptyIdx] = createEquippedBook(bookId);
    if (!state.unlockedBooks.includes(bookId)) state.unlockedBooks.push(bookId);
    state.pendingBookReplaceId = null;
    return 'equipped';
  }

  if (
    replaceSlotIndex !== undefined &&
    replaceSlotIndex >= 0 &&
    replaceSlotIndex < MAX_EQUIPPED_BOOKS
  ) {
    state.equippedBooks[replaceSlotIndex] = createEquippedBook(bookId);
    if (!state.unlockedBooks.includes(bookId)) state.unlockedBooks.push(bookId);
    state.pendingBookReplaceId = null;
    return 'equipped';
  }

  state.pendingBookReplaceId = bookId;
  return 'needs-replace';
}

interface RingStoneRef {
  side: TowerSide;
  slotIdx: number;
  stone: StoneInstance;
}

/**
 * Finds the exact set of unlocked (!locked), elemental outer-ring stones across ALL unlocked towers
 * with `stone.tier >= requiredLevel` (picking lowest valid tier first!) that satisfy `book`.
 * Returns null if insufficient stones are present on the rings.
 */
export function findCollectibleStonesForBook(
  state: GameState,
  book: MagicBookDef,
  requiredLevel: number,
): RingStoneRef[] | null {
  const candidates: RingStoneRef[] = [];
  for (const side of TOWER_SIDES) {
    const t = state.towers[side];
    if (!t.unlocked || t.hp <= 0) continue;
    for (let slotIdx = 0; slotIdx < 6; slotIdx += 1) {
      const s = t.hex.slots[slotIdx];
      if (!s || s.locked || s.type === 'general') continue;
      if (s.tier < requiredLevel) continue;
      candidates.push({ side, slotIdx, stone: s });
    }
  }

  // Always consume lowest valid tier first so we don't eat T6 when T2 suffices!
  candidates.sort((a, b) => a.stone.tier - b.stone.tier);

  if (book.variablePattern === 'A-A-B-B-C') {
    const byType = new Map<ElementalStoneType, RingStoneRef[]>();
    for (const c of candidates) {
      const t = c.stone.type as ElementalStoneType;
      const list = byType.get(t) ?? [];
      list.push(c);
      byType.set(t, list);
    }
    const pairs = [...byType.entries()]
      .filter(([, list]) => list.length >= 2)
      .sort((a, b) => a[1][0].stone.tier + a[1][1].stone.tier - (b[1][0].stone.tier + b[1][1].stone.tier));
    if (pairs.length < 2) return null;
    const typeA = pairs[0][0];
    const typeB = pairs[1][0];
    const singles = [...byType.entries()]
      .filter(([t, list]) => t !== typeA && t !== typeB && list.length >= 1)
      .sort((a, b) => a[1][0].stone.tier - b[1][0].stone.tier);
    if (singles.length < 1) return null;
    return [pairs[0][1][0], pairs[0][1][1], pairs[1][1][0], pairs[1][1][1], singles[0][1][0]];
  }

  if (!book.pattern) return null;
  const used = new Set<string>();
  const picked: RingStoneRef[] = [];

  for (const reqType of book.pattern) {
    const match = candidates.find(
      (c) => c.stone.type === reqType && !used.has(`${c.side}:${c.slotIdx}`),
    );
    if (!match) return null;
    used.add(`${match.side}:${match.slotIdx}`);
    picked.push(match);
  }
  return picked;
}

export function canCollectMagicBook(state: GameState, bookSlotIdx: number): boolean {
  const eq = state.equippedBooks[bookSlotIdx];
  if (!eq || eq.storedCharges >= MAX_BOOK_CHARGES) return false;
  const def = MAGIC_BOOK_MAP[eq.bookId];
  if (!def) return false;
  return findCollectibleStonesForBook(state, def, eq.level) !== null;
}

/**
 * Collects (consumes) the required Tier >= BookLevel unlocked stones from the tower outer rings
 * and adds +1 stored charge (max 3) to that Magic Book!
 */
export function collectMagicBookStones(state: GameState, bookSlotIdx: number): boolean {
  const eq = state.equippedBooks[bookSlotIdx];
  if (!eq || eq.storedCharges >= MAX_BOOK_CHARGES) return false;
  const def = MAGIC_BOOK_MAP[eq.bookId];
  if (!def) return false;

  const matched = findCollectibleStonesForBook(state, def, eq.level);
  if (!matched) return false;

  for (const ref of matched) {
    state.towers[ref.side].hex.slots[ref.slotIdx] = null;
  }

  eq.storedCharges += 1;
  state.events.sfx.push('stone-collect');
  syncAllMergeHighlights(state);
  promoteQueueToTowers(state);
  return true;
}

export function toggleMagicBookAutoCollect(state: GameState, bookSlotIdx: number): boolean {
  if (!state.isEndless) return false;
  const eq = state.equippedBooks[bookSlotIdx];
  if (!eq) return false;
  eq.autoCollect = !eq.autoCollect;
  return eq.autoCollect;
}

export function canUpgradeMagicBook(state: GameState, bookSlotIdx: number): boolean {
  const eq = state.equippedBooks[bookSlotIdx];
  if (!eq) return false;
  return eq.castsAtCurrentLevel >= BOOK_CASTS_TO_UPGRADE && eq.level < MAX_BOOK_LEVEL;
}

/**
 * Releases 1 stored charge of an equipped Magic Book as a powerful Ultra Spell
 * (subject to that book's independent cooldown unless `ignoreCooldown` is true).
 */
export function castEquippedMagicBook(
  state: GameState,
  bookSlotIdx: number,
  onUltraCast: (state: GameState, bookId: string, level: number) => void,
  ignoreCooldown = false,
): boolean {
  const eq = state.equippedBooks[bookSlotIdx];
  if (!eq) return false;
  const def = MAGIC_BOOK_MAP[eq.bookId];
  if (!def) return false;

  if (!ignoreCooldown) {
    if (eq.storedCharges <= 0 || eq.cooldown > 0) return false;
    eq.storedCharges -= 1;
  }

  onUltraCast(state, eq.bookId, eq.level);
  eq.totalCasts += 1;
  state.stats.booksCast += 1;
  state.events.bookTriggered = { bookId: eq.bookId, tower: 'center' };
  state.events.sfx.push('book');
  markChallengeProgress(state, 'trigger-books', 1);

  if (!ignoreCooldown) {
    eq.castsAtCurrentLevel = Math.min(BOOK_CASTS_TO_UPGRADE, eq.castsAtCurrentLevel + 1);
    eq.maxCooldown = getBookCooldown(def, eq.level);
    eq.cooldown = eq.maxCooldown;
  }
  return true;
}

/**
 * Upgrades a Magic Book after 3 successful casts (up to Max Lv5):
 * - Immediately auto-releases ALL stored charges in sequence with ZERO cooldown!
 * - Advances level -> Lv+1 (requiring Tier >= Lv+1 stones, longer cooldown, +45% stronger effect).
 */
export function upgradeEquippedMagicBook(
  state: GameState,
  bookSlotIdx: number,
  onUltraCast: (state: GameState, bookId: string, level: number) => void,
): boolean {
  if (!canUpgradeMagicBook(state, bookSlotIdx)) return false;
  const eq = state.equippedBooks[bookSlotIdx]!;
  const def = MAGIC_BOOK_MAP[eq.bookId];
  if (!def) return false;

  const toBurst = Math.max(1, eq.storedCharges);
  eq.storedCharges = 0;
  eq.level = Math.min(MAX_BOOK_LEVEL, eq.level + 1);
  eq.castsAtCurrentLevel = 0;
  eq.maxCooldown = getBookCooldown(def, eq.level);
  eq.cooldown = 0;

  // Fire the 1st charge immediately at the upgraded level (and queue remaining charges at 0.22s intervals, 0 CD!)
  castEquippedMagicBook(state, bookSlotIdx, onUltraCast, true);
  if (toBurst > 1) {
    eq.burstRemaining += toBurst - 1;
    eq.burstTimer = 0.22;
  }

  showToast(
    state,
    `${def.name} → Lv${eq.level}! (Needs T${eq.level}+ stones)`,
    'success',
    3.0,
  );
  state.events.sfx.push('capstone');
  return true;
}

/**
 * Steps cooldowns, rapid 0-cooldown Upgrade sequence bursts, and Endless per-book Auto-Collect.
 */
export function stepEquippedMagicBooks(
  state: GameState,
  dt: number,
  onUltraCast: (state: GameState, bookId: string, level: number) => void,
): void {
  for (let i = 0; i < MAX_EQUIPPED_BOOKS; i += 1) {
    const eq = state.equippedBooks[i];
    if (!eq) continue;

    if (eq.cooldown > 0) {
      eq.cooldown = Math.max(0, eq.cooldown - dt);
    }

    if (eq.burstRemaining > 0) {
      eq.burstTimer -= dt;
      if (eq.burstTimer <= 0) {
        eq.burstRemaining -= 1;
        eq.burstTimer = 0.22;
        castEquippedMagicBook(state, i, onUltraCast, true);
      }
    }

    if (state.isEndless && eq.autoCollect && eq.storedCharges < MAX_BOOK_CHARGES) {
      collectMagicBookStones(state, i);
    }
  }
}

export function refreshAllBookMatches(state: GameState): void {
  syncAllMergeHighlights(state);
}
