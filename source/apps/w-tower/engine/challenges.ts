import {
  ELEMENTAL_STONES,
  RELIC_DEFS,
  STONE_META,
  TOWER_SIDES,
} from './constants';
import { makeStone, syncAllMergeHighlights } from './hexArray';
import { enqueueStone, promoteOverflowToQueue } from './stoneQueue';
import type {
  ChallengeKind,
  ChallengeState,
  ChallengeTier,
  GameState,
  RelicId,
  StoneInstance,
  StoneType,
  TowerSide,
} from './types';

export interface SpendableStoneRef {
  refId: string;
  stone: StoneInstance;
  source: 'overflow' | 'queue' | 'tower';
  tower?: TowerSide;
  index: number;
}

/**
 * Lists all unlocked (!locked) stones the player can spend for Challenge Offerings
 * or Stone/Book Unlock & Upgrade costs.
 * Sorted so Overflow & Queue stones come FIRST (solving stone overflow naturally!).
 */
export function listSpendableStones(state: GameState): SpendableStoneRef[] {
  const list: SpendableStoneRef[] = [];

  state.queue.overflow.forEach((ov, idx) => {
    list.push({
      refId: `overflow:${idx}:${ov.stone.id}`,
      stone: ov.stone,
      source: 'overflow',
      index: idx,
    });
  });

  state.queue.slots.forEach((st, idx) => {
    list.push({
      refId: `queue:${idx}:${st.id}`,
      stone: st,
      source: 'queue',
      index: idx,
    });
  });

  for (const side of TOWER_SIDES) {
    const t = state.towers[side];
    if (!t.unlocked) continue;
    t.hex.slots.forEach((st, slotIdx) => {
      if (st && !st.locked) {
        list.push({
          refId: `tower:${side}:${slotIdx}:${st.id}`,
          stone: st,
          source: 'tower',
          tower: side,
          index: slotIdx,
        });
      }
    });
  }

  return list;
}

/** Consumes selected spendable stones by their `stone.id` across overflow, queue, and tower rings. */
export function consumeStonesByIds(state: GameState, stoneIds: string[]): StoneInstance[] {
  if (stoneIds.length === 0) return [];
  const targetIds = new Set(stoneIds);
  const removed: StoneInstance[] = [];

  for (let i = state.queue.overflow.length - 1; i >= 0; i -= 1) {
    if (targetIds.has(state.queue.overflow[i].stone.id)) {
      removed.push(state.queue.overflow[i].stone);
      targetIds.delete(state.queue.overflow[i].stone.id);
      state.queue.overflow.splice(i, 1);
    }
  }

  for (let i = state.queue.slots.length - 1; i >= 0; i -= 1) {
    if (targetIds.has(state.queue.slots[i].id)) {
      removed.push(state.queue.slots[i]);
      targetIds.delete(state.queue.slots[i].id);
      state.queue.slots.splice(i, 1);
    }
  }

  for (const side of TOWER_SIDES) {
    const t = state.towers[side];
    if (!t.unlocked) continue;
    for (let sIdx = 0; sIdx < 6; sIdx += 1) {
      const st = t.hex.slots[sIdx];
      if (st && !st.locked && targetIds.has(st.id)) {
        removed.push(st);
        targetIds.delete(st.id);
        t.hex.slots[sIdx] = null;
      }
    }
  }

  if (removed.length > 0) {
    syncAllMergeHighlights(state);
    promoteOverflowToQueue(state);
    state.events.sfx.push('stone-collect');
  }
  return removed;
}

/**
 * Computes the Offering Quality Score from spent stones:
 * Better / higher-tier / elemental stones yield dramatically stronger Challenge Upgrades!
 */
export function computeStoneOfferingQuality(stones: StoneInstance[]): number {
  let score = 0;
  for (const st of stones) {
    if (st.type === 'general') {
      score += Math.max(1, Math.round(st.tier * 0.75));
    } else {
      score += st.tier + 1; // Elemental T1 = 2, T2 = 3, T3 = 4, T4 = 5...
    }
  }
  return score;
}

export interface ChallengeUpgradePreview {
  tierLabel: string;
  tierColor: string;
  powerGain: number;
  speedGainPct: number;
  critGainPct: number;
  wallShieldGain: number;
  wallMaxHpGain: number;
  grantsPointerOrRelic: boolean;
}

export function getChallengeUpgradePreview(quality: number): ChallengeUpgradePreview {
  if (quality <= 0) {
    return {
      tierLabel: 'BASIC',
      tierColor: '#94a3b8',
      powerGain: 5,
      speedGainPct: 6,
      critGainPct: 4,
      wallShieldGain: 60,
      wallMaxHpGain: 25,
      grantsPointerOrRelic: false,
    };
  }
  if (quality === 1) {
    return {
      tierLabel: 'BRONZE',
      tierColor: '#f59e0b',
      powerGain: 10,
      speedGainPct: 11,
      critGainPct: 7,
      wallShieldGain: 115,
      wallMaxHpGain: 55,
      grantsPointerOrRelic: false,
    };
  }
  if (quality <= 3) {
    return {
      tierLabel: 'RARE',
      tierColor: '#34d399',
      powerGain: 18,
      speedGainPct: 18,
      critGainPct: 11,
      wallShieldGain: 190,
      wallMaxHpGain: 95,
      grantsPointerOrRelic: quality >= 3,
    };
  }
  if (quality <= 5) {
    return {
      tierLabel: 'EPIC',
      tierColor: '#a855f7',
      powerGain: 28,
      speedGainPct: 25,
      critGainPct: 16,
      wallShieldGain: 280,
      wallMaxHpGain: 150,
      grantsPointerOrRelic: true,
    };
  }
  return {
    tierLabel: 'MYTHIC',
    tierColor: '#f43f5e',
    powerGain: 42,
    speedGainPct: 35,
    critGainPct: 22,
    wallShieldGain: 420,
    wallMaxHpGain: 240,
    grantsPointerOrRelic: true,
  };
}

export type ChallengeChoiceKind = 'wizard-atk' | 'wizard-spd' | 'shared-wall' | 'special';

/**
 * Resolves the immediate Challenge Complete Modal choice:
 * - Spends the chosen existing stone(s) (`spentStoneIds`)
 * - Applies independent Wizard Tower upgrade (`targetTower`) OR shared Stone Wall / Relic / Pointer upgrade!
 */
export function applyChallengeModalReward(
  state: GameState,
  choice: ChallengeChoiceKind,
  targetTower: TowerSide,
  spentStoneIds: string[],
): boolean {
  const spent = consumeStonesByIds(state, spentStoneIds);
  const quality = computeStoneOfferingQuality(spent);
  const preview = getChallengeUpgradePreview(quality);
  const tower = state.towers[targetTower]?.unlocked
    ? state.towers[targetTower]
    : state.towers.center;

  if (choice === 'wizard-atk') {
    tower.upgrades.level += 1;
    tower.upgrades.bonusPower += preview.powerGain;
    tower.upgrades.spellPowerMult = Number(
      (tower.upgrades.spellPowerMult + 0.06 + quality * 0.035).toFixed(2),
    );
  } else if (choice === 'wizard-spd') {
    tower.upgrades.level += 1;
    tower.upgrades.fireRateBonus = Number(
      (tower.upgrades.fireRateBonus + preview.speedGainPct / 100).toFixed(2),
    );
    tower.upgrades.critBonus = Math.min(
      0.65,
      Number((tower.upgrades.critBonus + preview.critGainPct / 100).toFixed(2)),
    );
  } else if (choice === 'shared-wall') {
    state.wall.maxHp += preview.wallMaxHpGain;
    state.wall.hp = Math.min(state.wall.maxHp, state.wall.hp + preview.wallMaxHpGain + preview.wallShieldGain * 0.5);
    state.wall.shield = Math.min(state.wall.maxHp * 1.5, state.wall.shield + preview.wallShieldGain);
    state.wall.shieldRemaining = Math.max(state.wall.shieldRemaining, 35);
  } else if (choice === 'special') {
    if (tower.hex.pointerCount < 3 && quality >= 3) {
      tower.hex.pointerCount = (tower.hex.pointerCount + 1) as 2 | 3;
      tower.upgrades.level += 1;
    } else {
      const unowned = (Object.keys(RELIC_DEFS) as RelicId[]).filter(
        (r) => !state.relics.includes(r),
      );
      if (unowned.length > 0 && quality >= 3) {
        const pick = unowned[Math.floor(Math.random() * unowned.length)];
        state.relics.push(pick);
      } else {
        tower.upgrades.level += 1;
        tower.upgrades.bonusPower += Math.round(preview.powerGain * 1.25);
      }
    }
  }

  state.pendingChallengeIds.shift();
  if (state.pendingChallengeIds.length === 0 && state.phase === 'challenge-reward') {
    state.phase = 'playing';
  }
  return true;
}

/**
 * Shared challenge progress updater.
 * When a challenge completes, queues it in `pendingChallengeIds` and IMMEDIATELY opens
 * the Challenge Complete Modal if currently playing!
 */
export function markChallengeProgress(
  state: GameState,
  kind: ChallengeKind,
  amount = 1,
  element?: StoneType,
): void {
  for (const c of state.challenges) {
    if (c.completed || c.kind !== kind) continue;
    if (kind === 'kill-element' && c.element && c.element !== element) continue;
    c.progress = Math.min(c.target, c.progress + amount);
    if (c.progress >= c.target) {
      c.completed = true;
      c.claimed = true;
      state.score += 180;
      state.events.sfx.push('challenge-done');
      state.pendingChallengeIds.push(c.id);
      if (state.phase === 'playing') {
        state.phase = 'challenge-reward';
      }
    }
  }
}

function makeChallenge(
  state: GameState,
  tier: ChallengeTier,
  kind: ChallengeState['kind'],
  label: string,
  target: number,
  element?: StoneType,
): ChallengeState {
  state.nextId += 1;
  return {
    id: `ch-${state.nextId}`,
    tier,
    kind,
    element,
    label,
    progress: 0,
    target,
    completed: false,
    claimed: false,
  };
}

/**
 * Generates SAME-LEVEL balanced difficulty challenges across all waves!
 * - Campaign Waves 1–3: 1 balanced challenge per wave.
 * - Endless Mode: 2 equal-difficulty challenges refresh each wave.
 */
export function generateWaveChallenges(state: GameState): ChallengeState[] {
  const unlockedEl = ELEMENTAL_STONES.filter((s) => state.stoneUnlocks[s].unlocked);
  const pickEl = unlockedEl[Math.floor(Math.random() * unlockedEl.length)];

  if (!state.isEndless) {
    if (state.wave === 1) {
      return [makeChallenge(state, 'campaign', 'cast-stones', '⚡ ×6', 6)];
    }
    if (pickEl && state.wave === 2) {
      return [
        makeChallenge(
          state,
          'campaign',
          'kill-element',
          `${STONE_META[pickEl].symbol} ×4`,
          4,
          pickEl,
        ),
      ];
    }
    return [makeChallenge(state, 'campaign', 'merge-stones', '⇄ ×2', 2)];
  }

  // Endless Mode: 2 equal-difficulty challenges!
  const c1 = makeChallenge(state, 'campaign', 'cast-stones', '⚡ ×8', 8);
  const c2 =
    pickEl && state.wave % 2 === 0
      ? makeChallenge(state, 'campaign', 'kill-element', `${STONE_META[pickEl].symbol} ×5`, 5, pickEl)
      : makeChallenge(state, 'campaign', 'kill-elites', '👑 ×2', 2);

  return [c1, c2];
}

/** Legacy helper kept for compatibility. */
export function claimChallengeReward(
  state: GameState,
  challengeId: string,
  openRewardFn: (state: GameState) => void,
): boolean {
  const ch = state.challenges.find((c) => c.id === challengeId);
  if (!ch || !ch.completed) return false;
  ch.claimed = true;
  enqueueStone(state, makeStone(state, 'general', 1));
  openRewardFn(state);
  return true;
}
