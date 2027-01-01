import {
  AUTO_STONE_PENDING_DECAY_SEC,
  BAND_DEFENSE_END,
  FLYING_STONE_DURATION_SEC,
  GROUND_DROP_AUTO_COLLECT_SEC,
  LOGICAL_WIDTH,
  OVERFLOW_DECAY_SEC,
  QUEUE_SWAP_STUN_SEC,
  STONE_QUEUE_MAX_SLOTS,
  TOWER_POSITIONS,
  TOWER_SIDES,
} from './constants';
import { markChallengeProgress } from './challenges';
import {
  insertStoneIntoTower,
  applyTowerStun,
  makeStone,
  showToast,
  syncAllMergeHighlights,
  syncTowerMergeHighlights,
} from './hexArray';
import { spawnParticles } from '../render/vfxRenderer';
import type { GameState, StoneInstance, StoneQueueState, TowerSide } from './types';

export function createStoneQueue(): StoneQueueState {
  return {
    slots: [],
    maxSlots: STONE_QUEUE_MAX_SLOTS,
    autoFeedTarget: 'auto',
    overflow: [],
    autoGen: {
      permanentInterval: null,
      tempRemaining: 0,
      tempInterval: 10,
      timer: 0,
      pendingOrb: null,
    },
  };
}

/**
 * Picks the best unlocked tower to auto-feed an incoming stone:
 * - If autoFeedTarget is pinned ('left'|'center'|'right'), only returns it if alive & has room.
 * - If 'auto', returns the unlocked alive tower with the MOST empty outer slots.
 */
export function pickAutoFeedTower(state: GameState): TowerSide | null {
  const target = state.queue.autoFeedTarget;
  const openCount = (s: TowerSide) =>
    state.towers[s].hex.slots.filter((slot) => slot === null).length;

  if (target !== 'auto') {
    const t = state.towers[target];
    if (t.unlocked && t.hp > 0 && openCount(target) > 0) return target;
    return null;
  }

  const candidates = (['center', 'left', 'right'] as TowerSide[])
    .filter((s) => state.towers[s].unlocked && state.towers[s].hp > 0 && openCount(s) > 0)
    .sort((a, b) => openCount(b) - openCount(a));

  return candidates[0] ?? null;
}

/** Cycles smart auto-feed destination: AUTO -> unlocked towers -> AUTO. */
export function cycleAutoFeedTarget(state: GameState): 'auto' | TowerSide {
  const unlocked = TOWER_SIDES.filter((s) => state.towers[s].unlocked && state.towers[s].hp > 0);
  const options: ('auto' | TowerSide)[] = ['auto', ...unlocked];
  const idx = options.indexOf(state.queue.autoFeedTarget);
  const next = options[(idx + 1) % options.length] ?? 'auto';
  state.queue.autoFeedTarget = next;
  promoteQueueToTowers(state);
  return next;
}

/** Auto-feeds waiting queue stones into open tower slots based on autoFeedTarget. */
export function promoteQueueToTowers(state: GameState): void {
  while (state.queue.slots.length > 0) {
    const dest = pickAutoFeedTower(state);
    if (!dest) break;
    const stone = state.queue.slots.shift();
    if (!stone) break;
    insertStoneIntoTower(state.towers[dest], stone);
    syncTowerMergeHighlights(state, state.towers[dest]);
  }
}

/**
 * Enqueues a newly dropped stone:
 * 1. Inserts into the best open unlocked tower slot (when autoFeedTarget has room).
 * 2. Stores safely in the shared 6-slot Stone Queue (even with 1 tower unlocked in v2.0 so you can drag-swap!).
 * 3. Excess beyond 6 queue slots enters the 3s Overflow Decay Tray.
 */
export function enqueueStone(state: GameState, stone: StoneInstance): 'tower' | 'queue' | 'overflow' {
  const dest = pickAutoFeedTower(state);
  if (dest) {
    insertStoneIntoTower(state.towers[dest], stone);
    syncTowerMergeHighlights(state, state.towers[dest]);
    return 'tower';
  }

  if (state.queue.slots.length < state.queue.maxSlots) {
    state.queue.slots.push(stone);
    return 'queue';
  }

  state.queue.overflow.push({
    stone,
    remaining: OVERFLOW_DECAY_SEC,
    duration: OVERFLOW_DECAY_SEC,
  });
  return 'overflow';
}

/**
 * Pulls the front stone from the Shared Stone Queue into the target tower's first open outer slot.
 */
export function refillTowerFromQueue(
  state: GameState,
  side: TowerSide,
  pullAll = false,
): number {
  const tower = state.towers[side];
  if (!tower.unlocked || tower.hp <= 0) return 0;
  if (state.queue.slots.length === 0) return 0;

  let pulled = 0;
  do {
    const next = state.queue.slots[0];
    if (!next) break;
    if (!insertStoneIntoTower(tower, next)) {
      if (pulled === 0) showToast(state, 'Tower ring is full — drag-swap or merge!', 'warning');
      break;
    }
    state.queue.slots.shift();
    pulled += 1;
  } while (pullAll && state.queue.slots.length > 0);

  if (pulled > 0) {
    syncTowerMergeHighlights(state, tower);
    state.events.sfx.push('stone-refill');
    promoteOverflowToQueue(state);
  }
  return pulled;
}

/**
 * v2.0 Drag & Swap between the Shared Stone Queue (index 0..5) and a Wizard Tower's 6-hex outer slot!
 * - Supports swapping an occupied Queue stone with an occupied/empty Tower hex slot,
 *   OR dragging an occupied Tower hex stone into an empty Queue slot!
 * - Adds +4.5s stackable stun to that Wizard Tower (pausing attacks & 1.5s rotation).
 */
export function swapQueueWithTowerSlot(
  state: GameState,
  queueIndex: number,
  side: TowerSide,
  slotIdx: number,
): { ok: boolean; penaltySec: number } {
  const tower = state.towers[side];
  if (!tower.unlocked || tower.hp <= 0) return { ok: false, penaltySec: 0 };
  if (slotIdx < 0 || slotIdx > 5 || queueIndex < 0 || queueIndex >= state.queue.maxSlots) {
    return { ok: false, penaltySec: 0 };
  }

  const qStone = state.queue.slots[queueIndex] ?? null;
  const hStone = tower.hex.slots[slotIdx] ?? null;
  if (!qStone && !hStone) return { ok: false, penaltySec: 0 };

  if (qStone && hStone) {
    // Direct swap! Preserve unlocked state when moving back to queue
    state.queue.slots[queueIndex] = { ...hStone, locked: false };
    tower.hex.slots[slotIdx] = qStone;
  } else if (qStone && !hStone) {
    // Queue -> empty Tower hex slot
    tower.hex.slots[slotIdx] = qStone;
    state.queue.slots.splice(queueIndex, 1);
  } else if (!qStone && hStone) {
    // Tower hex slot -> empty Queue slot
    if (state.queue.slots.length >= state.queue.maxSlots) {
      showToast(state, 'Queue is full!', 'warning');
      return { ok: false, penaltySec: 0 };
    }
    state.queue.slots.push({ ...hStone, locked: false });
    tower.hex.slots[slotIdx] = null;
  }

  const realStun = applyTowerStun(tower, QUEUE_SWAP_STUN_SEC);
  tower.hex.lastLandedSlot = { slot: slotIdx, pulse: 1 };
  syncAllMergeHighlights(state);
  promoteOverflowToQueue(state);
  state.events.sfx.push('swap');
  return { ok: true, penaltySec: realStun };
}

/** Auto-promotes overflow stones when room frees up in towers or queue. */
export function promoteOverflowToQueue(state: GameState): void {
  while (state.queue.overflow.length > 0) {
    const dest = pickAutoFeedTower(state);
    if (dest) {
      const first = state.queue.overflow.shift();
      if (first) {
        insertStoneIntoTower(state.towers[dest], first.stone);
        syncTowerMergeHighlights(state, state.towers[dest]);
      }
      continue;
    }
    if (state.queue.slots.length < state.queue.maxSlots) {
      const first = state.queue.overflow.shift();
      if (first) state.queue.slots.push(first.stone);
      continue;
    }
    break;
  }
}

export function grantTempAutoStoneGen(
  state: GameState,
  durationSec: number,
  intervalSec: number,
): void {
  const ag = state.queue.autoGen;
  const wasInactive = ag.tempRemaining <= 0 && ag.permanentInterval === null;
  ag.tempRemaining = Math.max(ag.tempRemaining, durationSec);
  ag.tempInterval = Math.min(ag.tempInterval || intervalSec, intervalSec);
  if (wasInactive && !ag.pendingOrb) {
    ag.timer = ag.tempInterval;
  }
}

export function grantPermanentAutoStoneGen(state: GameState, intervalSec: number): void {
  const ag = state.queue.autoGen;
  const wasInactive = ag.permanentInterval === null && ag.tempRemaining <= 0;
  ag.permanentInterval =
    ag.permanentInterval === null ? intervalSec : Math.min(ag.permanentInterval, intervalSec);
  if (wasInactive && !ag.pendingOrb) {
    ag.timer = ag.permanentInterval;
  }
}

export function getActiveAutoGenInterval(state: GameState): number | null {
  const ag = state.queue.autoGen;
  if (ag.tempRemaining > 0 && ag.permanentInterval !== null) {
    return Math.min(ag.tempInterval, ag.permanentInterval);
  }
  if (ag.tempRemaining > 0) return ag.tempInterval;
  if (ag.permanentInterval !== null) return ag.permanentInterval;
  return null;
}

export function spawnGroundStoneDrop(
  state: GameState,
  stone: StoneInstance,
  x: number,
  y: number,
): void {
  state.nextId += 1;
  state.groundDrops.push({
    id: `gd-${state.nextId}`,
    stone,
    x: Math.max(20, Math.min(LOGICAL_WIDTH - 20, x)),
    y: Math.max(76, Math.min(246, y)),
    vx: ((state.nextId % 5) - 2) * 14,
    vy: -68,
    groundY: Math.max(88, Math.min(250, y + 6)),
    age: 0,
    maxAutoCollectAge: GROUND_DROP_AUTO_COLLECT_SEC,
  });
  state.events.sfx.push('sunlight-pop');
}

function launchFlyingStone(
  state: GameState,
  stone: StoneInstance,
  fromX: number,
  fromY: number,
): void {
  const destTower = pickAutoFeedTower(state);
  const destKind = destTower ? 'tower' : 'queue';
  const toX = destTower
    ? TOWER_POSITIONS[destTower].x
    : Math.min(180, 42 + state.queue.slots.length * 22);
  const toY = destTower ? BAND_DEFENSE_END + 24 : BAND_DEFENSE_END + 4;
  state.nextId += 1;
  state.flyingStones.push({
    id: `fs-${state.nextId}`,
    stone,
    fromX,
    fromY,
    toX,
    toY,
    ctrlX: (fromX + toX) * 0.5 + (fromX > LOGICAL_WIDTH / 2 ? -28 : 28),
    ctrlY: Math.min(fromY, toY) - 42,
    progress: 0,
    duration: FLYING_STONE_DURATION_SEC,
    destKind,
    destTower: destTower ?? undefined,
  });
  state.events.sfx.push('sunlight-fly');
}

export function collectGroundDrop(state: GameState, dropId: string): boolean {
  const idx = state.groundDrops.findIndex((d) => d.id === dropId);
  if (idx === -1) return false;
  const drop = state.groundDrops.splice(idx, 1)[0];
  launchFlyingStone(state, drop.stone, drop.x, drop.y);
  spawnParticles(state, drop.x, drop.y, '#fef08a', 6, 36, true);
  return true;
}

export function tapBattlefieldAt(state: GameState, lx: number, ly: number): boolean {
  let closestId: string | null = null;
  let closestDist = 30;
  for (const d of state.groundDrops) {
    const dist = Math.hypot(d.x - lx, d.y - ly);
    if (dist <= closestDist) {
      closestDist = dist;
      closestId = d.id;
    }
  }
  if (!closestId) return false;
  return collectGroundDrop(state, closestId);
}

export function collectPendingAutoStone(state: GameState): boolean {
  const ag = state.queue.autoGen;
  if (!ag.pendingOrb) return false;
  const stone = ag.pendingOrb.stone;
  ag.pendingOrb = null;
  launchFlyingStone(state, stone, LOGICAL_WIDTH - 36, BAND_DEFENSE_END - 8);
  state.events.sfx.push('stone-collect');

  const interval = getActiveAutoGenInterval(state);
  ag.timer = interval ?? 0;

  markChallengeProgress(state, 'collect-stones', 1);
  return true;
}

/** 1-tap Overflow Smelter: converts decaying overflow stones into instant Shared Wall Shield! */
export function smeltOverflowStones(state: GameState): number {
  if (state.queue.overflow.length === 0) return 0;
  let shieldGain = 0;
  for (const ov of state.queue.overflow) {
    shieldGain += 35 * ov.stone.tier;
  }
  const count = state.queue.overflow.length;
  state.queue.overflow = [];
  state.wall.shield = Math.min(state.wall.maxHp * 1.5, state.wall.shield + shieldGain);
  state.wall.shieldRemaining = Math.max(state.wall.shieldRemaining, 25);
  state.events.sfx.push('stone-collect');
  showToast(state, `🛡 +${shieldGain}`, 'success', 2.0);
  return count;
}

export function stepStoneQueue(state: GameState, dt: number): void {
  promoteQueueToTowers(state);
  promoteOverflowToQueue(state);

  for (let i = state.flyingStones.length - 1; i >= 0; i -= 1) {
    const fs = state.flyingStones[i];
    fs.progress += dt / fs.duration;
    if (fs.progress >= 1) {
      state.flyingStones.splice(i, 1);
      enqueueStone(state, fs.stone);
      state.events.sfx.push('sunlight-land');
      spawnParticles(state, fs.toX, Math.min(BAND_DEFENSE_END - 4, fs.toY), '#fef08a', 6, 30, true);
    }
  }

  for (let i = state.groundDrops.length - 1; i >= 0; i -= 1) {
    const d = state.groundDrops[i];
    d.age += dt;
    if (d.y < d.groundY || d.vy < 0) {
      d.vy += 190 * dt;
      d.x = Math.max(18, Math.min(LOGICAL_WIDTH - 18, d.x + d.vx * dt));
      d.y += d.vy * dt;
      if (d.y >= d.groundY) {
        d.y = d.groundY;
        d.vy = Math.abs(d.vy) > 18 ? -d.vy * 0.35 : 0;
        d.vx *= 0.4;
      }
    }
    if (d.age >= d.maxAutoCollectAge) {
      collectGroundDrop(state, d.id);
    }
  }

  for (let i = state.queue.overflow.length - 1; i >= 0; i -= 1) {
    state.queue.overflow[i].remaining -= dt;
    if (state.queue.overflow[i].remaining <= 0) {
      state.queue.overflow.splice(i, 1);
      state.events.sfx.push('stone-decay');
    }
  }

  const ag = state.queue.autoGen;
  if (ag.tempRemaining > 0) {
    ag.tempRemaining = Math.max(0, ag.tempRemaining - dt);
  }

  if (ag.pendingOrb) {
    ag.pendingOrb.remaining -= dt;
    if (ag.pendingOrb.remaining <= 0) {
      ag.pendingOrb = null;
      state.events.sfx.push('stone-decay');
      const nextInterval = getActiveAutoGenInterval(state);
      ag.timer = nextInterval ?? 0;
    }
    return;
  }

  const activeInterval = getActiveAutoGenInterval(state);
  if (activeInterval === null) {
    ag.timer = 0;
    return;
  }

  if (ag.timer <= 0) {
    ag.timer = activeInterval;
  } else {
    ag.timer -= dt;
    if (ag.timer <= 0) {
      const tier = state.isEndless ? Math.min(7, 1 + Math.floor((state.wave - 3) / 3)) : 1;
      ag.pendingOrb = {
        stone: makeStone(state, 'general', tier),
        remaining: AUTO_STONE_PENDING_DECAY_SEC,
        duration: AUTO_STONE_PENDING_DECAY_SEC,
      };
      ag.timer = 0;
      state.events.sfx.push('orb-spawn');
    }
  }
}
