import {
  ALL_STONES,
  BASE_TOWER_MAX_HP,
  BASE_WALL_MAX_HP,
  TOWER_SIDES,
} from './constants';
import { stepProjectilesAndScars, stepTowerBasicAttacks } from './combat';
import { stepEnemiesAndBosses } from './enemies';
import {
  createEmptyHexArray,
  insertStoneIntoTower,
  makeStone,
  syncAllMergeHighlights,
} from './hexArray';
import { stepEquippedMagicBooks } from './magicBooks';
import { createStoneQueue, stepStoneQueue } from './stoneQueue';
import { executeMagicBookUltraSpell, stepTowerHexArrays } from './stones';
import { prepareWaveBriefing, stepWaveProgression } from './waveManager';
import { stepVfx } from '../render/vfxRenderer';
import type {
  ActiveRunSnapshot,
  GameState,
  StoneType,
  StoneUnlockState,
  TowerSide,
  TowerState,
} from './types';

function createTower(side: TowerSide, unlocked: boolean): TowerState {
  return {
    side,
    unlocked,
    hp: BASE_TOWER_MAX_HP,
    maxHp: BASE_TOWER_MAX_HP,
    shield: 0,
    shieldRemaining: 0,
    upgrades: {
      level: 1,
      bonusPower: 0,
      fireRateBonus: 0,
      critBonus: 0,
      spellPowerMult: 1,
    },
    stunRemaining: 0,
    stunBuffer: 0,
    attackTimer: 0.4,
    castAnim: 0,
    rotationHasteRemaining: 0,
    freeActionRemaining: 0,
    hastedAttacksRemaining: 0,
    queuedSpellAttacks: [],
    tempBuff: null,
    capstoneWindow: null,
    recentDamage: [],
    hitFlash: 0,
    hex: createEmptyHexArray(),
  };
}

export function createInitialGameState(): GameState {
  const stoneUnlocks = {} as Record<StoneType, StoneUnlockState>;
  for (const st of ALL_STONES) {
    stoneUnlocks[st] = {
      unlocked: st === 'general',
      unlockedTier: 1,
      branch: null,
    };
  }

  const state: GameState = {
    phase: 'title',
    previousPhase: 'title',
    wave: 1,
    isEndless: false,
    time: 0,
    score: 0,
    seed: Date.now() % 100000,
    nextId: 1,
    family: 'slime',
    familyHistory: [],
    waveStage: 'phase1-standard',
    waveHalfDuration: 20,
    waveStageElapsed: 0,
    waveProgress: 0,
    waveSpawnedCount: 0,
    waveTargetCount: 14,
    spawnTimer: 0.6,
    subWaveIndex: 0,
    prepCountdown: null,
    waveBossSpawned: false,
    waveBossDefeated: false,
    upcomingBossId: null,
    endlessBossTimer: null,
    eliteThreshold: 0.5,
    starterChoices: [],
    selectedStarterStone: null,
    newlyUnlockedStone: null,
    wall: {
      hp: BASE_WALL_MAX_HP,
      maxHp: BASE_WALL_MAX_HP,
      shield: 0,
      shieldRemaining: 0,
      reflectRatio: 0,
      defenseBonus: 0,
      knockbackCharges: 0,
      knockbackPower: 1,
      knockbackCooldown: 0,
      hitFlash: 0,
      recentDamage: [],
    },
    towers: {
      left: createTower('left', false),
      center: createTower('center', true),
      right: createTower('right', false),
    },
    queue: createStoneQueue(),
    stoneUnlocks,
    unlockedBooks: [],
    equippedBooks: [null, null, null], // Starts with 3 empty Magic Book slots!
    pendingBookReplaceId: null,
    relics: [],
    rotateCount: 0,
    gameSpeed: 1,
    permBuffs: {
      bonusPower: 0,
      firePower: 0,
      soulPower: 0,
      bossDamage: 0,
      armorShred: 0,
      fireRateBonus: 0,
      slowBonus: 0,
      maxWallHpBonus: 0,
      summonCapBonus: 0,
      mergeCooldownReduction: 0,
    },
    enemies: [],
    bosses: [],
    summons: [],
    projectiles: [],
    scars: [],
    particles: [],
    arcs: [],
    floatingTexts: [],
    groundDrops: [],
    flyingStones: [],
    challenges: [],
    pendingChallengeIds: [],
    rewardQueueCount: 0,
    rewardOptions: [],
    pendingTowerChoice: false,
    pendingNextWave: false,
    pendingEnterEndless: false,
    hitstop: 0,
    shakeTime: 0,
    shakeMag: 0,
    shakeAxis: 'both',
    toasts: [],
    stats: {
      kills: 0,
      elitesKilled: 0,
      bossesDefeated: 0,
      merges: 0,
      booksCast: 0,
      stonesCast: 0,
      maxTierMerged: 1,
    },
    events: {
      sfx: [],
      bossEntered: null,
      bookTriggered: null,
      stoneMerged: null,
      branchLocked: null,
      bossDefeated: null,
      waveCleared: null,
      gameOver: false,
    },
    enemyTimeStopRemaining: 0,
    soulConversionAuraRemaining: 0,
    crossTowerCapstonesTriggered: 0,
  };

  insertStoneIntoTower(state.towers.center, makeStone(state, 'general', 1));
  syncAllMergeHighlights(state);
  return state;
}

export function startNewRun(state: GameState): void {
  const fresh = createInitialGameState();
  Object.assign(state, fresh);
  prepareWaveBriefing(state, 1);
}

export function serializeActiveRun(state: GameState): ActiveRunSnapshot {
  return {
    version: 2,
    wave: state.wave,
    isEndless: state.isEndless,
    score: state.score,
    familyHistory: [...state.familyHistory],
    wall: structuredClone(state.wall),
    towers: structuredClone(state.towers),
    queue: structuredClone(state.queue),
    stoneUnlocks: structuredClone(state.stoneUnlocks),
    unlockedBooks: [...state.unlockedBooks],
    equippedBooks: structuredClone(state.equippedBooks),
    relics: [...state.relics],
    permBuffs: { ...state.permBuffs },
    stats: { ...state.stats },
  };
}

export function restoreActiveRun(state: GameState, snap: ActiveRunSnapshot): void {
  const fresh = createInitialGameState();
  Object.assign(state, fresh);
  state.isEndless = snap.isEndless;
  state.score = snap.score;
  state.familyHistory = [...snap.familyHistory];
  state.wall = structuredClone(snap.wall);
  state.wall.knockbackCooldown = snap.wall.knockbackCooldown ?? 0;

  for (const side of TOWER_SIDES) {
    const saved = snap.towers?.[side];
    if (!saved) continue;
    const base = createTower(side, saved.unlocked);
    state.towers[side] = {
      ...base,
      ...structuredClone(saved),
      upgrades: {
        ...base.upgrades,
        ...(saved.upgrades ?? {}),
      },
      stunRemaining: 0,
      stunBuffer: saved.stunBuffer ?? 0,
      rotationHasteRemaining: 0,
      hex: {
        ...createEmptyHexArray(),
        ...structuredClone(saved.hex),
        absorbAnims: [],
        lastAbsorbed: null,
      },
    };
  }

  state.queue = {
    ...createStoneQueue(),
    ...structuredClone(snap.queue),
  };
  state.stoneUnlocks = structuredClone(snap.stoneUnlocks);
  state.unlockedBooks = [...snap.unlockedBooks];
  state.equippedBooks =
    snap.equippedBooks && snap.equippedBooks.length === 3
      ? structuredClone(snap.equippedBooks)
      : [null, null, null];
  state.relics = snap.relics ? [...snap.relics] : [];
  state.permBuffs = { ...snap.permBuffs };
  state.stats = { ...snap.stats };
  state.selectedStarterStone = 'fire';
  syncAllMergeHighlights(state);
  prepareWaveBriefing(state, Math.max(1, snap.wave));
}

export function drainEvents(state: GameState) {
  const ev = state.events;
  state.events = {
    sfx: [],
    bossEntered: null,
    bookTriggered: null,
    stoneMerged: null,
    branchLocked: null,
    bossDefeated: null,
    waveCleared: null,
    gameOver: false,
  };
  return ev;
}

/** Main fixed-timestep simulation step (60Hz target). */
export function stepSimulation(state: GameState, rawDt: number): void {
  const dt = Math.min(0.05, Math.max(0, rawDt));

  for (let i = state.toasts.length - 1; i >= 0; i -= 1) {
    state.toasts[i].remaining -= dt;
    if (state.toasts[i].remaining <= 0) state.toasts.splice(i, 1);
  }

  if (state.phase !== 'playing') return;

  if (state.hitstop > 0) {
    state.hitstop = Math.max(0, state.hitstop - dt);
    stepVfx(state, dt * 0.25);
    return;
  }

  state.time += dt;
  stepStoneQueue(state, dt);
  stepTowerHexArrays(state, dt);
  stepEquippedMagicBooks(state, dt, executeMagicBookUltraSpell);
  syncAllMergeHighlights(state);
  stepTowerBasicAttacks(state, dt);
  stepEnemiesAndBosses(state, dt);
  stepProjectilesAndScars(state, dt);
  stepWaveProgression(state, dt);
  // If a challenge just completed during combat and no other modal took over, show Challenge Complete Modal immediately!
  if (state.phase === 'playing' && state.pendingChallengeIds.length > 0) {
    state.phase = 'challenge-reward';
  }
  stepVfx(state, dt);
}
