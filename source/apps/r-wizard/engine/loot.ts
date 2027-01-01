/**
 * R Wizard v3.0 Loot, Item Selection, Stage Shop, Special Rooms & Wave Spawner.
 * Pure TypeScript — zero React or Three.js imports.
 */

import {
  BOSS_CLEAR_HEAL_PCT,
  ENDLESS_PUSH_CADENCE,
  ENDLESS_SCALING,
  FORGE_REPLACEMENT_CHOICES,
  FORMATION_MULTIPLIERS,
  ITEM_BUY_COST_BY_TIER,
  SHOP_ITEM_COUNT,
  SHOP_REROLL_BASE_COST,
  SPECIAL_ROOM_FORGE_COST,
  SPECIAL_ROOMS,
  STAGE_BASELINES,
  STAT_UPGRADE_SPECS,
  getBiomeForStage,
  getEnemiesByBiomeAndRank,
  getEnemyDef,
  getItemsByTier,
  getLuckTierOdds,
  getStageStatUpgradeCap,
  getStatUpgradeCost,
  getWaveTemplate,
} from '../registries';
import type {
  ActiveEnemyState,
  ActiveRunSave,
  BattleAnimationEvent,
  BiomeId,
  IntentType,
  ItemRarity,
  PendingItemSelectionState,
  PendingShopState,
  PendingSpecialRoomState,
  PushEncounterType,
  SelectionOption,
  ShopItemOffer,
  TradeOffer,
  WaveFormationType,
} from '../types';
import {
  computeWizardDerivedStats,
  makeUid,
  unlockNextTiles,
} from './grid';
import { nextRandom, pickOne, pickWeighted, randomInt, shuffleSeeded } from './rng';

/** Rolls `count` distinct item IDs using Overload rarity odds. */
function rollDistinctItemsByOdds(
  rngState: number,
  count: number,
  odds: Record<ItemRarity, number>,
  excludeIds: ReadonlySet<string> = new Set(),
  options?: { allowEternalPhoenix?: boolean },
): { itemIds: string[]; rngState: number } {
  const allowT5Phoenix = options?.allowEternalPhoenix ?? false;
  let s = rngState;
  const chosen: string[] = [];
  const entries = (Object.entries(odds) as [string, number][])
    .filter(([, w]) => w > 0)
    .map(([tier, weight]) => ({ item: Number(tier) as ItemRarity, weight }));

  let guard = 0;
  while (chosen.length < count && guard < 80) {
    guard++;
    const tPick = pickWeighted<ItemRarity>(s, entries);
    s = tPick.nextState;
    const pool = getItemsByTier(tPick.value)
      .filter((i) => !i.requiresUsedReviveT4 || allowT5Phoenix)
      .map((i) => i.id)
      .filter((id) => !chosen.includes(id) && !excludeIds.has(id));
    if (pool.length === 0) {
      // Fallback across any tier
      const anyPool = ([1, 2, 3, 4, 5] as ItemRarity[])
        .flatMap((t) => getItemsByTier(t))
        .filter((i) => !i.requiresUsedReviveT4 || allowT5Phoenix)
        .map((i) => i.id)
        .filter((id) => !chosen.includes(id) && !excludeIds.has(id));
      if (anyPool.length === 0) break;
      const pick = pickOne(s, anyPool);
      s = pick.nextState;
      chosen.push(pick.value);
      continue;
    }
    const pick = pickOne(s, pool);
    s = pick.nextState;
    chosen.push(pick.value);
  }
  return { itemIds: chosen, rngState: s };
}

/** Rolls 3 distinct Starter Draft options (mostly T1 at low starting Luck). */
export function rollStarterDraft(rngState: number): {
  options: string[];
  rngState: number;
} {
  const res = rollDistinctItemsByOdds(rngState, 3, {
    1: 80,
    2: 20,
    3: 0,
    4: 0,
    5: 0,
  });
  return { options: res.itemIds, rngState: res.rngState };
}

/**
 * Rolls the 1-of-3 (up to 5) Item Selection dialog for Overload or Wave Clear.
 * Uses `getLuckTierOdds(state.wizard.luck)` so starting low Luck reduces early high-tier odds.
 */
export function rollItemSelection(
  state: ActiveRunSave,
  source: 'overload' | 'wave_clear',
  extras?: {
    gridReward?: number;
    healsWizardPct?: number;
    stonesAwarded?: number;
  },
): {
  state: ActiveRunSave;
  selection: PendingItemSelectionState;
  events: BattleAnimationEvent[];
} {
  const events: BattleAnimationEvent[] = [];
  const derived = computeWizardDerivedStats(state.activeGrid, state.wizard);
  const odds = getLuckTierOdds(state.wizard.luck);
  const rolled = rollDistinctItemsByOdds(
    state.rngState,
    derived.draftChoiceCount,
    odds,
    new Set(),
    { allowEternalPhoenix: Boolean(state.usedReviveT4) },
  );
  let s = rolled.rngState;

  const options: SelectionOption[] = rolled.itemIds.map((itemId, idx) => {
    const r = randomInt(s, 0, 0xffffff);
    s = r.nextState;
    return {
      uid: `sel_${state.turn}_${idx}_${r.value.toString(16)}`,
      itemId,
      costStones: ITEM_BUY_COST_BY_TIER[
        (getItemsByTier(1).some((i) => i.id === itemId)
          ? 1
          : getItemsByTier(2).some((i) => i.id === itemId)
            ? 2
            : getItemsByTier(3).some((i) => i.id === itemId)
              ? 3
              : getItemsByTier(4).some((i) => i.id === itemId)
                ? 4
                : 5) as ItemRarity
      ],
      picked: false,
    };
  });

  // Unlock clockwise tiles if this wave clear grants grid expansion (+2 Mana Limit per extra slot!)
  let unlockedTileCount = state.unlockedTileCount;
  let unlockedCoords: import('../types').GridCoord1[] | undefined = undefined;
  let manaLimitBonus = 0;
  if (extras?.gridReward && extras.gridReward > 0) {
    const unlock = unlockNextTiles(unlockedTileCount, extras.gridReward);
    unlockedTileCount = unlock.newCount;
    unlockedCoords = unlock.unlockedCoords;
    if (unlockedCoords.length > 0) {
      manaLimitBonus = unlockedCoords.length * 2;
      events.push({
        type: 'grid_unlock',
        coords: unlockedCoords,
        totalUnlocked: unlockedTileCount,
      });
    }
  }

  let hp = state.wizard.hp;
  let healedHp = 0;
  if (extras?.healsWizardPct && extras.healsWizardPct > 0) {
    const amt = Math.round(state.wizard.maxHp * (extras.healsWizardPct / 100));
    const nextHp = Math.min(state.wizard.maxHp, hp + amt);
    healedHp = nextHp - hp;
    hp = nextHp;
    if (healedHp > 0) {
      events.push({ type: 'heal', target: 'wizard', amount: healedHp });
    }
  }

  const stonesAwarded = extras?.stonesAwarded ?? 0;
  if (stonesAwarded > 0) {
    events.push({ type: 'stone_gain', amount: stonesAwarded, reason: 'wave_clear' });
  }

  const freePicksRemaining = 1 + (derived.freeSecondDraftPick ? 1 : 0);
  const selection: PendingItemSelectionState = {
    source,
    options,
    freePicksRemaining: Math.min(freePicksRemaining, options.length),
    maxPicks: options.length,
    picksTaken: 0,
    gridTilesUnlocked: unlockedCoords?.length ?? 0,
    unlockedCoords,
    healedHp,
    stonesAwarded,
  };

  return {
    state: {
      ...state,
      rngState: s,
      unlockedTileCount,
      stones: state.stones + stonesAwarded,
      wizard: { ...state.wizard, hp, manaLimit: state.wizard.manaLimit + manaLimitBonus },
      pendingSelection: selection,
    },
    selection,
    events,
  };
}

/** Rolls a Stage Clear Shop event with items AND stage-scaled base stat upgrades. */
export function rollStageShop(
  state: ActiveRunSave,
  rerollCount = 0,
): { shop: PendingShopState; rngState: number } {
  const derived = computeWizardDerivedStats(state.activeGrid, state.wizard);
  const odds = getLuckTierOdds(state.wizard.luck + 8);
  const rolled = rollDistinctItemsByOdds(
    state.rngState,
    SHOP_ITEM_COUNT,
    odds,
    new Set(),
    { allowEternalPhoenix: Boolean(state.usedReviveT4) },
  );
  let s = rolled.rngState;
  const maxCap = getStageStatUpgradeCap(state.stage);

  // Shop prices scale up with Overload bar level (Lv.0 = x1.0, Lv.5 = x1.6, Lv.10 = x2.2)
  const overloadPriceMult = 1 + state.overloadCount * 0.12;

  const items: ShopItemOffer[] = rolled.itemIds.map((itemId, idx) => {
    const r = randomInt(s, 0, 0xffffff);
    s = r.nextState;
    const tier = getItemTierSafe(itemId);
    return {
      uid: `shop_${state.stage}_${rerollCount}_${idx}_${r.value.toString(16)}`,
      itemId,
      costStones: Math.round(ITEM_BUY_COST_BY_TIER[tier] * overloadPriceMult),
      bought: false,
    };
  });

  const shop: PendingShopState = {
    items,
    statOptions: STAT_UPGRADE_SPECS.map((spec) => {
      const used = state.wizard.statRoomUpgrades[spec.stat];
      return {
        stat: spec.stat,
        label: spec.label,
        amountLabel: spec.amountLabel,
        costStones: Math.round(getStatUpgradeCost(used) * overloadPriceMult),
        used,
        max: maxCap,
      };
    }),
    rerollCost: Math.round((SHOP_REROLL_BASE_COST + rerollCount * 5) * overloadPriceMult),
    rerollCount,
    freeFirstItemAvailable: rerollCount === 0 ? derived.freeFirstShopItem : false,
  };

  return { shop, rngState: s };
}

function getItemTierSafe(itemId: string): ItemRarity {
  for (const t of [1, 2, 3, 4, 5] as ItemRarity[]) {
    if (getItemsByTier(t).some((i) => i.id === itemId)) return t;
  }
  return 1;
}

/** Builds exact-number Balance Scales (stat trade) & Blood Pact (debuff altar) offers. */
export function buildSpecialTradeOffers(state: ActiveRunSave): {
  offers: TradeOffer[];
  rngState: number;
} {
  const w = state.wizard;
  const hpLoss50 = Math.max(1, Math.round(w.maxHp * 0.5));
  const powerLoss10 = Math.max(1, Math.round(w.basePower * 0.1));
  const manaGain10 = Math.max(2, Math.round(w.manaLimit * 0.1));
  const defLoss2 = Math.min(w.defence, 2);
  const powerGainTrade = 5;
  const hpLossTrade = Math.max(5, Math.round(w.maxHp * 0.2));
  const defGainTrade = 3;

  // Roll a rare/epic item for the Blood Pact 50% HP trade
  const pactRoll = rollDistinctItemsByOdds(state.rngState, 1, {
    1: 0,
    2: 0,
    3: 65,
    4: 30,
    5: 5,
  });
  const pactItemId = pactRoll.itemIds[0] ?? 'item_twin_flame_die';

  const offers: TradeOffer[] = [
    {
      id: 'trade_hp_to_def',
      kind: 'stat_trade',
      title: 'Iron Vow',
      costLabel: `-${hpLossTrade} Max HP`,
      rewardLabel: `+${defGainTrade} Defence`,
      detailLine: `Max HP ${w.maxHp} → ${Math.max(1, w.maxHp - hpLossTrade)} · Def ${w.defence} → ${w.defence + defGainTrade}`,
      used: false,
    },
    {
      id: 'trade_def_to_pwr',
      kind: 'stat_trade',
      title: 'Glass Edge',
      costLabel: `-${defLoss2} Defence`,
      rewardLabel: `+${powerGainTrade} Power`,
      detailLine: `Def ${w.defence} → ${Math.max(0, w.defence - defLoss2)} · Power ${w.basePower} → ${w.basePower + powerGainTrade}`,
      used: false,
    },
    {
      id: 'pact_hp_for_rare',
      kind: 'debuff_altar',
      title: 'Blood Relic Pact',
      costLabel: `-50% HP (-${hpLoss50} HP)`,
      rewardLabel: 'Rare+ Relic',
      detailLine: `HP ${w.hp} → ${Math.max(1, w.hp - hpLoss50)}`,
      rewardItemId: pactItemId,
      used: false,
    },
    {
      id: 'pact_power_for_mana',
      kind: 'debuff_altar',
      title: 'Siphon Conduit',
      costLabel: `-10% Power (-${powerLoss10} PWR)`,
      rewardLabel: `+10% Mana (+${manaGain10} Mana)`,
      detailLine: `Power ${w.basePower} → ${Math.max(1, w.basePower - powerLoss10)} · Mana ${w.manaLimit} → ${w.manaLimit + manaGain10}`,
      used: false,
    },
  ];

  return { offers, rngState: pactRoll.rngState };
}

/** Rolls a Boss / Endless Special Room (starts with Spinning Wheel — 1 room per visit!). */
export function rollSpecialRoom(state: ActiveRunSave): PendingSpecialRoomState {
  const maxCap = getStageStatUpgradeCap(state.stage);
  const { offers } = buildSpecialTradeOffers(state);
  return {
    availableRooms: SPECIAL_ROOMS.map((r) => r.id),
    activeRoom: null,
    wheelLandedRoomId: null,
    wheelSpinning: false,
    wheelResultIndex: null,
    statOptions: STAT_UPGRADE_SPECS.map((spec) => {
      const used = state.wizard.statRoomUpgrades[spec.stat];
      return {
        stat: spec.stat,
        label: spec.label,
        amountLabel: spec.amountLabel,
        costStones: getStatUpgradeCost(used),
        used,
        max: maxCap,
      };
    }),
    forgeCostStones: SPECIAL_ROOM_FORGE_COST,
    forgeUsed: false,
    tradeOffers: offers,
  };
}

/** Rolls 5 replacement item choices for Relic Forge (same or +1 tier). */
export function rollForgeReplacements(
  rngState: number,
  currentItemId: string,
): { choices: { uid: string; itemId: string }[]; rngState: number } {
  const curTier = getItemTierSafe(currentItemId);
  const nextTier = Math.min(5, curTier + 1) as ItemRarity;
  const exclude = new Set([currentItemId]);
  const odds: Record<ItemRarity, number> = { 1: 0, 2: 0, 3: 0, 4: 0, 5: 0 };
  odds[curTier] = curTier === nextTier ? 100 : 55;
  if (curTier !== nextTier) odds[nextTier] = 45;

  const rolled = rollDistinctItemsByOdds(rngState, FORGE_REPLACEMENT_CHOICES, odds, exclude);
  let s = rolled.rngState;
  const choices = rolled.itemIds.map((itemId, idx) => {
    const r = randomInt(s, 0, 0xffffff);
    s = r.nextState;
    return { uid: makeUid(`frg${idx}`, r.value, 0), itemId };
  });
  return { choices, rngState: s };
}

/** Computes initial intent & chargeRemaining for a newly spawned enemy. */
export function getInitialEnemyIntent(enemyId: string): {
  intent: IntentType;
  chargeRemaining: number;
} {
  const def = getEnemyDef(enemyId);
  if (!def) return { intent: 'attack', chargeRemaining: 0 };
  if (enemyId === 'enemy_ironbound_golem' || enemyId === 'enemy_eclipse_colossus') {
    return { intent: 'charging_ultra', chargeRemaining: def.chargeTurns ?? 2 };
  }
  return { intent: 'attack', chargeRemaining: 0 };
}

/** Calculates scaled HP / DMG / Ultra DMG for an enemy at `stage`. */
export function scaleEnemyStats(
  enemyId: string,
  stage: number,
  formationHpMod: number,
  formationDmgMod: number,
): { maxHp: number; dmg: number; ultraDmg: number } {
  const def = getEnemyDef(enemyId);
  if (!def) throw new Error(`Unknown enemy ID: ${enemyId}`);
  const baseStage = Math.min(3, Math.max(1, stage)) as 1 | 2 | 3;
  const baseline = STAGE_BASELINES[baseStage][def.rank];

  let endlessHpMult = 1;
  let endlessDmgMult = 1;
  if (stage > 3) {
    const L = stage - 3;
    const rules = ENDLESS_SCALING[def.rank];
    endlessHpMult = Math.pow(rules.hpBase, L);
    endlessDmgMult = Math.pow(rules.dmgBase, L);
  }

  return {
    maxHp: Math.max(1, Math.round(baseline.hp * def.hpMod * endlessHpMult * formationHpMod)),
    dmg: Math.max(1, Math.round(baseline.dmg * def.dmgMod * endlessDmgMult * formationDmgMod)),
    ultraDmg:
      baseline.ultraDmg > 0
        ? Math.max(
            1,
            Math.round(baseline.ultraDmg * (def.ultraDmgMod ?? 1) * endlessDmgMult * formationDmgMod),
          )
        : 0,
  };
}

/** Assigns balanced magic items to Elites (1 item) and Bosses (1–2 items). */
const ENEMY_EQUIP_POOL = [
  'item_fire_glove',
  'item_frost_charm',
  'item_spark_band',
  'item_stone_bracer',
  'item_ice_sword',
  'item_ember_ring',
] as const;

export function createActiveEnemy(
  enemyId: string,
  uid: string,
  stage: number,
  formationHpMod: number,
  formationDmgMod: number,
  isSummon = false,
): ActiveEnemyState {
  const def = getEnemyDef(enemyId);
  if (!def) throw new Error(`Unknown enemy ID: ${enemyId}`);
  const { maxHp, dmg, ultraDmg } = scaleEnemyStats(enemyId, stage, formationHpMod, formationDmgMod);
  const { intent, chargeRemaining } = getInitialEnemyIntent(enemyId);
  const shield = def.traits.includes('bulwark') ? Math.round(maxHp * 0.25) : 0;

  // Deterministic balanced item equips for Elites & Bosses
  const equippedItemIds: string[] = [];
  if (!isSummon && (def.rank === 'elite' || def.rank === 'boss')) {
    const hash = enemyId.split('').reduce((acc, ch) => acc + ch.charCodeAt(0), stage * 17);
    equippedItemIds.push(ENEMY_EQUIP_POOL[hash % ENEMY_EQUIP_POOL.length]!);
    if (def.rank === 'boss') {
      const second = ENEMY_EQUIP_POOL[(hash + 2) % ENEMY_EQUIP_POOL.length]!;
      if (!equippedItemIds.includes(second)) equippedItemIds.push(second);
    }
  }

  return {
    uid,
    enemyId,
    hp: maxHp,
    maxHp,
    shield,
    dmg,
    ultraDmg,
    intent,
    chargeRemaining,
    cycleIndex: 0,
    burnStacks: 0,
    burnTurns: 0,
    superBurnTurns: 0,
    superBurnDamage: 0,
    chillDelayApplied: 0,
    frozenTurns: 0,
    markedTurns: 0,
    enraged: false,
    isSummon,
    summonUsed: false,
    conductanceTurns: 0,
    allyDmgBuffTurns: 0,
    allyDmgBuffPct: 0,
    quickChargeActive: false,
    turnCounter: 0,
    equippedItemIds,
    boomCountdown: def.boomCountdown,
    boomPhase2Started: false,
    summonsCount: 0,
  };
}

/** Spawns the wave for (stage, push) using Stage 1–3 templates or Endless procedural cadence. */
export function spawnWaveForStagePush(
  rngState: number,
  stage: number,
  push: 1 | 2 | 3 | 4 | 5,
): {
  enemies: ActiveEnemyState[];
  encounterType: PushEncounterType;
  biome: BiomeId;
  gridReward: number;
  healsWizardPct: number;
  rngState: number;
} {
  let s = rngState;

  if (stage <= 3) {
    const tpl = getWaveTemplate(stage as 1 | 2 | 3, push);
    const mult = FORMATION_MULTIPLIERS[tpl.formation];
    const enemies: ActiveEnemyState[] = tpl.enemySlots.map((slot, idx) => {
      let chosenId: string;
      if (Array.isArray(slot)) {
        const pick = pickOne(s, slot);
        s = pick.nextState;
        chosenId = pick.value;
      } else {
        chosenId = slot;
      }
      const isPrimary = idx === 0;
      const r = randomInt(s, 0, 0xffffff);
      s = r.nextState;
      const uid = `foe_${stage}_${push}_${idx}_${r.value.toString(16)}`;
      return createActiveEnemy(
        chosenId,
        uid,
        stage,
        isPrimary ? mult.primaryHpMod : mult.secondaryHpMod,
        isPrimary ? mult.primaryDmgMod : mult.secondaryDmgMod,
        false,
      );
    });

    return {
      enemies,
      encounterType: tpl.encounterType,
      biome: tpl.biome,
      gridReward: tpl.gridReward,
      healsWizardPct: tpl.healsWizardPct ?? (tpl.encounterType === 'boss' ? BOSS_CLEAR_HEAL_PCT : 0),
      rngState: s,
    };
  }

  // Endless Stage 4+
  const biome = getBiomeForStage(stage);
  const encounterType = ENDLESS_PUSH_CADENCE[push - 1] ?? 'normal';
  const normals = getEnemiesByBiomeAndRank(biome, 'normal');
  const elites = getEnemiesByBiomeAndRank(biome, 'elite');
  const bosses = getEnemiesByBiomeAndRank(biome, 'boss');

  let formation: WaveFormationType = 'solo';
  let chosenIds: string[] = [];

  if (encounterType === 'boss') {
    formation = 'solo';
    chosenIds = [bosses[0]!.id];
  } else if (encounterType === 'elite') {
    formation = 'elite_escort';
    const ePick = pickOne(s, elites);
    s = ePick.nextState;
    const nPick = pickOne(s, normals);
    s = nPick.nextState;
    chosenIds = [ePick.value.id, nPick.value.id];
  } else {
    const roll = nextRandom(s);
    s = roll.nextState;
    if (roll.value < 0.5) {
      formation = 'duo_normals';
      const shuffled = shuffleSeeded(s, normals);
      s = shuffled.nextState;
      chosenIds = shuffled.value.slice(0, 2).map((e) => e.id);
    } else {
      formation = 'trio_normals';
      const shuffled = shuffleSeeded(s, normals);
      s = shuffled.nextState;
      chosenIds = shuffled.value.slice(0, 3).map((e) => e.id);
    }
  }

  const mult = FORMATION_MULTIPLIERS[formation];
  const enemies = chosenIds.map((id, idx) => {
    const isPrimary = idx === 0;
    const r = randomInt(s, 0, 0xffffff);
    s = r.nextState;
    const uid = `foe_${stage}_${push}_${idx}_${r.value.toString(16)}`;
    return createActiveEnemy(
      id,
      uid,
      stage,
      isPrimary ? mult.primaryHpMod : mult.secondaryHpMod,
      isPrimary ? mult.primaryDmgMod : mult.secondaryDmgMod,
      false,
    );
  });

  return {
    enemies,
    encounterType,
    biome,
    gridReward: 0,
    healsWizardPct: encounterType === 'boss' ? BOSS_CLEAR_HEAL_PCT : 0,
    rngState: s,
  };
}
