import { describe, expect, it } from 'vitest';
import {
  BAND_WALL_Y,
  ELITE_ELEMENTAL_DROP_CHANCE,
  getEndlessHalfDuration,
  NORMAL_GENERAL_DROP_CHANCE,
  STONE_CARRIER_SPAWN_CHANCE,
} from './constants';
import { applyChallengeModalReward } from './challenges';
import { getWeaknessMultiplier, applyDamageToTarget } from './combat';
import { getWaveScale, getWaveSpeedMultiplier, spawnEnemy, spawnWaveBoss, stepEnemiesAndBosses } from './enemies';
import { makeStone } from './hexArray';
import { createInitialGameState } from './simulation';
import { stepStoneQueue } from './stoneQueue';
import type { EnemyFamily } from './types';
import {
  applyRewardOption,
  buildRewardOptions,
  chooseTower2Side,
  confirmStartWave,
  pickNextEnemyFamily,
  prepareWaveBriefing,
  skipPrepCountdown,
  startWave,
  stepWaveProgression,
} from './waveManager';

describe('Wave Manager, Weaknesses & Stone-Carrier Drops', () => {
  it('enforces exact enemy family weaknesses (+35%)', () => {
    expect(getWeaknessMultiplier('slime', 'electric')).toBeCloseTo(1.35);
    expect(getWeaknessMultiplier('slime', 'fire')).toBeCloseTo(1.35);
    expect(getWeaknessMultiplier('skeleton', 'soul')).toBeCloseTo(1.35);
    expect(getWeaknessMultiplier('skeleton', 'earth')).toBeCloseTo(1.35);
    expect(getWeaknessMultiplier('goblin', 'time')).toBeCloseTo(1.35);
    expect(getWeaknessMultiplier('goblin', 'earth')).toBeCloseTo(1.35);
    expect(getWeaknessMultiplier('dragon', 'void')).toBeCloseTo(1.35);
    expect(getWeaknessMultiplier('dragon', 'single-target')).toBeCloseTo(1.35);
    expect(getWeaknessMultiplier('dragon', 'fire')).toBe(1);
  });

  it('guarantees colored elemental stone drop when defeating a Stone-Carrier enemy', () => {
    const state = createInitialGameState();
    state.towers.center.hex.slots = [null, null, null, null, null, null];
    const carrier = spawnEnemy(state, 'slime', false, 'void');
    expect(carrier.carriedStone).toBe('void');

    applyDamageToTarget(state, carrier, 9999, 'electric', false);
    expect(state.groundDrops.length).toBe(1);
    expect(state.groundDrops[0].stone.type).toBe('void');

    // Auto-collect (0.85s) + flight (0.48s) lands at 10 o'clock (Slot 5)
    stepStoneQueue(state, 0.9);
    stepStoneQueue(state, 0.55);
    expect(state.towers.center.hex.slots[5]?.type).toBe('void');
  });

  it('offers 3 selectable starter stones & shows challenges in Wave 1 Briefing', () => {
    const state = createInitialGameState();
    prepareWaveBriefing(state, 1);
    expect(state.phase).toBe('wave-briefing');
    expect(state.challenges.length).toBe(1);
    expect(state.starterChoices.length).toBe(3);

    const chosen = state.starterChoices[1];
    confirmStartWave(state, chosen);
    expect(state.phase).toBe('playing');
    expect(state.stoneUnlocks[chosen].unlocked).toBe(true);
    expect(state.towers.center.hex.slots[5]?.type).toBe(chosen);
  });

  it('enforces snappy Campaign 0-20s -> clear gate -> 20-40s -> 8s skippable Boss prep', () => {
    const state = createInitialGameState();
    startWave(state, 1);
    state.enemies = [];
    stepWaveProgression(state, 20.1);
    expect(state.waveStage).toBe('phase1-clear-gate');

    // Wait while 1 enemy survives
    spawnEnemy(state, 'slime', false);
    stepWaveProgression(state, 1);
    expect(state.waveStage).toBe('phase1-clear-gate');

    // Clear enemy -> enters Elite half
    state.enemies = [];
    stepWaveProgression(state, 0.1);
    expect(state.waveStage).toBe('phase2-elite');

    // Finish Elite half -> 8s Boss prep (stops spawning, skippable)
    stepWaveProgression(state, 20.1);
    expect(state.waveStage).toBe('boss-prep');
    expect(state.prepCountdown).toBeCloseTo(8, 0);

    expect(skipPrepCountdown(state)).toBe(true);
    expect(state.waveStage).toBe('boss-active');
    expect(state.waveBossSpawned).toBe(true);
  });

  it('uses brisk progressive Endless durations (22/28/34/40/45) and 8s skippable Elite prep without waiting to clear', () => {
    expect([4, 5, 6, 7, 8, 9].map(getEndlessHalfDuration)).toEqual([22, 28, 34, 40, 45, 45]);
    const state = createInitialGameState();
    state.isEndless = true;
    startWave(state, 5);
    expect(state.waveHalfDuration).toBe(28);

    spawnEnemy(state, 'goblin', false); // Surviving enemy does NOT block Endless Elite prep!
    stepWaveProgression(state, 28.1);
    expect(state.waveStage).toBe('elite-prep');
    expect(state.prepCountdown).toBeCloseTo(8, 0);
    expect(skipPrepCountdown(state)).toBe(true);
    expect(state.waveStage).toBe('phase2-elite');
  });

  it('triggers conditional Elite abilities at ≤10% HP & Wall, and grants +2 PWR on Elite defeat', () => {
    const state = createInitialGameState();
    const skelElite = spawnEnemy(state, 'skeleton', true);
    skelElite.hp = 100;
    skelElite.maxHp = 100;
    // Lethal hit clamps once at 10% HP and triggers Undying Berserk!
    applyDamageToTarget(state, skelElite, 9999, 'basic', false);
    expect(skelElite.eliteSkillUsed).toBe(true);
    expect(skelElite.hp).toBe(10);
    expect(skelElite.shield).toBeGreaterThan(0);
    expect(skelElite.hasteRemaining).toBeGreaterThan(0);

    // Second hit finishes Elite and grants +2 permanent bonusPower!
    const prevPwr = state.permBuffs.bonusPower;
    skelElite.shield = 0;
    applyDamageToTarget(state, skelElite, 999, 'basic', false);
    expect(state.permBuffs.bonusPower).toBe(prevPwr + 2);

    // Goblin Elite triggers Sapper blast & blinks back on reaching Wall!
    const gobElite = spawnEnemy(state, 'goblin', true);
    gobElite.y = BAND_WALL_Y;
    const wallBefore = state.wall.hp;
    stepEnemiesAndBosses(state, 0.05);
    expect(gobElite.eliteSkillUsed).toBe(true);
    expect(state.wall.hp).toBeLessThan(wallBefore);
    expect(gobElite.y).toBeLessThan(BAND_WALL_Y - 20);
  });

  it('requires spending 1 initial stone to unlock/upgrade a stone tier and grants the upgraded stone', () => {
    const state = createInitialGameState();
    const initialGeneral = makeStone(state, 'general', 1);
    state.towers.center.hex.slots = [null, null, null, null, null, initialGeneral];
    state.stoneUnlocks.fire.unlocked = true;
    state.stoneUnlocks.fire.unlockedTier = 1;
    state.rewardOptions = [
      {
        id: 'tier-fire-2',
        kind: 'upgrade-tier',
        title: 'Fire → T2',
        subtitle: 'Cap T2',
        accentColor: '#f97316',
        stoneType: 'fire',
        nextTier: 2,
        requiresStoneCost: true,
      },
    ];
    state.phase = 'reward';
    expect(applyRewardOption(state, 'tier-fire-2', initialGeneral.id)).toBe(true);
    expect(state.stoneUnlocks.fire.unlockedTier).toBe(2);
    // Initial general stone was consumed as cost and replaced by Fire T2!
    expect(state.towers.center.hex.slots.some((s) => s?.id === initialGeneral.id)).toBe(false);
    expect(state.towers.center.hex.slots.some((s) => s?.type === 'fire' && s.tier === 2)).toBe(true);
  });

  it('rotates Boss Magic Hex Array to cast spells & 3-charge Ultra, and drops elemental stone on Boss defeat', () => {
    const state = createInitialGameState();
    state.stoneUnlocks.fire.unlocked = true;
    state.towers.center.hex.slots = [null, null, null, null, null, null];
    const boss = spawnWaveBoss(state, 'dragon', 'elder-drake'); // hexStones: ['fire', null, 'void', null, 'fire', null]
    boss.entranceRemaining = 0;

    // Step across 5 hex rotations -> 3 elemental stones activate -> triggers Boss Ultra telegraph!
    for (let k = 0; k < 5; k += 1) {
      stepEnemiesAndBosses(state, boss.bossHex.rotationInterval + 0.05);
    }
    expect(boss.telegraphRemaining).toBeGreaterThan(0);

    // Defeating the Boss guarantees dropping an elemental stone from its Hex Array!
    applyDamageToTarget(state, boss, 999999, 'void', true);
    expect(state.towers.center.hex.slots.some((s) => s !== null && s.type !== 'general')).toBe(true);
  });

  it('immediately opens Challenge Complete Modal, spends better stones for stronger upgrades, and upgrades Wizards independently', () => {
    const state = createInitialGameState();
    state.phase = 'playing';
    state.towers.left.unlocked = true;
    state.towers.left.hp = state.towers.left.maxHp;
    state.challenges = [
      {
        id: 'ch-test',
        tier: 'campaign',
        kind: 'kill-element',
        element: 'fire',
        label: '🔥 ×1',
        progress: 0,
        target: 1,
        completed: false,
        claimed: false,
      },
    ];
    const enemy = spawnEnemy(state, 'slime', false);
    applyDamageToTarget(state, enemy, 9999, 'fire', false);

    // Challenge completion IMMEDIATELY transitions phase to 'challenge-reward'!
    expect(state.phase).toBe('challenge-reward');

    // Spending a high-tier T3 stone grants a much bigger independent upgrade to LEFT wizard only (CENTER untouched!)
    const t3Stone = makeStone(state, 'fire', 3);
    state.queue.slots.push(t3Stone);
    const centerPwrBefore = state.towers.center.upgrades.bonusPower;
    expect(applyChallengeModalReward(state, 'wizard-atk', 'left', [t3Stone.id])).toBe(true);

    expect(state.phase).toBe('playing');
    expect(state.queue.slots.length).toBe(0); // T3 stone spent!
    expect(state.towers.left.upgrades.bonusPower).toBeGreaterThanOrEqual(28); // Epic quality!
    expect(state.towers.left.upgrades.level).toBe(2);
    expect(state.towers.center.upgrades.bonusPower).toBe(centerPwrBefore); // Independent!
  });

  it('ALWAYS returns at least 3 distinct reward options and never offers T2 for a newly unlocked stone', () => {
    const state = createInitialGameState();
    state.stoneUnlocks.fire.unlocked = true;
    state.stoneUnlocks.fire.unlockedTier = 1;
    state.newlyUnlockedStone = 'fire';
    const opts = buildRewardOptions(state);
    expect(opts.length).toBeGreaterThanOrEqual(3);
    expect(new Set(opts.map((o) => o.id)).size).toBe(opts.length);
    expect(opts.some((o) => o.kind === 'upgrade-tier' && o.stoneType === 'fire')).toBe(false);
  });

  it('pre-rolls upcomingBossId on prepareWaveBriefing for known Boss Info', () => {
    const state = createInitialGameState();
    prepareWaveBriefing(state, 1);
    expect(state.upcomingBossId).not.toBeNull();
  });

  it('unlocks Tower 2 choice cleanly after clearing Wave 2 Boss and picking reward', () => {
    const state = createInitialGameState();
    startWave(state, 2);
    state.waveStage = 'boss-active';
    state.waveBossSpawned = true;
    state.waveBossDefeated = true;
    stepWaveProgression(state, 0.05);
    expect(state.pendingTowerChoice).toBe(true);
    expect(state.phase).toBe('reward');

    applyRewardOption(state, state.rewardOptions[0].id);
    expect(state.phase).toBe('tower-pick');

    chooseTower2Side(state, 'left');
    expect(state.towers.left.unlocked).toBe(true);
  });

  it('never repeats enemy families back-to-back across Waves 1–3', () => {
    const history: EnemyFamily[] = [];
    for (let i = 0; i < 3; i += 1) {
      const next = pickNextEnemyFamily(history);
      if (history.length > 0) expect(next).not.toBe(history[history.length - 1]);
      history.push(next);
    }
    expect(new Set(history).size).toBe(3);
  });

  it('advances immediately to next wave when Endless 60s Boss timer expires', () => {
    const state = createInitialGameState();
    state.phase = 'playing';
    state.isEndless = true;
    startWave(state, 4);
    state.waveStage = 'boss-active';
    state.waveBossSpawned = true;
    state.waveProgress = 1;
    state.endlessBossTimer = 0.2;

    stepWaveProgression(state, 0.5);
    expect(state.wave).toBe(5);
  });

  it('credits "defeat enemy with Fire" even when another attack lands the killing blow', () => {
    const state = createInitialGameState();
    state.challenges = [
      {
        id: 'ch-fire',
        tier: 'campaign',
        kind: 'kill-element',
        element: 'fire',
        label: 'Defeat 1 enemy with Fire',
        progress: 0,
        target: 1,
        completed: false,
        claimed: false,
      },
    ];
    const enemy = spawnEnemy(state, 'slime', false);
    enemy.hp = 500;
    enemy.maxHp = 500;
    applyDamageToTarget(state, enemy, 20, 'fire', false);
    expect(state.challenges[0].completed).toBe(false);
    applyDamageToTarget(state, enemy, 9999, 'basic', false);
    expect(state.challenges[0].completed).toBe(true);
  });

  it('reduces stone drop chances for non-consumed rings and slows early enemies while speeding up late waves', () => {
    expect(NORMAL_GENERAL_DROP_CHANCE).toBeLessThanOrEqual(0.08);
    expect(ELITE_ELEMENTAL_DROP_CHANCE).toBeLessThanOrEqual(0.25);
    expect(STONE_CARRIER_SPAWN_CHANCE).toBe(0);

    const w1 = getWaveSpeedMultiplier(1, false);
    const w2 = getWaveSpeedMultiplier(2, false);
    const w3 = getWaveSpeedMultiplier(3, false);
    const e5 = getWaveSpeedMultiplier(5, true);
    const e12 = getWaveSpeedMultiplier(12, true);
    expect(w1).toBeLessThan(0.75);
    expect(w2).toBeGreaterThan(w1);
    expect(w3).toBeGreaterThan(w2);
    expect(e5).toBeGreaterThan(1.0);
    expect(e12).toBeGreaterThan(e5);
  });

  it('shows newlyUnlockedStone immediately inside wave-end Reward Modal and ramps Endless scaling', () => {
    const state = createInitialGameState();
    startWave(state, 1);
    state.waveStage = 'boss-active';
    state.waveBossSpawned = true;
    state.waveBossDefeated = true;
    stepWaveProgression(state, 0.05);
    expect(state.phase).toBe('reward');
    expect(state.newlyUnlockedStone).not.toBeNull();
    expect(getWaveScale(4, true)).toBeGreaterThan(getWaveScale(3, false) * 2);
  });
});
