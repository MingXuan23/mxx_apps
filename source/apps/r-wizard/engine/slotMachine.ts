/**
 * R Wizard v3.0 Slot Machine Engine:
 * - Element + Number (0–9) drums (no Lock, no Reroll, no Fever)
 * - Default roll range 0–3; equipped items pick highest min & highest max (up to 9)
 * - 0 = fizzle (excluded from Same-Element & Chaos counts; 0-roll item specials still trigger)
 * - Priority: Chaos (3/4/5 distinct categories, requires T3–T5 General item) > Same-Element > 2-Element Reactions
 * - Flags `requiresManualRelease` for High Combos, Reactions, Chaos, Rare/Ultra, Exact-number & Sacrifice Ultras
 * Pure TypeScript — zero React or Three.js imports.
 */

import {
  CHAOS_BY_TIER,
  ELEMENT_WEIGHT_PER_ITEM,
  GENERAL_BASE_WEIGHT,
  GENERAL_EXTRA_WEIGHT_PER_ITEM,
  GRID_SIZE,
  REACTION_BY_ID,
  REACTIONS,
  SAME_ELEMENT_DEFAULT_MULT,
  getItemDef,
  getSpellForElementAndNumber,
} from '../registries';
import type {
  ActiveRunSave,
  CategoryWeightBreakdown,
  DamageType,
  GridItemInstance,
  ReactionType,
  ResolutionKind,
  SameElementGroup,
  SlotReel,
  SlotSpinState,
  SpellElement,
} from '../types';
import {
  computeWizardDerivedStats,
  findLowestEligibleSacrificeSlot,
  type DerivedWizardStats,
} from './grid';
import { pickWeighted } from './rng';

/**
 * Computes weighted probabilities for rolling 0–9 for a given element:
 * - Equipped high-tier items shift weight toward higher numbers (1..9) and reduce 0 weight.
 * - Having ANY active T5 item sets the weight of 0 strictly to 0 (no fizzle!).
 */
export function computeNumberWeightsForElement(
  activeGrid: readonly (readonly (GridItemInstance | null)[])[],
  element: SpellElement,
  range: { min: number; max: number },
): { item: number; weight: number }[] {
  let hasT5 = false;
  let rarityPower = 0;

  for (let r = 0; r < GRID_SIZE; r++) {
    for (let c = 0; c < GRID_SIZE; c++) {
      const it = activeGrid[r]?.[c] ?? null;
      if (!it) continue;
      const def = getItemDef(it.itemId);
      if (!def) continue;
      if (def.tier >= 5) hasT5 = true;
      if (def.category === element || def.category === 'general') {
        rarityPower += def.tier * def.tier; // T1=+1, T2=+4, T3=+9, T4=+16, T5=+25
      } else {
        rarityPower += def.tier * 0.5;
      }
    }
  }

  const out: { item: number; weight: number }[] = [];
  for (let n = range.min; n <= range.max; n++) {
    if (n === 0) {
      // T5 totally eliminates 0! Higher rarity reduces 0 weight.
      const zeroWeight = hasT5 ? 0 : Math.max(1, 22 - rarityPower * 0.65);
      if (zeroWeight > 0) out.push({ item: 0, weight: zeroWeight });
    } else {
      // Higher numbers gain more weight as rarityPower increases
      const bias = 1 + (n / 9) * (rarityPower * 0.14);
      const base = Math.max(2, 12 - Math.abs(n - 3) * 0.6);
      out.push({ item: n, weight: Math.max(1, base * bias) });
    }
  }

  if (out.length === 0) {
    out.push({ item: Math.max(hasT5 ? 1 : 0, range.min), weight: 1 });
  }
  return out;
}

/** Computes category weights from active items on the 5×5 grid. */
export function computeCategoryWeights(
  activeGrid: readonly (readonly (GridItemInstance | null)[])[],
): CategoryWeightBreakdown {
  const elementCounts: Record<SpellElement, number> = {
    general: 0,
    fire: 0,
    ice: 0,
    electric: 0,
    earth: 0,
  };

  for (let r = 0; r < GRID_SIZE; r++) {
    for (let c = 0; c < GRID_SIZE; c++) {
      const item = activeGrid[r]?.[c] ?? null;
      if (!item) continue;
      const def = getItemDef(item.itemId);
      if (!def) continue;
      elementCounts[def.category] += 1;
    }
  }

  const weights: Record<SpellElement, number> = {
    general: GENERAL_BASE_WEIGHT + elementCounts.general * GENERAL_EXTRA_WEIGHT_PER_ITEM,
    fire: elementCounts.fire * ELEMENT_WEIGHT_PER_ITEM,
    ice: elementCounts.ice * ELEMENT_WEIGHT_PER_ITEM,
    electric: elementCounts.electric * ELEMENT_WEIGHT_PER_ITEM,
    earth: elementCounts.earth * ELEMENT_WEIGHT_PER_ITEM,
  };

  const totalWeight =
    weights.general + weights.fire + weights.ice + weights.electric + weights.earth;

  const probabilities: Record<SpellElement, number> = {
    general: (weights.general / totalWeight) * 100,
    fire: (weights.fire / totalWeight) * 100,
    ice: (weights.ice / totalWeight) * 100,
    electric: (weights.electric / totalWeight) * 100,
    earth: (weights.earth / totalWeight) * 100,
  };

  return { weights, totalWeight, probabilities, elementCounts };
}

/** Finds all 2-element reactions matching the set of active elemental categories. */
export function detectPairReactions(
  elements: readonly SpellElement[],
): ReactionType[] {
  const set = new Set(elements.filter((e) => e !== 'general'));
  if (set.size < 2) return [];
  const out: ReactionType[] = [];
  for (const r of REACTIONS) {
    if (set.has(r.elements[0]) && set.has(r.elements[1])) {
      out.push(r.id);
    }
  }
  return out;
}

/**
 * Evaluates resolution priority, same-element multipliers/overrides, reactions, Chaos,
 * and `requiresManualRelease` from a rolled set of v3.0 reels.
 */
export function evaluateV3Spin(
  state: ActiveRunSave,
  reels: readonly SlotReel[],
  derivedOverride?: DerivedWizardStats,
): SlotSpinState {
  const derived = derivedOverride ?? computeWizardDerivedStats(state.activeGrid, state.wizard);
  const activeReels = reels.filter((r) => !r.isFizzle && r.rolledNumber >= 1);

  // Check exact-number triggers & sacrifice ultra eligibility on every non-fizzle reel
  const enrichedReels: SlotReel[] = reels.map((reel) => {
    if (reel.isFizzle || reel.rolledNumber === 0) {
      return { ...reel, exactTriggerItemIds: [], sacrificeUltraItemId: undefined };
    }
    const exactIds: string[] = [];
    let sacItemId: string | undefined;

    for (const s of derived.specials) {
      if (
        s.special.kind === 'on_exact_number' &&
        s.special.element === reel.element &&
        s.special.targetNumber === reel.rolledNumber
      ) {
        exactIds.push(s.itemId);
      } else if (
        s.special.kind === 'sacrifice_ultra' &&
        s.special.triggerElement === reel.element &&
        !sacItemId &&
        findLowestEligibleSacrificeSlot(state, s.special.maxSacrificeTier) !== null
      ) {
        sacItemId = s.itemId;
      }
    }

    return {
      ...reel,
      exactTriggerItemIds: exactIds,
      sacrificeUltraItemId: sacItemId,
    };
  });

  // Count successful reels per category (0 fizzles do NOT count!)
  const countsByElem: Partial<Record<SpellElement, number>> = {};
  for (const r of activeReels) {
    countsByElem[r.element] = (countsByElem[r.element] ?? 0) + 1;
  }
  const distinctCategories = Object.keys(countsByElem) as SpellElement[];
  const distinctElementCount = distinctCategories.filter((c) => c !== 'general').length;
  const hasGeneral = distinctCategories.includes('general');

  // 1. CHAOS (HIGHEST PRIORITY): requires any T3–T5 General item AND distinct non-fizzle elements
  //    - 5 Pure Chaos: 4 distinct elements (fire, ice, electric, earth) + general
  //    - 4 Pure Chaos: 4 distinct elements (fire, ice, electric, earth)
  //    - 3 Chaos: 3 distinct elements
  let chaosTier: 0 | 3 | 4 | 5 = 0;
  if (derived.chaosEnabled) {
    if (distinctElementCount >= 4 && hasGeneral) chaosTier = 5;
    else if (distinctElementCount >= 4) chaosTier = 4;
    else if (distinctElementCount >= 3) chaosTier = 3;
  }

  // 2. Same-element groups (with optional item override removing default mult)
  const sameElementGroups: Partial<Record<SpellElement, SameElementGroup>> = {};
  if (chaosTier === 0) {
    for (const elem of distinctCategories) {
      const count = countsByElem[elem] ?? 0;
      if (count < 2) continue;
      const clampedCount = Math.min(5, count) as 2 | 3 | 4 | 5;
      const override = derived.specials.find(
        (s) =>
          s.special.kind === 'same_element_override' &&
          s.special.element === elem &&
          s.special.matchCount <= count,
      );
      if (override) {
        sameElementGroups[elem] = {
          count,
          multiplier: 1.0, // Default multiplier explicitly removed & replaced by special!
          overrideItemId: override.itemId,
        };
      } else {
        sameElementGroups[elem] = {
          count,
          multiplier: SAME_ELEMENT_DEFAULT_MULT[clampedCount],
        };
      }
    }
  }

  // 3. Two-element reactions (when Chaos did NOT take priority)
  const reactions: ReactionType[] =
    chaosTier === 0 ? detectPairReactions(distinctCategories) : [];

  // Determine resolutionKind, manual-release requirement, title & tone
  const hasSacrificeUltra = enrichedReels.some((r) => Boolean(r.sacrificeUltraItemId));
  const hasChaosCrownSac =
    chaosTier >= 3 &&
    derived.specials.some(
      (s) =>
        s.special.kind === 'sacrifice_ultra' &&
        s.special.triggerElement === 'chaos' &&
        findLowestEligibleSacrificeSlot(state, s.special.maxSacrificeTier) !== null,
    );
  const hasExactTrigger = enrichedReels.some((r) => r.exactTriggerItemIds.length > 0);
  const hasRareOrUltra = activeReels.some((r) => r.rolledNumber >= 5);
  const hasUltra = activeReels.some((r) => r.rolledNumber >= 8);
  const hasHighSameElement = Object.values(sameElementGroups).some(
    (g) => g && (g.count >= 3 || Boolean(g.overrideItemId)),
  );

  let resolutionKind: ResolutionKind = 'normal';
  let releaseTitle: string | undefined;
  let releaseTone: DamageType | undefined;

  if (chaosTier >= 3) {
    const cTier = chaosTier as 3 | 4 | 5;
    resolutionKind = cTier === 5 ? 'chaos_5' : cTier === 4 ? 'chaos_4' : 'chaos_3';
    releaseTitle = CHAOS_BY_TIER[cTier].name.toUpperCase();
    releaseTone = 'chaos';
  } else if (hasSacrificeUltra) {
    resolutionKind = 'sacrifice_ultra';
    const sacReel = enrichedReels.find((r) => Boolean(r.sacrificeUltraItemId))!;
    const sacDef = getItemDef(sacReel.sacrificeUltraItemId!);
    releaseTitle =
      sacDef?.id === 'item_inferno_greatsword'
        ? 'SUPER BURN ULTRA'
        : sacDef?.id === 'item_absolute_scepter'
          ? 'ABSOLUTE ZERO ULTRA'
          : sacDef?.id === 'item_tempest_lance'
            ? 'OVERLOAD STORM ULTRA'
            : sacDef?.id === 'item_worldbreaker_core'
              ? 'CATACLYSM ULTRA'
              : 'ULTRA SACRIFICE';
    releaseTone = sacReel.element;
  } else if (reactions.length > 0) {
    resolutionKind = 'reaction';
    const first = REACTION_BY_ID[reactions[0]!];
    releaseTitle = first.name.toUpperCase();
    releaseTone = first.damageType;
  } else if (Object.keys(sameElementGroups).length > 0) {
    resolutionKind = 'same_element';
    const [elem, group] = Object.entries(sameElementGroups)[0] as [SpellElement, SameElementGroup];
    releaseTone = elem;
    releaseTitle = group.overrideItemId
      ? `${elem.toUpperCase()} OVERRIDE ×${group.count}`
      : `${elem.toUpperCase()} ×${group.count} (${group.multiplier}×)`;
  } else if (hasUltra) {
    const ultraReel = activeReels.find((r) => r.rolledNumber >= 8)!;
    releaseTone = ultraReel.element;
    releaseTitle = `${ultraReel.element.toUpperCase()} ULTRA`;
  } else if (hasRareOrUltra) {
    const rareReel = activeReels.find((r) => r.rolledNumber >= 5)!;
    releaseTone = rareReel.element;
    releaseTitle = `${rareReel.element.toUpperCase()} RARE`;
  }

  const requiresManualRelease =
    chaosTier >= 3 ||
    hasSacrificeUltra ||
    hasChaosCrownSac ||
    reactions.length > 0 ||
    hasHighSameElement ||
    hasExactTrigger ||
    hasRareOrUltra;

  // Compact human-readable preview string
  let estimatedPreviewText = 'All reels fizzled (0)!';
  if (chaosTier >= 3) {
    const meta = CHAOS_BY_TIER[chaosTier as 3 | 4 | 5];
    estimatedPreviewText = `🌀 ${meta.name} — ${chaosTier >= 4 ? 'DIRECT HP (Ignores Shield)!' : `Strongest effect ×${meta.multiplier}`}`;
  } else if (hasSacrificeUltra) {
    estimatedPreviewText = `🔥 ${releaseTitle} — Sacrifices lowest T1–T3 item!`;
  } else if (reactions.length > 0) {
    const names = reactions.map((id) => REACTION_BY_ID[id].name).join(' + ');
    estimatedPreviewText = `✨ ${names}`;
  } else if (Object.keys(sameElementGroups).length > 0) {
    estimatedPreviewText = Object.entries(sameElementGroups)
      .map(([el, g]) =>
        g!.overrideItemId
          ? `${el.toUpperCase()} ×${g!.count} SPECIAL`
          : `${el.toUpperCase()} ×${g!.count} (${g!.multiplier}×)`,
      )
      .join(' · ');
  } else if (activeReels.length > 0) {
    estimatedPreviewText = `${activeReels.length} spell${activeReels.length > 1 ? 's' : ''} ready`;
  }

  return {
    reels: enrichedReels,
    resolutionKind,
    sameElementGroups,
    reactions,
    chaosTier,
    requiresManualRelease,
    releaseTitle,
    releaseTone,
    estimatedPreviewText,
  };
}

/**
 * Rolls all `reelCount` (3..5) Element + Number (0–9) drums deterministically.
 */
export function spinV3Reels(state: ActiveRunSave): {
  slotState: SlotSpinState;
  rngState: number;
} {
  const derived = computeWizardDerivedStats(state.activeGrid, state.wizard);
  const weights = computeCategoryWeights(state.activeGrid);
  let rngState = state.rngState;
  const reels: SlotReel[] = [];

  for (let i = 0; i < derived.reelCount; i++) {
    const elemRoll = pickWeighted<SpellElement>(rngState, [
      { item: 'general', weight: weights.weights.general },
      { item: 'fire', weight: weights.weights.fire },
      { item: 'ice', weight: weights.weights.ice },
      { item: 'electric', weight: weights.weights.electric },
      { item: 'earth', weight: weights.weights.earth },
    ]);
    rngState = elemRoll.nextState;
    const element = elemRoll.value;

    const range = derived.rollRanges[element];
    const numWeights = computeNumberWeightsForElement(state.activeGrid, element, range);
    const numRoll = pickWeighted<number>(rngState, numWeights);
    rngState = numRoll.nextState;
    const rolledNumber = Math.max(0, Math.min(9, numRoll.value));

    const spell = getSpellForElementAndNumber(element, Math.max(1, rolledNumber));
    reels.push({
      index: i,
      element,
      spellId: spell.id,
      rolledNumber,
      isFizzle: rolledNumber === 0,
      exactTriggerItemIds: [],
    });
  }

  const slotState = evaluateV3Spin(state, reels, derived);
  return { slotState, rngState };
}
