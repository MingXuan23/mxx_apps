import type { ItemCategory, ItemDefinition, ItemRarity } from '../types';
import {
  ITEM_BUY_COST_BY_TIER,
  REFORGE_COST_BY_TIER,
  SALVAGE_VALUE_BY_TIER,
} from './constants';

const econ = (tier: ItemRarity) => ({
  salvageValue: SALVAGE_VALUE_BY_TIER[tier],
  reforgeCost: REFORGE_COST_BY_TIER[tier],
  shopCost: ITEM_BUY_COST_BY_TIER[tier],
});

/**
 * R Wizard v3.0 simplified item catalog — 30 permanent equipment items.
 * - 4 Elements (Fire, Ice, Electric, Earth) × 5 tiers (T1–T5) = 20 elemental items
 * - General / Chaos × 10 items (T1–T5) — ONLY General items unlock extra reels or activate Chaos
 * - 0–4 fixed colored directional edges per item (top/right/bottom/left)
 */
export const ITEMS: readonly ItemDefinition[] = [
  // ── FIRE (5: T1–T5) ─────────────────────────────────────────────────────
  {
    id: 'item_fire_glove',
    name: 'Fire Glove',
    shortTag: 'Def +1 · Heal on Fire',
    category: 'fire',
    tier: 1,
    ...econ(1),
    maxStacks: 3,
    stackBonus: '+1 Defence per extra stack',
    passive: { defence: 1 },
    special: {
      kind: 'on_same_element_cast',
      element: 'fire',
      healMaxHpPct: 1,
      summary: 'Heal 1% Max HP when casting a Fire spell.',
    },
    edges: [
      {
        dir: 'right',
        requires: 'fire',
        bonusSummary: '+2 Power',
        effect: { kind: 'power_flat', value: 2 },
      },
      {
        dir: 'left',
        requires: 'general',
        bonusSummary: '+2 Mana',
        effect: { kind: 'mana_flat', value: 2 },
      },
    ],
    effectSummary: 'Defence +1. Special: Heal 1% Max HP on Fire spell.',
    reforgeBonus: 'Defence +25% (min +1) & stronger edge.',
  },
  {
    id: 'item_ember_ring',
    name: 'Ember Ring',
    shortTag: 'Fire 1–4 · 2-Fire Splash',
    category: 'fire',
    tier: 2,
    ...econ(2),
    passive: { power: 3, rollRange: { element: 'fire', min: 1, max: 4 } },
    special: {
      kind: 'same_element_override',
      element: 'fire',
      matchCount: 2,
      overrideKey: 'fire_2_burn_splash',
      summary: 'Remove default 2-Fire ×1.2 and instead apply +2 Burn & 40% AoE splash.',
    },
    edges: [
      {
        dir: 'top',
        requires: 'fire',
        bonusSummary: '+12% Fire DMG',
        effect: { kind: 'element_dmg_pct', element: 'fire', value: 12 },
      },
    ],
    effectSummary: 'Power +3, Fire range 1–4. Replaces 2-Fire ×1.2 with +2 Burn & 40% splash.',
    reforgeBonus: 'Power +25% & +15% edge Fire DMG.',
  },
  {
    id: 'item_twin_flame_die',
    name: 'Twin Flame Die',
    shortTag: 'Fire 2–5 · Roll 3 Twice',
    category: 'fire',
    tier: 3,
    ...econ(3),
    passive: { power: 5, rollRange: { element: 'fire', min: 2, max: 5 } },
    special: {
      kind: 'on_exact_number',
      element: 'fire',
      targetNumber: 3,
      action: 'double_cast',
      summary: 'When Fire rolls 3, trigger the Fire spell twice!',
    },
    sideEffect: {
      reduceElementDmgPct: { element: 'ice', pct: 50 },
      summary: 'Side Effect: -50% Ice DMG.',
    },
    edges: [
      {
        dir: 'left',
        requires: 'fire',
        bonusSummary: '+3 Power',
        effect: { kind: 'power_flat', value: 3 },
      },
      {
        dir: 'right',
        requires: 'any',
        bonusSummary: '+10% Fire DMG',
        effect: { kind: 'element_dmg_pct', element: 'fire', value: 10 },
      },
    ],
    effectSummary: 'Power +5, Fire range 2–5. When Fire rolls 3, cast Fire twice.',
    reforgeBonus: 'Power +25% & stronger edges.',
  },
  {
    id: 'item_solar_mantle',
    name: 'Solar Mantle',
    shortTag: 'Fire 4–7 · Off-Burn All',
    category: 'fire',
    tier: 4,
    ...econ(4),
    passive: { defence: 4, maxHp: 25, rollRange: { element: 'fire', min: 4, max: 7 } },
    special: {
      kind: 'on_diff_element_cast',
      excludeElement: 'fire',
      applyBurnAll: 2,
      summary: 'When releasing a non-Fire spell, apply 2 Burn to all enemies.',
    },
    sideEffect: {
      reduceElementDmgPct: { element: 'ice', pct: 40 },
      summary: 'Side Effect: -40% Ice DMG.',
    },
    edges: [
      {
        dir: 'top',
        requires: 'fire',
        bonusSummary: '+15% Fire DMG',
        effect: { kind: 'element_dmg_pct', element: 'fire', value: 15 },
      },
      {
        dir: 'bottom',
        requires: 'earth',
        bonusSummary: '+2 Defence',
        effect: { kind: 'defence_flat', value: 2 },
      },
      {
        dir: 'left',
        requires: 'electric',
        bonusSummary: '+12% Overload',
        effect: { kind: 'overload_gain_pct', value: 12 },
      },
    ],
    effectSummary: 'Defence +4, Max HP +25, Fire 4–7. Non-Fire spells apply 2 Burn to all foes.',
    reforgeBonus: 'Stats +25% & stronger edges.',
  },
  {
    id: 'item_inferno_greatsword',
    name: 'Inferno Greatsword',
    shortTag: 'Fire 7–9 · Super Burn Ultra',
    category: 'fire',
    tier: 5,
    ...econ(5),
    passive: { power: 14, rollRange: { element: 'fire', min: 7, max: 9 } },
    special: {
      kind: 'sacrifice_ultra',
      triggerElement: 'fire',
      maxSacrificeTier: 3,
      ultraKey: 'fire_super_burn',
      summary:
        'Destroy lowest-tier T1–T3 item on Fire cast to unleash Super Burn Ultra (×3 Fire DMG for next 2 rounds).',
    },
    sideEffect: {
      reduceElementDmgPct: { element: 'ice', pct: 30 },
      lockCritToZero: true,
      summary: 'Side Effect: -30% Ice DMG · Crit Chance locked to 0%.',
    },
    edges: [
      {
        dir: 'top',
        requires: 'fire',
        bonusSummary: '+20% Fire DMG',
        effect: { kind: 'element_dmg_pct', element: 'fire', value: 20 },
      },
      {
        dir: 'right',
        requires: 'fire',
        bonusSummary: '+5 Power',
        effect: { kind: 'power_flat', value: 5 },
      },
      {
        dir: 'bottom',
        requires: 'any',
        bonusSummary: '+1 Min Fire',
        effect: { kind: 'min_roll_bonus', element: 'fire', value: 1 },
      },
    ],
    effectSummary:
      'Power +14, Fire 7–9. Sacrifice lowest T1–T3 item on Fire cast → Super Burn Ultra (×3 Fire DMG ×2 turns).',
    reforgeBonus: 'Power +25% & stronger edges.',
  },

  // ── ICE (5: T1–T5) ──────────────────────────────────────────────────────
  {
    id: 'item_frost_charm',
    name: 'Frost Charm',
    shortTag: 'HP +12 · Shield on Ice',
    category: 'ice',
    tier: 1,
    ...econ(1),
    maxStacks: 3,
    stackBonus: '+10 Max HP per extra stack',
    passive: { maxHp: 12 },
    special: {
      kind: 'on_same_element_cast',
      element: 'ice',
      shieldMaxHpPct: 4,
      summary: 'Gain 4% Max HP Shield when casting an Ice spell.',
    },
    edges: [
      {
        dir: 'left',
        requires: 'ice',
        bonusSummary: '+1 Defence',
        effect: { kind: 'defence_flat', value: 1 },
      },
    ],
    effectSummary: 'Max HP +12. Special: Gain 4% Max HP Shield on Ice spell.',
    reforgeBonus: 'Max HP +25% & stronger edge.',
  },
  {
    id: 'item_ice_sword',
    name: 'Ice Sword',
    shortTag: 'Power +2 · Off-Ice Shield',
    category: 'ice',
    tier: 2,
    ...econ(2),
    passive: { power: 2, rollRange: { element: 'ice', min: 1, max: 4 } },
    special: {
      kind: 'on_diff_element_cast',
      excludeElement: 'ice',
      shieldMaxHpPct: 5,
      summary: 'Add 5% Max HP Shield when releasing a spell which is not Ice.',
    },
    edges: [
      {
        dir: 'bottom',
        requires: 'any',
        bonusSummary: '+2 Power',
        effect: { kind: 'power_flat', value: 2 },
      },
    ],
    effectSummary: 'Power +2, Ice range 1–4. Add 5% Max HP Shield on non-Ice spells.',
    reforgeBonus: 'Power +25% & stronger edge.',
  },
  {
    id: 'item_glacier_prism',
    name: 'Glacier Prism',
    shortTag: 'Ice 2–5 · Roll 4 Chill All',
    category: 'ice',
    tier: 3,
    ...econ(3),
    passive: { defence: 3, rollRange: { element: 'ice', min: 2, max: 5 } },
    special: {
      kind: 'on_exact_number',
      element: 'ice',
      targetNumber: 4,
      action: 'chill_all_and_shield',
      summary: 'When Ice rolls 4, Chill all enemies & gain 10% Max HP Shield.',
    },
    sideEffect: {
      reduceElementDmgPct: { element: 'fire', pct: 50 },
      summary: 'Side Effect: -50% Fire DMG.',
    },
    edges: [
      {
        dir: 'top',
        requires: 'ice',
        bonusSummary: '+12% Ice DMG',
        effect: { kind: 'element_dmg_pct', element: 'ice', value: 12 },
      },
      {
        dir: 'right',
        requires: 'fire',
        bonusSummary: '+4% Shield Cast',
        effect: { kind: 'shield_on_cast_pct', value: 4 },
      },
    ],
    effectSummary: 'Defence +3, Ice range 2–5. When Ice rolls 4, Chill all & +10% Shield.',
    reforgeBonus: 'Defence +25% & stronger edges.',
  },
  {
    id: 'item_cryo_aegis',
    name: 'Cryo Aegis',
    shortTag: 'Ice 4–7 · 3-Ice Freeze',
    category: 'ice',
    tier: 4,
    ...econ(4),
    passive: { defence: 5, maxHp: 30, rollRange: { element: 'ice', min: 4, max: 7 } },
    special: {
      kind: 'same_element_override',
      element: 'ice',
      matchCount: 3,
      overrideKey: 'ice_3_freeze_shield',
      summary: 'Remove default 3-Ice ×1.5 and instead Freeze all enemies (1 turn) & gain +20% Shield.',
    },
    sideEffect: {
      reduceElementDmgPct: { element: 'fire', pct: 40 },
      summary: 'Side Effect: -40% Fire DMG.',
    },
    edges: [
      {
        dir: 'left',
        requires: 'ice',
        bonusSummary: '+2 Defence',
        effect: { kind: 'defence_flat', value: 2 },
      },
      {
        dir: 'right',
        requires: 'ice',
        bonusSummary: '+18 Max HP',
        effect: { kind: 'max_hp_flat', value: 18 },
      },
      {
        dir: 'bottom',
        requires: 'general',
        bonusSummary: '+15% Ice DMG',
        effect: { kind: 'element_dmg_pct', element: 'ice', value: 15 },
      },
    ],
    effectSummary:
      'Defence +5, Max HP +30, Ice 4–7. Replaces 3-Ice ×1.5 with Freeze all + 20% Shield.',
    reforgeBonus: 'Stats +25% & stronger edges.',
  },
  {
    id: 'item_absolute_scepter',
    name: 'Absolute Scepter',
    shortTag: 'Ice 7–9 · Freeze Ultra',
    category: 'ice',
    tier: 5,
    ...econ(5),
    passive: { power: 12, rollRange: { element: 'ice', min: 7, max: 9 } },
    special: {
      kind: 'sacrifice_ultra',
      triggerElement: 'ice',
      maxSacrificeTier: 3,
      ultraKey: 'ice_absolute_zero',
      summary:
        'Destroy lowest-tier T1–T3 item on Ice cast to unleash Absolute Zero Ultra (Ice AoE + Freeze all, incl. Bosses).',
    },
    sideEffect: {
      reduceElementDmgPct: { element: 'fire', pct: 30 },
      lockCritToZero: true,
      summary: 'Side Effect: -30% Fire DMG · Crit Chance locked to 0%.',
    },
    edges: [
      {
        dir: 'top',
        requires: 'ice',
        bonusSummary: '+20% Ice DMG',
        effect: { kind: 'element_dmg_pct', element: 'ice', value: 20 },
      },
      {
        dir: 'left',
        requires: 'ice',
        bonusSummary: '+6% Shield Cast',
        effect: { kind: 'shield_on_cast_pct', value: 6 },
      },
      {
        dir: 'right',
        requires: 'any',
        bonusSummary: '+1 Min Ice',
        effect: { kind: 'min_roll_bonus', element: 'ice', value: 1 },
      },
    ],
    effectSummary:
      'Power +12, Ice 7–9. Sacrifice lowest T1–T3 item on Ice cast → Absolute Zero Ultra.',
    reforgeBonus: 'Power +25% & stronger edges.',
  },

  // ── ELECTRIC (5: T1–T5) ─────────────────────────────────────────────────
  {
    id: 'item_spark_band',
    name: 'Spark Band',
    shortTag: 'Crit +8% · Gems on Elec',
    category: 'electric',
    tier: 1,
    ...econ(1),
    maxStacks: 3,
    stackBonus: '+5% Crit Chance per extra stack',
    passive: { critChance: 8 },
    special: {
      kind: 'on_same_element_cast',
      element: 'electric',
      bonusStones: 4,
      summary: 'Gain +4 Magic Stones when casting an Electric spell.',
    },
    edges: [
      {
        dir: 'top',
        requires: 'electric',
        bonusSummary: '+2 Power',
        effect: { kind: 'power_flat', value: 2 },
      },
    ],
    effectSummary: 'Crit +8%. Special: Gain +4 Stones on Electric spell.',
    reforgeBonus: 'Crit +25% & stronger edge.',
  },
  {
    id: 'item_volt_dagger',
    name: 'Volt Dagger',
    shortTag: 'Elec 1–4 · Off-Mark',
    category: 'electric',
    tier: 2,
    ...econ(2),
    passive: { power: 3, rollRange: { element: 'electric', min: 1, max: 4 } },
    special: {
      kind: 'on_diff_element_cast',
      excludeElement: 'electric',
      applyMarkPrimary: true,
      summary: 'When releasing a non-Electric spell, Mark the primary enemy (+35% DMG).',
    },
    edges: [
      {
        dir: 'right',
        requires: 'electric',
        bonusSummary: '+12% Elec DMG',
        effect: { kind: 'element_dmg_pct', element: 'electric', value: 12 },
      },
    ],
    effectSummary: 'Power +3, Electric range 1–4. Non-Electric spells Mark primary enemy.',
    reforgeBonus: 'Power +25% & stronger edge.',
  },
  {
    id: 'item_storm_capacitor',
    name: 'Storm Capacitor',
    shortTag: 'Elec 2–5 · Roll 5 Crit',
    category: 'electric',
    tier: 3,
    ...econ(3),
    passive: { critChance: 14, rollRange: { element: 'electric', min: 2, max: 5 } },
    special: {
      kind: 'on_exact_number',
      element: 'electric',
      targetNumber: 5,
      action: 'auto_crit_and_chain',
      summary: 'When Electric rolls 5, guaranteed Crit & chain lightning to all foes!',
    },
    sideEffect: {
      reduceElementDmgPct: { element: 'earth', pct: 50 },
      summary: 'Side Effect: -50% Earth DMG.',
    },
    edges: [
      {
        dir: 'left',
        requires: 'any',
        bonusSummary: '+10% Overload',
        effect: { kind: 'overload_gain_pct', value: 10 },
      },
      {
        dir: 'right',
        requires: 'electric',
        bonusSummary: '+3 Power',
        effect: { kind: 'power_flat', value: 3 },
      },
    ],
    effectSummary: 'Crit +14%, Electric 2–5. When Electric rolls 5, auto-crit & chain all.',
    reforgeBonus: 'Crit +25% & stronger edges.',
  },
  {
    id: 'item_thunder_coil',
    name: 'Thunder Coil',
    shortTag: 'Elec 4–7 · 2-Elec Chain',
    category: 'electric',
    tier: 4,
    ...econ(4),
    passive: { power: 8, rollRange: { element: 'electric', min: 4, max: 7 } },
    special: {
      kind: 'same_element_override',
      element: 'electric',
      matchCount: 2,
      overrideKey: 'electric_2_chain_all_mark',
      summary: 'Remove default 2-Electric ×1.2 and instead chain lightning to ALL foes + Mark all.',
    },
    sideEffect: {
      reduceElementDmgPct: { element: 'earth', pct: 40 },
      summary: 'Side Effect: -40% Earth DMG.',
    },
    edges: [
      {
        dir: 'top',
        requires: 'electric',
        bonusSummary: '+15% Elec DMG',
        effect: { kind: 'element_dmg_pct', element: 'electric', value: 15 },
      },
      {
        dir: 'bottom',
        requires: 'ice',
        bonusSummary: '+15% Overload',
        effect: { kind: 'overload_gain_pct', value: 15 },
      },
      {
        dir: 'right',
        requires: 'fire',
        bonusSummary: '+4 Power',
        effect: { kind: 'power_flat', value: 4 },
      },
    ],
    effectSummary: 'Power +8, Electric 4–7. Replaces 2-Electric ×1.2 with chain & Mark all.',
    reforgeBonus: 'Power +25% & stronger edges.',
  },
  {
    id: 'item_tempest_lance',
    name: 'Tempest Lance',
    shortTag: 'Elec 7–9 · Storm Ultra',
    category: 'electric',
    tier: 5,
    ...econ(5),
    passive: { power: 13, critChance: 20, rollRange: { element: 'electric', min: 7, max: 9 } },
    special: {
      kind: 'sacrifice_ultra',
      triggerElement: 'electric',
      maxSacrificeTier: 3,
      ultraKey: 'electric_overload_storm',
      summary:
        'Destroy lowest-tier T1–T3 item on Electric cast to unleash Overload Storm Ultra (×2.5 guaranteed Crit AoE + Overload surge).',
    },
    sideEffect: {
      reduceElementDmgPct: { element: 'earth', pct: 30 },
      lockCritToZero: true,
      summary: 'Side Effect: -30% Earth DMG · Crit Chance locked to 0%.',
    },
    edges: [
      {
        dir: 'top',
        requires: 'electric',
        bonusSummary: '+20% Elec DMG',
        effect: { kind: 'element_dmg_pct', element: 'electric', value: 20 },
      },
      {
        dir: 'left',
        requires: 'any',
        bonusSummary: '+18% Overload',
        effect: { kind: 'overload_gain_pct', value: 18 },
      },
      {
        dir: 'right',
        requires: 'any',
        bonusSummary: '+1 Min Elec',
        effect: { kind: 'min_roll_bonus', element: 'electric', value: 1 },
      },
    ],
    effectSummary:
      'Power +13, Crit +20%, Electric 7–9. Sacrifice lowest T1–T3 → Overload Storm Ultra.',
    reforgeBonus: 'Stats +25% & stronger edges.',
  },

  // ── EARTH (5: T1–T5) ────────────────────────────────────────────────────
  {
    id: 'item_stone_bracer',
    name: 'Stone Bracer',
    shortTag: 'Def +2 · Shield on Earth',
    category: 'earth',
    tier: 1,
    ...econ(1),
    maxStacks: 3,
    stackBonus: '+1 Defence per extra stack',
    passive: { defence: 2 },
    special: {
      kind: 'on_same_element_cast',
      element: 'earth',
      shieldMaxHpPct: 4,
      summary: 'Gain 4% Max HP Shield when casting an Earth spell.',
    },
    edges: [
      {
        dir: 'bottom',
        requires: 'earth',
        bonusSummary: '+2 Defence',
        effect: { kind: 'defence_flat', value: 2 },
      },
    ],
    effectSummary: 'Defence +2. Special: Gain 4% Max HP Shield on Earth spell.',
    reforgeBonus: 'Defence +25% & stronger edge.',
  },
  {
    id: 'item_granite_maul',
    name: 'Granite Maul',
    shortTag: 'Earth 1–4 · Off-Heal',
    category: 'earth',
    tier: 2,
    ...econ(2),
    passive: { maxHp: 20, rollRange: { element: 'earth', min: 1, max: 4 } },
    special: {
      kind: 'on_diff_element_cast',
      excludeElement: 'earth',
      healMaxHpPct: 4,
      summary: 'When releasing a non-Earth spell, heal 4% Max HP.',
    },
    edges: [
      {
        dir: 'top',
        requires: 'earth',
        bonusSummary: '+15 Max HP',
        effect: { kind: 'max_hp_flat', value: 15 },
      },
    ],
    effectSummary: 'Max HP +20, Earth range 1–4. Non-Earth spells heal 4% Max HP.',
    reforgeBonus: 'Max HP +25% & stronger edge.',
  },
  {
    id: 'item_monolith_plate',
    name: 'Monolith Plate',
    shortTag: 'Earth 2–5 · Roll 2 ×2 Shd',
    category: 'earth',
    tier: 3,
    ...econ(3),
    passive: { defence: 4, rollRange: { element: 'earth', min: 2, max: 5 } },
    special: {
      kind: 'on_exact_number',
      element: 'earth',
      targetNumber: 2,
      action: 'double_shield',
      summary: 'When Earth rolls 2, double Shield gained this turn!',
    },
    sideEffect: {
      reduceElementDmgPct: { element: 'electric', pct: 50 },
      summary: 'Side Effect: -50% Electric DMG.',
    },
    edges: [
      {
        dir: 'left',
        requires: 'earth',
        bonusSummary: '+2 Defence',
        effect: { kind: 'defence_flat', value: 2 },
      },
      {
        dir: 'right',
        requires: 'earth',
        bonusSummary: '+3% Heal Cast',
        effect: { kind: 'heal_on_cast_pct', value: 3 },
      },
    ],
    effectSummary: 'Defence +4, Earth 2–5. When Earth rolls 2, double Shield gained.',
    reforgeBonus: 'Defence +25% & stronger edges.',
  },
  {
    id: 'item_titan_buckle',
    name: 'Titan Buckle',
    shortTag: 'Earth 4–7 · 2-Earth Slam',
    category: 'earth',
    tier: 4,
    ...econ(4),
    passive: { defence: 6, maxHp: 35, rollRange: { element: 'earth', min: 4, max: 7 } },
    special: {
      kind: 'same_element_override',
      element: 'earth',
      matchCount: 2,
      overrideKey: 'earth_2_shield_slam',
      summary: 'Remove default 2-Earth ×1.2 and instead deal 100% current Shield as Earth AoE!',
    },
    sideEffect: {
      reduceElementDmgPct: { element: 'electric', pct: 40 },
      summary: 'Side Effect: -40% Electric DMG.',
    },
    edges: [
      {
        dir: 'top',
        requires: 'any',
        bonusSummary: '+2 Defence',
        effect: { kind: 'defence_flat', value: 2 },
      },
      {
        dir: 'bottom',
        requires: 'earth',
        bonusSummary: '+18% Earth DMG',
        effect: { kind: 'element_dmg_pct', element: 'earth', value: 18 },
      },
      {
        dir: 'left',
        requires: 'general',
        bonusSummary: '+5% Shield Cast',
        effect: { kind: 'shield_on_cast_pct', value: 5 },
      },
    ],
    effectSummary:
      'Defence +6, Max HP +35, Earth 4–7. Replaces 2-Earth ×1.2 with 100% Shield AoE slam.',
    reforgeBonus: 'Stats +25% & stronger edges.',
  },
  {
    id: 'item_worldbreaker_core',
    name: 'Worldbreaker Core',
    shortTag: 'Earth 7–9 · Quake Ultra',
    category: 'earth',
    tier: 5,
    ...econ(5),
    passive: { defence: 8, power: 10, rollRange: { element: 'earth', min: 7, max: 9 } },
    special: {
      kind: 'sacrifice_ultra',
      triggerElement: 'earth',
      maxSacrificeTier: 3,
      ultraKey: 'earth_cataclysm',
      summary:
        'Destroy lowest-tier T1–T3 item on Earth cast to unleash Cataclysm Ultra (huge Shield + 200% Shield Earth AoE).',
    },
    sideEffect: {
      reduceElementDmgPct: { element: 'electric', pct: 30 },
      lockCritToZero: true,
      summary: 'Side Effect: -30% Electric DMG · Crit Chance locked to 0%.',
    },
    edges: [
      {
        dir: 'top',
        requires: 'earth',
        bonusSummary: '+3 Defence',
        effect: { kind: 'defence_flat', value: 3 },
      },
      {
        dir: 'right',
        requires: 'earth',
        bonusSummary: '+20% Earth DMG',
        effect: { kind: 'element_dmg_pct', element: 'earth', value: 20 },
      },
      {
        dir: 'bottom',
        requires: 'earth',
        bonusSummary: '+5% Heal Cast',
        effect: { kind: 'heal_on_cast_pct', value: 5 },
      },
      {
        dir: 'left',
        requires: 'any',
        bonusSummary: '+1 Min Earth',
        effect: { kind: 'min_roll_bonus', element: 'earth', value: 1 },
      },
    ],
    effectSummary:
      'Defence +8, Power +10, Earth 7–9. Sacrifice lowest T1–T3 → Cataclysm Ultra.',
    reforgeBonus: 'Stats +25% & stronger edges.',
  },

  // ── GENERAL & CHAOS (10: T1–T5) ─────────────────────────────────────────
  // ONLY General items can unlock extra slot reels or activate Chaos!
  {
    id: 'item_null_charm',
    name: 'Null Charm',
    shortTag: '0-Roll → Shield & Gems',
    category: 'general',
    tier: 1,
    ...econ(1),
    passive: { power: 2 },
    special: {
      kind: 'on_zero_roll',
      shieldMaxHpPct: 8,
      bonusStones: 5,
      summary: 'Whenever any reel rolls 0, gain 8% Max HP Shield & +5 Magic Stones.',
    },
    edges: [
      {
        dir: 'right',
        requires: 'any',
        bonusSummary: '+1 Power',
        effect: { kind: 'power_flat', value: 1 },
      },
      {
        dir: 'left',
        requires: 'any',
        bonusSummary: '+3 Mana',
        effect: { kind: 'mana_flat', value: 3 },
      },
    ],
    effectSummary: 'Power +2. Any 0 roll grants 8% Max HP Shield & +5 Stones.',
    reforgeBonus: 'Power +25% & stronger edge.',
  },
  {
    id: 'item_merchant_badge',
    name: 'Merchant Badge',
    shortTag: '+1 Item Pick Choice',
    category: 'general',
    tier: 1,
    ...econ(1),
    passive: { maxHp: 10, extraDraftChoices: 1 },
    edges: [
      {
        dir: 'bottom',
        requires: 'general',
        bonusSummary: '+15% Overload',
        effect: { kind: 'overload_gain_pct', value: 15 },
      },
      {
        dir: 'top',
        requires: 'any',
        bonusSummary: '+3 Mana',
        effect: { kind: 'mana_flat', value: 3 },
      },
    ],
    effectSummary: 'Max HP +10. +1 choice in Item Selection (max 5 choices).',
    reforgeBonus: 'Max HP +25% & stronger edge.',
  },
  {
    id: 'item_extra_drum',
    name: 'Arcane Reel',
    shortTag: '+1 Slot Drum (Max 5)',
    category: 'general',
    tier: 2,
    ...econ(2),
    passive: { power: 2, extraReels: 1 },
    edges: [
      {
        dir: 'left',
        requires: 'any',
        bonusSummary: '+8% All DMG',
        effect: { kind: 'element_dmg_pct', element: 'all', value: 8 },
      },
      {
        dir: 'right',
        requires: 'any',
        bonusSummary: '+8% All DMG',
        effect: { kind: 'element_dmg_pct', element: 'all', value: 8 },
      },
    ],
    effectSummary: 'Power +2. Unlocks +1 Slot Reel (up to 5 max).',
    reforgeBonus: 'Power +25% & stronger edges.',
  },
  {
    id: 'item_shop_pass',
    name: 'Guild Voucher',
    shortTag: '1st Shop Item FREE',
    category: 'general',
    tier: 2,
    ...econ(2),
    passive: { defence: 2, freeFirstShopItem: true },
    edges: [
      {
        dir: 'top',
        requires: 'general',
        bonusSummary: '+2 Defence',
        effect: { kind: 'defence_flat', value: 2 },
      },
    ],
    effectSummary: 'Defence +2. The 1st item in every Stage Shop is FREE.',
    reforgeBonus: 'Defence +25% & stronger edge.',
  },
  {
    id: 'item_chaos_sigil',
    name: 'Chaos Sigil',
    shortTag: 'Enables Chaos · Gen 2–5',
    category: 'general',
    tier: 3,
    ...econ(3),
    passive: {
      power: 5,
      enablesChaos: true,
      rollRange: { element: 'general', min: 2, max: 5 },
    },
    edges: [
      {
        dir: 'top',
        requires: 'fire',
        bonusSummary: '+12% All DMG',
        effect: { kind: 'element_dmg_pct', element: 'all', value: 12 },
      },
      {
        dir: 'right',
        requires: 'ice',
        bonusSummary: '+12% All DMG',
        effect: { kind: 'element_dmg_pct', element: 'all', value: 12 },
      },
      {
        dir: 'bottom',
        requires: 'electric',
        bonusSummary: '+12% All DMG',
        effect: { kind: 'element_dmg_pct', element: 'all', value: 12 },
      },
      {
        dir: 'left',
        requires: 'earth',
        bonusSummary: '+12% All DMG',
        effect: { kind: 'element_dmg_pct', element: 'all', value: 12 },
      },
    ],
    effectSummary:
      'Power +5, General 2–5. Activates Chaos on 3/4/5 different categories! 4 elemental edges.',
    reforgeBonus: 'Power +25% & +15% edge All DMG.',
  },
  {
    id: 'item_double_draft',
    name: 'Twin Grimoire',
    shortTag: 'Chaos · 2nd Pick FREE',
    category: 'general',
    tier: 3,
    ...econ(3),
    passive: { power: 4, enablesChaos: true, freeSecondDraftPick: true },
    edges: [
      {
        dir: 'left',
        requires: 'different',
        bonusSummary: '+10% All DMG',
        effect: { kind: 'element_dmg_pct', element: 'all', value: 10 },
      },
      {
        dir: 'right',
        requires: 'different',
        bonusSummary: '+12% Overload',
        effect: { kind: 'overload_gain_pct', value: 12 },
      },
    ],
    effectSummary:
      'Power +4. Activates Chaos! 2nd item pick in Item Selection is also FREE.',
    reforgeBonus: 'Power +25% & stronger edges.',
  },
  {
    id: 'item_zero_catalyst',
    name: 'Void Zero Orb',
    shortTag: 'Chaos · 0-Roll Blast HP',
    category: 'general',
    tier: 3,
    ...econ(3),
    passive: { power: 4, enablesChaos: true },
    special: {
      kind: 'on_zero_roll',
      chaosDmgPct: 120,
      overloadGain: 12,
      summary:
        'Whenever any reel rolls 0, deal 120% Power Chaos DMG directly to enemy HP & +12 Overload.',
    },
    edges: [
      {
        dir: 'top',
        requires: 'general',
        bonusSummary: '+15% Overload',
        effect: { kind: 'overload_gain_pct', value: 15 },
      },
      {
        dir: 'bottom',
        requires: 'any',
        bonusSummary: '+3 Power',
        effect: { kind: 'power_flat', value: 3 },
      },
    ],
    effectSummary:
      'Power +4. Activates Chaos! Any 0 roll fires 120% Chaos DMG (ignores shield) +12 Overload.',
    reforgeBonus: 'Power +25% & stronger edges.',
  },
  {
    id: 'item_overclock_wheel',
    name: 'Sovereign Wheel',
    shortTag: 'Chaos · +1 Drum · Gen 4–7',
    category: 'general',
    tier: 4,
    ...econ(4),
    passive: {
      power: 7,
      extraReels: 1,
      enablesChaos: true,
      rollRange: { element: 'general', min: 4, max: 7 },
    },
    edges: [
      {
        dir: 'top',
        requires: 'any',
        bonusSummary: '+10% All DMG',
        effect: { kind: 'element_dmg_pct', element: 'all', value: 10 },
      },
      {
        dir: 'right',
        requires: 'any',
        bonusSummary: '+10% Overload',
        effect: { kind: 'overload_gain_pct', value: 10 },
      },
      {
        dir: 'bottom',
        requires: 'any',
        bonusSummary: '+2 Defence',
        effect: { kind: 'defence_flat', value: 2 },
      },
      {
        dir: 'left',
        requires: 'any',
        bonusSummary: '+3 Power',
        effect: { kind: 'power_flat', value: 3 },
      },
    ],
    effectSummary:
      'Power +7, +1 Slot Reel (max 5), General 4–7. Activates Chaos! All 4 edges boost stats.',
    reforgeBonus: 'Power +25% & stronger edges.',
  },
  {
    id: 'item_chaos_crown',
    name: 'Crown of Chaos',
    shortTag: 'Chaos · Gen 7–9 · Burst',
    category: 'general',
    tier: 5,
    ...econ(5),
    passive: {
      power: 12,
      defence: 4,
      enablesChaos: true,
      rollRange: { element: 'general', min: 7, max: 9 },
    },
    special: {
      kind: 'sacrifice_ultra',
      triggerElement: 'chaos',
      maxSacrificeTier: 3,
      ultraKey: 'chaos_crown_burst',
      summary:
        'Destroy lowest-tier T1–T3 item when Chaos triggers to add +100% Chaos DMG burst directly to HP!',
    },
    edges: [
      {
        dir: 'top',
        requires: 'fire',
        bonusSummary: '+15% All DMG',
        effect: { kind: 'element_dmg_pct', element: 'all', value: 15 },
      },
      {
        dir: 'right',
        requires: 'ice',
        bonusSummary: '+15% All DMG',
        effect: { kind: 'element_dmg_pct', element: 'all', value: 15 },
      },
      {
        dir: 'bottom',
        requires: 'electric',
        bonusSummary: '+15% All DMG',
        effect: { kind: 'element_dmg_pct', element: 'all', value: 15 },
      },
      {
        dir: 'left',
        requires: 'earth',
        bonusSummary: '+15% All DMG',
        effect: { kind: 'element_dmg_pct', element: 'all', value: 15 },
      },
    ],
    effectSummary:
      'Power +12, Defence +4, General 7–9. Activates Chaos! Sacrifices T1–T3 fodder for +100% Chaos burst.',
    reforgeBonus: 'Stats +25% & stronger edges.',
  },
  {
    id: 'item_fate_ledger',
    name: 'Fate Ledger',
    shortTag: 'Chaos · +2 Picks · Free Shop',
    category: 'general',
    tier: 5,
    ...econ(5),
    passive: {
      power: 10,
      enablesChaos: true,
      extraDraftChoices: 2,
      freeSecondDraftPick: true,
      freeFirstShopItem: true,
    },
    edges: [
      {
        dir: 'top',
        requires: 'general',
        bonusSummary: '+25% Overload',
        effect: { kind: 'overload_gain_pct', value: 25 },
      },
      {
        dir: 'left',
        requires: 'any',
        bonusSummary: '+4 Power',
        effect: { kind: 'power_flat', value: 4 },
      },
      {
        dir: 'right',
        requires: 'any',
        bonusSummary: '+12% All DMG',
        effect: { kind: 'element_dmg_pct', element: 'all', value: 12 },
      },
    ],
    effectSummary:
      'Power +10. Activates Chaos! +2 draft choices (max 5), 2nd pick FREE, 1st Shop item FREE.',
    reforgeBonus: 'Power +25% & stronger edges.',
  },
];

export const ITEM_BY_ID: Readonly<Record<string, ItemDefinition>> = Object.fromEntries(
  ITEMS.map((item) => [item.id, item]),
);

export const ITEM_IDS: readonly string[] = ITEMS.map((item) => item.id);

export const STACKABLE_ITEM_IDS: readonly string[] = ITEMS.filter(
  (item) => typeof item.maxStacks === 'number',
).map((item) => item.id);

export function getItemDef(id: string): ItemDefinition | undefined {
  return ITEM_BY_ID[id];
}

export function getItemsByTier(tier: ItemRarity): ItemDefinition[] {
  return ITEMS.filter((i) => i.tier === tier);
}

export function getItemsByCategoryAndTier(
  category: ItemCategory,
  tier: ItemRarity,
): ItemDefinition[] {
  return ITEMS.filter((i) => i.category === category && i.tier === tier);
}
