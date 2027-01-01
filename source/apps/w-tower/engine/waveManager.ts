import {
  BOSS_PREP_COUNTDOWN_SEC,
  ELEMENTAL_STONES,
  ELITE_PREP_COUNTDOWN_SEC,
  ENDLESS_BOSS_TIMER_SEC,
  ENEMY_FAMILIES,
  getEndlessHalfDuration,
  RELIC_DEFS,
  STONE_META,
  TOWER_SIDES,
  WAVE_CAMPAIGN_HALF_SEC,
  FREE_MERGE_TIER_CAP,
} from './constants';
import {
  consumeStonesByIds,
  generateWaveChallenges,
  listSpendableStones,
} from './challenges';
import { pickWaveBossId, spawnEnemy, spawnWaveBoss } from './enemies';
import { insertStoneIntoTower, makeStone, showToast, syncAllMergeHighlights } from './hexArray';
import { equipMagicBook, isBookUnlockable, MAGIC_BOOKS } from './magicBooks';
import { enqueueStone, grantTempAutoStoneGen } from './stoneQueue';
import type {
  ElementalStoneType,
  EnemyFamily,
  GameState,
  RelicId,
  RewardOption,
  StoneBranch,
  TowerSide,
} from './types';

/** Picks next enemy family without repeating back-to-back. */
export function pickNextEnemyFamily(history: EnemyFamily[]): EnemyFamily {
  const last = history[history.length - 1];
  const pool = ENEMY_FAMILIES.filter((f) => f !== last);
  const unused = pool.filter((f) => !history.includes(f));
  const finalPool = history.length < 3 && unused.length > 0 ? unused : pool;
  return finalPool[Math.floor(Math.random() * finalPool.length)];
}

/** Auto-unlocks 1 random locked elemental stone (starts at T1 unlocked). */
export function autoUnlockRandomElement(state: GameState): ElementalStoneType | null {
  const locked = ELEMENTAL_STONES.filter((s) => !state.stoneUnlocks[s].unlocked);
  if (locked.length === 0) return null;
  const pick = locked[Math.floor(Math.random() * locked.length)];
  state.stoneUnlocks[pick].unlocked = true;
  state.stoneUnlocks[pick].unlockedTier = 1;
  enqueueStone(state, makeStone(state, pick, 1));
  state.newlyUnlockedStone = pick;
  return pick;
}

/**
 * Generates ≥ 3 genuinely DISTINCT Reward Modal options.
 * Priority: stone unlocks (Endless), individual tiers / T4 A-B forks, unlockable Magic Books,
 * topped up with distinct tactical bonus rewards so there are ALWAYS at least 3 choices!
 */
export function buildRewardOptions(state: GameState): RewardOption[] {
  const upgrades: RewardOption[] = [];
  const books: RewardOption[] = [];
  const relics: RewardOption[] = [];

  // 1. Locked elemental stones (Endless Mode unlocks via modal — costs 1 initial stone!)
  if (state.isEndless) {
    const locked = ELEMENTAL_STONES.filter((s) => !state.stoneUnlocks[s].unlocked);
    for (const st of locked) {
      upgrades.push({
        id: `unlock-stone-${st}`,
        kind: 'unlock-stone',
        title: `${STONE_META[st].name} T1`,
        subtitle: STONE_META[st].shortDesc,
        accentColor: STONE_META[st].color,
        badgeText: 'NEW',
        stoneType: st,
        nextTier: 1,
        requiresStoneCost: true,
      });
    }
  }

  // 2. Individual-tier upgrades (T2..T7 + T4 Branch A/B fork — costs 1 initial stone!)
  for (const st of ELEMENTAL_STONES) {
    const unlock = state.stoneUnlocks[st];
    if (!unlock.unlocked) continue;
    if (st === state.newlyUnlockedStone) continue;
    const nextTier = Math.max(unlock.unlockedTier, FREE_MERGE_TIER_CAP) + 1;
    if (nextTier > 7) continue;

    if (nextTier === 4 && unlock.branch === null) {
      upgrades.push({
        id: `branch-${st}-A`,
        kind: 'upgrade-branch',
        title: `${STONE_META[st].name} T4·A`,
        subtitle: getBranchSummary(st, 'A'),
        accentColor: STONE_META[st].color,
        badgeText: 'T4·A',
        stoneType: st,
        nextTier: 4,
        branch: 'A',
        requiresStoneCost: true,
      });
      upgrades.push({
        id: `branch-${st}-B`,
        kind: 'upgrade-branch',
        title: `${STONE_META[st].name} T4·B`,
        subtitle: getBranchSummary(st, 'B'),
        accentColor: STONE_META[st].color,
        badgeText: 'T4·B',
        stoneType: st,
        nextTier: 4,
        branch: 'B',
        requiresStoneCost: true,
      });
    } else {
      upgrades.push({
        id: `tier-${st}-${nextTier}`,
        kind: 'upgrade-tier',
        title: `${STONE_META[st].name} → T${nextTier}`,
        subtitle: nextTier === 7 ? 'T7 + Echo' : `Cap T${nextTier}`,
        accentColor: STONE_META[st].color,
        badgeText: `T${nextTier}`,
        stoneType: st,
        nextTier,
        requiresStoneCost: true,
      });
    }
  }

  // 3. Magic Books (costs 1 initial stone to unlock!)
  for (const book of MAGIC_BOOKS) {
    if (isBookUnlockable(book, state)) {
      books.push({
        id: `book-${book.id}`,
        kind: 'unlock-book',
        title: book.name,
        subtitle: book.summary,
        accentColor: book.color,
        badgeText: `${book.length}S`,
        bookId: book.id,
        recipeStones: book.pattern,
        requiresStoneCost: true,
      });
    }
  }

  // 3b. Per-Tower Independent Multi-Pointer Add-on (1 -> 2 -> 3 active pointers!)
  for (const side of TOWER_SIDES) {
    const t = state.towers[side];
    if (!t.unlocked || t.hex.pointerCount >= 3) continue;
    const nextCount = (t.hex.pointerCount + 1) as 2 | 3;
    const towerLabel = side === 'center' ? 'MID' : side === 'left' ? 'L' : 'R';
    upgrades.push({
      id: `pointers-${side}-${nextCount}`,
      kind: 'upgrade-pointers',
      title: `${towerLabel} ◎×${nextCount}`,
      subtitle: nextCount === 2 ? '180° ×2 Absorb' : '120° ×3 Absorb',
      accentColor: '#38bdf8',
      badgeText: `${towerLabel}`,
      targetTower: side,
      nextTier: nextCount,
    });
  }

  // 4. Roguelike Relics (huge dopamine & unique run builds!)
  for (const id of Object.keys(RELIC_DEFS) as RelicId[]) {
    if (!state.relics.includes(id)) {
      const def = RELIC_DEFS[id];
      relics.push({
        id: `relic-${id}`,
        kind: 'unlock-relic',
        title: def.name,
        subtitle: def.shortDesc,
        accentColor: def.color,
        badgeText: 'RELIC',
        relicId: id,
      });
    }
  }

  // Mix 1 upgrade + 1 book (if available) + 1 relic (if available) for thrilling variety!
  const shuffle = <T,>(arr: T[]) => [...arr].sort(() => Math.random() - 0.5);
  const picked: RewardOption[] = [];
  const uPool = shuffle(upgrades);
  const bPool = shuffle(books);
  const rPool = shuffle(relics);

  if (uPool[0]) picked.push(uPool.shift()!);
  if (bPool[0]) picked.push(bPool.shift()!);
  if (rPool[0]) picked.push(rPool.shift()!);

  const rest = shuffle([...uPool, ...bPool, ...rPool]);
  while (picked.length < 3 && rest.length > 0) {
    const next = rest.shift()!;
    if (!picked.some((p) => p.id === next.id)) picked.push(next);
  }

  // 5. Independent Per-Wizard & Shared Wall zero-cost upgrades (always guarantees ≥3 choices!)
  const unlockedTowers = TOWER_SIDES.filter((s) => state.towers[s].unlocked);
  const pickWiz = unlockedTowers[state.wave % unlockedTowers.length] ?? 'center';
  const wizTag = pickWiz === 'center' ? 'MID' : pickWiz === 'left' ? 'L' : 'R';
  const fallbacks: RewardOption[] = [
    {
      id: `bonus-power-${pickWiz}`,
      kind: 'bonus-power',
      title: `${wizTag} ⚔ +14`,
      subtitle: `${wizTag} Wizard DMG`,
      accentColor: '#f59e0b',
      badgeText: 'FREE',
      targetTower: pickWiz,
    },
    {
      id: `bonus-firerate-${pickWiz}`,
      kind: 'bonus-firerate',
      title: `${wizTag} ⚡ +14%`,
      subtitle: `${wizTag} Wizard SPD`,
      accentColor: '#818cf8',
      badgeText: 'FREE',
      targetTower: pickWiz,
    },
    {
      id: 'bonus-wall',
      kind: 'bonus-wall',
      title: '🛡 +130 HP',
      subtitle: 'Shared Wall +60% Heal',
      accentColor: '#22c55e',
      badgeText: 'FREE',
    },
  ];

  for (const fb of fallbacks) {
    if (picked.length >= 3) break;
    if (!picked.some((p) => p.id === fb.id)) {
      picked.push(fb);
    }
  }

  return picked;
}

function getBranchSummary(st: ElementalStoneType, branch: StoneBranch): string {
  const map: Record<ElementalStoneType, [string, string]> = {
    fire: ['Burn DoT + Big AoE', 'Stun + Molten Pool'],
    ice: ['Freeze + Shatter AoE', 'Wide Slow + Wall DEF'],
    void: ['Crit <35% HP', 'Armor Shred +35%'],
    time: ['7.5s Free + Rewind', '7.5s Free + Haste'],
    earth: ['Shield + Reflect', 'Heavy Knockback'],
    electric: ['+Chain + Stun', 'Bolt Sniper'],
    soul: ['Knights + Army+', 'Exploding Wraiths'],
  };
  return branch === 'A' ? map[st][0] : map[st][1];
}

export function openRewardModal(state: GameState): void {
  const opts = buildRewardOptions(state);
  if (opts.length === 0) return;
  state.rewardOptions = opts;
  state.previousPhase = state.phase === 'playing' ? 'playing' : state.previousPhase;
  state.phase = 'reward';
}

export function applyRewardOption(
  state: GameState,
  optionId: string,
  spendStoneId?: string,
  overrideWizardSide?: TowerSide,
): boolean {
  const opt = state.rewardOptions.find((o) => o.id === optionId);
  if (!opt) return false;

  // Enforce spending 1 initial unlocked stone when unlocking/upgrading a Stone or Magic Book!
  if (opt.requiresStoneCost) {
    const spendable = listSpendableStones(state);
    if (spendable.length === 0) {
      showToast(state, 'Need 1 unlocked stone to spend!', 'warning');
      return false;
    }
    const chosenId =
      spendStoneId && spendable.some((s) => s.stone.id === spendStoneId)
        ? spendStoneId
        : spendable[0].stone.id;
    consumeStonesByIds(state, [chosenId]);
  }

  const wizSide = overrideWizardSide ?? opt.targetTower ?? 'center';
  const wizTower = state.towers[wizSide]?.unlocked ? state.towers[wizSide] : state.towers.center;

  if (opt.kind === 'unlock-stone' && opt.stoneType) {
    state.stoneUnlocks[opt.stoneType].unlocked = true;
    state.stoneUnlocks[opt.stoneType].unlockedTier = 1;
    state.newlyUnlockedStone = opt.stoneType;
    enqueueStone(state, makeStone(state, opt.stoneType, 1));
  } else if (opt.kind === 'upgrade-tier' && opt.stoneType && opt.nextTier) {
    state.stoneUnlocks[opt.stoneType].unlockedTier = opt.nextTier;
    enqueueStone(state, makeStone(state, opt.stoneType, opt.nextTier));
  } else if (opt.kind === 'upgrade-branch' && opt.stoneType && opt.branch) {
    state.stoneUnlocks[opt.stoneType].unlockedTier = 4;
    if (state.stoneUnlocks[opt.stoneType].branch === null) {
      state.stoneUnlocks[opt.stoneType].branch = opt.branch;
      state.events.branchLocked = { stone: opt.stoneType, branch: opt.branch };
    }
    enqueueStone(state, makeStone(state, opt.stoneType, 4));
  } else if (opt.kind === 'upgrade-pointers') {
    if (wizTower.hex.pointerCount < 3) {
      wizTower.hex.pointerCount = (wizTower.hex.pointerCount + 1) as 2 | 3;
      wizTower.upgrades.level += 1;
    }
  } else if (opt.kind === 'unlock-book' && opt.bookId) {
    const status = equipMagicBook(state, opt.bookId);
    if (status === 'needs-replace') {
      return true;
    }
  } else if (opt.kind === 'unlock-relic' && opt.relicId) {
    if (!state.relics.includes(opt.relicId)) {
      state.relics.push(opt.relicId);
    }
  } else if (opt.kind === 'bonus-stones' && opt.stoneType) {
    enqueueStone(state, makeStone(state, opt.stoneType, 1));
  } else if (opt.kind === 'bonus-wall') {
    state.permBuffs.maxWallHpBonus += 130;
    state.wall.maxHp += 130;
    state.wall.hp = Math.min(state.wall.maxHp, state.wall.hp + state.wall.maxHp * 0.6);
  } else if (opt.kind === 'bonus-power') {
    wizTower.upgrades.level += 1;
    wizTower.upgrades.bonusPower += 14;
  } else if (opt.kind === 'bonus-autogen') {
    grantTempAutoStoneGen(state, 25, 9);
    enqueueStone(state, makeStone(state, 'general', 2));
  } else if (opt.kind === 'bonus-firerate') {
    wizTower.upgrades.level += 1;
    wizTower.upgrades.fireRateBonus = Number((wizTower.upgrades.fireRateBonus + 0.14).toFixed(2));
  }

  state.rewardOptions = [];
  if (opt.kind !== 'unlock-stone') {
    state.newlyUnlockedStone = null;
  }
  syncAllMergeHighlights(state);
  return finishRewardTransition(state);
}

/** Completes post-reward phase transition ( also called after confirming/canceling 4th-book replacement). */
export function finishRewardTransition(state: GameState): boolean {
  state.rewardOptions = [];
  state.pendingBookReplaceId = null;
  if (state.pendingTowerChoice) {
    state.phase = 'tower-pick';
    return true;
  }
  if (state.pendingNextWave) {
    state.pendingNextWave = false;
    prepareWaveBriefing(state, state.wave + 1);
    return true;
  }
  state.phase = 'playing';
  return true;
}

export function confirmReplaceEquippedBook(state: GameState, replaceSlotIndex: number): boolean {
  if (!state.pendingBookReplaceId) return false;
  equipMagicBook(state, state.pendingBookReplaceId, replaceSlotIndex);
  return finishRewardTransition(state);
}

export function cancelReplaceEquippedBook(state: GameState): boolean {
  if (!state.pendingBookReplaceId) return false;
  return finishRewardTransition(state);
}

export function chooseTower2Side(state: GameState, side: 'left' | 'right'): void {
  if (state.towers[side].unlocked) return;
  state.towers[side].unlocked = true;
  state.towers[side].hp = state.towers[side].maxHp;
  insertStoneIntoTower(state.towers[side], makeStone(state, 'general', 1));
  const firstEl = ELEMENTAL_STONES.find((s) => state.stoneUnlocks[s].unlocked);
  if (firstEl) insertStoneIntoTower(state.towers[side], makeStone(state, firstEl, 1));

  state.pendingTowerChoice = false;
  if (state.pendingNextWave) {
    state.pendingNextWave = false;
    prepareWaveBriefing(state, state.wave + 1);
    return;
  }
  state.phase = 'playing';
  showToast(state, `${side.toUpperCase()} Tower unlocked! Auto-feed active`, 'success');
}

export function enterEndlessMode(state: GameState): void {
  state.isEndless = true;
  for (const side of TOWER_SIDES) {
    if (!state.towers[side].unlocked) {
      state.towers[side].unlocked = true;
      state.towers[side].hp = state.towers[side].maxHp;
      insertStoneIntoTower(state.towers[side], makeStone(state, 'general', 1));
    }
  }
  autoUnlockRandomElement(state);
  state.pendingNextWave = true;
  state.pendingEnterEndless = false;
  openRewardModal(state);
}

/**
 * Prepares the next wave and opens the pre-wave Briefing Dialog showing:
 * - Wave #, enemy family & weakness
 * - Active challenge(s) BEFORE the wave begins
 * - Wave 1: 3 selectable elemental starter stones
 * - Waves 2+: newly unlocked elemental stone announcement
 */
export function prepareWaveBriefing(state: GameState, waveNum: number): void {
  state.wave = waveNum;
  const nextFamily = pickNextEnemyFamily(state.familyHistory);
  state.family = nextFamily;
  state.familyHistory.push(nextFamily);

  state.waveHalfDuration = state.isEndless
    ? getEndlessHalfDuration(waveNum)
    : WAVE_CAMPAIGN_HALF_SEC;
  state.waveStage = 'phase1-standard';
  state.waveStageElapsed = 0;
  state.waveProgress = 0;
  state.waveSpawnedCount = 0;
  state.waveTargetCount = Math.round(state.waveHalfDuration * 0.5);
  state.spawnTimer = 0.5;
  state.subWaveIndex = 0;
  state.prepCountdown = null;
  state.waveBossSpawned = false;
  state.waveBossDefeated = false;
  state.upcomingBossId = pickWaveBossId(nextFamily, waveNum);
  state.endlessBossTimer = null;

  if (!state.isEndless) {
    state.eliteThreshold = 0.5;
  } else if (waveNum === 4) {
    state.eliteThreshold = 0.3;
  } else if (waveNum === 5) {
    state.eliteThreshold = 0.15;
  } else {
    state.eliteThreshold = 0.05;
  }

  // On Wave 1 offer 3 distinct elemental stones for the player to choose!
  if (waveNum === 1 && !state.selectedStarterStone) {
    const shuffled = [...ELEMENTAL_STONES].sort(() => Math.random() - 0.5);
    state.starterChoices = shuffled.slice(0, 3);
  } else {
    state.starterChoices = [];
  }

  state.challenges = generateWaveChallenges(state);
  state.phase = 'wave-briefing';
}

/** Confirms the Wave Briefing and starts active wave spawning. */
export function confirmStartWave(
  state: GameState,
  chosenStarter?: ElementalStoneType,
): void {
  if (state.wave === 1 && !state.selectedStarterStone && state.starterChoices.length > 0) {
    const pick =
      chosenStarter && state.starterChoices.includes(chosenStarter)
        ? chosenStarter
        : state.starterChoices[0];
    state.selectedStarterStone = pick;
    state.stoneUnlocks[pick].unlocked = true;
    state.stoneUnlocks[pick].unlockedTier = 1;

    // Seed Tower 1 starting at 10 o'clock (Slot 5 = starter elemental, Slot 4 = 1-time General buff)
    state.towers.center.hex.slots = [null, null, null, null, null, null];
    state.towers.center.hex.activeSlot = 5;
    insertStoneIntoTower(state.towers.center, makeStone(state, pick, 1)); // Slot 5 (10 o'clock)
    insertStoneIntoTower(state.towers.center, makeStone(state, 'general', 1)); // Slot 4 (8 o'clock)
    syncAllMergeHighlights(state);
    showToast(state, `Starting with ${STONE_META[pick].name} + 1 General!`, 'success');
  } else if (state.newlyUnlockedStone) {
    showToast(
      state,
      `New Stone: ${STONE_META[state.newlyUnlockedStone].name} (T1)!`,
      'success',
    );
    state.newlyUnlockedStone = null;
  } else {
    showToast(state, `Wave ${state.wave}: ${state.family.toUpperCase()}`, 'info');
  }

  state.phase = 'playing';
  state.waveStage = 'phase1-standard';
  state.waveStageElapsed = 0;
  state.spawnTimer = 0.4;
}

/** Directly starts a wave without the briefing modal (used by tests & Endless overlap). */
export function startWave(state: GameState, waveNum: number): void {
  prepareWaveBriefing(state, waveNum);
  state.phase = 'playing';
  state.waveStage = 'phase1-standard';
  state.waveStageElapsed = 0;
}

/** Allows the player to skip the 15s Elite Prep (Endless) or 15s Boss Prep countdown! */
export function skipPrepCountdown(state: GameState): boolean {
  if (state.waveStage === 'elite-prep') {
    state.prepCountdown = null;
    state.waveStage = 'phase2-elite';
    state.waveStageElapsed = 0;
    state.subWaveIndex = 0;
    state.spawnTimer = 0.35;
    showToast(state, 'ELITE WAVE INCOMING!', 'warning');
    return true;
  }
  if (state.waveStage === 'boss-prep') {
    state.prepCountdown = null;
    state.waveStage = 'boss-active';
    state.waveBossSpawned = true;
    spawnWaveBoss(state, state.family, state.upcomingBossId);
    if (state.isEndless) {
      state.endlessBossTimer = ENDLESS_BOSS_TIMER_SEC;
    }
    return true;
  }
  return false;
}

/**
 * PvZ-Style Gradual Wave State Machine:
 * - Campaign Waves 1–3: 0–30s standard -> clear gate at 50% -> 30–60s elites -> 15s boss prep -> Boss
 * - Endless Wave 4+: progressive half-duration (30/45/60/75/90s) -> 15s skippable elite prep
 *   (no waiting to clear!) -> elite half -> 15s skippable boss prep -> Boss (60s overlap timer).
 */
export function stepWaveProgression(state: GameState, dt: number): void {
  if (state.phase !== 'playing') return;

  // Stage 1: 0% -> 50% gradual PvZ mini-waves
  if (state.waveStage === 'phase1-standard') {
    state.waveStageElapsed += dt;
    state.waveProgress = Math.min(0.5, (state.waveStageElapsed / state.waveHalfDuration) * 0.5);

    state.spawnTimer -= dt;
    if (state.spawnTimer <= 0 && state.waveStageElapsed < state.waveHalfDuration) {
      // Escalating mini-wave squads across 4 sub-waves (much denser & faster in Endless Mode!)
      const ratio = state.waveStageElapsed / state.waveHalfDuration;
      const subWave = Math.min(3, Math.floor(ratio * 4));
      if (state.isEndless) {
        const endlessBonus = Math.min(4, Math.floor((state.wave - 3) / 2));
        const squadSize = 2 + subWave + endlessBonus;
        for (let i = 0; i < squadSize; i += 1) {
          const mixElite =
            state.waveProgress >= state.eliteThreshold && Math.random() < 0.28;
          spawnEnemy(state, state.family, mixElite);
          state.waveSpawnedCount += 1;
        }
        state.spawnTimer = Math.max(1.5, 2.8 - (state.wave - 4) * 0.18);
      } else {
        const squadSize = subWave === 0 ? 1 : subWave === 1 ? 2 : subWave === 2 ? 2 : 3;
        for (let i = 0; i < squadSize; i += 1) {
          spawnEnemy(state, state.family, false);
          state.waveSpawnedCount += 1;
        }
        state.spawnTimer = subWave === 3 ? 4.4 : 4.8;
      }
    }

    if (state.waveStageElapsed >= state.waveHalfDuration) {
      state.waveProgress = 0.5;
      if (!state.isEndless) {
        // Campaign Waves 1–3: MUST clear all 0–50% enemies before Elites!
        state.waveStage = 'phase1-clear-gate';
        showToast(state, 'Clear remaining enemies before Elites!', 'info');
      } else {
        // Endless: skippable Elite countdown WITHOUT waiting to clear previous wave!
        state.waveStage = 'elite-prep';
        state.prepCountdown = ELITE_PREP_COUNTDOWN_SEC;
      }
    }
    return;
  }

  // Stage 2 (Campaign 1–3 only): Wait until all 0–50% enemies are defeated
  if (state.waveStage === 'phase1-clear-gate') {
    if (state.enemies.length === 0) {
      state.waveStage = 'phase2-elite';
      state.waveStageElapsed = 0;
      state.spawnTimer = 0.6;
      showToast(state, 'ELITE WAVE APPROACHING!', 'warning');
    }
    return;
  }

  // Stage 2b (Endless only): 15s Elite prep countdown (skippable; existing foes stay active)
  if (state.waveStage === 'elite-prep') {
    state.prepCountdown = (state.prepCountdown ?? ELITE_PREP_COUNTDOWN_SEC) - dt;
    if (state.prepCountdown <= 0) {
      skipPrepCountdown(state);
    }
    return;
  }

  // Stage 3: 50% -> 100% gradual Elite + escort mini-waves
  if (state.waveStage === 'phase2-elite') {
    state.waveStageElapsed += dt;
    state.waveProgress =
      0.5 + Math.min(0.5, (state.waveStageElapsed / state.waveHalfDuration) * 0.5);

    state.spawnTimer -= dt;
    if (state.spawnTimer <= 0 && state.waveStageElapsed < state.waveHalfDuration) {
      const ratio = state.waveStageElapsed / state.waveHalfDuration;
      const subWave = Math.min(3, Math.floor(ratio * 4));
      if (state.isEndless) {
        const elitesPerBurst = 1 + Math.min(2, Math.floor((state.wave - 3) / 2));
        for (let i = 0; i < elitesPerBurst; i += 1) {
          spawnEnemy(state, state.family, true);
          state.waveSpawnedCount += 1;
        }
        const escorts = 3 + subWave;
        for (let i = 0; i < escorts; i += 1) {
          spawnEnemy(state, state.family, Math.random() < 0.38);
          state.waveSpawnedCount += 1;
        }
        state.spawnTimer = Math.max(1.45, 2.5 - (state.wave - 4) * 0.16);
      } else {
        // Guarantee at least 1 Elite per sub-wave burst!
        spawnEnemy(state, state.family, true);
        state.waveSpawnedCount += 1;
        const escorts = subWave >= 2 ? 2 : 1;
        for (let i = 0; i < escorts; i += 1) {
          spawnEnemy(state, state.family, Math.random() < 0.15);
          state.waveSpawnedCount += 1;
        }
        state.spawnTimer = subWave === 3 ? 4.8 : 5.2;
      }
    }

    if (state.waveStageElapsed >= state.waveHalfDuration) {
      // At 100%, STOP spawning new enemies and start skippable Boss Preparation Countdown!
      state.waveProgress = 1;
      state.waveStage = 'boss-prep';
      state.prepCountdown = BOSS_PREP_COUNTDOWN_SEC;
    }
    return;
  }

  // Stage 4: 15s Boss Preparation Countdown (ZERO new enemy spawns; skippable)
  if (state.waveStage === 'boss-prep') {
    state.prepCountdown = (state.prepCountdown ?? BOSS_PREP_COUNTDOWN_SEC) - dt;
    if (state.prepCountdown <= 0) {
      skipPrepCountdown(state);
    }
    return;
  }

  // Stage 5: Boss Active
  if (state.isEndless && state.endlessBossTimer !== null && !state.waveBossDefeated) {
    state.endlessBossTimer -= dt;
    if (state.endlessBossTimer <= 0) {
      state.endlessBossTimer = null;
      showToast(state, '60s expired — Next Wave incoming!', 'danger');
      startWave(state, state.wave + 1);
      return;
    }
  }

  if (state.waveBossDefeated) {
    state.events.waveCleared = state.wave;
    state.score += 300 * state.wave;

    if (!state.isEndless && state.wave === 3) {
      state.phase = 'victory';
      return;
    }

    if (!state.isEndless) {
      autoUnlockRandomElement(state);
      if (state.wave === 2) {
        state.pendingTowerChoice = true;
      }
    } else {
      // Scale Wall & Tower durability by +10% per Endless wave clear so defense builds stay meaningful!
      state.wall.maxHp = Math.round(state.wall.maxHp * 1.1);
      state.wall.hp = Math.min(state.wall.maxHp, state.wall.hp + Math.round(state.wall.maxHp * 0.18));
      for (const side of TOWER_SIDES) {
        const tw = state.towers[side];
        if (tw.unlocked && tw.hp > 0) {
          tw.maxHp = Math.round(tw.maxHp * 1.08);
          tw.hp = Math.min(tw.maxHp, tw.hp + Math.round(tw.maxHp * 0.15));
        }
      }
    }

    state.pendingNextWave = true;
    openRewardModal(state);
  }
}
