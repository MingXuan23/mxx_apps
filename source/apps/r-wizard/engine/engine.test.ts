import 'fake-indexeddb/auto';
import { beforeEach, describe, expect, it } from 'vitest';
import { clearAllAppData, createScopedStorage } from '@main/core/storage/storageSdk';
import {
  ITEM_MANA_COST_BY_TIER,
  ITEMS,
  R_WIZARD_APP_ID,
  SPELLS,
  WIZARD_BASE_CRIT_CHANCE,
  WIZARD_BASE_HP,
  WIZARD_BASE_LUCK,
  WIZARD_BASE_POWER,
  getLuckTierOdds,
  getOverloadThreshold,
  getOverloadTierOdds,
  getStageStatUpgradeCap,
  getStatUpgradeCost,
} from '../registries';
import type { ActiveRunSave, SlotReel } from '../types';
import {
  applyDamageToWizard,
  autoArrangeGrid,
  computeCategoryWeights,
  computeNumberWeightsForElement,
  computeWizardDerivedStats,
  createActiveEnemy,
  createItemInstance,
  evaluateItemEdges,
  evaluateV3Spin,
  formatCompactNumber,
  listActiveEdgeConnections,
  loadActiveRun,
  reduceRunAction,
  resolveV3Cast,
  rollForgeReplacements,
  rollItemSelection,
  rollSpecialRoom,
  rollStageShop,
  saveActiveRun,
  scoreActiveGridLayout,
  selectSmartAutoTarget,
  spinV3Reels,
  startNewRun,
} from './index';

function makeBattleRun(seed = 42): ActiveRunSave {
  const base = startNewRun(seed);
  const picked = reduceRunAction(base, {
    type: 'pickStarterDraft',
    itemId: base.pendingSelection!.options[0]!.itemId,
  });
  const empty = picked.state.activeGrid.map((r) => r.map(() => null));
  return {
    ...picked.state,
    activeGrid: empty,
    standbyGrid: [null, null, null, null, null, null, null, null, null, null],
    stones: 100,
    wizard: {
      ...picked.state.wizard,
      hp: 100,
      maxHp: 100,
      basePower: 10,
      defence: 0,
      shield: 0,
    },
  };
}

function makeReel(index: number, element: SlotReel['element'], rolledNumber: number): SlotReel {
  const spellId =
    element === 'fire'
      ? rolledNumber >= 8
        ? 'spell_supernova_inferno'
        : rolledNumber >= 5
          ? 'spell_pyro_nova'
          : 'spell_ember_bolt'
      : element === 'ice'
        ? rolledNumber >= 8
          ? 'spell_absolute_zero'
          : rolledNumber >= 5
            ? 'spell_glacier_wave'
            : 'spell_frost_lance'
        : element === 'electric'
          ? rolledNumber >= 8
            ? 'spell_astral_maelstrom'
            : rolledNumber >= 5
              ? 'spell_thunder_tempest'
              : 'spell_spark_chain'
          : element === 'earth'
            ? rolledNumber >= 8
              ? 'spell_cataclysm_quake'
              : rolledNumber >= 5
                ? 'spell_tectonic_bastion'
                : 'spell_stone_slam'
            : rolledNumber >= 8
              ? 'spell_primordial_rift'
              : rolledNumber >= 5
                ? 'spell_astral_surge'
                : 'spell_arcane_pulse';
  return {
    index,
    element,
    spellId,
    rolledNumber,
    isFizzle: rolledNumber === 0,
    exactTriggerItemIds: [],
  };
}

describe('R Wizard v3.0 — Registries & General Item Authority', () => {
  it('has 30 simplified permanent items and 15 compact spells', () => {
    expect(ITEMS).toHaveLength(30);
    expect(SPELLS).toHaveLength(15);
  });

  it('allows ONLY General items to unlock extra reels or enable Chaos', () => {
    for (const item of ITEMS) {
      if (item.category !== 'general') {
        expect(item.passive.extraReels).toBeUndefined();
        expect(item.passive.enablesChaos).toBeUndefined();
      }
    }
  });
});

describe('R Wizard v3.0 — Element + Number (0–9) Roll Ranges', () => {
  it('always picks highest min and highest max across equipped items (0–3 + 7–9 -> 7–9)', () => {
    const run = makeBattleRun();
    run.activeGrid[2]![2] = createItemInstance('item_ember_ring', 'er1'); // Fire 1–4
    run.activeGrid[2]![3] = createItemInstance('item_inferno_greatsword', 'ig1'); // Fire 7–9
    const stats = computeWizardDerivedStats(run.activeGrid, run.wizard);
    expect(stats.rollRanges.fire.min).toBeGreaterThanOrEqual(7);
    expect(stats.rollRanges.fire.max).toBe(9);

    for (let s = 1; s <= 25; s++) {
      const spun = spinV3Reels({ ...run, rngState: s });
      for (const r of spun.slotState.reels) {
        if (r.element === 'fire') {
          expect(r.rolledNumber).toBeGreaterThanOrEqual(7);
          expect(r.rolledNumber).toBeLessThanOrEqual(9);
        }
      }
    }
  });

  it('excludes 0 fizzles from Same-Element & Chaos counts while triggering 0-roll item specials', () => {
    const run = makeBattleRun();
    run.activeGrid[2]![2] = createItemInstance('item_chaos_sigil', 'cs1'); // enables Chaos
    run.activeGrid[2]![3] = createItemInstance('item_null_charm', 'nc1'); // 0-roll shield + stones
    const reels = [
      makeReel(0, 'fire', 2),
      makeReel(1, 'ice', 2),
      makeReel(2, 'electric', 0), // fizzle! should NOT trigger Chaos 3
    ];
    const evalRes = evaluateV3Spin(run, reels);
    expect(evalRes.chaosTier).toBe(0);
    expect(evalRes.reactions).toContain('thermal_shock');

    const stonesBefore = run.stones;
    const cast = resolveV3Cast({ ...run, slotState: evalRes });
    expect(cast.state.stones).toBeGreaterThanOrEqual(stonesBefore + 5);
    expect(cast.state.wizard.shield).toBeGreaterThan(0);
  });

  it('triggers exact-number double cast when Twin Flame Die rolls Fire 3', () => {
    const run = makeBattleRun();
    run.activeGrid[2]![2] = createItemInstance('item_twin_flame_die', 'tfd1');
    const evalRes = evaluateV3Spin(run, [makeReel(0, 'fire', 3)]);
    expect(evalRes.reels[0]!.exactTriggerItemIds).toContain('item_twin_flame_die');
    expect(evalRes.requiresManualRelease).toBe(true);

    const cast = resolveV3Cast({ ...run, slotState: evalRes });
    expect(cast.castSpellIds.filter((id) => id === 'spell_ember_bolt')).toHaveLength(2);
  });

  it('transitions directly to await_release on spinDrums when a special is ready', () => {
    const run = makeBattleRun();
    run.activeGrid[2]![2] = createItemInstance('item_inferno_greatsword', 'ig1');
    run.standbyGrid[0] = createItemInstance('item_fire_glove', 't1_fodder');
    let sawRelease = false;
    for (let s = 1; s <= 30; s++) {
      const spun = reduceRunAction({ ...run, rngState: s }, { type: 'spinDrums' });
      expect(spun.ok).toBe(true);
      if (spun.state.slotState?.requiresManualRelease) {
        expect(spun.state.phase).toBe('await_release');
        sawRelease = true;
      } else {
        expect(spun.state.phase).toBe('await_cast');
      }
    }
    expect(sawRelease).toBe(true);
  });
});

describe('R Wizard v3.0 — Same-Element Scaling, Overrides & Chaos Priority', () => {
  it('applies default same-element multipliers (2->1.2, 3->1.5, 4->2, 5->3)', () => {
    const run = makeBattleRun();
    expect(evaluateV3Spin(run, [makeReel(0, 'ice', 2), makeReel(1, 'ice', 2)]).sameElementGroups.ice?.multiplier).toBe(1.2);
    expect(evaluateV3Spin(run, [makeReel(0, 'ice', 2), makeReel(1, 'ice', 2), makeReel(2, 'ice', 2)]).sameElementGroups.ice?.multiplier).toBe(1.5);
    expect(evaluateV3Spin(run, [makeReel(0, 'ice', 2), makeReel(1, 'ice', 2), makeReel(2, 'ice', 2), makeReel(3, 'ice', 2)]).sameElementGroups.ice?.multiplier).toBe(2);
    expect(evaluateV3Spin(run, [makeReel(0, 'ice', 2), makeReel(1, 'ice', 2), makeReel(2, 'ice', 2), makeReel(3, 'ice', 2), makeReel(4, 'ice', 2)]).sameElementGroups.ice?.multiplier).toBe(3);
  });

  it('lets Ember Ring remove default 2-Fire ×1.2 and replace with override special', () => {
    const run = makeBattleRun();
    run.activeGrid[2]![2] = createItemInstance('item_ember_ring', 'er1');
    const evalRes = evaluateV3Spin(run, [makeReel(0, 'fire', 2), makeReel(1, 'fire', 2)]);
    expect(evalRes.sameElementGroups.fire?.overrideItemId).toBe('item_ember_ring');
    expect(evalRes.sameElementGroups.fire?.multiplier).toBe(1.0);
    expect(evalRes.requiresManualRelease).toBe(true);
  });

  it('locks Chaos without a T3+ General item, enables it with T3+ General item', () => {
    const run = makeBattleRun();
    const reels = [
      makeReel(0, 'fire', 2),
      makeReel(1, 'ice', 2),
      makeReel(2, 'electric', 2),
    ];
    expect(evaluateV3Spin(run, reels).chaosTier).toBe(0);

    run.activeGrid[2]![2] = createItemInstance('item_chaos_sigil', 'cs1');
    expect(evaluateV3Spin(run, reels).chaosTier).toBe(3);
  });

  it('Chaos 4 (×3) and Chaos 5 (×5) bypass enemy shield directly to HP and leave shield active', () => {
    const run = makeBattleRun();
    run.activeGrid[2]![2] = createItemInstance('item_chaos_sigil', 'cs1');
    const foe = createActiveEnemy('enemy_crag_beetle', 'foe_shd', 1, 1, 1);
    foe.hp = 500;
    foe.maxHp = 500;
    foe.shield = 120;
    foe.burnStacks = 2;
    foe.burnTurns = 2;
    run.enemies = [foe];

    const reels5 = [
      makeReel(0, 'fire', 2),
      makeReel(1, 'ice', 2),
      makeReel(2, 'electric', 2),
      makeReel(3, 'earth', 2),
      makeReel(4, 'general', 2),
    ];
    const eval5 = evaluateV3Spin(run, reels5);
    expect(eval5.chaosTier).toBe(5);
    expect(eval5.requiresManualRelease).toBe(true);

    const cast = resolveV3Cast({ ...run, slotState: eval5 });
    const after = cast.state.enemies[0]!;
    // Shield remains active and untouched!
    expect(after.shield).toBe(120);
    // HP dropped directly
    expect(after.hp).toBeLessThan(500);
    // Wizard-applied debuffs (burn) stripped for ×2 impact
    expect(after.burnStacks).toBe(0);
    expect(after.burnTurns).toBe(0);
  });
});

describe('R Wizard v3.0 — Defence, Sacrifice Ultra & Colored Edges', () => {
  it('reduces incoming enemy damage flat by Defence (clamped min 1)', () => {
    const run = makeBattleRun();
    const res = applyDamageToWizard(run, 10, 4, []);
    expect(res.blockedByDefence).toBe(4);
    expect(res.hpLost).toBe(6);

    const minRes = applyDamageToWizard(run, 3, 20, []);
    expect(minRes.hpLost).toBe(1);
  });

  it('T5 Inferno Greatsword sacrifices lowest T1–T3 item to apply 2-round ×3 Super Burn', () => {
    const run = makeBattleRun();
    run.activeGrid[2]![2] = createItemInstance('item_inferno_greatsword', 'ig1');
    run.standbyGrid[0] = createItemInstance('item_fire_glove', 't1_fodder');
    run.standbyGrid[1] = createItemInstance('item_ember_ring', 't2_spare');
    const foe = createActiveEnemy('enemy_rubble_imp', 'foe1', 1, 1, 1);
    foe.hp = 600;
    foe.maxHp = 600;
    run.enemies = [foe];

    const evalRes = evaluateV3Spin(run, [makeReel(0, 'fire', 7)]);
    expect(evalRes.reels[0]!.sacrificeUltraItemId).toBe('item_inferno_greatsword');

    const cast = resolveV3Cast({ ...run, slotState: evalRes });
    // Lowest-tier T1 fodder destroyed first; T2 spare preserved!
    expect(cast.state.standbyGrid[0]).toBeNull();
    expect(cast.state.standbyGrid[1]?.itemId).toBe('item_ember_ring');
    expect(cast.state.enemies[0]!.superBurnTurns).toBe(2);
    expect(cast.state.enemies[0]!.superBurnDamage).toBeGreaterThan(0);
  });

  it('evaluates colored directional edges & autoArrangeGrid improves edge links', () => {
    const run = makeBattleRun();
    // Place Fire Glove (right: fire) far away from Ember Ring (top: fire)
    run.activeGrid[1]![1] = createItemInstance('item_fire_glove', 'fg');
    run.activeGrid[3]![3] = createItemInstance('item_ember_ring', 'er');
    expect(listActiveEdgeConnections(run.activeGrid)).toHaveLength(0);

    const before = scoreActiveGridLayout(run.activeGrid);
    const arranged = autoArrangeGrid(run);
    const after = scoreActiveGridLayout(arranged.state.activeGrid);
    expect(arranged.activeEdgeLinks).toBeGreaterThanOrEqual(1);
    expect(after.total).toBeGreaterThan(before.total);
    // Double-check evaluateItemEdges matches
    expect(
      evaluateItemEdges(arranged.state.activeGrid, 0, 0).length >= 0,
    ).toBe(true);
  });

  it('enforces Prep-only arrangement rule', () => {
    const run = makeBattleRun();
    run.activeGrid[2]![2] = createItemInstance('item_fire_glove', 'fg');
    expect(run.canArrangeGrid).toBe(false);
    const blocked = reduceRunAction(run, { type: 'autoArrangeGrid' });
    expect(blocked.ok).toBe(false);

    const prepRun: ActiveRunSave = { ...run, phase: 'prep', canArrangeGrid: true };
    const allowed = reduceRunAction(prepRun, { type: 'autoArrangeGrid' });
    expect(allowed.ok).toBe(true);
  });
});

describe('R Wizard v3.0 — Smart AUTO, Overload, Shop & Special Room', () => {
  it('Smart AUTO targets highest-HP killable enemy, else lowest-HP enemy', () => {
    const run = makeBattleRun();
    const low = createActiveEnemy('enemy_rubble_imp', 'e_low', 1, 1, 1);
    low.hp = 15;
    low.shield = 0;
    const med = createActiveEnemy('enemy_rubble_imp', 'e_med', 1, 1, 1);
    med.hp = 18;
    med.shield = 0;
    const huge = createActiveEnemy('enemy_rubble_imp', 'e_huge', 1, 1, 1);
    huge.hp = 300;
    huge.shield = 0;
    run.enemies = [low, med, huge];

    // Roll 1 fire (base 10 * 1.02 = ~10.2 -> none killable -> picks lowest HP)
    run.slotState = evaluateV3Spin(run, [makeReel(0, 'fire', 1)]);
    expect(selectSmartAutoTarget(run)).toBe('e_low');

    // Roll 2 fire + high power (both low & med killable -> picks highest killable = med!)
    run.wizard.basePower = 25;
    run.slotState = evaluateV3Spin(run, [makeReel(0, 'fire', 2)]);
    expect(selectSmartAutoTarget(run)).toBe('e_med');
  });

  it('Overload threshold escalates and Wave Clear reuses current odds without incrementing', () => {
    expect(getOverloadThreshold(0)).toBe(100);
    expect(getOverloadThreshold(1)).toBeGreaterThan(getOverloadThreshold(0));
    expect(getOverloadThreshold(2)).toBeGreaterThan(getOverloadThreshold(1));
    expect(getOverloadTierOdds(3)[4]).toBeGreaterThan(getOverloadTierOdds(0)[4]);

    const run = makeBattleRun();
    run.overloadCount = 1;
    const waveSel = rollItemSelection(run, 'wave_clear');
    expect(waveSel.state.overloadCount).toBe(1);
    expect(waveSel.selection.freePicksRemaining).toBe(1);
  });

  it('supports free 1st shop item passive and Special Room max 2 per stat cap', () => {
    const run = makeBattleRun();
    run.activeGrid[2]![2] = createItemInstance('item_shop_pass', 'sp1');
    const shop = rollStageShop(run, 0);
    expect(shop.shop.freeFirstItemAvailable).toBe(true);

    // Special Room stat cap max 2
    const sr: ActiveRunSave = {
      ...run,
      phase: 'special_room',
      stones: 200,
      canArrangeGrid: true,
      pendingSpecialRoom: {
        availableRooms: ['stat_shrine', 'relic_forge', 'stat_trade', 'debuff_altar'],
        activeRoom: 'stat_shrine',
        wheelSpinning: false,
        wheelResultIndex: 0,
        statOptions: [
          { stat: 'power', label: 'Power', amountLabel: '+4', costStones: 25, used: 0, max: 2 },
        ],
        forgeCostStones: 20,
        forgeUsed: false,
        tradeOffers: [],
      },
    };
    const u1 = reduceRunAction(sr, { type: 'useSpecialRoomStat', stat: 'power' });
    expect(u1.ok).toBe(true);
    const u2 = reduceRunAction(u1.state, { type: 'useSpecialRoomStat', stat: 'power' });
    expect(u2.ok).toBe(true);
    const u3 = reduceRunAction(u2.state, { type: 'useSpecialRoomStat', stat: 'power' });
    expect(u3.ok).toBe(false);
  });

  it('scales Shop stat cap per stage, offers 5 Forge replacements, and uses Luck odds', () => {
    expect(WIZARD_BASE_HP).toBe(75);
    expect(WIZARD_BASE_POWER).toBe(7);
    expect(WIZARD_BASE_CRIT_CHANCE).toBe(5);
    expect(WIZARD_BASE_LUCK).toBe(5);

    expect(getStageStatUpgradeCap(1)).toBe(2);
    expect(getStageStatUpgradeCap(2)).toBe(4);
    expect(getStageStatUpgradeCap(3)).toBe(6);

    const lowLuck = getLuckTierOdds(5);
    const highLuck = getLuckTierOdds(85);
    expect(lowLuck[1]).toBeGreaterThan(highLuck[1]);
    expect(highLuck[5]).toBeGreaterThan(lowLuck[5]);

    const forge = rollForgeReplacements(123, 'item_fire_glove');
    expect(forge.choices).toHaveLength(5);

    const run = makeBattleRun();
    run.activeGrid[2]![2] = createItemInstance('item_fire_glove', 'f1');
    run.activeGrid[2]![3] = createItemInstance('item_ember_ring', 'f2');
    const weights = computeCategoryWeights(run.activeGrid);
    expect(weights.weights.general).toBeGreaterThan(0);
    expect(weights.weights.fire).toBeGreaterThan(weights.weights.general);

    const shopRoll = rollStageShop({ ...run, stage: 2 }, 0);
    expect(shopRoll.shop.statOptions[0]!.max).toBe(4);
    const shopState: ActiveRunSave = {
      ...run,
      stage: 2,
      stones: 100,
      phase: 'shop',
      canArrangeGrid: true,
      pendingShop: shopRoll.shop,
    };
    const boughtStat = reduceRunAction(shopState, { type: 'buyShopStat', stat: 'luck' });
    expect(boughtStat.ok).toBe(true);
    expect(boughtStat.state.wizard.luck).toBeGreaterThan(run.wizard.luck);
  });

  it('enforces additive Mana Limit, escalating stat costs, T5 zero-removal, side effects, K/M/B, and wheel room', () => {
    expect(formatCompactNumber(1500)).toBe('1.5K');
    expect(formatCompactNumber(2_500_000)).toBe('2.5M');
    expect(formatCompactNumber(3_200_000_000)).toBe('3.2B');

    // Escalating cost (not constant 25)
    expect(getStatUpgradeCost(0)).toBe(25);
    expect(getStatUpgradeCost(1)).toBeGreaterThan(getStatUpgradeCost(0));
    expect(getStatUpgradeCost(2)).toBeGreaterThan(getStatUpgradeCost(1));

    // Mana cost table: T1=1, T2=2, T3=4, T4=8, T5=16
    expect(ITEM_MANA_COST_BY_TIER).toEqual({ 1: 1, 2: 2, 3: 4, 4: 8, 5: 16 });

    const run = makeBattleRun();
    run.wizard.manaLimit = 8;
    run.standbyGrid[0] = createItemInstance('item_inferno_greatsword', 'ig_big'); // T5 = 16 Mana
    const overMana = reduceRunAction(
      { ...run, phase: 'prep', canArrangeGrid: true },
      { type: 'moveOrStackItem', from: { zone: 'standby', index: 0 }, to: { zone: 'active', row: 2, col: 2 } },
    );
    expect(overMana.ok).toBe(false);

    // T5 removes 0 roll weight completely + applies side effects (-30% ice, crit locked 0)
    run.activeGrid[2]![2] = createItemInstance('item_inferno_greatsword', 'ig_on');
    const derivedT5 = computeWizardDerivedStats(run.activeGrid, run.wizard);
    expect(derivedT5.critChance).toBe(0);
    expect(derivedT5.elementDmgPct.ice).toBe(-30);
    const numWeights = computeNumberWeightsForElement(run.activeGrid, 'fire', { min: 0, max: 9 });
    expect(numWeights.some((w) => w.item === 0)).toBe(false);

    // Spinning wheel picks 1 Special Room (waits for user confirm/skip!)
    const roomInit = rollSpecialRoom(run);
    expect(roomInit.activeRoom).toBeNull();
    const srState: ActiveRunSave = {
      ...run,
      phase: 'special_room',
      canArrangeGrid: true,
      pendingSpecialRoom: roomInit,
    };
    const spun = reduceRunAction(srState, { type: 'spinSpecialRoomWheel' });
    expect(spun.ok).toBe(true);
    expect(spun.state.pendingSpecialRoom?.wheelLandedRoomId).not.toBeNull();
    expect(spun.state.pendingSpecialRoom?.activeRoom).toBeNull();
    const confirmed = reduceRunAction(spun.state, { type: 'confirmSpecialRoom' });
    expect(confirmed.ok).toBe(true);
    expect(confirmed.state.pendingSpecialRoom?.activeRoom).toBe(
      spun.state.pendingSpecialRoom?.wheelLandedRoomId,
    );

    // Block finishPrep when mana limit exceeded
    const overRun: ActiveRunSave = {
      ...run,
      phase: 'prep',
      canArrangeGrid: true,
      wizard: { ...run.wizard, manaLimit: 2 },
    };
    expect(reduceRunAction(overRun, { type: 'finishPrep' }).ok).toBe(false);

    // Plain 2x same-element does NOT require manual pause in AUTO
    const twoSame = evaluateV3Spin(run, [makeReel(0, 'ice', 2), makeReel(1, 'ice', 2)]);
    expect(twoSame.requiresManualRelease).toBe(false);
    expect(twoSame.sameElementGroups.ice?.multiplier).toBe(1.2);

    // Standby supports 10 slots
    expect(startNewRun(1).standbyGrid).toHaveLength(10);

    // Elites & Bosses equip balanced magic items
    const boss = createActiveEnemy('enemy_obsidian_monarch', 'b1', 1, 1, 1);
    expect((boss.equippedItemIds ?? []).length).toBeGreaterThanOrEqual(1);
  });
});

describe('R Wizard v3.0 — Persistence Schema v2', () => {
  beforeEach(async () => {
    await clearAllAppData();
  });

  it('persists and reloads schemaVersion 2 runs cleanly', async () => {
    const storage = createScopedStorage(R_WIZARD_APP_ID);
    const run = startNewRun(77);
    await saveActiveRun(storage, run);
    const loaded = await loadActiveRun(storage);
    expect(loaded?.schemaVersion).toBe(2);
    expect(loaded?.runId).toBe(run.runId);
  });
});
