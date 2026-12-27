import type {
  BiomeId,
  EnemyRank,
  FormationMultipliers,
  ItemRarity,
  PushEncounterType,
  WaveFormationType,
  WavePushTemplate,
} from '../types';

export interface StageBaseline {
  hp: number;
  dmg: number;
  ultraDmg: number;
}

/** Stage 1–3 baseline stats (v3.2 — high multiplier per stage; uses K/M/B display). */
export const STAGE_BASELINES: Record<1 | 2 | 3, Record<EnemyRank, StageBaseline>> = {
  1: {
    normal: { hp: 110, dmg: 12, ultraDmg: 0 },
    elite: { hp: 290, dmg: 20, ultraDmg: 42 },
    boss: { hp: 650, dmg: 28, ultraDmg: 60 },
  },
  2: {
    normal: { hp: 420, dmg: 28, ultraDmg: 0 },
    elite: { hp: 1150, dmg: 46, ultraDmg: 90 },
    boss: { hp: 2600, dmg: 64, ultraDmg: 140 },
  },
  3: {
    normal: { hp: 1600, dmg: 58, ultraDmg: 0 },
    elite: { hp: 4200, dmg: 92, ultraDmg: 185 },
    boss: { hp: 9800, dmg: 128, ultraDmg: 280 },
  },
};

/** Endless growth exponents per loop L = stage - 3 (super steep -> reaches K/M/B!). */
export const ENDLESS_SCALING = {
  normal: { hpBase: 1.95, dmgBase: 1.48 },
  elite: { hpBase: 2.05, dmgBase: 1.52 },
  boss: { hpBase: 2.2, dmgBase: 1.6 },
} as const;

export const BIOME_ORDER: readonly BiomeId[] = [
  'courtyard',
  'frostspire',
  'astral_sanctum',
];

export const BIOME_NAMES: Record<BiomeId, string> = {
  courtyard: 'Ruined Arcane Courtyard',
  frostspire: 'Frostspire Caverns',
  astral_sanctum: 'Astral Void Sanctum',
};

export function getBiomeForStage(stage: number): BiomeId {
  return BIOME_ORDER[(Math.max(1, stage) - 1) % BIOME_ORDER.length];
}

/** Multi-enemy wave budget multipliers (enemies-and-bosses.md §2). */
export const FORMATION_MULTIPLIERS: Record<WaveFormationType, FormationMultipliers> = {
  solo: {
    primaryHpMod: 1.0,
    primaryDmgMod: 1.0,
    secondaryHpMod: 1.0,
    secondaryDmgMod: 1.0,
    dropRolls: 1,
  },
  duo_normals: {
    primaryHpMod: 0.75,
    primaryDmgMod: 0.75,
    secondaryHpMod: 0.75,
    secondaryDmgMod: 0.75,
    dropRolls: 2,
  },
  trio_normals: {
    primaryHpMod: 0.55,
    primaryDmgMod: 0.6,
    secondaryHpMod: 0.55,
    secondaryDmgMod: 0.6,
    dropRolls: 3,
  },
  elite_escort: {
    primaryHpMod: 1.0,
    primaryDmgMod: 1.0,
    secondaryHpMod: 0.5,
    secondaryDmgMod: 0.6,
    dropRolls: 2,
  },
  boss_summons: {
    primaryHpMod: 1.0,
    primaryDmgMod: 1.0,
    secondaryHpMod: 0.4,
    secondaryDmgMod: 0.55,
    dropRolls: 1,
  },
};

/** Curated Stage 1–3 5-push wave templates (enemies-and-bosses.md §6). */
export const WAVE_TEMPLATES: readonly WavePushTemplate[] = [
  // Stage 1 — Ruined Arcane Courtyard
  {
    stage: 1,
    push: 1,
    biome: 'courtyard',
    encounterType: 'normal',
    formation: 'solo',
    enemySlots: ['enemy_rubble_imp'],
    gridReward: 0,
    label: 'S1·P1',
  },
  {
    stage: 1,
    push: 2,
    biome: 'courtyard',
    encounterType: 'normal',
    formation: 'duo_normals',
    enemySlots: ['enemy_cinder_hound', 'enemy_crag_beetle'],
    gridReward: 0,
    label: 'S1·P2',
  },
  {
    stage: 1,
    push: 3,
    biome: 'courtyard',
    encounterType: 'elite',
    formation: 'solo',
    enemySlots: [['enemy_magma_warder', 'enemy_ironbound_golem']],
    gridReward: 2,
    label: 'S1·P3',
  },
  {
    stage: 1,
    push: 4,
    biome: 'courtyard',
    encounterType: 'normal',
    formation: 'duo_normals',
    enemySlots: ['enemy_runic_acolyte', 'enemy_cinder_hound'],
    gridReward: 0,
    label: 'S1·P4',
  },
  {
    stage: 1,
    push: 5,
    biome: 'courtyard',
    encounterType: 'boss',
    formation: 'solo',
    enemySlots: ['enemy_obsidian_monarch'],
    gridReward: 3,
    healsWizardPct: 20,
    label: 'S1·P5',
  },

  // Stage 2 — Frostspire Caverns
  {
    stage: 2,
    push: 1,
    biome: 'frostspire',
    encounterType: 'normal',
    formation: 'duo_normals',
    enemySlots: ['enemy_rime_wisp', 'enemy_volt_bat'],
    gridReward: 0,
    label: 'S2·P1',
  },
  {
    stage: 2,
    push: 2,
    biome: 'frostspire',
    encounterType: 'normal',
    formation: 'trio_normals',
    enemySlots: ['enemy_glacier_lurker', 'enemy_rime_wisp', 'enemy_storm_chanter'],
    gridReward: 0,
    label: 'S2·P2',
  },
  {
    stage: 2,
    push: 3,
    biome: 'frostspire',
    encounterType: 'elite',
    formation: 'elite_escort',
    enemySlots: ['enemy_cryo_executioner', 'enemy_rime_wisp'],
    gridReward: 2,
    label: 'S2·P3',
  },
  {
    stage: 2,
    push: 4,
    biome: 'frostspire',
    encounterType: 'elite',
    formation: 'elite_escort',
    enemySlots: ['enemy_tempest_spire', 'enemy_volt_bat'],
    gridReward: 2,
    label: 'S2·P4',
  },
  {
    stage: 2,
    push: 5,
    biome: 'frostspire',
    encounterType: 'boss',
    formation: 'solo',
    enemySlots: ['enemy_glacial_stormweaver'],
    gridReward: 3,
    healsWizardPct: 20,
    label: 'S2·P5',
  },

  // Stage 3 — Astral Void Sanctum
  {
    stage: 3,
    push: 1,
    biome: 'astral_sanctum',
    encounterType: 'normal',
    formation: 'duo_normals',
    enemySlots: ['enemy_void_thrall', 'enemy_prism_stalker'],
    gridReward: 0,
    label: 'S3·P1',
  },
  {
    stage: 3,
    push: 2,
    biome: 'astral_sanctum',
    encounterType: 'elite',
    formation: 'elite_escort',
    enemySlots: ['enemy_null_inquisitor', 'enemy_aether_siphoner'],
    gridReward: 2,
    label: 'S3·P2',
  },
  {
    stage: 3,
    push: 3,
    biome: 'astral_sanctum',
    encounterType: 'normal',
    formation: 'trio_normals',
    enemySlots: ['enemy_void_thrall', 'enemy_chrono_shardling', 'enemy_aether_siphoner'],
    gridReward: 0,
    label: 'S3·P3',
  },
  {
    stage: 3,
    push: 4,
    biome: 'astral_sanctum',
    encounterType: 'elite',
    formation: 'elite_escort',
    enemySlots: ['enemy_eclipse_colossus', 'enemy_chrono_shardling'],
    gridReward: 2,
    label: 'S3·P4',
  },
  {
    stage: 3,
    push: 5,
    biome: 'astral_sanctum',
    encounterType: 'boss',
    formation: 'solo',
    enemySlots: ['enemy_archon_fractured_wheel'],
    gridReward: 0,
    healsWizardPct: 20,
    label: 'S3·P5',
  },
];

/** Endless Loop (Stage 4+) follows Stage 3 aggressive cadence. */
export const ENDLESS_PUSH_CADENCE: readonly PushEncounterType[] = [
  'normal',
  'elite',
  'normal',
  'elite',
  'boss',
];

export const ENDLESS_RULES = {
  cadence: ENDLESS_PUSH_CADENCE,
  gridReward: 0,
  bossHealPct: 20,
  maxActiveGridTiles: 25,
} as const;

export function getWaveTemplate(stage: 1 | 2 | 3, push: 1 | 2 | 3 | 4 | 5): WavePushTemplate {
  const found = WAVE_TEMPLATES.find((w) => w.stage === stage && w.push === push);
  if (!found) {
    throw new Error(`Missing wave template for S${stage}·P${push}`);
  }
  return found;
}

/** Starter draft, kill drop, and chest probability tables (items.md §7). */
export const STARTER_DRAFT_ODDS = {
  count: 3,
  tierWeights: {
    1: 65,
    2: 35,
  } as Partial<Record<ItemRarity, number>>,
} as const;

export const KILL_DROP_ODDS = {
  stonesPct: 65,
  stonesMin: 5,
  stonesMax: 15,
  itemPct: 25,
  nonePct: 10,
} as const;

export const CHEST_TIER_ODDS: Record<PushEncounterType, Partial<Record<ItemRarity, number>>> = {
  normal: { 1: 60, 2: 30, 3: 10 },
  elite: { 2: 45, 3: 40, 4: 15 },
  boss: { 3: 35, 4: 45, 5: 20 },
};

export const CHEST_ITEM_COUNTS = {
  normal: { onePct: 65, twoPct: 35 },
  elite: { guaranteed: 2 },
  boss: { twoPct: 50, threePct: 50, guaranteedBossRelic: 1 },
} as const;
