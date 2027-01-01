/**
 * Pure deterministic state transition reducer for R Wizard v3.0.
 * Zero React or Three.js imports.
 * Enforces Prep-only grid rearrangement, 2-step Spin -> Cast -> Tap-to-Release Specials,
 * Overload Bar -> Item Selection -> Prep -> Bonus Re-Spin, Wave Clear, Stage Shop & Special Rooms.
 */

import {
  INITIAL_UNLOCKED_TILES,
  MAX_WIZARD_LUCK,
  R_WIZARD_SCHEMA_VERSION,
  STAT_UPGRADE_SPECS,
  WIZARD_BASE_CRIT_CHANCE,
  WIZARD_BASE_DEFENCE,
  WIZARD_BASE_HP,
  WIZARD_BASE_LUCK,
  WIZARD_BASE_MANA_LIMIT,
  WIZARD_BASE_POWER,
  getItemDef,
  getOverloadThreshold,
  getStageStatUpgradeCap,
  getStatUpgradeCost,
} from '../registries';
import type {
  ActiveRunSave,
  BattleAnimationEvent,
  GridItemInstance,
  GridSlotRef,
  OverloadChoiceOption,
  PostPrepTarget,
  RWizardCompendium,
  RWizardRecords,
  RunPhase,
  SpecialRoomTypeId,
  StatRoomUpgrades,
} from '../types';
import { getLivingEnemies, resolveEnemyTurn, resolveV3Cast } from './combat';
import {
  autoArrangeGrid,
  cloneActiveGrid,
  cloneStandbyGrid,
  computeWizardDerivedStats,
  createEmptyActiveGrid,
  createEmptyStandbyGrid,
  createItemInstance,
  findOpenActiveSlot,
  findOpenStandbySlot,
  getItemAt,
  makeUid,
  moveOrStackItem,
  reforgeItem,
  salvageItem,
  syncWizardMaxHp,
} from './grid';
import {
  rollForgeReplacements,
  rollItemSelection,
  rollSpecialRoom,
  rollStageShop,
  rollStarterDraft,
  spawnWaveForStagePush,
} from './loot';
import { mergeCompendiumEntries } from './persistence';
import { randomInt } from './rng';
import { spinV3Reels } from './slotMachine';

export interface ReducerResult {
  state: ActiveRunSave;
  events: BattleAnimationEvent[];
  ok: boolean;
  error?: string;
}

export type RunAction =
  | { type: 'pickStarterDraft'; itemId: string }
  | { type: 'spinDrums' }
  | { type: 'selectTarget'; enemyUid: string | null }
  | { type: 'confirmCast'; targetUid?: string | null }
  | { type: 'releaseSpecial'; targetUid?: string | null }
  | { type: 'pickSelectionItem'; optionUid: string }
  | { type: 'finishItemSelection' }
  | { type: 'chooseOverloadReward'; choiceId: string }
  | { type: 'autoArrangeGrid' }
  | {
      type: 'restoreGrids';
      activeGrid: (GridItemInstance | null)[][];
      standbyGrid: (GridItemInstance | null)[];
    }
  | { type: 'moveOrStackItem'; from: GridSlotRef; to: GridSlotRef }
  | { type: 'reforgeItem'; ref: GridSlotRef }
  | { type: 'salvageItem'; ref: GridSlotRef }
  | { type: 'batchSalvageByUids'; uids: string[] }
  | { type: 'finishPrep' }
  | { type: 'buyShopItem'; offerUid: string }
  | { type: 'buyShopStat'; stat: keyof StatRoomUpgrades }
  | { type: 'rerollShop' }
  | { type: 'leaveShop' }
  | { type: 'switchSpecialRoom'; roomId: SpecialRoomTypeId }
  | { type: 'spinSpecialRoomWheel' }
  | { type: 'confirmSpecialRoom' }
  | { type: 'acceptTradeOffer'; offerId: string }
  | { type: 'useSpecialRoomStat'; stat: keyof StatRoomUpgrades }
  | { type: 'startSpecialRoomForge'; slot: GridSlotRef }
  | { type: 'chooseForgeReplacement'; choiceUid: string }
  | { type: 'leaveSpecialRoom' }
  | { type: 'enterEndless'; boostStat?: 'power' | 'maxHp' | 'defence' }
  | { type: 'abandonRun' };

/** Creates a brand-new seeded v3.0 run in `draft` phase (S1·P1). */
export function startNewRun(seed?: number): ActiveRunSave {
  const initialSeed = typeof seed === 'number' ? seed | 0 : (Date.now() ^ 0x5f3759df) | 0;
  const draft = rollStarterDraft(initialSeed);
  const wave = spawnWaveForStagePush(draft.rngState, 1, 1);

  return {
    schemaVersion: R_WIZARD_SCHEMA_VERSION,
    runId: `run_${(initialSeed >>> 0).toString(16)}`,
    rngState: wave.rngState,
    stage: 1,
    push: 1,
    turn: 1,
    phase: 'draft',
    unlockedTileCount: INITIAL_UNLOCKED_TILES,
    stones: 20,
    overloadCharge: 0,
    overloadThreshold: getOverloadThreshold(0),
    overloadCount: 0,
    bonusSpinPending: false,
    canArrangeGrid: false,
    triggeredRelicIds: [],
    wizard: {
      hp: WIZARD_BASE_HP,
      maxHp: WIZARD_BASE_HP,
      basePower: WIZARD_BASE_POWER,
      defence: WIZARD_BASE_DEFENCE,
      luck: WIZARD_BASE_LUCK,
      manaLimit: WIZARD_BASE_MANA_LIMIT,
      shield: 0,
      critChanceBonusTurn: 0,
      critDmgBonusTurn: 0,
      reflectPctTurn: 0,
      statRoomUpgrades: {
        power: 0,
        maxHp: 0,
        defence: 0,
        critChance: 0,
        luck: 0,
        manaLimit: 0,
      },
    },
    activeGrid: createEmptyActiveGrid(),
    standbyGrid: createEmptyStandbyGrid(),
    enemies: wave.enemies,
    slotState: null,
    pendingSelection: {
      source: 'starter',
      options: draft.options.map((itemId, idx) => ({
        uid: `start_${idx}_${itemId}`,
        itemId,
        costStones: 0,
        picked: false,
      })),
      freePicksRemaining: 1,
      maxPicks: 1,
      picksTaken: 0,
    },
    pendingShop: null,
    pendingSpecialRoom: null,
    pendingPostPrepTarget: 'battle',
    selectedTargetUid: wave.enemies[0]?.uid ?? null,
    highestSingleHitRun: 0,
    totalTurnsRun: 0,
    lastTurnSummary: 'Choose Your Magic',
    savedAt: new Date().toISOString(),
  };
}

/** Places a newly acquired item into first open Active tile (if unlocked), else Standby, else auto-salvages. */
function grantOwnedItem(state: ActiveRunSave, itemId: string): {
  state: ActiveRunSave;
  events: BattleAnimationEvent[];
  ok: boolean;
  error?: string;
} {
  const r = randomInt(state.rngState, 0, 0xffffff);
  const nextRng = r.nextState;
  const inst = createItemInstance(itemId, makeUid('it', r.value, state.turn));

  // Prefer Standby first if Active already has items so player decides placement (or uses Auto-Arrange),
  // except when Active is completely empty!
  const openStandby = findOpenStandbySlot(state.standbyGrid);
  const openActive = findOpenActiveSlot(state.activeGrid, state.unlockedTileCount);
  const activeCount = state.activeGrid.flat().filter(Boolean).length;

  if (activeCount === 0 && openActive) {
    const activeGrid = cloneActiveGrid(state.activeGrid);
    activeGrid[openActive[0]]![openActive[1]] = inst;
    const synced = syncWizardMaxHp({ ...state, rngState: nextRng, activeGrid }, true);
    return {
      state: synced,
      events: [{ type: 'item_event', action: 'gain', itemId, uid: inst.uid }],
      ok: true,
    };
  }
  if (openStandby !== null) {
    const standbyGrid = cloneStandbyGrid(state.standbyGrid);
    standbyGrid[openStandby] = inst;
    return {
      state: { ...state, rngState: nextRng, standbyGrid },
      events: [{ type: 'item_event', action: 'gain', itemId, uid: inst.uid }],
      ok: true,
    };
  }
  if (openActive) {
    const activeGrid = cloneActiveGrid(state.activeGrid);
    activeGrid[openActive[0]]![openActive[1]] = inst;
    const synced = syncWizardMaxHp({ ...state, rngState: nextRng, activeGrid }, true);
    return {
      state: synced,
      events: [{ type: 'item_event', action: 'gain', itemId, uid: inst.uid }],
      ok: true,
    };
  }
  return {
    state,
    events: [],
    ok: false,
    error: 'Both Active Grid and Standby are full — salvage an item first',
  };
}

/** Spawns the next wave after Prep / Shop / Special Room. */
function startNextWave(state: ActiveRunSave): ReducerResult {
  if (state.stage === 3 && state.push === 5) {
    return {
      state: {
        ...state,
        phase: 'victory_endless',
        canArrangeGrid: false,
        pendingShop: null,
        pendingSpecialRoom: null,
        pendingSelection: null,
        savedAt: new Date().toISOString(),
      },
      events: [{ type: 'banner', text: 'VICTORY!', tone: 'victory' }],
      ok: true,
    };
  }

  const nextStage = state.push === 5 ? state.stage + 1 : state.stage;
  const nextPush = (state.push === 5 ? 1 : state.push + 1) as 1 | 2 | 3 | 4 | 5;
  const wave = spawnWaveForStagePush(state.rngState, nextStage, nextPush);

  return {
    state: {
      ...state,
      rngState: wave.rngState,
      stage: nextStage,
      push: nextPush,
      phase: 'battle',
      canArrangeGrid: false,
      bonusSpinPending: false,
      pendingSelection: null,
      pendingShop: null,
      pendingSpecialRoom: null,
      pendingPostPrepTarget: 'battle',
      enemies: wave.enemies,
      slotState: null,
      selectedTargetUid: wave.enemies[0]?.uid ?? null,
      triggeredRelicIds: [],
      wizard: {
        ...state.wizard,
        shield: state.chaosOrb?.orbElement === 'earth' ? state.wizard.shield : 0,
        critChanceBonusTurn: 0,
        critDmgBonusTurn: 0,
        reflectPctTurn: 0,
      },
      lastTurnSummary: `S${nextStage}·P${nextPush} Ready`,
      savedAt: new Date().toISOString(),
    },
    events: [],
    ok: true,
  };
}

/** Completes player cast: checks Wave Clear, Overload Bar refill, or Enemy Turn. */
function executeAndFinalizeCast(state: ActiveRunSave, targetUid?: string | null): ReducerResult {
  const resolved = resolveV3Cast(state, targetUid);
  let curState: ActiveRunSave = {
    ...resolved.state,
    highestSingleHitRun: Math.max(state.highestSingleHitRun ?? 0, resolved.highestHit),
    totalTurnsRun: (state.totalTurnsRun ?? 0) + 1,
    triggeredRelicIds: resolved.triggeredRelicIds,
  };
  const events: BattleAnimationEvent[] = [...resolved.events];

  const livingAfterPlayer = getLivingEnemies(curState.enemies);

  // 1. WAVE CLEAR!
  if (livingAfterPlayer.length === 0) {
    const waveMeta = spawnWaveForStagePush(curState.rngState, curState.stage, curState.push);
    const isBoss = waveMeta.encounterType === 'boss';
    const isEndlessElite = curState.stage >= 4 && waveMeta.encounterType === 'elite';
    const stonesReward = isBoss ? 45 : waveMeta.encounterType === 'elite' ? 25 : 15;

    // Wave Clear Item Selection uses CURRENT overloadCount odds WITHOUT incrementing overloadThreshold!
    const selRes = rollItemSelection(curState, 'wave_clear', {
      gridReward: curState.stage <= 3 ? waveMeta.gridReward : 0,
      healsWizardPct: isBoss ? 20 : 0,
      stonesAwarded: stonesReward,
    });
    curState = selRes.state;
    events.push(...selRes.events);
    events.push({
      type: 'banner',
      text: isBoss ? `STAGE ${curState.stage} BOSS CLEARED!` : `WAVE CLEARED!`,
      tone: 'victory',
    });

    const postPrepTarget: PostPrepTarget = isBoss
      ? 'special_room'
      : isEndlessElite
        ? 'special_room'
        : 'next_wave';

    return {
      state: {
        ...curState,
        phase: 'item_select',
        canArrangeGrid: true,
        bonusSpinPending: false,
        pendingPostPrepTarget: postPrepTarget,
        lastTurnSummary: `Cleared S${curState.stage}·P${curState.push}`,
        savedAt: new Date().toISOString(),
      },
      events,
      ok: true,
    };
  }

  // 2. OVERLOAD BAR FULL -> Pop out 1-of-3 scaled Overload Reward (or enter a specific Special Room)!
  //    First 10 overloads are easier with gentler (~×1.2) scaling; Lv.11+ grant larger upgrades.
  if (curState.overloadCharge >= curState.overloadThreshold) {
    const remaining = Math.max(0, curState.overloadCharge - curState.overloadThreshold);
    const nextCount = curState.overloadCount + 1;
    const nextThreshold = getOverloadThreshold(nextCount);
    const tierScale = nextCount <= 10 ? 1 + nextCount * 0.04 : 1.4 + (nextCount - 10) * 0.25;

    const roomPool: { id: SpecialRoomTypeId; name: string; icon: string }[] = [
      { id: 'stat_shrine', name: 'Arcane Shrine', icon: '✨' },
      { id: 'relic_forge', name: 'Relic Forge', icon: '🔨' },
      { id: 'stat_trade', name: 'Balance Scales', icon: '⚖️' },
      { id: 'debuff_altar', name: 'Blood Pact', icon: '🩸' },
    ];
    const roomPick = randomInt(curState.rngState, 0, roomPool.length - 1);
    const pickedRoom = roomPool[roomPick.value] ?? roomPool[0]!;

    const manaGain = nextCount <= 10 ? 2 : Math.round(2 + (nextCount - 9) * 1);
    const maxHpPct = Math.round(12 * tierScale);
    const powerPct = Math.round(10 * tierScale);
    const defPct = Math.round(15 * tierScale);
    const luckGain = Math.round(4 * tierScale);

    const pool: OverloadChoiceOption[] = [
      {
        id: 'ovl_mana',
        kind: 'mana',
        title: `+${manaGain} Mana Limit`,
        subtitle: 'Equip higher-tier items on your active grid.',
        icon: '💧',
        value: manaGain,
      },
      {
        id: 'ovl_max_hp',
        kind: 'max_hp',
        title: `+${maxHpPct}% Max HP`,
        subtitle: `Increase Max HP by ${maxHpPct}% & heal gained HP.`,
        icon: '❤️',
        value: maxHpPct,
      },
      {
        id: 'ovl_power',
        kind: 'power',
        title: `+${powerPct}% Power`,
        subtitle: `Boost base Power by ${powerPct}% (scales with level).`,
        icon: '⚔️',
        value: powerPct,
      },
      {
        id: 'ovl_def_luck',
        kind: 'defence_luck',
        title: `+${defPct}% Def & +${luckGain} Luck`,
        subtitle: 'Boost Defence % & improve item drop odds.',
        icon: '🛡️',
        value: defPct,
        value2: luckGain,
      },
      {
        id: 'ovl_full_heal',
        kind: 'full_heal',
        title: 'Full Health',
        subtitle: 'Restore HP to 100% of Max HP.',
        icon: '💖',
      },
      {
        id: 'ovl_shield_50',
        kind: 'shield_50',
        title: '50% Shield',
        subtitle: `Gain +${Math.round(curState.wizard.maxHp * 0.5)} Shield (50% Max HP).`,
        icon: '🔰',
      },
      {
        id: 'ovl_room',
        kind: 'special_room',
        title: `Enter ${pickedRoom.name}`,
        subtitle: `Skip wheel and enter ${pickedRoom.name} directly!`,
        icon: pickedRoom.icon,
        specialRoomId: pickedRoom.id,
      },
    ];

    let rState = roomPick.nextState;
    const shuffled = [...pool];
    for (let i = shuffled.length - 1; i > 0; i--) {
      const r = randomInt(rState, 0, i);
      rState = r.nextState;
      const tmp = shuffled[i]!;
      shuffled[i] = shuffled[r.value]!;
      shuffled[r.value] = tmp;
    }
    const choices = shuffled.slice(0, 3);

    events.push({
      type: 'banner',
      text: `OVERLOAD LV.${nextCount}!`,
      tone: 'ultra',
      isUltraShowstopper: true,
    });

    return {
      state: {
        ...curState,
        rngState: rState,
        overloadCharge: remaining,
        overloadCount: nextCount,
        overloadThreshold: nextThreshold,
        bonusSpinPending: true,
        slotState: null,
        pendingSelection: null,
        pendingOverloadChoices: choices,
        phase: 'item_select',
        canArrangeGrid: true,
        pendingPostPrepTarget: 'battle',
        lastTurnSummary: `Overload Lv.${nextCount} — Choose 1 of 3!`,
        savedAt: new Date().toISOString(),
      },
      events,
      ok: true,
    };
  }

  // 3. BONUS SPIN skips enemy turn once; normal spins let surviving enemies attack
  if (curState.bonusSpinPending) {
    const nextLiving = getLivingEnemies(curState.enemies);
    return {
      state: {
        ...curState,
        turn: curState.turn + 1,
        phase: 'battle',
        canArrangeGrid: false,
        bonusSpinPending: false,
        slotState: null,
        selectedTargetUid:
          nextLiving.find((e) => e.uid === curState.selectedTargetUid)?.uid ??
          nextLiving[0]?.uid ??
          null,
        lastTurnSummary: `Bonus Re-Spin Complete!`,
        savedAt: new Date().toISOString(),
      },
      events,
      ok: true,
    };
  }

  // 4. ENEMY TURN (with flat Defence reduction & Super Burn ticks)
  const enemyTurn = resolveEnemyTurn(curState);
  curState = enemyTurn.state;
  events.push(...enemyTurn.events);

  if (curState.wizard.hp <= 0) {
    events.push({ type: 'banner', text: 'DEFEATED', tone: 'warning' });
    return {
      state: {
        ...curState,
        phase: 'game_over',
        canArrangeGrid: false,
        slotState: null,
        lastTurnSummary: `Defeated at S${curState.stage}·P${curState.push}`,
        savedAt: new Date().toISOString(),
      },
      events,
      ok: true,
    };
  }

  // Burn/Super Burn could finish off the wave during enemy turn
  if (getLivingEnemies(curState.enemies).length === 0) {
    const waveMeta = spawnWaveForStagePush(curState.rngState, curState.stage, curState.push);
    const isBoss = waveMeta.encounterType === 'boss';
    const selRes = rollItemSelection(curState, 'wave_clear', {
      gridReward: curState.stage <= 3 ? waveMeta.gridReward : 0,
      healsWizardPct: isBoss ? 20 : 0,
      stonesAwarded: isBoss ? 45 : 15,
    });
    events.push(...selRes.events);
    return {
      state: {
        ...selRes.state,
        phase: 'item_select',
        canArrangeGrid: true,
        pendingPostPrepTarget: isBoss ? 'special_room' : 'next_wave',
        savedAt: new Date().toISOString(),
      },
      events,
      ok: true,
    };
  }

  const nextLiving = getLivingEnemies(curState.enemies);
  return {
    state: {
      ...curState,
      turn: curState.turn + 1,
      phase: 'battle',
      canArrangeGrid: false,
      slotState: null,
      selectedTargetUid:
        nextLiving.find((e) => e.uid === curState.selectedTargetUid)?.uid ??
        nextLiving[0]?.uid ??
        null,
      lastTurnSummary: `Turn ${curState.turn + 1} · S${curState.stage}·P${curState.push}`,
      savedAt: new Date().toISOString(),
    },
    events,
    ok: true,
  };
}

/** Pure reducer handling all R Wizard v3.0 actions. */
export function reduceRunAction(state: ActiveRunSave, action: RunAction): ReducerResult {
  switch (action.type) {
    case 'pickStarterDraft': {
      if (state.phase !== 'draft' || !state.pendingSelection) {
        return { state, events: [], ok: false, error: 'Invalid starter draft state' };
      }
      const valid = state.pendingSelection.options.some((o) => o.itemId === action.itemId);
      if (!valid || !getItemDef(action.itemId)) {
        return { state, events: [], ok: false, error: 'Invalid starter item' };
      }
      const activeGrid = cloneActiveGrid(state.activeGrid);
      const inst = createItemInstance(action.itemId, makeUid('start', state.rngState, 0));
      activeGrid[2]![2] = inst;
      const synced = syncWizardMaxHp(
        {
          ...state,
          activeGrid,
          pendingSelection: null,
          phase: 'battle',
          canArrangeGrid: false,
          lastTurnSummary: `Equipped ${getItemDef(action.itemId)!.name}!`,
          savedAt: new Date().toISOString(),
        },
        true,
      );
      return {
        state: synced,
        events: [{ type: 'item_event', action: 'gain', itemId: inst.itemId, uid: inst.uid }],
        ok: true,
      };
    }

    case 'spinDrums': {
      if (state.phase !== 'battle') {
        return { state, events: [], ok: false, error: 'Cannot spin right now' };
      }
      const spun = spinV3Reels(state);
      return {
        state: {
          ...state,
          rngState: spun.rngState,
          slotState: spun.slotState,
          // Specials go straight to the glowing tap-to-release screen — no extra button click!
          phase: spun.slotState.requiresManualRelease ? 'await_release' : 'await_cast',
          canArrangeGrid: false,
          triggeredRelicIds: [],
          lastSpinSummary: spun.slotState.estimatedPreviewText,
          savedAt: new Date().toISOString(),
        },
        events: [],
        ok: true,
      };
    }

    case 'selectTarget': {
      if (action.enemyUid !== null) {
        const exists = state.enemies.some((e) => e.uid === action.enemyUid && e.hp > 0);
        if (!exists) return { state, events: [], ok: false, error: 'Target is not living' };
      }
      return {
        state: { ...state, selectedTargetUid: action.enemyUid, savedAt: new Date().toISOString() },
        events: [],
        ok: true,
      };
    }

    case 'confirmCast': {
      if (state.phase !== 'await_cast' || !state.slotState) {
        return { state, events: [], ok: false, error: 'Spin first before casting' };
      }
      const targetUid = action.targetUid ?? state.selectedTargetUid ?? null;
      // High Combo / Special / Rare / Ultra / Chaos ALWAYS pauses for glowing tap-to-release prompt!
      if (state.slotState.requiresManualRelease) {
        return {
          state: {
            ...state,
            selectedTargetUid: targetUid,
            phase: 'await_release',
            savedAt: new Date().toISOString(),
          },
          events: [],
          ok: true,
        };
      }
      return executeAndFinalizeCast({ ...state, selectedTargetUid: targetUid }, targetUid);
    }

    case 'releaseSpecial': {
      if (state.phase !== 'await_release' || !state.slotState) {
        return { state, events: [], ok: false, error: 'No special spell ready to release' };
      }
      const targetUid = action.targetUid ?? state.selectedTargetUid ?? null;
      return executeAndFinalizeCast({ ...state, selectedTargetUid: targetUid }, targetUid);
    }

    case 'pickSelectionItem': {
      if (state.phase !== 'item_select' || !state.pendingSelection) {
        return { state, events: [], ok: false, error: 'No active item selection' };
      }
      const sel = state.pendingSelection;
      const opt = sel.options.find((o) => o.uid === action.optionUid);
      if (!opt || opt.picked) {
        return { state, events: [], ok: false, error: 'Item already picked or invalid' };
      }
      const isFree = sel.freePicksRemaining > 0;
      const price = isFree ? 0 : opt.costStones;
      if (state.stones < price) {
        return { state, events: [], ok: false, error: `Need ${price} Stones` };
      }

      const granted = grantOwnedItem(state, opt.itemId);
      if (!granted.ok) {
        return { state, events: [], ok: false, error: granted.error };
      }

      const nextSel = {
        ...sel,
        options: sel.options.map((o) => (o.uid === opt.uid ? { ...o, picked: true } : o)),
        freePicksRemaining: isFree ? sel.freePicksRemaining - 1 : sel.freePicksRemaining,
        picksTaken: sel.picksTaken + 1,
      };

      return {
        state: {
          ...granted.state,
          stones: granted.state.stones - price,
          pendingSelection: nextSel,
          savedAt: new Date().toISOString(),
        },
        events: granted.events,
        ok: true,
      };
    }

    case 'finishItemSelection': {
      if (state.phase !== 'item_select' || !state.pendingSelection) {
        return { state, events: [], ok: false, error: 'No active item selection' };
      }
      const hasOpenSlot =
        findOpenActiveSlot(state.activeGrid, state.unlockedTileCount) !== null ||
        findOpenStandbySlot(state.standbyGrid) !== null;
      if (
        hasOpenSlot &&
        state.pendingSelection.picksTaken < 1 &&
        state.pendingSelection.freePicksRemaining > 0
      ) {
        return { state, events: [], ok: false, error: 'Pick at least 1 free item first' };
      }
      return {
        state: {
          ...state,
          pendingSelection: null,
          phase: 'prep',
          canArrangeGrid: true,
          savedAt: new Date().toISOString(),
        },
        events: [],
        ok: true,
      };
    }

    case 'chooseOverloadReward': {
      const choices = state.pendingOverloadChoices;
      if (!choices || choices.length === 0) {
        return { state, events: [], ok: false, error: 'No overload choices pending' };
      }
      const picked = choices.find((c) => c.id === action.choiceId);
      if (!picked) {
        return { state, events: [], ok: false, error: 'Invalid overload choice' };
      }

      if (picked.kind === 'special_room' && picked.specialRoomId) {
        const room = rollSpecialRoom(state);
        return {
          state: {
            ...state,
            pendingOverloadChoices: null,
            phase: 'special_room',
            canArrangeGrid: true,
            pendingSpecialRoom: {
              ...room,
              wheelLandedRoomId: picked.specialRoomId,
              activeRoom: picked.specialRoomId,
            },
            savedAt: new Date().toISOString(),
          },
          events: [],
          ok: true,
        };
      }

      const nextWizard = { ...state.wizard };
      if (picked.kind === 'mana') {
        nextWizard.manaLimit += picked.value ?? 2;
      } else if (picked.kind === 'max_hp') {
        const pct = picked.value ?? 12;
        const gain = Math.max(10, Math.round(nextWizard.maxHp * (pct / 100)));
        nextWizard.maxHp += gain;
        nextWizard.hp = Math.min(nextWizard.maxHp, nextWizard.hp + gain);
      } else if (picked.kind === 'power') {
        const pct = picked.value ?? 10;
        const gain = Math.max(2, Math.round(nextWizard.basePower * (pct / 100)));
        nextWizard.basePower += gain;
      } else if (picked.kind === 'defence_luck') {
        const pct = picked.value ?? 15;
        const defGain = Math.max(1, Math.round(Math.max(5, nextWizard.defence) * (pct / 100)));
        nextWizard.defence += defGain;
        nextWizard.luck = Math.min(MAX_WIZARD_LUCK, nextWizard.luck + (picked.value2 ?? 4));
      } else if (picked.kind === 'full_heal') {
        nextWizard.hp = nextWizard.maxHp;
      } else if (picked.kind === 'shield_50') {
        nextWizard.shield += Math.round(nextWizard.maxHp * 0.5);
      }

      return {
        state: {
          ...state,
          wizard: nextWizard,
          pendingOverloadChoices: null,
          phase: 'battle',
          canArrangeGrid: false,
          lastTurnSummary: `Overload: ${picked.title}`,
          savedAt: new Date().toISOString(),
        },
        events: [],
        ok: true,
      };
    }

    case 'autoArrangeGrid': {
      if (!state.canArrangeGrid) {
        return {
          state,
          events: [],
          ok: false,
          error: 'Items can only be arranged when gaining new items',
        };
      }
      const res = autoArrangeGrid(state);
      return {
        state: { ...res.state, savedAt: new Date().toISOString() },
        events: res.events,
        ok: res.ok,
      };
    }

    case 'restoreGrids': {
      if (!state.canArrangeGrid) {
        return {
          state,
          events: [],
          ok: false,
          error: 'Items can only be arranged when gaining new items',
        };
      }
      const synced = syncWizardMaxHp(
        {
          ...state,
          activeGrid: cloneActiveGrid(action.activeGrid),
          standbyGrid: cloneStandbyGrid(action.standbyGrid),
          savedAt: new Date().toISOString(),
        },
        false,
      );
      return {
        state: synced,
        events: [],
        ok: true,
      };
    }

    case 'moveOrStackItem': {
      if (!state.canArrangeGrid) {
        return {
          state,
          events: [],
          ok: false,
          error: 'Items can only be arranged when gaining new items',
        };
      }
      const res = moveOrStackItem(state, action.from, action.to);
      return {
        state: res.ok ? { ...res.state, savedAt: new Date().toISOString() } : res.state,
        events: res.events,
        ok: res.ok,
        error: res.error,
      };
    }

    case 'reforgeItem': {
      if (!state.canArrangeGrid) {
        return {
          state,
          events: [],
          ok: false,
          error: 'Reforge is only available during Prep',
        };
      }
      const res = reforgeItem(state, action.ref);
      return {
        state: res.ok ? { ...res.state, savedAt: new Date().toISOString() } : res.state,
        events: res.events,
        ok: res.ok,
        error: res.error,
      };
    }

    case 'salvageItem': {
      if (!state.canArrangeGrid) {
        return {
          state,
          events: [],
          ok: false,
          error: 'Salvage is only available during Prep',
        };
      }
      const res = salvageItem(state, action.ref);
      return {
        state: res.ok ? { ...res.state, savedAt: new Date().toISOString() } : res.state,
        events: res.events,
        ok: res.ok,
        error: res.error,
      };
    }

    case 'batchSalvageByUids': {
      if (!state.canArrangeGrid) {
        return { state, events: [], ok: false, error: 'Salvage is only available during Prep' };
      }
      const targetSet = new Set(action.uids);
      const activeGrid = cloneActiveGrid(state.activeGrid);
      const standbyGrid = cloneStandbyGrid(state.standbyGrid);
      let gained = 0;
      const events: BattleAnimationEvent[] = [];

      for (let r = 0; r < activeGrid.length; r++) {
        for (let c = 0; c < activeGrid[r]!.length; c++) {
          const it = activeGrid[r]![c];
          if (it && targetSet.has(it.uid)) {
            const def = getItemDef(it.itemId);
            gained += (def?.salvageValue ?? 0) * it.stacks;
            events.push({ type: 'item_event', action: 'salvage', itemId: it.itemId, uid: it.uid });
            activeGrid[r]![c] = null;
          }
        }
      }
      for (let i = 0; i < standbyGrid.length; i++) {
        const it = standbyGrid[i];
        if (it && targetSet.has(it.uid)) {
          const def = getItemDef(it.itemId);
          gained += (def?.salvageValue ?? 0) * it.stacks;
          events.push({ type: 'item_event', action: 'salvage', itemId: it.itemId, uid: it.uid });
          standbyGrid[i] = null;
        }
      }
      if (gained > 0) events.push({ type: 'stone_gain', amount: gained, reason: 'batch_salvage' });
      const synced = syncWizardMaxHp(
        { ...state, activeGrid, standbyGrid, stones: state.stones + gained, savedAt: new Date().toISOString() },
        false,
      );
      return { state: synced, events, ok: true };
    }

    case 'finishPrep': {
      if (state.phase !== 'prep') {
        return { state, events: [], ok: false, error: 'Not in Prep phase' };
      }
      const derivedCheck = computeWizardDerivedStats(state.activeGrid, state.wizard);
      if (derivedCheck.manaUsed > derivedCheck.manaLimit) {
        return {
          state,
          events: [],
          ok: false,
          error: `Mana Limit exceeded (${derivedCheck.manaUsed}/${derivedCheck.manaLimit}) — move or sell items`,
        };
      }
      const target = state.pendingPostPrepTarget;
      if (target === 'battle') {
        return {
          state: {
            ...state,
            phase: 'battle',
            canArrangeGrid: false,
            slotState: null,
            lastTurnSummary: state.bonusSpinPending
              ? 'Bonus Re-Spin Ready!'
              : `Turn ${state.turn}`,
            savedAt: new Date().toISOString(),
          },
          events: [],
          ok: true,
        };
      }
      if (target === 'special_room') {
        return {
          state: {
            ...state,
            phase: 'special_room',
            canArrangeGrid: true,
            pendingSpecialRoom: rollSpecialRoom(state),
            savedAt: new Date().toISOString(),
          },
          events: [],
          ok: true,
        };
      }
      if (target === 'shop') {
        const shopRoll = rollStageShop(state, 0);
        return {
          state: {
            ...state,
            rngState: shopRoll.rngState,
            phase: 'shop',
            canArrangeGrid: true,
            pendingShop: shopRoll.shop,
            savedAt: new Date().toISOString(),
          },
          events: [],
          ok: true,
        };
      }
      if (target === 'victory_endless') {
        return {
          state: {
            ...state,
            phase: 'victory_endless',
            canArrangeGrid: false,
            savedAt: new Date().toISOString(),
          },
          events: [{ type: 'banner', text: 'VICTORY!', tone: 'victory' }],
          ok: true,
        };
      }
      return startNextWave(state);
    }

    case 'buyShopItem': {
      if (state.phase !== 'shop' || !state.pendingShop) {
        return { state, events: [], ok: false, error: 'Shop is not open' };
      }
      const shop = state.pendingShop;
      const offer = shop.items.find((o) => o.uid === action.offerUid);
      if (!offer || offer.bought) {
        return { state, events: [], ok: false, error: 'Item already purchased' };
      }
      const isFree = shop.freeFirstItemAvailable;
      const cost = isFree ? 0 : offer.costStones;
      if (state.stones < cost) {
        return { state, events: [], ok: false, error: `Need ${cost} Stones` };
      }
      const granted = grantOwnedItem(state, offer.itemId);
      if (!granted.ok) return { state, events: [], ok: false, error: granted.error };

      return {
        state: {
          ...granted.state,
          stones: granted.state.stones - cost,
          pendingShop: {
            ...shop,
            freeFirstItemAvailable: false,
            items: shop.items.map((o) => (o.uid === offer.uid ? { ...o, bought: true } : o)),
          },
          savedAt: new Date().toISOString(),
        },
        events: granted.events,
        ok: true,
      };
    }

    case 'buyShopStat': {
      if (state.phase !== 'shop' || !state.pendingShop) {
        return { state, events: [], ok: false, error: 'Shop is not open' };
      }
      const spec = STAT_UPGRADE_SPECS.find((s) => s.stat === action.stat);
      if (!spec) return { state, events: [], ok: false, error: 'Invalid stat' };
      const maxCap = getStageStatUpgradeCap(state.stage);
      const used = state.wizard.statRoomUpgrades[action.stat];
      const cost = getStatUpgradeCost(used);
      if (used >= maxCap) {
        return { state, events: [], ok: false, error: `${spec.label} is maxed (${used}/${maxCap})` };
      }
      if (state.stones < cost) {
        return { state, events: [], ok: false, error: `Need ${cost} Stones` };
      }

      const nextUpgrades: StatRoomUpgrades = {
        ...state.wizard.statRoomUpgrades,
        [action.stat]: used + 1,
      };
      const nextWizard = { ...state.wizard, statRoomUpgrades: nextUpgrades };
      if (action.stat === 'power') {
        nextWizard.basePower += Math.max(2, Math.round(nextWizard.basePower * (spec.amount / 100)));
      }
      if (action.stat === 'defence') {
        nextWizard.defence += Math.max(1, Math.round(Math.max(5, nextWizard.defence) * (spec.amount / 100)));
      }
      if (action.stat === 'manaLimit') nextWizard.manaLimit += spec.amount;
      if (action.stat === 'luck') {
        nextWizard.luck = Math.min(MAX_WIZARD_LUCK, nextWizard.luck + spec.amount);
      }

      const synced = syncWizardMaxHp(
        {
          ...state,
          stones: state.stones - cost,
          wizard: nextWizard,
          pendingShop: {
            ...state.pendingShop,
            statOptions: state.pendingShop.statOptions.map((o) =>
              o.stat === action.stat
                ? { ...o, used: used + 1, max: maxCap, costStones: getStatUpgradeCost(used + 1) }
                : o,
            ),
          },
          savedAt: new Date().toISOString(),
        },
        true,
      );
      return { state: synced, events: [], ok: true };
    }

    case 'rerollShop': {
      if (state.phase !== 'shop' || !state.pendingShop) {
        return { state, events: [], ok: false, error: 'Shop is not open' };
      }
      const shop = state.pendingShop;
      if (state.stones < shop.rerollCost) {
        return { state, events: [], ok: false, error: `Need ${shop.rerollCost} Stones to reroll` };
      }
      const nextShop = rollStageShop(state, shop.rerollCount + 1);
      return {
        state: {
          ...state,
          rngState: nextShop.rngState,
          stones: state.stones - shop.rerollCost,
          pendingShop: {
            ...nextShop.shop,
            freeFirstItemAvailable: shop.freeFirstItemAvailable,
          },
          savedAt: new Date().toISOString(),
        },
        events: [],
        ok: true,
      };
    }

    case 'leaveShop': {
      if (state.phase !== 'shop') {
        return { state, events: [], ok: false, error: 'Not in shop' };
      }
      const isStageBossEnd = state.stage === 3 && state.push === 5;
      return {
        state: {
          ...state,
          pendingShop: null,
          phase: 'prep',
          canArrangeGrid: true,
          pendingPostPrepTarget: isStageBossEnd ? 'victory_endless' : 'next_wave',
          savedAt: new Date().toISOString(),
        },
        events: [],
        ok: true,
      };
    }

    case 'switchSpecialRoom': {
      if (state.phase !== 'special_room' || !state.pendingSpecialRoom) {
        return { state, events: [], ok: false, error: 'No special room open' };
      }
      return {
        state: {
          ...state,
          pendingSpecialRoom: { ...state.pendingSpecialRoom, activeRoom: action.roomId },
        },
        events: [],
        ok: true,
      };
    }

    case 'spinSpecialRoomWheel': {
      if (state.phase !== 'special_room' || !state.pendingSpecialRoom) {
        return { state, events: [], ok: false, error: 'No special room open' };
      }
      const room = state.pendingSpecialRoom;
      if (room.activeRoom !== null || room.wheelLandedRoomId) {
        return { state, events: [], ok: false, error: 'Wheel already spun' };
      }
      const r = randomInt(state.rngState, 0, room.availableRooms.length - 1);
      const chosenId = room.availableRooms[r.value] ?? 'stat_shrine';
      return {
        state: {
          ...state,
          rngState: r.nextState,
          pendingSpecialRoom: {
            ...room,
            wheelResultIndex: r.value,
            wheelLandedRoomId: chosenId,
            wheelSpinning: false,
            // Wait for user to tap the diagram to ENTER or SKIP!
            activeRoom: null,
          },
          savedAt: new Date().toISOString(),
        },
        events: [],
        ok: true,
      };
    }

    case 'confirmSpecialRoom': {
      if (state.phase !== 'special_room' || !state.pendingSpecialRoom) {
        return { state, events: [], ok: false, error: 'No special room open' };
      }
      const room = state.pendingSpecialRoom;
      if (!room.wheelLandedRoomId) {
        return { state, events: [], ok: false, error: 'Spin the wheel first' };
      }
      return {
        state: {
          ...state,
          pendingSpecialRoom: {
            ...room,
            activeRoom: room.wheelLandedRoomId,
          },
          savedAt: new Date().toISOString(),
        },
        events: [],
        ok: true,
      };
    }

    case 'acceptTradeOffer': {
      if (state.phase !== 'special_room' || !state.pendingSpecialRoom) {
        return { state, events: [], ok: false, error: 'No special room open' };
      }
      const room = state.pendingSpecialRoom;
      const offer = room.tradeOffers.find((o) => o.id === action.offerId);
      if (!offer || offer.used) {
        return { state, events: [], ok: false, error: 'Trade unavailable' };
      }

      let nextState = state;
      const events: BattleAnimationEvent[] = [];

      if (offer.id === 'trade_hp_to_def') {
        const loss = Math.max(5, Math.round(state.wizard.maxHp * 0.2));
        const nextHp = Math.max(1, state.wizard.hp - loss);
        nextState = {
          ...nextState,
          wizard: {
            ...nextState.wizard,
            maxHp: Math.max(1, nextState.wizard.maxHp - loss),
            hp: nextHp,
            defence: nextState.wizard.defence + 3,
          },
        };
      } else if (offer.id === 'trade_def_to_pwr') {
        const loss = Math.min(state.wizard.defence, 2);
        nextState = {
          ...nextState,
          wizard: {
            ...nextState.wizard,
            defence: Math.max(0, nextState.wizard.defence - loss),
            basePower: nextState.wizard.basePower + 5,
          },
        };
      } else if (offer.id === 'pact_hp_for_rare' && offer.rewardItemId) {
        const loss = Math.max(1, Math.round(state.wizard.hp * 0.5));
        const granted = grantOwnedItem(nextState, offer.rewardItemId);
        if (!granted.ok) return { state, events: [], ok: false, error: granted.error };
        nextState = {
          ...granted.state,
          wizard: {
            ...granted.state.wizard,
            hp: Math.max(1, granted.state.wizard.hp - loss),
          },
        };
        events.push(...granted.events);
      } else if (offer.id === 'pact_power_for_mana') {
        const loss = Math.max(1, Math.round(state.wizard.basePower * 0.1));
        const gain = Math.max(2, Math.round(state.wizard.manaLimit * 0.1));
        nextState = {
          ...nextState,
          wizard: {
            ...nextState.wizard,
            basePower: Math.max(1, nextState.wizard.basePower - loss),
            manaLimit: nextState.wizard.manaLimit + gain,
          },
        };
      }

      return {
        state: {
          ...nextState,
          pendingSpecialRoom: {
            ...room,
            tradeOffers: room.tradeOffers.map((o) =>
              o.id === offer.id ? { ...o, used: true } : o,
            ),
          },
          savedAt: new Date().toISOString(),
        },
        events,
        ok: true,
      };
    }

    case 'useSpecialRoomStat': {
      if (state.phase !== 'special_room' || !state.pendingSpecialRoom) {
        return { state, events: [], ok: false, error: 'No special room open' };
      }
      const spec = STAT_UPGRADE_SPECS.find((s) => s.stat === action.stat);
      if (!spec) return { state, events: [], ok: false, error: 'Invalid stat' };
      const maxCap = getStageStatUpgradeCap(state.stage);
      const used = state.wizard.statRoomUpgrades[action.stat];
      const cost = getStatUpgradeCost(used);
      if (used >= maxCap) {
        return { state, events: [], ok: false, error: `${spec.label} is already maxed (${used}/${maxCap})` };
      }
      if (state.stones < cost) {
        return { state, events: [], ok: false, error: `Need ${cost} Stones` };
      }

      const nextUpgrades: StatRoomUpgrades = {
        ...state.wizard.statRoomUpgrades,
        [action.stat]: used + 1,
      };
      const nextWizard = { ...state.wizard, statRoomUpgrades: nextUpgrades };
      if (action.stat === 'power') {
        nextWizard.basePower += Math.max(2, Math.round(nextWizard.basePower * (spec.amount / 100)));
      }
      if (action.stat === 'defence') {
        nextWizard.defence += Math.max(1, Math.round(Math.max(5, nextWizard.defence) * (spec.amount / 100)));
      }
      if (action.stat === 'manaLimit') nextWizard.manaLimit += spec.amount;
      if (action.stat === 'luck') {
        nextWizard.luck = Math.min(MAX_WIZARD_LUCK, nextWizard.luck + spec.amount);
      }

      const synced = syncWizardMaxHp(
        {
          ...state,
          stones: state.stones - cost,
          wizard: nextWizard,
          pendingSpecialRoom: {
            ...state.pendingSpecialRoom,
            statOptions: state.pendingSpecialRoom.statOptions.map((o) =>
              o.stat === action.stat
                ? { ...o, used: used + 1, max: maxCap, costStones: getStatUpgradeCost(used + 1) }
                : o,
            ),
          },
          savedAt: new Date().toISOString(),
        },
        true,
      );
      void WIZARD_BASE_CRIT_CHANCE;
      return { state: synced, events: [], ok: true };
    }

    case 'startSpecialRoomForge': {
      if (state.phase !== 'special_room' || !state.pendingSpecialRoom) {
        return { state, events: [], ok: false, error: 'No special room open' };
      }
      const room = state.pendingSpecialRoom;
      if (room.forgeUsed) {
        return { state, events: [], ok: false, error: 'Relic Forge already used here' };
      }
      if (state.stones < room.forgeCostStones) {
        return { state, events: [], ok: false, error: `Need ${room.forgeCostStones} Stones` };
      }
      const item = getItemAt(state, action.slot);
      if (!item) return { state, events: [], ok: false, error: 'Empty slot' };

      const rolled = rollForgeReplacements(state.rngState, item.itemId);
      return {
        state: {
          ...state,
          rngState: rolled.rngState,
          stones: state.stones - room.forgeCostStones,
          pendingSpecialRoom: {
            ...room,
            forgeUsed: true,
            replacingSlot: action.slot,
            forgeChoices: rolled.choices,
          },
          savedAt: new Date().toISOString(),
        },
        events: [],
        ok: true,
      };
    }

    case 'chooseForgeReplacement': {
      if (state.phase !== 'special_room' || !state.pendingSpecialRoom) {
        return { state, events: [], ok: false, error: 'No special room open' };
      }
      const room = state.pendingSpecialRoom;
      if (!room.replacingSlot || !room.forgeChoices) {
        return { state, events: [], ok: false, error: 'No pending replacement' };
      }
      const choice = room.forgeChoices.find((c) => c.uid === action.choiceUid);
      if (!choice) return { state, events: [], ok: false, error: 'Invalid replacement choice' };

      const activeGrid = cloneActiveGrid(state.activeGrid);
      const standbyGrid = cloneStandbyGrid(state.standbyGrid);
      const newInst = createItemInstance(choice.itemId, makeUid('frg', state.rngState, state.turn));
      if (room.replacingSlot.zone === 'active') {
        activeGrid[room.replacingSlot.row]![room.replacingSlot.col] = newInst;
      } else {
        standbyGrid[room.replacingSlot.index] = newInst;
      }

      const synced = syncWizardMaxHp(
        {
          ...state,
          activeGrid,
          standbyGrid,
          pendingSpecialRoom: {
            ...room,
            replacingSlot: undefined,
            forgeChoices: undefined,
          },
          savedAt: new Date().toISOString(),
        },
        true,
      );
      return {
        state: synced,
        events: [{ type: 'item_event', action: 'replace', itemId: choice.itemId, uid: newInst.uid }],
        ok: true,
      };
    }

    case 'leaveSpecialRoom': {
      if (state.phase !== 'special_room') {
        return { state, events: [], ok: false, error: 'Not in special room' };
      }
      const isStageBossEnd = state.stage === 3 && state.push === 5;
      if (isStageBossEnd) {
        return {
          state: {
            ...state,
            pendingSpecialRoom: null,
            phase: 'victory_endless',
            canArrangeGrid: false,
            savedAt: new Date().toISOString(),
          },
          events: [{ type: 'banner', text: 'VICTORY!', tone: 'victory' }],
          ok: true,
        };
      }
      return startNextWave({
        ...state,
        pendingSpecialRoom: null,
      });
    }

    case 'enterEndless': {
      if (state.phase !== 'victory_endless') {
        return { state, events: [], ok: false, error: 'Not in victory_endless phase' };
      }
      const boostStat = action.boostStat ?? 'power';
      const powerMult = boostStat === 'power' ? 1.5 : 1.2;
      const hpMult = boostStat === 'maxHp' ? 1.5 : 1.2;
      const defMult = boostStat === 'defence' ? 1.5 : 1.2;
      const nextMaxHp = Math.max(1, Math.round(state.wizard.maxHp * hpMult));
      const nextBasePower = Math.max(1, Math.round(state.wizard.basePower * powerMult));
      const nextDefence = Math.max(0, Math.round(state.wizard.defence * defMult));
      const wave = spawnWaveForStagePush(state.rngState, 4, 1);
      return {
        state: {
          ...state,
          rngState: wave.rngState,
          stage: 4,
          push: 1,
          phase: 'battle',
          canArrangeGrid: false,
          stones: state.stones + 300,
          pendingShop: null,
          pendingSpecialRoom: null,
          pendingSelection: null,
          chaosOrb: null, // remove all charging before Endless
          tempBuffs: null, // remove all temporary effects before Endless
          enemies: wave.enemies,
          selectedTargetUid: wave.enemies[0]?.uid ?? null,
          slotState: null,
          wizard: {
            ...state.wizard,
            maxHp: nextMaxHp,
            hp: nextMaxHp, // 100% full heal
            basePower: nextBasePower,
            defence: nextDefence,
            manaLimit: state.wizard.manaLimit + 8, // +8 mana
            shield: 0, // clear all shield
            critChanceBonusTurn: 0,
            critDmgBonusTurn: 0,
            reflectPctTurn: 0,
          },
          lastTurnSummary: `Endless E1·P1 (+300💎, +8 Mana, +50% ${boostStat})`,
          savedAt: new Date().toISOString(),
        },
        events: [
          { type: 'stone_gain', amount: 300, reason: 'endless_bonus' },
          { type: 'banner', text: 'ENDLESS BOOST!', tone: 'victory' },
        ],
        ok: true,
      };
    }

    case 'abandonRun':
      return {
        state: {
          ...state,
          phase: 'game_over',
          canArrangeGrid: false,
          slotState: null,
          pendingSelection: null,
          pendingShop: null,
          pendingSpecialRoom: null,
          lastTurnSummary: `Abandoned at S${state.stage}·P${state.push}`,
          savedAt: new Date().toISOString(),
        },
        events: [],
        ok: true,
      };
  }
}

/** Updates persistent Records based on current run state. */
export function updateRecordsFromRun(
  records: RWizardRecords,
  run: ActiveRunSave,
  options?: { isNewRun?: boolean; isVictory?: boolean },
): RWizardRecords {
  const bestIsNewer =
    run.stage > records.bestStage ||
    (run.stage === records.bestStage && run.push > records.bestPush);
  const turnsWin = options?.isVictory ? (run.totalTurnsRun ?? run.turn) : null;

  return {
    totalRuns: records.totalRuns + (options?.isNewRun ? 1 : 0),
    totalWins: records.totalWins + (options?.isVictory ? 1 : 0),
    bestStage: bestIsNewer ? run.stage : records.bestStage,
    bestPush: bestIsNewer ? run.push : records.bestPush,
    bestTurnsToWin:
      turnsWin !== null
        ? records.bestTurnsToWin === null
          ? turnsWin
          : Math.min(records.bestTurnsToWin, turnsWin)
        : records.bestTurnsToWin,
    highestSingleHit: Math.max(records.highestSingleHit, run.highestSingleHitRun ?? 0),
    mostStonesHeld: Math.max(records.mostStonesHeld, run.stones),
  };
}

/** Extracts newly discovered items, spells, and defeated enemies into the Compendium. */
export function updateCompendiumFromRun(
  compendium: RWizardCompendium,
  run: ActiveRunSave,
  events: readonly BattleAnimationEvent[] = [],
): RWizardCompendium {
  const itemIds: string[] = [];
  const spellIds: string[] = [];
  const enemyIds: string[] = [];

  for (const row of run.activeGrid) {
    for (const cell of row) {
      if (cell) itemIds.push(cell.itemId);
    }
  }
  for (const cell of run.standbyGrid) {
    if (cell) itemIds.push(cell.itemId);
  }
  for (const ev of events) {
    if (ev.type === 'item_event' && (ev.action === 'gain' || ev.action === 'replace')) {
      itemIds.push(ev.itemId);
    } else if (ev.type === 'spell_cast') {
      spellIds.push(ev.spellId);
    } else if (ev.type === 'enemy_defeated') {
      enemyIds.push(ev.enemyId);
    }
  }

  return mergeCompendiumEntries(compendium, { itemIds, spellIds, enemyIds });
}

/** Helper to check if a phase allows grid rearrangement. */
export function isPrepLikePhase(phase: RunPhase): boolean {
  return (
    phase === 'prep' ||
    phase === 'item_select' ||
    phase === 'shop' ||
    phase === 'special_room'
  );
}
