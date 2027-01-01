import { describe, expect, it } from 'vitest';
import { TIME_ROTATION_HASTE_DURATION, TIME_STUN_SHAVE_SEC, WALL_KNOCKBACK_ZONE_Y } from './constants';
import { stepTowerBasicAttacks } from './combat';
import { getWaveKnockbackMultiplier, spawnEnemy, stepEnemiesAndBosses } from './enemies';
import { makeStone } from './hexArray';
import { createInitialGameState } from './simulation';
import { executeStoneSpell, getEffectiveStoneTier } from './stones';

describe('Stones, Over-Tier Red Cap, Time Free-Action & T7 Cross-Tower Echo', () => {
  it('flags stones above unlockedTier as over-tier and caps execution tier', () => {
    const state = createInitialGameState();
    state.stoneUnlocks.fire.unlocked = true;
    state.stoneUnlocks.fire.unlockedTier = 3;

    const eff = getEffectiveStoneTier(state, makeStone(state, 'fire', 5));
    expect(eff.effectiveTier).toBe(3);
    expect(eff.isOverTier).toBe(true);

    // General stones are non-mergeable battle drops — never flagged over-tier
    const gen = getEffectiveStoneTier(state, makeStone(state, 'general', 5));
    expect(gen.effectiveTier).toBe(5);
    expect(gen.isOverTier).toBe(false);
  });

  it('balances Time Stone for persistent ring casts (rotation haste + stun shave across unlocked towers)', () => {
    const state = createInitialGameState();
    state.stoneUnlocks.time.unlocked = true;
    state.stoneUnlocks.time.unlockedTier = 7;
    state.towers.left.unlocked = true;
    state.towers.left.hp = state.towers.left.maxHp;
    state.towers.center.stunRemaining = 4.5;
    state.towers.left.stunRemaining = 4.5;

    executeStoneSpell(state, state.towers.center, makeStone(state, 'time', 1));
    expect(state.towers.center.stunRemaining).toBeCloseTo(4.5 - TIME_STUN_SHAVE_SEC[1], 2);
    expect(state.towers.left.stunRemaining).toBeCloseTo(4.5 - TIME_STUN_SHAVE_SEC[1], 2);
    expect(state.towers.center.rotationHasteRemaining).toBeCloseTo(TIME_ROTATION_HASTE_DURATION[1], 2);
    expect(state.towers.center.hastedAttacksRemaining).toBe(3);

    executeStoneSpell(state, state.towers.center, makeStone(state, 'time', 7));
    expect(state.towers.center.rotationHasteRemaining).toBeCloseTo(TIME_ROTATION_HASTE_DURATION[7], 2);
  });

  it('triggers T7 Fire Storm cross-tower 50% secondary echo', () => {
    const state = createInitialGameState();
    state.stoneUnlocks.fire.unlocked = true;
    state.stoneUnlocks.fire.unlockedTier = 7;
    state.towers.left.unlocked = true;
    state.towers.left.hp = state.towers.left.maxHp;

    spawnEnemy(state, 'slime', false);
    executeStoneSpell(state, state.towers.center, makeStone(state, 'fire', 7));
    expect(state.towers.center.capstoneWindow?.type).toBe('fire');

    spawnEnemy(state, 'slime', false);
    executeStoneSpell(state, state.towers.left, makeStone(state, 'fire', 1));
    expect(state.crossTowerCapstonesTriggered).toBe(1);
  });

  it('applies impactful General stone buff lasting 9s at T1 up to 15s at T7', () => {
    const state = createInitialGameState();
    spawnEnemy(state, 'slime', false);
    executeStoneSpell(state, state.towers.center, makeStone(state, 'general', 1));
    expect(state.towers.center.tempBuff?.tier).toBe(1);
    expect(state.towers.center.tempBuff?.duration).toBe(9);
    expect(state.towers.center.tempBuff?.remaining).toBe(9);
    expect(state.towers.center.tempBuff?.fireRateMult).toBeGreaterThanOrEqual(1.35);
    expect(state.towers.center.tempBuff?.damageMult).toBeGreaterThanOrEqual(1.4);
    expect(state.towers.center.tempBuff?.critChance).toBeGreaterThanOrEqual(0.2);
    expect(state.towers.center.queuedSpellAttacks.length).toBe(1);
    expect(state.towers.center.queuedSpellAttacks[0].stoneType).toBe('general');

    executeStoneSpell(state, state.towers.center, makeStone(state, 'general', 7));
    expect(state.towers.center.tempBuff?.tier).toBe(7);
    expect(state.towers.center.tempBuff?.duration).toBe(15);
    expect(state.towers.center.tempBuff?.remaining).toBe(15);
    expect(state.towers.center.tempBuff?.stacks).toBe(2);

    // 3rd cast reaches max 3 stacks; lower T1 stone does NOT downgrade highest tier (stays T7)!
    const prevEffect = state.towers.center.tempBuff?.attackEffect;
    state.towers.center.tempBuff!.remaining = 2.0;
    executeStoneSpell(state, state.towers.center, makeStone(state, 'general', 1));
    expect(state.towers.center.tempBuff?.tier).toBe(7);
    expect(state.towers.center.tempBuff?.stacks).toBe(3);
    expect(state.towers.center.tempBuff?.remaining).toBe(15); // duration refreshed!
    expect(state.towers.center.tempBuff?.attackEffect).not.toBe(prevEffect); // cycled attack effect!

    // 4th cast caps stacks at 3
    executeStoneSpell(state, state.towers.center, makeStone(state, 'general', 1));
    expect(state.towers.center.tempBuff?.stacks).toBe(3);
  });

  it('queues Fire spell without wasting on empty field, and releases 1st directly on 6th overflow', () => {
    const state = createInitialGameState();
    state.stoneUnlocks.fire.unlocked = true;
    state.stoneUnlocks.earth.unlocked = true;
    // Empty battlefield: Fire stays queued (never wasted!)
    executeStoneSpell(state, state.towers.center, makeStone(state, 'fire', 1));
    expect(state.towers.center.queuedSpellAttacks.length).toBe(1);
    state.towers.center.attackTimer = 0;
    stepTowerBasicAttacks(state, 0.05);
    expect(state.towers.center.queuedSpellAttacks.length).toBe(1);

    // Queue Earth first? No, push 5 total then a 6th -> 1st (Fire) releases immediately!
    for (let i = 0; i < 4; i += 1) {
      executeStoneSpell(state, state.towers.center, makeStone(state, 'fire', 1));
    }
    expect(state.towers.center.queuedSpellAttacks.length).toBe(5);
    executeStoneSpell(state, state.towers.center, makeStone(state, 'earth', 1));
    expect(state.towers.center.queuedSpellAttacks.length).toBe(5);
    expect(state.towers.center.queuedSpellAttacks[4].stoneType).toBe('earth');
    expect(state.scars.some((s) => s.kind === 'scorch')).toBe(true); // 1st Fire released directly!
  });

  it('Earth heals immediately, charges Wall knockback on next attack, and pushes enemy at Wall zone', () => {
    const state = createInitialGameState();
    state.stoneUnlocks.earth.unlocked = true;
    state.wall.hp = 300;
    executeStoneSpell(state, state.towers.center, makeStone(state, 'earth', 1));
    expect(state.wall.hp).toBeGreaterThan(300); // Healed immediately!
    expect(state.wall.knockbackCharges).toBe(0);

    // Next attack charges the Wall knockback ward!
    state.towers.center.attackTimer = 0;
    stepTowerBasicAttacks(state, 0.05);
    expect(state.wall.knockbackCharges).toBe(1);

    // Enemy entering Wall zone triggers knockback & consumes charge!
    const e = spawnEnemy(state, 'slime', false);
    e.y = WALL_KNOCKBACK_ZONE_Y + 2;
    const prevY = e.y;
    stepEnemiesAndBosses(state, 0.05);
    expect(state.wall.knockbackCharges).toBe(0);
    expect(e.y).toBeLessThan(prevY);
  });

  it('consumes ALL stacked Wall wards in a single stronger blast and reduces knockback with wave/Elite resistance', () => {
    const state1 = createInitialGameState();
    state1.wall.knockbackCharges = 1;
    state1.wall.knockbackPower = 1;
    const e1 = spawnEnemy(state1, 'slime', false);
    e1.y = WALL_KNOCKBACK_ZONE_Y + 2;
    stepEnemiesAndBosses(state1, 0.05);
    const singlePushDist = WALL_KNOCKBACK_ZONE_Y + 2 - e1.y;
    expect(state1.wall.knockbackCharges).toBe(0);

    const state3 = createInitialGameState();
    state3.wall.knockbackCharges = 3;
    state3.wall.knockbackPower = 1;
    const e3 = spawnEnemy(state3, 'slime', false);
    e3.y = WALL_KNOCKBACK_ZONE_Y + 2;
    stepEnemiesAndBosses(state3, 0.05);
    const stackedPushDist = WALL_KNOCKBACK_ZONE_Y + 2 - e3.y;
    expect(state3.wall.knockbackCharges).toBe(0);
    expect(stackedPushDist).toBeGreaterThan(singlePushDist);

    // Wave knockback resistance increases with wave & Elites resist even more
    const w1 = getWaveKnockbackMultiplier(1, false, false);
    const w3 = getWaveKnockbackMultiplier(3, false, false);
    const e4 = getWaveKnockbackMultiplier(4, true, false);
    const e17 = getWaveKnockbackMultiplier(17, true, false);
    const e17Elite = getWaveKnockbackMultiplier(17, true, true);
    expect(w1).toBeCloseTo(1.0);
    expect(w3).toBeLessThan(w1);
    expect(e4).toBeLessThan(w3);
    expect(e17).toBeLessThan(e4);
    expect(e17Elite).toBeLessThan(e17);

    // 3s cooldown activates after blast; player can still stack while on cooldown without firing early
    expect(state3.wall.knockbackCooldown).toBeCloseTo(3.0, 1);
    state3.wall.knockbackCharges = 2;
    const eWait = spawnEnemy(state3, 'slime', false);
    eWait.y = WALL_KNOCKBACK_ZONE_Y + 2;
    stepEnemiesAndBosses(state3, 1.0);
    expect(state3.wall.knockbackCharges).toBe(2); // Did NOT fire during cooldown
    expect(state3.wall.knockbackCooldown).toBeCloseTo(2.0, 1);

    // Once 3s cooldown expires, stacked charges fire together!
    stepEnemiesAndBosses(state3, 2.1);
    expect(state3.wall.knockbackCharges).toBe(0);
    expect(state3.wall.knockbackCooldown).toBeCloseTo(3.0, 1);
  });

  it('Soul spawns allies immediately and marks highest HP target on next attack', () => {
    const state = createInitialGameState();
    state.stoneUnlocks.soul.unlocked = true;
    executeStoneSpell(state, state.towers.center, makeStone(state, 'soul', 1));
    expect(state.summons.length).toBeGreaterThanOrEqual(1);
    expect(state.towers.center.queuedSpellAttacks[0].stoneType).toBe('soul');

    const low = spawnEnemy(state, 'slime', false);
    low.hp = 100;
    const high = spawnEnemy(state, 'dragon', false);
    high.hp = 900;
    high.maxHp = 900;

    state.towers.center.attackTimer = 0;
    stepTowerBasicAttacks(state, 0.05);
    expect(high.soulMarkRemaining).toBeGreaterThan(0);
    expect(low.soulMarkRemaining).toBe(0);
  });
});

describe('v2.6 Free T1-T3 merge & Time stun buffer', () => {
  it('Time grants stun buffer (max 6s) that drains before real stun lands', async () => {
    const { applyTowerStun } = await import('./hexArray');
    const { MAX_STUN_BUFFER_SEC, TIME_STUN_BUFFER_SEC } = await import('./constants');
    const state = createInitialGameState();
    state.stoneUnlocks.time.unlocked = true;
    const tower = state.towers.center;
    tower.hex.slots = [null, null, null, null, null, null];
    for (let i = 0; i < 6; i += 1) executeStoneSpell(state, tower, makeStone(state, 'time', 1));
    expect(tower.stunBuffer).toBeCloseTo(Math.min(MAX_STUN_BUFFER_SEC, TIME_STUN_BUFFER_SEC[1] * 6), 2);

    tower.stunRemaining = 0;
    tower.stunBuffer = 3;
    expect(applyTowerStun(tower, 4.5)).toBeCloseTo(1.5, 2);
    expect(tower.stunBuffer).toBe(0);
    expect(tower.stunRemaining).toBeCloseTo(1.5, 2);
  });

  it('finds a swap that makes a merge possible', async () => {
    const { findMergeEnablingSwap, evaluateMergeableSlots } = await import('./hexArray');
    const state = createInitialGameState();
    state.stoneUnlocks.fire.unlocked = true;
    state.stoneUnlocks.ice.unlocked = true;
    const tower = state.towers.center;
    tower.hex.slots = [makeStone(state, 'fire', 1), makeStone(state, 'ice', 1), null, makeStone(state, 'fire', 1), makeStone(state, 'ice', 2), makeStone(state, 'ice', 3)];
    expect(evaluateMergeableSlots(state, tower)).toEqual([]);
    const swap = findMergeEnablingSwap(state, tower, () => 0);
    expect(swap).not.toBeNull();
    const [a, b] = swap!;
    const tmp = tower.hex.slots[a];
    tower.hex.slots[a] = tower.hex.slots[b];
    tower.hex.slots[b] = tmp;
    expect(evaluateMergeableSlots(state, tower).length).toBeGreaterThan(0);
  });
});
