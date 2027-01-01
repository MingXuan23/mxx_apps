import { describe, expect, it } from 'vitest';
import { stepTowerBasicAttacks } from './combat';
import { spawnEnemy } from './enemies';
import {
  circularSlotDistance,
  compactAndMergeTower,
  evaluateMergeableSlots,
  getActivePointerSlots,
  hasValidMergeOnTower,
  makeStone,
  swapHexSlots,
  toggleStoneLock,
} from './hexArray';
import { createInitialGameState } from './simulation';
import { swapQueueWithTowerSlot } from './stoneQueue';
import { stepTowerHexArrays } from './stones';

describe('Hex Magic Array v2.0 — 1.5s Pointer Auto-Absorb, Locks, Merge Highlights & Stackable Stun', () => {
  it('auto-rotates active pointer every 1.5s WITHOUT consuming elemental stones, while consuming 1-time General stones', () => {
    const state = createInitialGameState();
    state.stoneUnlocks.fire.unlocked = true;
    const fire = makeStone(state, 'fire', 1);
    const gen = makeStone(state, 'general', 1);
    // Slot 5 (10 o'clock) = Fire, Slot 0 (12 o'clock) = General
    state.towers.center.hex.slots = [gen, null, null, null, null, fire];
    state.towers.center.hex.activeSlot = 5;
    state.towers.center.hex.rotationTimer = 1.5;

    // 1st 1.5s tick absorbs Slot 5 (Fire) -> Fire stays in Slot 5, activeSlot moves to 0!
    stepTowerHexArrays(state, 1.55);
    expect(state.towers.center.hex.slots[5]?.id).toBe(fire.id);
    expect(state.towers.center.hex.activeSlot).toBe(0);
    expect(state.towers.center.queuedSpellAttacks.some((q) => q.stoneType === 'fire')).toBe(true);
    expect(state.towers.center.hex.absorbAnims.length).toBe(1);

    // 2nd 1.5s tick absorbs Slot 0 (General) -> grants buff AND consumes the 1-time General stone!
    stepTowerHexArrays(state, 1.55);
    expect(state.towers.center.hex.slots[0]).toBeNull();
    expect(state.towers.center.tempBuff).not.toBeNull();
    expect(state.towers.center.hex.activeSlot).toBe(1);
  });

  it('supports per-tower 1, 2 (180°), and 3 (120°) simultaneous active pointers', () => {
    expect(getActivePointerSlots(0, 1)).toEqual([0]);
    expect(getActivePointerSlots(0, 2)).toEqual([0, 3]);
    expect(getActivePointerSlots(0, 3)).toEqual([0, 2, 4]);

    const state = createInitialGameState();
    state.stoneUnlocks.fire.unlocked = true;
    state.stoneUnlocks.ice.unlocked = true;
    state.stoneUnlocks.void.unlocked = true;
    state.towers.center.hex.pointerCount = 3;
    state.towers.center.hex.activeSlot = 0;
    state.towers.center.hex.slots = [
      makeStone(state, 'fire', 1),
      null,
      makeStone(state, 'ice', 1),
      null,
      makeStone(state, 'void', 1),
      null,
    ];

    stepTowerHexArrays(state, 1.55);
    // Absorbed all 3 simultaneously without consuming any of them!
    expect(state.towers.center.queuedSpellAttacks.map((q) => q.stoneType)).toEqual([
      'fire',
      'ice',
      'void',
    ]);
    expect(state.towers.center.hex.slots[0]?.type).toBe('fire');
    expect(state.towers.center.hex.slots[2]?.type).toBe('ice');
    expect(state.towers.center.hex.slots[4]?.type).toBe('void');
  });

  it('highlights mergeable outer-ring pairs and caps additive merge at T7 preserving lock (🔒)', () => {
    const state = createInitialGameState();
    state.stoneUnlocks.fire.unlocked = true;
    state.stoneUnlocks.fire.unlockedTier = 1;
    state.towers.center.hex.slots = [
      null,
      null,
      null,
      null,
      makeStone(state, 'fire', 1),
      makeStone(state, 'fire', 1, true),
    ];

    // T1–T3 merges are free by default (no upgrade needed)
    state.stoneUnlocks.fire.unlockedTier = 1;
    expect(evaluateMergeableSlots(state, state.towers.center)).toEqual([4, 5]);
    expect(hasValidMergeOnTower(state, 'center')).toBe(true);

    // T3+T3 = T6 is blocked until the T6 unlock
    const s2 = createInitialGameState();
    s2.stoneUnlocks.fire.unlocked = true;
    s2.towers.center.hex.slots = [null, null, null, null, makeStone(s2, 'fire', 3), makeStone(s2, 'fire', 3)];
    expect(evaluateMergeableSlots(s2, s2.towers.center)).toEqual([]);

    // Unlock up to T7 -> highlights slots 4 and 5!
    state.stoneUnlocks.fire.unlockedTier = 7;
    expect(evaluateMergeableSlots(state, state.towers.center)).toEqual([4, 5]);
    expect(hasValidMergeOnTower(state, 'center')).toBe(true);

    const res = compactAndMergeTower(state, 'center');
    expect(res.mergedCount).toBe(1);
    expect(res.highestTier).toBe(2);
    expect(state.towers.center.hex.slots[5]?.tier).toBe(2);
    expect(state.towers.center.hex.slots[5]?.locked).toBe(true); // Preserves lock!

    // T5 + T4 caps strictly at T7 with NO remainder
    state.towers.center.hex.mergeCooldown = 0;
    state.towers.center.hex.slots = [
      null,
      null,
      null,
      null,
      makeStone(state, 'fire', 4),
      makeStone(state, 'fire', 5),
    ];
    const capRes = compactAndMergeTower(state, 'center');
    expect(capRes.highestTier).toBe(7);
    expect(state.towers.center.hex.slots[5]?.tier).toBe(7);
    expect(state.towers.center.hex.slots[4]).toBeNull();
  });

  it('toggles stone lock (🔒) via double-tap on elemental outer hex stones', () => {
    const state = createInitialGameState();
    state.towers.center.hex.slots = [null, null, null, null, null, makeStone(state, 'ice', 2)];
    expect(state.towers.center.hex.slots[5]?.locked).toBe(false);
    expect(toggleStoneLock(state, 'center', 5)).toBe(true);
    expect(state.towers.center.hex.slots[5]?.locked).toBe(true);
    expect(toggleStoneLock(state, 'center', 5)).toBe(true);
    expect(state.towers.center.hex.slots[5]?.locked).toBe(false);
  });

  it('applies ADDITIVE stackable stun (1.5s..4.5s same-ring, 4.5s cross-tower, 4.5s queue-swap) and pauses attacks + 1.5s rotation', () => {
    const state = createInitialGameState();
    state.towers.left.unlocked = true;
    state.towers.left.hp = state.towers.left.maxHp;
    state.towers.center.hex.slots = [
      makeStone(state, 'fire', 1),
      null,
      makeStone(state, 'ice', 1),
      null,
      null,
      null,
    ];
    state.towers.left.hex.slots = [makeStone(state, 'void', 1), null, null, null, null, null];
    expect(circularSlotDistance(0, 3)).toBe(3);

    // 1st action: distance 2 swap on center -> +3.0s stun
    const s1 = swapHexSlots(state, 'center', 0, 'center', 2);
    expect(s1.ok).toBe(true);
    expect(s1.penaltySec).toBe(3.0);
    expect(state.towers.center.stunRemaining).toBe(3.0);

    // 2nd action: cross-tower swap -> ADDS +4.5s on BOTH (center becomes 7.5s, left becomes 4.5s!)
    const s2 = swapHexSlots(state, 'center', 2, 'left', 0);
    expect(s2.ok).toBe(true);
    expect(s2.penaltySec).toBe(4.5);
    expect(state.towers.center.stunRemaining).toBe(7.5);
    expect(state.towers.left.stunRemaining).toBe(4.5);

    // 3rd action: queue <-> hex swap -> ADDS +4.5s on left (left becomes 9.0s!)
    state.queue.slots.push(makeStone(state, 'earth', 1));
    const s3 = swapQueueWithTowerSlot(state, 0, 'left', 1);
    expect(s3.ok).toBe(true);
    expect(state.towers.left.stunRemaining).toBe(9.0);
    expect(state.towers.left.hex.slots[1]?.type).toBe('earth');

    // While stunned, BOTH basic attacks AND the 1.5s pointer rotation pause completely!
    spawnEnemy(state, 'slime', false);
    const prevRotTimer = state.towers.center.hex.rotationTimer;
    const prevActiveSlot = state.towers.center.hex.activeSlot;
    stepTowerHexArrays(state, 2.0);
    stepTowerBasicAttacks(state, 2.0);
    expect(state.towers.center.hex.rotationTimer).toBe(prevRotTimer);
    expect(state.towers.center.hex.activeSlot).toBe(prevActiveSlot);
    expect(state.projectiles.length).toBe(0);
    expect(state.towers.center.stunRemaining).toBeCloseTo(5.5, 1);
  });
});
