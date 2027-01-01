import {
  CROSS_TOWER_SWAP_STUN_SEC,
  FREE_MERGE_TIER_CAP,
  HEX_INSERT_ORDER,
  HEX_ROTATE_INTERVAL_SEC,
  MAX_SINGLE_SWAP_STUN_SEC,
  MAX_STONE_TIER,
  MAX_VISIBLE_TOASTS,
  MERGE_COOLDOWN_SEC,
  STONE_META,
  SWAP_PENALTY_PER_SPACE_SEC,
  TOAST_DISSOLVE_SEC,
  TOWER_SIDES,
} from './constants';
import type {
  GameState,
  HexArrayState,
  StoneInstance,
  TowerSide,
  TowerState,
} from './types';

export function createEmptyHexArray(): HexArrayState {
  return {
    slots: [null, null, null, null, null, null],
    activeSlot: 5, // Starts at 10 o'clock (Slot 5) so the 1st 1.5s tick absorbs Slot 5!
    pointerCount: 1,
    rotationTimer: HEX_ROTATE_INTERVAL_SEC,
    rotationInterval: HEX_ROTATE_INTERVAL_SEC,
    lastAbsorbed: null,
    absorbAnims: [],
    mergeCooldown: 0,
    maxMergeCooldown: MERGE_COOLDOWN_SEC,
    mergePulse: 0,
    lastLandedSlot: null,
    mergeableSlots: [],
  };
}

/**
 * Computes the active outer slot indices absorbed on the current 1.5s rotation tick:
 * - 1 pointer: [activeSlot]
 * - 2 pointers: opposite 180° [activeSlot, (activeSlot + 3) % 6]
 * - 3 pointers: triangle 120° [activeSlot, (activeSlot + 2) % 6, (activeSlot + 4) % 6]
 */
export function getActivePointerSlots(activeSlot: number, pointerCount: 1 | 2 | 3): number[] {
  const s = ((activeSlot % 6) + 6) % 6;
  if (pointerCount === 3) return [s, (s + 2) % 6, (s + 4) % 6];
  if (pointerCount === 2) return [s, (s + 3) % 6];
  return [s];
}

/**
 * Evaluates which outer hex slots on a tower are adjacent mergeable pairs
 * (within unlockedTier caps, < T7, and mergeable).
 * Used to highlight merge-ready stones on the outer ring (no Magic Book highlights on ring!).
 */
export function evaluateMergeableSlots(state: GameState, tower: TowerState): number[] {
  if (!tower.unlocked || tower.hp <= 0) return [];
  const { slots } = tower.hex;
  const highlighted = new Set<number>();

  // Check both physical circular adjacency AND post-compaction adjacency along HEX_INSERT_ORDER
  const checkPair = (idxA: number, idxB: number) => {
    const a = slots[idxA];
    const b = slots[idxB];
    if (!a || !b || idxA === idxB) return;
    if (a.type !== b.type || !STONE_META[a.type].mergeable) return;
    if (a.tier >= MAX_STONE_TIER || b.tier >= MAX_STONE_TIER) return;
    const cap = getMergeTierCap(state, a.type);
    const candidate = Math.min(MAX_STONE_TIER, a.tier + b.tier);
    if (a.tier < cap && b.tier < cap && candidate <= cap) {
      highlighted.add(idxA);
      highlighted.add(idxB);
    }
  };

  // Physical ring adjacency (0..5)
  for (let i = 0; i < 6; i += 1) {
    checkPair(i, (i + 1) % 6);
  }

  // Non-null sequence along HEX_INSERT_ORDER (pairs that become adjacent on double-tap compact & merge!)
  const occupiedIndices = HEX_INSERT_ORDER.filter((idx) => slots[idx] !== null);
  for (let k = 0; k < occupiedIndices.length - 1; k += 1) {
    checkPair(occupiedIndices[k], occupiedIndices[k + 1]);
  }
  if (occupiedIndices.length === 6) {
    checkPair(occupiedIndices[5], occupiedIndices[0]);
  }

  return [...highlighted].sort((a, b) => a - b);
}

/** Merge tier cap: T1–T3 are always free; T4+ needs unlocks (battle drops / rewards). */
export function getMergeTierCap(state: GameState, type: StoneInstance['type']): number {
  return Math.max(FREE_MERGE_TIER_CAP, state.stoneUnlocks[type]?.unlockedTier ?? 1);
}

/**
 * Applies stun to a tower. Stun buffer (from Time Stone) is drained first;
 * only the remainder becomes real stun. Returns the real stun added.
 */
export function applyTowerStun(tower: TowerState, sec: number): number {
  if (sec <= 0) return 0;
  const absorbed = Math.min(tower.stunBuffer ?? 0, sec);
  tower.stunBuffer = Math.max(0, (tower.stunBuffer ?? 0) - absorbed);
  const real = sec - absorbed;
  tower.stunRemaining += real;
  return real;
}

/**
 * Finds a random swap of two outer slots that creates a merge on a tower with no merge ready.
 * Returns null when a merge already exists or no swap helps.
 */
export function findMergeEnablingSwap(
  state: GameState,
  tower: TowerState,
  rng: () => number = Math.random,
): [number, number] | null {
  if (evaluateMergeableSlots(state, tower).length > 0) return null;
  const slots = tower.hex.slots;
  const options: [number, number][] = [];
  for (let i = 0; i < 6; i += 1) {
    for (let j = i + 1; j < 6; j += 1) {
      if (!slots[i] && !slots[j]) continue;
      if (slots[i] && slots[j] && slots[i]!.type === slots[j]!.type && slots[i]!.tier === slots[j]!.tier) continue;
      const tmp = slots[i];
      slots[i] = slots[j];
      slots[j] = tmp;
      const ok = evaluateMergeableSlots(state, tower).length > 0;
      slots[j] = slots[i];
      slots[i] = tmp;
      if (ok) options.push([i, j]);
    }
  }
  if (options.length === 0) return null;
  return options[Math.floor(rng() * options.length)] ?? options[0];
}

export function syncTowerMergeHighlights(state: GameState, tower: TowerState): void {
  tower.hex.mergeableSlots = evaluateMergeableSlots(state, tower);
}

export function syncAllMergeHighlights(state: GameState): void {
  for (const side of TOWER_SIDES) {
    syncTowerMergeHighlights(state, state.towers[side]);
  }
}

export function createStoneId(state: GameState): string {
  state.nextId += 1;
  return `st-${state.nextId}`;
}

export function makeStone(
  state: GameState,
  type: StoneInstance['type'],
  tier = 1,
  locked = false,
): StoneInstance {
  return {
    id: createStoneId(state),
    type,
    tier: Math.max(1, Math.min(MAX_STONE_TIER, Math.floor(tier))),
    locked,
  };
}

/** Double-tap an outer hex stone to toggle its Lock (🔒) so Magic Books never consume it! */
export function toggleStoneLock(state: GameState, side: TowerSide, slotIdx: number): boolean {
  const tower = state.towers[side];
  if (!tower.unlocked || tower.hp <= 0) return false;
  const stone = tower.hex.slots[slotIdx];
  if (!stone) return false;
  if (stone.type === 'general') {
    showToast(state, 'General stone is a 1-time buff (not used in books)', 'info', 2.2);
    return false;
  }
  stone.locked = !stone.locked;
  state.events.sfx.push('hex-compact');
  syncTowerMergeHighlights(state, tower);
  return true;
}

/** Shortest circular distance between two slots on the 6-slot outer ring (0..3). */
export function circularSlotDistance(slotA: number, slotB: number): number {
  const diff = Math.abs(slotA - slotB) % 6;
  return Math.min(diff, 6 - diff);
}

/**
 * Computes stun penalty preview in seconds for a proposed swap:
 * - Same-ring swap: 1.5s * circularDistance (max 4.5s for a single swap).
 * - Cross-tower swap: 4.5s on BOTH towers.
 * Multiple swaps stack additively!
 */
export function computeSwapPenalty(
  _state: GameState,
  fromTower: TowerSide,
  fromSlot: number,
  toTower: TowerSide,
  toSlot: number,
): { sameTower: boolean; penaltySec: number; crossTower: boolean } {
  if (fromTower === toTower) {
    if (fromSlot === toSlot) return { sameTower: true, penaltySec: 0, crossTower: false };
    const dist = circularSlotDistance(fromSlot, toSlot);
    const penalty = Math.min(MAX_SINGLE_SWAP_STUN_SEC, dist * SWAP_PENALTY_PER_SPACE_SEC);
    return { sameTower: true, penaltySec: penalty, crossTower: false };
  }
  return {
    sameTower: false,
    penaltySec: CROSS_TOWER_SWAP_STUN_SEC,
    crossTower: true,
  };
}

export function showToast(
  state: GameState,
  message: string,
  tone: 'warning' | 'info' | 'success' | 'danger' = 'warning',
  duration = TOAST_DISSOLVE_SEC,
): void {
  const last = state.toasts[state.toasts.length - 1];
  if (last && last.message === message && last.duration - last.remaining < 0.4) {
    return;
  }
  state.nextId += 1;
  state.toasts.push({
    id: `toast-${state.nextId}`,
    message,
    remaining: duration,
    duration,
    tone,
  });
  if (state.toasts.length > MAX_VISIBLE_TOASTS) {
    state.toasts.shift();
  }
}

/**
 * Compact outer ring along HEX_INSERT_ORDER = [5, 4, 3, 2, 1, 0],
 * keeping Slot 5 (10 o'clock) anchored as the first position!
 */
export function compactOuterRing(slots: (StoneInstance | null)[]): (StoneInstance | null)[] {
  const result: (StoneInstance | null)[] = [null, null, null, null, null, null];
  const anchorSlot = HEX_INSERT_ORDER[0]; // 5 (10 o'clock)
  if (slots[anchorSlot] !== null) {
    result[anchorSlot] = slots[anchorSlot];
    let writeIdx = 1;
    for (let k = 1; k < HEX_INSERT_ORDER.length; k += 1) {
      const sIdx = HEX_INSERT_ORDER[k];
      if (slots[sIdx] !== null) {
        result[HEX_INSERT_ORDER[writeIdx]] = slots[sIdx];
        writeIdx += 1;
      }
    }
  } else {
    let writeIdx = 0;
    for (let k = 1; k < HEX_INSERT_ORDER.length; k += 1) {
      const sIdx = HEX_INSERT_ORDER[k];
      if (slots[sIdx] !== null) {
        result[HEX_INSERT_ORDER[writeIdx]] = slots[sIdx];
        writeIdx += 1;
      }
    }
  }
  return result;
}

export function hasValidMergeOnTower(state: GameState, side: TowerSide): boolean {
  const tower = state.towers[side];
  if (!tower.unlocked || tower.hp <= 0) return false;
  return evaluateMergeableSlots(state, tower).length >= 2;
}

/**
 * Double-Tap Center Hex: Compact (Slot 5 / 10 o'clock anchored) & Additively Merge identical adjacent mergeable stones.
 * Capped at T7 with NO remainder; preserves lock (🔒) if either merged stone was locked!
 */
export function compactAndMergeTower(
  state: GameState,
  side: TowerSide,
): {
  mergedCount: number;
  highestTier: number;
  blockedByCooldown: boolean;
  blockedByTierCap: boolean;
} {
  const tower = state.towers[side];
  if (!tower.unlocked || tower.hp <= 0) {
    return { mergedCount: 0, highestTier: 0, blockedByCooldown: false, blockedByTierCap: false };
  }

  const { hex } = tower;
  if (hex.mergeCooldown > 0) {
    return { mergedCount: 0, highestTier: 0, blockedByCooldown: true, blockedByTierCap: false };
  }

  let slots = compactOuterRing(hex.slots);
  let mergedCount = 0;
  let highestTier = 0;
  let blockedByTierCap = false;
  let blockedInfo: { type: StoneInstance['type']; neededTier: number } | null = null;
  let didMerge = true;

  while (didMerge) {
    didMerge = false;
    for (let k = 0; k < HEX_INSERT_ORDER.length; k += 1) {
      const i = HEX_INSERT_ORDER[k];
      const nextIdx = HEX_INSERT_ORDER[(k + 1) % HEX_INSERT_ORDER.length];
      if (i === nextIdx) continue;
      const a = slots[i];
      const b = slots[nextIdx];
      if (
        a &&
        b &&
        a.type === b.type &&
        STONE_META[a.type].mergeable &&
        a.tier < MAX_STONE_TIER &&
        b.tier < MAX_STONE_TIER
      ) {
        const unlockedCap = getMergeTierCap(state, a.type);
        const candidateTier = Math.min(MAX_STONE_TIER, a.tier + b.tier);
        if (a.tier >= unlockedCap || b.tier >= unlockedCap || candidateTier > unlockedCap) {
          blockedByTierCap = true;
          if (!blockedInfo) {
            blockedInfo = {
              type: a.type,
              neededTier: Math.min(MAX_STONE_TIER, Math.max(candidateTier, unlockedCap + 1)),
            };
          }
          continue;
        }
        slots[i] = {
          ...a,
          tier: candidateTier,
          locked: Boolean(a.locked || b.locked),
        };
        slots[nextIdx] = null;
        mergedCount += 1;
        highestTier = Math.max(highestTier, candidateTier);
        didMerge = true;
        break;
      }
    }
    if (didMerge) {
      slots = compactOuterRing(slots);
    }
  }

  hex.slots = slots;
  syncTowerMergeHighlights(state, tower);

  const cooldownMult = Math.max(0.4, 1 - state.permBuffs.mergeCooldownReduction);
  const cd = MERGE_COOLDOWN_SEC * cooldownMult;
  hex.mergeCooldown = cd;
  hex.maxMergeCooldown = Math.max(0.1, cd);

  if (mergedCount > 0) {
    hex.mergePulse = 1;
    state.stats.merges += mergedCount;
    state.stats.maxTierMerged = Math.max(state.stats.maxTierMerged, highestTier);
    state.events.stoneMerged = { tower: side, tier: highestTier };
    state.events.sfx.push('merge');
    for (const c of state.challenges) {
      if (!c.completed && c.kind === 'merge-stones') {
        c.progress = Math.min(c.target, c.progress + mergedCount);
        if (c.progress >= c.target) {
          c.completed = true;
          showToast(state, `Challenge Complete: ${c.label}!`, 'success');
          state.events.sfx.push('challenge-done');
        }
      }
    }
  } else if (blockedByTierCap && blockedInfo) {
    showToast(
      state,
      `Unlock ${STONE_META[blockedInfo.type].name} T${blockedInfo.neededTier} to merge!`,
      'warning',
    );
    state.events.sfx.push('blocked');
  } else {
    state.events.sfx.push('stone-slide');
  }

  return { mergedCount, highestTier, blockedByCooldown: false, blockedByTierCap };
}

/**
 * Swap two outer hex slots on the same tower or across two towers.
 * Stun is ADDITIVELY STACKABLE (max 4.5s per single swap; cross-tower adds +4.5s to BOTH towers!).
 * While stunned, both basic attacks AND the 1.5s active hex rotation pause.
 */
export function swapHexSlots(
  state: GameState,
  fromTower: TowerSide,
  fromSlot: number,
  toTower: TowerSide,
  toSlot: number,
): { ok: boolean; reason?: string; penaltySec: number } {
  const src = state.towers[fromTower];
  const dst = state.towers[toTower];
  if (!src.unlocked || !dst.unlocked || src.hp <= 0 || dst.hp <= 0) {
    return { ok: false, reason: 'Tower unavailable', penaltySec: 0 };
  }
  if (fromSlot < 0 || fromSlot > 5 || toSlot < 0 || toSlot > 5) {
    return { ok: false, reason: 'Invalid slot', penaltySec: 0 };
  }
  if (fromTower === toTower && fromSlot === toSlot) {
    return { ok: true, penaltySec: 0 };
  }
  if (src.hex.slots[fromSlot] === null && dst.hex.slots[toSlot] === null) {
    return { ok: true, penaltySec: 0 };
  }

  const penalty = computeSwapPenalty(state, fromTower, fromSlot, toTower, toSlot);

  const tmp = src.hex.slots[fromSlot];
  src.hex.slots[fromSlot] = dst.hex.slots[toSlot];
  dst.hex.slots[toSlot] = tmp;
  syncTowerMergeHighlights(state, src);
  if (dst.side !== src.side) syncTowerMergeHighlights(state, dst);

  if (penalty.crossTower) {
    const realSrc = applyTowerStun(src, CROSS_TOWER_SWAP_STUN_SEC);
    const realDst = applyTowerStun(dst, CROSS_TOWER_SWAP_STUN_SEC);
    if (realSrc + realDst > 0) showToast(state, 'Cross-swap: both towers stunned', 'warning', 2.4);
  } else if (penalty.penaltySec > 0) {
    applyTowerStun(src, penalty.penaltySec);
  }

  state.events.sfx.push('swap');
  return { ok: true, penaltySec: penalty.penaltySec };
}

/** Places a stone into the first empty outer slot starting from 10 o'clock (Slot 5). */
export function insertStoneIntoTowerSlot(tower: TowerState, stone: StoneInstance): number {
  if (!tower.unlocked || tower.hp <= 0) return -1;
  for (const idx of HEX_INSERT_ORDER) {
    if (tower.hex.slots[idx] === null) {
      tower.hex.slots[idx] = stone;
      tower.hex.lastLandedSlot = { slot: idx, pulse: 1 };
      return idx;
    }
  }
  return -1;
}

export function insertStoneIntoTower(tower: TowerState, stone: StoneInstance): boolean {
  return insertStoneIntoTowerSlot(tower, stone) !== -1;
}

export function getUnlockedTowers(state: GameState): TowerState[] {
  return TOWER_SIDES.map((side) => state.towers[side]).filter((t) => t.unlocked && t.hp > 0);
}

export function getUnlockedTowerCount(state: GameState): number {
  return TOWER_SIDES.filter((s) => state.towers[s].unlocked).length;
}
