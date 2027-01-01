import { describe, expect, it } from 'vitest';
import { makeStone } from './hexArray';
import { createInitialGameState } from './simulation';
import {
  collectPendingAutoStone,
  enqueueStone,
  getActiveAutoGenInterval,
  grantPermanentAutoStoneGen,
  refillTowerFromQueue,
  stepStoneQueue,
} from './stoneQueue';

describe('Stone Queue & Collectible Auto-Gen Economy', () => {
  it('auto-fills Tower 1 and routes excess to 6-slot queue before 3s overflow decay', () => {
    const state = createInitialGameState();
    state.towers.center.hex.slots = [null, null, null, null, null, null];
    for (let i = 0; i < 6; i += 1) {
      expect(enqueueStone(state, makeStone(state, 'fire', 1))).toBe('tower');
    }
    for (let q = 0; q < 6; q += 1) {
      expect(enqueueStone(state, makeStone(state, 'ice', 1))).toBe('queue');
    }
    expect(enqueueStone(state, makeStone(state, 'ice', 1))).toBe('overflow');
    expect(state.queue.overflow.length).toBe(1);

    stepStoneQueue(state, 3.1);
    expect(state.queue.overflow.length).toBe(0);
  });

  it('auto-feeds open towers when 2+ unlocked, queues when full, and auto-promotes when slot opens', () => {
    const state = createInitialGameState();
    state.towers.left.unlocked = true;
    state.towers.left.hp = state.towers.left.maxHp;
    state.towers.left.hex.slots = [null, null, null, null, null, null];
    state.towers.center.hex.slots = [
      makeStone(state, 'general', 1),
      makeStone(state, 'general', 1),
      makeStone(state, 'general', 1),
      makeStone(state, 'general', 1),
      makeStone(state, 'general', 1),
      makeStone(state, 'general', 1),
    ];

    // 'auto' feeds directly into the tower with open slots (left -> Slot 5)
    expect(enqueueStone(state, makeStone(state, 'void', 2))).toBe('tower');
    expect(state.towers.left.hex.slots[5]?.type).toBe('void');

    // Fill remaining 5 slots on left -> next stone enters safe 6-slot queue!
    for (let i = 0; i < 5; i += 1) enqueueStone(state, makeStone(state, 'general', 1));
    expect(enqueueStone(state, makeStone(state, 'fire', 1))).toBe('queue');
    expect(state.queue.slots.length).toBe(1);

    // Pinned to center (full) while left opens a slot -> stays in queue until refill or slot opens!
    state.queue.autoFeedTarget = 'center';
    state.towers.left.hex.slots[0] = null;
    stepStoneQueue(state, 5);
    expect(state.queue.slots.length).toBe(1);

    const pulled = refillTowerFromQueue(state, 'left');
    expect(pulled).toBe(1);
    expect(state.queue.slots.length).toBe(0);
    expect(state.towers.left.hex.slots[5]?.type).toBe('void');
    const slot0 = state.towers.left.hex.slots[0] as { type: string } | null;
    expect(slot0?.type).toBe('fire');
  });

  it('spawns PvZ sunlight ground drops, flies along Bezier arc on tap/auto-collect, and lands in slot', () => {
    const state = createInitialGameState();
    state.towers.center.hex.slots = [null, null, null, null, null, null];
    state.groundDrops.push({
      id: 'gd-test',
      stone: makeStone(state, 'fire', 1),
      x: 120,
      y: 160,
      vx: 0,
      vy: 0,
      groundY: 160,
      age: 0,
      maxAutoCollectAge: 0.85,
    });
    // Auto-collect after 0.85s spawns flying stone
    stepStoneQueue(state, 0.9);
    expect(state.groundDrops.length).toBe(0);
    expect(state.flyingStones.length).toBe(1);

    // Complete parabolic flight (0.48s) -> stone lands at 10 o'clock (Slot 5)
    stepStoneQueue(state, 0.55);
    expect(state.flyingStones.length).toBe(0);
    expect(state.towers.center.hex.slots[5]?.type).toBe('fire');
  });

  it('has NO default auto-stone gen; only runs with buff/book, max 1 orb, 9s decay & restarts after action', () => {
    const state = createInitialGameState();
    expect(getActiveAutoGenInterval(state)).toBeNull();
    stepStoneQueue(state, 30);
    expect(state.queue.autoGen.pendingOrb).toBeNull();

    grantPermanentAutoStoneGen(state, 5);
    expect(getActiveAutoGenInterval(state)).toBe(5);
    stepStoneQueue(state, 5.1);
    expect(state.queue.autoGen.pendingOrb).not.toBeNull();
    expect(state.queue.autoGen.pendingOrb?.remaining).toBeCloseTo(9, 1);

    // Timer does NOT advance while pending orb waits
    stepStoneQueue(state, 4.0);
    expect(state.queue.autoGen.timer).toBe(0);
    expect(state.queue.autoGen.pendingOrb?.remaining).toBeCloseTo(5, 1);

    // Collecting moves stone & restarts countdown timer
    expect(collectPendingAutoStone(state)).toBe(true);
    expect(state.queue.autoGen.pendingOrb).toBeNull();
    expect(state.queue.autoGen.timer).toBe(5);

    // Let next orb spawn and decay after 9s
    stepStoneQueue(state, 5.1);
    expect(state.queue.autoGen.pendingOrb).not.toBeNull();
    stepStoneQueue(state, 9.1);
    expect(state.queue.autoGen.pendingOrb).toBeNull();
    expect(state.queue.autoGen.timer).toBe(5);
  });
});
