import type {
  ChaosTierDefinition,
  ReactionDefinition,
  ReactionType,
  SpellDefinition,
  SpellElement,
  SpellTier,
} from '../types';

/**
 * Compact 15-spell pool for R Wizard v3.0 (3 per category: Normal, Rare, Ultra).
 * Rolled numbers 1–9 scale add-on damage & effect counts directly.
 * Rolled 0 fizzles (unless an item has a 0-roll special).
 * Tier selection from rolled number: 1–4 = Normal, 5–7 = Rare, 8–9 = Ultra.
 */
export const SPELLS: readonly SpellDefinition[] = [
  // ── Fire (3) ────────────────────────────────────────────────────────────
  {
    id: 'spell_ember_bolt',
    name: 'Ember Bolt',
    shortTag: 'Fire Bolt + Burn',
    element: 'fire',
    tier: 'normal',
    target: 'single',
    basePowerPct: 80,
    perNumberPowerPct: 22,
    baseBurnStacks: 1,
    statuses: ['burn'],
    effectSummary: '(80 + 22×N)% Fire DMG + Burn.',
    vfxCue: 'Blazing fireball with ember trail',
  },
  {
    id: 'spell_pyro_nova',
    name: 'Pyro Nova',
    shortTag: 'Fire Wave + Burn',
    element: 'fire',
    tier: 'rare',
    target: 'all',
    basePowerPct: 95,
    perNumberPowerPct: 25,
    baseBurnStacks: 2,
    statuses: ['burn'],
    effectSummary: '(95 + 25×N)% Fire AoE DMG + 2 Burn all.',
    vfxCue: 'Expanding fire ring + twin ember bursts',
  },
  {
    id: 'spell_supernova_inferno',
    name: 'Supernova Inferno',
    shortTag: 'ULTRA Fire Annihilation',
    element: 'fire',
    tier: 'ultra',
    target: 'all',
    basePowerPct: 140,
    perNumberPowerPct: 35,
    baseBurnStacks: 3,
    statuses: ['burn'],
    effectSummary: '(140 + 35×N)% Fire AoE + 3 Burn all (Showstopper!).',
    vfxCue: 'Solar eruption + meteor rain + 110ms hit-stop',
  },

  // ── Ice (3) ─────────────────────────────────────────────────────────────
  {
    id: 'spell_frost_lance',
    name: 'Frost Lance',
    shortTag: 'Ice Bolt + Chill',
    element: 'ice',
    tier: 'normal',
    target: 'single',
    basePowerPct: 75,
    perNumberPowerPct: 20,
    baseShieldPct: 2,
    perNumberShieldPct: 1,
    statuses: ['chill', 'shield'],
    effectSummary: '(75 + 20×N)% Ice DMG + Chill + Shield.',
    vfxCue: 'Piercing cyan icicle lance',
  },
  {
    id: 'spell_glacier_wave',
    name: 'Glacier Wave',
    shortTag: 'Ice AoE + Shield',
    element: 'ice',
    tier: 'rare',
    target: 'all',
    basePowerPct: 90,
    perNumberPowerPct: 22,
    baseShieldPct: 6,
    perNumberShieldPct: 1.5,
    statuses: ['chill', 'shield'],
    effectSummary: '(90 + 22×N)% Ice AoE + Chill all + Shield.',
    vfxCue: 'Glacier wave + frost nova ring',
  },
  {
    id: 'spell_absolute_zero',
    name: 'Absolute Zero',
    shortTag: 'ULTRA Freeze All',
    element: 'ice',
    tier: 'ultra',
    target: 'all',
    basePowerPct: 125,
    perNumberPowerPct: 30,
    baseShieldPct: 12,
    perNumberShieldPct: 2,
    statuses: ['freeze', 'shield'],
    effectSummary: '(125 + 30×N)% Ice AoE + Freeze all (1 turn) + big Shield.',
    vfxCue: 'Full-screen frost shatter + 110ms hit-stop',
  },

  // ── Electric (3) ────────────────────────────────────────────────────────
  {
    id: 'spell_spark_chain',
    name: 'Spark Chain',
    shortTag: 'Chain Bolt + Mark',
    element: 'electric',
    tier: 'normal',
    target: 'two',
    basePowerPct: 70,
    perNumberPowerPct: 20,
    statuses: ['marked'],
    effectSummary: '(70 + 20×N)% Electric DMG to 2 foes + Mark.',
    vfxCue: 'Forked golden lightning arc',
  },
  {
    id: 'spell_thunder_tempest',
    name: 'Thunder Tempest',
    shortTag: '3-Target High Crit',
    element: 'electric',
    tier: 'rare',
    target: 'three',
    basePowerPct: 95,
    perNumberPowerPct: 24,
    statuses: ['marked'],
    effectSummary: '(95 + 24×N)% Electric DMG to 3 foes + Mark (bonus crit on Marked).',
    vfxCue: 'Triple sky-to-ground lightning pillars',
  },
  {
    id: 'spell_astral_maelstrom',
    name: 'Astral Maelstrom',
    shortTag: 'ULTRA Auto-Crit Storm',
    element: 'electric',
    tier: 'ultra',
    target: 'all',
    basePowerPct: 135,
    perNumberPowerPct: 32,
    baseOverload: 12,
    statuses: ['marked'],
    effectSummary: '(135 + 32×N)% Electric AoE (guaranteed Crit) +12 Overload.',
    vfxCue: 'Storm vortex + radial thunder blast + 110ms hit-stop',
  },

  // ── Earth (3) ───────────────────────────────────────────────────────────
  {
    id: 'spell_stone_slam',
    name: 'Stone Slam',
    shortTag: 'Rock Hit + Shield + Heal',
    element: 'earth',
    tier: 'normal',
    target: 'single',
    basePowerPct: 85,
    perNumberPowerPct: 20,
    baseShieldPct: 8,
    perNumberShieldPct: 2,
    baseHealPct: 4,
    perNumberHealPct: 0.8,
    statuses: ['shield', 'heal'],
    effectSummary: '(85 + 20×N)% Earth DMG + big Shield + Heal.',
    vfxCue: 'Boulder slam + stone dust ring',
  },
  {
    id: 'spell_tectonic_bastion',
    name: 'Tectonic Bastion',
    shortTag: 'Big Shield + Major Heal',
    element: 'earth',
    tier: 'rare',
    target: 'all',
    basePowerPct: 85,
    perNumberPowerPct: 22,
    baseShieldPct: 16,
    perNumberShieldPct: 2.5,
    baseHealPct: 9,
    perNumberHealPct: 1.5,
    statuses: ['shield', 'heal'],
    effectSummary: '(85 + 22×N)% Earth AoE + massive Shield + major Heal.',
    vfxCue: 'Rising stone monolith ring + emerald pulse',
  },
  {
    id: 'spell_cataclysm_quake',
    name: 'Cataclysm Quake',
    shortTag: 'ULTRA Shield Slam + Heal',
    element: 'earth',
    tier: 'ultra',
    target: 'all',
    basePowerPct: 135,
    perNumberPowerPct: 32,
    baseShieldPct: 24,
    perNumberShieldPct: 3.5,
    baseHealPct: 15,
    perNumberHealPct: 2,
    statuses: ['shield', 'heal'],
    effectSummary: '(135 + 32×N)% Earth AoE + 100% Shield slam + huge Heal.',
    vfxCue: 'Colossal tectonic slam + quake shockwaves + 110ms hit-stop',
  },

  // ── General (3) ─────────────────────────────────────────────────────────
  {
    id: 'spell_arcane_pulse',
    name: 'Arcane Pulse',
    shortTag: 'General DMG + Gems',
    element: 'general',
    tier: 'normal',
    target: 'single',
    basePowerPct: 75,
    perNumberPowerPct: 18,
    baseStones: 4,
    perNumberStones: 1,
    effectSummary: '(75 + 18×N)% General DMG + Magic Stones.',
    vfxCue: 'Violet arcane bolt + crystal sparkle',
  },
  {
    id: 'spell_astral_surge',
    name: 'Astral Surge',
    shortTag: 'AoE + Overload + Gems',
    element: 'general',
    tier: 'rare',
    target: 'all',
    basePowerPct: 85,
    perNumberPowerPct: 22,
    baseStones: 6,
    perNumberStones: 2,
    baseOverload: 10,
    effectSummary: '(85 + 22×N)% General AoE +10 Overload + Stones.',
    vfxCue: 'Dual violet nova rings + golden motes',
  },
  {
    id: 'spell_primordial_rift',
    name: 'Primordial Rift',
    shortTag: 'ULTRA Chaos Rift',
    element: 'general',
    tier: 'ultra',
    target: 'all',
    basePowerPct: 130,
    perNumberPowerPct: 30,
    baseStones: 12,
    perNumberStones: 3,
    baseOverload: 20,
    effectSummary: '(130 + 30×N)% General AoE +20 Overload + big Stones.',
    vfxCue: 'Tearing astral rift + prismatic burst + 110ms hit-stop',
  },
];

/** All 6 two-element pair reactions (triggered when 2 distinct elemental categories roll without Chaos override). */
export const REACTIONS: readonly ReactionDefinition[] = [
  {
    id: 'thermal_shock',
    name: 'Thermal Shock',
    elements: ['fire', 'ice'],
    shortTag: 'Steam Burst AoE',
    damageType: 'general',
    bonusPowerPct: 140,
    summary: 'Fire + Ice erupts into a 140% Power AoE steam shockwave!',
  },
  {
    id: 'overload',
    name: 'Overload Blast',
    elements: ['fire', 'electric'],
    shortTag: 'Detonate + Overload',
    damageType: 'fire',
    bonusPowerPct: 155,
    summary: 'Fire + Electric triggers a 155% Power blast & +18 Overload!',
  },
  {
    id: 'superconduct',
    name: 'Superconduct',
    elements: ['ice', 'electric'],
    shortTag: 'Frost-Crit Mark All',
    damageType: 'electric',
    bonusPowerPct: 135,
    summary: 'Ice + Electric hits all foes for 135% DMG, Marks & Chills them!',
  },
  {
    id: 'magma_quake',
    name: 'Magma Quake',
    elements: ['fire', 'earth'],
    shortTag: 'Molten Burn + Shield',
    damageType: 'earth',
    bonusPowerPct: 140,
    summary: 'Fire + Earth deals 140% AoE, applies 2 Burn & grants +10% Shield!',
  },
  {
    id: 'permafrost_wall',
    name: 'Permafrost Wall',
    elements: ['ice', 'earth'],
    shortTag: 'Fortress + Chill All',
    damageType: 'ice',
    bonusPowerPct: 110,
    summary: 'Ice + Earth grants +18% Shield, Chills all & deals 110% AoE!',
  },
  {
    id: 'magnet_pulse',
    name: 'Magnet Pulse',
    elements: ['electric', 'earth'],
    shortTag: 'Gems + Shield + Shock',
    damageType: 'general',
    bonusPowerPct: 125,
    summary: 'Electric + Earth deals 125% AoE, +10% Shield & +12 Magic Stones!',
  },
];

export const REACTION_BY_ID: Readonly<Record<ReactionType, ReactionDefinition>> =
  Object.fromEntries(REACTIONS.map((r) => [r.id, r])) as Record<ReactionType, ReactionDefinition>;

/** Chaos Priority tiers (requires any T3–T5 General item equipped). */
export const CHAOS_TIERS: readonly ChaosTierDefinition[] = [
  {
    tier: 3,
    name: 'Chaos Convergence ×2.5',
    multiplier: 2.5,
    bypassesShield: true,
    keepsStrongestEffect: true,
    stripsWizardDebuffsForDouble: false,
    summary: '3 distinct categories: keep ONLY strongest category effect, final effect ×2.5 (Chaos DMG hits HP).',
  },
  {
    tier: 4,
    name: 'Pure Chaos ×5',
    multiplier: 5,
    bypassesShield: true,
    keepsStrongestEffect: false,
    stripsWizardDebuffsForDouble: false,
    summary: '4 distinct categories: remove all original spell effects, final effect ×5 directly to enemy HP (shield ignored & stays active).',
  },
  {
    tier: 5,
    name: 'Primordial Chaos ×8',
    multiplier: 8,
    bypassesShield: true,
    keepsStrongestEffect: false,
    stripsWizardDebuffsForDouble: true,
    summary: '5 distinct categories (4 elements + 1 general): remove all original spell effects, final effect ×8 to HP (ignores shield), strip wizard-applied debuffs on enemies for ×2 impact!',
  },
];

export const CHAOS_BY_TIER: Readonly<Record<3 | 4 | 5, ChaosTierDefinition>> = {
  3: CHAOS_TIERS[0]!,
  4: CHAOS_TIERS[1]!,
  5: CHAOS_TIERS[2]!,
};

export const SPELL_BY_ID: Readonly<Record<string, SpellDefinition>> = Object.fromEntries(
  SPELLS.map((spell) => [spell.id, spell]),
);

export const SPELL_IDS: readonly string[] = SPELLS.map((spell) => spell.id);

export function getSpellDef(id: string): SpellDefinition | undefined {
  return SPELL_BY_ID[id];
}

export function getSpellForElementAndNumber(
  element: SpellElement,
  rolledNumber: number,
): SpellDefinition {
  const tier: SpellTier =
    rolledNumber >= 8 ? 'ultra' : rolledNumber >= 5 ? 'rare' : 'normal';
  const match = SPELLS.find((s) => s.element === element && s.tier === tier);
  if (match) return match;
  return SPELLS.find((s) => s.element === element) ?? SPELLS[0]!;
}

export function getSpellsByElementAndTier(
  element: SpellElement,
  tier: SpellTier,
): SpellDefinition[] {
  return SPELLS.filter((s) => s.element === element && s.tier === tier);
}
